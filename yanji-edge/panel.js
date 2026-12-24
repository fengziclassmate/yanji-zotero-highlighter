const Y = Yanji;
const panelDockContext = self.YanjiDockContext || null;
const activePanelTab = async () => panelDockContext
  ? chrome.tabs.get(panelDockContext.tabId)
  : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
if (panelDockContext) document.body.dataset.panelDock = "";
const $ = selector => document.querySelector(selector);
let page, settings, tabId, noteKey, loadSequence = 0, annotationPage = 0, archiveOffset = 0, archiveSequence = 0;
let sentenceOwner, sentenceAnnotation, sentenceRows = [], sentenceRow = 0;
const expandedQuotes = new Set(), foldedQuotes = new Set();
let excerptLines;
const quoteIsOpen = id => expandedQuotes.has(id) || excerptLines === 0 && !foldedQuotes.has(id);
let undoTimer, focusTimer, annotationsCollapsed = false;
const {size: annotationLimit, editorDrafts} = YanjiAnnotationList;
const edits = editorDrafts();
const pendingEdits = new Set();
let index, filtered = [], renderedArticle, queryTimer, commentsOnly = false;
let noticeTimer, foldFrame;
const openedEditors = new Set(), openedSources = new Set();

function notice(text, error = false) {
  const node = $("#panel-notice");
  clearTimeout(noticeTimer);
  node.textContent = text;
  node.classList.toggle("notice-error", error);
  node.hidden = !text;
  if (text) noticeTimer = setTimeout(() => {node.hidden = true;}, error ? 5000 : 1900);
}
function applyAnnotationVisibility() {
  const hidden = annotationsCollapsed || !page?.annotations.length;
  $("#annotation-content").hidden = annotationsCollapsed;
  $("#category-filters").hidden = hidden;
  $("#annotation-tools").hidden = hidden;
  $("#annotation-search").hidden = hidden || $("#find-annotation").getAttribute("aria-expanded") !== "true";
  $("#toggle-annotations").setAttribute("aria-expanded",String(!annotationsCollapsed));
  $("#toggle-annotations").title = annotationsCollapsed ? "展开标注区域" : "折叠标注区域";
  if (!annotationsCollapsed) updateQuoteFolds();
}
function setAnnotationsCollapsed(value) {
  annotationsCollapsed = value;
  applyAnnotationVisibility();
  if (page) {
    if (!value) paintAnnotations();
    chrome.storage.local.set({["annotationCollapsed:"+page.id]:value}).catch(error=>report("#page-status",error));
  }
}
$("#annotation-chevron").innerHTML = Y.icon("down");
$("#toggle-annotations").onclick = () => setAnnotationsCollapsed(!annotationsCollapsed);
$("#find-annotation").innerHTML = Y.icon("search");
$("#comments-only").innerHTML = Y.icon("comment");
$("#close-annotation-search").innerHTML = Y.icon("close");

