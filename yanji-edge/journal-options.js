(() => {
  const $ = id => document.getElementById(id), Y = Yanji, size = 20;
  let state, offset = 0, dirty = false, busy = false, timer, removed;
  const send = async message => {
    const r = await chrome.runtime.sendMessage(message);
    if (!r?.ok) throw Error(r?.error || "期刊偏好没有响应，请重试。");
    return r.data;
  };
  function report(text,kind = "") {
    const node = $("journal-status");
    node.textContent = text;
    node.className = "status "+kind;
  }
  function modified(flag) {
    dirty = flag;
    if (!dirty) removed = undefined;
    markSection("journals-tab",flag);
    $("journal-undo").hidden = !removed;
    $("journal-reset").hidden = !dirty;
  }
  function setBusy(value) {
    busy = value;
    for (const id of ["journal-scan","journal-add","journal-save","journal-undo","journal-reset"])
      $(id).disabled = value || (!state && id !== "journal-reset");
    $("journal-rows").inert = value;
    $("journal-rows").setAttribute("aria-busy",String(value));
  }
  function filtered() {
    const terms = Y.searchTerms($("journal-search").value);
    const filter = $("journal-filter").value, publisher = $("journal-publisher").value;
    return state.rows.filter(row=>{
      if (publisher && row.publisher !== publisher) return false;
      const type = !row.enabled ? "disabled" : row.verified ? "verified" : "pending";
      if (filter !== "all" && type !== filter) return false;
      return !terms.length || Y.matchesTerms(Y.searchText([row.journal,...row.aliases,row.abbreviation,row.folder].join(" ")),terms);
    });
  }
  function render() {
    if (!state) return;
    clearTimeout(timer);
    $("journal-root").textContent = state.root || "从文献库补充后显示目录";
    const selected = $("journal-publisher").value;
    const publishers = [...new Set(state.rows.map(r=>r.publisher).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"zh-CN"));
    $("journal-publisher").innerHTML = '<option value="">全部目录</option>' +
      publishers.map(p=>`<option ${p===selected?"selected":""}>${Y.escape(p)}</option>`).join("");
    const rows = filtered();
    offset = Math.max(0,Math.min(offset,Math.max(0,Math.floor((rows.length-1)/size)*size)));
    const visible = rows.slice(offset,offset+size);
    const folders = new Set([...(state.folders || []), ...state.rows.map(r=>r.folder),""]);
    const options = [...folders].map(path=>`<option value="${Y.escape(path)}">${Y.escape(path || "文献库根目录")}</option>`).join("");
    $("journal-count").textContent = `${rows.length} 项 / 共 ${state.rows.length} 项`;
    const body = $("journal-rows");
    body.innerHTML = visible.map(r=>`<tr data-id="${Y.escape(r.id)}" class="${r.enabled?"":"journal-disabled"}">
      <td data-label="期刊名称 / 别名">
        <input data-field="names" aria-label="${Y.escape(r.abbreviation)} 期刊名称和别名" value="${Y.escape([r.journal,...r.aliases].filter(Boolean).join("; "))}" placeholder="待补全期刊名称" maxlength="5000" title="${Y.escape(r.journal || r.folder)}">
        ${r.ambiguous ? '<span class="journal-hint">刊名存在多个候选，待核对</span>' : r.evidence === "folder-name" ? '<span class="journal-hint">目录名称，待核对</span>' : ""}
        <span class="journal-row-error status error" role="status"></span>
      </td>
      <td data-label="简称"><input data-field="abbreviation" aria-label="${Y.escape(r.folder)} 简称" value="${Y.escape(r.abbreviation)}" maxlength="100" spellcheck="false"></td>
      <td data-label="保存目录"><select data-field="folder" aria-label="${Y.escape(r.abbreviation)} 保存目录">${options}</select></td>
      <td class="journal-checks" data-label="核对">
        <label class="check"><input type="checkbox" data-field="verified" ${r.verified?"checked":""}>已核对</label>
        <label class="check"><input type="checkbox" data-field="enabled" ${r.enabled?"checked":""}>启用</label>
        <button type="button" class="icon danger" data-delete title="移除这条偏好，不删除文献目录" aria-label="移除 ${Y.escape(r.abbreviation)} 偏好">${Y.icon("trash")}</button>
      </td></tr>`).join("") || '<tr><td colspan="4" class="muted">暂无匹配项</td></tr>';
    body.querySelectorAll("select").forEach((select,i)=>{select.value=visible[i].folder;});
    $("journal-page").textContent = `${Math.floor(offset/size)+1} / ${Math.max(1,Math.ceil(rows.length/size))}`;
    $("journal-prev").disabled = offset === 0;
    $("journal-next").disabled = offset+size >= rows.length;
  }
  function reveal(index,field="names") {
    $("journal-search").value = "";
    $("journal-filter").value = "all";
    $("journal-publisher").value = "";
    offset = Math.floor(index/size)*size;
    render();
    const tr = $("journal-rows").rows[index - offset];
    const node = tr?.querySelector(`[data-field="${field}"]`);
    node?.focus(); node?.scrollIntoView({block:"center"});
    return node;
  }
  async function load(reset = false) {
    if (location.hash !== "#journals" || busy || (state && !reset)) return;
    setBusy(true);
    try {
      state = await send({type:"JOURNAL_GET"});
      modified(false); render(); report("");
    } catch(error) {
      report(error.message,"error");
      $("journal-reset").hidden = false;
    } finally { setBusy(false); }
  }
  for (const id of ["journal-search","journal-filter","journal-publisher"]) {
    $(id).addEventListener(id==="journal-search" ? "input" : "change",event=>{
      if (event.isComposing) return;
      offset = 0;
      clearTimeout(timer);
      if (id==="journal-search" && state?.rows.length>100) timer = setTimeout(render,120);
      else render();
    });
  }
  function turn(direction) {
    offset += direction * size;
    render();
    $("journal-search").scrollIntoView({block:"start"});
    $("journal-rows").querySelector("input")?.focus({preventScroll:true});
  }
  $("journal-prev").onclick = () => turn(-1);
  $("journal-next").onclick = () => turn(1);
  $("journal-rows").addEventListener("input",event=>{
    const node = event.target, tr = node.closest("tr[data-id]"), field = node.dataset.field;
    if (!tr || !field) return;
    const row = state.rows.find(r=>r.id===tr.dataset.id);
    if (field==="names") {
      const names = node.value.split(/[;；]/).map(s=>s.trim()).filter(Boolean);
      row.journal = names[0] || ""; row.aliases = names.slice(1);
    } else row[field] = node.type==="checkbox" ? node.checked : node.value;
    if (field==="folder") {
      row.publisher = row.folder.split("/")[0].replace(/^\d+[-_ ]*/,"");
      row.kind = /^(?:surveys?|reviews?|综述)$/i.test(row.publisher) ? "review" :
        /^(?:datasource|datasets?|数据集|数据源)$/i.test(row.publisher) ? "dataset" : "research";
    }
    if (field==="enabled") tr.classList.toggle("journal-disabled",!row.enabled);
    node.removeAttribute("aria-invalid");
    row.manual = true; modified(true); report("未保存");
  });
  $("journal-rows").addEventListener("focusout",event=>{
    const tr = event.target.closest("tr[data-id]");
    if (!tr?.isConnected || !state) return;
    const row = state.rows.find(r=>r.id===tr.dataset.id);
    if (!row) return;
    const error = tr.querySelector(".journal-row-error");
    try { YanjiJournals.validate({...state,rows:[row]}); error.textContent = ""; }
    catch(e) { error.textContent=e.message.replace(/^第 1 行/,""); }
  });
  $("journal-rows").onclick = event=>{
    const button = event.target.closest("[data-delete]");
    if (!button) return;
    const id = button.closest("tr").dataset.id;
    const at = state.rows.findIndex(r=>r.id===id);
    if (at<0) return;
    removed = {at,row:state.rows.splice(at,1)[0]};
    modified(true); render(); report("已移除偏好，保存后生效。");
  };
  $("journal-undo").onclick = () => {
    if (!removed) return;
    const {at,row} = removed;
    state.rows.splice(at,0,row);
    removed = undefined;
    modified(true); reveal(at); report("已还原此条期刊偏好。");
  };
  $("journal-add").onclick = () => {
    if (!state || state.rows.length >= 1000) return report("期刊偏好最多 1,000 项。","error");
    state.rows.unshift({id:crypto.randomUUID(),journal:"",aliases:[],abbreviation:"新简称",folder:"",kind:"research",publisher:"",verified:false,enabled:true,manual:true});
    if (removed) removed.at++;
    modified(true); reveal(0); report("未保存");
  };
  async function persist(scan) {
    if (!state || busy) return;
    if (!scan || dirty) {
      try { YanjiJournals.validate(state); }
      catch(error) {
        const at = /^第 (\d+) 行/.exec(error.message)?.[1];
        if (at) reveal(Number(at)-1,/简称/.test(error.message)?"abbreviation":/目录/.test(error.message)?"folder":"names")?.setAttribute("aria-invalid","true");
        report(error.message,"error");
        return;
      }
    }
    setBusy(true);
    try {
      if (!scan || dirty) {
        state = await send({type:"JOURNAL_SAVE",preferences:state,expectedRevision:state.revision || ""});
        modified(false);
      }
      if (scan) {
        report("正在读取文献库目录与现有条目信息…");
        state = await send({type:"JOURNAL_SCAN"});
      }
      render();
      report(scan ? "已补充目录，保留手动设置。" : "已保存。重新打开 PDF 保存窗口后应用。","success");
    } catch(error) { report(error.message,"error"); }
    finally { setBusy(false); }
  }
  $("journal-save").onclick = () => persist(false);
  $("journal-scan").onclick = () => persist(true);
  $("journal-reset").onclick = () => load(true);
  chrome.storage.onChanged.addListener((changes,area)=>{
    const next = changes.journalPreferences?.newValue;
    if (area!=="local" || !next || dirty || busy || !state) return;
    state=next; render();
  });
  addEventListener("hashchange",()=>load());
  load();
})();
