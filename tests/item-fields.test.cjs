const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const vm = require('node:vm');

const normal = { tag: '普通标签', type: 1 };
const source = { tag: '#领域/来源', type: 1 };
const initialExtra = 'DOI: 10.0000/example\nremark: 现有: 简记\nremarkable: Keep this field\nCitation Key: paper\n';
const item = {
  id: 1, key: 'PARENT01', libraryID: 1, deleted: false,
  isRegularItem: () => true,
  getDisplayTitle: () => '测试文献',
  tags: [{ ...normal }, { ...source }],
  extra: initialExtra,
  notes: [],
  getTags() { return this.tags; },
  getNotes() { return this.notes.map(note => note.id); },
  getField(name) { assert.equal(name, 'extra'); return this.extra; },
  setTags(tags) { this.tags = tags; },
  setField(name, value) { assert.equal(name, 'extra'); this.extra = value; },
  async saveTx() { saves++; },
};
let saves = 0;
let preference;
let libraryLookups = 0;
const note = {
  id: 2, key: 'LEGACY01', libraryID: 1, parentItemID: 1,
  isNote: () => true, isRegularItem: () => false,
  hasTag: tag => tag === 'remark',
  getNote: () => '<div><p>旧版 <b>简记</b> &amp; 说明</p><p>另一段</p></div>',
};
const other = { ...item, key: 'FOREIGN1', libraryID: 2 };
const items = new Map([item, note, other].map(row => [row.key, row]));
class Root {
  async _authenticateWriteRequest(request) {
    if (request.headers.get('Zotero-API-Key') !== 'fixture') {
      return [401, 'application/json', JSON.stringify({ error: 'Unauthorized' })];
    }
  }
}
const Zotero = {
  Prefs: { get: () => preference },
  Items: {
    getByLibraryAndKey: (libraryID, key) => { libraryLookups++; return items.get(key); },
    getAsync: async ids => item.notes.filter(note => ids.includes(note.id)),
  },
  Libraries: { userLibraryID: 1 },
  Utilities: {
    Internal: { md5: value => crypto.createHash('md5').update(value).digest('hex') },
    unescapeHTML: html => html.replace(/<[^>]+>/g, '').replaceAll('&amp;', '&'),
  },
  Server: { Endpoints: {}, LocalAPI: { getServerID: () => 'srv', Root } },
  logError: () => {},
};
const scope = vm.createContext({ Zotero, Headers, URLSearchParams });
for (const file of ['item-fields.js', 'library-tools.js']) {
  vm.runInContext(fs.readFileSync('zotero/' + file, 'utf8'), scope);
}
scope.YanjiLibraryTools.start();

async function request(action, values = {}, overrides = {}) {
  const endpoint = new Zotero.Server.Endpoints['/yanji/library-tools']();
  const [status, , body] = await endpoint.init({
    headers: { 'zotero-allowed-request': 'true', 'zotero-api-key': 'fixture', 'zotero-server-id': 'srv', ...overrides },
    data: { action: 'item-fields-' + action, itemKey: item.key, ...values },
  });
  return { status, data: JSON.parse(body) };
}

