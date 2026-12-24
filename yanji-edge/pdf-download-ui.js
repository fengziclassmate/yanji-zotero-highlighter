(() => {
  let documentInfo, libraryInfo, article, sourceTab, job, opening = 0, autoImport = false;
  const $d = id => document.getElementById("download-" + id);
  $d("open").innerHTML = Y.icon("download") + "保存 PDF";
  $d("close").innerHTML = Y.icon("close");
  $d("root").innerHTML = Y.icon("folder");
  const openFolderButton = $d("open-folder");
  openFolderButton.innerHTML = Y.icon("external");
  let openingFolder = false;
  const show = (text, kind = "") => status("#download-status", text, kind);
  let startText = "", startError = "", statusRevision = 0;
  const requests = new Set(), supplementRequests = new Set(), supplementSelection = new Set();
  const startKey = id => "pdfDownloadStart:" + id;
  const errorKey = id => "pdfDownloadError:" + id;
  const missingPDFLink = "本页未识别到正文 PDF。可粘贴链接或选择已下载 PDF。";
  const isSaving = () => !!startText || requests.has(article?.id) || job?.state === "downloading";
  function paintSaveButtons() {
    const disabled = !libraryInfo?.root || folderPending || isSaving() || supplementsBusy();
    $d("local").disabled = disabled;
    $d("save").disabled = disabled || !$d("url").value.trim();
    paintSupplementAction();
  }
  const supplementCandidates = () => libraryInfo?.supplementFiles ? documentInfo?.supplements || [] : [];
  const activeSupplement = row => row?.state === "queued" || row?.state === "downloading";
  const supplementsBusy = () => supplementRequests.has(article?.id) || job?.state === "complete" &&
    (job.supplements || []).some(activeSupplement);
  const supplementSaved = row => row?.state === "complete" && (!job?.result?.attachmentKey || !!row.attachmentKey);
  const currentSupplements = () => new Map((job?.supplements || [])
    .filter(row => job.state !== "error" || !activeSupplement(row)).map(row => [row.url, row]));
  const selectedSupplements = () => {
    const progress = currentSupplements();
    return supplementCandidates().filter(row => supplementSelection.has(row.url) &&
      !activeSupplement(progress.get(row.url)) && !supplementSaved(progress.get(row.url))).map(row => row.url);
  };
  const canSaveSupplements = () => libraryInfo?.supplementFiles && job?.state === "complete" && !!job.result?.path;
  function paintSupplementAction() {
    const button = $d("supplement-save");
    button.hidden = !canSaveSupplements();
    button.disabled = button.hidden || isSaving() || supplementsBusy() || !selectedSupplements().length;
  }
  function paintSupplements() {
    const progress = currentSupplements(), candidates = supplementCandidates();
    const rows = new Map(candidates.map(row => [row.url, row]));
    if (libraryInfo?.supplementFiles) {
      for (const [url, row] of progress) if (!rows.has(url)) rows.set(url, row);
    }
    $d("supplements").hidden = !rows.size;
    $d("supplement-count").textContent = "补充材料（" + rows.size + "）";
    const statuses = {queued:"等待下载", downloading:"下载中", complete:"已保存", error:"失败"};
    const available = new Set(candidates.map(row => row.url));
    const files = [...rows.values()].map(row => {
      const entry = progress.get(row.url);
      const state = entry?.state, waiting = activeSupplement(entry), saved = supplementSaved(entry);
      if (saved) supplementSelection.delete(row.url);
      const label = document.createElement("label");
      label.className = "download-supplement-row check";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = row.url;
      checkbox.checked = waiting || supplementSelection.has(row.url);
      checkbox.disabled = !available.has(row.url) || saved || isSaving() || supplementsBusy();
      const name = document.createElement("span");
      name.textContent = row.label || row.filename || "补充文件";
      name.title = row.filename || name.textContent;
      label.append(checkbox, name);
      if (statuses[state]) {
        const detail = document.createElement("small");
        detail.textContent = state === "complete" && entry.attachmentKey ? "已入库" : statuses[state];
        detail.classList.toggle("error", state === "error");
        detail.title = entry?.error || entry?.warning || "";
        label.append(detail);
      }
      return label;
    });
    $d("supplement-files").replaceChildren(...files);
    paintSupplementAction();
  }
  $d("supplement-files").onchange = event => {
    const input = event.target;
    if (!input.matches('input[type="checkbox"]') || input.disabled) return;
    if (input.checked) supplementSelection.add(input.value);
    else supplementSelection.delete(input.value);
    paintSupplementAction();
  };
  function supplementStatus(message = "", error = false) {
    const node = $d("supplement-status");
    node.textContent = message;
    node.classList.toggle("error", error);
  }
  const draftFields=['kind','folder','state','importance','priority','publication','date-type','date','journal','keywords'];
  let draftReady=false,draftTimer,pendingDraft,manualFilename=false,manualAbbreviation=false,urlEdited=false;
  let folderProposal, conferenceProposal;
  let dateLocked=false,dateValueSource="auto",autoDateType="published",autoDateValue="",dateOrigin=null,dateDetail;
  let previousManualName = "", folderRun = 0, folderPending = false;
  function paintFilenameMode() {
    const button = $d("regenerate");
    button.hidden = !manualFilename && !previousManualName;
    button.textContent = manualFilename ? "按规则命名" : "还原手动文件名";
  }
  $d("regenerate").onclick = () => {
    if (!draftReady) return;
    if (manualFilename) {
      preview();
    } else if (previousManualName) {
      $d("filename").value = previousManualName;
      previousManualName = "";
      manualFilename = true;
      paintFilenameMode();
      importChoice();
    }
    rememberDraft();
    flushDraft();
  };
  function renderDateHint() {
    const input = $d("date"), value = input.value.trim(), use = $d("use-date");
    const invalid = YanjiPDFDocument.namingDateError(value);
    const type = $d("date-type").value;
    const recognized = documentInfo?.accepted || documentInfo?.published || "";
    const suggested = documentInfo?.accepted ? "accepted" : "published";
    const conflict = dateLocked && recognized && (value !== recognized || type !== suggested);
    const hint = $d("date-hint"), caption = $d("date-explanation");
    input.setCustomValidity(invalid);
    input.setAttribute("aria-invalid",String(!!invalid));
    hint.hidden = !dateLocked && !invalid;
    hint.classList.toggle("invalid",!!invalid);
    caption.textContent = invalid || (dateLocked ? (dateValueSource === "draft" ? "旧草稿日期已锁定" : "日期已锁定") : "");
    use.hidden = !conflict;
    if (conflict) {
      use.textContent = "使用" + (suggested === "accepted" ? "接收日 " : "发表日 ") +
        [recognized.slice(0,4),recognized.slice(4,6),recognized.slice(6,8)].filter(Boolean).join("-");
      use.title = "解锁日期并改用本篇文献的最新识别值";
    }
  }
  $d("use-date").onclick = () => {
    if (!dateLocked || !draftReady) return;
    $d("date-lock").click();
    $d("date").focus();
  };
  function showDateSource(event) {
    event.preventDefault();
    if (!dateDetail) {
      dateDetail = document.createElement("div");
      dateDetail.className = "date-source-detail";
      dateDetail.id = "download-date-source-detail";
      dateDetail.setAttribute("popover","auto");
      $d("dialog").append(dateDetail);
      $d("date-source").setAttribute("aria-controls", dateDetail.id);
      dateDetail.addEventListener("toggle", () => {
        $d("date-source").setAttribute("aria-expanded",String(dateDetail.matches(":popover-open")));
      });
    }
    paintDate();
    if (dateDetail.matches(":popover-open")) {dateDetail.hidePopover();return;}
    dateDetail.showPopover();
    const anchor = $d("date-source").getBoundingClientRect();
    const rect = dateDetail.getBoundingClientRect();
    const scale = Number.parseFloat(document.documentElement.style.getPropertyValue("--ui-scale")) || 1;
    // Keep the date field and footer visible when there is room above the label.
    const y = anchor.top >= rect.height + 12 ? anchor.top - rect.height - 6 : anchor.bottom + 6;
    dateDetail.style.left = Math.max(6,Math.min(anchor.left,innerWidth-rect.width-6))/scale+"px";
    dateDetail.style.top = Math.max(6,Math.min(y,innerHeight-rect.height-6))/scale+"px";
  }
  function dateSource(){
    const type=$d("date-type").value,value=$d("date").value.trim(),name=type==="accepted"?"接收日期":"发表日期";
    if(dateValueSource==="draft")return{label:"已保存草稿",detail:name+"："+value+"。旧草稿未记录识别来源，解锁后使用最新识别值。"};
    if(dateValueSource==="manual")return{label:"手动设置",detail:name+"："+value};
    if(dateLocked&&dateOrigin?.dateType===type&&dateOrigin.value===value)return dateOrigin;
    const source=documentInfo?.dateSources?.[type];
    if(source?.value===value)return{label:source.label,detail:source.detail};
    if(documentInfo?.[type]===value&&value)return{label:documentInfo.readerSource?"PDF 阅读器题录":"网页日期题录",detail:name+"："+value};
    return{label:value?"日期来源未记录":"未识别到日期",detail:value?name+"："+value:"可手动填写年份或年月日"};
  }
  function paintDate(){
    const source=$d("date-source"),lock=$d("date-lock"),current=dateSource(),detail=current.label+(dateLocked?"（已锁定）":"")+"\n"+current.detail;
    if(source){source.innerHTML=Y.icon("info");source.title=detail;source.setAttribute("aria-label",detail);source.dataset.source=dateValueSource;}
    if(lock){lock.innerHTML=Y.icon(dateLocked?"lock":"unlock");lock.title=dateLocked?"解锁并恢复自动识别日期":"锁定当前日期";lock.setAttribute("aria-label",lock.title);lock.setAttribute("aria-pressed",String(dateLocked));}
    if(dateDetail)dateDetail.textContent=detail;
    renderDateHint();
  }
  function automaticDate(){
    autoDateType=documentInfo?.accepted?"accepted":"published";autoDateValue=documentInfo?.[autoDateType]||"";
    $d("date-type").value=autoDateType;$d("date").value=autoDateValue;
  }
  $d("date-source").onclick = showDateSource;
  if($d("date-lock"))$d("date-lock").onclick=event=>{
    event.preventDefault();if(!documentInfo||!draftReady)return;
    const current=dateSource();
    if(!dateLocked)dateOrigin={...current,dateType:$d("date-type").value,value:$d("date").value.trim()};
    else dateOrigin=null;
    dateLocked=!dateLocked;
    const keptFilename=manualFilename?$d("filename").value:null;
    if(!dateLocked){
      dateValueSource="auto";automaticDate();
      if(keptFilename===null)preview();
      else importChoice();
    }
    paintDate();rememberDraft();flushDraft();
  };
  function flushDraft(){
    clearTimeout(draftTimer);
    if(!pendingDraft)return;
    const saved=pendingDraft;pendingDraft=null;
    chrome.storage.local.set({[saved.key]:saved.value}).catch(error=>{console.error('PDF 草稿保存失败',error);if(article?.id===saved.pageId&&$d('dialog').open)show('保存草稿失败：'+error.message,'error');});
  }
  const folderParent = path => path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  const folderName = $d("folder-name"), conferenceName = $d("conference-name"), conferenceYear = $d("conference-year");
  const conferenceOption = () => conferenceProposal && conferenceProposal.root + "/:new-conference";
  const newConferenceSelected = () => Boolean(conferenceProposal && $d("folder").value === conferenceOption());
  function hasFolderProposal() {
    return newConferenceSelected() || Boolean(folderProposal && $d("folder").value === folderProposal);
  }
  const namingYear = YanjiPDFDocument.namingYear;
  function updateConferenceCode(year) {
    if (manualAbbreviation || !year || conferenceYearError(year)) return;
    const code = libraryInfo.conferenceEditionSeries?.code ||
      libraryInfo.abbreviation.replace(/(?:(?:19|20)?\d{2})$/, "").trimEnd();
    if (code) $d("journal").value = code + namingYear(year);
    if (!manualFilename) preview();
  }
  function conferenceYearError(year) {
    return /^(?:(?:19|20)?\d{2})$/.test(year) ? "" : "请填写会议年份，例如 26 或 2026。";
  }
  function paintFolderName() {
    const conference = newConferenceSelected();
    folderName.disabled = !hasFolderProposal() || conference;
    $d("folder-name-field").hidden = folderName.disabled;
    $d("conference-fields").hidden = !conference;
    conferenceName.disabled = conferenceYear.disabled = !conference;
    folderName.setCustomValidity(folderName.disabled ? "" : folderNameError(folderName.value));
    conferenceName.setCustomValidity(conference ? folderNameError(conferenceName.value, "请输入会议名称。") : "");
    conferenceYear.setCustomValidity(conference ? conferenceYearError(conferenceYear.value) : "");
    const preview = $d("conference-path");
    preview.textContent = conference ? proposalTarget() || "" : "";
    preview.hidden = !preview.textContent;
  }
  function folderNameError(name, empty = "请输入新建文件夹名称。") {
    if (!name.trim()) return empty;
    if (/[<>:"/\\|?*\u0000-\u001f]/.test(name) || /[. ]$/.test(name) ||
        /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i.test(name)) {
      return "请输入有效的文件夹名称，不能包含路径或 Windows 保留名称。";
    }
    if (name.length > 255) return "文件夹名称不能超过 255 个字符。";
    return "";
  }
  function existingFolder(target) {
    const windows = /^(?:[A-Za-z]:|\\\\)/.test(libraryInfo.root);
    return libraryInfo.folders.find(folder => folder !== libraryInfo.newFolder &&
      (windows ? folder.toLowerCase() === target.toLowerCase() : folder === target));
  }
  function proposalTarget() {
    if (newConferenceSelected()) {
      const name = conferenceName.value, year = namingYear(conferenceYear.value);
      return !folderNameError(name) && !conferenceYearError(year) ? [conferenceProposal.root, name, year].join("/") : null;
    }
    if (folderNameError(folderName.value)) return null;
    const parent = folderParent(folderProposal);
    return parent ? parent + "/" + folderName.value : folderName.value;
  }
  function currentExistingFolder() {
    const picked = $d("folder").value;
    if (!libraryInfo?.root || picked === "__choose__") return undefined;
    if (!hasFolderProposal()) return existingFolder(picked);
    const target = proposalTarget();
    if (!target) return undefined;
    const savedPath = job?.state === "complete" ? job.result?.path : "";
    const normalize = value => {
      const path = value.replace(/\\/g, "/").replace(/\/$/, "");
      return /^(?:[A-Za-z]:|\/\/)/.test(path) ? path.toLowerCase() : path;
    };
    const savedHere = savedPath && folderParent(normalize(savedPath)) === normalize(libraryInfo.root.replace(/[\\/]+$/, "") + "/" + target);
    return existingFolder(target) ?? (savedHere ? target : undefined);
  }
  function paintOpenFolder() {
    const folder = currentExistingFolder();
    openFolderButton.disabled = !libraryInfo?.openFolder || folder === undefined || openingFolder;
    openFolderButton.title = libraryInfo?.root && !libraryInfo.openFolder ? "更新 Zotero 配套插件后可打开文件夹" :
      hasFolderProposal() && folder === undefined ? "文件夹将在保存 PDF 时创建" : "打开所选文件夹";
  }
  for (const input of [folderName, conferenceName, conferenceYear]) input.addEventListener("input", () => {
    paintFolderName();
    paintOpenFolder();
    if (input === conferenceYear && newConferenceSelected()) updateConferenceCode(input.value);
  });
  conferenceYear.addEventListener("change", () => { conferenceYear.value = namingYear(conferenceYear.value); });
  openFolderButton.onclick = async () => {
    const folder = currentExistingFolder(), sequence = opening;
    if (folder === undefined || !libraryInfo.openFolder || openingFolder) return;
    openingFolder = true;
    paintOpenFolder();
    try {
      await send({type:"PDF_DOWNLOAD_OPEN_FOLDER", folder, root:libraryInfo.root});
    } catch (error) {
      if (sequence === opening && $d("dialog").open) show(error.message, "error");
    } finally {
      openingFolder = false;
      paintOpenFolder();
    }
  };
  function restoreFolderPlan(plan) {
    if (!plan || typeof plan.name !== "string" || plan.name.length > 255) return false;
    if (typeof plan.conferenceRoot === "string") {
      if (documentInfo.itemType !== "conferencePaper" || !plan.conferenceRoot || plan.conferenceRoot.includes("/") ||
          existingFolder(plan.conferenceRoot) === undefined || typeof plan.year !== "string" || plan.year.length > 4 ||
          conferenceProposal && conferenceProposal.root !== plan.conferenceRoot) return false;
      conferenceProposal ||= {root:plan.conferenceRoot, name:plan.name, year:plan.year};
      conferenceName.value = plan.name;
      conferenceYear.value = namingYear(plan.year);
      $d("folder").value = conferenceOption();
      const target = proposalTarget();
      if (target) $d("folder").value = existingFolder(target) ?? conferenceOption();
      paintFolderLevels();
      return true;
    }
    if (typeof plan.proposal !== "string" || !plan.proposal) return false;
    const requestedParent = folderParent(plan.proposal);
    const parent = requestedParent === libraryInfo.newFolderParent ? requestedParent :
      requestedParent ? existingFolder(requestedParent) : "";
    const leaf = plan.proposal.split("/").at(-1);
    if (parent === undefined || folderNameError(leaf)) return false;
    const target = parent ? parent + "/" + plan.name : plan.name;
    const error = folderNameError(plan.name);
    const existing = error ? undefined : existingFolder(target);
    if (existing !== undefined) {
      $d("folder").value = existing;
    } else if (parent === conferenceProposal?.root) {
      return restoreFolderPlan({conferenceRoot:parent, name:plan.name, year:conferenceProposal.year});
    } else {
      if (!folderProposal || folderParent(folderProposal) !== parent) {
        const previousProposal = parent ? parent + "/" + leaf : leaf;
        // The library may now suggest an existing folder. Keep the previously chosen new leaf available.
        if (existingFolder(previousProposal) !== undefined && error) return false;
        folderProposal = existingFolder(previousProposal) === undefined ? previousProposal : target;
      }
      $d("folder").value = folderProposal;
      folderName.value = plan.name;
      folderName.setCustomValidity(error);
    }
    paintFolderLevels();
    return true;
  }
  function rememberDraft(){
    if(!draftReady||!article||!$d('dialog').open||!libraryInfo)return;
    const values=Object.fromEntries(draftFields.map(id=>[id,$d(id).value]));
    if(manualFilename)values.filename=$d('filename').value;
    if(urlEdited)values.url=$d('url').value;
    const folderPlan = newConferenceSelected() ? {conferenceRoot:conferenceProposal.root, name:conferenceName.value, year:conferenceYear.value}
      : hasFolderProposal() ? {proposal:folderProposal, name:folderName.value} : undefined;
    pendingDraft={key:'pdfDownloadDraft:'+article.id,pageId:article.id,value:{version:1,root:libraryInfo.root,defaultFolder:libraryInfo.folder,values,...(folderPlan?{folderPlan}:{}),link:$d('link').checked,manualFilename,manualAbbreviation,urlEdited,dateLocked,dateValueSource,dateOrigin:dateLocked?dateOrigin:null}};
    clearTimeout(draftTimer);draftTimer=setTimeout(flushDraft,250);
  }
  function restoreDraft(draft){
    if(draft?.version!==1||!draft.values)return;
    const sameRoot = draft.root === libraryInfo.root;
    const previous=libraryInfo.journalPreference;
    const followedDefault=previous&&!draft.folderPlan&&draft.values.folder===previous.previousFolder;
    const oldFolder = typeof draft.defaultFolder === "string" ? draft.defaultFolder : "";
    const legacyPlanName = draft.folderPlan?.proposal === oldFolder && typeof draft.folderPlan.name === "string"
      ? draft.folderPlan.name : "";
    const legacyFolder = libraryInfo.legacyConferenceDefault;
    const normalized = value => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    const legacyAbbreviations = oldFolder && oldFolder === legacyFolder?.folder ? [normalized(legacyFolder.abbreviation)] : [];
    const [oldRoot, oldSeries = "", oldYear, ...tail] = oldFolder.split("/");
    const aamasPaper = documentInfo.itemType === "conferencePaper" &&
      /^AAMAS(?:20\d{2})?$/i.test(documentInfo.conferenceCode || documentInfo.abbreviation || "");
    const conferenceRoot = /^(?:confs?|conferences?|会议)$/i.test(oldRoot.replace(/^(?:\d+[-_\s]+|【[^】]*】|\[[^\]]*\])+/, ""));
    const series = libraryInfo.conferenceEditionSeries || (conferenceProposal
      ? {root:conferenceProposal.root, keys:[normalized(conferenceProposal.name)]}
      : aamasPaper && conferenceRoot ? {root:oldRoot,keys:["aamas"]} : null);
    let confirmedLegacyPlan = false;
    if (series && normalized(oldRoot) === normalized(series.root)) {
      const leaf = normalized(oldSeries.replace(/^(?:\d+[-_\s]+|【[^】]*】|\[[^\]]*\])+/, ""));
      const flatKey = oldYear === undefined && series.keys.find(key =>
        leaf === key || leaf.startsWith(key) && /^(?:20\d{2}|\d{2})$/.test(leaf.slice(key.length)));
      const nestedYear = !tail.length && series.keys.includes(leaf) && oldYear && !conferenceYearError(oldYear) ? oldYear : "";
      const newYear = namingYear(libraryInfo.conferenceEditionFolder?.split("/").at(-1) || conferenceProposal?.year);
      const pendingYear = libraryInfo.conferenceEditionNeedsYear || conferenceProposal?.year === "" || aamasPaper && !documentInfo.conferenceYear;
      // Old forms could replace a misspelled suggestion with the exact current edition code.
      confirmedLegacyPlan = oldYear === undefined && Boolean(newYear && !conferenceYearError(newYear) &&
        series.keys.some(key => [key + newYear, key + "20" + newYear].includes(normalized(legacyPlanName))));
      if (confirmedLegacyPlan || flatKey && (newYear || pendingYear) || nestedYear && (pendingYear || newYear && newYear !== nestedYear)) {
        legacyAbbreviations.push(...series.keys);
        const flatYear = flatKey ? leaf.slice(flatKey.length) : "";
        const year = confirmedLegacyPlan ? newYear : nestedYear || (/^\d{2}$/.test(flatYear) ? "20" + flatYear : flatYear);
        if (year) for (const key of series.keys) legacyAbbreviations.push(key + namingYear(year), key + (year.length === 2 ? "20" + year : year));
      }
    }
    const automaticLegacyName = !draft.folderPlan || confirmedLegacyPlan || legacyPlanName === oldFolder.split("/").at(-1);
    const followedLegacyConference = sameRoot && legacyAbbreviations.length > 0 &&
      automaticLegacyName && draft.values.folder === oldFolder;
    const legacyDate=draft.dateLocked===undefined&&(typeof draft.values.date==="string"||typeof draft.values["date-type"]==="string");
    dateLocked=draft.dateLocked===true||legacyDate;dateValueSource=legacyDate?"draft":["manual","draft"].includes(draft.dateValueSource)?draft.dateValueSource:"auto";
    const origin=draft.dateOrigin;
    dateOrigin=origin&&["accepted","published"].includes(origin.dateType)&&["value","label","detail"].every(key=>typeof origin[key]==="string"&&origin[key].length<=1000)?{dateType:origin.dateType,value:origin.value,label:origin.label,detail:origin.detail}:null;


    for(const id of draftFields){
      if(id==="folder")continue;
      if(id==="journal"&&/^arxiv$/i.test(documentInfo.journal)&&draft.values.journal==="")continue;
      if(id==="journal"&&!draft.manualAbbreviation&&((followedDefault&&draft.values.journal===previous.previousAbbreviation)||
        (followedLegacyConference&&typeof draft.values.journal==="string"&&legacyAbbreviations.includes(normalized(draft.values.journal)))))continue;
      if((id==="date"||id==="date-type")&&!dateLocked&&dateValueSource==="auto")continue;
      const value=draft.values[id],node=$d(id);
      if(typeof value!=='string'||node.tagName==='SELECT'&&![...node.options].some(option=>option.value===value))continue;
      const code = id === "journal" && !draft.manualAbbreviation && series &&
        series.keys.some(key => normalized(value).startsWith(key) && /^20\d{2}$/.test(normalized(value).slice(key.length)));
      node.value = code ? value.replace(/[ _'‘’]*20(\d{2})$/, "$1") : value;
      if (id === "journal") manualAbbreviation = draft.manualAbbreviation ?? (node.value !== libraryInfo.abbreviation);
    }
    if(sameRoot&&(followedLegacyConference||!restoreFolderPlan(draft.folderPlan))){
      const folder=followedDefault||followedLegacyConference?libraryInfo.folder:draft.defaultFolder===undefined&&draft.values.folder===libraryInfo.folderRedirect?.from?libraryInfo.folderRedirect.to:draft.values.folder;
      const migrated = typeof folder === "string" && series && folder.startsWith(series.root + "/")
        ? folder.replace(/^([^/]+\/[^/]+\/)20(\d{2})(?=\/|$)/, "$1$2") : folder;
      const selected = libraryInfo.folders.includes(migrated) ? migrated : folder;
      if (libraryInfo.folders.includes(selected) && !(followedLegacyConference && newConferenceSelected())) {
        $d("folder").value = selected;
        paintFolderLevels();
      }
    }
    if(typeof draft.link==='boolean')$d('link').checked=draft.link;
    preview();
    if(draft.manualFilename&&typeof draft.values.filename==='string'){$d('filename').value=draft.values.filename;manualFilename=true;}
    if(draft.urlEdited&&typeof draft.values.url==='string'){$d('url').value=draft.values.url;urlEdited=true;}
    importChoice();paintDate();paintFilenameMode();
  }
  for(const type of ['input','change'])$d('form').addEventListener(type,event=>{
    if ($d("supplement-files").contains(event.target)) return;
    if(event.target.id==='download-filename'){manualFilename=true;paintFilenameMode();}
    if(event.target.id==='download-url'){urlEdited=true;paintJob();}
    if(["download-date","download-date-type"].includes(event.target.id)){dateLocked=true;dateValueSource="manual";dateOrigin=null;paintDate();}
    rememberDraft();
  });
  $d('dialog').addEventListener('close',()=>{flushDraft();if(dateDetail?.matches(':popover-open'))dateDetail.hidePopover();});
  addEventListener('pagehide',flushDraft);
  const stateFields={reading:'state',importance:'importance',priority:'priority',publication:'publication'};
  const paperStatus=()=>Object.fromEntries(Object.entries(stateFields).map(([key,id])=>[key,$d(id).value]));
  function paintStates(saved={}){
    const config=settings.paperStates||Y.defaults.paperStates;
    for(const[key,id]of Object.entries(stateFields)){
      $d(id).innerHTML=config[key].map(row=>`<option value="${Y.escape(row.code)}">${Y.escape([row.code,row.label].filter(Boolean).join(' '))}</option>`).join('');
      $d(id).value=config[key].some(row=>row.code===saved[key])?saved[key]:config[key][0].code;
    }
  }
  function importChoice(){
    $d("link-label").textContent=libraryInfo?.binding?"关联到 Zotero 文献":"自动加入 Zotero 文库";
    $d("binding").textContent=libraryInfo?.binding?.title||(libraryInfo?.ambiguous?"匹配多条文献，请先在侧栏选择。":$d("link").checked?"保存后加入“我的文库”":"未关联 Zotero，本次仅保存 PDF。");
    $d("save").textContent=job?.state==="complete"&&$d("link").checked&&!job.result.attachmentKey&&$d("filename").value.trim()===job.filename?"加入 Zotero":"保存 PDF";
  }
  function preview() {
    if (manualFilename && $d("filename").value.trim()) previousManualName = $d("filename").value;
    manualFilename=false;
    paintFilenameMode();
    try {
      $d("filename").value = YanjiPDFDocument.filename({prefix:Y.paperPrefix(paperStatus(),settings.paperStates||Y.defaults.paperStates), date:$d("date").value.trim(), dateType:$d("date-type").value, journal:$d("journal").value, keywords:$d("keywords").value, title:documentInfo.title});
      if (startText) show(startText);
      else if (startError) show(startError, "error");
      else if (job?.state === "downloading") paintJob();
      else show("");
      importChoice();
    } catch (error) {
      $d("filename").value = "";
      if (isSaving()) return;
      // The date field has its own actionable error. Keep unrelated task feedback visible.
      if (!startError) show(YanjiPDFDocument.namingDateError($d("date").value.trim()) ? "" : error.message,"error");
    }
  }
  function folders() {
    $d("root-path").textContent = libraryInfo.root || "选择文献库根目录";
    $d("root-path").title = libraryInfo.root;
    conferenceProposal = libraryInfo.newConferenceFolder;
    const suggested = conferenceProposal?.year ? [conferenceProposal.root, conferenceProposal.name, conferenceProposal.year].join("/") : undefined;
    folderProposal = libraryInfo.newFolder === suggested ? undefined : libraryInfo.newFolder;
    folderName.value = folderProposal?.split("/").at(-1) || "";
    conferenceName.value = conferenceProposal?.name || "";
    conferenceYear.value = namingYear(conferenceProposal?.year);
    const useConference = conferenceProposal && !libraryInfo.preferenceConflict &&
      (libraryInfo.folder == null || libraryInfo.folder === suggested);
    $d("folder").value = useConference ? conferenceOption() : libraryInfo.folder ?? "__choose__";
    paintFolderLevels();
    $d("journal-label").textContent = documentInfo.itemType === "conferencePaper" ? "会议简称" : "期刊简称";
    $d("journal").value = libraryInfo.abbreviation;
    paintSaveButtons();
  }
  function paintFolderLevels(){
    const conference = conferenceOption();
    const paths = libraryInfo.folders.filter(path => !conference || path !== libraryInfo.newFolder || path === folderProposal);
    if (folderProposal) paths.push(folderProposal);
    if (conference) paths.push(conference);
    const selected=$d('folder').value,parts=selected==='__choose__'||!selected?[]:selected.split('/'),rows=[];
    let parent='';
    for(let depth=0;;depth++){
      const prefix=parent?parent+'/':'',names=[...new Set(paths.filter(path=>path.startsWith(prefix)&&path!==parent).map(path=>path.slice(prefix.length).split('/')[0]).filter(Boolean))];
      const chosen=parts[depth]?prefix+parts[depth]:parent;
      const empty=depth===0?'文献库根目录':'保存在此文件夹';
      rows.push(`<select id="download-folder-level-${depth}" aria-label="第 ${depth+1} 级文件夹" data-depth="${depth}">${depth===0&&selected==='__choose__'?'<option value="__choose__" selected disabled>选择一级文件夹</option>':''}<option value="${Y.escape(parent)}" ${folderProposal&&parent===libraryInfo.newFolderParent?'disabled':''} ${selected!=='__choose__'&&chosen===parent?'selected':''}>${empty}</option>${names.map(name=>`<option value="${Y.escape(prefix+name)}" ${chosen===prefix+name?'selected':''}>${prefix+name===conference?"新建会议":prefix+name===folderProposal?"新建文件夹":Y.escape(name)}</option>`).join('')}</select>`);
      if(!names.length||!parts[depth])break;
      parent=chosen;
      if(!paths.some(path=>path.startsWith(parent+'/')))break;
    }
    $d("folder-levels").innerHTML = rows.join("");
    for (const select of $d("folder-levels").querySelectorAll("select")) {
      select.title = select.selectedOptions[0]?.textContent || "";
    }
    paintFolderName();
    paintOpenFolder();
  }
  $d('folder-levels').onchange=event=>{
    if(!event.target.matches('select'))return;
    const path = event.target.value;
    $d("folder").value = folderProposal && path === libraryInfo.newFolderParent ? folderProposal : path;
    paintFolderLevels();$d('folder').dispatchEvent(new Event('change'));
  };
  function paintJob() {
    paintSaveButtons();
    paintOpenFolder();
    paintSupplements();
    if (startText) show(startText);
    else if (startError) show(startError, "error");
    else if (!job) {
      if (libraryInfo && !$d("url").value.trim()) show(missingPDFLink);
      else if ($d("status").textContent === missingPDFLink) show("");
      return;
    }
    else if (job.state === "downloading") show(job.phase === "saving" ? "正在保存到文献库…" : "正在下载；如 Edge 询问，请选择“保存”。");
    else if (job.state === "error") show(job.error, "error");
    else show(job.result.warning || job.result.message || (job.result.attachmentKey ? job.result.stored?"已保存并加入 Zotero":"已保存并关联到 Zotero" : "PDF 已保存"), job.result.warning ? "error" : "success");
    $d("saved").hidden = job?.state !== "complete";
    $d("saved-path").textContent = job?.result?.path || "";
    $d("view").hidden = !job?.result?.attachmentKey;
    importChoice();
  }
  function setFormReady(ready) {
    $d("fields").toggleAttribute("data-unavailable",!ready);
    for (const group of $d("fields").querySelectorAll(".download-group")) group.disabled = !ready;
  }
  $d("open").onclick = openDownload;
  $d("retry").onclick = openDownload;
  async function openDownload() {
    if (!page) return;
    $d("retry").hidden = true;
    $d("source-title").hidden = true;
    $d("date-hint").hidden = true;
    $d("date").setCustomValidity("");
    $d("date").removeAttribute("aria-invalid");
    $d("date-explanation").textContent = "";
    setFormReady(false);
    $d("fields").setAttribute("aria-busy","true");
    $d("fields").scrollTop = 0;
    $d("root").disabled = false;
    $d("folder-levels").inert = false;
    previousManualName = "";
    folderRun++;
    folderPending = false;
    $d("regenerate").hidden = true;
    flushDraft();draftReady=false;manualFilename=false;manualAbbreviation=false;urlEdited=false;dateLocked=false;dateValueSource="auto";autoDateType="published";autoDateValue="";dateOrigin=null;if(dateDetail?.matches(":popover-open"))dateDetail.hidePopover();
    const sequence = ++opening;
    article = structuredClone(page); sourceTab = tabId; job = null;libraryInfo=null;documentInfo=null;
    startText = ""; startError = "";
    supplementSelection.clear();
    $d("supplements").open = false;
    paintSupplements();
    supplementStatus();
    const revision = statusRevision, id = article.id, draftKey = "pdfDownloadDraft:" + id;
    $d('folder').value='__choose__';$d('folder-levels').replaceChildren();$d('sources').replaceChildren();
    $d('root-path').textContent='';$d('root-path').title='';$d('binding').textContent='';$d('saved-path').textContent='';
    $d("form").reset();
    folderProposal = conferenceProposal = undefined;
    paintFolderName();
    paintOpenFolder();
    for(const id of ['url','date','journal','keywords','filename'])$d(id).value='';
    $d('folder').value='__choose__';$d('save').disabled=true;$d('local').disabled=true;
    $d("saved").hidden = true;
    $d("local").hidden=true;
    $d("link").disabled=true;
    $d("kind").disabled=true;
    show("读取 PDF 信息…"); if (!$d("dialog").open) $d("dialog").showModal();
    try {
      const [response, saved, taskState] = await Promise.all([
        YanjiPDFDocument.readTab(sourceTab),
        chrome.storage.local.get([draftKey, "pdfAutoImport"]),
        chrome.storage.session.get([startKey(id), errorKey(id)])
      ]);
      if(sequence!==opening||!$d("dialog").open)return;
      if (!response?.ok) throw Error(response?.error || "请刷新文章页后重试。");
      documentInfo = response.data;
      const draft = saved[draftKey];
      if (revision === statusRevision) {
        startText = taskState[startKey(id)] || "";
        startError = taskState[errorKey(id)]?.message || "";
      }
      if(draft?.version===1&&['research','review','dataset'].includes(draft.values?.kind))documentInfo.articleKind=draft.values.kind;
      $d("kind").value=documentInfo.articleKind||"research";
      if (documentInfo.blocked) throw Error("请先完成网页登录或验证，再重新打开保存 PDF。");
      const [info, latest] = await Promise.all([send({type:"PDF_DOWNLOAD_INFO", pageId:article.id, meta:article, document:documentInfo,tabId:sourceTab,readReaderDates:true}), send({type:"PDF_DOWNLOAD_LATEST", pageId:article.id})]);
      if (sequence !== opening || !$d("dialog").open) return;
      if(info.dates)for(const key of ["accepted","published"])if(info.dates[key]){
        documentInfo[key]=info.dates[key];
        documentInfo.dateSources={...documentInfo.dateSources,[key]:info.dates.dateSources?.[key]||{type:"web",label:"阅读器文章日期",detail:"阅读器文章信息中的"+(key==="accepted"?"接收日期":"发表日期"),value:info.dates[key]}};
      }
      const latestJob = info.renamedPath ? await send({type:"PDF_DOWNLOAD_LATEST",pageId:id}) : latest;
      if (sequence !== opening || !$d("dialog").open) return;
      libraryInfo = info;
      job = latestJob;
      autoImport=saved.pdfAutoImport===true;
      paintStates(article.paperStatus||Y.paperStatuses(job?.filename,settings.paperStates||Y.defaults.paperStates));
      $d("kind").disabled=false;
      $d("local").hidden=!info.localImport;$d("local").disabled=!info.root;
      documentInfo.journal=info.journal||documentInfo.journal;
      folders();
      $d("url").value = documentInfo.sources[0]?.url || "";
      $d("sources").innerHTML = documentInfo.sources.map(source => `<option value="${Y.escape(source.url)}">${Y.escape(source.label)}</option>`).join("");
      automaticDate();paintDate();
      $d("link").disabled = false; $d("link").checked = !!info.binding||autoImport;
      preview();restoreDraft(draft);paintJob();
      if (/^AAMAS20\d{2}$/.test(documentInfo.conferenceCode || "") && !info.editionFolders) {
        throw Error("请更新 Zotero 研迹配套插件，以按会议年份保存 PDF。");
      }
      if(/^link\.(?:springer|springernature)\.com$/i.test(documentInfo.sourceHost)&&!info.springerFolders){$d("save").disabled=true;throw Error("请将 Zotero 研迹配套插件更新至 0.5.3，以识别 Springer 期刊目录。");}
      if(documentInfo.sourceHost==='journals.sagepub.com'&&!info.publisherFolders){$d("save").disabled=true;throw Error("请将 Zotero 研迹配套插件更新至 0.5.2，以校验出版社目录。");}
      if($d("kind").value!=="research"&&!info.classifiedFolders){$d("save").disabled=true;throw Error("请将 Zotero 研迹配套插件更新至 0.5.0，以分类保存综述和数据集。");}
      if(autoImport&&!info.autoImport){$d("save").disabled=true;throw Error("请将 Zotero 研迹配套插件更新至 0.3.0，以使用自动入库。");}
      if(info.preferenceConflict)show("期刊偏好匹配多项，请核对设置或手动选择保存目录。","error");
      draftReady=true;
      setFormReady(true);
      $d("fields").removeAttribute("aria-busy");
    } catch (error) {
      if (sequence !== opening || !$d("dialog").open) return;
      $d("fields").removeAttribute("aria-busy");
      $d("save").disabled = $d("local").disabled = true;
      $d("retry").hidden = false;
      show(error.message,"error");
    }
  }
  $d("link").onchange=async()=>{
    if(!libraryInfo?.binding){
      if($d("link").checked&&!libraryInfo?.autoImport){$d("link").checked=false;show("请先更新 Zotero 研迹配套插件至 0.3.0。","error");return;}
      const run = opening;
      try {
        await chrome.storage.local.set({pdfAutoImport:$d("link").checked});
        if (run !== opening) return;
        autoImport = $d("link").checked;
      } catch(error) {
        if (run !== opening) return;
        $d("link").checked = autoImport;
        rememberDraft();
        show("自动入库设置未保存，请重试。","error");
      }
    }
    importChoice();
  };
  $d("filename").addEventListener("input",importChoice);
  $d("close").onclick = () => {flushDraft();draftReady=false;++opening;$d("dialog").close();};
  $d('dialog').addEventListener('cancel',()=>{flushDraft();draftReady=false;++opening;});
  async function changeDestination(fromRoot) {
    if (!draftReady || !libraryInfo || !documentInfo) return;
    const generation = ++folderRun, session = opening;
    const current = () => generation === folderRun && session === opening && $d("dialog").open;
    const initial = documentInfo.articleKind || "research";
    const kind = $d("kind").value;
    folderPending = true;
    $d("root").disabled = true;
    $d("kind").disabled = true;
    $d("folder-levels").inert = true;
    paintSaveButtons();
    try {
      if (fromRoot) {
        show("请在 Zotero 中选择目录");
        const root = await send({type:"PDF_DOWNLOAD_ROOT"});
        if (!current()) return;
        if (root.cancelled) {show("");return;}
      }
      const info = await send({type:"PDF_DOWNLOAD_INFO",pageId:article.id,meta:article,document:{...documentInfo,articleKind:kind}});
      if (!current()) return;
      if (kind !== "research" && !info.classifiedFolders) throw Error("请更新 Zotero 研迹配套插件后再分类保存。");
      const code = $d("journal").value;
      documentInfo.articleKind = kind;
      libraryInfo = info;
      folders();
      if (code && (!fromRoot || manualAbbreviation)) $d("journal").value = code;
      if (!manualFilename) preview();
      else show("");
      paintJob();
      rememberDraft();
    } catch(error) {
      if (!current()) return;
      $d("kind").value = initial;
      if (fromRoot) {
        // The native root may have changed while this request was in flight.
        // Never submit a path from the old root. Keep the user's typed values in the draft.
        rememberDraft(); flushDraft(); draftReady = false;
        libraryInfo = null;
        setFormReady(false);
        $d("retry").hidden = false;
      } else {
        rememberDraft();
      }
      show(error.message,"error");
    } finally {
      if (current()) {
        folderPending = false;
        $d("root").disabled = $d("kind").disabled = false;
        $d("folder-levels").inert = false;
        paintSaveButtons();
      }
    }
  }
  $d("root").onclick = () => changeDestination(true);
  for (const name of ["state", "importance", "priority", "publication", "date", "date-type", "journal", "keywords"]) $d(name).addEventListener("input", () => {
    if (name === "date-type") $d("date").value = documentInfo[$d("date-type").value]||"";
    if(name==="date"||name==="date-type"){dateLocked=true;dateValueSource="manual";dateOrigin=null;paintDate();}
    if (name === "journal") manualAbbreviation = true;
    if (name === "journal" && newConferenceSelected() && manualFilename) importChoice();
    else preview();
    if (Object.values(stateFields).includes(name)) {
      const origin = article, run = opening;
      send({type:"PAPER_STATUS",pageId:origin.id,statuses:paperStatus()}).then(
        saved => { if (opening === run) origin.paperStatus = saved; },
        error => { if (opening === run) show(error.message,"error"); }
      );
    }
  });
  $d("folder").onchange = () => {
    const group=Object.entries(libraryInfo.categoryRoots||{}).find(([,root])=>$d("folder").value===root||$d("folder").value.startsWith(root+"/"));
    if(group){$d("kind").value=group[0];documentInfo.articleKind=group[0];preview();return;}
    if (documentInfo.itemType === "conferencePaper") {
      const series = libraryInfo.conferenceEditionSeries;
      const [root, family, year] = $d("folder").value.split("/");
      const sameSeries = root === series?.root && series.keys.includes(family?.toLowerCase().replace(/[^\p{L}\p{N}]/gu,""));
      const selected = newConferenceSelected() ? conferenceYear.value : sameSeries && year;
      updateConferenceCode(selected);
      importChoice();
      return;
    }
    if (hasFolderProposal()) { importChoice(); return; }
    const leaf = $d("folder").value.split("/").at(-1).replace(/^\d+[-_ ]*/, "");
    if (leaf&&!libraryInfo.folders.some(path=>path.startsWith($d('folder').value+'/'))) $d("journal").value = leaf;
    preview();
  };
  $d("kind").onchange = () => changeDestination(false);
  async function save(localFile = false) {
    if (!draftReady || !article || folderPending || isSaving() || supplementsBusy()) return;
    if (!manualFilename && !$d("date").reportValidity()) return;
    if (!$d("filename").reportValidity()) return;
    let folder = $d("folder").value;
    let createFolder = false;
    if (hasFolderProposal()) {
      paintFolderName();
      const fields = newConferenceSelected() ? [conferenceName, conferenceYear] : [folderName];
      if (!fields.every(field => field.reportValidity())) return;
      const target = proposalTarget();
      const existing = existingFolder(target);
      folder = existing ?? target;
      createFolder = existing === undefined;
    }
    const sequence = opening, id = article.id, supplementURLs = selectedSupplements();
    flushDraft();
    requests.add(id);
    startError = "";
    paintSaveButtons();
    paintSupplements();
    try {
      if (folder === "__choose__") throw Error("请选择保存文件夹。");
      const reader=!documentInfo.readerSource&&!localFile&&!documentInfo.preferBrowserDownload&&libraryInfo.readerSave===true&&/Edg\//.test(navigator.userAgent);
      const importing=$d("link").checked&&(!libraryInfo.binding||autoImport);
      const metadata=importing?{title:documentInfo.title,doi:documentInfo.doi||article.doi||"",url:documentInfo.canonical||article.url,journal:documentInfo.journal,date:documentInfo.published,authors:documentInfo.authors||[],itemType:documentInfo.itemType,conferenceCode:documentInfo.conferenceCode,hasMetadata:documentInfo.hasMetadata,volume:documentInfo.volume,issue:documentInfo.issue,pages:documentInfo.pages,issn:documentInfo.issn}:undefined;
      const message = {type:"PDF_DOWNLOAD_START", pageId:article.id, meta:article, tabId:sourceTab, journalRevision:libraryInfo.journalRevision, url:$d("url").value, folder,createFolder, filename:$d("filename").value.trim(), journal:documentInfo.journal, abbreviation:$d("journal").value.trim(),articleKind:$d("kind").value, link:$d("link").checked&&!!libraryInfo.binding,autoImport:importing,metadata,localFile,reader,readerSource:documentInfo.readerSource===true};
      if (supplementURLs.length) message.supplementURLs = supplementURLs;
      if (supplementURLs.length || !localFile && !reader && !message.readerSource) {
        const granted = await chrome.permissions.request({permissions:["downloads"]});
        if (!granted) throw Error("未允许下载文件。");
      }
      if (sequence === opening && $d("dialog").open) show("准备下载…");
      const result = await send(message);
      if(sequence!==opening||!$d("dialog").open)return;
      if(result.cancelled){show("已取消选择 PDF");return;}
      if (result.existing && !supplementURLs.length) { job = {state:"complete", result, supplements:job?.supplements}; }
      else {
        const latest = await send({type:"PDF_DOWNLOAD_LATEST",pageId:id});
        if (sequence !== opening || !$d("dialog").open) return;
        job = latest;
      }
      if(sequence!==opening||!$d("dialog").open)return;
      paintJob();
    } catch (error) { if(sequence===opening&&$d("dialog").open)show(error.message, "error"); }
    finally {
      requests.delete(id);
      if (article?.id === id && $d("dialog").open) {
        paintSaveButtons();
        paintSupplements();
      }
    }
  }
  $d("supplement-save").onclick = async () => {
    const supplementURLs = selectedSupplements();
    if (!canSaveSupplements() || $d("supplement-save").disabled || !supplementURLs.length) return;
    const id = article.id, tab = sourceTab, sequence = opening;
    const visible = () => sequence === opening && $d("dialog").open;
    supplementRequests.add(id);
    supplementStatus();
    paintSaveButtons();
    paintSupplements();
    try {
      if (!await chrome.permissions.request({permissions:["downloads"]})) throw Error("未允许下载文件。");
      await send({type:"PDF_DOWNLOAD_SUPPLEMENTS", pageId:id, tabId:tab, supplementURLs});
      if (!visible()) return;
      const latest = await send({type:"PDF_DOWNLOAD_LATEST", pageId:id});
      if (visible() && latest) {
        job = latest;
        paintJob();
      }
    } catch (error) {
      if (visible()) supplementStatus(error.message, true);
    } finally {
      supplementRequests.delete(id);
      if (article?.id === id && $d("dialog").open) {
        paintSaveButtons();
        paintSupplements();
      }
    }
  };
  $d("form").onsubmit = event => {event.preventDefault();save();};
  $d("local").onclick = () => save(true);
  $d("view").onclick = () => chrome.tabs.create({url:`zotero://open-pdf/library/items/${job.result.attachmentKey}`});
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "session" && $d("dialog").open && article) {
      const progress = changes[startKey(article.id)], failure = changes[errorKey(article.id)];
      if (progress || failure) {
        statusRevision++;
        if (progress) startText = progress.newValue || "";
        if (failure) startError = failure.newValue?.message || "";
        if (libraryInfo) paintJob();
        if (progress && !startText && !startError && !job && !isSaving()) show("");
      }
    }
    if(area!=="local")return;
    if(changes.pdfAutoImport){autoImport=changes.pdfAutoImport.newValue===true;if($d("dialog").open&&!libraryInfo?.binding){$d("link").checked=autoImport;importChoice();}}
    if (!$d("dialog").open) return;
    for (const [key, change] of Object.entries(changes)) if (key.startsWith("pdfDownloadJob:") && change.newValue?.pageId === article?.id) { job = change.newValue; paintJob(); }
  });
  document.addEventListener("yanji-context-changed", () => {
    $d("open").disabled = !page || !/^https?:/.test(page.url);
    if (!$d("dialog").open || !article) return;
    // Opening another tool (e.g. preferences) can temporarily leave the panel without a page.
    // All pending transfers stay scoped to the captured article and sourceTab.
    $d("source-title").hidden = !!page;
    $d("source-title").textContent = page ? "" : article.title;
    if (page && article.id !== page.id) {
      flushDraft(); draftReady = false; ++opening;
      $d("dialog").close(); libraryInfo = documentInfo = null;
      $d("folder-levels").replaceChildren();
    }
  });
})();
