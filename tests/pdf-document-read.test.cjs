const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
(async()=>{
  const tabs=new Map([[1,{frozen:true}],[2,{discarded:true}],[3,{}]]),activations=[];let pending=false,cleared=0;
  const scope={URL,chrome:{tabs:{get:async id=>tabs.get(id),update:async id=>{activations.push(id);Object.assign(tabs.get(id),{frozen:false,discarded:false})},query:async()=>[...tabs.values()],sendMessage:async id=>{assert.ok(!tabs.get(id).frozen);return pending?new Promise(()=>{}):{ok:true}}}},setTimeout:fn=>setTimeout(fn,10),clearTimeout:id=>{cleared++;clearTimeout(id)}};
  vm.runInNewContext(fs.readFileSync('yanji-edge/pdf-document.js','utf8'),scope);
  for(const id of [1,2,3])assert.equal((await scope.YanjiPDFDocument.readTab(id)).ok,true);
  assert.deepEqual(activations,[1,2],'Only frozen or discarded tabs should be activated');
  pending=true;await assert.rejects(scope.YanjiPDFDocument.readTab(3),/文章页未响应/);
  assert.equal(cleared,4,'Clear all request timers on either success or timeout');
  const article={id:4,windowId:1,url:'https://www.sciencedirect.com/science/article/pii/PAPER-01'},pdf={id:5,windowId:1,url:'https://pdf.sciencedirectassets.com/123/1-s2.0-PAPER-01/main.pdf'};tabs.set(4,article);tabs.set(5,pdf);
  assert.equal((await scope.YanjiPDFDocument.articleTab(pdf)).id,4,'PDF sidebar must retain the matching article metadata');
  assert.equal((await scope.YanjiPDFDocument.articleTab(article)).id,4);
  await assert.rejects(scope.YanjiPDFDocument.articleTab({...pdf,url:pdf.url.replace('PAPER-01','OTHER')}),/对应的文章正文页/);
  const sageArticle={id:8,windowId:1,url:'https://journals.sagepub.com/doi/epub/10.1177/SAGE-TEST'},sagePDF={id:9,windowId:1,url:'https://journals.sagepub.com/doi/pdf/10.1177/SAGE-TEST'};tabs.set(8,sageArticle);tabs.set(9,sagePDF);assert.equal((await scope.YanjiPDFDocument.articleTab(sagePDF)).id,8);assert.equal(scope.YanjiPDFDocument.pdfURL('https://journals.sagepub.com/doi/reader/10.1177/SAGE-TEST?download=true&access_token=fixture').href,'https://journals.sagepub.com/doi/pdf/10.1177/SAGE-TEST?access_token=fixture','Keep access parameters while removing forced download');
  for(const value of ['https://ifaamas.org/Proceedings/aamas2026/pdfs/AIFQ1928.pdf','https://arxiv.org/pdf/2611.07854','https://openreview.net/pdf?id=fixture'])assert.equal(scope.YanjiPDFDocument.pdfAddress(value),true);assert.equal(scope.YanjiPDFDocument.pdfAddress('https://publisher.test/article'),false);
  const {ieeePDFId,ieeeArticleId,articleTab,pdfAddress}=scope.YanjiPDFDocument;
  const ieee='https://ieeexplore.ieee.org';
  assert.equal(ieeeArticleId(ieee+'/document/11806727/'), '11806727');
  assert.equal(ieeePDFId(ieee+'/stampPDF/getPDF.jsp?tp=&arnumber=11806727&ref='),'11806727');
  assert.equal(ieeePDFId(ieee+'/stamp/stamp.jsp?arnumber=08327855'),'8327855');
  assert.equal(ieeePDFId(ieee+'/ielx7/42/8452189/08327855.pdf?key=fixture'),'8327855');
  for(const bad of [ieee+'/document/11806727',ieee+'/stampPDF/getPDF.jsp?arnumber=11806727&arnumber=42',
                    ieee+'/redirect?arnumber=11806727','https://example.test/stamp/stamp.jsp?arnumber=11806727',
                    ieee+'/ielx7/42/8452189/08327855-supp.pdf'])assert.equal(ieeePDFId(bad),undefined);
  const ieeeArticle={id:10,windowId:1,url:ieee+'/document/11806727'};
  const ieeeViewer={id:11,windowId:2,url:ieee+'/ielx7/36/123/11806727.pdf'};
  tabs.set(10,ieeeArticle);tabs.set(11,ieeeViewer);
  assert.equal((await articleTab(ieeeViewer)).id,10,'IEEE reader in another window keeps the same article context');
  assert.equal((await articleTab({...ieeeViewer,url:ieee+'/ielx7/36/123/11806728.pdf'})).id,11,'Do not attach a neighbor reader to this article');
  assert.ok(pdfAddress(ieee+'/stampPDF/getPDF.jsp?arnumber=11806727'));
  console.log('PASS frozen/discarded article activation and bounded PDF metadata read');
})().catch(error=>{console.error(error);process.exitCode=1});
