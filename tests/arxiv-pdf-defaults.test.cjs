const assert = require('node:assert/strict');
require('../yanji-edge/shared.js');
require('../yanji-edge/pdf-document.js');
const { metadata } = require('../yanji-edge/pdf-text.js');
const PDF = globalThis.YanjiPDFDocument;

function fixture(url, values = {}, stamp = '', links = []) {
  return {
    URL: url, baseURI: url, title: 'A preprint',
    querySelector(selector) {
      if (selector === '#watermark-tr' && stamp) return { textContent: stamp };
      const meta = /^meta\[name="([^"]+)"/.exec(selector);
      return meta && Object.hasOwn(values, meta[1]) ? { content: values[meta[1]] } : null;
    },
    querySelectorAll(selector) {
      return selector === 'a[href]' ? links.map(href => ({
        closest: () => null, getAttribute: () => href, hasAttribute: () => false, textContent: 'PDF',
      })) : [];
    },
  };
}

const abs = PDF.describe(fixture('https://arxiv.org/abs/2510.14680', {
  citation_title: 'A preprint', citation_date: '2025/10/16', citation_pdf_url: 'https://arxiv.org/pdf/2510.14680',
}));
assert.equal(abs.published, '20251016');
assert.match(abs.dateSources.published.detail, /citation_date/);
assert.equal(abs.sources[0].url, 'https://arxiv.org/pdf/2510.14680');

const html = PDF.describe(fixture('https://arxiv.org/html/2510.14680v2', {}, 'arXiv:2510.14680v2 [hep-ph] 18 Jun 2026', [
  'https://other.example/related.pdf', 'https://arxiv.org/pdf/2510.14680v1.pdf',
]));
assert.equal(html.published, '20260618');
assert.equal(html.dateSources.published.label, 'arXiv 提交日期');
assert.deepEqual(html.sources.map(row => row.url), ['https://arxiv.org/pdf/2510.14680v2']);
assert.equal(html.canonical, 'https://arxiv.org/abs/2510.14680v2');

const ar5iv = PDF.describe(fixture('https://ar5iv.labs.arxiv.org/html/1706.03762', {}, 'arXiv:2510.14680v2 [hep-ph] 18 Jun 2026'));
assert.equal(ar5iv.published, '201706');
assert.equal(ar5iv.dateSources.published.label, 'arXiv 首次提交年月');
assert.deepEqual(ar5iv.sources.map(row => row.url), ['https://arxiv.org/pdf/1706.03762']);
assert.equal(ar5iv.canonical, 'https://arxiv.org/abs/1706.03762');
assert.match(PDF.filename({state:'T',date:ar5iv.published,journal:ar5iv.abbreviation,title:ar5iv.title}), /^T1706_arXiv_/);

const reader = metadata({Title:'A preprint'}, 'See another article DOI 10.1000/unrelated', 'https://arxiv.org/pdf/2510.14680v1');
assert.equal(reader.doi, '');
assert.equal(reader.published, '202510');
assert.equal(reader.canonical, 'https://arxiv.org/abs/2510.14680v1');
assert.equal(reader.dateSources.published.label, 'arXiv 首次提交年月');
for (const record of [abs, html, ar5iv, reader]) {
  assert.equal(record.journal, 'arXiv');
  assert.equal(record.abbreviation, 'arXiv');
  assert.equal(record.itemType, 'preprint');
}
assert.equal(PDF.arxivPaper('https://arxiv.org.example.net/html/2510.14680'), null);
assert.equal(PDF.arxivPaper('https://arxiv.org/pdf/hep-th/9901001v1').month, '199901');
console.log('PASS arXiv PDF defaults: official abstract, versioned HTML, ar5iv month precision and direct PDF reader');

