const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const event=()=>{const listeners=new Set();return{addListener:fn=>listeners.add(fn),removeListener:fn=>listeners.delete(fn),fire:(...args)=>{for(const fn of listeners)fn(...args)},get count(){return listeners.size}}};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function harness({optional=false}={}){
const values={}, downloads=new Map(),calls=[],onAdded=event(),onChanged=event(),onCreated=event(),onUpdated=event(),onRemoved=event();let counter=0;
const source={id:7,windowId:1,url:'https://www.sciencedirect.com/science/article/pii/TEST-ARTICLE-01'},tabs=new Map([[7,source]]);const page={id:'test-page',url:source.url,title:'Paper',doi:'',binding:null,annotations:[]};
const session={};const chrome={runtime:{id:'test-extension',getURL:path=>'chrome-extension://test-extension/'+path},permissions:{contains:async()=>!optional||!!chrome.downloads,onAdded},storage:{session:{set:async data=>{Object.assign(session,data);calls.push({action:'progress',text:Object.values(data)[0]})},remove:async key=>delete session[key]},local:{get:async key=>Object.fromEntries((typeof key==='string'?[key]:key).filter(k=>k in values).map(k=>[k,values[k]])),set:async data=>Object.assign(values,data),remove:async key=>delete values[key]}},tabs:{get:async id=>{if(!tabs.has(id))throw Error('No tab');return tabs.get(id)},query:async()=>[...tabs.values()],sendMessage:async()=>({ok:true,data:{sources:[{url:source.url+'/pdfft?md5=synthetic&pid=main.pdf'}]}}),create:async options=>{calls.push({action:'tab-create',options});const tab={id:8,windowId:1,url:options.url};tabs.set(8,tab);setTimeout(()=>{tab.url='https://pdf.sciencedirectassets.com/271740/1-s2.0-test/1-s2.0-TEST-ARTICLE-01/main.pdf?X-Amz-Signature=synthetic';tab.status='loading';onUpdated.fire(8,{url:tab.url},tab);setTimeout(()=>{tab.status='complete';onUpdated.fire(8,{status:'complete'},tab)},10)},0);return tab},update:async(id,options)=>Object.assign(tabs.get(id),options),remove:async id=>{calls.push({action:'tab-remove',id});tabs.delete(id);onRemoved.fire(id)},onCreated,onUpdated,onRemoved}};
const enable=()=>chrome.downloads={onChanged,download:async options=>{calls.push({action:'download',options,previewStatus:tabs.get(8)?.status});const id=++counter;downloads.set(id,{id,state:'in_progress',byExtensionId:chrome.runtime.id,mime:'application/pdf',filename:'test/研迹临时/yanji-token.pdf'});return id},erase:async({id})=>{calls.push({action:'erase',id});downloads.delete(id);return[id]},cancel:async id=>{calls.push({action:'cancel',id});downloads.get(id).state='interrupted'},search:async({id})=>downloads.has(id)?[downloads.get(id)]:[]};if(!optional)enable();
const Z={connection:{serverID:'server1'},connect:async()=>{},write:async(path,method,data)=>{calls.push({action:'bridge',data});return data.action==='prepare'?{token:'token',temporaryName:'yanji-token.pdf',autoImport:data.autoImport===true}:{path:'library/test.pdf',attachmentKey:''}}};
const scope={chrome,Z,Y:{},getPage:async()=>page,getSettings:async()=>({}),S:{write:async page=>{calls.push({action:'page-write',id:page.id});return page}},pageOpen:async id=>{calls.push({action:'page-open',id})},mutate:async fn=>fn(),console:{error:()=>{}},URL,crypto:require('node:crypto').webcrypto,setTimeout,clearTimeout};vm.runInNewContext(fs.readFileSync('yanji-edge/pdf-document.js','utf8'),scope);vm.runInNewContext(fs.readFileSync('yanji-edge/journal-preferences.js','utf8'),scope);vm.runInNewContext(fs.readFileSync('yanji-edge/pdf-download.js','utf8'),scope);
const message={pageId:page.id,meta:page,url:'https://example.test/paper.pdf',tabId:7,folder:'Test',filename:'T_2026_TEST_（）Paper.pdf',journal:'Journal',abbreviation:'TEST',link:false};return{Z,api:scope.YanjiPDFDownload,documentAPI:scope.YanjiPDFDocument,chrome,downloads,calls,onAdded,onChanged,enable,message,values,tabs,onCreated};
}
function mockReaderWindows(reader) {
  let nextWindow = 80;
  reader.chrome.windows = {
    update: async () => {},
    get: async id => ({id}),
    create: async ({tabId}) => {
      const id = nextWindow++;
      const moved = {...reader.tabs.get(tabId), windowId: id, active: true};
      reader.tabs.set(tabId, moved);
      return {id, tabs: [moved]};
    },
  };
  reader.chrome.tabs.move = async (id, options) => Object.assign(reader.tabs.get(id), options);
}
(async()=>{
{
 const test=harness();
 const article='https://www.ygxb.ac.cn/cn/article/175986838';
 const pdf='https://www.ygxb.ac.cn/rc-pub/front/front-article/download/175986838/enhancedpdf/paper.pdf';
 test.message.meta.url=test.tabs.get(7).url=article;
 const other=pdf.replace('175986838','175986839');
 await assert.rejects(test.api.start({...test.message,url:other}),/不属于当前遥感学报/);
 const job=await test.api.start({...test.message,url:pdf});
 assert.equal(test.calls.find(c=>c.action==='download').options.url,pdf);
 assert.equal(test.calls.some(c=>c.action==='tab-create'),false);
 Object.assign(test.downloads.get(job.id),{state:'complete',url:pdf,finalUrl:other});
 assert.equal((await test.api.latest('test-page')).state,'error');
 assert.equal(test.calls.some(c=>c.data?.action==='finish'),false);
}
for(const [origin,doi,otherDOI] of [
 ['https://www.dqxxkx.cn','10.12082/dqxxkx.2026.260330','10.12082/dqxxkx.2026.260331'],
 ['https://www.progressingeography.com','10.18306/dlkxjz.2025.03.001','10.18306/dlkxjz.2026.08.002']
]){
 const test=harness();
 const article=origin+'/CN/'+doi;
 const pdf=origin+'/CN/PDF/'+doi;
 test.message.meta.url=test.tabs.get(7).url=article;
 const other=pdf.replace(doi,otherDOI);
 await assert.rejects(test.api.start({...test.message,url:other}),/不属于当前(?:期刊|地球信息科学学报)/);
 await assert.rejects(test.api.start({...test.message,url:pdf.replace('www.','')}),/不属于当前(?:期刊|地球信息科学学报)/);
 const job=await test.api.start({...test.message,url:pdf});
 assert.equal(test.calls.find(c=>c.action==='download').options.url,pdf);
 assert.equal(test.calls.some(c=>c.action==='tab-create'),false);
 Object.assign(test.downloads.get(job.id),{state:'complete',url:pdf,finalUrl:other});
 assert.equal((await test.api.latest('test-page')).state,'error');
 assert.equal(test.calls.some(c=>c.data?.action==='finish'),false);
}
{
 const fixture=harness();
 const pii='S2210670726009698';
 const articleURL='https://www.sciencedirect.com/science/article/pii/'+pii;
 const pdfURL='https://pdf.sciencedirectassets.com/271740/1-s2.0-demo/1-s2.0-'+pii+'/main.pdf?X-Amz-Signature=synthetic';
 const article={id:12,windowId:10,incognito:false,url:articleURL,status:'complete'};
 const detached={id:9,windowId:20,incognito:false,openerTabId:article.id,url:pdfURL,status:'complete'};
 const fake={id:13,windowId:20,incognito:false,url:articleURL.replace('www.sciencedirect.com','www.sciencedirect.com.example.test')};
 const privateCopy={id:14,windowId:20,incognito:true,url:articleURL};
 fixture.chrome.tabs.query=async query=>[privateCopy,fake,article,detached].filter(tab=>query.windowId===undefined||tab.windowId===query.windowId);
 assert.equal((await fixture.documentAPI.articleTab(detached)).id,article.id,'An isolated PDF window retains the exact article in its opener window');
 fixture.chrome.tabs.query=async query=>[privateCopy,fake,detached].filter(tab=>query.windowId===undefined||tab.windowId===query.windowId);
 await assert.rejects(fixture.documentAPI.articleTab(detached),/对应的文章正文页/,'Do not bind another profile scope or a lookalike domain');
}
const changedPrefs=harness();changedPrefs.values.journalPreferences={version:1,revision:'new',rows:[],folders:[],root:''};await assert.rejects(changedPrefs.api.start({...changedPrefs.message,journalRevision:'old'}),/期刊偏好已更新/);assert.equal(changedPrefs.calls.some(c=>c.action==='bridge'||c.action==='download'),false);
const h=harness({optional:true});await tick();h.onAdded.fire({permissions:['downloads']});await tick();h.enable();const result=await h.api.start(h.message);h.downloads.get(result.id).state='interrupted';h.downloads.get(result.id).error='SERVER_FORBIDDEN';h.onChanged.fire({id:result.id,state:{current:'interrupted'}});await tick();await tick();assert.equal(h.values['pdfDownloadJob:'+result.id].state,'error','First grant must register the download listener before starting a download');
const resume=harness();const started=await resume.api.start(resume.message);resume.downloads.get(started.id).state='interrupted';resume.downloads.get(started.id).error='SERVER_FORBIDDEN';const refreshed=await resume.api.latest('test-page');assert.equal(refreshed.state,'error','Opening dialog reconciles missed terminal events');assert.match(refreshed.error,/网站拒绝/);
const science=harness();await science.api.start({...science.message,url:science.message.meta.url+'/pdfft'});const request=science.calls.find(c=>c.action==='download');assert.equal(request.previewStatus,'complete','Do not stop the verification page while it is still loading');assert.equal(new URL(request.options.url).hostname,'pdf.sciencedirectassets.com','Resolve verification page through normal browser navigation before downloading');assert.equal(science.calls.some(c=>c.action==='tab-remove'&&c.id===8),false,'Keep readable PDF available for native export when independent download is blocked');
const stale=harness();stale.tabs.set(9,{id:9,windowId:1,status:'complete',url:'https://pdf.sciencedirectassets.com/271740/1-s2.0-TEST-ARTICLE-01/main.pdf?X-Amz-Date=20000101T000000Z&X-Amz-Expires=300'});await stale.api.start({...stale.message,url:stale.message.meta.url+'/pdfft'});assert.ok(stale.calls.some(c=>c.action==='tab-create'),'Expired signed PDF URLs must not be reused');
const frozen=harness();frozen.tabs.get(7).frozen=true;frozen.chrome.tabs.update=async(id,options)=>{Object.assign(frozen.tabs.get(id),options,{frozen:false});return frozen.tabs.get(id)};frozen.chrome.tabs.sendMessage=async()=>{assert.equal(frozen.tabs.get(7).frozen,false,'Wake the frozen article before reading PDF sources');return{ok:true,data:{sources:[]}}};await frozen.api.start({...frozen.message,url:frozen.message.meta.url+'/pdfft'});
science.downloads.get(1).state='complete';await science.api.latest('test-page');assert.ok(science.calls.some(c=>c.action==='tab-remove'&&c.id===8),'Close only the helper background PDF after successful archival');
const verification=harness();const verificationStart=verification.api.start({...verification.message,url:verification.message.meta.url+'/pdfft'});for(let i=0;i<30&&!verification.tabs.has(8);i++)await tick();assert.ok(verification.tabs.has(8));const verificationTab=verification.tabs.get(8);verificationTab.url='https://pdf.sciencedirectassets.com/craft/capi/cfts/init?p=1-s2.0-TEST-ARTICLE-01/main.pdf';verification.chrome.tabs.onUpdated.fire(8,{url:verificationTab.url},verificationTab);await tick();assert.equal(verificationTab.active,true,'Bring verification forward immediately, without waiting the 30-second deadline');await verificationStart;
const pasted=harness();await pasted.api.start({...pasted.message,url:'https://pdf.sciencedirectassets.com/271740/1-s2.0-TEST-ARTICLE-01/main.pdf?X-Amz-Date=20000101T000000Z&X-Amz-Expires=300'});assert.ok(pasted.calls.some(c=>c.action==='tab-create'),'Pasted expired main-PDF assets must renew through article gateway');assert.equal(new URL(pasted.calls.find(c=>c.action==='download').options.url).searchParams.has('X-Amz-Date'),false,'Do not download the pasted expired URL');
const wrongPaper=harness();await assert.rejects(wrongPaper.api.start({...wrongPaper.message,url:'https://pdf.sciencedirectassets.com/271740/1-s2.0-DIFFERENT/main.pdf'}),/不属于当前文章/);assert.equal(wrongPaper.calls.some(c=>c.action==='download'),false);
const html=harness();const htmlJob=await html.api.start(html.message);Object.assign(html.downloads.get(htmlJob.id),{state:'complete',mime:'text/html',filename:'yanji-token.htm'});const wrong=await html.api.latest('test-page');assert.equal(wrong.state,'error');assert.match(wrong.error,/选择已下载 PDF/);assert.equal(html.calls.some(c=>c.action==='bridge'&&c.data.action==='finish'),false);
const pendingHTML=harness();const pendingJob=await pendingHTML.api.start(pendingHTML.message);pendingHTML.downloads.get(pendingJob.id).mime='text/html';pendingHTML.onChanged.fire({id:pendingJob.id,mime:{current:'text/html'}});await tick();await tick();assert.equal(pendingHTML.values['pdfDownloadJob:'+pendingJob.id].state,'error');assert.ok(pendingHTML.calls.some(c=>c.action==='cancel'&&c.id===pendingJob.id),'Cancel HTML before the browser prompts to save a verification page');
const saved=harness();const savedTask=await saved.api.start(saved.message);Object.assign(saved.downloads.get(savedTask.id),{state:'complete',mime:'application/octet-stream'});const receipt=await saved.api.latest('test-page');assert.equal(receipt.state,'complete','Attachment downloads with a generic binary MIME are passed to the native PDF validator');assert.equal(saved.downloads.has(savedTask.id),false,'Only after transfer, erase own staging record');assert.ok(receipt.result.path);
const cleanupFailure=harness();const cleanupTask=await cleanupFailure.api.start(cleanupFailure.message);cleanupFailure.chrome.downloads.erase=async()=>{throw Error('Permission changed')};cleanupFailure.downloads.get(cleanupTask.id).state='complete';const stillSaved=await cleanupFailure.api.latest('test-page');assert.equal(stillSaved.state,'complete','History cleanup must not turn saved file into failure');assert.match(stillSaved.result.warning,/记录/);
const auto=harness();const autoTask=await auto.api.start({...auto.message,autoImport:true,metadata:{title:'Paper'}});assert.ok(autoTask.id);assert.equal(auto.calls.find(c=>c.action==='bridge'&&c.data.action==='prepare').data.autoImport,true);assert.equal(auto.calls.find(c=>c.action==='bridge'&&c.data.action==='prepare').data.metadata.title,'Paper');
const ambiguous=harness();ambiguous.message.meta.match={status:'ambiguous'};await assert.rejects(ambiguous.api.start({...ambiguous.message,autoImport:true}),/多条/);
const sage=harness();sage.message.meta.url='https://journals.sagepub.com/doi/epub/10.1177/SAGE-TEST';sage.tabs.get(7).url=sage.message.meta.url;await sage.api.start({...sage.message,url:'https://journals.sagepub.com/doi/reader/10.1177/SAGE-TEST'});assert.equal(sage.calls.find(c=>c.action==='download').options.url,'https://journals.sagepub.com/doi/pdf/10.1177/SAGE-TEST','Existing saved reader links must also resolve to actual PDFs');const sageWrong=harness();sageWrong.message.meta.url=sage.message.meta.url;sageWrong.tabs.get(7).url=sage.message.meta.url;await assert.rejects(sageWrong.api.start({...sageWrong.message,url:'https://journals.sagepub.com/doi/pdf/10.1177/OTHER'}),/不属于当前文章/);assert.equal(sageWrong.calls.some(c=>c.action==='download'),false);
const reader=harness();reader.chrome.tabs.sendMessage=async()=>({ok:true,data:{isPDF:true}});reader.tabs.set(9,{id:9,windowId:1,status:'complete',url:'https://pdf.sciencedirectassets.com/271740/1-s2.0-TEST-ARTICLE-01/main.pdf?X-Amz-Date=20000101T000000Z&X-Amz-Expires=300'});mockReaderWindows(reader);const readerScope={chrome:reader.chrome,Z:{connection:{serverID:'server1'},connect:async()=>{},write:async(p,m,data)=>{reader.calls.push({action:'native-reader',data});return data.action==='prepare'?{token:'reader-token',readerSave:true,autoImport:true}:data.action==='reader'?{pending:true}:{path:'library/reader.pdf',attachmentKey:'PDF00001'}}},getPage:async()=>reader.message.meta,mutate:async fn=>fn(),S:{write:async()=>{}},pageOpen:async()=>{},console,URL,setTimeout:(fn,ms)=>setTimeout(fn,ms===1500?0:ms),clearTimeout};vm.runInNewContext(fs.readFileSync('yanji-edge/pdf-document.js','utf8'),readerScope);vm.runInNewContext(fs.readFileSync('yanji-edge/journal-preferences.js','utf8'),readerScope);vm.runInNewContext(fs.readFileSync('yanji-edge/pdf-download.js','utf8'),readerScope);await readerScope.YanjiPDFDownload.start({...reader.message,url:reader.message.meta.url+'/pdfft',reader:true,autoImport:true,metadata:{title:'Paper'}});assert.equal(reader.calls.some(c=>c.action==='download'||c.action==='tab-create'),false,'Reuse already loaded PDF even after its URL expires; never fetch it again');assert.match(reader.calls.find(c=>c.action==='native-reader'&&c.data.action==='reader').data.url,/20000101/);assert.equal((await readerScope.YanjiPDFDownload.latest('test-page')).via,'reader');assert.equal(reader.tabs.get(9).windowId,1,'Restore the reused PDF tab to its original window');reader.chrome.tabs.sendMessage=async()=>({ok:true,data:{isPDF:false}});await assert.rejects(readerScope.YanjiPDFDownload.start({...reader.message,url:reader.message.meta.url+'/pdfft',reader:true,filename:'different.pdf'}),/不是已加载的 PDF/);assert.equal(reader.calls.filter(c=>c.action==='native-reader'&&c.data.action==='reader').length,1,'Never click save controls on an HTML or verification page');
{
 const selected=reader.message.meta.url+'/pdfft';
 reader.message.meta.url='https://doi.org/10.1016/test';
 reader.chrome.tabs.sendMessage=async()=>{throw Error('Could not establish connection. Receiving end does not exist.')};
 await readerScope.YanjiPDFDownload.start({...reader.message,url:selected,reader:true,filename:'kept.pdf'});
 assert.equal(reader.calls.filter(c=>c.action==='native-reader'&&c.data.action==='reader').length,2,'An already loaded same-PII PDF can use native verification even when the archived page has a different URL');
}
const local=harness({optional:true});const localZ=async(path,method,data)=>{local.calls.push({action:'bridge',data});return data.action==='prepare'?{token:'local-token',temporaryName:'local-token/paper.pdf',localImport:true,pickStatus:true,autoImport:true}:{path:'library/local.pdf',attachmentKey:'LOCALPDF',parentItemKey:'PARENT01'}};local.chrome.downloads=undefined;const localScope={chrome:local.chrome,Z:{connection:{serverID:'server1'},connect:async()=>{},write:localZ},getPage:async()=>local.message.meta,mutate:async fn=>fn(),S:{write:async()=>{}},pageOpen:async()=>{},console,URL,setTimeout,clearTimeout};vm.runInNewContext(fs.readFileSync('yanji-edge/journal-preferences.js','utf8'),localScope);vm.runInNewContext(fs.readFileSync('yanji-edge/pdf-download.js','utf8'),localScope);const lr=await localScope.YanjiPDFDownload.start({...local.message,localFile:true,url:'',autoImport:true,metadata:{title:'Paper'}});const receiptLocal=await localScope.YanjiPDFDownload.latest('test-page');assert.equal(receiptLocal.state,'complete');assert.equal(receiptLocal.id,lr.id);assert.equal(receiptLocal.localFile,true);assert.equal(local.calls.some(c=>c.action==='download'),false,'Local import needs no second website request or downloads permission');assert.equal(local.calls.find(c=>c.action==='bridge'&&c.data.action==='prepare').data.autoImport,true);
{const reader=harness({optional:true});mockReaderWindows(reader);reader.message.meta.url='https://onlinelibrary.wiley.com/doi/10.1111/test.0140';reader.tabs.get(7).url=reader.message.meta.url;const pdfURL='https://onlinelibrary.wiley.com/doi/pdf/10.1111/test.0140';reader.tabs.set(9,{id:9,windowId:1,url:pdfURL,status:'complete'});reader.chrome.tabs.sendMessage=async()=>({ok:true,data:{isPDF:false}});reader.Z.write=async(p,m,data)=>{reader.calls.push({action:'bridge',data});if(data.action==='prepare')return{token:'native-token',temporaryName:'native.pdf',readerSave:true};if(data.action==='reader')return{path:'library/native.pdf',attachmentKey:''};throw Error('Unexpected bridge action')};await reader.api.start({...reader.message,url:pdfURL.replace('/doi/pdf/','/doi/epdf/')+'?download=true',reader:true});assert.equal((await reader.api.latest('test-page')).state,'complete','PDF wrappers reporting text/html must use native reader verification');assert.equal(reader.calls.find(c=>c.action==='bridge'&&c.data.action==='reader').data.url,pdfURL);assert.equal(reader.calls.some(c=>c.action==='download'),false);await assert.rejects(reader.api.start({...reader.message,url:pdfURL.replace('test.0140','other'),reader:true,filename:'Other.pdf'}),/不属于当前文章/);}
{
 const tf=harness({optional:true});
 mockReaderWindows(tf);
 const doi='10.1080/test.2026.1';
 const origin='https://www-tandfonline-com-s-289.libdb.csu.edu.cn';
 const original='https://www.tandfonline.com';
 const pdf=origin+'/doi/pdf/'+doi+'?needAccess=true&role=article';
 tf.message.meta.url=original+'/doi/full/'+doi;
 tf.tabs.get(7).url=origin+'/doi/full/'+doi;
 tf.tabs.set(9,{id:9,windowId:1,url:pdf,status:'complete'});
 tf.chrome.tabs.sendMessage=async()=>{throw Error('Could not establish connection. Receiving end does not exist.')};
 tf.Z.write=async(p,m,data)=>{
  tf.calls.push({action:'bridge',data});
  if(data.action==='prepare')return{token:'taylor-native',readerSave:true};
  if(data.action==='reader')return{path:'library/taylor.pdf',attachmentKey:''};
  throw Error('Unexpected native action');
 };
 const pasted=original+'/doi/epdf/'+doi+'?needAccess=true&role=article';
 await tf.api.start({...tf.message,url:pasted,reader:true});
 assert.equal((await tf.api.latest('test-page')).via,'reader');
 assert.equal(tf.calls.find(c=>c.data?.action==='reader').data.url,pdf,'Normalize the saved ePDF URL to the live article relay with its query');
 assert.equal(tf.calls.some(c=>c.action==='download'),false);
 for(const bad of [
   pasted.replace('test.2026.1','other.1'),
   pasted.replace('www.tandfonline.com','www.tandfonline.com.example.test'),
   pasted.replace('www.tandfonline.com','www-tandfonline-com-s-289.libdb.csu.edu.cn:8443'),
   pasted.replace('/epdf/','/full/')
 ])await assert.rejects(tf.api.start({...tf.message,url:bad,reader:true,filename:'wrong.pdf'}),/不属于当前文章/);
 tf.chrome.tabs.sendMessage=async()=>({ok:true,data:{isPDF:false}});
 await assert.rejects(tf.api.start({...tf.message,url:pasted,reader:true,filename:'html.pdf'}),/不是已加载的 PDF/);
 tf.tabs.delete(9);
 tf.chrome.tabs.sendMessage=async()=>({ok:true,data:{isPDF:true}});
 tf.chrome.windows.create=async options=>{
  assert.equal(options.url,pdf);
  const tab={id:10,windowId:82,url:pdf.replace('test.2026.1','other.1'),active:true,status:'complete'};
  tf.tabs.set(tab.id,tab);
  return {id:tab.windowId,tabs:[tab]};
 };
 await assert.rejects(tf.api.start({...tf.message,url:pasted,reader:true,filename:'redirect.pdf'}),/不属于当前文章/);
 assert.equal(tf.calls.filter(c=>c.data?.action==='reader').length,1,'Never export a non-PDF or a redirect to a different article');
}
{
 const review=harness({optional:true});
 mockReaderWindows(review);
 const article='https://openreview.net/forum?id=2cYbzycSbz';
 const pdf='https://openreview.net/pdf?id=2cYbzycSbz';
 const other='https://openreview.net/pdf?id=2HIxxXIq2u';
 review.message.meta.url=review.tabs.get(7).url=article;
 review.tabs.set(9,{id:9,windowId:1,status:'complete',url:pdf});
 review.chrome.tabs.sendMessage=async()=>{throw Error('Could not establish connection. Receiving end does not exist.')};
 review.Z.write=async(p,m,data)=>{
  review.calls.push({action:'bridge',data});
  if(data.action==='prepare')return{token:'review-native',readerSave:true};
  if(data.action==='reader')return{path:'library/openreview.pdf'};
  throw Error('Unexpected native export');
 };
 await review.api.start({...review.message,url:pdf,reader:true});
 assert.equal(review.calls.find(c=>c.data?.action==='reader').data.url,pdf,'Exact OpenReview PDF can use native file verification without a content-script receiver');
 review.chrome.tabs.sendMessage=async()=>({ok:true,data:{isPDF:false}});
 await assert.rejects(review.api.start({...review.message,url:pdf,reader:true,filename:'html.pdf'}),/不是已加载的 PDF/);
 review.tabs.delete(9);
 review.chrome.tabs.sendMessage=async()=>({ok:true,data:{isPDF:true}});
 review.chrome.windows.create=async options=>{
  assert.equal(options.url,pdf);
  const tab={id:10,windowId:82,url:other,active:true,status:'complete'};
  review.tabs.set(tab.id,tab);
  return{id:tab.windowId,tabs:[tab]};
 };
 await assert.rejects(review.api.start({...review.message,url:pdf,reader:true,filename:'redirect.pdf'}),/PDF 阅读器跳转到其他地址/);
 assert.equal(review.calls.filter(c=>c.data?.action==='reader').length,1,'Do not export HTML or a different OpenReview submission');
}
{
 const html=harness({optional:true});
 html.message.meta.url=html.tabs.get(7).url='https://example.test/article';
 mockReaderWindows(html);
 html.tabs.set(9,{id:9,windowId:1,url:html.message.url,status:'complete'});
 html.chrome.tabs.sendMessage=async()=>({ok:true,data:{isPDF:false}});
 html.Z.write=async(p,m,data)=>{
  html.calls.push({action:'bridge',data});
  if(data.action==='prepare')return{token:'native-token',readerSave:true};
  throw Error('Unexpected native export');
 };
 await assert.rejects(html.api.start({...html.message,reader:true}),/不是已加载的 PDF/);
 assert.equal(html.calls.some(c=>c.action==='bridge'&&c.data.action==='reader'),false);
}
console.log('PASS download reconciliation, ScienceDirect reader/capture, Wiley exact PDF reader and HTML rejection');
})().catch(error=>{console.error(error);process.exitCode=1});
