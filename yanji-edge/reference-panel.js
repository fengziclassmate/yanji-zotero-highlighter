(() => {
  const node = id => document.getElementById(id);
  const send = async message => {
    const result = await chrome.runtime.sendMessage(message);
    if (!result.ok) throw Error(result.error);
    return result.data;
  };
  let lastReader=false;
  let state, titleKey = "", titleGeneration = 0, refreshGeneration = 0;
  const choices = [["title-enabled", "title"], ["reference-enabled", "references"], ["recommended-enabled", "recommended"], ["cited-by-enabled", "citedBy"]];
  function show(progress) {
    node("reference-status").textContent = progress.error || (progress.enabled ? `${progress.done} / ${progress.found}` : "");
    node("reference-status").className = "status " + (progress.error ? "error" : "");
  }
  function translateTitle() {
    const title = page?.title;
    const key = state?.titleEnabled && title ? page.id + "\n" + title + "\n" + state.provider : "";
    if (key === titleKey) return;
    titleKey = key;
    const generation = ++titleGeneration, output = node("translated-title");
    output.hidden = !key;
    output.className = "translated-title";
    output.textContent = key ? "翻译中…" : "";
    output.setAttribute("aria-busy", String(!!key));
    if (!key) return;
    send({ type: "REF_TRANSLATE", text: title, area: "title" }).then(text => {
      if (generation === titleGeneration) output.textContent = text;
    }).catch(error => {
      if (generation !== titleGeneration) return;
      output.textContent = error.message;
      output.classList.add("error");
    }).finally(() => { if (generation === titleGeneration) output.setAttribute("aria-busy", "false"); });
  }
  async function refresh() {
    const generation = ++refreshGeneration;
    const next = await send({ type: "REF_STATE" });
    if (generation !== refreshGeneration) return;
    if (state && state.provider !== next.provider) titleKey = "";
    state = next;
    translateTitle();
    for (const [id, area] of choices) { node(id).checked = state[Yanji.translationScopes[area]]; node(id).title = state.name; }
    let tab = await activePanelTab();
    if (generation !== refreshGeneration) return;
    const isReader=YanjiPDFDocument.readerTab(tab);
    for(const id of ["reference-enabled","recommended-enabled","cited-by-enabled"])node(id).closest("label").hidden=isReader;
    if(isReader){show({enabled:false});return;}
    if (!choices.some(([, area]) => area !== "title" && state[Yanji.translationScopes[area]])) { show({ enabled: false }); return; }
    if (!/^(https?:|file:)/.test(tab?.url || "")) return;
    if(/^https?:/.test(tab.url))tab=await YanjiPDFDocument.articleTab(tab);
    if (generation !== refreshGeneration) return;
    const result = await YanjiPDFDocument.readTab(tab.id,"REFERENCE_STATUS");
    if (generation === refreshGeneration && result?.ok) show(result.data);
  }
  const report = error => { console.error("研迹参考文献", error); node("reference-status").textContent = error.message; node("reference-status").className = "status error"; };
  node("reference-options").innerHTML = Yanji.icon("settings");
  node("reference-options").onclick = () => send({ type: "OPTIONS_OPEN", section: "translation", display: { left: screen.availLeft, top: screen.availTop, width: screen.availWidth, height: screen.availHeight } }).catch(report);
  for (const [id, area] of choices) node(id).onchange = async () => {
    const enabled = node(id).checked;
    node(id).disabled = true;
    try {
      if (enabled && !state.configured) throw Error("请先打开翻译设置，填写 API Key。");
      if (enabled && !(await chrome.permissions.request({ origins: [state.origin] }))) throw Error("需要允许访问所选翻译服务。");
      state = await send({ type: "REF_TOGGLE", enabled, area });
      translateTitle();
      if (!choices.some(([, scope]) => scope !== "title" && state[Yanji.translationScopes[scope]])) show({ enabled: false });
    } catch (error) { node(id).checked = !enabled; report(error); }
    finally { node(id).disabled = false; }
  };
  chrome.storage.onChanged.addListener((changes, area) => { if (area === "local" && changes.referenceTranslation) {
    const change = changes.referenceTranslation;
    if (change.oldValue?.provider !== change.newValue?.provider || JSON.stringify(change.oldValue?.credentials) !== JSON.stringify(change.newValue?.credentials)) titleKey = "";
    refresh().catch(report);
  } });
  if (!panelDockContext) chrome.tabs.onActivated.addListener(() => refresh().catch(report));
  chrome.runtime.onMessage.addListener((message, sender) => { if (message.type === "REF_PROGRESS" && sender.tab?.id === tabId) show(message.progress); });
  document.addEventListener("yanji-context-changed",()=>{translateTitle();const reader=document.body.classList.contains("pdf-reader-context");if(reader!==lastReader){lastReader=reader;refresh().catch(report);}});
  refresh().catch(report);
})();
