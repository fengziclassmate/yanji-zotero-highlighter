var YanjiPDFFiles = (() => {
  const pref = "extensions.yanji.pdfFiles.";
  const plans = new Map();
  const supplementPlans = new Map();
  const supplementFolderSuffix = " - 补充材料";
  let operations = Promise.resolve();
  let pendingOperations = 0;
  let choosingRoot = false;
  let activeEndpoint = false;
  function serialize(operation) {
    pendingOperations++;
    const task = operations.then(operation);
    operations = task.catch(() => {});
    return task.finally(() => pendingOperations--);
  }
  const get = key => Zotero.Prefs.get(pref + key, true);
  const set = (key, value) => Zotero.Prefs.set(pref + key, value, true);
  const mappings = () => JSON.parse(get("journals") || "{}");
  const kindMappings=()=>JSON.parse(get("kindFolders")||"{}");
  const rootPath = () => get("root") || "";
  const readerAvailable=()=>Zotero.isWin&&typeof YanjiPDFReader!=="undefined";
  const journalKey = value => value.normalize("NFKC").replace(/&(?:amp;)?/gi," and ").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
  const folderLabel = value => value.replace(/^(?:\d+[-_\s]+|【[^】]*】|\[[^\]]*\])+/,"").trim();
  const conferenceRootName = value => /^(?:confs?|conferences?|会议)$/i.test(folderLabel(value));
  const isConferenceYear = value => typeof value === "string" && /^(?:19|20)\d{2}$/.test(value);
  const invalidNewName = name => !name.trim() || name.length > 255 || /[. ]$/.test(name) ||
    /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i.test(name);
  const conferenceFamilyAliases = {
    kdd:["sigkdd"], sigspatial:["sigsaptial"], www:["thewebconference","webconf"],
    acmmm:["mm","acmmultimedia"], isprsgsw:["isprsgeospatialweek"]
  };
  function conferenceFamilyKey(value) {
    const key = journalKey(value);
    return Object.keys(conferenceFamilyAliases).find(family => conferenceFamilyAliases[family].includes(key)) || key;
  }

  const publisherSources=[[/^link\.(?:springer|springernature)\.com$/i,/^Springer$/i],[/^ieeexplore\.ieee\.org$/i,/^IEEE$/i],[/(^|\.)sciencedirect\.com$/i,/^Elsevier$/i],[/(^|\.)mdpi\.com$/i,/^MDPI$/i],[/(^|\.)nature\.com$/i,/^Nature$/i],[/(^|\.)tandfonline\.com$/i,/^Taylor\s*(?:&|and)\s*Francis$/i],[/^journals\.sagepub\.com$/i,/^SAGE(?:\s+Publications)?$/i],[/^onlinelibrary\.wiley\.com$/i,/^Wiley$/i]];
  function journalAliases(journal, abbreviation) {
    const scores = new Map(), add = (value, score) => { const key = journalKey(value); if(key) scores.set(key,Math.max(scores.get(key)||0,score)); };
    const words = journal.replace(/&(?:amp;)?/gi," and ").match(/[\p{L}\p{N}]+/gu) || [];
    const meaningful = words.filter(word => !/^(?:a|an|and|the|of|on|in|for|to|with|by|at)$/i.test(word));
    const unbranded = meaningful.filter((word,index) => index || !/^(?:IEEE|ISPRS)$/i.test(word));
    const initials = values => values.map(word => /^(?:[A-Z]{2,6}|npj)$/.test(word) ? word : word[0]).join("");
    add(journal,100); add(abbreviation,95); add(meaningful.join(""),98);
    add(initials(meaningful),90); add(meaningful.map(word=>word[0]).join(""),85);
    if(unbranded.length !== meaningful.length){ add(unbranded.join(""),97); add(initials(unbranded),88); }
    return {scores, short:unbranded.length===1 ? unbranded[0] : initials(unbranded)};
  }
  function fileSourceCode(name) {
    const legacy = /^[^_]+_\d{4}(?:\d{2}(?:\d{2})?)?a?_([^_]+)_/i.exec(name);
    if (legacy) return legacy[1];
    return /^[\p{L}\p{N}★↑!+！#-]+\d{2}(?:\d{2}){0,3}a?_([^_]+)_（/iu.exec(name)?.[1];
  }
  function fileCodeCounts(files) {
    const codes = new Map();
    for(const file of files){
      const code = fileSourceCode(file);
      if(!code) continue;
      const key=journalKey(code), existing=codes.get(key);
      if(existing) existing.count++; else codes.set(key,{value:code,count:1});
    }
    return codes;
  }
  function parent(key) {
    if (!key) return null;
    if (!/^[A-Z0-9]{8}$/.test(key)) throw Error("文献条目无效。");
    const item = Zotero.Items.getByLibraryAndKey(Zotero.Libraries.userLibraryID, key);
    if (!item || item.deleted || !item.isRegularItem()) throw Error("未找到对应 Zotero 文献，请重新关联。");
    return item;
  }
  async function directory(relative = "", create = false) {
    const root = rootPath();
    if (!root) throw Error("请先选择文献库根目录。");
    if (typeof relative !== "string" || relative.length > 1000 || relative.split(/[\\/]/).some(part => part === ".." || part === ".") || PathUtils.isAbsolute(relative)) throw Error("保存位置须在文献库根目录内。");
    const segments = relative.split(/[\\/]/);
    const parts = segments.filter(Boolean);
    const unsafe = /[<>:"|?*\u0000-\u001f]/;
    if (parts.some(part => unsafe.test(part))) throw Error("保存目录无效。");
    const editionPath = segments.length === 3 && parts.length === 3 &&
      conferenceRootName(parts[0]) && (isConferenceYear(parts[2]) || /^\d{2}$/.test(parts[2]));
    let path = root;
    for (const [index, part] of parts.entries()) {
      path = PathUtils.join(path, part);
      const mayCreate = create && (index === parts.length - 1 || editionPath && index === 1);
      if (mayCreate && !await IOUtils.exists(path)) {
        if (invalidNewName(part)) throw Error("新建目录名称无效。");
        await IOUtils.makeDirectory(path);
      }
      const stat = await IOUtils.stat(path, {followSymlinks:false});
      if (stat.type !== "directory" || stat.isSymlink) throw Error("请选择文献库中的普通文件夹。");
    }
    if ((await IOUtils.stat(path)).type !== "directory") throw Error("保存文件夹不存在。");
    return path;
  }
  async function openFolder(data) {
    const root = rootPath();
    if (!root) throw Error("请先选择文献库根目录。");
    if (data.root !== undefined && data.root !== root) throw Error("文献库根目录已改变，请重新打开保存窗口。");
    if (typeof data.folder !== "string" || (Zotero.isWin && data.folder.split(/[\\/]/).some(part => /[. ]$/.test(part)))) {
      throw Error("请选择有效的文献库目录。");
    }
    let path, rootInfo;
    try {
      path = await directory(data.folder);
      rootInfo = await IOUtils.stat(root, {followSymlinks:false});
    } catch (error) {
      if (error.name === "NotFoundError") throw Error("所选文件夹不存在，请重新选择。");
      throw error;
    }
    if (rootInfo.type !== "directory" || rootInfo.isSymlink) throw Error("请选择文献库中的普通文件夹。");
    if (rootPath() !== root) throw Error("文献库根目录已改变，请重新打开保存窗口。");
    Zotero.File.pathToFile(path).launch();
    return {opened:true};
  }
  // A completed Edge job can still refer to a file renamed in the external library.
  async function renamedPaper(previous, root, byFolder) {
    if (!root || typeof previous !== "string" || previous.length > 2000) return;
    const base = comparablePath(root).replace(/\/+$/, "") + "/";
    if (!comparablePath(previous).startsWith(base)) return;
    const parts = splitPath(previous.slice(base.length));
    if (parts.some(part => !part || part === "." || part === ".." || /[<>:"|?*\u0000-\u001f]/.test(part))) return;
    const oldName = parts.pop();
    if (!/\.pdf$/i.test(oldName)) return;
    const originalFolder = byFolder.get(parts.join("/"));
    if (originalFolder && await IOUtils.exists(PathUtils.join(originalFolder.path,oldName))) return;
    if (conferenceRootName(parts[0] || "") && /^20\d{2}$/.test(parts[2])) parts[2] = parts[2].slice(2);
    const folder = byFolder.get(parts.join("/"));
    if (!folder) return;
    const name = oldName.replace(/^([^_]+)_20(\d{2}(?:\d{2}){0,2}a?)_([^_]*)_/i, (_,status,stamp,code) =>
      status + stamp + "_" + code.replace(/([A-Za-z])(?:[ _'‘’-]*20|['‘’])(\d{2})$/, "$1$2") + "_");
    const target = PathUtils.join(folder.path,name);
    if (target === previous || !await IOUtils.exists(target)) return;
    const stat = await IOUtils.stat(target,{followSymlinks:false});
    if (stat.type === "regular" && !stat.isSymlink) return target;
  }
  async function info(data) {
    if(data.journal!==undefined && (typeof data.journal!=="string"||data.journal.length>500) || data.abbreviation!==undefined && (typeof data.abbreviation!=="string"||data.abbreviation.length>100)) throw Error("期刊信息无效。");
    if(data.sourceHost!==undefined&&(typeof data.sourceHost!=="string"||data.sourceHost.length>253))throw Error("期刊来源无效。");
    if(data.itemType!==undefined&&!['journalArticle','conferencePaper','preprint'].includes(data.itemType))throw Error('文献类型无效。');
    if(data.conferenceYear!==undefined&&data.conferenceYear!==''&&!isConferenceYear(data.conferenceYear))throw Error('会议年份无效。');
    const conference=data.itemType==='conferencePaper',conferenceYear=data.conferenceYear||'';
    const conferenceCode = data.conferenceCode || "";
    if (conferenceCode && (!conference || typeof conferenceCode !== "string"
      || !/^[A-Z][A-Z0-9-]{1,15}(?:19|20)\d{2}$/.test(conferenceCode)
      || !conferenceYear || !conferenceCode.endsWith(conferenceYear))) throw Error("会议简称无效。");
    const bound = parent(data.parentItemKey);
    const journal = (data.journal || bound?.getField("publicationTitle") || "").trim();
    const abbreviation = (data.abbreviation || bound?.getField("journalAbbreviation") || "").trim();
    const articleKind=data.articleKind||"research";
    if(!["research","review","dataset"].includes(articleKind))throw Error("文献类型无效。");
    const root = rootPath(), folders = [""], records = [];
    if (root) {
      async function walk(path, relative, depth) {
        const record = {path,relative,label:folderLabel(PathUtils.filename(path)),files:[],hasChildren:false};
        records.push(record);
        const children = await IOUtils.getChildren(path);
        const batchSize = 16;
        for (let i = 0; i < children.length; i += batchSize) {
          const visible = children.slice(i, i + batchSize)
            .map(child => ({child, name: PathUtils.filename(child)}))
            .filter(({name}) => !name.startsWith(".") && !["研迹临时", "研迹测试"].includes(name));
          const entries = await Promise.all(visible.map(async entry => ({
            ...entry, stat: await IOUtils.stat(entry.child, {followSymlinks: false})
          })));
          // Preserve enumeration order so journal matching samples the same PDF names.
          for (const {child, name, stat} of entries) {
            if (stat.isSymlink) continue;
            if (stat.type !== "directory") {
              if (/\.pdf$/i.test(name) && record.files.length < 24) record.files.push(name);
              continue;
            }
            if (name.endsWith(supplementFolderSuffix)) continue;
            record.hasChildren = true;
            if (depth === 3) continue;
            const next = relative ? relative + "/" + name : name;
            folders.push(next);
            await walk(child, next, depth + 1);
          }
        }
      }
      await walk(root, "", 0);
    }
    folders.sort((a,b) => a.localeCompare(b,"zh-CN",{numeric:true}));
    const savedEntries=mappings();
    let saved=savedEntries[journal] || Object.entries(savedEntries).find(([name])=>journalKey(name)===journalKey(journal))?.[1];
    const aliases=journalAliases(journal,abbreviation);
    if (conferenceCode) aliases.scores.set(journalKey(conferenceCode),110);
    else if (conference&&conferenceYear) {
      const code=abbreviation||aliases.short;
      aliases.scores.set(journalKey(code.endsWith(conferenceYear)?code:code+conferenceYear),105);
    }
    const pathKey=value=>{const key=value.replace(/\\/g,"/").replace(/\/$/,"");return Zotero.isWin?key.toLowerCase():key;};
    const byPath=new Map(records.map(record=>[pathKey(record.path),record]));
    const byFolder=new Map(records.map(record=>[record.relative,record]));
    const publisher=publisherSources.find(([host])=>host.test(data.sourceHost||''));
    const conferenceRoots = records.filter(record => record.relative && !record.relative.includes("/") && conferenceRootName(record.label));
    const conferenceRoot = conferenceRoots.length === 1 ? conferenceRoots[0].relative : "";
    const aamas = conference && (/^AAMAS(?:19|20)\d{2}$/.test(conferenceCode) ||
      /^AAMAS(?:(?:19|20)\d{2})?$/i.test(abbreviation) || /^AAMAS(?:\W|$)/i.test(journal));
    const providedSeries = conferenceCode.slice(0, -4) || abbreviation.toUpperCase()
      .replace(/(?:['’‘]\s*\d{2}|[- ]?(?:19|20)\d{2})$/, "").trim();
    const familyKey = !conference ? "" : aamas ? "aamas" : conferenceFamilyKey(providedSeries);
    const familyKeys = familyKey ? [familyKey, ...(conferenceFamilyAliases[familyKey] || [])] : [];
    const families = conferenceRoot && familyKey ? records.filter(record =>
      record.relative.startsWith(conferenceRoot + "/") &&
      !record.relative.slice(conferenceRoot.length + 1).includes("/") &&
      familyKeys.includes(journalKey(record.label))) : [];
    const family = families.find(record => journalKey(record.label) === familyKey) || (families.length === 1 ? families[0] : null);
    const seriesCode = aamas || conferenceFamilyAliases[familyKey] ? familyKey.toUpperCase() : providedSeries;
    const hasSeriesCode = conference && /^[A-Z][A-Z0-9-]{1,15}$/.test(seriesCode) && !invalidNewName(seriesCode);
    const familyFolder = family?.relative || (conferenceRoot && !families.length && hasSeriesCode
      ? conferenceRoot + "/" + seriesCode : "");
    const yearLabel = conferenceYear.replace(/^20(?=\d{2}$)/, "");
    const annualCode = yearLabel && hasSeriesCode ? seriesCode + yearLabel : "";
    const oldCode = aliases.short;
    const oldLeaf = oldCode + conferenceYear;
    const generatedLegacy = conferenceCode && conferenceRoot && oldCode && journalKey(oldLeaf) !== journalKey(conferenceCode)
      ? {folder:conferenceRoot + "/" + oldLeaf, abbreviation:oldCode} : undefined;
    if (generatedLegacy && saved?.folder === generatedLegacy.folder && saved.abbreviation === generatedLegacy.abbreviation) {
      saved = null;
    }
    function isPreviousSeriesFolder(relative) {
      const [top, series = "", year] = relative.split("/");
      if (pathKey(top) !== pathKey(conferenceRoot)) return false;
      const key = journalKey(folderLabel(series));
      return familyKeys.some(family => key === family ||
        year === undefined && key.startsWith(family) && /^(?:(?:19|20)\d{2}|\d{2})$/.test(key.slice(family.length)));
    }
    // Learned settings from old flat folders or other years are not manual project destinations.
    const manualMapping = saved?.folder && byFolder.has(saved.folder) && !isPreviousSeriesFolder(saved.folder);
    const useEditionFolders = articleKind === "research" && familyFolder && hasSeriesCode && (aamas || !manualMapping);
    let annualFolder = useEditionFolders && yearLabel ? familyFolder + "/" + yearLabel : "";
    // Reuse a previous edition directory if the user's library still has only its long form.
    const previousFolder = familyFolder + "/" + conferenceYear;
    if (annualFolder && !byFolder.has(annualFolder) && byFolder.has(previousFolder)) annualFolder = previousFolder;
    const editionNeedsYear = Boolean(useEditionFolders && !conferenceYear);
    const useAutomaticMatch = !annualFolder && !editionNeedsYear && !(aamas && articleKind === "research");
    const legacyConferenceDefault = !aamas && generatedLegacy || (annualFolder
      ? {folder:conferenceRoot + "/" + seriesCode + conferenceYear, abbreviation:aamas ? "AAMAS" : seriesCode + conferenceYear} : generatedLegacy);
    const validAutomaticFolder=record=>record.relative!==legacyConferenceDefault?.folder;
    const conferenceFolder=r=>conferenceRoots.some(root=>r.relative.startsWith(root.relative+'/'))&&(!conferenceYear||!/(?:19|20)\d{2}/.test(r.label)||r.label.includes(conferenceYear));
    const allowedFolder=record=>{if(conference){const top=byFolder.get(record.relative.split('/')[0]);return !top||!publisherSources.some(([,label])=>label.test(top.label));}if(!publisher)return true;const top=byFolder.get(record.relative.split('/')[0]);return !top||!publisherSources.some(([,label])=>label.test(top.label))||publisher[1].test(top.label)};
    const categoryRoots={};
    for(const[kind,pattern]of Object.entries({review:/^(?:surveys?|reviews?|综述)$/i,dataset:/^(?:datasource|datasets?|data|数据集|数据源)$/i})){
      const found=records.filter(row=>row.relative&&pattern.test(row.label));
      const explicit=kind==='dataset'?found.filter(row=>!/^data$/i.test(row.label)):found;
      const candidates=explicit.length?explicit:found;
      if(candidates.length===1)categoryRoots[kind]=candidates[0].relative;
    }
    async function itemFolders(item) {
      const result=new Set();
      for(const file of await Zotero.Items.getAsync(item.getAttachments())) {
        if(file.deleted||!file.isPDFAttachment()) continue;
        const filename=await file.getFilePathAsync();
        if(!filename) continue;
        const record=byPath.get(pathKey(PathUtils.parent(filename)));
        if(record&&allowedFolder(record)&&validAutomaticFolder(record)) result.add(record.relative);
      }
      return result;
    }
    let selected = annualFolder ? byFolder.get(annualFolder) : useAutomaticMatch && saved && byFolder.get(saved.folder);
    let ambiguous = false;
    if(selected&&!allowedFolder(selected))selected=null;
    if(useAutomaticMatch&&!selected&&bound){const paths=await itemFolders(bound);if(paths.size===1)selected=byFolder.get([...paths][0]);}
    if(useAutomaticMatch&&!selected){
      const ranked=records.filter(record=>record.relative&&(!record.hasChildren||record.files.length)&&allowedFolder(record)&&validAutomaticFolder(record)&&(!conference||conferenceFolder(record))).map(record=>{
        let score=aliases.scores.get(journalKey(record.label))||0;
        const codes=fileCodeCounts(record.files);
        if(codes.size===1)score=Math.max(score,(aliases.scores.get([...codes.keys()][0])||0)-5);
        return {record,score};
      }).filter(row=>row.score>0).sort((a,b)=>b.score-a.score);
      if(ranked.length && (ranked.length===1||ranked[0].score>ranked[1].score)) selected=ranked[0].record;
      else if(ranked.length)ambiguous=true;
    }
    if(useAutomaticMatch&&!selected&&journal&&root){
      const search=new Zotero.Search(); search.libraryID=Zotero.Libraries.userLibraryID;
      search.addCondition(conference?"proceedingsTitle":"publicationTitle","is",journal);
      const ids=await search.search(), paths=new Set();
      for(const item of await Zotero.Items.getAsync(ids.slice(0,20))) if(item.isRegularItem()&&!item.deleted) for(const folder of await itemFolders(item)) paths.add(folder);
      if(paths.size===1)selected=byFolder.get([...paths][0]);
      else if(paths.size>1)ambiguous=true;
    }
    let short=saved?.abbreviation||abbreviation;
    if(selected&&!saved?.abbreviation){
      const key=journalKey(selected.label), codes=fileCodeCounts(selected.files);
      const matching=[...codes.entries()].filter(([key])=>aliases.scores.has(key)).map(([,code])=>code);
      const learned=(matching.length?matching:codes.size===1?[...codes.values()]:[]).sort((a,b)=>b.count-a.count)[0];
      short=aliases.scores.has(key)&&/^(?:[A-Z0-9]{1,12}|npj[A-Z0-9]+)$/.test(selected.label) ? selected.label : learned?.value||abbreviation||aliases.short||selected.label;
    }
    if(conference)short=saved?.abbreviation||conferenceCode||abbreviation||aliases.short;
    if (annualCode && !manualMapping) short = annualCode;
    else if (editionNeedsYear) short = seriesCode;
    else if (aamas && articleKind === "research") short = annualCode || "AAMAS";
    if(articleKind!=="research"){
      const remembered=kindMappings()[articleKind+"|"+journalKey(journal)],base=categoryRoots[articleKind];
      const inside=row=>base&&row&&(row.relative===base||row.relative.startsWith(base+"/"));
      if(remembered&&byFolder.has(remembered))selected=byFolder.get(remembered);
      else if(!inside(selected)){
        const ranked=records.filter(row=>inside(row)&&row.relative!==base).map(row=>({row,score:aliases.scores.get(journalKey(row.label))||0})).filter(row=>row.score>0).sort((a,b)=>b.score-a.score);
        if(ranked.length&&(ranked.length===1||ranked[0].score>ranked[1].score))selected=ranked[0].row;
        else{
          const general=records.filter(row=>inside(row)&&row.relative!==base&&!row.relative.slice(base.length+1).includes('/')&&/^(?:八仙过海|其他|综合|misc|general|others?)$/i.test(row.label));
          selected=general.length===1?general[0]:byFolder.get(base);
        }
      }
    }
    let newFolder, newFolderParent;
    if (!selected && annualFolder) {
      const path = PathUtils.join(root, ...annualFolder.split("/"));
      const missingParent = !family && !await IOUtils.exists(PathUtils.parent(path));
      if ((family || missingParent) && !await IOUtils.exists(path)) {
        newFolder = annualFolder;
        if (missingParent) newFolderParent = familyFolder;
        folders.push(newFolder);
        selected = {relative:newFolder};
      }
    } else if (useAutomaticMatch&&!selected&&!ambiguous&&journal&&root&&articleKind==='research') {
      const source=publisher;
      const parents=conference?conferenceRoots:source?records.filter(row=>row.relative&&!row.relative.includes('/')&&source[1].test(row.label)):[];
      if(!saved?.abbreviation&&/\s/.test(short))short=aliases.short;
      const code=(short||aliases.short).normalize('NFKC').replace(/[<>:"/\\|?*\u0000-\u001f]/g,' ').replace(/\s+/g,' ').replace(/[. ]+$/,'').trim();
      if(parents.length===1&&code&&code.length<=100&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(code)){
        const leaf=conference && yearLabel && !code.endsWith(yearLabel) ? code + yearLabel : code;
        const candidate=parents[0].relative+'/'+leaf;
        if(!await IOUtils.exists(PathUtils.join(parents[0].path,leaf))){newFolder=candidate;folders.push(candidate);selected={relative:candidate};short=short||aliases.short;}
      }
    }
    const newConferenceFolder = newFolder && annualFolder || editionNeedsYear
      ? {root:conferenceRoot, name:familyFolder.split("/").at(-1), year:yearLabel} : undefined;
    const renamedPath = await renamedPaper(data.previousPDFPath, root, byFolder);
    return {root,folders,renamedPath,openFolder:true,supplementFiles:true,journal,folder:selected?selected.relative:null,newFolder,newFolderParent,newConferenceFolder,abbreviation:short,...(legacyConferenceDefault?{legacyConferenceDefault}:{}),categoryRoots,classifiedFolders:true,publisherFolders:true,springerFolders:true,conferenceFolders:true,editionFolders:true,
      ...(annualFolder && selected?.relative === annualFolder ? {conferenceEditionFolder:annualFolder} : {}),
      ...(editionNeedsYear ? {conferenceEditionNeedsYear:true} : {}),
      ...((annualFolder && selected?.relative === annualFolder || editionNeedsYear) && familyKey
        ? {conferenceEditionSeries:{root:conferenceRoot,keys:familyKeys,code:seriesCode}} : {}),readerUpload:true,readerHTML:true,journalCatalog:true,autoImport:typeof YanjiPDFImport!=="undefined",localImport:true,pickStatus:true,readerSave:readerAvailable()};
  }
  async function catalog(){
    const base=await info({}),records=[];
    if(!base.root)throw Error('请先选择文献库根目录。');
    const filenameRows=new Map(),codeRows=new Map();
    const remember=(map,key,row)=>{if(!map.has(key))map.set(key,[]);if(!map.get(key).includes(row))map.get(key).push(row);};
    for(const folder of base.folders.filter(Boolean)){
      const parts=folder.split('/'),leaf=folderLabel(parts.at(-1)),top=folderLabel(parts[0]);
      if(parts.length===1&&!/^arxiv$/i.test(leaf))continue;
      if(parts.length>2||/^(?:HFPapers|八仙过海|其他|综合|misc|general|others?|博士论文|硕士论文|学位论文|reports?)$/i.test(leaf))continue;
      const files=(await IOUtils.getChildren(PathUtils.join(base.root,...parts))).filter(path=>/\.pdf$/i.test(path)).map(path=>PathUtils.filename(path));
      const codes=fileCodeCounts(files),ranked=[...codes.values()].sort((a,b)=>b.count-a.count);
      const known=publisherSources.some(([,label])=>label.test(top))||/^(?:中文期刊|surveys?|reviews?|综述|datasource|datasets?|数据集|数据源)$/i.test(top);
      if(/^(?:confs?|conferences?)$/i.test(top)&&!/^(?:TMLR|JMLR)$/i.test(leaf))continue;
      if(!known&&!/^arxiv$|^TMLR$|^JMLR$/i.test(leaf)&&ranked.length!==1)continue;
      const abbreviation=/^(?:[A-Z0-9][A-Z0-9&-]{0,19}|arXiv|npj[A-Z0-9]+)$/.test(leaf)?leaf:ranked[0]?.value||leaf;
      const row={id:folder,folder,abbreviation,journal:/^arxiv$/i.test(leaf)?'arXiv':'',aliases:[],names:new Map(),kind:/^(?:surveys?|reviews?|综述)$/i.test(top)?'review':/^(?:datasource|datasets?|数据集|数据源)$/i.test(top)?'dataset':'research',publisher:top,files:files.length,verified:false,enabled:true,evidence:'folder'};
      records.push(row);
      for(const file of files)remember(filenameRows,file.normalize('NFKC').toLowerCase(),row);
      if(codes.size===1){remember(codeRows,journalKey(abbreviation),row);remember(codeRows,[...codes.keys()][0],row);}
    }
    const publication=Zotero.ItemFields.getID('publicationTitle');
    const items=await Zotero.DB.queryAsync('SELECT a.path, v.value AS journal FROM itemAttachments a JOIN items i ON i.itemID=a.itemID JOIN itemData d ON d.itemID=a.parentItemID AND d.fieldID=? JOIN itemDataValues v ON v.valueID=d.valueID WHERE i.libraryID=? AND a.contentType=? AND a.itemID NOT IN (SELECT itemID FROM deletedItems) AND a.parentItemID NOT IN (SELECT itemID FROM deletedItems)',[publication,Zotero.Libraries.userLibraryID,'application/pdf']);
    for(const item of items){
      if(!item.path||!item.journal)continue;
      const name=item.path.replace(/^storage:/,'').split(/[\\/]/).at(-1),exact=filenameRows.get(name.normalize('NFKC').toLowerCase());
      const code=fileSourceCode(name);
      const targets=exact?.length===1?exact:code&&codeRows.get(journalKey(code))?.length===1?codeRows.get(journalKey(code)):[];
      for(const row of targets||[])row.names.set(item.journal,(row.names.get(item.journal)||0)+1);
    }
    for(const[name,saved]of Object.entries(mappings())){
      const row=records.find(row=>row.folder===saved.folder);if(row)row.names.set(name,(row.names.get(name)||0)+1);
    }
    const feedNames=[...new Set((await Zotero.Feeds.getAll()).map(feed=>feed.name).filter(Boolean))];
    return{root:base.root,folders:base.folders,rows:records.map(({names,...row})=>{
      const ranked=[...names].sort((a,b)=>b[1]-a[1]);
      if(ranked.length){row.journal=ranked[0][0];row.aliases=ranked.filter(([name])=>name!==row.journal&&journalKey(name)===journalKey(row.journal)).map(([name])=>name);row.evidence='zotero';}
      if(!row.journal){const candidates=feedNames.filter(name=>journalAliases(name.replace(/['’]s\b/g,''),'').scores.has(journalKey(row.abbreviation)));if(candidates.length===1){row.journal=candidates[0];row.evidence='feed';}}
      row.ambiguous=ranked.length>1&&ranked[0][1]<ranked[1][1]*2;
      return row;
    })};
  }
  async function pickRoot() {
    const {FilePicker} = ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs");
    const picker = new FilePicker();
    picker.init(Zotero.getMainWindow(), "选择文献库根目录", picker.modeGetFolder);
    if (rootPath()) picker.displayDirectory = rootPath();
    if (await picker.show() !== picker.returnOK) return {cancelled:true};
    if (picker.file !== rootPath()) { set("root", picker.file); set("journals", "{}");set("kindFolders","{}"); }
    return {root:rootPath()};
  }
  function filename(value) {
    if (typeof value !== "string" || !value.trim() || value.length > 220 || /[<>:"/\\|?*\u0000-\u001f]/.test(value) || !/\.pdf$/i.test(value) || /[. ]\.pdf$/i.test(value) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(value)) throw Error("PDF 文件名无效或过长，请在文件名框中缩短后重试。");
    return value;
  }
  async function verifyPDF(path) {
    const header=new TextDecoder("latin1").decode(await IOUtils.read(path,{maxBytes:1024}));
    if(!header.includes("%PDF-"))throw Error("下载结果不是 PDF，可能返回了登录或验证页面。请先在网页中确认 PDF 可以打开。");
  }
  async function prepare(data) {
    for (const [token, plan] of plans) if (Date.now() - plan.at > 3600000 && !plan.picking && !plan.reading && !plan.running) plans.delete(token);
    if(data.sourceId!==undefined&&(typeof data.sourceId!=="string"||data.sourceId.length>4096))throw Error("文献来源无效。");
    const name=filename(data.filename);
    const target = PathUtils.join(await directory(data.folder,data.createFolder===true),name);
    const item = parent(data.parentItemKey);
    if(data.autoImport!==undefined&&typeof data.autoImport!=="boolean")throw Error("自动入库选项无效。");
    const metadata=data.autoImport?YanjiPDFImport.metadata(data.metadata,{abbreviation:data.abbreviation,folder:data.folder}):null;
    const active = [...plans].find(([,plan])=>data.sourceId&&plan.sourceId===data.sourceId&&plan.target===target&&plan.parentItemKey===(data.parentItemKey||"")&&plan.autoImport===(data.autoImport===true)&&(plan.picking||plan.reading||plan.running));
    if(active){const[token,plan]=active;return{token,temporaryName:token+"/"+plan.temporaryName,autoImport:plan.autoImport,readerUpload:true,localImport:true,pickStatus:true,readerSave:readerAvailable(),resumed:true};}
    if (await IOUtils.exists(target)) {
      if(data.autoImport&&data.existingPath===target){await verifyPDF(target);return{existing:true,path:target,...await YanjiPDFImport.add(target,metadata,data.parentItemKey),autoImport:true};}
      if (item) for (const file of await Zotero.Items.getAsync(item.getAttachments())) {
        if (!file.deleted && file.isPDFAttachment() && await file.getFilePathAsync() === target) return {existing:true, path:target, attachmentKey:file.key};
      }
      throw Error("同名 PDF 已存在，未覆盖。请调整文件名，或在 Zotero 中关联已有文件。");
    }
    if (typeof data.journal !== "string" || data.journal.length > 500 || typeof data.abbreviation !== "string" || data.abbreviation.length > 100) throw Error("期刊信息无效。");
    const articleKind=data.articleKind||"research";
    if(!["research","review","dataset"].includes(articleKind))throw Error("文献类型无效。");
    const token = Zotero.Utilities.randomString(32);
    const temporaryName=data.filename.slice(0,-4).slice(0,116).replace(/[\uD800-\uDBFF]$/,"").replace(/[. ]+$/,"")+".pdf";
    plans.set(token, {target, temporaryName, sourceId:data.sourceId||"", autoImport:data.autoImport===true, metadata, parentItemKey:data.parentItemKey || "", journal:data.journal, abbreviation:data.abbreviation, folder:data.folder,articleKind, at:Date.now(), running:false});
    return {token, temporaryName:token+"/"+temporaryName,autoImport:data.autoImport===true,readerUpload:true,localImport:true,pickStatus:true,readerSave:readerAvailable()};
  }
  function pickStatus(data) {
    const plan = plans.get(data.token);
    if (!plan || Date.now() - plan.at > 3600000) throw Error("保存任务已过期，请重新选择 PDF。");
    if(plan.error)throw Object.assign(Error(plan.error),{code:plan.errorCode});
    if (plan.result) return plan.result;
    return plan.cancelled?{cancelled:true}:{pending:true,operation:plan.picking?"pick":plan.reading?"reader":plan.running?"import":null};
  }
  function available(plan){
    const other=[...plans.values()].find(row=>row!==plan&&(row.picking||row.reading));
    if(other)throw Object.assign(Error(other.picking?"另一份 PDF 正在选择文件，请先在 Zotero 完成或取消文件选择。":"另一份 PDF 正在通过阅读器保存，请稍后重试。"),{code:"NATIVE_SAVE_BUSY"});
  }
  function pick(data) {
    const state=pickStatus(data),plan=plans.get(data.token);
    if(!state.pending||plan.picking||plan.reading||plan.running)return state;
    available(plan);
    plan.picking=true;
    (async()=>{
      const {FilePicker} = ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs");
      const picker = new FilePicker();
      picker.init(Zotero.getMainWindow(), "选择从 PDF 阅读器保存的文件", picker.modeOpen);
      picker.appendFilter("PDF", "*.pdf");
      if (await picker.show() !== picker.returnOK) {plan.cancelled=true;return;}
      await serialize(() => finish({token:data.token,path:picker.file},true));
    })().catch(error=>{plan.error=error.message;plan.errorCode=error.code;Zotero.logError(error)}).finally(()=>{plan.picking=false});
    return state;
  }
  function reader(data) {
    if(!readerAvailable())throw Error("请安装 Windows 版研迹配套插件 0.4.0，以自动调用 Edge 阅读器。");
    const state=pickStatus(data),plan=plans.get(data.token);
    if(!state.pending||plan.reading||plan.picking||plan.running)return state;
    available(plan);
    plan.reading=true;
    (async()=>{
      const path=await YanjiPDFReader.save({token:data.token,temporaryName:plan.temporaryName,url:data.url});
      await serialize(() => finish({token:data.token,path}));
    })().catch(error=>{plan.error=error.message;plan.errorCode=error.code;Zotero.logError(error)}).finally(()=>{plan.reading=false});
    return state;
  }
  async function finish(data, localFile = false) {
    const plan = plans.get(data.token);
    if (!plan || Date.now() - plan.at > 3600000) throw Error("下载任务已过期，请重新保存 PDF。");
    if (plan.result) return plan.result;
    if (plan.running) throw Error("这份 PDF 正在入库，请稍候。");
    if (typeof data.path !== "string" || !PathUtils.isAbsolute(data.path)) throw Error("下载临时文件不属于本次任务。");
    const staging=PathUtils.parent(data.path);
    if(!localFile&&(PathUtils.filename(data.path)!==plan.temporaryName||PathUtils.filename(staging)!==data.token||PathUtils.filename(PathUtils.parent(staging))!=="研迹临时")) throw Error("下载临时文件不属于本次任务。");
    plan.running = true;
    try {
      await verifyPDF(data.path);
      // Recheck the directory and collisions after the browser finishes downloading.
      const currentTarget = PathUtils.join(await directory(plan.folder), PathUtils.filename(plan.target));
      if (currentTarget !== plan.target) throw Error("文献库根目录已改变，请重新打开保存窗口。");
      if (await IOUtils.exists(plan.target)) {
        if (await Zotero.Utilities.Internal.md5Async(data.path) !== await Zotero.Utilities.Internal.md5Async(plan.target)) throw Error("保存位置已出现不同内容的同名文件，未覆盖。");
      } else await IOUtils.copy(data.path, plan.target, {noOverwrite:true});
      const item = parent(plan.parentItemKey);
      let attachmentKey = "", warning = "", imported={};
      if(plan.autoImport){
        try{imported=await YanjiPDFImport.add(plan.target,plan.metadata,plan.parentItemKey);attachmentKey=imported.attachmentKey;warning=imported.warning||"";}
        catch(error){Zotero.logError(error);warning="PDF 已保存，自动入库失败："+error.message;}
      } else if (item) {
        try {
          const attachments = await Zotero.Items.getAsync(item.getAttachments());
          let attachment;
          for (const file of attachments) if (!file.deleted && file.isPDFAttachment() && await file.getFilePathAsync() === plan.target) { attachment = file; break; }
          if (!attachment) attachment = await Zotero.Attachments.linkFromFile({file:plan.target, parentItemID:item.id, contentType:"application/pdf", title:"PDF"});
          attachmentKey = attachment.key;
        } catch (error) { Zotero.logError(error); warning = "PDF 已保存，关联 Zotero 失败：" + error.message; }
      }
      if (plan.journal) {
        const saved=mappings(),old=Object.entries(saved).find(([name])=>journalKey(name)===journalKey(plan.journal))?.[1];
        for(const name of Object.keys(saved))if(journalKey(name)===journalKey(plan.journal))delete saved[name];
        saved[plan.journal]=plan.articleKind==='research'?{folder:plan.folder,abbreviation:plan.abbreviation}:{...old,abbreviation:plan.abbreviation};set("journals",JSON.stringify(saved));
        if(plan.articleKind!=='research'){const kinds=kindMappings();kinds[plan.articleKind+'|'+journalKey(plan.journal)]=plan.folder;set('kindFolders',JSON.stringify(kinds))}
      }
      plan.result = {...imported,path:plan.target, attachmentKey, warning};
      if(!localFile){await IOUtils.remove(data.path);await IOUtils.remove(staging);}
      return plan.result;
    } finally { plan.running = false; }
  }
  const supplementMimes = new Map(Object.entries({
    pdf:"application/pdf", zip:"application/zip", gz:"application/gzip", tgz:"application/gzip",
    rar:"application/vnd.rar", "7z":"application/x-7z-compressed",
    csv:"text/csv", tsv:"text/tab-separated-values", txt:"text/plain", json:"application/json",
    xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xls:"application/vnd.ms-excel",
    docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document", doc:"application/msword",
    pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation", ppt:"application/vnd.ms-powerpoint",
    png:"image/png", jpg:"image/jpeg", jpeg:"image/jpeg", gif:"image/gif",
    webp:"image/webp", tif:"image/tiff", tiff:"image/tiff",
    mp4:"video/mp4", mp3:"audio/mpeg", wav:"audio/wav"
  }));
  const supplementExt = name => name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() || "";
  const splitPath = path => path.split(/[\\/]/);
  const comparablePath = path => Zotero.isWin ? path.replace(/\\/g,"/").toLowerCase() : path;
  function supplementName(value = "") {
    if (typeof value !== "string" || (value && (invalidNewName(value) || value.length > 220 || value.startsWith(".") ||
        /[<>:"/\\|?*\u0000-\u001f]/.test(value)))) throw Error("补充材料文件名无效。");
    const ext = supplementExt(value);
    if (ext && !supplementMimes.has(ext)) throw Error("此补充材料文件类型不支持保存。");
    return value;
  }
  async function ordinary(path, type, message) {
    const stat = await IOUtils.stat(path, {followSymlinks:false});
    if (stat.type !== type || stat.isSymlink) throw Error(message);
  }
  async function supplementPaper(pdfPath, root) {
    if (!root || typeof pdfPath !== "string" || !PathUtils.isAbsolute(pdfPath) || pdfPath.length > 2000 ||
        splitPath(pdfPath).some(part => part === "." || part === ".." || (Zotero.isWin && /[. ]$/.test(part)))) {
      throw Error("请先将正文 PDF 保存到当前文献库。");
    }
    const rootPrefix = comparablePath(root).replace(/\/+$/,"") + "/";
    if (!comparablePath(pdfPath).startsWith(rootPrefix)) throw Error("正文 PDF 不在当前文献库内。");
    const relative = splitPath(pdfPath.slice(rootPrefix.length));
    const mainName = relative.pop();
    if (!/\.pdf$/i.test(mainName) || invalidNewName(mainName) || /[<>:"|?*\u0000-\u001f]/.test(mainName)) {
      throw Error("正文必须是已保存的 PDF 文件。");
    }
    const supplementFolder = mainName.slice(0,-4) + supplementFolderSuffix;
    if (invalidNewName(supplementFolder)) throw Error("正文文件名太长，无法建立补充材料目录。");
    await ordinary(root,"directory","请选择普通的文献库根目录。");
    const folder = relative.join("/");
    const main = PathUtils.join(await directory(folder),mainName);
    await ordinary(main,"regular","正文必须是已保存的普通 PDF 文件。");
    await verifyPDF(main);
    return {main, folder:folder ? folder + "/" + supplementFolder : supplementFolder};
  }
  async function supplementPrepare(data) {
    for (const [token, plan] of supplementPlans) if (Date.now()-plan.at>3600000) supplementPlans.delete(token);
    if (typeof data.identity !== "string" || !/^[a-f0-9]{64}$/.test(data.identity)) throw Error("补充材料来源无效。");
    const attachmentKey = data.attachmentKey ?? "";
    if (typeof attachmentKey !== "string" || (attachmentKey && !/^[A-Z0-9]{8}$/.test(attachmentKey))) {
      throw Error("正文 PDF 附件无效。");
    }
    const root = rootPath();
    await supplementPaper(data.pdfPath,root);
    const name = supplementName(data.filename);
    const ext = supplementExt(name);
    const base = (ext ? name.slice(0,-ext.length-1) : name).slice(0,116)
      .replace(/[\uD800-\uDBFF]$/,"").replace(/[. ]+$/,"") || "补充材料";
    const temporaryName = base + "." + (ext || "tmp");
    const token = Zotero.Utilities.randomString(32);
    supplementPlans.set(token,{root,pdfPath:data.pdfPath,attachmentKey,identity:data.identity,name,temporaryName,at:Date.now()});
    return {token,temporaryName:token+"/"+temporaryName};
  }
  async function supplementFormat(path, name, declaredMime) {
    if (declaredMime !== undefined && (typeof declaredMime !== "string" || declaredMime.length > 200)) {
      throw Error("补充材料类型无效。");
    }
    const mime = (declaredMime || "").split(";")[0].trim().toLowerCase();
    const bytes = await IOUtils.read(path,{maxBytes:4096});
    const bom = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" :
      bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
    const text = new TextDecoder(bom).decode(bytes).trimStart();
    if (mime === "text/html" || mime === "application/xhtml+xml" ||
        /^(?:<\?xml[^>]*>\s*|<!--[\s\S]*?-->\s*)*(?:<!doctype\s+html\b|<(?:html|head|body|form|script|title|meta|iframe)\b)/i.test(text)) {
      throw Error("网站返回了网页，可能需要登录或完成验证。");
    }
    const extension = supplementExt(name);
    const type = mime === "application/x-zip-compressed" ? "application/zip" :
      mime === "application/x-gzip" ? "application/gzip" : mime;
    const magic = String.fromCharCode(...bytes.subarray(0,12));
    const signatures = {
      pdf:text.slice(0,1024).includes("%PDF-"),
      zip:/^PK(?:\x03\x04|\x05\x06|\x07\x08)/.test(magic),
      gz:magic.startsWith("\x1f\x8b"),
      png:magic.startsWith("\x89PNG\r\n\x1a\n"),
      jpg:magic.startsWith("\xff\xd8\xff"),
      gif:/^GIF8[79]a/.test(magic),
      webp:magic.startsWith("RIFF") && magic.slice(8)==="WEBP"
    };
    const detected = (!type || type==="application/octet-stream") &&
      Object.keys(signatures).find(ext => signatures[ext]);
    const ext = extension || [...supplementMimes].find(([,value]) => value === type)?.[0] || detected;
    if (!ext) throw Error("无法确定补充材料的文件类型。");
    let valid;
    switch (ext) {
      case "pdf": case "zip": case "gz": case "png": case "jpg": case "gif": case "webp": valid = signatures[ext]; break;
      case "xlsx": case "docx": case "pptx": valid = signatures.zip; break;
      case "tgz": valid = signatures.gz; break;
      case "rar": valid = magic.startsWith("Rar!\x1a\x07"); break;
      case "7z": valid = magic.startsWith("7z\xbc\xaf\x27\x1c"); break;
      case "xls": case "doc": case "ppt": valid = magic.startsWith("\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"); break;
      case "jpeg": valid = signatures.jpg; break;
      case "tif": case "tiff": valid = /^(?:II\x2a\x00|MM\x00\x2a)/.test(magic); break;
      case "mp4": valid = magic.slice(4,8)==="ftyp"; break;
      case "mp3": valid = magic.startsWith("ID3") || bytes[0]===0xff && (bytes[1]&0xe0)===0xe0; break;
      case "wav": valid = magic.startsWith("RIFF") && magic.slice(8)==="WAVE"; break;
      default: valid = !!bytes.length && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text);
    }
    if (!valid) throw Error("下载内容与补充材料文件类型不符。");
    return {ext,name:extension ? name : (name || "补充材料")+"."+ext};
  }
  async function supplementParent(key, paper) {
    const attachment = Zotero.Items.getByLibraryAndKey(Zotero.Libraries.userLibraryID,key);
    if (!attachment || attachment.deleted || !attachment.isPDFAttachment() || !attachment.parentItemID) return null;
    const path = await attachment.getFilePathAsync();
    const samePath = path && comparablePath(path)===comparablePath(paper);
    if (!samePath && (await attachment.attachmentHash ?? attachment.attachmentSyncedHash) !==
        await Zotero.Utilities.Internal.md5Async(paper)) return null;
    const item = await Zotero.Items.getAsync(attachment.parentItemID);
    return item && !item.deleted && item.isRegularItem() && item.libraryID === Zotero.Libraries.userLibraryID ? item : null;
  }
  async function supplementFinish(data) {
    const plan = supplementPlans.get(data.token);
    if (!plan || Date.now()-plan.at>3600000) throw Error("补充材料下载已过期，请重试。");
    if (plan.result) return plan.result;
    if (plan.root !== rootPath()) throw Error("文献库根目录已改变，请重新打开保存窗口。");
    if (typeof data.path !== "string" || data.path.length > 2000 || !PathUtils.isAbsolute(data.path) ||
        splitPath(data.path).some(part => part === "." || part === ".." || (Zotero.isWin && /[. ]$/.test(part)))) {
      throw Error("补充材料临时文件不属于本次下载。");
    }
    const staging = PathUtils.parent(data.path), stagingRoot = PathUtils.parent(staging);
    if (PathUtils.filename(data.path)!==plan.temporaryName || PathUtils.filename(staging)!==data.token ||
        PathUtils.filename(stagingRoot)!=="研迹临时") throw Error("补充材料临时文件不属于本次下载。");
    for (const path of [stagingRoot,staging]) await ordinary(path,"directory","补充材料临时目录无效。");
    await ordinary(data.path,"regular","补充材料临时文件无效。");
    const hint = supplementExt(plan.name) ? "" : supplementName(data.filename);
    const name = supplementExt(hint) ? hint : plan.name || hint;
    const format = await supplementFormat(data.path,name,data.mime);
    const paper = await supplementPaper(plan.pdfPath,plan.root);
    const hash = await Zotero.Utilities.Internal.md5Async(data.path);
    if (format.ext==="pdf" && hash===await Zotero.Utilities.Internal.md5Async(paper.main)) {
      throw Error("下载内容与正文 PDF 相同。");
    }
    const folder = await directory(paper.folder,true);
    const history = JSON.parse(get("supplements") || "{}");
    const historyKey = comparablePath(paper.main) + "\n" + plan.identity;
    const prior = history[historyKey];
    const remembered = typeof prior === "string" && supplementMimes.has(supplementExt(prior)) && !/[\\/]/.test(prior)
      ? supplementName(prior) : "";
    const stem = format.name.slice(0,-format.ext.length-1);
    let target;
    for (let i=remembered ? 0 : 1; !target && i<=100; i++) {
      const name = i===0 ? remembered : i===1 ? format.name : stem+" ("+i+")."+format.ext;
      const candidate = PathUtils.join(folder,name);
      if (!await IOUtils.exists(candidate)) {
        if (i===0) continue;
        await IOUtils.copy(data.path,candidate,{noOverwrite:true});
        target=candidate;
      } else {
        await ordinary(candidate,"regular","同名补充材料不是普通文件。");
        if (hash===await Zotero.Utilities.Internal.md5Async(candidate)) target=candidate;
      }
    }
    if (!target) throw Error("同名补充材料过多，请重新命名后保存。");
    history[historyKey] = PathUtils.filename(target);
    set("supplements",JSON.stringify(history));
    let attachmentKey, warning;
    if (plan.attachmentKey) {
      try {
        const item = await supplementParent(plan.attachmentKey,paper.main);
        if (!item) warning="补充材料已保存，正文未匹配到 Zotero 中有父条目的 PDF。";
        else {
          const files = await Zotero.Items.getAsync(item.getAttachments());
          let attachment;
          for (const file of files) {
            if (!file.deleted && (await file.attachmentHash ?? file.attachmentSyncedHash)===hash) {
              attachment=file;
              break;
            }
          }
          if (!attachment) {
            const title = PathUtils.filename(target);
            attachment = await Zotero.Attachments.importFromFile({
              file:target, parentItemID:item.id, contentType:supplementMimes.get(supplementExt(title)), title
            });
          }
          attachmentKey=attachment.key;
        }
      } catch (error) {
        Zotero.logError(error);
        warning="补充材料已保存，关联 Zotero 失败："+error.message;
      }
    }
    plan.result = {path:target, ...(attachmentKey ? {attachmentKey} : {}), ...(warning ? {warning} : {})};
    try { await IOUtils.remove(data.path); await IOUtils.remove(staging); }
    catch (error) { Zotero.logError(error); }
    return plan.result;
  }
  async function readerHTML(data){
    if(typeof data.html!=='string'||data.html.length>5*1024*1024||!data.html.startsWith('<!doctype html>')||/<(?:script|iframe|object|embed)\b|<[^>]+\son[a-z]+\s*=|(?:href|src)\s*=\s*["']\s*javascript:/i.test(data.html)||!/^([a-f0-9]{64})$/.test(data.key))throw Error('阅读页内容无效。');
    const directory=PathUtils.join(Zotero.getTempDirectory().path,'yanji-reader');await IOUtils.makeDirectory(directory,{ignoreExisting:true,createAncestors:true});
    const target=PathUtils.join(directory,'yanji-'+data.key+'.html');if(await IOUtils.exists(target)&&(await IOUtils.stat(target,{followSymlinks:false})).isSymlink)throw Error('阅读页缓存路径无效。');
    await Zotero.File.putContentsAsync(target,data.html);
    return{url:Services.io.newFileURI(Zotero.File.pathToFile(target)).spec};
  }
  async function readerUpload(data){
    const plan=plans.get(data.token);if(!plan||Date.now()-plan.at>3600000)throw Error('PDF 保存任务已过期。');
    if(plan.result)return{complete:true,result:plan.result};
    if(!Number.isInteger(data.offset)||data.offset<0||!Number.isInteger(data.total)||data.total<5||data.total>100*1024*1024||typeof data.base64!=='string'||data.base64.length>524288||!data.base64.length||data.base64.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(data.base64))throw Error('PDF 数据格式无效。');
    const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',padding=data.base64.endsWith('==')?2:data.base64.endsWith('=')?1:0,chunk=new Uint8Array(data.base64.length/4*3-padding);let bits=0,value=0,index=0;
    for(const char of data.base64){if(char==='=')break;value=(value<<6)|alphabet.indexOf(char);bits+=6;if(bits>=8){bits-=8;chunk[index++]=(value>>bits)&255;}}
    if(data.offset+chunk.length>data.total)throw Error('PDF 数据长度不符。');
    if(!plan.upload){
      if(data.offset!==0||new TextDecoder().decode(chunk.subarray(0,1024)).indexOf('%PDF-')<0)throw Error('收到的数据不是 PDF。');
      const staging=PathUtils.join(Zotero.getTempDirectory().path,'研迹临时',data.token);await IOUtils.makeDirectory(staging,{ignoreExisting:true,createAncestors:true});
      const target=PathUtils.join(staging,plan.temporaryName);if(await IOUtils.exists(target))throw Error('PDF 临时文件已存在。');plan.upload={path:target,total:data.total,offset:0};
    }
    if(data.offset!==plan.upload.offset||data.total!==plan.upload.total)throw Error('PDF 数据顺序或长度不符。');
    await IOUtils.write(plan.upload.path,chunk,{mode:data.offset===0?'create':'append'});plan.upload.offset+=chunk.length;
    if(plan.upload.offset===plan.upload.total)return{complete:true,result:await finish({token:data.token,path:plan.upload.path})};
    return{received:plan.upload.offset};
  }
  const path = "/yanji/pdf/files";
  function Endpoint() {}
  Endpoint.prototype = {
    supportedMethods:["POST"], supportedDataTypes:["application/json"],
    async init({headers, data}) {
      const request = {headers:new Headers(headers), searchParams:new URLSearchParams()};
      if (!headers["zotero-allowed-request"] || headers.origin && !/^chrome-extension:\/\/[a-z]+$/.test(headers.origin)) return [403,"application/json",JSON.stringify({error:"仅接受本机扩展请求。"})];
      if (request.headers.get("Zotero-Server-ID") !== Zotero.Server.LocalAPI.getServerID()) return [409,"application/json",JSON.stringify({error:"Zotero 文献库已改变，请重新连接。"})];
      const rejected = await new Zotero.Server.LocalAPI.Root()._authenticateWriteRequest(request);
      if (rejected) return rejected;
      if (!data || !["info", "catalog", "root", "open-folder", "prepare", "finish", "pick", "pick-status", "reader", "reader-html", "reader-upload", "supplement-prepare", "supplement-finish"].includes(data.action)) return [400,"application/json",JSON.stringify({error:"PDF 保存操作无效。"})];
      async function run() {
        if (!activeEndpoint) return [503,"application/json",JSON.stringify({error:"研迹保存服务已重载，请重新打开保存窗口。"})];
        try {
          const result = await ({
            info, catalog, root: pickRoot, "open-folder": openFolder, prepare, finish, pick,
            "pick-status": pickStatus, reader, "reader-html": readerHTML, "reader-upload": readerUpload,
            "supplement-prepare": supplementPrepare, "supplement-finish": supplementFinish
          }[data.action])(data);
          return [200,"application/json",JSON.stringify(result)];
        } catch (error) {
          Zotero.logError(error);
          return [400,"application/json",JSON.stringify({error:error.message,code:error.code})];
        }
      }
      if (data.action === "catalog" || data.action === "pick-status") return run();
      if (choosingRoot) return [409,"application/json",JSON.stringify({error:"请先完成或取消文献库根目录选择。"})];
      // Form data is read-only; another PDF may still be writing or importing.
      if (data.action === "info" || data.action === "open-folder") return run();
      if (data.action === "root") {
        if (pendingOperations || [...plans.values()].some(plan => plan.picking || plan.reading || plan.running)) {
          return [409,"application/json",JSON.stringify({error:"PDF 正在保存，请等待完成后再更换根目录。"})];
        }
        choosingRoot = true;
        try { return await run(); }
        finally { choosingRoot = false; }
      }
      // Multiple browser jobs may download at once, but their writes and plan updates are ordered.
      return serialize(run);
    }
  };
  function Health() {}
  Health.prototype={supportedMethods:["GET"],async init({headers}){
    if(!headers["zotero-allowed-request"]||headers.origin&&!/^chrome-extension:\/\/[a-z]+$/.test(headers.origin))return[403,"application/json",JSON.stringify({error:"仅接受本机扩展请求。"})];
    return[200,"application/json",JSON.stringify({ready:Zotero.initialized===true,serverID:Zotero.Server.LocalAPI.getServerID()})];
  }};
  return {info,catalog, prepare, finish, pick, pickStatus, reader, readerHTML,readerUpload,start(){activeEndpoint=true;Zotero.Server.Endpoints[path] = Endpoint;Zotero.Server.Endpoints["/yanji/health"]=Health;}, stop(){activeEndpoint=false;delete Zotero.Server.Endpoints[path];delete Zotero.Server.Endpoints["/yanji/health"];plans.clear();supplementPlans.clear();}};
})();
