const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
require('../yanji-edge/shared.js');

const origin = 'https://ar5iv.labs.arxiv.org/html/1706.03762v7';
const claimedDoi = '10.0000/cited-paper';
const arxivDoi = '10.48550/arXiv.1706.03762';
const article = (key, fields) => ({ key, data: { itemType: 'preprint', title: 'Same title', ...fields } });

async function checkZoteroRecords() {
  const ids = [
    'https://arxiv.org/html/1706.03762v7?utm_source=translation#S1',
    origin,
    'https://arxiv.org/pdf/1706.03762v7.pdf',
    'https://doi.org/' + arxivDoi,
    'arXiv:1706.03762v7',
  ];
  for (const id of ids) assert.equal(Yanji.arxivID(id), '1706.03762');
  assert.equal(Yanji.arxivID('https://arxiv.org/abs/math/0601001v2'), 'math/0601001');
  for (const id of ['https://arxiv.org.example.com/html/1706.03762', 'https://arxiv.org/list/1706.03762', 'https://arxiv.org/html/1706.037626', '1706.03762x', '1713.03762']) assert.equal(Yanji.arxivID(id), '');

  const queries = [];
  const exact = [
    article('DOI', { DOI: arxivDoi + 'v2' }),
    article('URL', { url: 'https://arxiv.org/abs/1706.03762v3' }),
    article('ARCHIVE', { archiveID: 'arXiv:1706.03762' }),
    article('REPOSITORY', { repository: 'arXiv', archiveID: '1706.03762v4' }),
    article('EXTRA', { extra: 'Unrelated: value\narXiv:1706.03762v7 [cs.CL]' }),
    article('EXTRADOI', { extra: 'DOI: ' + arxivDoi }),
  ];
  const foundByTextOnly = [
    article('OTHER', { DOI: claimedDoi }),
    article('SUBSTRING', { archiveID: 'arXiv:1706.037627' }),
    article('ANOTHER', { archiveID: 'arXiv:1706.03763' }),
    article('OTHERREPO', { archive: 'other archive', archiveID: '1706.03762' }),
    article('CITATION', { extra: 'This preprint cites arXiv:1706.03762' }),
    article('CONFLICT', { DOI: arxivDoi, url: 'https://arxiv.org/abs/1706.03763' }),
    article('ATTACHMENT', { itemType: 'attachment', DOI: arxivDoi }),
    article('DELETED', { deleted: true, DOI: arxivDoi }),
  ];
  const fixture = [...exact, ...foundByTextOnly, ...Array.from({ length: 90 }, (_, index) => article('FILL' + index, {}))];
  const mock = {
    Yanji,
    AbortSignal,
    URL,
    fetch: async address => {
      const url = new URL(address);
      assert.equal(url.hostname, '127.0.0.1');
      assert.equal(url.pathname, '/api/users/0/items/top');
      const query = url.searchParams.get('q');
      const start = Number(url.searchParams.get('start'));
      queries.push([query, start]);
      return { ok: true, text: async () => JSON.stringify(fixture.slice(start, start + 100)) };
    },
  };
  vm.runInNewContext(fs.readFileSync('yanji-edge/zotero.js', 'utf8'), mock);
  const idsFound = Array.from(await mock.YanjiZotero.findArxiv(origin), row => row.key);
  assert.deepEqual(idsFound, exact.map(row => row.key));
  assert.deepEqual(queries, [['1706.03762', 0], ['1706.03762', 100]]);
  assert.equal((await mock.YanjiZotero.findArxiv('not an id')).length, 0);
  assert.deepEqual(Array.from(await mock.YanjiZotero.findDOI(claimedDoi), row => row.key), ['OTHER']);
}

