(() => {
  const frame=window!==window.top,element=frame?window.frameElement:null;
  const skip=frame&&!element?.matches('iframe.iframe-fixed');
  const wrapper=!frame&&/^\/doi\/(?:epub|reader)\//.test(location.pathname);
  function metadata(){
    const source=frame?window.top:window,doi=/\/doi\/(?:(?:epub|reader|full|abs|pdf)\/)?(10\..+?)\/?$/.exec(source.location.pathname)?.[1]||'';
    return {url:Yanji.cleanURL(source.location.href),title:Yanji.normalize(source.document.title),doi:Yanji.doi(doi)};
  }
  function bounds(){
    if(!frame)return {left:0,top:0,right:innerWidth,bottom:innerHeight};
    const rect=element.getBoundingClientRect(),clip={left:0,top:0,right:window.top.innerWidth,bottom:window.top.innerHeight};
    for(let node=element.parentElement;node;node=node.parentElement){const style=window.top.getComputedStyle(node),box=node.getBoundingClientRect();if(/auto|scroll|hidden|clip/.test(style.overflowY)){clip.top=Math.max(clip.top,box.top+node.clientTop);clip.bottom=Math.min(clip.bottom,box.top+node.clientTop+node.clientHeight)}if(/auto|scroll|hidden|clip/.test(style.overflowX)){clip.left=Math.max(clip.left,box.left+node.clientLeft);clip.right=Math.min(clip.right,box.left+node.clientLeft+node.clientWidth)}}
    return {left:Math.max(0,clip.left-rect.left),top:Math.max(0,clip.top-rect.top),right:Math.min(innerWidth,clip.right-rect.left),bottom:Math.min(innerHeight,clip.bottom-rect.top)};
  }
  globalThis.YanjiSage={frame:frame&&!skip,wrapper,skip,metadata,bounds};
  if(!wrapper)return;
  chrome.runtime.onMessage.addListener((message,sender,respond)=>{
    if(message.type==='PDF_DOCUMENT'){YanjiPDFDocument.prepare().then(data=>respond({ok:true,data}),error=>respond({ok:false,error:error.message}));return true;}
    if(message.type==='PDF_VIEWER'){respond({ok:true,data:{isPDF:false}});return;}
    if(message.type==='CONTEXT'){
      const meta=metadata();chrome.runtime.sendMessage({type:'PAGE_GET',meta}).then(result=>respond(result.ok?{ok:true,data:{meta,...result.data}}:result),error=>respond({ok:false,error:error.message}));return true;
    }
  });
})();
