(() => {
 const key='journalPreferences',empty=()=>({version:1,root:'',folders:[],rows:[],revision:''});
 const normalize=value=>String(value||'').normalize('NFKC').replace(/&(?:amp;)?/gi,' and ').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 function validate(value){
  if(!value||value.version!==1||!Array.isArray(value.rows)||value.rows.length>1000)throw Error('期刊偏好格式无效。');
  const rows=value.rows.map((row,index)=>{
   if(row.aliases!==undefined&&!Array.isArray(row.aliases))throw Error('期刊别名格式无效。');
   const names=[row.journal||'',...(row.aliases||[])];
   if(names.some(n=>typeof n!=='string'||n.length>500)||names.length>21)throw Error('第 '+(index+1)+' 行期刊名称过长。');
   if(typeof row.abbreviation!=='string'||!row.abbreviation.trim()||row.abbreviation.length>100||/[<>:"/\\|?*\u0000-\u001f]/.test(row.abbreviation))throw Error('第 '+(index+1)+' 行简称无效。');
   if(typeof row.folder!=='string'||row.folder.length>1000||/^[\\/]|^[A-Za-z]:/.test(row.folder)||row.folder.split(/[\\/]/).some(p=>p==='.'||p==='..')||/[<>:"|?*\u0000-\u001f]/.test(row.folder))throw Error('第 '+(index+1)+' 行目录无效。');
   return{id:String(row.id||row.folder||index),journal:names[0].trim(),aliases:[...new Set(names.slice(1).map(n=>n.trim()).filter(Boolean))],abbreviation:row.abbreviation.trim(),folder:row.folder.replace(/\\/g,'/'),kind:['research','review','dataset'].includes(row.kind)?row.kind:'research',publisher:String(row.publisher||'').slice(0,100),verified:row.verified===true,enabled:row.enabled!==false,manual:row.manual===true,evidence:String(row.evidence||'manual'),files:Number(row.files)||0,ambiguous:row.ambiguous===true};
  });
  const confirmed=new Map();
  for(const row of rows.filter(r=>r.enabled&&r.verified))for(const name of [row.journal,...row.aliases].filter(Boolean)){const nameKey=row.kind+'|'+normalize(name),previous=confirmed.get(nameKey);if(previous&&(previous.folder!==row.folder||previous.abbreviation!==row.abbreviation))throw Error('已核对的期刊存在冲突：'+name);confirmed.set(nameKey,row);}
  return{version:1,root:typeof value.root==='string'?value.root:'',folders:Array.isArray(value.folders)?value.folders.filter(f=>typeof f==='string'):[],rows,revision:String(value.revision||'')};
 }
 async function get(){return(await chrome.storage.local.get(key))[key]||empty()}
 async function save(value){const next=validate(value);next.revision=crypto.randomUUID();await chrome.storage.local.set({[key]:next});return next;}
 async function catalog(){await YanjiZotero.connect();const info=await YanjiZotero.write('../yanji/pdf/files','POST',{action:'info'},{},true);if(!info.journalCatalog)throw Error('请将 Zotero 研迹配套插件更新至 0.6.2 后读取目录。');return YanjiZotero.write('../yanji/pdf/files','POST',{action:'catalog'},{},true,120000);}
 async function merge(catalog){
  const current=await get(),rows=current.rows.map(row=>({...row}));
  for(const row of catalog.rows){const old=rows.find(r=>r.id===row.id);if(!old)rows.push({...row,enabled:!row.ambiguous});else if(!old.manual&&!old.verified&&!old.journal){Object.assign(old,row,{enabled:old.enabled});}}
  return save({...current,root:catalog.root,folders:catalog.folders,rows});
 }
 function apply(state,document,info){
  const title=normalize(document.journal),kind=document.articleKind||'research';
  const aamasConference=document.itemType==='conferencePaper'&&/^AAMAS(?:20\d{2})?$/i.test(document.conferenceCode||document.abbreviation||'');
  // A journal mapping can point to the flat directory of a conference edition.
  if(aamasConference||info.conferenceEditionFolder||info.conferenceEditionNeedsYear)return{...info,journalRevision:state.revision};
  const active=state.rows.filter(r=>r.enabled);
  let matches=active.filter(r=>title&&[r.journal,...r.aliases].some(name=>normalize(name)===title));
  if(!matches.length)matches=active.filter(r=>r.folder===info.folder);
  const score=r=>(r.verified?100:0)+(r.manual?20:0)+(r.kind===kind?5:0);
  matches.sort((a,b)=>score(b)-score(a));
  const row=matches[0];if(!row)return{...info,journalRevision:state.revision};
  const tied=matches.filter(r=>score(r)===score(row));
  if(tied.some(r=>r.folder!==row.folder||r.abbreviation!==row.abbreviation))return{...info,folder:null,preferenceConflict:true,journalRevision:state.revision};
  const result={...info,abbreviation:row.abbreviation,journalRevision:state.revision,journalPreference:{id:row.id,previousFolder:info.folder,previousAbbreviation:info.abbreviation}};
  const rootMatches=!state.root||state.root.replace(/\\/g,'/').toLowerCase()===info.root.replace(/\\/g,'/').toLowerCase();
  if(rootMatches&&(kind==='research'||row.kind===kind)){
   const parent=row.folder.split('/').slice(0,-1).join('/'),exists=info.folders.includes(row.folder);
   if(exists||info.folders.includes(parent)){result.folder=row.folder;result.newFolder=exists?undefined:row.folder;if(!exists)result.folders=[...info.folders,row.folder];}
  }
  return result;
 }
 const portable=state=>({version:1,rows:state.rows.map(row=>({...row}))});
 async function importConfig(value,mergeOnly=false){const incoming=validate(value),current=await get();const rows=mergeOnly?[...current.rows,...incoming.rows.filter(row=>!current.rows.some(old=>old.id===row.id))]:incoming.rows;return save({...current,rows});}
 globalThis.YanjiJournals={get,save,merge,catalog,validate,normalize,apply,portable,importConfig};
 if(typeof module!=='undefined')module.exports=globalThis.YanjiJournals;
})();
