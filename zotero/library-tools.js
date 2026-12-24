var YanjiLibraryTools = (() => {
  const path="/yanji/library-tools",previews=new Map(),maxLength=200000,maxAge=10*60*1000;
  let previewBusy=false,generation=0;
  const fail=(message,code,status=400)=>Object.assign(Error(message),{code,status});
  function libraryItem(key){
    if(typeof key!=="string"||!/^[A-Z0-9]{8}$/.test(key))throw fail("文献条目无效。","INVALID_ITEM");
    const item=Zotero.Items.getByLibraryAndKey(Zotero.Libraries.userLibraryID,key);
    if(!item||item.deleted||item.libraryID!==Zotero.Libraries.userLibraryID)throw fail("未找到个人文库中的条目。","INVALID_ITEM");
    return item;
  }
  function parent(key){
    const item=libraryItem(key);
    if(!item.isRegularItem())throw fail("请选择文献上级条目。","INVALID_ITEM");
    return item;
  }
  async function select(item){
    const pane=Zotero.getActiveZoteroPane();
    if(!pane?.selectItems)throw fail("请先打开 Zotero 主窗口。","ZOTERO_WINDOW_REQUIRED");
    await pane.selectItems([item.id]);
    Zotero.getMainWindow?.()?.focus();
  }
  async function openItem(data){const item=parent(data.itemKey);await select(item);return{opened:true,itemKey:item.key};}
  async function openNote(data){
    const note=libraryItem(data.itemKey);
    if(!note.isNote()||!note.parentItemID)throw fail("请选择文献下的子笔记。","INVALID_NOTE");
    const item=await Zotero.Items.getAsync(note.parentItemID);
    if(!item||item.deleted||item.libraryID!==Zotero.Libraries.userLibraryID||!item.isRegularItem())throw fail("笔记的上级文献已不存在。","INVALID_NOTE");
    await select(note);return{opened:true,itemKey:note.key,parentItemKey:item.key};
  }
  function templateAPI(){
    const api=Zotero.BetterNotes?.api?.template;
    return api&&["getTemplateKeys","getTemplateText","runItemTemplate"].every(name=>typeof api[name]==="function")?api:null;
  }
  function templateNames(api){
    const keys=api.getTemplateKeys();
    if(!Array.isArray(keys))throw fail("无法读取 Better Notes 模板列表。","TEMPLATE_LIST_ERROR");
    return [...new Set(keys.filter(name=>typeof name==="string"&&/^\[item\]/i.test(name)&&name.length<=500&&!/[\u0000-\u001f\u007f]/.test(name)))];
  }
  function templates(){
    const api=templateAPI();
    if(!api)return{available:false,templates:[],reason:"请在 Zotero 启用 Better Notes，并等待模板加载完成。"};
    return{available:true,templates:templateNames(api).map(name=>({name,label:name.replace(/^\[item\]\s*/i,"")||name}))};
  }
  function templateText(api,name){
    if(typeof name!=="string"||name.length>500||!/^\[item\]/i.test(name)||!templateNames(api).includes(name))throw fail("未找到所选文献模板。","TEMPLATE_NOT_FOUND");
    const source=api.getTemplateText(name);
    if(typeof source!=="string"||!source.trim())throw fail("所选模板没有内容。","TEMPLATE_EMPTY");
    if(source.length>maxLength)throw fail("模板内容超过预览长度限制。","TEMPLATE_TOO_LONG");
    return source;
  }
  const response=(token,row)=>({token,html:row.html,templateName:row.templateName,itemKey:row.itemKey});
  async function preview(data){
    const item=parent(data.itemKey),api=templateAPI();
    if(!api)throw fail("请先启用 Better Notes 模板功能。","BETTER_NOTES_UNAVAILABLE");
    const source=templateText(api,data.templateName);
    if(previewBusy)throw fail("另一个模板正在预览，请等待完成。","TEMPLATE_BUSY",409);
    const run=generation;previewBusy=true;
    try{
      // dryRun uses the user's template engine; it does not sandbox template scripts.
      const html=await api.runItemTemplate(data.templateName,{itemIds:[item.id],dryRun:true});
      if(run!==generation)throw fail("配套插件已重新加载，请重新预览。","PREVIEW_EXPIRED");
      if(source!==templateText(api,data.templateName))throw fail("模板已改变，请重新预览。","PREVIEW_CHANGED");
      if(typeof html!=="string"||/Template Preview Error\s*:/i.test(html))throw fail("Better Notes 模板预览失败，请在模板编辑器检查。","TEMPLATE_RENDER_FAILED");
      if(!html.trim())throw fail("模板没有生成笔记内容。","TEMPLATE_EMPTY");
      if(html.length>maxLength)throw fail("生成的笔记超过预览长度限制。","TEMPLATE_TOO_LONG");
      const now=Date.now();for(const[token,row]of previews)if(now-row.at>=maxAge)previews.delete(token);
      while(previews.size>=5)previews.delete(previews.keys().next().value);
      const token=Zotero.Utilities.randomString(32),row={html,source,templateName:data.templateName,itemKey:item.key,at:now};
      previews.set(token,row);return response(token,row);
    }finally{previewBusy=false;}
  }
  function verifyPreview(data){
    parent(data.itemKey);
    if(typeof data.token!=="string"||!/^[A-Za-z0-9]{32}$/.test(data.token))throw fail("模板预览凭据无效，请重新预览。","PREVIEW_NOT_FOUND");
    const row=previews.get(data.token);
    if(!row)throw fail("模板预览已失效，请重新预览。","PREVIEW_NOT_FOUND");
    if(Date.now()-row.at>=maxAge){previews.delete(data.token);throw fail("模板预览已过期，请重新预览。","PREVIEW_EXPIRED");}
    if(row.itemKey!==data.itemKey)throw fail("预览不属于当前文献，请重新预览。","PREVIEW_ITEM_MISMATCH");
    const api=templateAPI();
    if(!api)throw fail("Better Notes 模板功能尚未就绪。","BETTER_NOTES_UNAVAILABLE");
    if(row.source!==templateText(api,row.templateName)){previews.delete(data.token);throw fail("模板已改变，请重新预览。","PREVIEW_CHANGED");}
    return response(data.token,row);
  }
  function Endpoint(){}
  Endpoint.prototype={supportedMethods:["POST"],supportedDataTypes:["application/json"],async init({headers,data}){
    const request={headers:new Headers(headers),searchParams:new URLSearchParams()};
    if(!headers["zotero-allowed-request"]||headers.origin&&!/^chrome-extension:\/\/[a-z]+$/.test(headers.origin))return[403,"application/json",JSON.stringify({error:"仅接受本机扩展请求。"})];
    if(request.headers.get("Zotero-Server-ID")!==Zotero.Server.LocalAPI.getServerID())return[409,"application/json",JSON.stringify({error:"Zotero 文献库已改变，请重新连接。"})];
    const rejected=await new Zotero.Server.LocalAPI.Root()._authenticateWriteRequest(request);if(rejected)return rejected;
    if(!data||typeof data!=="object"||Array.isArray(data)||!["open-item","open-note","templates","preview","verify-preview","comparison-selected","comparison-search","comparison-read","item-fields-get","item-fields-save"].includes(data.action))return[400,"application/json",JSON.stringify({error:"文献操作无效。",code:"INVALID_ACTION"})];
    if(data.action.startsWith("item-fields-")){
      try{
        const getItem=()=>parent(data.itemKey);
        const result=await (data.action==="item-fields-get"?YanjiItemFields.read(getItem):YanjiItemFields.save(getItem,data));
        return[200,"application/json",JSON.stringify(result)];
      }catch(error){Zotero.logError(error);return[error.status||400,"application/json",JSON.stringify({error:error.message,code:error.code||"ITEM_FIELDS_ERROR"})];}
    }
    if(data.action.startsWith("comparison-")){
      try{const method={"comparison-selected":"selected","comparison-search":"search","comparison-read":"read"}[data.action];const result=await YanjiComparison[method](data);return[200,"application/json",JSON.stringify(result)];}
      catch(error){Zotero.logError(error);return[error.status||400,"application/json",JSON.stringify({error:error.message,code:error.code||"COMPARISON_ERROR"})];}
    }
    try{const result=await({"open-item":openItem,"open-note":openNote,templates,preview,"verify-preview":verifyPreview}[data.action])(data);return[200,"application/json",JSON.stringify(result)];}
    catch(error){Zotero.logError(error);return[error.status||400,"application/json",JSON.stringify({error:error.message,code:error.code||"LIBRARY_TOOLS_ERROR"})];}
  }};
  return{openItem,openNote,templates,preview,verifyPreview,start(){Zotero.Server.Endpoints[path]=Endpoint;},stop(){generation++;previews.clear();delete Zotero.Server.Endpoints[path];}};
})();