async function checkAssociation() {
  const base = { id: 'url:' + origin, url: origin, doi: '', title: 'Same title', annotations: [], binding: null };
  const legacy = { ...base, id: 'doi:' + claimedDoi, doi: claimedDoi,
    annotations: [{ id: 'KEEP', comment: 'preserve' }],
    binding: { via: 'doi', itemKey: 'CITATION', serverID: 'fixture' },
    sync: { noteKey: 'OLDNOTE' } };
  const state = new Map();
  const mockedArxiv = { key: 'PREPRINT', title: 'Same title' };
  let matches = [], doiMatches = [], hold = null;
  const calls = [];
  const scope = { Y: Yanji, URL, getPage: async id => structuredClone(state.get(id)),
    getSettings: async () => ({}), updateBadge: async () => {},
    mutate: async fn => fn(),
    S: { write: async page => { state.set(page.id, structuredClone(page)); } },
    Z: { connection: { serverID: 'fixture' }, connect: async () => {},
      findArxiv: async id => { calls.push(['arxiv', id]); if (hold) await hold; return matches; },
      findDOI: async doi => { calls.push(['doi', doi]); return doiMatches; },
    },
  };
  const bg = fs.readFileSync('yanji-edge/background.js', 'utf8');
  vm.runInNewContext(bg.slice(bg.indexOf('async function pageGet('), bg.indexOf('function pageOpen(')), scope);

  let opened = await scope.pageGet({ ...base, legacyDoi: claimedDoi });
  assert.equal(opened.page.id, base.id);
  assert.equal(opened.page.doi, '');
  state.set(legacy.id, { ...legacy, url: 'https://publisher.example/cited' });
  opened = await scope.pageGet({ ...base, legacyDoi: claimedDoi });
  assert.equal(opened.page.id, base.id, 'Never repurpose the cited article cache');

  state.set(legacy.id, legacy);
  opened = await scope.pageGet({ ...base, legacyDoi: claimedDoi });
  assert.equal(opened.page.id, legacy.id, 'Keep annotation, PDF and backup identifiers');
  assert.deepEqual(opened.page.annotations, legacy.annotations);
  assert.equal(opened.page.doi, '');
  assert.equal(Yanji.pageID(JSON.parse(JSON.stringify(opened.page))), legacy.id, 'Backup import validates a retained legacy key');
  assert.equal(Yanji.pageID({ ...opened.page, url: 'https://publisher.example/cited' }), 'url:https://publisher.example/cited', 'A legacy identity applies only to trusted arXiv URLs');
  assert.equal(opened.page.binding, null, 'Do not write a template under a citation-based automatic binding');

  state.set(legacy.id, { ...legacy, binding: { ...legacy.binding, via: 'manual' } });
  opened = await scope.pageGet({ ...base, legacyDoi: claimedDoi });
  assert.equal(opened.page.binding.via, 'manual', 'Honor a user-selected association');
  assert.equal(opened.page.sync.noteKey, legacy.sync.noteKey);
  assert.equal((await scope.matchDOI(legacy.id)).binding.itemKey, 'CITATION');
  assert.deepEqual(calls, []);

  state.set(base.id, base);
  matches = [mockedArxiv, { key: 'DUPLICATE', title: 'Duplicate' }];
  assert.equal((await scope.matchDOI(base.id)).match.status, 'ambiguous');
  assert.equal(state.get(base.id).binding, null);
  assert.deepEqual(calls, [['arxiv', '1706.03762']]);
  matches = [mockedArxiv];
  const linked = await scope.matchDOI(base.id);
  assert.equal(linked.binding.itemKey, 'PREPRINT');
  assert.equal(linked.binding.via, 'arxiv');

  state.set(base.id, base);
  let release;
  hold = new Promise(resolve => { release = resolve; });
  const inFlight = scope.matchDOI(base.id);
  const manual = { itemKey: 'CHOSEN', serverID: 'fixture', via: 'manual' };
  await new Promise(resolve => setImmediate(resolve));
  state.set(base.id, { ...base, binding: manual });
  release();
  assert.deepEqual((await inFlight).binding, manual, 'Late lookup cannot replace a manual binding');

  hold = null;
  matches = [];
  doiMatches = [{ key: 'JOURNAL', title: 'Published paper' }];
  state.set(base.id, { ...base, doi: claimedDoi });
  assert.equal((await scope.matchDOI(base.id)).match.status, 'waiting', 'A stray DOI in an old arXiv cache cannot be a fallback');

  const publicationDoi = '10.0000/verified-publisher-doi';
  const publication = await scope.pageGet({ ...base, doi: publicationDoi, arxivPublicationDoi: publicationDoi });
  state.set(publication.page.id, publication.page);
  assert.equal((await scope.matchDOI(publication.page.id)).binding.itemKey, 'JOURNAL', 'Explicit article DOI remains a fallback');
}

(async () => {
  await checkZoteroRecords();
  await checkAssociation();
  console.log('PASS arXiv: bilingual aliases, exact preprint identifiers, no citation/title false links, legacy annotations and concurrent manual choice preserved');
})().catch(error => { console.error(error); process.exitCode = 1; });

