const assert=require('node:assert/strict'),fs=require('node:fs'),{chromium}=require('playwright');
(async()=>{const b=await chromium.launch({channel:'msedge',headless:true});try{const p=await b.newPage();const html='<!doctype html><meta charset="utf-8"><title>Research title | Proceedings of a Conference</title><meta property="og:title" content="Research title | Proceedings of a Conference"><meta name="dc.Date" content="2024-02-01"><meta name="dc.Identifier" content="record-id"><meta name="dc.Identifier" content="10.65109/FIXTURE"><h1>Research title</h1><div class="core-published"><span class="label">Published</span>: <span class="core-date-published">24 May 2026</span><a href="#core-history">Publication History</a></div><div id="core-history"><h2>Publication History</h2><div><b class="core-label">Published</b>: 24 May 2026</div></div><span property="author" typeof="Person" role="listitem"><a><span property="givenName">Alice</span> <span property="familyName">Smith</span></a><div typeof="Person"><span property="givenName">Alice</span><span property="familyName">Smith</span></div></span><span property="author" typeof="Person" role="listitem"><a><span property="givenName">Bob</span> <span property="familyName">Jones</span></a></span><div class="core-self-citation"><div typeof="Book"><a property="name">AAMAS 2026: Proceedings of a Conference</a></div><span property="pageStart">929</span><span property="pageEnd">937</span><a href="https://doi.org/10.65109/FIXTURE">DOI</a></div><a href="/doi/pdf/10.65109/FIXTURE">PDF</a><a href="/doi/epdf/10.65109/FIXTURE">eReader</a><a href="/doi/pdf/10.65109/OTHER">Reference PDF</a>';
await p.route('https://dl.acm.org/**',r=>r.fulfill({contentType:'text/html',body:html}));await p.goto('https://dl.acm.org/doi/10.65109/FIXTURE');await p.addScriptTag({content:fs.readFileSync('yanji-edge/pdf-document.js','utf8')});let d=await p.evaluate(()=>YanjiPDFDocument.describe());assert.equal(d.title,'Research title');assert.equal(d.published,'20260524');assert.equal(d.accepted,'');assert.equal(d.itemType,'conferencePaper');assert.equal(d.abbreviation,'AAMAS');assert.equal(d.conferenceYear,'2026');assert.equal(d.conferenceCode,'AAMAS2026');assert.equal(d.pages,'929-937');assert.equal(d.hasMetadata,true);assert.deepEqual(d.authors,['Alice Smith','Bob Jones']);assert.deepEqual(d.sources.map(r=>r.url),['https://dl.acm.org/doi/pdf/10.65109/FIXTURE']);await p.evaluate(()=>document.querySelector('#core-history').insertAdjacentHTML('beforeend','<div>Received: 30 September 2024</div><div>Accepted: 02 April 2026</div>'));assert.equal(await p.evaluate(()=>YanjiPDFDocument.describe().accepted),'20260402');await p.evaluate(()=>{document.querySelector('#core-history').remove();document.querySelector('.core-published').remove()});assert.equal(await p.evaluate(()=>YanjiPDFDocument.describe().published),'','Never turn Received dc.Date into publication');
const aamasProceedings = 'International Conference on Autonomous Agents and Multiagent Systems';
for (const [venue, edition] of [
  ['AAMAS-2025: Proceedings of the 2025 ' + aamasProceedings, '2025'],
  ['Proceedings of the 24th ' + aamasProceedings, '2025'],
  ['Proceedings of the 25th ' + aamasProceedings, '2026'],
  ['Proceedings of the ' + aamasProceedings + ' (AAMAS ’25)', '2025'],
  ['AAMAS: Proceedings of the ' + aamasProceedings + ' (catalog updated in 2026)', '']
]) {
  await p.evaluate(venue => {
    document.querySelector('.core-self-citation [property="name"]').textContent = venue;
    let publication = document.querySelector('meta[name="citation_publication_date"]');
    if (!publication) {
      publication = document.createElement('meta');
      publication.name = 'citation_publication_date';
      document.head.append(publication);
    }
    publication.content = '2027-01-05';
  }, venue);
  d = await p.evaluate(() => YanjiPDFDocument.describe());
  assert.equal(d.abbreviation, 'AAMAS', venue);
  assert.equal(d.itemType, 'conferencePaper', venue);
  assert.equal(d.conferenceYear, edition, venue);
  assert.equal(d.conferenceCode, edition ? 'AAMAS' + edition : undefined, venue);
  assert.equal(d.published, '20270105', 'Do not substitute the conference year for the publication date');
}
await p.evaluate(() => document.querySelector('meta[name="citation_publication_date"]').remove());
const proceedings = 'Proceedings of the 35th ACM International Conference on Information and Knowledge Management';
for (const mark of ["'", '’']) {
  await p.evaluate(({mark, proceedings}) => {
    document.querySelector('.core-self-citation [property="name"]').textContent = 'CIKM ' + mark + '26: ' + proceedings;
    let venue = document.querySelector('meta[name="citation_conference_title"]');
    if (!venue) {
      venue = document.createElement('meta');
      venue.name = 'citation_conference_title';
      document.head.append(venue);
    }
    venue.content = proceedings;
  }, {mark, proceedings});
  d = await p.evaluate(() => YanjiPDFDocument.describe());
  assert.equal(d.journal, proceedings);
  assert.equal(d.itemType, 'conferencePaper');
  assert.equal(d.abbreviation, 'CIKM');
  assert.equal(d.conferenceYear, '2026');
  assert.equal(d.conferenceCode, 'CIKM2026');
  assert.equal(d.published, '', 'The conference year does not invent the publication date');
}
await p.evaluate(proceedings => {
  document.querySelector('.core-self-citation').remove();
  document.querySelector('meta[name="citation_conference_title"]').content = "CIKM '26: " + proceedings;
}, proceedings);
d = await p.evaluate(() => YanjiPDFDocument.describe());
assert.equal(d.abbreviation, 'CIKM', 'Also read the explicit conference metadata without the self-citation block');
assert.equal(d.conferenceCode, 'CIKM2026');
await p.evaluate(() => {
  document.querySelector('meta[name="citation_conference_title"]').content = 'AAMAS 2025';
  const conflicting = document.createElement('meta');
  conflicting.name = 'citation_journal_abbrev';
  conflicting.content = 'AAMAS 2026';
  document.head.append(conflicting);
});
d = await p.evaluate(() => YanjiPDFDocument.describe());
assert.equal(d.conferenceYear, '', 'Conflicting edition evidence should not select an arbitrary folder');
assert.equal(d.conferenceCode, undefined);
d = await p.evaluate(() => {
  document.querySelector('meta[name="dc.Date"]').remove();
  const documentSource = document.createElement('meta');
  documentSource.name = 'yanji-source-url';
  documentSource.content = 'https://ifaamas.org/Proceedings/aamas2025/pdfs/p960.pdf';
  document.head.append(documentSource);
  document.querySelector('meta[name="citation_conference_title"]').content = 'AAMAS ’04';
  const url = 'file:///rendered-paper.html';
  return YanjiPDFDocument.describe({
    URL: url, baseURI: url, title: document.title,
    querySelector: document.querySelector.bind(document),
    querySelectorAll: document.querySelectorAll.bind(document)
  });
});
assert.equal(d.conferenceYear, '2025', 'The official paper PDF path takes precedence over conflicting posted metadata');
assert.equal(d.conferenceCode, 'AAMAS2025');
assert.equal(d.abbreviation, 'AAMAS');
assert.equal(d.published, '', 'The official PDF directory identifies the edition only');
for (const [venue, expected] of [
  ["CIKM 2026: " + proceedings,'CIKM2026'],
  ["KDD '25: Proceedings of the 31st ACM SIGKDD Conference on Knowledge Discovery and Data Mining",'KDD2025'],
  ["MM '24: Proceedings of the 32nd ACM International Conference on Multimedia",'ACMMM2024'],
  ["Proceedings of The ACM Web Conference 2026",'WWW2026'],
  ["ACM SIGMOD/PODS '26: Proceedings of the ACM International Conference on Management of Data",'SIGMOD2026'],
  ["2025 ISPRS Geospatial Week",'ISPRSGSW2025'],
  ["2026 ISPRS Congress",'ISPRSCONGRESS2026'],
  ["Proceedings of the 2025 ACM SIGSPATIAL International Conference on Advances in Geographic Information Systems",'SIGSPATIAL2025']
]) {
  await p.evaluate(venue => {
    document.querySelector('meta[name="citation_conference_title"]').content = venue;
    document.querySelector('meta[name="citation_journal_abbrev"]')?.remove();
    document.querySelector('meta[name="yanji-source-url"]')?.remove();
  }, venue);
  d=await p.evaluate(()=>YanjiPDFDocument.describe());
  assert.equal(d.conferenceCode,expected,venue);
  assert.equal(d.itemType,'conferencePaper');
}
await p.evaluate(()=>{
  document.querySelector('meta[name="citation_conference_title"]').content = 'ACM SIGMOD International Conference on Management of Data';
  const publication=document.createElement('meta');
  publication.name='citation_publication_date';publication.content='2025-12-03';
  document.head.append(publication);
});
d=await p.evaluate(()=>YanjiPDFDocument.describe());
assert.equal(d.abbreviation,'SIGMOD');
assert.equal(d.conferenceYear,'','Early publication is not the formal SIGMOD edition');
assert.equal(d.published,'20251203');
const ieeeURL='https://ieeexplore.ieee.org/document/11018174';
await p.route(ieeeURL, r=>r.fulfill({contentType:'text/html',body:`<!doctype html><title>IEEE paper</title>
  <script>xplGlobal.document.metadata={"isJournal":false,"title":"IEEE paper","publicationTitle":"2025 IEEE International Conference on Robotics and Automation (ICRA)","displayPublicationDate":"02 January 2026"};</script>`}));
await p.goto(ieeeURL);await p.addScriptTag({content:fs.readFileSync('yanji-edge/pdf-document.js','utf8')});
d=await p.evaluate(()=>YanjiPDFDocument.describe());
assert.equal(d.conferenceCode,'ICRA2025','IEEE formal edition takes precedence over publication date');
assert.equal(d.published,'20260102');
assert.equal(d.itemType,'conferencePaper');
await p.evaluate(()=>{
  const venue=document.createElement('meta');
  venue.name='citation_conference_title';venue.content='ICRA 2026';
  document.head.append(venue);
});
d=await p.evaluate(()=>YanjiPDFDocument.describe());
assert.equal(d.conferenceCode,undefined,'Conflicting structured edition years cannot choose a destination');
assert.equal(d.conferenceEditionConflict,true);
console.log('PASS ACM core markup, dates, authors, AAMAS edition and official PDF source, CIKM short year and own-PDF URL');}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
