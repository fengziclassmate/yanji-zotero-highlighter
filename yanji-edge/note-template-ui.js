(() => {
  const node=id=>document.getElementById("note-template-"+id);
  let current,preview,sequence=0,working=false,existing;
  const status=(text,error=false)=>{node("status").textContent=text;node("status").className="status"+(error?" error":"");};
  const update=()=>{node("render").disabled=working||!node("select").value;node("create").disabled=working||!preview;node("refresh").disabled=working;node("select").disabled=working;};
  function clearPreview(){preview=null;node("preview").hidden=true;node("preview").removeAttribute("srcdoc");update();}
  function previewHTML(html){
    const doc=new DOMParser().parseFromString(html,"text/html");
    doc.querySelectorAll("script,iframe,object,embed,base,meta,link,form").forEach(n=>n.remove());
    for(const element of doc.querySelectorAll("*"))for(const attr of [...element.attributes])if(/^on/i.test(attr.name)||["srcdoc","srcset"].includes(attr.name))element.removeAttribute(attr.name);
    for(const image of doc.querySelectorAll("img"))if(!/^data:image\//i.test(image.getAttribute("src")||"")){const alt=image.getAttribute("alt");if(alt){const text=doc.createElement("span");text.textContent=alt;image.replaceWith(text);}else image.remove();}
    html=[...doc.head.querySelectorAll("style")].map(n=>n.outerHTML).join("")+doc.body.innerHTML;
    return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:;"><meta name="referrer" content="no-referrer"><style>body{margin:18px;font:14px/1.7 \"Segoe UI\",\"Microsoft YaHei\",sans-serif;color:#1c2024;overflow-wrap:anywhere}h1{font-size:20px}h2{font-size:17px}h3{font-size:15px}table{border-collapse:collapse;max-width:100%}td,th{border:.5px solid #d9d9e0;padding:6px}img{max-width:100%}a{color:inherit}blockquote{margin-left:12px;padding-left:12px;border-left:2px solid #d9d9e0}</style></head><body>'+html+'</body></html>';}
  async function readTemplates(){
    const own=++sequence;working=true;clearPreview();status("读取 Zotero 模板…");
    try{
      const result=await send({type:"NOTE_TEMPLATE_LIST",pageId:current.id});
      if(own!==sequence||!node("dialog").open)return;
      existing=result.existing||null;node("view").hidden=!existing?.noteKey;
      node("existing").hidden=!existing;node("existing").textContent=existing?"已有模板笔记，继续更新同一份笔记。":"";
      node("create").textContent=existing?"更新笔记":"创建笔记";
      node("select").replaceChildren(new Option("选择笔记模板",""),...(result.templates||[]).map(row=>new Option(row.label||row.name,row.name)));
      const saved=(await chrome.storage.local.get("noteTemplateDefault")).noteTemplateDefault;
      const name=existing?.templateName||saved;if(name&&[...node("select").options].some(row=>row.value===name))node("select").value=name;
      if(!result.available)status("请在 Zotero 启用 Better Notes 并配置文献模板。",true);
      else if(!result.templates?.length)status("Zotero 中没有可用的文献模板。",true);
      else status("");
    }catch(error){if(own===sequence)status(error.message,true);}
    finally{if(own===sequence){working=false;update();}}
  }
  node("open").innerHTML=Y.icon("template");node("close").innerHTML=Y.icon("close");node("refresh").innerHTML=Y.icon("refresh");
  node("open").onclick=()=>{if(!page)return;current=structuredClone(page);existing=null;node("dialog").showModal();readTemplates();};
  node("close").onclick=()=>node("dialog").close();node("refresh").onclick=readTemplates;
  node("dialog").onclose=()=>{sequence++;working=false;preview=null;node("preview").removeAttribute("srcdoc");};
  node("select").onchange=()=>{sequence++;working=false;clearPreview();status("");};
  node("render").onclick=async()=>{
    const own=++sequence,name=node("select").value;if(!name||!current)return;working=true;clearPreview();status("生成预览…");
    try{const result=await send({type:"NOTE_TEMPLATE_PREVIEW",pageId:current.id,meta:current,templateName:name});if(own!==sequence||!node("dialog").open)return;preview=result;node("preview").srcdoc=previewHTML(result.html);node("preview").hidden=false;status("");await chrome.storage.local.set({noteTemplateDefault:name});}
    catch(error){if(own===sequence)status(error.message,true);}
    finally{if(own===sequence){working=false;update();}}
  };
  node("create").onclick=async()=>{
    if(!preview||working)return;const own=++sequence;working=true;update();status("写入 Zotero…");
    try{const result=await send({type:"NOTE_TEMPLATE_APPLY",pageId:current.id,meta:current,token:preview.token});if(own!==sequence||!node("dialog").open)return;existing={noteKey:result.noteKey,templateName:node("select").value};node("view").hidden=false;node("create").textContent="更新笔记";status(result.pending?"笔记已创建，仍有新标注待更新。":result.unchanged?"内容未变化，沿用同一份笔记。":"已更新到对应文献的笔记。");}
    catch(error){if(own===sequence)status(error.message,true);}
    finally{if(own===sequence){working=false;update();}}
  };
  node("view").onclick=async()=>{if(!existing?.noteKey)return;try{await send({type:"NOTE_TEMPLATE_OPEN",noteKey:existing.noteKey});}catch(error){status(error.message,true);}};
  document.addEventListener("yanji-context-changed",()=>{node("open").disabled=!page||!/^https?:|^file:/.test(page.url);if(node("dialog").open&&page?.id!==current?.id){node("dialog").close();}});
})();
