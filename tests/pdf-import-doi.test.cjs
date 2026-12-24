const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const scope = {};
vm.runInNewContext(fs.readFileSync('zotero/pdf-import-doi.js', 'utf8'), scope);
const {extract} = scope.YanjiPDFImportDOI;

function page(...lines) {
  return [612, 792, [[[[0, 0, 0, 0, lines.map(line => [line.split(' ').map(text => [
    0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, text
  ])])]]]]];
}
const ieee = '10.1109/TNNLS.2026.3748824';
assert.equal(extract({metadata: {
  Subject: 'IEEE Transactions on Neural Networks and Learning Systems; ;PP;99;' + ieee
}}), ieee.toLowerCase(), 'IEEE DOI can be absent from the first page and present in PDF Info Subject');
assert.equal(extract({metadata: {
  Subject: 'Overview of references; ;PP;99;' + ieee
}}), '', 'Arbitrary Subject strings are not IEEE publisher metadata');
assert.equal(extract({metadata: {doi: 'https://doi.org/10.1000/Encoded(17)'}}), '10.1000/encoded(17)');
assert.equal(extract({metadata: {Subject: '10.1000/Article'}}), '10.1000/article');

assert.equal(extract({pages: [page('Journal article', 'https://doi.org/10.3390/su182211829')]}),
  '10.3390/su182211829');
assert.equal(extract({pages: [page('Digital Object Identifier', '10.1109/JSTARS.2026.3755885')]}),
  '10.1109/jstars.2026.3755885', 'An explicit label and DOI can land on separate lines');
assert.equal(extract({pages: [page('Published report (DOI: 10.1000/One(17)).')]}),
  '10.1000/one(17)', 'Drop sentence punctuation and retain balanced DOI parentheses');
assert.equal(extract({pages: [page('A DOI mention 10.1000/Bare', '4. References',
  'https://doi.org/10.1000/Reference'), page('DOI: 10.1000/SecondPage')]}), '');
assert.equal(extract({pages: [page('DOI: 10.1000/Article', 'References:', 'DOI: 10.1000/Ref')]}),
  '10.1000/article');
assert.equal(extract({pages: [page('DOI: 10.1000/One', 'https://doi.org/10.1000/Two')]}),
  '', 'Disagreeing first-page labels stay unresolved');
assert.equal(extract({metadata: {DOI: '10.1000/One'}, pages: [page('DOI: 10.1000/Two')]}),
  '', 'Disagreement between metadata and first page stays unresolved');
assert.equal(extract({metadata: {DOI: '10.1000/One'}, pages: [page('DOI: 10.1000/ONE')]}),
  '10.1000/one');
assert.equal(extract({pages: [page('DOI: 10.1000/One%2FTwo')]}), '',
  'A partial match in a percent-encoded candidate is insufficient');
assert.equal(extract(null), '');
console.log('PASS local PDF DOI extraction: Zotero worker payload, IEEE PDF Info, first-page labels and conflicts');