(async () => {
  for (const [headers, status] of [[{ origin: 'https://example.test' }, 403], [{ 'zotero-api-key': 'other' }, 401], [{ 'zotero-server-id': 'other' }, 409]]) {
    assert.equal((await request('get', {}, headers)).status, status);
  }
  assert.equal(libraryLookups, 0);
  for (const itemKey of ['LEGACY01', 'FOREIGN1', 'INVALID', 'MISSING1']) {
    assert.equal((await request('get', { itemKey })).status, 400);
  }

  let initial = (await request('get')).data;
  assert.equal(initial.title, '测试文献');
  assert.deepEqual(initial.tags, ['普通标签']);
  assert.deepEqual(initial.hashTags, ['#领域/来源']);
  assert.equal(initial.hashPrefix, '#');
  assert.equal(initial.shortNote, '现有: 简记');
  assert.equal(initial.shortNoteSource, 'extra');
  assert.equal(saves, 0);
  assert.equal((await request('save', { ...initial, tags: ['#错分'] })).status, 400);
  assert.equal((await request('save', { ...initial, shortNote: '入侵\nDOI: other' })).status, 400);
  assert.equal((await request('save', initial)).status, 200);
  assert.equal(saves, 0);
  assert.equal(item.extra, initialExtra);

  item.extra = item.extra.replace('Citation Key: paper', 'Citation Key: concurrent');
  const patch = { ...initial, tags: ['普通标签', '  新标签  ', '新标签'], hashTags: ['#领域/来源', '#第二来源'], shortNote: '替换: 简记' };
  const results = await Promise.all([request('save', patch), request('save', { ...patch, shortNote: '竞争写入' })]);
  assert.deepEqual(results.map(result => result.status), [200, 409]);
  assert.equal(results[1].data.code, 'ITEM_FIELDS_CONFLICT');
  assert.equal(saves, 1);
  assert.deepEqual(Array.from(item.tags, row => JSON.stringify(row)).sort(), [normal, source, { tag: '新标签', type: 0 }, { tag: '#第二来源', type: 0 }].map(row => JSON.stringify(row)).sort());
  assert.equal(item.extra, 'DOI: 10.0000/example\nremark: 替换: 简记\nremarkable: Keep this field\nCitation Key: concurrent\n');

  const stale = results[0].data;
  item.tags.push({ tag: '其他客户端添加', type: 0 });
  assert.equal((await request('save', stale)).status, 409);
  assert.equal(saves, 1);

  item.extra = 'Citation Key: Keep\nremarkable: Keep';
  item.notes.push(note);
  initial = (await request('get')).data;
  assert.equal(initial.shortNote, '旧版 简记 & 说明');
  assert.equal(initial.shortNoteSource, 'legacy');
  assert.equal((await request('save', { ...initial, shortNote: '' })).data.code, 'LEGACY_REMARK');
  assert.equal(saves, 1);
  const override = await request('save', { ...initial, shortNote: '新版简记' });
  assert.equal(override.status, 200);
  assert.equal(override.data.shortNoteSource, 'extra');
  assert.equal(item.extra, 'remark: 新版简记\nCitation Key: Keep\nremarkable: Keep');
  assert.equal((await request('save', { ...override.data, shortNote: '' })).status, 409);
  assert.equal(note.getNote(), '<div><p>旧版 <b>简记</b> &amp; 说明</p><p>另一段</p></div>');
  item.notes = [];
  const fresh = (await request('get')).data;
  assert.equal((await request('save', { ...fresh, shortNote: '' })).data.shortNoteSource, 'none');
  assert.equal(item.extra, 'Citation Key: Keep\nremarkable: Keep');

  preference = '/^@(.+)/';
  item.tags.push({ tag: '@新来源', type: 0 });
  const custom = (await request('get')).data;
  assert.deepEqual(custom.hashTags, ['@新来源']);
  assert.ok(custom.tags.includes('#领域/来源'));
  assert.equal(custom.hashPrefix, '@');
  preference = '/^#.+|^@.+/';
  const alternative = (await request('get')).data;
  assert.equal(alternative.hashPrefix, '', 'An alternative-prefix matcher cannot supply one automatic prefix');
  assert.ok(alternative.hashTags.includes('#领域/来源'));
  assert.ok(alternative.hashTags.includes('@新来源'));

  const rawTag = 'e\u0301';
  item.tags.push({ tag: rawTag, type: 1 });
  const original = (await request('get')).data;
  const count = saves;
  assert.ok(original.tags.includes(rawTag));
  assert.equal((await request('save', original)).status, 200);
  assert.equal(saves, count, 'An unchanged raw Zotero tag should not be touched');
  assert.equal((await request('save', { ...original, tags: [...original.tags, '  a\u0301  '] })).status, 200);
  assert.ok(item.tags.some(row => row.tag === rawTag && row.type === 1), 'The mutation preserves the existing raw tag and type');
  assert.ok(item.tags.some(row => row.tag === 'á' && row.type === 0), 'New tags are trimmed and NFC-normalized');

  preference = '/[/';
  assert.equal((await request('get')).data.hashPrefix, '#');
  console.log('PASS Zotero item fields: authorization, tag/type and Extra preservation, concurrent writes, configured matching, and legacy remark safety');
})().catch(error => { console.error(error); process.exitCode = 1; });

