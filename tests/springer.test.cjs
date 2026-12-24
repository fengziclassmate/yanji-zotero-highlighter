const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const sources=Object.fromEntries(['shared.js','references.js','pdf-document.js'].map(f=>[f,fs.readFileSync('yanji-edge/'+f,'utf8')]));
const refs=[
 ['Author, A. (2024). A plain reference title: With a subtitle. <a href="https://doi.org/10.1/example">https://doi.org/10.1/example</a>','A plain reference title: With a subtitle'],
 ['Author, B. (2025). Trusted structured title. <i>Journal name</i>, 12, 3.','Exact title including e.g. abbreviation'],
 ['Editor, E. (2018). In: A. One &amp; B. Two (Eds.) <i>Handbook: A chapter title</i> (pp. 1–9). Publisher.','Handbook: A chapter title'],
 ['Writer, W. (1991). Decision conferencing. In: <i>Conference proceedings</i> (pp. 1–2). Publisher.','Decision conferencing'],
 ['Documentation of a sample model. <a href="https://example.org/model">https://example.org/model</a>. [Accessed 2024]','Documentation of a sample model'],
 ['Writer, D. (2007). <i>Decision conferencing. Advances in decision analysis</i> (pp. 1–3).','Decision conferencing'],
 ['Unclear citation with no independently recoverable title',''],
 ['Writer, C. (2022). A title with <span>inline markup</span>. <i>Journal</i> 7, 2.','A title with inline markup']
];
const body='<!doctype html><meta charset="utf-8"><meta name="citation_title" content="Springer regression"><meta name="citation_online_date" content="2026/10/27"><meta name="citation_journal_title" content="Autonomous Agents and Multi-Agent Systems"><h1>Springer regression</h1><section id="article-info-content"><ul><li class="c-bibliographic-information__list-item">Received<span>: </span><time datetime="2024-09-30">30 September 2024</time></li><li class="c-bibliographic-information__list-item" id="accepted">Accepted<span>: </span><time datetime="2026-09-02">02 September 2026</time></li><li class="c-bibliographic-information__list-item">Published<span>: </span><time datetime="2026-10-27">27 October 2026</time></li></ul></section><section id="references"><ol class="c-article-references">'+refs.map(([text,title],i)=>'<li class="c-article-references__item" id="r'+i+'"><p class="c-article-references__text">'+text+'</p>'+(i===1?'<p><a href="http://scholar.google.com/scholar_lookup?title='+encodeURIComponent(title)+'&amp;author=Ignored">Google Scholar</a></p>':'')+'</li>').join('')+'</ol></section>';
(async()=>{const b=await chromium.launch({channel:'msedge',headless:true});try{
 for(const host of ['link.springer.com','link.springernature.com']){
  const p=await b.newPage();await p.route('https://'+host+'/**',r=>r.fulfill({contentType:'text/html',body}));await p.goto('https://'+host+'/article/10.1007/test');const calls=[];
  await p.exposeFunction('mockTranslate',text=>{calls.push(text);return '译文：'+text});
  await p.evaluate(()=>{self.chrome={runtime:{onMessage:{addListener(){}},sendMessage:async m=>({ok:true,data:m.type==='REF_STATE'?{enabled:true,provider:'mock'}:m.type==='REF_TRANSLATE'?await mockTranslate(m.text):true})},storage:{onChanged:{addListener(){}}}}});
  for(const f of ['shared.js','pdf-document.js','references.js'])await p.addScriptTag({content:sources[f]});
  await p.waitForFunction(()=>document.querySelectorAll('[data-yanji-ref-translation]').length===7);
  assert.deepEqual(await p.evaluate(()=>[...YanjiReferences.collect().values()].map(r=>r.title)),refs.map(r=>r[1]).filter(Boolean));
  assert.deepEqual(calls,refs.map(r=>r[1]).filter(Boolean));assert.equal(await p.locator('#r1>p.c-article-references__text>[data-yanji-ref-translation]').count(),1);
  const d=await p.evaluate(()=>YanjiPDFDocument.describe());assert.equal(d.accepted,'20260902');assert.equal(d.published,'20261027');
  await p.locator('#accepted').evaluate(n=>n.remove());assert.equal(await p.evaluate(()=>YanjiPDFDocument.describe().accepted),'','Never replace missing Accepted with Received');
  await p.close();
 }
 console.log('PASS Springer both hosts: reference row/title boundaries, Scholar metadata, book/chapter/inline titles, controls excluded and explicit Accepted/Published dates');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
