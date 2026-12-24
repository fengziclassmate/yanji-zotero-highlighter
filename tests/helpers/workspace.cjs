const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const assert = require('node:assert/strict');
const titleA="How urban green space shapes everyday mobility: Evidence from 26 cities";
const titleB="Urban heat exposure and accessibility";
const titleC="No annotation yet";
async function workspace(chromium, run) {
 const root=path.resolve('work');
 fs.mkdirSync(root,{recursive:true});
 const profile=fs.mkdtempSync(path.join(root,'workspace-'));
 const server=http.createServer((req,res)=>{
  const suffix=req.url==='/b'?'b':req.url==='/c'?'c':'a',title={a:titleA,b:titleB,c:titleC}[suffix];
  res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});
  res.end('<!doctype html><meta charset="utf-8"><title>'+title+'</title><meta name="citation_title" content="'+title+'"><meta name="citation_doi" content="10.0000/urban.2026.'+suffix+'"><meta name="citation_journal_title" content="Urban Climate"><meta name="citation_publication_date" content="2026-11-05"><meta name="citation_pdf_url" content="/article.pdf"><h1>'+title+'</h1><div class="article-history">Received 15 July 2026, Accepted 27 October 2026, Available online 5 November 2026</div><p>Urban residents travel to public parks on weekdays and weekends.</p>');
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const errors=[],outgoing=[];
 let ctx;
 try{
  const src=path.resolve('yanji-edge');
  ctx=await chromium.launchPersistentContext(profile,{channel:'msedge',headless:true,viewport:{width:1120,height:820},args:['--disable-extensions-except='+src,'--load-extension='+src]});
  ctx.setDefaultTimeout(9000);
  ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  await ctx.route(/^https?:\/\//,r=>{
   if(r.request().url().startsWith(base+'/'))return r.continue();
   outgoing.push(new URL(r.request().url()).origin);return r.abort();
  });
  const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker');
  const ext='chrome-extension://'+new URL(worker.url()).host;
  await worker.evaluate(async base=>{
   const test={...Yanji.defaults,autoSyncOnOpen:false};
   const data={settings:test,indexVersion:1,'uiZoom:panel':100,'uiZoom:options':100,referenceTranslation:{enabled:false,titleEnabled:false,recommendedEnabled:false,citedByEnabled:false}};
   for(let i=0;i<109;i++){
    const id='doi:10.0000/library-'+i;
    const url=base+'/saved/'+i,title=i===92?'Spatial equity in Shanghai':'Remote sensing of urban spaces '+i;
    data['meta:'+id]={id,url,title,doi:'10.0000/library-'+i,count:2,updatedAt:new Date(1760000000000-i).toISOString(),categories:{content:2}};
    const later='later:'+i;
    data[later]={url,title,addedAt:new Date(1760000000000-i).toISOString()};
   }
   await chrome.storage.local.set(data);
   YanjiZotero.connect=async()=>({serverID:'local-test'});
   Object.defineProperty(YanjiZotero,'connection',{get:()=>({serverID:'local-test'})});
   YanjiZotero.findDOI=async()=>[];
   YanjiZotero.read=async()=>{throw Error('Unexpected library read')};
   YanjiZotero.write=async(url,method,d)=>{
    if(d.action==='info'){
     if(self.failInfo)throw Error('Zotero 暂时不可用');
     return {root:'D:\\TestLibrary',folders:['','0-Elsevier','0-Elsevier/UC','Other'],abbreviation:'UC',folder:'0-Elsevier/UC',localImport:true,autoImport:true,classifiedFolders:true};
    }
    throw Error('Unexpected write');
   };
  },base);
  const tabs={};
  for(const slug of ['a','b','c']){
   const pg=await ctx.newPage();await pg.goto(base+'/'+slug,{waitUntil:'networkidle'});
   await pg.waitForSelector('#yanji-root',{state:'attached'});tabs[slug]=pg;
  }
  const panel=await ctx.newPage();
  await panel.setViewportSize({width:390,height:970});
  await panel.goto(ext+'/panel.html',{waitUntil:'networkidle'});
  async function select(slug){
   await worker.evaluate(async url=>chrome.tabs.update((await chrome.tabs.query({})).find(tab=>tab.url===url).id,{active:true}),base+'/'+slug);
   await panel.waitForFunction(title=>document.querySelector('#title').textContent===title,{a:titleA,b:titleB,c:titleC}[slug]);
  }
  await select('a');
  async function seed(count=105){
   await panel.evaluate(async count=>{
    const en='The difference in park access was more pronounced on weekdays. Transit access was the strongest predictor.';
    const rows=Array.from({length:count},(_,i)=>{
     const quote=i===0?'工作日的公园可达性差异更明显。':i===1?'仅使用静态的人口分布可能低估某些街区居民的实际暴露。':i===2?'步行时间与公共交通频次共同决定了绿地的服务范围。':'城市绿地供给与居民日常出行特征 '+i;
     return {id:'sample-'+i,category:settings.categories[i%9].id,quote,comment:i===0?'对比工作日与周末，控制居住区的区位差异。':i===91?'外部验证 关键样本':'',url:page.url,createdAt:'2026-11-01',updatedAt:'2026-11-01',segments:[{index:i,heading:['Results','Limitations','Methods'][i%3],translated:true,original:en,text:quote,quote,sentencePairs:i===0?[{index:0,chinese:quote,english:[en.split('. ')[0]+'.']}]:[]}]};
    });
    const modified={...page,annotations:rows,updatedAt:new Date().toISOString(),binding:{serverID:'local-test',itemKey:'PAPER001',title:page.title,via:'doi'},match:{status:'linked'},sync:{status:'synced',noteKey:'NOTE0001',count,unchanged:false}};
    await chrome.storage.local.set({['page:'+page.id]:modified});
   },count);
   await panel.waitForFunction(n=>document.querySelectorAll('.annotation').length===Math.min(n,50),count);
  }
  async function options(hash='categories'){
    const pg=await ctx.newPage();
    await pg.goto(ext+'/options.html#'+hash,{waitUntil:'networkidle'});
    await pg.waitForSelector('#categories .name',{state:'attached'});return pg;
  }
  await run({ctx,worker,base,ext,errors,panel,select,seed,options,tabs});
  assert.deepEqual(errors,[],'No unhandled page errors');
  assert.deepEqual(outgoing,[],'No third party or live Zotero requests');
 }finally{
  await ctx?.close();await new Promise(r=>server.close(r));
  if(path.dirname(profile)===root&&path.basename(profile).startsWith('workspace-'))fs.rmSync(profile,{recursive:true,force:true});
 }
}
module.exports={workspace,titleA,titleB};
