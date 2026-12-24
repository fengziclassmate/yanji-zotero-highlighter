(() => {
  if(globalThis.YanjiSage?.skip||globalThis.YanjiSage?.wrapper)return;
  if (globalThis.__yanjiLoaded) return;
  globalThis.__yanjiLoaded = true;
  const Y = Yanji, A = YanjiAnchor;
  const viewport=()=>globalThis.YanjiSage?.bounds()||{left:0,top:0,right:innerWidth,bottom:innerHeight};
  let page, settings, pending, rendered = [], expanded = false, editing = null, restoreTimer, currentURL = "";
  let lastRestoreMS = 0, restoreCount = 0;
  const host = document.createElement("div");
  host.id = "yanji-root";
  const shadow = host.attachShadow({ mode: "open" });
  Y.html(shadow,`<style>
    :host{${Object.entries(Y.uiColors).map(([name,value])=>name+":"+value).join(";")};all:initial;font:14px/1.5 "Segoe UI","Microsoft YaHei",sans-serif;color:var(--text)}
*{box-sizing:border-box}button,select,textarea{font:inherit;color:inherit}button{cursor:pointer;background:color-mix(in srgb,var(--bg) 80%,transparent);border:.5px solid var(--control-line);border-radius:4px;padding:4px 8px;min-height:var(--button-size,28px);font-size:12px}button:hover{background:var(--bg)}button:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid var(--text);outline-offset:1px}button:disabled{cursor:wait;color:var(--muted)}button.primary{background:var(--accent);color:var(--on-accent);border-color:var(--accent)}button.danger{color:var(--error)}button.swatch{display:inline-flex;gap:6px;align-items:center}.dot{width:10px;height:10px;border-radius:2px;flex:none}.menu,.editor{position:fixed;background:rgb(var(--panel-rgb) / var(--popup-opacity,.88));border:.5px solid var(--control-line);border-radius:8px;padding:8px;box-shadow:0 3px 12px var(--shadow);z-index:2147483647;max-width:calc(100vw - 20px);max-height:calc(100vh - 20px);resize:both;overflow:auto}.menu{min-width:220px;min-height:78px;padding-bottom:10px}[hidden]{display:none!important}.tools{display:flex;gap:4px;align-items:center;margin-bottom:8px}.tools strong{margin-right:auto}.tools .close{margin-left:0}.icon{display:inline-flex;align-items:center;justify-content:center;width:var(--button-size,28px);padding:4px;background:transparent;border-color:transparent;flex:none}.menu-actions{float:right;display:flex;gap:2px;margin-left:6px}.categories{display:block;line-height:0}.categories button{line-height:1.5;vertical-align:top;margin:0 4px 4px 0}.editor{min-width:260px;min-height:240px;right:20px;top:80px}.editor label{display:block;font-size:12px;margin:12px 0 6px;color:var(--muted)}.editor select,.editor textarea{width:100%;border:.5px solid var(--control-line);border-radius:4px;padding:8px;background:color-mix(in srgb,var(--bg) 90%,transparent)}.editor textarea{min-height:64px;height:72px;resize:vertical}.editor .tools{cursor:move;touch-action:none;user-select:none}.editor-categories{display:flex;gap:4px;flex-wrap:wrap}.editor-categories button{display:inline-flex;align-items:center;gap:4px;min-height:26px;padding:3px 6px}.editor-categories button[aria-pressed=true]{background:var(--element);border-color:var(--muted)}.excerpt{position:relative;font-size:14px;color:var(--muted);background:var(--ground);margin:8px 0}.excerpt::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--editor-category-color)}.excerpt-text{max-height:96px;overflow:auto;padding:8px 8px 8px 12px;white-space:pre-wrap}.actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px}.hint{font-size:12px;color:var(--muted)}.toast{position:fixed;bottom:24px;left:50%;transform:translateX(-50%);max-width:min(580px,calc(100vw - 30px));padding:10px 16px;background:var(--accent);color:var(--on-accent);border-radius:4px;z-index:2147483647}.toast button{background:transparent;border:0;color:inherit;padding:0 0 0 12px;text-decoration:underline}.nav{position:fixed;right:3px;top:0;height:100vh;width:24px;pointer-events:none;z-index:2147483645}.nav button{position:absolute;width:22px;height:22px;min-height:22px;padding:5px;border:0;background:transparent;pointer-events:auto}.nav i{display:block;width:11px;height:11px;border-radius:50%;border:.5px solid var(--control-line)}strong{font-weight:600}
.editor .dirty{font:12px/1.5 "Segoe UI","Microsoft YaHei",sans-serif;color:var(--warning);margin-inline-start:8px}
.menu button,.editor-categories button{max-width:100%;overflow-wrap:anywhere}
.editor-categories button[aria-pressed=true]{outline:1px solid currentColor;outline-offset:-1px;font-weight:600}
.editor-categories button[aria-pressed=true]:focus-visible{outline-width:2px;outline-offset:1px}
.editor .tools,.menu-actions{gap:4px}
.editor .icon,.menu .icon{min-width:26px;min-height:26px}
@media(forced-colors:active){.dot,.nav i{forced-color-adjust:none}.editor-categories button[aria-pressed=true]{border:2px solid Highlight}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}
  </style><div class="menu" hidden role="toolbar" aria-label="选择标注分类"></div><section class="editor" hidden role="dialog" aria-label="编辑标注"><div class="tools"><strong>批注<span class="dirty" hidden>未保存</span></strong><button class="icon" data-do="copy" title="复制摘录；Shift+点击包含英文句对和批注" aria-label="复制摘录">${Y.icon("copy")}</button><button class="icon close" data-do="cancel" title="关闭" aria-label="关闭">${Y.icon("close")}</button></div><div class="excerpt"><div class="excerpt-text"></div></div><label for="yj-category">分类</label><select id="yj-category" hidden></select><div class="editor-categories" role="group" aria-label="标注分类"></div><label for="yj-comment">我的批注</label><textarea id="yj-comment" maxlength="10000" aria-keyshortcuts="Control+Enter Meta+Enter" placeholder="记录想法…"></textarea><div class="actions"><button class="primary" data-do="save">保存</button><span class="hint">Ctrl + Enter</span><button class="icon danger" data-do="delete" title="删除标注" aria-label="删除标注">${Y.icon("trash")}</button></div></section><div class="nav" role="navigation" aria-label="标注段落导航"></div><div class="toast" hidden role="status" aria-live="polite"></div>`);
  document.documentElement.append(host);
  const menu = shadow.querySelector(".menu"), editor = shadow.querySelector(".editor"), toast = shadow.querySelector(".toast");
  const style = document.createElement("style");
  style.id = "yanji-highlights";
  document.documentElement.append(style);
  const send = async message => {
    const result = await chrome.runtime.sendMessage(globalThis.YanjiReader?{...message,readerTabId:YanjiReader.tabId}:message);
    if (!result.ok) throw new Error(result.error);
    return result.data;
  };
  let toastTimer;
  function notice(message, undoToken) {
    toast.textContent = message;
    if (undoToken) {
      const button = document.createElement("button"); button.textContent = "撤销";
      button.onclick = async () => {
        button.disabled = true;
        try {
          const restored = await send({ type: "ANN_UNDO", token: undoToken }), meta = metadata();
          if (restored.id === Y.pageID(meta) || (restored.legacyArxivDoi && Y.cleanURL(restored.url) === meta.url)) { page = restored; restore(); }
          notice("已撤销删除");
        }
        catch (error) { report(error); }
      };
      toast.append(button);
    }
    toast.hidden = false;
    if(globalThis.YanjiSage?.frame){const bounds=viewport();toast.style.bottom='auto';toast.style.top=Math.max(bounds.top+10,bounds.bottom-toast.getBoundingClientRect().height-24)+'px';}
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, undoToken ? 8000 : 5500);
  }
  const report = error => { console.error("研迹", error); notice(error.message); };
  function metadata() {
    if(globalThis.YanjiReader)return YanjiReader.metadata();
    if(globalThis.YanjiSage?.frame)return YanjiSage.metadata();
    const hf=YanjiPDFDocument.huggingFacePaper(document);
    if(hf)return{url:Y.cleanURL(location.href),title:hf.title,doi:""};
    const meta = names => names.map(name => document.querySelector(`meta[name="${name}" i],meta[property="${name}" i]`)?.content).find(Boolean);
    const value = meta(["citation_doi", "dc.identifier.doi", "prism.doi"]);
    let doi = value && /^https?:\/\//.test(value) ? Y.doi(value) : value || "";
    if (!doi) {
      const identifier = meta(["dc.identifier"]);
      if (identifier && /10\.\d{4,9}\//.test(identifier)) doi = Y.doi(identifier);
    }
    const exported=location.protocol==='file:'&&document.querySelector('meta[name="yanji-source-url"]')?.content;
    const source=exported&&URL.canParse(exported)&&/^https?:$/.test(new URL(exported).protocol)?exported:location.href;
    const arxiv = Y.arxivID(source);
    const explicitDoi = Y.doi(doi);
    const arxivPublicationDoi = arxiv && /^10\.\d{4,9}\/\S+$/.test(explicitDoi) && !Y.arxivID(explicitDoi) ? explicitDoi : "";
    let legacyDoi;
    if (!doi) {
      const link = document.querySelector('a[href^="https://doi.org/"],a[href^="http://dx.doi.org/"]');
      const fallback = link ? Y.doi(link.href) : "";
      if (!arxiv || Y.arxivID(fallback) === arxiv) doi = fallback;
      else if (fallback) legacyDoi = fallback;
    }
    const acm=location.hostname==='dl.acm.org';
    return { url: Y.cleanURL(source), title: Y.normalize(meta(["citation_title", "dc.title",...(acm?[]:["og:title"])]) || (acm?document.querySelector("h1")?.textContent:"") || document.title), doi: Y.doi(doi), ...(arxivPublicationDoi ? { arxivPublicationDoi } : {}), ...(legacyDoi ? { legacyDoi } : {}) };
  }
  function categoryButton(category) {
    return `<button class="swatch" data-category="${category.id}" title="${Y.escape(category.meaning || category.name)}"><i class="dot" style="background:${category.color}"></i>${Y.escape(category.name)}</button>`;
  }
  function showMenu() {
    const categories = expanded || settings.toolbarExpanded ? settings.categories : settings.categories.slice(0, settings.quickCount);
    Y.html(menu,`<div class="menu-actions"><button class="icon" data-do="comment" title="批注" aria-label="批注">${Y.icon("comment")}</button><button class="icon" data-do="copy" title="复制" aria-label="复制">${Y.icon("copy")}</button><button class="icon" data-do="close" title="关闭" aria-label="关闭">${Y.icon("close")}</button></div><div class="categories">` + categories.map(categoryButton).join("") + (!expanded && !settings.toolbarExpanded && settings.categories.length > categories.length ? `<button class="icon" data-do="more" title="更多分类" aria-label="更多分类">${Y.icon("more")}</button>` : "") + "</div>");
    applyPopupSettings();
    const rect = pending.range.getBoundingClientRect();
    const bounds=viewport();menu.style.maxHeight=Math.max(40,bounds.bottom-bounds.top-20)+'px';
    menu.style.left = bounds.left+10+"px";
    menu.style.top = bounds.top+10+"px";
    menu.hidden = false;
    const size = menu.getBoundingClientRect();
    menu.style.left = Math.max(bounds.left+10, Math.min(rect.left, bounds.right - size.width - 10)) + "px";
    menu.style.top = Math.max(bounds.top+10, Math.min(bounds.bottom - size.height - 10, rect.bottom + size.height + 16 < bounds.bottom ? rect.bottom + 9 : rect.top - size.height - 9)) + "px";
  }
  async function saveSelection(category, withComment = false) {
    if (!pending) return;
    const capture = pending;
    pending = null;
    menu.hidden = true;
    const owner = page.id;
    let saved;
    try {
      saved = await send({type:"ANN_SAVE",meta:metadata(),annotation:{quote:capture.quote,segments:capture.segments,category,comment:""}});
    } catch(error) {
      if (page.id === owner && !pending && capture.range.startContainer.isConnected) { pending = capture; showMenu(); }
      throw error;
    }
    if (page.id !== owner || saved.id !== owner) return;
    acceptPage(saved);
    if (!pending) getSelection().removeAllRanges();
    if (withComment) edit(saved.annotations.at(-1).id);
    else notice("已保存到浏览器，" + settings.categories.find(row => row.id === category).name);
  }
  const editorDrafts = new Map();
  const commentBox = editor.querySelector("textarea"), categoryField = editor.querySelector("select");
  let editBase, editBusy = false;
  const editValue = () => ({category:categoryField.value,comment:commentBox.value});
  const dirty = () => editing && editBase && (commentBox.value !== editBase.comment || categoryField.value !== editBase.category);
  function rememberEditor() {
    if (!editing || !page) return;
    if (dirty()) editorDrafts.set(editing,{...editValue(),base:editBase});
    else editorDrafts.delete(editing);
    editor.querySelector(".dirty").hidden = !dirty();
  }
  function dismissEditor() {
    if (editBusy) return;
    rememberEditor();
    editor.hidden = true;
    editing = null;
  }
  function isStale() {
    const live = page.annotations.find(row=>row.id === editing);
    return !live || live.category !== editBase.category || (live.comment||"") !== editBase.comment;
  }
  function confirmStale() {
    if (!isStale()) return true;
    const live = page.annotations.find(row=>row.id === editing);
    if (!live) throw Error("这条标注已删除。");
    if (!confirm("这条标注已在别处修改。继续使用当前编辑内容？")) return false;
    editBase = {comment:live.comment||"", category:live.category};
    return true;
  }
  async function submitEdit(deleting = false) {
    if (!editing || editBusy || !confirmStale()) return;
    const id = editing, owner = page.id;
    if (deleting && dirty() && !confirm("删除这条标注和未保存的修改？")) return;
    editBusy = true;
    editor.setAttribute("aria-busy","true");
    editor.inert = true;
    try {
      const result = await send({type:deleting?"ANN_DELETE":"ANN_UPDATE",pageId:owner,id,expected:editBase,...editValue()});
      if (page?.id !== owner) return;
      editorDrafts.delete(id);
      acceptPage(deleting ? result.page : result);
      editor.hidden = true;
      editing = null;
      notice(deleting ? "标注已删除" : "批注已保存，待更新笔记",result.undoToken);
    } finally {
      editor.inert = false;
      editor.removeAttribute("aria-busy");
      editBusy = false;
      if (!editor.hidden) commentBox.focus();
    }
  }
  commentBox.addEventListener("input",rememberEditor);
  function acceptPage(next) {
    if (!next || page && next.id !== page.id) return;
    const needsRestore = !page || Y.annotationsChanged(page.annotations,next.annotations,true);
    page = next;
    if (editing && !page.annotations.some(row=>row.id===editing)) {
      editorDrafts.delete(editing);
      editor.hidden = true; editing = null;
    }
    if (needsRestore && !document.hidden) restore();
  }
  function edit(id) {
    if (editBusy) return;
    rememberEditor();
    const annotation = page.annotations.find(row => row.id === id);
    if (!annotation) throw new Error("标注已不存在，请刷新。");
    editing = id;
    hideMenu();
    const draft = editorDrafts.get(id);
    editBase = draft?.base || {category:annotation.category,comment:annotation.comment || ""};
    const current = draft || editBase;
    editor.querySelector(".excerpt-text").textContent = annotation.quote;
    Y.html(editor.querySelector("select"),settings.categories.map(row => `<option value="${row.id}">${Y.escape(row.name)}</option>`).join(""));
    categoryField.value = current.category;
    Y.html(editor.querySelector(".editor-categories"),settings.categories.map(row=>`<button type="button" data-edit-category="${row.id}" aria-label="${Y.escape(row.name)}" aria-pressed="${row.id===current.category}" title="${Y.escape(row.meaning||row.name)}"><i class="dot" style="background:${row.color}"></i>${Y.escape(row.name)}</button>`).join(""));
    commentBox.value = current.comment;
    editor.querySelector(".dirty").hidden = !draft;
    applyPopupSettings();
    editor.hidden = false;
    placeEditor();
    editor.querySelector("textarea").focus();
  }
  function restore() {
    if (!page || !settings) return;
    const started = performance.now();
    for (const category of settings.categories) CSS.highlights.delete("yanji-" + category.id);
    rendered = [];
    if (!page.annotations.length) {
      shadow.querySelector(".nav").replaceChildren();
      lastRestoreMS = performance.now() - started;
      restoreCount++;
      return;
    }
    const index = A.indexBlocks();
    const highlights = new Map(settings.categories.map(row => [row.id, new Highlight()]));
    const located = [];
    for (const annotation of page.annotations) {
      if (!highlights.has(annotation.category)) continue;
      let first;
      for (const segment of annotation.segments) {
        const result = A.resolve(segment, index);
        if (result && !first) first = result;
        if (result?.range) {
          highlights.get(annotation.category).add(result.range);
          rendered.push({ range: result.range, id: annotation.id });
        }
        if (result) for (const english of new Set((segment.sentencePairs || []).flatMap(pair => pair.english))) {
          const range = A.findRange(result.block, english, "", "", index.originalRanges, true);
          if (range) { highlights.get(annotation.category).add(range); rendered.push({ range, id: annotation.id }); }
        }
      }
      if (first) located.push({ annotation, ...first });
    }
    style.textContent = settings.categories.map(row => `::highlight(yanji-${row.id}){${settings.style !== "underline" ? `background-color:${row.color}55;` : ""}${settings.style !== "highlight" ? `text-decoration:underline;text-decoration-color:${row.color};text-decoration-thickness:2px;` : ""}}`).join("\n") + ".yanji-paragraph-focus{outline:.5px solid "+Y.uiColors["--focus"]+"!important;outline-offset:5px!important;}";
    for (const [id, highlight] of highlights) CSS.highlights.set("yanji-" + id, highlight);
    const nav = shadow.querySelector(".nav");
    nav.replaceChildren();
    if (settings.navDots) {
      const height = Math.max(document.documentElement.scrollHeight, innerHeight);
      const buttons = document.createDocumentFragment();
      const positions = new Map();
      const minimumTop = globalThis.YanjiReader ? (document.querySelector(".reader-toolbar")?.offsetHeight || 14) + 6 : 20;
      for (const row of located) {
        const category = settings.categories.find(value => value.id === row.annotation.category);
        const button = document.createElement("button");
        button.title = category.name + "，" + row.annotation.quote.slice(0, 90);
        button.setAttribute("aria-label", "定位 " + button.title);
        if (!positions.has(row.block)) positions.set(row.block,(row.block.getBoundingClientRect().top + scrollY)/height);
        const fraction = positions.get(row.block);
        button.style.top = globalThis.YanjiSage?.frame?`clamp(20px,${fraction*100}%,calc(100% - 28px))`:Math.min(innerHeight-28,Math.max(minimumTop,fraction*(innerHeight-35)))+"px";
        Y.html(button,`<i style="background:${category.color}"></i>`);
        button.dataset.annotation = row.annotation.id;
        buttons.append(button);
      }
      nav.append(buttons);
    }
    positionNav();
    const id = /(?:^|&)yanji=([^&]+)/.exec(location.hash.slice(1))?.[1];
    if (id && !host.dataset.located && page.annotations.some(row => row.id === decodeURIComponent(id))) {
      const result = locate(decodeURIComponent(id));
      if (result.found) host.dataset.located = id;
    }
    lastRestoreMS = performance.now() - started;
    restoreCount++;
  }
  shadow.querySelector(".nav").addEventListener("click",event=>{
    const button = event.target.closest("[data-annotation]");
    if (button) locate(button.dataset.annotation);
  });
  function locate(id) {
    const annotation = page.annotations.find(row => row.id === id);
    if (!annotation) return { found: false, message: "这台浏览器没有此标注的定位数据，请先导入研迹备份。" };
    const index = A.indexBlocks();
    const results = annotation.segments.map(segment => A.resolve(segment, index)).filter(Boolean);
    if (!results.length) { notice("未找到原段落，摘录仍完整保留。可尝试打开正文或展开折叠内容。"); return { found: false, message: "未找到原段落" }; }
    const result = results[0];
    result.block.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "center" });
    result.block.classList.add("yanji-paragraph-focus");
    setTimeout(() => result.block.classList.remove("yanji-paragraph-focus"), 2800);
    const message = result.status === "exact" ? "已定位到标注段落" : "已定位原文段落，译文已变化，历史摘录已保留";
    notice(message);
    return { found: true, status: result.status, message };
  }
  let loadNumber = 0;
  async function load() {
    const seq = ++loadNumber, url = location.href.split("#")[0], meta = metadata();
    const result = await send({type:"PAGE_GET",meta});
    if (seq !== loadNumber) return;
    if (url !== location.href.split("#")[0]) return load();
    if (page && result.page.id !== page.id) {
      hideMenu(); editor.hidden = true; editing = null;
      editorDrafts.clear(); delete host.dataset.located;
    }
    page = result.page;
    settings = result.settings;
    currentURL = location.href.split("#")[0];
    applyPopupSettings();
    restore();
    send({ type: "PAGE_OPEN", meta }).catch(report);
  }
  function applyPopupSettings() {
    host.style.setProperty("--popup-opacity", settings.toolbarOpacity);
    host.style.setProperty("--button-size", settings.buttonSize + "px");
    for (const [node, prefix] of [[menu, "toolbar"], [editor, "editor"]]) {
      node.style.width = settings[prefix + "Width"] + "px";
      node.style.height = settings[prefix + "Height"] ? settings[prefix + "Height"] + "px" : "auto";
    }
    const category = settings.categories.find(row=>row.id===editor.querySelector("select").value);
    if(category) editor.style.setProperty("--editor-category-color",category.color);
    placeEditor();
  }
  let editorPosition;
  function positionNav(){if(!globalThis.YanjiSage?.frame)return;const bounds=viewport(),nav=shadow.querySelector('.nav');nav.style.top=bounds.top+'px';nav.style.height=Math.max(0,bounds.bottom-bounds.top)+'px';}
  function placeEditor() {
    if (editor.hidden) return;
    const bounds=viewport();editor.style.maxHeight=Math.max(100,bounds.bottom-bounds.top-20)+'px';
    const rect = editor.getBoundingClientRect();
    const position = editorPosition ? {left:bounds.left+editorPosition.left,top:bounds.top+editorPosition.top} : {left:rect.left,top:globalThis.YanjiSage?.frame?bounds.top+80:rect.top};
    editor.style.right = "auto";
    editor.style.left = Math.max(bounds.left+10,Math.min(position.left,bounds.right-rect.width-10))+"px";
    editor.style.top = Math.max(bounds.top+10,Math.min(position.top,bounds.bottom-rect.height-10))+"px";
  }
  chrome.storage.local.get("editorPosition").then(saved=>{editorPosition=saved.editorPosition;placeEditor();}).catch(report);
  let dragging;
  editor.querySelector(".tools").addEventListener("pointerdown",event=>{
    if(event.button!==0||event.target.closest("button"))return;
    const rect=editor.getBoundingClientRect(),bounds=viewport();dragging={x:event.clientX,y:event.clientY,left:rect.left-bounds.left,top:rect.top-bounds.top};
    event.currentTarget.setPointerCapture(event.pointerId);event.preventDefault();
  });
  editor.querySelector(".tools").addEventListener("pointermove",event=>{
    if(!dragging)return;editorPosition={left:dragging.left+event.clientX-dragging.x,top:dragging.top+event.clientY-dragging.y};placeEditor();
  });
  editor.querySelector(".tools").addEventListener("pointerup",()=>{
    if(!dragging)return;dragging=null;const rect=editor.getBoundingClientRect(),bounds=viewport();editorPosition={left:rect.left-bounds.left,top:rect.top-bounds.top};chrome.storage.local.set({editorPosition}).catch(report);
  });
  addEventListener("resize",placeEditor);
  if(globalThis.YanjiSage?.frame){const keepVisible=()=>{placeEditor();positionNav();hideMenu()};window.top.addEventListener('scroll',keepVisible,true);window.top.addEventListener('resize',keepVisible);addEventListener('pagehide',()=>{window.top.removeEventListener('scroll',keepVisible,true);window.top.removeEventListener('resize',keepVisible)},{once:true});}
  let resizing;
  shadow.addEventListener("pointerdown", event => {
    const node = event.target.closest(".menu,.editor");
    if (!node) return;
    const rect = node.getBoundingClientRect();
    if (event.clientX >= rect.right - 18 && event.clientY >= rect.bottom - 18) resizing = { node, width: rect.width, height: rect.height };
    else if (node === menu && event.target.closest("button")) event.preventDefault();
  });
  addEventListener("pointerup", () => {
    if (!resizing) return;
    const { node, width, height } = resizing;
    resizing = null;
    const rect = node.getBoundingClientRect();
    if (Math.abs(rect.width - width) < 2 && Math.abs(rect.height - height) < 2) return;
    send({ type: "POPUP_SIZE", popup: node === menu ? "menu" : "editor", width: Math.round(rect.width), height: Math.round(rect.height) }).catch(report);
  });
  menu.addEventListener("click", async event => {
    const button = event.target.closest("button");
    if (!button) return;
    try {
      if (button.dataset.category) await saveSelection(button.dataset.category);
      else if (button.dataset.do === "more") { expanded = true; showMenu(); }
      else if (button.dataset.do === "comment") await saveSelection(settings.defaultCategory, true);
      else if (button.dataset.do === "copy") { await navigator.clipboard.writeText(Y.copyAnnotation({quote:pending.quote,segments:pending.segments,comment:""},event.shiftKey)); notice("已复制摘录"); }
      else hideMenu();
    } catch (error) { report(error); }
  });
  editor.addEventListener("click", async event => {
    const category = event.target.closest("[data-edit-category]");
    if(category){editor.querySelector("select").value=category.dataset.editCategory;editor.style.setProperty("--editor-category-color",settings.categories.find(row=>row.id===category.dataset.editCategory).color);for(const button of editor.querySelectorAll("[data-edit-category]"))button.setAttribute("aria-pressed",String(button===category));rememberEditor();return;}
    const action = event.target.closest("button")?.dataset.do;
    try {
      if (action === "copy") { const annotation=page.annotations.find(row=>row.id===editing); await navigator.clipboard.writeText(Y.copyAnnotation(annotation,event.shiftKey)); notice(event.shiftKey?"已复制双语摘录与批注":"已复制摘录"); }
      else if (action === "save") await submitEdit();
      else if (action === "cancel") dismissEditor();
      else if (action === "delete") await submitEdit(true);
    } catch (error) { report(error); }
  });
  shadow.addEventListener("keydown", event => {
    if (event.isComposing) return;
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !editor.hidden && editor.contains(event.target)) {
      event.preventDefault(); submitEdit().catch(report); return;
    }
    const group = event.target.closest(".menu,.editor-categories");
    if (!group || !event.target.matches("button")) return;
    const buttons = [...group.querySelectorAll("button:enabled")];
    const step = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-1,ArrowDown:1}[event.key];
    if (!step && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault(); event.stopPropagation();
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 :
      (buttons.indexOf(event.target)+step+buttons.length)%buttons.length;
    buttons[next].focus();
  });
  function captureSelection(keyboard = false) {
    if (!settings || editBusy || !page || document.hidden) return;
    const selection = getSelection();
    if (!selection?.rangeCount || selection.isCollapsed || !Y.normalize(selection.toString())) return;
    const anchor = selection.anchorNode;
    const selectedElement = anchor.nodeType === Node.ELEMENT_NODE ? anchor : anchor.parentElement;
    if (!selectedElement || selectedElement.closest("input,textarea,[contenteditable='true'],#yanji-root")) return;
    if (selectedElement.isContentEditable || currentURL !== location.href.split("#")[0]) return;
    try {
      const range = selection.getRangeAt(0).cloneRange();
      pending = {quote:selection.toString().trim(),range,segments:A.capture(range)};
      expanded = false;
      if (!keyboard && settings.continuous) saveSelection(settings.defaultCategory).catch(report);
      else {
        showMenu();
        if (keyboard) menu.querySelector("[data-category]")?.focus({preventScroll:true});
      }
    } catch(error) { report(error); }
  }
  let captureTimer;
  document.addEventListener("pointerup",event=>{
    if (event.composedPath().includes(host) || !settings) return;
    clearTimeout(captureTimer);
    captureTimer = setTimeout(()=>captureSelection(),20);
  });
  document.addEventListener("keyup",event=>{
    if (event.key !== "Shift" || event.isComposing || event.defaultPrevented || event.composedPath().includes(host)) return;
    if (!menu.hidden || !editor.hidden || event.target.closest?.("input,textarea,select,[contenteditable='true']")) return;
    if (keyboardSelection) captureSelection(true);
    keyboardSelection = false;
  });
  let keyboardSelection = false;
  function hideMenu() { pending = null; menu.hidden = true; }
  document.addEventListener("click", event => {
    if (event.composedPath().includes(host) || !getSelection().isCollapsed) return;
    const caret = document.caretRangeFromPoint(event.clientX, event.clientY);
    const match = caret && rendered.find(row => row.range.isPointInRange(caret.startContainer, caret.startOffset));
    if (match) { edit(match.id); send({ type: "ANN_FOCUS", pageId:page.id, id:match.id }).catch(report); }
    else hideMenu();
  });
  document.addEventListener("keydown", event => {
    if (event.isComposing) return;
    if (event.shiftKey && /^Arrow/.test(event.key) && !event.composedPath().includes(host)) keyboardSelection = true;
    if (event.key === "Escape") {
      clearTimeout(captureTimer);
      if (!menu.hidden) hideMenu();
      else if (!editor.hidden) dismissEditor();
      return;
    }
    if (event.composedPath().includes(host) && !editor.hidden) return;
    if (settings?.shortcuts && event.altKey && /^[1-9]$/.test(event.key) && pending && !event.target.closest("input,textarea,[contenteditable='true']")) {
      const category = settings.categories[Number(event.key) - 1];
      if (category) { event.preventDefault(); saveSelection(category.id).catch(report); }
    }
  });
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if(message.targetReaderTab!==undefined&&message.targetReaderTab!==globalThis.YanjiReader?.tabId)return;
    if(globalThis.YanjiSage?.frame&&["PDF_DOCUMENT","PDF_VIEWER"].includes(message.type))return;
    if (message.type === "PDF_VIEWER") { respond({ok:true,data:{isPDF:document.contentType === "application/pdf"}}); return; }
    if (message.type === "PDF_DOCUMENT" && globalThis.YanjiReader) { respond({ok:true,data:YanjiReader.document()}); return; }
    if (message.type === "PDF_DOCUMENT") { YanjiPDFDocument.prepare().then(data=>respond({ok:true,data}),error=>respond({ok:false,error:error.message})); return true; }
    if (message.type === "CONTEXT") {
      const reply = () => respond({ ok: true, data: { meta: metadata(), page, settings, diagnostics: { lastRestoreMS, restoreCount, renderedRanges: rendered.length, annotationBytes: new TextEncoder().encode(JSON.stringify(page.annotations)).byteLength, pageJSHeapBytes: performance.memory?.usedJSHeapSize || null } } });
      if (page) reply();
      else { initialLoad.then(reply, error => respond({ ok: false, error: error.message })); return true; }
      return;
    }
    if (message.type === "LOCATE" && globalThis.YanjiReader) { YanjiReader.prepareLocate(page.annotations.find(row=>row.id===message.id)).then(()=>respond({ok:true,data:locate(message.id)}),error=>respond({ok:false,error:error.message}));return true; }
    if (message.type === "LOCATE") { respond({ ok: true, data: locate(message.id) }); return; }
    if (message.type === "EDIT") { edit(message.id); respond({ ok: true, data: true }); return; }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.settings) {
      const previous = settings || Y.defaults;
      settings = Y.settingsWithDefaults(changes.settings.newValue);
      applyPopupSettings();
      if (JSON.stringify(previous.categories) !== JSON.stringify(settings.categories) || previous.style !== settings.style || previous.navDots !== settings.navDots) restore();
    }
    if (page && changes["page:" + page.id]) {
      const next = changes["page:" + page.id].newValue;
      if (next) acceptPage(next);
      else load().catch(report);
    }
  });
  const observer = new MutationObserver(mutations => {
    if (document.hidden || !page?.annotations.length && currentURL === location.href.split("#")[0]) return;
    if (!mutations.some(mutation => !host.contains(mutation.target) && mutation.target !== style && !style.contains(mutation.target))) return;
    clearTimeout(restoreTimer);
    restoreTimer = setTimeout(() => {
      if (currentURL !== location.href.split("#")[0]) load().catch(report);
      else restore();
    }, 500);
  });
  observer.observe(document.body, { childList: true, characterData: true, subtree: true });
  addEventListener("hashchange", () => { delete host.dataset.located; restore(); });
  addEventListener("visibilitychange", () => {
    if (document.hidden) { clearTimeout(restoreTimer); return; }
    if (currentURL !== location.href.split("#")[0]) load().catch(report);
    else restore();
  });
  addEventListener("resize", () => { clearTimeout(restoreTimer); restoreTimer = setTimeout(restore, 200); });
  const initialLoad = load();
  globalThis.YanjiPage = { metadata, ready: initialLoad, notice, hasAnnotations: () => !!page?.annotations.length };
  initialLoad.catch(report);
})();