function clearFilters() {
  clearTimeout(queryTimer);
  $("#filter").value = "";
  $("#annotation-query").value = "";
  $("#comments-only").setAttribute("aria-pressed", "false");
  commentsOnly = false;
}
function updateFilters() {
  clearTimeout(queryTimer);
  if (!page) return;
  annotationPage = 0;
  paintAnnotations();
  const heading = $("#annotation-section .summary");
  if (heading.getBoundingClientRect().top < $("main").getBoundingClientRect().top + 2)
    $("#annotation-section").scrollIntoView({block:"start"});
}
function toggleSearch(open) {
  $("#find-annotation").setAttribute("aria-expanded",String(open));
  $("#annotation-search").hidden = !open;
  if (open) $("#annotation-query").focus();
  else {
    $("#annotation-query").value = "";
    updateFilters();
    $("#find-annotation").focus({preventScroll:true});
  }
}
$("#find-annotation").onclick = () => toggleSearch($("#annotation-search").hidden);
$("#close-annotation-search").onclick = () => toggleSearch(false);
$("#annotation-query").onkeydown = event => {
  if (event.isComposing) return;
  if (event.key === "Escape") { event.preventDefault(); toggleSearch(false); }
  if (event.key === "Enter") updateFilters();
};
$("#annotation-query").oninput = event => {
  if (event.isComposing) return;
  clearTimeout(queryTimer);
  queryTimer = setTimeout(updateFilters, 110);
};
$("#comments-only").onclick = () => {
  commentsOnly = !commentsOnly;
  $("#comments-only").setAttribute("aria-pressed", String(commentsOnly));
  updateFilters();
};
$("#active-category").onclick = () => {
  const active = $("#category-filters [aria-pressed=true]");
  $("#filter").value = "";
  updateFilters();
  active?.focus({preventScroll:true});
};
const send = async message => {
  const result = await chrome.runtime.sendMessage(message);
  if (!result) throw Error("研迹暂时没有响应，请重新打开面板。");
  if (!result.ok) { const error = new Error(result.error); error.code = result.code; throw error; }
  return result.data;
};
function status(selector, text, kind = "") { const node = $(selector); node.textContent = text; node.className = "status " + kind; }
const report = (selector, error) => { console.error(error); status(selector, error.message, "error"); };
function paint() {
  if (!page) return;
  $("#native-pdf-actions").hidden=true;
  $("#zotero-section").hidden=false;$("#annotation-section").hidden=false;$("#reference-tools").hidden=false;
  $("#copy-title").disabled=false;$("#copy-folder-title").disabled=false;
  $("#title").textContent = page.title || "未命名文章";
  $("#source").textContent = page.doi ? "DOI " + page.doi : new URL(page.url).hostname || "本地文章";
  $("#copy-doi").hidden = !page.doi;
  const changed = renderedArticle !== page.id;
  const lines = settings.annotationLines ?? 3;
  if (changed || excerptLines !== lines) {
    expandedQuotes.clear(); foldedQuotes.clear();
    excerptLines = lines;
    $("#annotation-section").style.setProperty("--excerpt-lines",String(lines || 3));
  }
  if (changed) {
    renderedArticle = page.id;
    clearFilters();
    annotationPage = 0;
    openedEditors.clear();
    openedSources.clear();
    $("#find-annotation").setAttribute("aria-expanded", "false");
    $("#binding-details").open = false;
    clearSearch();
    bindSequence++;
    $("#match-results").removeAttribute("aria-busy");
    $("#results").removeAttribute("aria-busy");
    $("main").scrollTop = 0;
    notice("");
  }
  if (changed || !$("#binding-details").open) $("#query").value = page.doi || Y.arxivID(page.url) || page.title;
  $("#binding").textContent = page.binding ? page.binding.title : "尚未关联文献";
  paintConnection();
  index = YanjiAnnotationList.build(page.annotations, settings.categories);
  const filter = $("#filter").value;
  $("#filter").innerHTML = '<option value="">全部分类</option>' + settings.categories.map(row =>
    `<option value="${row.id}">${Y.escape(row.name)} (${index.counts.get(row.id) || 0})</option>`
  ).join("");
  $("#filter").value = index.labels.has(filter) ? filter : "";
  if (!page.annotations.length) clearFilters();
  paintCategoryFilters();
  applyAnnotationVisibility();
  paintAnnotations();
  document.dispatchEvent(new Event("yanji-context-changed"));
}
function paintCategoryFilters() {
  const host = $("#category-filters");
  host.innerHTML = settings.categories.map(category => {
    const count = index.counts.get(category.id) || 0;
    const name = Y.escape([category.name,category.meaning,`${count} 条`].filter(Boolean).join("，"));
    return `<button type="button" class="category-chip" data-category="${category.id}" aria-label="筛选 ${name}" title="${name}"><i class="swatch" style="background:${category.color}"></i>${count ? `<span>${count}</span>` : ""}</button>`;
  }).join("");
  host.classList.toggle("many-categories", settings.categories.length > 12);
  host.classList.toggle("large-counts", [...index.counts.values()].some(n => n > 9));
}
$("#category-filters").onclick = event => {
  const button = event.target.closest("[data-category]");
  if (!button) return;
  $("#filter").value = $("#filter").value === button.dataset.category ? "" : button.dataset.category;
  updateFilters();
};
function updateQuoteFolds() {
  if (foldFrame || annotationsCollapsed) return;
  foldFrame = requestAnimationFrame(() => {
    foldFrame = 0;
    const measurements = Array.from(document.querySelectorAll(".annotation"), card => {
      const text = card.querySelector(".quote-text"), comment = card.querySelector(".comment");
      const expanded = card.classList.contains("quote-expanded");
      const clipped = node => {
        if (!node) return false;
        if (!expanded) return node.scrollHeight > node.clientHeight + 1;
        const css = getComputedStyle(node);
        return node.scrollHeight > parseFloat(css.lineHeight) * (excerptLines || 3) +
          parseFloat(css.paddingTop) + parseFloat(css.paddingBottom) + 1;
      };
      return [card.querySelector('[data-action="expand"]'), expanded, !clipped(text) && !clipped(comment)];
    });
    for (const [button,expanded,hidden] of measurements) {
      if (button.hidden !== hidden) button.hidden = hidden;
      button.title = expanded ? "收起摘录与批注" : "展开摘录与批注";
      button.setAttribute("aria-label",button.title);
      button.setAttribute("aria-expanded",String(expanded));
    }
  });
}
new ResizeObserver(updateQuoteFolds).observe($("#annotations"));
function focusAnnotation(id) {
  if (!page || !index?.rows.has(id)) return;
  if (annotationsCollapsed) setAnnotationsCollapsed(false);
  expandedQuotes.add(id);
  let at = filtered.findIndex(row => row.id === id);
  if (at < 0) {
    clearFilters();
    at = index.filter({}).findIndex(row => row.id === id);
  }
  annotationPage = Math.floor(at / annotationLimit);
  paintAnnotations();
  const card = [...document.querySelectorAll(".annotation")].find(row => row.dataset.id === id);
  if (!card) return;
  card.scrollIntoView({block:"center", behavior:"auto"});
  $(".annotation-focused")?.classList.remove("annotation-focused");
  card.classList.add("annotation-focused");
  clearTimeout(focusTimer);
  focusTimer = setTimeout(()=>card.classList.remove("annotation-focused"),1500);
}
function offerUndo(token) {
  notice(""); clearTimeout(undoTimer); $("#undo-toast").hidden = false;
  $("#undo-delete").disabled = false;
  $("#undo-delete").onclick = async () => {
    $("#undo-delete").disabled = true;
    try { const restored = await send({type:"ANN_UNDO",token}); if (page?.id===restored.id) { page=restored;paint(); } $("#undo-toast").hidden=true; }
    catch(error){report("#page-status",error);}
  };
  undoTimer=setTimeout(()=>{$("#undo-toast").hidden=true;},8000);
}
function paintConnection() {
  noteKey = page.sync?.noteKey || null;
  $("#open-note").hidden = !noteKey;
  $("#force-sync").hidden = true;
  $("#sync").disabled = syncing.has(page.id) || (!page.annotations.length && !noteKey);
  const bindingLabel = { doi: "DOI 已关联", arxiv: "arXiv 已关联" };
  $("#binding").hidden = !page.binding || !!bindingLabel[page.binding.via] || Y.normalize(page.binding.title).toLowerCase() === Y.normalize(page.title).toLowerCase();
  const state = page.match?.status;
  status("#match-status", page.binding ? bindingLabel[page.binding.via] || "已手动关联" : state === "ambiguous" ? (page.match.by === "arxiv" ? "arXiv 编号对应多篇文献，请选择。" : "DOI 对应多篇文献，请选择。") : state === "waiting" ? "待入库，标注已缓存" : state === "no_doi" ? "无 DOI，请手动关联" : page.annotations.length ? "未关联，标注已缓存" : "尚未关联");
  $("#match-results").innerHTML = !page.binding && state === "ambiguous" ? page.match.candidates.map(row => `<button class="result" data-key="${row.key}">${Y.escape(row.title)}<small>${Y.escape([row.authors, row.date, row.key].filter(Boolean).join("，"))}，关联并更新</small></button>`).join("") : "";
  if (page.sync?.status === "synced") {
    status("#sync-status", (page.sync.unchanged ? `内容未变化，${page.sync.count} 条` : `已写入笔记，${page.sync.count} 条`), "success");
  } else if (page.sync?.status === "error") {
    status("#sync-status", page.sync.code === "AUTH_REQUIRED" ? "点击更新笔记，授权写入 Zotero。" : page.sync.message, page.sync.code === "AUTH_REQUIRED" ? "" : "error");
    $("#force-sync").hidden = page.sync.code !== "MANAGED_CONFLICT";
  } else status("#sync-status", page.sync?.status === "pending" ? "本机已保存，待更新笔记" : "");
}
function paintAnnotations() {
  if (!page || !index) return;
  const category = $("#filter").value;
  const query = $("#annotation-query").value;
  filtered = index.filter({category, query, comments: commentsOnly});
  const rows = filtered, total = page.annotations.length;
  const selected = index.labels.get(category);
  $("#active-category").hidden = !selected;
  if (selected) {
    $("#active-category").innerHTML = `<span>${Y.escape(selected.name)}</span>${Y.icon("close")}`;
    $("#active-category").title = "取消筛选 " + selected.name;
    $("#active-category").setAttribute("aria-label",$("#active-category").title);
  }
  for (const button of $("#category-filters").children)
    button.setAttribute("aria-pressed",String(button.dataset.category === category));
  $("#count").textContent = category || commentsOnly || query.trim() ? `${rows.length} / ${total} 条标注` : `${total} 条标注`;
  const host = $("#annotations");
  if (annotationsCollapsed) { host.replaceChildren(); return; }
  const pages = Math.max(1,Math.ceil(rows.length/annotationLimit));
  annotationPage = Math.max(0,Math.min(annotationPage,pages-1));
  $("#annotation-pages").hidden = pages === 1;
  $("#ann-page").textContent = `${annotationPage + 1} / ${pages}`;
  $("#ann-prev").disabled = annotationPage === 0;
  $("#ann-next").disabled = annotationPage + 1 === pages;
  const active = document.activeElement;
  const focused = active?.closest(".annotation");
  const caret = active?.matches("textarea") ? [active.selectionStart,active.selectionEnd,active.scrollTop] : null;
  const start = annotationPage * annotationLimit;
  host.innerHTML = rows.length ? rows.slice(start, start + annotationLimit).map(annotationCard).join("") :
    total ? '<div class="empty">没有符合条件的标注<button type="button" data-clear-filters>清除筛选</button></div>' :
            '<p class="empty">选中正文，选择颜色即可标注。</p>';
  for (const card of host.children) {
    const id = card.dataset.id;
    if (!id) continue;
    const row = index.rows.get(id);
    if (openedEditors.has(id)) openDetails(card.querySelector("details.edit"),row);
    if (openedSources.has(id)) openDetails(card.querySelector("details.source"),row);
    if (id !== focused?.dataset.id) continue;
    let target;
    if (caret) target = card.querySelector("textarea");
    else if (active.matches('input[type=radio]')) target = card.querySelector("input:checked");
    else if (active.matches("summary")) target = card.querySelector(active.closest(".edit") ? ".edit summary" : ".source summary");
    else if (active.dataset.action) target = card.querySelector(`[data-action="${active.dataset.action}"]`);
    target?.focus({preventScroll:true});
    if (caret && target) {target.setSelectionRange(caret[0],caret[1]);target.scrollTop = caret[2];}
  }
  updateQuoteFolds();
}

