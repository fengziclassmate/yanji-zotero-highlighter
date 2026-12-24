(() => {
  const Z=YanjiZotero,S=YanjiComparisonStore,C=YanjiComparisonCore;
  let mutations=Promise.resolve();const serial=fn=>{const job=mutations.then(fn,fn);mutations=job.catch(()=>{});return job;};
  const openings=new Map();
  function paper(value){
    if(!value)return null;
    if(typeof value.title!=="string"||!value.title.trim()||value.title.length>2000||typeof value.url!=="string"||value.url.length>4000||!URL.canParse(value.url)||!/^https?:|^file:/.test(new URL(value.url).protocol))throw Error("当前文献信息无效。");
    return{id:typeof value.id==="string"?value.id.slice(0,4096):"",title:value.title.trim(),doi:typeof value.doi==="string"?value.doi.slice(0,300):"",url:value.url};
  }
  async function remember(window,tool){
    if(window.state!=="normal")return;
    const {left,top,width,height}=window;await chrome.storage.local.set({["studyBounds:"+tool]:{left,top,width,height}});
  }
  async function open(message){
    const tool=message.tool;if(!["focus","comparison"].includes(tool))throw Error("学习工具无效。");
    const display=message.display;if(!display||!["left","top","width","height"].every(k=>Number.isFinite(display[k]))||display.width<240||display.height<200)throw Error("窗口显示范围无效。");
    const current=paper(message.paper),bound=current?.id?(await chrome.storage.local.get("page:"+current.id))["page:"+current.id]?.binding:null;
    await chrome.storage.session.set({studyContext:{paper:current,comparison:bound?{itemKey:bound.itemKey,title:current.title,serverID:bound.serverID}:null}});
    if(openings.has(tool))return openings.get(tool);
    const job=(async()=>{
      const url=chrome.runtime.getURL(tool+".html"),windows=await chrome.windows.getAll({populate:true,windowTypes:["popup"]});
      const existing=windows.find(w=>w.tabs?.some(t=>(t.pendingUrl||t.url||"").split("?")[0]===url));
      let window=existing;
      if(existing){
        if(existing.state==="normal"){
          const width=Math.max(240,Math.min(existing.width,display.width-24)),height=Math.max(180,Math.min(existing.height,display.height-40)),left=Math.max(display.left,Math.min(existing.left,display.left+display.width-width)),top=Math.max(display.top,Math.min(existing.top,display.top+display.height-height));
          if(width!==existing.width||height!==existing.height||left!==existing.left||top!==existing.top)window=await chrome.windows.update(existing.id,{width,height,left,top});
        }
        await remember(window,tool);await chrome.windows.update(existing.id,{focused:true});
      }
      else{
        const saved=(await chrome.storage.local.get("studyBounds:"+tool))["studyBounds:"+tool];
        const width=Math.max(240,Math.min(saved?.width||(tool==="comparison"?1380:560),display.width-24)),height=Math.max(180,Math.min(saved?.height||(tool==="comparison"?900:760),display.height-40));
        const left=Math.max(display.left,Math.min(saved?.left??display.left+Math.round((display.width-width)/2),display.left+display.width-width)),top=Math.max(display.top,Math.min(saved?.top??display.top+Math.round((display.height-height)/2),display.top+display.height-height));
        window=await chrome.windows.create({url,type:"popup",width,height,left,top});
        if(window.width!==width||window.height!==height||window.left!==left||window.top!==top)window=await chrome.windows.update(window.id,{width,height,left,top});
        await remember(window,tool);
      }
      await serial(async()=>{const ids=(await chrome.storage.session.get("studyWindowIds")).studyWindowIds||{};await chrome.storage.session.set({studyWindowIds:{...ids,[tool]:window.id}});});return{windowId:window.id};
    })();openings.set(tool,job);try{return await job;}finally{openings.delete(tool);}
  }
  async function native(action,data={}){
    await Z.connect();
    try{return await Z.write("../yanji/library-tools","POST",{action,...data},{},true,120000);}
    catch(error){if(error.code==="INVALID_ACTION"||error.message.includes("404"))throw Error("请更新 Zotero 研迹配套插件至 0.8.0，以读取文献比较资料。");throw error;}
  }
  async function context(){return(await chrome.storage.session.get("studyContext")).studyContext||{paper:null,comparison:null};}
  async function state(id){
    let index=await S.list();
    if(id){await S.setActive(id);index=await S.list();}
    const group=index.activeId?await S.get(index.activeId):null;return{index,group,context:(await context()).comparison};
  }
  async function sourceGuard(id){
    await Z.connect();const saved=(await chrome.storage.local.get("comparisonLibrary:"+id))["comparisonLibrary:"+id];
    if(saved&&saved!==Z.connection.serverID)throw Error("该比较组来源于另一份 Zotero 文库。可继续查看本地内容，请为当前文库新建比较组。");
    return Z.connection.serverID;
  }
  async function add(id,keys,refresh=false){
    const server=await sourceGuard(id),result=await native("comparison-read",{keys});
    if(server!==Z.connection.serverID)throw Error("读取期间 Zotero 文库已改变，请重试。");
    return serial(async()=>{
      const currentLibrary=(await chrome.storage.local.get("comparisonLibrary:"+id))["comparisonLibrary:"+id];
      if(server!==Z.connection.serverID||currentLibrary&&currentLibrary!==server)throw Error("比较组来源文库已改变，未合并资料。");
      let items=result.items;
      if(refresh){const current=await S.get(id),present=new Set(current.rows.map(row=>row.key));items=items.filter(row=>present.has(row.key));}
      await S.addItems(id,items);await chrome.storage.local.set({["comparisonLibrary:"+id]:server});return state(id);
    });
  }
  async function handle(message){
    const type=message.type;
    if(type==="STUDY_OPEN")return open(message);
    if(type==="FOCUS_CONTEXT")return{paper:(await context()).paper};
    if(type==="FOCUS_GET")return YanjiFocusTimer.get();
    if(type==="FOCUS_START")return YanjiFocusTimer.start(message.value);
    if(type==="FOCUS_PAUSE")return YanjiFocusTimer.pause();
    if(type==="FOCUS_RESUME")return YanjiFocusTimer.resume();
    if(type==="FOCUS_FINISH")return YanjiFocusTimer.finish();
    if(type==="FOCUS_SETTINGS")return YanjiFocusTimer.saveSettings(message.value);
    if(type==="CMP_STATE")return serial(()=>state(message.groupId));
    if(type==="CMP_GROUP_CREATE")return serial(async()=>{const group=await S.create(message.name);return state(group.id);});
    if(type==="CMP_GROUP_RENAME")return serial(async()=>{await S.rename(message.groupId,message.name);return state(message.groupId);});
    if(type==="CMP_GROUP_DELETE")return serial(async()=>{await S.remove(message.groupId);await chrome.storage.local.remove("comparisonLibrary:"+message.groupId);return state();});
    if(type==="CMP_SELECTED")return native("comparison-selected");
    if(type==="CMP_SEARCH")return native("comparison-search",{query:message.query,offset:message.offset});
    if(type==="CMP_ADD")return add(message.groupId,message.keys);
    if(type==="CMP_REMOVE")return serial(async()=>{await S.removeItem(message.groupId,message.itemKey);return state(message.groupId);});
    if(type==="CMP_REFRESH"){const group=await S.get(message.groupId);if(!group.rows.length)return state(message.groupId);return add(message.groupId,group.rows.map(row=>row.key),true);}
    if(type==="CMP_CELL_SAVE")return serial(async()=>{await S.setCell(message.groupId,message.itemKey,message.field,message.value);return state(message.groupId);});
    if(type==="CMP_CELL_RESET")return serial(async()=>{await S.resetCell(message.groupId,message.itemKey,message.field);return state(message.groupId);});
    if(type==="CMP_COLUMNS")return serial(async()=>{await S.setColumns(message.groupId,message.columns);return state(message.groupId);});
    if(type==="CMP_EXPORT"){
      const group=await S.get(message.groupId);if(!["markdown","csv"].includes(message.format))throw Error("导出格式无效。");
      return{filename:Yanji.folderTitle(group.name)+(message.format==="csv"?".csv":".md"),text:message.format==="csv"?C.csv(group):C.markdown(group),mime:message.format==="csv"?"text/csv;charset=utf-8":"text/markdown;charset=utf-8"};
    }
    if(type==="CMP_OPEN_ITEM"||type==="CMP_OPEN_NOTE"){
      if(message.groupId)await sourceGuard(message.groupId);return native(type==="CMP_OPEN_NOTE"?"open-note":"open-item",{itemKey:message.key});
    }
    throw Error("未知学习工具操作。");
  }
  chrome.windows.onBoundsChanged.addListener(window=>{
    if(window.type!=="popup"||window.state!=="normal")return;
    chrome.storage.session.get("studyWindowIds").then(async saved=>{const tool=Object.keys(saved.studyWindowIds||{}).find(key=>saved.studyWindowIds[key]===window.id);if(tool)await remember(window,tool);}).catch(error=>console.error("研迹工具窗口",error));
  });
  globalThis.YanjiStudyTools={handle,open,state};
})();
