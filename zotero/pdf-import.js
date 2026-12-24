var YanjiPDFImport = (() => {
  const pref="extensions.yanji.pdfFiles.imports";
  const pendingPref="extensions.yanji.pdfFiles.pendingSourceTags";
  const libraryID=()=>Zotero.Libraries.userLibraryID;
  let pending={}, observerID, pendingWrites=Promise.resolve();
  const doi=value=>value.trim().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i,"").toLowerCase();
  const text=value=>value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
  const cikm2026Edition=/^(?:ACM\s+)?CIKM\s*(?:2026|['\u2018\u2019]\s*26(?:\s*2026)?)$/i;
  const cikm2026Venue=title=>cikm2026Edition.test(title.split(/[:：]/,1)[0].trim());
  function sourceCode(label) {
    if (cikm2026Edition.test(label)) return "CIKM26";
    return label.replace(/(\p{L})(?:[ _'‘’-]*20|[ _'‘’-]+)(\d{2})$/u, "$1$2");
  }
  function metadata(value,source={}) {
    if(!value||typeof value!=="object")throw Error("缺少文献元数据。");
    const limits={title:5000,doi:300,url:4000,journal:500,date:100,volume:100,issue:100,pages:100,issn:100};
    const result={};
    for(const[key,max]of Object.entries(limits)){
      const field=value[key]??"";
      if(typeof field!=="string"||field.length>max)throw Error("文献元数据格式无效。");
      result[key]=field.trim();
    }
    result.doi=doi(result.doi);
    if(result.doi&&!/^10\.\d{4,9}\/\S+$/.test(result.doi))throw Error("DOI 格式无效。");
    if(result.url&&(!URL.canParse(result.url)||!/^https?:$/.test(new URL(result.url).protocol)||new URL(result.url).username||new URL(result.url).password))throw Error("文献来源地址无效。");
    const authors=value.authors??[];
    if(!Array.isArray(authors)||authors.length>100||authors.some(name=>typeof name!=="string"||name.length>500))throw Error("作者信息格式无效。");
    result.authors=authors.map(name=>name.trim()).filter(Boolean);
    result.itemType=["journalArticle","conferencePaper","preprint"].includes(value.itemType)?value.itemType:"journalArticle";
    let label=source.abbreviation??value.sourceLabel??"";
    if(typeof label!=="string"||label.length>100||/[\u0000-\u001f\u007f]/.test(label))throw Error("来源标签格式无效。");
    label=label.trim().replace(/^#+/,"").trim();
    if(label.includes("#"))throw Error("来源标签格式无效。");
    const edition=value.conferenceCode;
    if(result.itemType==="conferencePaper"&&typeof edition==="string"&&/^AAMAS20\d{2}$/i.test(edition)){
      label=sourceCode(edition.toUpperCase());
    }else if(cikm2026Edition.test(label)||cikm2026Venue(result.journal)){
      label="CIKM26";
    }else if(result.itemType==="conferencePaper"&&/^AAMAS(?:20\d{2})?$/i.test(label)){
      label=sourceCode(label.toUpperCase());
    }else if(result.itemType==="conferencePaper"){
      const leaf = String(source.folder || "").split(/[\\/]/).at(-1);
      const year = leaf.match(/^(?:\d{2})$|(?:19|20)\d{2}$/)?.[0] ||
        (typeof edition === "string" && edition.match(/(?:19|20)\d{2}$/)?.[0]) ||
        result.date.match(/(?:19|20)\d{2}/)?.[0];
      label = sourceCode(label);
      if (/^cikm$/i.test(label)) label = "CIKM";
      if (label && year && !/\d{2}$/.test(label)) label += year.replace(/^20(?=\d{2}$)/,"");
    }
    if(label.toLowerCase()==="arxiv"&&text(result.journal)==="ieeeaccess")label="IEEEAccess";
    result.sourceLabel=label;
    result.hasMetadata=value.hasMetadata===true;
    return result;
  }
  async function search(field,operator,value) {
    const s=new Zotero.Search();s.libraryID=Zotero.Libraries.userLibraryID;s.addCondition(field,operator,value);
    const ids=await s.search();
    const rows=(await Zotero.Items.getAsync(ids.slice(0,100))).filter(item=>item.isRegularItem()&&!item.deleted);
    return {rows,overflow:ids.length>100};
  }
  async function matches(meta, expectedTitle = "") {
    if (meta.doi) {
      const found = await search("DOI", "contains", meta.doi);
      const rows = found.rows.filter(item => doi(item.getField("DOI") || "") === meta.doi);
      if (rows.length || found.overflow) {
        const conflict = expectedTitle && rows.some(item => text(item.getField("title")) !== expectedTitle);
        return { rows, ambiguous: !!conflict || found.overflow || rows.length > 1 };
      }
    }
    if(meta.url){const found=await search("url","is",meta.url);if(found.rows.length||found.overflow)return{rows:found.rows,ambiguous:found.overflow||found.rows.length>1};}
    const title=text(meta.title);
    if(title.length<30)return{rows:[],ambiguous:false};
    let found=await search("title","is",meta.title);
    if(!found.rows.length){const word=(meta.title.match(/[\p{L}\p{N}]+/gu)||[]).sort((a,b)=>b.length-a.length)[0];found=await search("title","contains",word);}
    const year=meta.date.match(/(?:19|20)\d{2}/)?.[0];
    const rows=found.rows.filter(item=>{
      const otherDOI=doi(item.getField("DOI")||""),otherYear=item.getField("date").match(/(?:19|20)\d{2}/)?.[0];
      return text(item.getField("title"))===title&&(!meta.hasMetadata||item.itemType===meta.itemType)&&!(meta.doi&&otherDOI&&meta.doi!==otherDOI)&&!(year&&otherYear&&year!==otherYear);
    });
    return{rows,ambiguous:found.overflow||rows.length>1};
  }
  async function description(attachment) {
    if(!attachment||attachment.deleted||!attachment.isPDFAttachment())return null;
    const parent=attachment.parentItemID?await Zotero.Items.getAsync(attachment.parentItemID):null;
    if(parent?.deleted)return null;
    return{attachmentKey:attachment.key,parentItemKey:parent?.key||"",parentTitle:parent?.getField("title")||"",stored:[Zotero.Attachments.LINK_MODE_IMPORTED_FILE,Zotero.Attachments.LINK_MODE_IMPORTED_URL].includes(attachment.attachmentLinkMode)};
  }
  async function sameFile(parent,hash) {
    for(const attachment of await Zotero.Items.getAsync(parent.getAttachments())){
      if(attachment.deleted||!attachment.isPDFAttachment())continue;
      if(await attachment.getFilePathAsync()&&await attachment.attachmentHash===hash)return attachment;
    }
    return null;
  }
  async function resolveDOI(meta, expectedTitle) {
    const {setTimeout,clearTimeout}=ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");
    let timer;
    try {
      // Resolve only the identifier; never upload PDF text for this lookup.
      const lookup=(async()=>{
        const translate=new Zotero.Translate.Search();translate.setIdentifier({DOI:meta.doi});
        const translators=await translate.getTranslators();
        if(!translators.length)throw Error("没有可用的 DOI 检索器。");
        translate.setTranslator(translators);
        const rows=(await translate.translate({libraryID:false,saveAttachments:false})).filter(row=>typeof row.DOI==="string"&&doi(row.DOI)===meta.doi);
        if(rows.length!==1)throw Error("未取得唯一且 DOI 一致的元数据。");
        const row=rows[0],authors=(row.creators||[]).filter(author=>author.creatorType==="author").map(author=>author.name||[author.lastName,author.firstName].filter(Boolean).join(", "));
        if(!row.title||!authors.length)throw Error("DOI 元数据缺少标题或作者。");
        if(expectedTitle && text(row.title) !== expectedTitle)throw Error("返回题名与 PDF 不一致。");
        return metadata({...meta,title:row.title,authors,hasMetadata:true,itemType:row.itemType,journal:meta.journal||row.publicationTitle||row.proceedingsTitle||row.repository||"",date:meta.date||row.date||"",volume:meta.volume||row.volume||"",issue:meta.issue||row.issue||"",pages:meta.pages||row.pages||"",issn:meta.issn||row.ISSN||"",url:meta.url||row.url||""});
      })();
      return {meta:await Promise.race([lookup,new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(Error("DOI 查询超时。")),20000);})])};
    }catch(error){Zotero.logError(error);return{meta,warning:"DOI 元数据未补全："+error.message};}
    finally{clearTimeout(timer);}
  }
  async function localIdentifier(attachment) {
    const {setTimeout,clearTimeout} = ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");
    let timer;
    try {
      const data = await Promise.race([
        Zotero.PDFWorker.getRecognizerData(attachment.id, true),
        new Promise((resolve, reject) => { timer = setTimeout(() => reject(Error("本机 PDF DOI 读取超时。")), 8000); })
      ]);
      return { doi: YanjiPDFImportDOI.extract(data), title: data.metadata?.Title || "" };
    } catch(error) {
      Zotero.logError(error);
      return { doi: "", title: "" };
    } finally { clearTimeout(timer); }
  }
  async function importFile(path,meta,preferredKey) {
    const hash=await Zotero.Utilities.Internal.md5Async(path);
    const index=JSON.parse(Zotero.Prefs.get(pref,true)||"{}"),key=Zotero.Server.LocalAPI.getServerID()+":"+hash;
    const remembered=index[key]&&Zotero.Items.getByLibraryAndKey(Zotero.Libraries.userLibraryID,index[key]);
    const previous=await description(remembered);
    if(previous?.parentItemKey&&(!preferredKey||previous.parentItemKey===preferredKey))return{...previous,reused:true};
    let attachment=previous&&!previous.parentItemKey?remembered:null;
    let parent=preferredKey?Zotero.Items.getByLibraryAndKey(Zotero.Libraries.userLibraryID,preferredKey):null;
    if(preferredKey&&(!parent||!parent.isRegularItem()||parent.deleted))throw Error("目标文献已不存在。");
    if(!parent&&!attachment){
      // Query stored hash metadata, rather than reading every PDF in the library.
      const ids=await Zotero.DB.columnQueryAsync("SELECT a.itemID FROM itemAttachments a JOIN items i ON i.itemID=a.itemID WHERE i.libraryID=? AND a.contentType='application/pdf' AND a.storageHash=? AND a.itemID NOT IN (SELECT itemID FROM deletedItems) LIMIT 21",[Zotero.Libraries.userLibraryID,hash]);
      const existing=[];
      for(const item of await Zotero.Items.getAsync(ids)){const value=await description(item);if(value){const file=await item.getFilePathAsync();if(!file||!await IOUtils.exists(file)||await item.attachmentHash===hash)existing.push({attachment:item,value});}}
      if(existing.length>1)return{attachmentKey:"",parentItemKey:"",parentTitle:"",stored:true,warning:"PDF 已在文库中，匹配多条文献，请先在 Zotero 确认归属。"};
      if(existing.length===1){
        attachment=existing[0].attachment;
        index[key]=attachment.key;Zotero.Prefs.set(pref,JSON.stringify(index),true);
        if(existing[0].value.parentItemKey)return{...existing[0].value,reused:true};
      }
    }
    const reused = !!attachment;
    async function keepStandalone() {
      attachment ||= await Zotero.Attachments.importFromFile({file:path,libraryID:libraryID(),contentType:"application/pdf"});
      index[key] = attachment.key;
      Zotero.Prefs.set(pref,JSON.stringify(index),true);
      rememberSource(attachment,meta.sourceLabel);
    }
    let warning="";
    if(!parent){
      let found=await matches(meta);
      if(!found.rows.length&&!found.ambiguous&&(!meta.hasMetadata||!meta.title||!meta.authors.length)){
        let expectedTitle = "";
        // Zotero reads the file into memory, so only probe small PDFs missing a web DOI.
        if (!meta.doi && (await IOUtils.stat(path)).size <= 32 * 1024 * 1024) {
          await keepStandalone();
          const local = await localIdentifier(attachment);
          if (local.doi) {
            meta = {...meta, doi:local.doi};
            expectedTitle = text((meta.hasMetadata && meta.title) || local.title);
            found = await matches(meta, expectedTitle);
          }
        }
        if (!found.rows.length && !found.ambiguous && meta.doi) {
          const resolved=await resolveDOI(meta, expectedTitle);meta=resolved.meta;warning=resolved.warning||"";
          found=await matches(meta, expectedTitle);
        }
      }
      if(found.rows.length===1&&!found.ambiguous)parent=found.rows[0];
      else if(found.ambiguous){
        await keepStandalone();
        return{...await description(attachment),reused,warning:"PDF 已作为独立附件加入文库，题录匹配不唯一或题名不一致，请在 Zotero 确认归属。"};
      }
    }
    // A background recognizer may have assigned this attachment during the DOI request.
    if(attachment){const current=await description(attachment);if(current?.parentItemKey&&!preferredKey)return{...current,reused:true};}
    let created;
    if(!parent&&meta.hasMetadata&&meta.title&&meta.authors.length){
      parent=new Zotero.Item(meta.itemType);parent.libraryID=Zotero.Libraries.userLibraryID;
      parent.setField("title",meta.title);
      for(const field of ["DOI","url","date"]) {const value=field==="DOI"?meta.doi:field==="date"?meta.date.replace(/^(\d{4})(\d{2})(\d{2})$/,"$1-$2-$3").replace(/^(\d{4})(\d{2})$/,"$1-$2"):meta.url;if(value)parent.setField(field,value);}
      if(meta.journal)parent.setField(meta.itemType==="conferencePaper"?"proceedingsTitle":meta.itemType==="preprint"?"repository":"publicationTitle",meta.journal);
      if(meta.itemType==="journalArticle")for(const field of ["volume","issue","pages","ISSN"]){const value=field==="ISSN"?meta.issn:meta[field];if(value)parent.setField(field,value);}
      if(meta.itemType==="conferencePaper"&&meta.pages)parent.setField("pages",meta.pages);
      parent.setCreators(meta.authors.map(name=>Zotero.Utilities.cleanAuthor(name,"author",name.includes(","))));
      await parent.saveTx();created=parent;
    }
    if(parent){const duplicate=await sameFile(parent,hash);if(duplicate){index[key]=duplicate.key;Zotero.Prefs.set(pref,JSON.stringify(index),true);return{...await description(duplicate),reused:true};}}
    try{
      if(!attachment)attachment=await Zotero.Attachments.importFromFile({file:path,libraryID:Zotero.Libraries.userLibraryID,parentItemID:parent?.id,contentType:"application/pdf"});
      else if(parent){
        for(const collection of attachment.getCollections())parent.addToCollection(collection);
        await parent.saveTx();attachment.parentItemID=parent.id;await attachment.saveTx();
      }
    }catch(error){if(created&&!created.getAttachments().length&&!created.getNotes().length)await created.eraseTx();throw error;}
    index[key]=attachment.key;Zotero.Prefs.set(pref,JSON.stringify(index),true);
    if(!parent){
      rememberSource(attachment,meta.sourceLabel);
      Zotero.RecognizeDocument.autoRecognizeItems([attachment]).then(
        ()=>{settleSource(attachment.id);},
        error=>Zotero.logError(error)
      );
    }
    return{...await description(attachment),reused,warning:parent?"": ["PDF 已保存为独立附件，尚未创建上级文献条目。",warning,"可在 Zotero 重试检索元数据。"].filter(Boolean).join(" ")};
  }
  async function tagSource(parent,label) {
    if(parent?.libraryID!==libraryID()||!parent.isRegularItem()||parent.deleted)return false;
    if (parent.itemType === "conferencePaper" && cikm2026Venue(parent.getField("proceedingsTitle"))) label = "CIKM26";
    else if (label && (parent.itemType === "conferencePaper" || cikm2026Edition.test(label))) label = sourceCode(label);
    if(!label)return false;
    const tag="#"+label;
    if(!parent.hasTag(tag)){
      parent.addTag(tag,0);
      // Updating the modification date would disable Zotero's Undo Retrieve Metadata.
      await parent.saveTx({skipDateModifiedUpdate:true});
    }
    return true;
  }
  function storePending() { Zotero.Prefs.set(pendingPref,JSON.stringify(pending),true); }
  function rememberSource(attachment,label) {
    if(!label||attachment.parentItemID)return;
    const id=attachment.id;
    if(pending[id]?.key===attachment.key&&pending[id].label===label)return;
    pending[id]={key:attachment.key,label};
    storePending();
  }
  function settleSource(id) {
    if(!observerID||!pending[id])return;
    // Serialize tag writes outside Zotero's notification callbacks.
    const task=pendingWrites.then(async()=>{
      const entry=pending[id];
      if(!observerID||!entry)return;
      const attachment=await Zotero.Items.getAsync(id);
      if(!observerID||pending[id]!==entry)return;
      if(attachment?.key===entry.key&&attachment.libraryID===libraryID()&&attachment.isPDFAttachment()){
        if(attachment.deleted||!attachment.parentItemID)return;
        const parent=await Zotero.Items.getAsync(attachment.parentItemID);
        if(!observerID||pending[id]!==entry||parent?.id!==attachment.parentItemID)return;
        if(!await tagSource(parent,entry.label))return;
      }
      if(!observerID||pending[id]!==entry)return;
      delete pending[id];
      storePending();
    });
    pendingWrites=task.catch(error=>Zotero.logError(error));
    return task;
  }
  function start() {
    try{
      const stored=JSON.parse(Zotero.Prefs.get(pendingPref,true)||"{}");
      if(stored&&typeof stored==="object"&&!Array.isArray(stored))pending=stored;
    }catch(error){Zotero.logError(error);}
    observerID=Zotero.Notifier.registerObserver({notify(event,type,ids){
      if(type!=="item"||!["modify","delete","restore"].includes(event))return;
      for(const id of ids)settleSource(Number(id));
    }},["item"],"yanji-pdf-source-tags");
    for(const id of Object.keys(pending))settleSource(Number(id));
  }
  function stop() {
    if(observerID)Zotero.Notifier.unregisterObserver(observerID);
    observerID=undefined;
  }
  async function add(path,meta,preferredKey) {
    const result=await importFile(path,meta,preferredKey);
    if(result.parentItemKey){
      const attachment=Zotero.Items.getByLibraryAndKey(libraryID(),result.attachmentKey);
      const originalLabel=pending[attachment?.id]?.label;
      if(originalLabel)await settleSource(attachment.id);
      if(originalLabel!==meta.sourceLabel){
        const parent=Zotero.Items.getByLibraryAndKey(libraryID(),result.parentItemKey);
        await tagSource(parent,meta.sourceLabel);
      }
    }
    return result;
  }
  return{metadata,add,start,stop};
})();