function annotationCard(annotation) {
  const category = index.labels.get(annotation.category) || {name:"未分类",color:"var(--muted)"};
  const original = annotation.segments.some(segment => segment.translated && segment.original);
  const aligned = original && Y.alignedEnglish(annotation).length;
  const heading = Y.escape(annotation.segments[0]?.heading || "正文");
  const draft = edits.get(page.id,annotation).base;
  const icon = (action, label, svg, more = "") =>
    `<button class="icon" type="button" data-action="${action}" title="${label}" aria-label="${label}" ${more}>${Y.icon(svg)}</button>`;
  return `<article class="annotation${quoteIsOpen(annotation.id) ? " quote-expanded" : ""}" data-id="${Y.escape(annotation.id)}" style="--annotation-color:${category.color}">
    <div class="annotation-header">
      <i class="swatch"></i><span class="category-name" title="${Y.escape(category.meaning || category.name)}">${Y.escape(category.name)}</span>
      <span class="heading-label" title="${heading}">${heading}</span>
    </div>
    <div class="quote"><span class="quote-text">${Y.escape(annotation.quote)}</span><div class="quote-actions">
      ${icon("expand","展开完整摘录","down","hidden")}
      ${icon("copy","复制摘录，Shift + 点击包含英文句对和批注","copy")}
    </div></div>
    ${annotation.comment ? `<p class="comment">${Y.escape(annotation.comment)}</p>` : ""}
    <div class="annotation-actions">
      <div class="original-row">
        ${original ? (aligned ? '<details class="source"><summary>对应英文</summary><div class="detail-body"></div></details>' : '<button class="locate-button source-link" data-action="original">原文段落</button>') : '<span class="muted">正文段落</span>'}
        ${original ? `<button class="locate-button" data-action="align" title="中英句对齐" aria-label="中英句对齐">${aligned ? "已对齐" : "对齐"}</button>` : ""}
        ${icon("locate","定位段落","locate")}
      </div>
      <div class="edit-row">
        <details class="edit"><summary>分类与批注<span class="edit-dirty" ${draft?"":"hidden"}> · 未保存</span></summary><div class="detail-body"></div></details>
        ${icon("delete","删除标注","trash")}
      </div>
    </div>
  </article>`;
}
async function showNativePDF(tab){
  page=null;noteKey=null;$('#title').textContent='PDF 文献';$('#source').textContent=new URL(tab.url).hostname;
  for(const id of ['zotero-section','annotation-section','reference-tools','copy-doi'])$('#'+id).hidden=true;
  $('#copy-title').disabled=true;$('#copy-folder-title').disabled=true;$('#native-pdf-actions').hidden=false;
  status('#page-status','');document.dispatchEvent(new Event('yanji-context-changed'));await loadArchive().catch(archiveFailure);
}
function clearPageDialogs() {
  for (const id of ["preview","original","pdf"]) {
    const dialog = $("#"+id+"-dialog");
    if (dialog.open) dialog.close();
  }
  if ($("#sentence-dialog").open) {
    const changed = sentenceOwner !== page?.id;
    $("#save-sentences").disabled = changed;
    status("#sentence-status",changed ? "请切回原文献后继续对齐。" : "");
  }
}
async function load() {
  const sequence = ++loadSequence;
  $("#retry-article").hidden = true;
  try {
    await readContext(sequence);
  } catch(error) {
    if (sequence !== loadSequence) return;
    page = null; noteKey = null;
    $("#title").textContent = "暂时无法读取文章";
    $("#source").textContent = "";
    $("#copy-doi").hidden = true;
    $("#copy-title").disabled = $("#copy-folder-title").disabled = true;
    for (const id of ["zotero-section","annotation-section","reference-tools","native-pdf-actions"]) $("#"+id).hidden = true;
    document.dispatchEvent(new Event("yanji-context-changed"));
    $("#retry-article").hidden = false;
    report("#page-status",error);
  } finally {
    if (sequence === loadSequence) {
      $("main").removeAttribute("aria-busy");
      for (const node of document.querySelectorAll("main > [inert]")) node.inert = false;
    }
  }
}
$("#retry-article").onclick = () => load();
async function readContext(sequence) {
  $("#native-pdf-actions").hidden=true;
  let tab = await activePanelTab();
  if (sequence !== loadSequence) return;
  if (tab?.id !== tabId) {
    $("main").setAttribute("aria-busy","true");
    for (const node of document.querySelectorAll("main > .section:not(.archive-section)")) node.inert = true;
  }
  let contextError;
  if(tab?.url&&/^https?:/.test(tab.url))try{tab=await YanjiPDFDocument.articleTab(tab);}catch(error){contextError=error;tab=null;}
  if (sequence !== loadSequence) return;
  tabId = tab?.id;
  document.body.classList.toggle("pdf-reader-context",YanjiPDFDocument.readerTab(tab));
  if (!tab?.url || !/^(https?:|file:)/.test(tab.url)&&!YanjiPDFDocument.readerTab(tab)) {
    $("#title").textContent = "请打开文章正文";
    $("#retry-article").hidden = !contextError;
    status("#page-status",contextError?.message || "可从下方打开已保存的文章。",contextError?"error":"");
    page = null;
    document.dispatchEvent(new Event("yanji-context-changed"));
    $("#source").textContent="";$("#copy-doi").hidden=true;
    $("#zotero-section").hidden=true;$("#annotation-section").hidden=true;$("#reference-tools").hidden=true;
    $("#copy-title").disabled=true;$("#copy-folder-title").disabled=true;
    $("#sync").disabled = true;
    await loadArchive().catch(archiveFailure);
    return;
  }
  if(!YanjiPDFDocument.readerTab(tab)&&YanjiPDFDocument.pdfAddress(tab.url)){
    let viewer;
    try{viewer=await YanjiPDFDocument.readTab(tab.id,'PDF_VIEWER');}
    catch(error){if(sequence===loadSequence)await showNativePDF(tab);return;}
    if(sequence!==loadSequence)return;
    if(viewer?.ok&&viewer.data.isPDF){await showNativePDF(tab);return;}
  }
  let result;
  try { result = await YanjiPDFDocument.readTab(tab.id,"CONTEXT"); }
  catch (error) {
    if (sequence !== loadSequence) return;
    if(YanjiPDFDocument.readerTab(tab)){page=null;$("#title").textContent="PDF 阅读";$("#source").textContent="";$("#copy-doi").hidden=true;$("#copy-title").disabled=true;$("#copy-folder-title").disabled=true;$("#zotero-section").hidden=true;$("#annotation-section").hidden=true;$("#reference-tools").hidden=true;status("#page-status","PDF 正在加载…");document.dispatchEvent(new Event("yanji-context-changed"));return;}
    if(YanjiPDFDocument.pdfAddress(tab.url)){await showNativePDF(tab);return;}
    throw new Error("文章页尚未加载研迹。安装或更新扩展后，请刷新文章页；本地 HTML 还需在扩展详情中允许访问文件网址。", { cause: error }); }
  if (sequence !== loadSequence) return;
  if (!result?.ok || !result.data.page) throw new Error("读取文章失败，请刷新文章页。");
  const savedArea=await chrome.storage.local.get("annotationCollapsed:"+result.data.page.id).catch(() => ({}));
  if(sequence!==loadSequence)return;
  annotationsCollapsed=savedArea["annotationCollapsed:"+result.data.page.id]===true;
  page = result.data.page;
  settings = result.data.settings;
  noteKey = null;
  $("#open-note").hidden = true;
  $("#force-sync").hidden = true;
  status("#page-status", "");
  paint();
  await loadArchive().catch(archiveFailure);
}
async function loadArchive(offset = 0) {
  const sequence = ++archiveSequence;
  if (!$("#archive").open) return;
  const query = $("#archive-query").value;
  const result = await send({type:"PAGES",offset,exclude:page?.id,query});
  if (sequence !== archiveSequence || query !== $("#archive-query").value || !$("#archive").open) return;
  archiveOffset = offset = result.offset ?? offset;
  $("#archive-total").textContent = result.total ? result.total + " 篇" : "";
  $("#saved-pages").innerHTML = result.items.map(row => `<button data-url="${Y.escape(row.url)}">${Y.escape(row.title)}<small>${row.count} 条标注${row.binding ? "，已关联 Zotero" : ""}</small></button>`).join("") || (query.trim() ? '<p class="muted">没有匹配的文章，试试标题或 DOI。</p>' : '<p class="muted">暂无其他已保存文章。</p>');
  $("#archive-pages").hidden = result.total <= 50;
  $("#archive-count").textContent = `${offset + 1}–${offset + result.items.length} / ${result.total}`;
  $("#archive-prev").disabled = offset === 0;
  $("#archive-next").disabled = result.next === null;
}
let searchSequence = 0, bindSequence = 0;
const syncing = new Set();
async function search() {
  const query = $("#query").value.trim();
  if (!query || !page || $("#search").disabled) return;
  const run = ++searchSequence, owner = page.id;
  $("#results").replaceChildren();
  $("#search").disabled = true;
  status("#search-status", "正在查询本机 Zotero…");
  try {
    const rows = await send({ type:"SEARCH", query, doi:page.doi });
    if (run !== searchSequence || owner !== page?.id) return;
    status("#search-status", rows.length ? `${rows.length} 篇文献` : "未找到，可换标题关键词或稍后重试。");
    $("#results").innerHTML = rows.map(row => `<button class="result" data-key="${Y.escape(row.key)}">${row.exact ? "DOI 匹配，" : ""}${Y.escape(row.title)}<small>${Y.escape([row.authors,row.date].filter(Boolean).join("，"))}</small></button>`).join("");
  } catch (error) {
    if (run === searchSequence && owner === page?.id) report("#search-status",error);
  } finally {
    if (run === searchSequence) $("#search").disabled = false;
  }
}
function clearSearch() {
  searchSequence++;
  $("#search").disabled = false;
  $("#results").replaceChildren();
  status("#search-status","");
}
async function sync(force = false) {
  if (!page || syncing.has(page.id) || (!page.annotations.length && !page.sync?.noteKey)) return;
  const owner = page.id, binding = page.binding?.itemKey;
  const current = () => page?.id === owner && (!binding || page.binding?.itemKey === binding);
  syncing.add(owner);
  $("#sync").disabled = true;
  $("#force-sync").hidden = true;
  status("#sync-status", "正在更新…");
  try {
    const result = await send({type:"SYNC",pageId:owner,force});
    if (!current()) return;
    noteKey = result.noteKey;
    $("#open-note").hidden = !noteKey;
    if (result.pending) status("#sync-status","写入期间有新标注，点击更新笔记继续。");
    else status("#sync-status", result.unchanged ? `内容未变化，${result.count} 条` : `已写入笔记，${result.count} 条`, "success");
  } catch (error) {
    if (!current()) return;
    report("#sync-status",error);
    $("#force-sync").hidden = error.code !== "MANAGED_CONFLICT";
  } finally {
    syncing.delete(owner);
    if (page?.id === owner) $("#sync").disabled = !page.annotations.length && !page.sync?.noteKey;
  }
}
async function bindResult(event, update) {
  const key = event.target.closest("button")?.dataset.key;
  const box = event.currentTarget;
  if (!key || !page || box.getAttribute("aria-busy") === "true") return;
  const owner = page.id, run = ++bindSequence;
  box.setAttribute("aria-busy","true");
  try {
    const result = await send({type:"BIND",pageId:owner,page,itemKey:key});
    if (owner !== page?.id || run !== bindSequence) return;
    page = result;
    $("#binding-details").open = false;
    clearSearch();
    paint();
    if (update && (page.annotations.length || page.sync?.noteKey)) await sync();
    else status("#sync-status","已关联文献，可以预览并更新笔记。","success");
  } catch(error) {
    if (owner === page?.id && run === bindSequence) report(update ? "#sync-status" : "#search-status",error);
  } finally {
    if (run === bindSequence) box.removeAttribute("aria-busy");
  }
}
$("#options").innerHTML = Y.icon("settings");
$("#connect").innerHTML = Y.icon("refresh");
$("#preview").innerHTML = Y.icon("preview");
$("#open-note").innerHTML = Y.icon("external");
$("#close-preview").innerHTML = Y.icon("close");
$("#close-sentences").innerHTML = Y.icon("close");
$("#close-original").innerHTML = Y.icon("close");
$("#close-original").onclick = () => $("#original-dialog").close();
$("#original-dialog").onclose = () => $("#original-body").replaceChildren();
$("#copy-title").innerHTML = Y.icon("copy");
$("#copy-folder-title").innerHTML = Y.icon("folder");
$("#copy-doi").innerHTML = Y.icon("copy");
for(const [id,folder] of [["copy-title",false],["copy-folder-title",true]]) $("#"+id).onclick = async () => {
  if(!page)return;
  try {await navigator.clipboard.writeText(folder?Y.folderTitle(page.title):page.title);notice(folder?"已复制文件夹名称":"已复制完整标题");}
  catch(error){report("#page-status",error);}
};
$("#copy-doi").onclick = async () => {
  if (!page?.doi) return;
  const source = page.id;
  try { await navigator.clipboard.writeText(page.doi); if (page?.id===source) notice("已复制 DOI"); }
  catch (error) { report("#page-status", error); }
};
$("#options").onclick = () => send({ type: "OPTIONS_OPEN", display: { left: screen.availLeft, top: screen.availTop, width: screen.availWidth, height: screen.availHeight } }).catch(error => report("#page-status", error));
$("#connect").onclick = async () => {
  status("#connection-status", "正在连接…");
  try {
    const allowed = await chrome.permissions.request({origins:chrome.runtime.getManifest().host_permissions});
    if(!allowed) throw Error("需要允许访问本机 Zotero 接口，才能关联和更新文献。");
    await send({ type: "CONNECT" }); status("#connection-status", "Zotero 已连接", "success");
  }
  catch (error) { report("#connection-status", error); }
};
$("#search").onclick = search;
$("#query").onkeydown = event => { if (event.key === "Enter" && !event.isComposing) search(); };
$("#query").oninput = clearSearch;
$("#results").onclick = event => bindResult(event,false);
$("#match-results").onclick = event => bindResult(event,true);
$("#sync").onclick = () => sync();
$("#force-sync").onclick = () => { if (confirm("重建这份笔记的研迹标注区？该区域内的手动修改会被替换，模板和其他手写内容保留。")) sync(true); };
$("#filter").onchange = updateFilters;
function turnAnnotations(direction) {
  annotationPage += direction;
  paintAnnotations();
  $("#annotation-section").scrollIntoView({block:"start"});
  $("#toggle-annotations").focus({preventScroll:true});
}
$("#ann-prev").onclick = () => turnAnnotations(-1);
$("#ann-next").onclick = () => turnAnnotations(1);
const archiveFailure = error => { $("#archive-total").textContent = error.message; };
let archiveTimer;
$("#archive-query").oninput = event => {
  if (event.isComposing) return;
  clearTimeout(archiveTimer);
  archiveTimer = setTimeout(()=>loadArchive(0).catch(archiveFailure),170);
};
$("#archive").ontoggle = () => { if ($("#archive").open) loadArchive().catch(error => report("#page-status", error)); };
$("#archive-prev").onclick = () => loadArchive(archiveOffset - 50).catch(error => report("#page-status", error));
$("#archive-next").onclick = () => loadArchive(archiveOffset + 50).catch(error => report("#page-status", error));
$("#open-note").onclick = () => chrome.tabs.create({ url: `zotero://select/library/items/${noteKey}` });
$("#preview").onclick = () => {
  if (!page) return;
  try {
    const preview = Y.planNote(settings, { title: page.binding?.title || page.title }, page.annotations);
    $("#preview-body").innerHTML = `<p class="muted">${preview.length.toLocaleString()} / ${Y.noteLimit.toLocaleString()} 字符</p>` + preview.html;
    $("#preview-dialog").showModal();
  } catch (error) { report("#sync-status", error); }
};
function openDetails(details, row) {
  if (!details || !row) return;
  details.open = true;
  if (details.dataset.loaded) return;
  const body = details.querySelector(".detail-body");
  if (details.classList.contains("source")) {
    const text = document.createElement("p");
    text.className = "original";
    text.textContent = Y.alignedEnglish(row).join("\n\n");
    const full = document.createElement("button");
    full.className = "locate-button"; full.dataset.action = "original"; full.textContent = "完整段落";
    body.append(text,full);
  } else {
    const value = edits.get(page.id,row);
    const options = settings.categories.map(c =>
      `<label class="editor-swatch" title="${Y.escape(c.meaning || c.name)}">
        <input type="radio" name="category-${Y.escape(row.id)}" value="${c.id}" ${value.category === c.id ? "checked" : ""}>
        <i class="swatch" style="background:${c.color}"></i><span>${Y.escape(c.name)}</span>
      </label>`).join("");
    body.innerHTML = `<fieldset class="category-choice"><legend>分类</legend><div>${options}</div></fieldset>
      <label class="edit-label">我的批注<textarea aria-label="我的批注" rows="2" maxlength="10000" placeholder="记录想法…">${Y.escape(value.comment)}</textarea></label>
      <div class="edit-controls">
        <button type="button" data-action="save" title="Ctrl + Enter 保存" ${pendingEdits.has(row.id) ? "disabled" : ""}>保存修改</button>
        <button type="button" class="quiet" data-action="discard" ${value.base?"":"hidden"}>还原</button>
      </div>
      <p class="status error" role="status">${value.conflict ? "已有新修改。可还原到最新内容，或确认保存当前编辑。" : ""}</p>`;
  }
  details.dataset.loaded = "1";
}
$("#annotations").addEventListener("toggle",event=>{
  const details = event.target, card = details.closest(".annotation");
  if (!card?.isConnected || !page) return;
  const openSet = details.classList.contains("edit") ? openedEditors : openedSources;
  if (!details.open) {openSet.delete(card.dataset.id);return;}
  openSet.add(card.dataset.id);
  openDetails(details,index.rows.get(card.dataset.id));
}, true);
function editorValue(card) {
  return {category:card.querySelector("input:checked")?.value || "", comment:card.querySelector("textarea").value};
}
$("#annotations").addEventListener("input",event=>{
  const card = event.target.closest(".annotation");
  if (!page || !card) return;
  const row = index.rows.get(card.dataset.id);
  edits.remember(page.id,row,editorValue(card));
  const clean = !edits.get(page.id,row).base;
  card.querySelector(".edit-dirty").hidden = clean;
  card.querySelector('[data-action="discard"]').hidden = clean;
});
$("#close-preview").onclick = () => $("#preview-dialog").close();
function openSentences(annotation) {
  $("#save-sentences").disabled = false;
  sentenceOwner = page.id;
  sentenceAnnotation = annotation.id;
  sentenceRows = annotation.segments.flatMap((segment, segmentIndex) => {
    if (!segment.translated) return [];
    const candidates = Y.sentences(segment.original);
    const suggestions = YanjiRules.suggest(segment);
    return Y.sentences(segment.quote, "zh").map((chinese, index) => {
      const saved=segment.sentencePairs?.find(pair=>pair.index===index);
      return {segmentIndex,index,chinese,candidates,english:[...(saved?.english||suggestions[index].english)],suggestion:suggestions[index],origin:saved?"saved":suggestions[index].english.length?"suggested":"empty"};
    });
  });
  sentenceRow = 0;
  $("#chinese-sentence").innerHTML = sentenceRows.map((row, index) => `<option value="${index}">第 ${index + 1} 句</option>`).join("");
  status("#sentence-status", "");
  paintSentences();
  $("#sentence-dialog").showModal();
}
function paintSentences() {
  const row = sentenceRows[sentenceRow];
  $("#chinese-excerpt").textContent = row.chinese;
  $("#sentence-origin").textContent = {saved:"已保存",suggested:"规则预选",manual:"手动选择",empty:"未预选"}[row.origin];
  $("#sentence-origin").title = row.origin==="suggested"?row.suggestion.reason:"";
  $("#english-candidates").innerHTML = row.candidates.map((text, index) => `<label class="sentence-candidate"><input type="checkbox" value="${index}" ${row.english.includes(text) ? "checked" : ""}><span>${Y.escape(text)}</span></label>`).join("");
  const chosen=$("#english-candidates input:checked");
  if(chosen) $("#english-candidates").scrollTop=chosen.closest("label").offsetTop-$("#english-candidates").offsetTop;
}
function collectSentences() {
  const row = sentenceRows[sentenceRow];
  row.english = [...$("#english-candidates").querySelectorAll("input:checked")].map(input => row.candidates[Number(input.value)]);
}
$("#chinese-sentence").onchange = () => { collectSentences(); sentenceRow = Number($("#chinese-sentence").value); paintSentences(); };
$("#english-candidates").onchange = () => { sentenceRows[sentenceRow].origin="manual";$("#sentence-origin").textContent="手动选择"; };
$("#suggest-sentences").onclick = () => { const row=sentenceRows[sentenceRow];row.english=[...row.suggestion.english];row.origin=row.english.length?"suggested":"empty";paintSentences(); };
$("#close-sentences").onclick = () => $("#sentence-dialog").close();
$("#save-sentences").onclick = async () => {
  collectSentences();
  try {
    const annotation = page?.annotations.find(row => row.id === sentenceAnnotation);
    if (!annotation) throw new Error("当前文章已切换，请回到原文章保存句对。");
    const pairs = annotation.segments.map((segment, index) => sentenceRows.filter(row => row.segmentIndex === index && row.english.length).map(({ index, chinese, english }) => ({ index, chinese, english })));
    const owner = sentenceOwner, id = sentenceAnnotation;
    if (owner !== page.id) throw Error("请回到原文献保存句对。");
    const result = await send({type:"ANN_ALIGN",pageId:owner,id,pairs});
    if (page?.id !== owner || sentenceOwner !== owner || sentenceAnnotation !== id) return;
    page = result;
    $("#sentence-dialog").close(); paint(); status("#sync-status", "句对已保存在本机，待更新笔记");
  } catch (error) { report("#sentence-status", error); }
};
$("#annotations").onclick = async event => {
  if (!page) return;
  if (event.target.closest("[data-clear-filters]")) {
    clearFilters(); updateFilters();
    $("#find-annotation").focus({preventScroll:true});
    return;
  }
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const card = button.closest(".annotation"), id = card.dataset.id;
  const owner = page.id, annotation = index.rows.get(id);
  if (!annotation) return;
  try {
    if (button.dataset.action === "expand") {
      if (quoteIsOpen(id)) {expandedQuotes.delete(id); foldedQuotes.add(id);}
      else {expandedQuotes.add(id); foldedQuotes.delete(id);}
      card.classList.toggle("quote-expanded",quoteIsOpen(id)); updateQuoteFolds();
    } else if (button.dataset.action === "original") {
      $("#original-body").replaceChildren(...[...new Set(annotation.segments.filter(row => row.translated).map(row => row.original))].map(original => {
        const text = document.createElement("p"); text.className = "original"; text.textContent = original; return text;
      }));
      $("#original-dialog").showModal();
    } else if (button.dataset.action === "align") openSentences(annotation);
    else if (button.dataset.action === "locate") {
      if (Y.cleanURL(annotation.url) === Y.cleanURL((await chrome.tabs.get(tabId)).url)) {
        const result = await YanjiPDFDocument.sendTab(tabId, { type: "LOCATE", id });
        if (page?.id === owner) notice(result.data?.message || result.error || "请重新打开原文定位", !result.data?.found);
      } else await chrome.tabs.create({ url: Y.returnURL(annotation) });
    } else if (button.dataset.action === "copy") {
      await navigator.clipboard.writeText(Y.copyAnnotation(annotation,event.shiftKey));
      if (page?.id === owner) notice(event.shiftKey ? "已复制双语摘录与批注" : "已复制摘录");
    } else if (button.dataset.action === "discard") {
      edits.forget(owner,id);
      const details = card.querySelector(".edit");
      delete details.dataset.loaded;
      card.querySelector(".edit-dirty").hidden = true;
      openDetails(details,annotation);
      details.querySelector("textarea").focus();
    } else if (button.dataset.action === "save") {
      const draft = edits.get(owner,annotation);
      if (pendingEdits.has(id)) return;
      if (draft.conflict && !confirm("这条标注在其他窗口已修改。用当前分类和批注覆盖最新修改？")) return;
      const value = editorValue(card);
      if (!value.category) throw Error("原分类已删除，请重新选择分类。");
      pendingEdits.add(id);
      button.disabled = true;
      try {
        const result = await send({type:"ANN_UPDATE",pageId:owner,id,...value,
          expected:{category:annotation.category,comment:annotation.comment || ""}});
        const latest = edits.get(owner,annotation);
        const editedAgain = latest.base && (latest.comment !== value.comment || latest.category !== value.category);
        edits.forget(owner,id);
        if (editedAgain) edits.remember(owner,result.annotations.find(row=>row.id===id),latest);
        if (page?.id !== owner) return;
        page = result;
        if (!editedAgain) openedEditors.delete(id);
        paint();
        notice(editedAgain ? "上一版已保存，当前仍有修改" : "批注已保存");
        if (!editedAgain) [...$("#annotations").children].find(el=>el.dataset.id===id)?.querySelector(".edit summary")?.focus({preventScroll:true});
      } finally {
        pendingEdits.delete(id);
        const activeCard = [...$("#annotations").children].find(el=>el.dataset.id===id);
        const activeSave = activeCard?.querySelector('[data-action="save"]');
        if (activeSave) activeSave.disabled = false;
      }
    } else if (button.dataset.action === "delete") {
      if (pendingEdits.has(id)) return;
      if (edits.get(owner,annotation).base && !confirm("这条标注有未保存的批注。仍要删除？")) return;
      const result = await send({type:"ANN_DELETE",pageId:owner,id,
        expected:{category:annotation.category,comment:annotation.comment || ""}});
      edits.forget(owner,id);
      if (page?.id !== owner) return;
      openedEditors.delete(id); openedSources.delete(id); expandedQuotes.delete(id); foldedQuotes.delete(id);
      page = result.page;
      paint();
      offerUndo(result.undoToken);
    }
  } catch (error) {
    if (page?.id !== owner) return;
    const local = card.querySelector(".edit[open] .status");
    if (local) local.textContent = error.message;
    else notice(error.message,true);
  }
};
$("#annotations").onkeydown = event => {
  if (!event.isComposing && event.key === "Enter" && (event.ctrlKey || event.metaKey) && event.target.matches("textarea")) { event.preventDefault(); event.target.closest(".annotation").querySelector('[data-action="save"]').click(); }
};
let previousContext = null;
document.addEventListener("yanji-context-changed",()=>{
  const current = page?.id || null;
  if (current === previousContext) return;
  previousContext = current;
  clearPageDialogs();
  if (!current) {
    clearSearch();
    renderedArticle = null;
    clearTimeout(queryTimer);
    $("#annotations").replaceChildren();
    index = null; filtered = [];
    notice("");
  }
});
$("#saved-pages").onclick = event => { const url = event.target.closest("button")?.dataset.url; if (url) chrome.tabs.create({ url }); };
chrome.runtime.onMessage.addListener((message,sender)=>{ if(message.type==="READER_READY"&&message.readerTabId===tabId&&sender.url?.startsWith(chrome.runtime.getURL("reader.html"))){load().catch(error=>report("#page-status",error));return;}if(message.type==="ANN_FOCUS" && sender.tab?.id===tabId && message.pageId===page?.id) focusAnnotation(message.id); });
if (!panelDockContext) chrome.tabs.onActivated.addListener(() => load().catch(error => report("#page-status", error)));
chrome.tabs.onUpdated.addListener((id, change) => { if (id === tabId && change.status === "complete") load().catch(error => report("#page-status", error)); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !page) return;
  const visibility = changes["annotationCollapsed:"+page.id];
  if (visibility && (visibility.newValue===true) !== annotationsCollapsed) {
    annotationsCollapsed = visibility.newValue===true;
    applyAnnotationVisibility();
    if (!annotationsCollapsed) paintAnnotations();
  }
  if (changes.settings) settings = Y.settingsWithDefaults(changes.settings.newValue);
  if (changes["page:" + page.id]) {
    const next = changes["page:" + page.id].newValue;
    if (!next) { load(); return; }
    // Existing writes bump updatedAt on each edited annotation. Avoid serializing paragraphs on sync-only changes.
    const edited = Y.annotationsChanged(page.annotations,next.annotations);
    const rebind = page.binding?.itemKey !== next.binding?.itemKey || page.binding?.serverID !== next.binding?.serverID;
    const repaint = edited || page.title !== next.title || page.doi !== next.doi || page.url !== next.url || rebind;
    page = next;
    if (repaint || changes.settings) paint();
    else { $("#binding").textContent = page.binding?.title || "尚未关联文献"; paintConnection(); }
  } else if (changes.settings) paint();
});
load().catch(error => report("#page-status", error));
