const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),assert=require('node:assert/strict'),util=require('node:util'),{execFile}=require('node:child_process');
function makePDF(){let text='%PDF-1.4\n',offsets=[0];const stream='BT /F1 12 Tf 50 730 Td (Yanji one-click reader save) Tj ET\n';const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];objects.forEach((v,i)=>{offsets.push(Buffer.byteLength(text));text+=(i+1)+' 0 obj\n'+v+'\nendobj\n'});const xref=Buffer.byteLength(text);text+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';return Buffer.from(text)}
(async()=>{
 const root=path.resolve('work/pdf-reader-flow-'+Date.now()),extension=path.join(root,'extension'),profile=path.join(root,'profile');fs.mkdirSync(root,{recursive:true});fs.cpSync('yanji-edge',extension,{recursive:true});const manifest=JSON.parse(fs.readFileSync(path.join(extension,'manifest.json')));manifest.permissions.push('scripting');manifest.host_permissions.push('http://127.0.0.1/*');fs.writeFileSync(path.join(extension,'manifest.json'),JSON.stringify(manifest));fs.mkdirSync(path.join(profile,'Default'),{recursive:true});fs.writeFileSync(path.join(profile,'Default/Preferences'),JSON.stringify({download:{prompt_for_download:true}}));
 const nonce=crypto.randomUUID(),pdf=makePDF(),calls=[],token='a'.repeat(32),archive=path.join(root,'library'),output=path.join(root,'native.pdf'),resultFile=path.join(root,'result.json'),script=path.join(root,'reader-save.ps1');fs.mkdirSync(archive);fs.writeFileSync(script,'\uFEFF'+fs.readFileSync('zotero/reader-save.ps1','utf8'));let pdfRequests=0,status={pending:true},pdfURL,plan;
 const server=http.createServer(async(q,s)=>{
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,x-reader-test','Access-Control-Allow-Methods':'POST,OPTIONS'};if(q.method==='OPTIONS'){s.writeHead(204,headers);s.end();return}
  if(q.url==='/api'){
   if(q.headers['x-reader-test']!==nonce){s.writeHead(403,headers);s.end();return}let body='';for await(const chunk of q)body+=chunk;const data=JSON.parse(body);calls.push(data);let result;
   if(data.action==='info')result={root:archive,folders:['Journal'],folder:'Journal',abbreviation:'TEST',autoImport:true,localImport:true,pickStatus:true,readerSave:true};
   else if(data.action==='prepare'){plan=data;result={token,temporaryName:token+'/'+data.filename,autoImport:true,readerSave:true}}
   else if(data.action==='reader'){
    assert.equal(data.url,pdfURL);const request=path.join(root,'request.json');fs.writeFileSync(request,JSON.stringify({url:pdfURL,outputPath:output,resultPath:resultFile}));result={pending:true};
    util.promisify(execFile)('powershell.exe',['-NoProfile','-NonInteractive','-WindowStyle','Hidden','-ExecutionPolicy','Bypass','-File',script,'-RequestPath',request],{windowsHide:true,timeout:65000}).then(()=>{const r=JSON.parse(fs.readFileSync(resultFile,'utf8'));if(!r.ok)throw Error(r.error);const target=path.join(archive,plan.filename);fs.copyFileSync(output,target);status={path:target,attachmentKey:'PDFTEST1',parentItemKey:'PARENT01',parentTitle:'Native reader integration',stored:true}}).catch(error=>{status={error:error.message}});
   }else if(data.action==='pick-status')result=status;else result={error:'Unexpected action'};
   s.writeHead(result.error?400:200,{...headers,'Content-Type':'application/json'});s.end(JSON.stringify(result));return;
  }
  if(q.url.startsWith('/native-reader-')){pdfRequests++;s.writeHead(200,{'Content-Type':'application/pdf','Content-Length':pdf.length});s.end(pdf);return}
  s.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});s.end('<meta name="citation_title" content="Native reader integration"><meta name="citation_author" content="Alice Smith"><meta name="citation_doi" content="10.0000/native-reader"><meta name="citation_journal_title" content="Test Journal"><meta name="citation_publication_date" content="20261106"><meta name="citation_pdf_url" content="'+pdfURL+'"><h1>Native reader integration</h1><p>Article text.</p>');
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;pdfURL=base+'/native-reader-'+Date.now()+'.pdf';
 const context=await chromium.launchPersistentContext(profile,{channel:'msedge',headless:false,args:['--disable-extensions-except='+extension,'--load-extension='+extension,'--force-renderer-accessibility']});
 try{
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');await worker.evaluate(async({api,nonce})=>{await chrome.storage.local.set({settings:{...Yanji.defaults,autoSyncOnOpen:false},pdfAutoImport:true});YanjiZotero.connect=async()=>({serverID:'reader-test'});Object.defineProperty(YanjiZotero,'connection',{get:()=>({serverID:'reader-test'})});YanjiZotero.findDOI=async()=>[];YanjiZotero.write=async(p,m,data)=>{
   if (data.action === 'reader') {
     const tabs = await chrome.tabs.query({});
     const reader = tabs.find(tab => tab.url === data.url);
     const original = tabs.find(tab => tab.url === new URL('/article', api).href);
     self.readerWindow = reader.windowId;
     self.originalWindow = original.windowId;
     self.readerMime = (await chrome.scripting.executeScript({target: {tabId: reader.id}, func: () => document.contentType}))[0].result;
   }
   const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json','x-reader-test':nonce},body:JSON.stringify(data)});const value=await r.json();if(!r.ok)throw Error(value.error);return value}},{api:base+'/api',nonce});
  const article=await context.newPage();await article.goto(base+'/article');await article.waitForSelector('#yanji-root',{state:'attached'});await(await context.newCDPSession(article)).send('Browser.setDownloadBehavior',{behavior:'default'});
  const panel=await context.newPage();await panel.goto('chrome-extension://'+new URL(worker.url()).host+'/panel.html');await worker.evaluate(async url=>chrome.tabs.update((await chrome.tabs.query({})).find(t=>t.url===url).id,{active:true}),base+'/article');await panel.waitForFunction(()=>document.querySelector('#title').textContent==='Native reader integration');await panel.locator('#download-open').click();await panel.waitForFunction(()=>!document.querySelector('#download-save').disabled);await panel.evaluate(()=>{chrome.permissions.request=async()=>{throw Error('Native reader must not request downloads permission')}});await panel.locator('#download-save').click();await panel.waitForFunction(()=>document.querySelector('#download-status').textContent.includes('已保存并加入 Zotero'),null,{timeout:205000});
  const {mime, readerWindow, originalWindow, open} = await worker.evaluate(async url => ({
   mime: self.readerMime, readerWindow: self.readerWindow, originalWindow: self.originalWindow,
   open: (await chrome.tabs.query({})).some(tab => tab.url === url),
  }), pdfURL);
  assert.equal(mime, 'application/pdf', 'Can verify already loaded PDF without navigation');
  assert.notEqual(readerWindow, originalWindow, 'The reader must have a separate window');
  assert.equal(open, false, 'Close the temporary reader after successful archival');
  assert.equal(pdfRequests,1,'One PDF navigation; no independent re-download');assert.equal(calls.filter(c=>c.action==='reader').length,1);assert.equal(calls.some(c=>c.action==='pick'),false,'No manual local-file picker');assert.equal(plan.autoImport,true);assert.equal(plan.metadata.authors[0],'Alice Smith');assert.deepEqual(fs.readFileSync(path.join(archive,plan.filename)),pdf);const job=await worker.evaluate(()=>YanjiPDFDownload.latest('doi:10.0000/native-reader'));assert.equal(job.via,'reader');assert.equal(job.state,'complete');console.log('PASS one click in Yanji, real Edge reader Save As, native PDF bytes, no downloads permission, no file picker and imported-parent association');
 }finally{await context.close();await new Promise(r=>server.close(r));console.log('Flow artifacts: '+root)}
})().catch(e=>{console.error(e);process.exitCode=1});
