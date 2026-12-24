const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage();
    await page.route('**/*', request => request.abort());
    await page.addScriptTag({path:path.resolve(process.env.YANJI_EDGE_SOURCE || 'yanji-edge','pdf-document.js')});
    const cases = [
      ['SciOpen BDMA', 'www.sciopen.com', '<div class="v4-art-main-right-des"><div>Received: 07 May 2026</div><div>Revised: 14 August 2026</div><div>Accepted: 15 September 2026</div><div><span>Available online:</span> 10 December 2026</div></div>', '20260915', '20261210'],
      ['Nature article info', 'www.nature.com', '<meta name="citation_publication_date" content="2027/01"><section id="article-info"><ul><li class="c-bibliographic-information__list-item">Received <time datetime="2026-05-29">29 May 2026</time></li><li class="c-bibliographic-information__list-item">Accepted<span class="u-hide">: </span><span><time datetime="2026-12-01">1 December 2026</time></span></li><li class="c-bibliographic-information__list-item">Published <time datetime="2026-12-21">21 December 2026</time></li></ul></section>', '20261201','20261221'],
      ['Springer time only', 'link.springer.com', '<section id="article-info-content"><li class="c-bibliographic-information__list-item">Accepted<time datetime="2026-09-02"></time></li><li class="c-bibliographic-information__list-item">Published: 27 Oct. 2026</li></section>', '20260902','20261027'],
      ['PLOS inline fields', 'journals.plos.org','<div class="articleinfo"><p><strong>Received: </strong>May 26, 2025; <strong>Accepted: </strong>November 18, 2025; <strong>Published: </strong>December 8, 2025</p></div>', '20251118','20251208'],
      ['Frontiers mislabelled online meta','www.frontiersin.org','<meta name="citation_online_date" content="2024/04/22"><div class="Summary__dates"><div><p>Received</p><p>25 March 2024</p></div><div><p>Accepted</p><p>22 April 2024</p></div><div><p>Published</p><p>24 May 2024</p></div></div>','20240422','20240524'],
      ['Buildings and Cities explicit history','journal-buildingscities.org','<meta name="DC.Date.dateAccepted" content="2026-06-23T09:42:17+00:00"><div><span>Submitted on Jan 26, 2026</span><span>Accepted on Jun 2, 2026</span><span>Published on Jun 23, 2026</span></div>','20260602','20260623'],
      ['Wiley subdomain', 'agupubs.onlinelibrary.wiley.com','<section class="publication-history"><div>Manuscript received: 4 May 2025</div><div>Manuscript accepted: 25 Sept. 2025</div><div>Version of Record online: 07 October 2025</div></section>', '20250925','20251007'],
      ['Magtech table', 'www.dqxxkx.cn','<table class="new_full_Article_history"><thead><tr><th>收稿日期</th><th>修回日期</th><th>录用日期</th><th>出版日期</th></tr></thead><tbody><tr><td>2025-02-12</td><td>2025-06-01</td><td>2025-09-10</td><td>2025-12-20</td></tr></tbody></table>','20250910','20251220'],
      ['Magtech publication only','www.progressingeography.com','<table class="new_full_Article_history"><tr><th>收稿日期</th><th>修回日期</th><th>出版日期</th></tr><tr><td>2025-05-12</td><td>2025-09-23</td><td>2025-11-28</td></tr><tr><th>发布日期</th></tr><tr><td>2026-01-28</td></tr></table>','','20251128'],
      ['WHU nested journal history','ch.whu.edu.cn','<div class="article-related"><h5>出版历程</h5><ul><li><b>收稿日期:</b>2024-01-12</li><li><b>录用日期:</b><span>2025年1月3日</span></li><li>网络出版日期：2025-04-15</li><li>刊出日期：2025-06-01</li></ul></div>','20250103','20250415'],
      ['Chinese paper without acceptance','www.ygxb.ac.cn','<li class="history-time"><p><span>收稿：</span>2025-01-23</p><p><span>纸质出版：</span>2025-12-07</p></li><meta name="citation_online_date" content="2026-02-09">','','20251207'],
      ['CNKI publication year only', 'kns.cnki.net', '<input type="hidden" id="article-year" value="2020"><p>2021-01-22（知网平台在线公开时间，不代表文献的发表时间）</p>','','2020'],
      ['ESSD', 'essd.copernicus.org', '<div class="article-dates">Received: 6 Jun 2025 – Revised: 15 Feb 2026 – Accepted: 19 Mar 2026 – Published: 13 Apr 2026</div>', '20260319','20260413'],
      ['Elsevier label variants','www.sciencedirect.com','<div class="ArticleDates">Received date: 3 May 2026; Revised date: 12 Jun 2026; Accepted date: 18 Jun 2026; Available online: 25 Jun 2026</div>', '20260618','20260625'],
      ['Precision and IEEE publication vs indexing','ieeexplore.ieee.org','<meta name="citation_publication_date" content="2026"><div class="document-abstract-pubdate"><span>Date of Publication:</span> 16 November 2026</div><div class="article-history">Received 10 Aug 2026; accepted 6 Nov 2026.</div><p>Date of Current Version: 22 November 2026</p>', '20261106','20261116'],
      ['Oxford split history', 'academic.oup.com', '<div class="history-entry"><span>Accepted</span><span>04 March 2026</span></div><div class="pub-date">Published: 28 March 2026</div>', '20260304','20260328'],
      ['Structured DC specific fields', 'journal.example', '<meta name="DC.Date" content="2024"><meta name="dcterms.dateAccepted" content="2026-02-29"><meta name="DC.date.accepted" content="2026-13-40"><meta name="citation_date_accepted" content="2026-01-03"><meta name="prism.publicationDate" content="2026-04-25T23:00:00-07:00">','20260103','20260425'],
      ['JATS', 'journal.example', '<article><front><article-meta><history><date date-type="received"><year>2023</year></date><date date-type="accepted"><day>3</day><month>2</month><year>2024</year></date></history><pub-date pub-type="epub"><day>21</day><month>3</month><year>2024</year></pub-date></article-meta></front></article>', '20240203','20240321'],
      ['Main schema only', 'journal.example', '<script type="application/ld+json">{"@graph":[{"@type":"Person","dateAccepted":"1999-01-02"},{"@type":"ScholarlyArticle","doi":"10.1111/not-it","dateAccepted":"2018-01-04"},{"@type":"ScholarlyArticle","identifier":"https://doi.org/10.1111/current","dateAccepted":"2025-03-01","datePublished":"2025-04-03","dateModified":"2026-01-01"}]}</script>', '20250301','20250403'],
      ['Dates from other articles', 'www.sciencedirect.com','<aside class="recommended-articles"><p>Accepted 26 Jun 2010</p></aside><div class="references"><span>Accepted 1 December 2012</span></div><section class="article-history">Received 14 May 2025; revised 17 June 2026; Available online 20 July 2026</section>', '','20260720'],
      ['Reject a translated date', 'www.mdpi.com','<section class="m-accordion__body"><span class="immersive-translate-target-wrapper">Accepted: 1 January 1999</span><li data-testid="publication-history-item">Accepted: <span>22 Dec 2026</span></li></section>', '20261222',''],
      ['Published manuscript is not acceptance','onlinelibrary.wiley.com','<div class="publication-history">Accepted manuscript online: 02 April 2025; Version of Record online: 12 April 2025</div>', '','20250412'],
      ['Invalid or unrelated source', 'journal.example','<div class="article-history">Unaccepted 3 March 2022. Accepted: 31 June 2025. Received 5 May 2025.</div><meta name="citation_online_date" content="2026-13-20"><meta name="citation_publication_date" content="2025/07/06">', '','20250706']
    ];
    const results=await page.evaluate(samples=>samples.map(([label,host,sample,expectedAccepted,expectedPublished])=>{
      const url='https://'+host+'/article/10.1111/current';
      const d=new DOMParser().parseFromString('<base href="'+url+'"><meta name="citation_title" content="Current paper"><meta name="citation_doi" content="10.1111/current">'+sample,'text/html');
      Object.defineProperty(d,"URL",{value:url,configurable:true});
      const data=YanjiPDFDocument.describe(d);
      return {label,actual:[data.accepted,data.published],expected:[expectedAccepted,expectedPublished],sources:data.dateSources};
    }),cases);
    const failed=results.filter(r=>String(r.actual)!==String(r.expected));
    assert.deepEqual(failed.map(({label,actual,expected})=>({label,actual,expected})),[]);
    for (const {actual,sources} of results) {
      for (const [i,k] of ['accepted','published'].entries()) {
        if (actual[i]) assert.equal(sources[k].value,actual[i]);
        else assert.equal(sources[k],undefined);
      }
    }
    console.log('PASS '+cases.length+' article-history layouts and source selection checks');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
