(() => {
 const node=document.getElementById('reader-open');let source,hint,sourceWindowId,sequence=0;
 async function context(){const generation=++sequence;source='';hint=null;node.hidden=true;const tab=await activePanelTab();if(!tab||generation!==sequence)return;sourceWindowId=tab.windowId;
  if(YanjiPDFDocument.readerTab(tab))return;
  if(YanjiPDFDocument.pdfAddress(tab.url)){source=tab.url;node.hidden=false;return;}
  if(!page)return;const data=await YanjiPDFDocument.readTab(tab.id);if(generation!==sequence)return;if(data?.ok&&data.data.sources[0]){source=data.data.sources[0].url;hint=data.data;node.hidden=false;}
 }
 node.innerHTML=Yanji.icon('preview');
 const open=async()=>{try{const url=new URL(source);if(!/^https?:$/.test(url.protocol)||url.username||url.password)throw Error('PDF 地址无效。');url.hash='';if(!await chrome.permissions.request({origins:[url.origin+'/*']}))throw Error('需要允许读取这份 PDF。');if(hint)await chrome.storage.session.set({['readerHint:'+url.href]:hint});const existing=(await chrome.tabs.query({windowId:sourceWindowId})).find(tab=>YanjiPDFDocument.readerTab(tab)&&new URL(tab.url).searchParams.get('url')===url.href);if(existing)await chrome.tabs.update(existing.id,{active:true});else await chrome.tabs.create({windowId:sourceWindowId,url:chrome.runtime.getURL('reader.html')+'?url='+encodeURIComponent(url.href)});}catch(e){document.getElementById('page-status').textContent=e.message;}};
 node.onclick=open;document.getElementById('native-pdf-open').onclick=open;
 document.addEventListener('yanji-context-changed',()=>context().catch(e=>console.error('研迹 PDF 入口',e)));
 if(!panelDockContext)chrome.tabs.onActivated.addListener(()=>context().catch(e=>console.error('研迹 PDF 入口',e)));
 context().catch(e=>console.error('研迹 PDF 入口',e));
})();
