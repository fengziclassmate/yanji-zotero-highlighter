const Y = Yanji;
const $ = selector => document.querySelector(selector);
let settings, loadedWidth, sizesReset = false;
const send = async message => { const result = await chrome.runtime.sendMessage(message); if (!result.ok) throw new Error(result.error); return result.data; };
function status(selector, text, kind = "") { $(selector).textContent = text; $(selector).className = "status " + kind; }
const generalTabs = ["categories-tab","reading-tab","zotero-tab"];
const pendingSections = new Set();
let savingSettings = false, initialFields, loadedId = 0;
function markSection(id, dirty = true) {
  const tab = document.querySelector(`[data-tab="${id}"]`);
  if (!tab) return;
  if (dirty) pendingSections.add(id); else pendingSections.delete(id);
  tab.toggleAttribute("data-dirty",dirty);
  tab.setAttribute("aria-label",tab.textContent.trim() + (dirty ? "，未保存" : ""));
  $("#settings-revert").hidden = !generalTabs.some(name=>pendingSections.has(name));
}
function generalDirty() {
  return generalTabs.some(name => pendingSections.has(name));
}
function formSnapshot() {
  const values = {};
  for (const id of generalTabs) {
    values[id] = JSON.stringify([...document.querySelectorAll("#"+id+" :is(input,textarea,select)")]
      .filter(node=>node.id !== "pdf-auto-import")
      .map(node=>[node.closest("[data-id]")?.dataset.id,node.type === "checkbox" ? node.checked : node.value]));
  }
  return values;
}
function updateDirty() {
  if (!initialFields) return;
  const current = formSnapshot();
  for (const id of generalTabs)
    markSection(id, current[id] !== initialFields[id] || (id === "reading-tab" && sizesReset));
  status("#save-status",generalDirty() ? "未保存" : "");
}
function savedGeneral() {
  initialFields = formSnapshot();
  for (const id of generalTabs) markSection(id,false);
}
function initializeNavigation() {
  const symbols = {
    categories:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    reading:'<path d="m5 15 11-11 5 5-11 11-5-5Zm-1 5 2-3M3 21h12M9 11l5 5"/>',
    zotero:'<path d="M9 14a4 4 0 0 0 6 0l5-5a4 4 0 0 0-6-6l-2 2M15 10a4 4 0 0 0-6 0l-5 5a4 4 0 0 0 6 6l2-2"/>',
    journals:'<path d="M5 3h14v18H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm-2 16a2 2 0 0 1 2-2h14M8 8h7m-7 4h4"/>',
    translation:'<path d="M2 5h12M8 2v3m3 0c-.6 6-4 9-9 11m3-8c1 3 3 5 6 6m0 8 5-13 5 13m-8-4h6"/>',
    sharing:'<path d="M4 14v6h16v-6M12 16V3m-5 5 5-5 5 5"/>'
  };
  const tabs = [...document.querySelectorAll("[data-tab]")];
  for (const [i,tab] of tabs.entries()) {
    const id = tab.dataset.tab;
    tab.setAttribute("aria-controls",id);
    tab.insertAdjacentHTML("afterbegin",`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${symbols[id.slice(0,-4)]}</svg>`);
    tab.addEventListener("keydown",event=>{
      const step = {ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[event.key];
      if (!step && event.key!=="Home" && event.key!=="End") return;
      event.preventDefault();
      const next = event.key==="Home" ? 0 : event.key==="End" ? tabs.length-1 : (i + step + tabs.length) % tabs.length;
      tabs[next].focus(); tabs[next].click();
    });
  }
}
initializeNavigation();
addEventListener("keydown",event=>{
  if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.isComposing || event.key.toLowerCase() !== "s") return;
  const current = $("[data-tab][aria-current]")?.dataset.tab;
  if (current === "sharing-tab") return;
  event.preventDefault();
  if (event.repeat) return;
  if (current === "journals-tab") $("#journal-save").click();
  else if (current === "translation-tab") $("#translation-form button[type=submit]").click();
  else $("#settings-save").click();
});
addEventListener("beforeunload",event=>{
  if (!pendingSections.size) return;
  event.preventDefault(); event.returnValue = true;
});
function showInvalid(input,message) {
  const section = input.closest(".tab-panel");
  if (!section) return;
  history.replaceState(null,"","#"+section.id.replace(/-tab$/,""));
  switchTab(section.id);
  const parent = input.closest("details");
  if (parent) parent.open = true;
  status("#save-status",message || input.validationMessage,"error");
  input.focus();
  input.scrollIntoView({block:"center"});
}
function setCategoryLabels() {
  for (const [i,row] of [...document.querySelectorAll("#categories .category-row")].entries()) {
    const value = row.querySelector(".name").value.trim() || "未命名分类";
    const option = $("#defaultCategory").options[i];
    if (option && option.textContent !== value) option.textContent = value;
    row.querySelector('input[type="color"]').setAttribute("aria-label",value+" 颜色");
    row.querySelector(".name").setAttribute("aria-label","第 "+(i+1)+" 个分类名称");
    row.querySelector(".meaning").setAttribute("aria-label",value+" 分类含义");
    for (const button of row.querySelectorAll("[data-do]")) {
      button.setAttribute("aria-label",button.title + " " + value);
    }
  }
  const total = $("#defaultCategory").options.length;
  $("#category-total").textContent = String(total);
  $("#add-category").disabled = total >= 30;
}
function previewToolbar() {
  const host = $("#toolbar-sample");
  if (!settings || !host || $("#reading-tab").hidden) return;
  const width = Math.max(220,Math.min(800,Number($("#toolbarWidth").value)||340));
  const expanded = $("#toolbarExpanded").checked;
  const rows = [...document.querySelectorAll("#categories .category-row")];
  const visible = expanded ? rows : rows.slice(0,Number($("#quickCount").value));
  const buttons = visible.map(row=>{
    const name = row.querySelector(".name").value.trim();
    const color = row.querySelector('[type="color"]').value;
    return `<span><i style="background:${color}"></i>${Y.escape(name || "未命名分类")}</span>`;
  }).join("");
  host.innerHTML = `<div class="sample-actions">${Y.icon("comment")}${Y.icon("copy")}${Y.icon("close")}</div>`+buttons+(visible.length<rows.length ? Y.icon("more") : "");
  host.style.width = width + "px";
  host.style.setProperty("--sample-opacity", Number($("#toolbarOpacity").value)/100);
  host.style.setProperty("--sample-height", $("#buttonSize").value+"px");
  $("#toolbar-sample-size").textContent = width+" px";
}

