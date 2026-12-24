import * as PDF from './vendor/pdfjs/build/pdf.mjs';
PDF.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/build/pdf.worker.mjs',import.meta.url).href;
const $=id=>document.getElementById(id),source=new URL(location.href).searchParams.get('url');
let parserWorker,doc,meta,bytes,tabId,readerWindowId,scale=1,renderGeneration=0,renderQueue=Promise.resolve(),observer,visible=new Set(),models=[],currentPage=1,groups=new Map(),pendingRenders=new Map();
const status=(text,error=false)=>{$('reader-status').textContent=text;$('reader-status').className='reader-status'+(error?' error':'')};
const send=async message=>{const r=await chrome.runtime.sendMessage({...message,readerTabId:tabId});if(!r.ok)throw Error(r.error);return r.data};
const validSource=value=>{if(!URL.canParse(value))throw Error('PDF 地址无效。');const u=new URL(value);if(!/^https?:$/.test(u.protocol)||u.username||u.password)throw Error('只支持 http/https PDF 地址。');u.hash='';return u};
function origin(){return validSource(source).origin+'/*'}
async function render(number,generation=renderGeneration){
 if(generation!==renderGeneration)return;
 const model=models[number-1];if(model.canvas)return;
 const page=await doc.getPage(number),viewport=page.getViewport({scale});
 const text=await page.getTextContent();
 if(generation!==renderGeneration)return;
 const pixelScale=Math.min(devicePixelRatio||1,1.5),canvas=document.createElement('canvas');
 canvas.width=Math.ceil(viewport.width*pixelScale);canvas.height=Math.ceil(viewport.height*pixelScale);
 const layer=document.createElement('div');layer.className='textLayer';layer.style.setProperty('--total-scale-factor',String(scale));
 model.node.style.width=viewport.width+'px';model.node.style.height=viewport.height+'px';model.node.append(canvas,layer);model.canvas=canvas;model.layer=layer;
 try{
  await page.render({canvasContext:canvas.getContext('2d'),viewport,transform:pixelScale===1?null:[pixelScale,0,0,pixelScale,0,0]}).promise;
  const textLayer=new PDF.TextLayer({textContentSource:text,container:layer,viewport});await textLayer.render();
  if(generation!==renderGeneration)return;
  const paragraphs=YanjiPDFText.paragraphs(text.items,number);groups.set(number,paragraphs);
  for(const group of paragraphs){const p=document.createElement('p');p.id=group.id;p.dataset.pdfPage=String(number);layer.append(p);for(const [position,i]of group.indices.entries()){const span=textLayer.textDivs[i];if(!span)continue;span.textContent=YanjiPDFText.part(text.items[i],text.items[group.indices[position+1]]);p.append(span);}}
  model.pdfPage=page;model.renderedAt=performance.now();
  const canvases=models.filter(m=>m.canvas&&!visible.has(m.number)).sort((a,b)=>a.renderedAt-b.renderedAt);
  while(models.filter(m=>m.canvas).length>4&&canvases.length){const old=canvases.shift();old.canvas.width=old.canvas.height=0;old.canvas.remove();old.layer.remove();old.canvas=old.layer=null;old.pdfPage?.cleanup();old.pdfPage=null;}
 }catch(error){canvas.width=canvas.height=0;canvas.remove();layer.remove();model.canvas=model.layer=null;throw error;}
}
function ensure(number) {
  if (pendingRenders.has(number)) return pendingRenders.get(number);
  if (models[number-1]?.canvas) return Promise.resolve();
  const generation = renderGeneration;
  const task = renderQueue.then(()=>render(number,generation)).finally(()=>{
    if (pendingRenders.get(number) === task) pendingRenders.delete(number);
  });
  renderQueue = task.catch(error=>status(error.message,true));
  pendingRenders.set(number,task);
  return task;
}
const pageField = $("reader-page");
let requestNumber = 0, destination, scrollFrame, layingOut = false;
function displayPage(number, updateInput = true) {
  currentPage = number;
  if (updateInput) pageField.value = number;
  $("reader-prev").disabled = number <= 1;
  $("reader-next").disabled = number >= doc.numPages;
}
function measureCurrentPage() {
  scrollFrame = 0;
  if (layingOut || !doc || destination || !visible.size) return;
  // The observer preloads neighbours. Only the portion below the toolbar counts as read.
  const top = document.querySelector(".reader-toolbar").getBoundingClientRect().bottom;
  let best = currentPage, extent = 0;
  for (const number of visible) {
    const rect = models[number-1]?.node.getBoundingClientRect();
    if (!rect) continue;
    const height = Math.min(rect.bottom,innerHeight)-Math.max(rect.top,top);
    if (height > extent) { best = number; extent = height; }
  }
  if (best !== currentPage) displayPage(best,document.activeElement !== pageField);
}
function trackViewport() {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(measureCurrentPage);
}
addEventListener("scroll",trackViewport,{passive:true});
async function go(number) {
  if (!doc || !models.length || !Number.isInteger(number)) {
    pageField.value = currentPage;
    return;
  }
  const generation = renderGeneration, request = ++requestNumber;
  number = Math.max(1,Math.min(doc.numPages,number));
  destination = number;
  try {
    await ensure(number);
    if (generation !== renderGeneration || request !== requestNumber) return;
    const toolbar = document.querySelector(".reader-toolbar").getBoundingClientRect().height;
    $("pdf-pages").style.setProperty("--page-offset", (toolbar + 14)+"px");
    models[number-1].node.scrollIntoView({block:"start",behavior:"instant"});
    displayPage(number);
  } finally {
    if (request === requestNumber) destination = undefined;
  }
}
async function layout() {
  const previous = destination || currentPage, generation = ++renderGeneration;
  layingOut = true;
  observer?.disconnect();
  try {
    await renderQueue;
    if (generation !== renderGeneration) return;
    pendingRenders.clear(); visible.clear();
    const first = await doc.getPage(1);
    if (generation !== renderGeneration) return;
    const base = first.getViewport({scale:1}), container = $("pdf-pages");
    for (const model of models) {
      if (model.canvas) {
        model.canvas.width = model.canvas.height = 0;
        model.pdfPage?.cleanup();
      }
    }
    const next = document.createDocumentFragment();
    models = [];
    scale = $("reader-zoom").value === "fit" ?
      Math.min(1.6,Math.max(.25,(container.clientWidth-(innerWidth <= 800 ? 36 : 48))/base.width)) :
      Number($("reader-zoom").value);
    for (let number = 1; number <= doc.numPages; number++) {
      const node = document.createElement("section");
      node.className = "pdf-page"; node.dataset.page = number;
      node.style.width = base.width * scale + "px"; node.style.height = base.height * scale + "px";
      const heading = document.createElement("h2");
      heading.className = "pdf-page-heading"; heading.textContent = "第 " + number + " 页";
      node.append(heading); next.append(node); models.push({number,node});
    }
    container.replaceChildren(next);
    observer = new IntersectionObserver(entries=>{
      if (generation !== renderGeneration) return;
      for (const entry of entries) {
        const number = Number(entry.target.dataset.page);
        if (entry.isIntersecting) {
          visible.add(number);
          ensure(number).catch(e=>status(e.message,true));
        } else visible.delete(number);
      }
      trackViewport();
    },{rootMargin:"350px"});
    await go(previous);
    if (generation !== renderGeneration) return;
    for (const model of models) observer.observe(model.node);
    $("reader-zoom").disabled = pageField.disabled = false;
  } finally {
    if (generation === renderGeneration) layingOut = false;
  }
}
async function boot(){
 $('reader-recovery').hidden=true;const url=validSource(source);
 if(!await chrome.permissions.contains({origins:[origin()]})){$('reader-recovery').hidden=false;status('请允许研迹读取当前 PDF。');return;}
 status('正在读取 PDF…');
 const response=await fetch(url.href,{credentials:'include',cache:'force-cache',signal:AbortSignal.timeout(45000)});if(!response.ok)throw Error('PDF 读取失败（HTTP '+response.status+'），请先在来源网站完成访问验证。');
 if(Number(response.headers.get('content-length'))>100*1024*1024)throw Error('此版本支持 100 MB 以内的 PDF。');
 bytes=new Uint8Array(await response.arrayBuffer());if(bytes.length>100*1024*1024)throw Error('此版本支持 100 MB 以内的 PDF。');if(new TextDecoder().decode(bytes.subarray(0,1024)).indexOf('%PDF-')<0)throw Error('网站返回的不是 PDF，请先打开来源页面完成验证。');
 parserWorker=new Worker(new URL('./vendor/pdfjs/build/pdf.worker.mjs',import.meta.url),{type:'module',name:'Yanji PDF'});PDF.GlobalWorkerOptions.workerPort=parserWorker;
 doc=await PDF.getDocument({data:bytes.slice(),isEvalSupported:false,cMapUrl:new URL('./vendor/pdfjs/cmaps/',import.meta.url).href,cMapPacked:true,standardFontDataUrl:new URL('./vendor/pdfjs/standard_fonts/',import.meta.url).href,wasmUrl:new URL('./vendor/pdfjs/wasm/',import.meta.url).href}).promise;
 const info=await doc.getMetadata(),first=await doc.getPage(1),text=await first.getTextContent();
 const hint=(await chrome.storage.session.get('readerHint:'+url.href))['readerHint:'+url.href]||{};
 meta=YanjiPDFText.metadata(info.info,text.items.map(i=>i.str||'').join(' '),url.href,hint);
 const own=await chrome.tabs.getCurrent();
 if(meta.doi&&(!meta.published||meta.published.length<8)){
  const candidates=(await chrome.tabs.query({windowId:own.windowId})).filter(t=>t.id!==own.id&&!t.frozen&&!t.discarded&&t.status==='complete'&&t.url?.startsWith('https://dl.acm.org/doi/')&&decodeURIComponent(new URL(t.url).pathname).replace(/^\/doi\//,'').toLowerCase()===meta.doi.toLowerCase()).sort((a,b)=>(b.lastAccessed||0)-(a.lastAccessed||0));
  for(const candidate of candidates.slice(0,3))try{const r=await YanjiPDFDocument.readTab(candidate.id);if(r?.ok){meta=YanjiPDFText.metadata(info.info,text.items.map(i=>i.str||'').join(' '),url.href,r.data);break;}}catch(error){console.warn('研迹：已打开的正文页信息读取失败',error.message);}
 }
 tabId=own.id;readerWindowId=own.windowId;
 globalThis.YanjiReader={tabId,metadata:()=>({url:meta.url,title:meta.title,doi:meta.doi,sourceType:info.info.Title||meta.hasMetadata?'pdf':undefined}),document:()=>({...meta}),prepareLocate:async annotation=>{const id=annotation?.segments?.[0]?.elementId||'',page=Number(/^pdf-p(\d+)-/.exec(id)?.[1]);if(page)await go(page);},diagnostics:()=>({pages:doc.numPages,rendered:models.filter(m=>m.canvas).length,canvasBytes:models.reduce((n,m)=>n+(m.canvas?m.canvas.width*m.canvas.height*4:0),0),groups:groups.size,workerActive:!!parserWorker})};
 document.title=meta.title+' — 研迹 PDF';$('reader-title').textContent=meta.title;$('reader-title').title=meta.title;$('reader-page-count').textContent='/ '+doc.numPages;$('reader-page').max=doc.numPages;
 await layout();await import('./anchor.js');await import('./content.js');await YanjiPage.ready;await import('./reading.js');
 $('reader-notes').disabled=false;$('reader-immersive').disabled=false;status('');await send({type:'READER_READY'});
 chrome.runtime.onMessage.addListener((message,sender,respond)=>{if(message.targetReaderTab!==tabId||message.type!=='READER_BYTES')return;if(!Number.isInteger(message.offset)||message.offset<0||!Number.isInteger(message.length)||message.length<1||message.length>393216){respond({ok:false,error:'PDF 数据请求无效。'});return;}const chunk=bytes.subarray(message.offset,message.offset+message.length);let binary='';for(let i=0;i<chunk.length;i+=16384)binary+=String.fromCharCode(...chunk.subarray(i,i+16384));respond({ok:true,data:{total:bytes.length,base64:btoa(binary),length:chunk.length}});});
}
$('reader-authorize').onclick=async()=>{try{if(await chrome.permissions.request({origins:[origin()]}))await boot();else status('尚未允许读取此 PDF。',true);}catch(e){status(e.message,true)}};
const reportReader = error => status(error.message,true);
$("reader-prev").onclick = () => go((destination || currentPage)-1).catch(reportReader);
$("reader-next").onclick = () => go((destination || currentPage)+1).catch(reportReader);
pageField.onchange = () => go(pageField.valueAsNumber).catch(reportReader);
pageField.onkeydown = event => {
  if (event.isComposing) return;
  if (event.key === "Escape") { pageField.value = currentPage; pageField.blur(); }
  else if (event.key === "Enter") {event.preventDefault(); pageField.blur();}
};
$("reader-zoom").onchange = () => layout().catch(reportReader);
let readerPanelPlacement = "right";
chrome.storage.local.get("panelPlacement").then(state => {
  readerPanelPlacement = state.panelPlacement || "right";
}).catch(error => console.error("研迹面板位置", error));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.panelPlacement) readerPanelPlacement = changes.panelPlacement.newValue || "right";
});
$("reader-notes").onclick = () => {
  const opening = readerPanelPlacement === "right"
    ? chrome.sidePanel.open({windowId:readerWindowId})
    : send({type:"PANEL_DOCK_OPEN"});
  opening.catch(error => status(error.message, true));
};
$('reader-immersive').onclick=async()=>{
 $('reader-immersive').disabled=true;
 try{status('正在生成沉浸式阅读页…');const all=[];for(let number=1;number<=doc.numPages;number++){let rows=groups.get(number);if(!rows){const p=await doc.getPage(number),text=await p.getTextContent();rows=YanjiPDFText.paragraphs(text.items,number);groups.set(number,rows);}all.push(...rows);}
 const html=YanjiPDFText.html(meta,all),key=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(meta.url)))).map(v=>v.toString(16).padStart(2,'0')).join('');
 const file=await send({type:'READER_HTML',html,key}),existing=(await chrome.tabs.query({windowId:readerWindowId})).find(tab=>tab.url===file.url);if(existing)await chrome.tabs.update(existing.id,{active:true});else await chrome.tabs.create({url:file.url,windowId:readerWindowId});status('');
 }catch(e){status(e.message,true)}finally{$('reader-immersive').disabled=false;}
};
let resizeTimer;addEventListener('resize',()=>{if(!doc||$('reader-zoom').value!=='fit')return;clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>layout().catch(error=>status(error.message,true)),250);});
addEventListener('pagehide',()=>{cancelAnimationFrame(scrollFrame);clearTimeout(resizeTimer);observer?.disconnect();doc?.destroy();parserWorker?.terminate();});
boot().catch(e=>status(e.message,true));