function readRows() {
  settings.categories = [...document.querySelectorAll(".category-row[data-id]")].map(row => ({ id: row.dataset.id, color: row.querySelector('[type="color"]').value, name: row.querySelector(".name").value.trim(), meaning: row.querySelector(".meaning").value.trim() }));
}
function paintCategories() {
  $("#categories").innerHTML = settings.categories.map((row, index) => `<div class="category-row" data-id="${row.id}"><input type="color" value="${row.color}" aria-label="${Y.escape(row.name)} 颜色"><input class="name" value="${Y.escape(row.name)}" aria-label="分类名称" maxlength="60" required><input class="meaning" value="${Y.escape(row.meaning)}" placeholder="添加含义…" aria-label="分类含义" maxlength="500"><div class="category-tools"><button class="icon" type="button" data-do="up" title="上移" aria-label="上移 ${Y.escape(row.name)}" ${index === 0 ? "disabled" : ""}>${Y.icon("up")}</button><button class="icon" type="button" data-do="down" title="下移" aria-label="下移 ${Y.escape(row.name)}" ${index === settings.categories.length - 1 ? "disabled" : ""}>${Y.icon("down")}</button><button class="icon" type="button" data-do="delete" title="删除分类" aria-label="删除 ${Y.escape(row.name)}">${Y.icon("trash")}</button></div></div>`).join("");
  const selected = $("#defaultCategory").value || settings.defaultCategory;
  $("#defaultCategory").innerHTML = settings.categories.map(row => `<option value="${row.id}">${Y.escape(row.name)}</option>`).join("");
  $("#defaultCategory").value = settings.categories.some(row => row.id === selected) ? selected : settings.categories[0]?.id;
  setCategoryLabels();
  updateStylePreview();
}
function paintPaperStates(){
  for(const key of Y.paperDimensions)$('#paper-'+key).value=settings.paperStates[key].map(row=>(row.code||'-')+'='+row.label).join('\n');
}
function readPaperStates(){
  const config={};
  for(const key of Y.paperDimensions)config[key]=$('#paper-'+key).value.split(/\r?\n/).filter(line=>line.trim()).map(line=>{
    const at=line.indexOf('=');if(at<1)throw Error('文献状态请按“代码=含义”逐行填写。');
    const code=line.slice(0,at).trim().normalize('NFKC');return{code:code==='-'?'':code,label:line.slice(at+1).trim()};
  });
  settings.paperStates=Y.validatePaperStates(config);
}
async function load() {
  const run = ++loadedId;
  const [loaded,importState] = await Promise.all([send({type:"SETTINGS_GET"}),chrome.storage.local.get("pdfAutoImport")]);
  if (run !== loadedId) return;
  settings = loaded;
  $("#pdf-auto-import").checked=importState.pdfAutoImport===true;
  loadedWidth = settings.toolbarWidth;
  sizesReset = false;
  paintCategories();
  paintPaperStates();
  for (const key of ["defaultCategory", "quickCount", "style", "noteTitle", "buttonSize", "toolbarWidth", "annotationLines"]) $("#" + key).value = settings[key];
  $("#toolbarOpacity").value = Math.round(settings.toolbarOpacity * 100);
  for (const key of ["navDots", "badge", "continuous", "shortcuts", "toolbarExpanded", "autoSyncOnOpen"]) $("#" + key).checked = settings[key];
  updateOutputs();
  updateStylePreview();
  savedGeneral();
  status("#save-status","");
}
$("#categories").addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  readRows();
  const index = settings.categories.findIndex(row => row.id === button.closest(".category-row").dataset.id);
  if (button.dataset.do === "delete") {
    if (settings.categories.length === 1) return status("#save-status", "请至少保留一个分类。", "error");
    settings.categories.splice(index, 1);
  } else {
    const target = index + (button.dataset.do === "up" ? -1 : 1);
    [settings.categories[index], settings.categories[target]] = [settings.categories[target], settings.categories[index]];
  }
  paintCategories();
  updateDirty();
  const target = $("#categories").children[Math.min(index + (button.dataset.do === "up" ? -1 : button.dataset.do === "down" ? 1 : 0),settings.categories.length-1)];
  (target?.querySelector('[data-do="'+button.dataset.do+'"]:enabled') || target?.querySelector(".name"))?.focus();
});
$("#add-category").onclick = () => { readRows(); settings.categories.push({ id: "category-" + crypto.randomUUID().slice(0, 8), name: "新分类", color: Y.uiColors["--disabled"], meaning: "" });
  paintCategories();
  updateDirty();
  const name = $("#categories .category-row:last-child .name");
  name.focus(); name.select(); name.scrollIntoView({block:"center"});
};
$("#settings-revert").onclick = async () => {
  if (!generalDirty() || savingSettings) return;
  try { await load(); status("#save-status","已还原到上次保存的设置"); }
  catch(error) { status("#save-status",error.message,"error"); }
};
$("#settings-form").onsubmit = async event => {
  event.preventDefault();
  if (!settings || savingSettings) return;
  const form = event.currentTarget;
  const blank = [...form.querySelectorAll(".name,#noteTitle")].find(node=>!node.value.trim());
  const invalid = blank || form.querySelector(":invalid");
  if (invalid) {
    showInvalid(invalid,blank ? (blank.id==="noteTitle" ? "请填写笔记标题。" : "请填写分类名称。") : invalid.validationMessage);
    return;
  }
  readRows();
  try { readPaperStates(); }
  catch(error) {
    const bad = Y.paperDimensions.map(key=>$("#paper-"+key)).find(node=>node.value.split(/\r?\n/).some(line=>line.trim() && line.indexOf("=")<1));
    showInvalid(bad || $("#paper-importance"),error.message);
    return;
  }
  savingSettings = true;
  $("#settings-save").disabled = true;
  form.setAttribute("aria-busy","true");
  for (const section of form.querySelectorAll(".tab-panel")) section.inert = true;
  try {
    for (const key of ["defaultCategory", "style", "noteTitle"]) settings[key] = $("#" + key).value;
    settings.quickCount = Number($("#quickCount").value);
    settings.annotationLines = Number($("#annotationLines").value);
    if (!sizesReset) {
      const current = await send({ type: "SETTINGS_GET" });
      for (const key of ["toolbarHeight", "editorWidth", "editorHeight"]) settings[key] = current[key];
      if (Number($("#toolbarWidth").value) === loadedWidth) $("#toolbarWidth").value = current.toolbarWidth;
    }
    for (const key of ["buttonSize", "toolbarWidth"]) settings[key] = Number($("#" + key).value);
    settings.toolbarOpacity = Number($("#toolbarOpacity").value) / 100;
    for (const key of ["navDots", "badge", "continuous", "shortcuts", "toolbarExpanded", "autoSyncOnOpen"]) settings[key] = $("#" + key).checked;
    settings = await send({ type: "SETTINGS_SAVE", settings });
    loadedWidth = settings.toolbarWidth;
    sizesReset = false;
    updateStylePreview();
    savedGeneral();
    status("#save-status", "已保存", "success");
  } catch (error) {
    status("#save-status", error.message, "error");
  } finally {
    savingSettings = false;
    $("#settings-save").disabled = false;
    form.removeAttribute("aria-busy");
    for (const section of form.querySelectorAll(".tab-panel")) section.inert = false;
  }
};
function download(text, filename, type) {
  const url = URL.createObjectURL(text instanceof Blob ? text : new Blob([text], { type }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
$("#export-backup").onclick = async () => {
  $("#export-backup").disabled = true;
  try { const blob = await YanjiFiles.exportFile("json", (done, total) => status("#backup-status", `导出 ${done} / ${total} 篇`)); download(blob, `研迹备份-${new Date().toISOString().slice(0, 10)}.json`); status("#backup-status", "完整备份已导出", "success"); }
  catch (error) { status("#backup-status", error.message, "error"); }
  finally { $("#export-backup").disabled = false; }
};
$("#import-backup").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const backup = JSON.parse(await file.text());
    const count = await YanjiFiles.restore(backup, (done, total) => status("#backup-status", `导入 ${done} / ${total} 篇`));
    await load();
    status("#backup-status", `已合并 ${count} 篇文章。刷新对应网页即可恢复标注。`, "success");
  } catch (error) { status("#backup-status", "导入失败：" + error.message, "error"); }
  event.target.value = "";
};
for (const name of ["backup", "config"]) document.querySelector(`label[for="import-${name}"]`).onkeydown = event => { if (["Enter", " "].includes(event.key)) { event.preventDefault(); $("#import-" + name).click(); } };
$("#export-markdown").onclick = async () => {
  $("#export-markdown").disabled = true;
  try { const blob = await YanjiFiles.exportFile("markdown", (done, total) => status("#backup-status", `导出 ${done} / ${total} 篇`)); download(blob, "研迹摘录.md"); status("#backup-status", "已按分类导出 Markdown 列表。", "success"); }
  catch (error) { status("#backup-status", error.message, "error"); }
  finally { $("#export-markdown").disabled = false; }
};
async function initializeOptions() {
  const form = $("#settings-form");
  form.inert = true;
  try { await load(); }
  catch (error) {
    status("#save-status","偏好读取失败，请重新打开设置。"+error.message,"error");
    return;
  } finally {
    form.inert = false;
    if (!settings) form.querySelectorAll("input,select,button,textarea").forEach(n=>n.disabled=true);
  }
}
initializeOptions();
function updateOutputs() { $("#opacity-value").textContent = $("#toolbarOpacity").value + "%"; $("#size-value").textContent = $("#buttonSize").value + " px"; $("#quickCount").disabled = $("#toolbarExpanded").checked; }
$("#toolbarOpacity").oninput = updateOutputs;
$("#buttonSize").oninput = updateOutputs;
$("#toolbarExpanded").onchange = updateOutputs;
$("#reset-size").onclick = () => { sizesReset = true; for (const key of ["toolbarWidth", "toolbarHeight", "editorWidth", "editorHeight"]) settings[key] = Y.defaults[key]; $("#toolbarWidth").value = settings.toolbarWidth; updateDirty(); previewToolbar(); status("#save-status", "尺寸已重置，请保存。"); };
$("#settings-form").addEventListener("input", event => {
  if (event.target.id==="pdf-auto-import") return;
  if (event.target.classList.contains("name")) setCategoryLabels();
  updateDirty();
  updateStylePreview();
});
function updateStylePreview() {
  const color = document.querySelector(`.category-row[data-id="${$("#defaultCategory").value}"] input[type="color"]`).value;
  const style = $("#style").value;
  const sample = $("#style-preview");
  sample.style.backgroundColor = style === "underline" ? "transparent" : color + "55";
  sample.style.textDecorationLine = style === "highlight" ? "none" : "underline";
  sample.style.textDecorationColor = color;
  previewToolbar();
}
$("#style").onchange = updateStylePreview;
$("#defaultCategory").onchange = updateStylePreview;
function switchTab(id) {
  for (const panel of document.querySelectorAll(".tab-panel")) panel.hidden = panel.id !== id;
  for (const button of document.querySelectorAll("[data-tab]")) { if (button.dataset.tab === id) button.setAttribute("aria-current", "page"); else button.removeAttribute("aria-current"); }
  $("#settings-form>.savebar").hidden = !generalTabs.includes(id);
  $("#settings-form").hidden = !generalTabs.includes(id);
  previewToolbar();
}
document.querySelector(".settings-tabs").onclick = event => { const id = event.target.closest("button")?.dataset.tab; if (id) location.hash = id.replace(/-tab$/, ""); };
function navigateSettings() {
  const sections = { categories: "categories-tab", reading: "reading-tab", zotero: "zotero-tab", journals: "journals-tab", translation: "translation-tab", sharing: "sharing-tab", backup: "sharing-tab" };
  switchTab(sections[location.hash.slice(1)] || "categories-tab");
  if (location.hash === "#backup") $("#backup").open = true;
  window.scrollTo(0,0);
}
addEventListener("hashchange", navigateSettings);
navigateSettings();
$("#export-config").onclick = async () => {
  try { const config = await send({ type: "CONFIG_EXPORT" }); download(JSON.stringify(config, null, 2), "研迹课题组配置.json", "application/json"); status("#config-status", "已导出已保存的偏好，不含标注、文献关联或授权。", "success"); }
  catch (error) { status("#config-status", error.message, "error"); }
};
$("#import-config").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  try { await send({ type: "CONFIG_IMPORT", config: JSON.parse(await file.text()) }); await load(); status("#config-status", "配置已应用", "success"); }
  catch (error) { status("#config-status", "导入失败：" + error.message, "error"); }
  event.target.value = "";
};

$(".version").textContent = "v" + chrome.runtime.getManifest().version;

$("#pdf-auto-import").onchange = async event=>{
  const input = event.target;
  input.disabled = true;
  try {
    await chrome.storage.local.set({pdfAutoImport:input.checked});
    if (!generalDirty()) status("#save-status","自动入库设置已保存","success");
  } catch(error) { input.checked = !input.checked; status("#save-status",error.message,"error"); }
  finally { input.disabled=false; }
};
chrome.storage.onChanged.addListener((changes,area)=>{if(area==="local"&&changes.pdfAutoImport)$("#pdf-auto-import").checked=changes.pdfAutoImport.newValue===true;});
