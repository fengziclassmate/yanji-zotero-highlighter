(() => {
  const node = id => document.getElementById(id);
  const form = node("translation-form");
  const scopes = {
    titleEnabled:"translation-title", enabled:"translation-enabled",
    recommendedEnabled:"translation-recommended", citedByEnabled:"translation-citedBy"
  };
  const send = async message => {
    const result = await chrome.runtime.sendMessage(message);
    if (!result?.ok) throw Error(result?.error || "翻译服务暂时未响应。");
    return result.data;
  };
  let config, providers, selected, busy = false;
  function status(text, kind = "") {
    node("translation-status").textContent = text;
    node("translation-status").className = "status " + kind;
  }
  function remember() {
    if (!["niutrans","googlecloud","azure"].includes(selected)) return;
    config.credentials[selected] = {key:node("translation-key").value.trim(),
      ...(selected==="azure" ? {region:node("translation-region").value.trim().toLowerCase()} : {})};
  }
  function paint() {
    selected = node("translation-provider").value;
    const needsKey = !["google","edge"].includes(selected);
    node("translation-key-field").hidden = !needsKey;
    node("translation-key").value = config.credentials[selected]?.key || "";
    node("translation-region-field").hidden = selected !== "azure";
    node("translation-region").value = config.credentials[selected]?.region || "";
    node("translation-hint").textContent = needsKey
      ? (selected==="azure" ? "支持 Azure 免费层。" : "") + "密钥仅保存在本机，不随备份和共享配置导出。"
      : "免密钥网页服务可能限流或暂时不可用。";
  }
  function busyState(value) {
    busy = value;
    form.setAttribute("aria-busy",String(value));
    for (const field of form.querySelectorAll("button,input,select")) field.disabled = value;
  }
  async function submit(test) {
    if (busy || !config) return;
    remember();
    const draft = structuredClone(config);
    draft.provider = selected;
    for (const [field,id] of Object.entries(scopes)) draft[field] = node(id).checked;
    const enabled = Object.keys(scopes).some(key=>draft[key]);
    if ((test || enabled) && !["google","edge"].includes(selected) && !draft.credentials[selected]?.key) {
      status("请填写 API Key。","error");
      node("translation-key").focus();
      return;
    }
    busyState(true);
    try {
      if (test || enabled || draft.credentials[selected]?.key) {
        const allowed = await chrome.permissions.request({origins:[providers[selected].origin]});
        if (!allowed) throw Error("需要允许访问所选翻译服务。");
      }
      if (test) {
        status("正在测试…");
        const text = await send({type:"REF_TEST",config:draft});
        status("测试成功 · "+text,"success");
      } else {
        await send({type:"REF_SETTINGS_SAVE",config:draft});
        config = draft;
        markSection("translation-tab",false);
        status("已保存","success");
      }
    } catch(error) {
      status(error.message,"error");
    } finally {
      busyState(false);
    }
  }
  node("translation-provider").onchange = () => { remember(); paint(); };
  form.addEventListener("input",()=>{
    markSection("translation-tab");
    status("未保存");
  });
  form.onsubmit = event => {event.preventDefault();submit(false);};
  node("translation-test").onclick = () => submit(true);
  chrome.storage.onChanged.addListener((changes,area)=>{
    const next = changes.referenceTranslation?.newValue;
    if (area !== "local" || !next || !config || busy) return;
    for (const [field,id] of Object.entries(scopes)) {
      if (node(id).checked === !!config[field]) node(id).checked = !!next[field];
      config[field] = !!next[field];
    }
    if (!pendingSections.has("translation-tab")) {
      config = next;
      node("translation-provider").value = config.provider;
      paint();
    }
  });
  busyState(true);
  send({type:"REF_SETTINGS_GET"}).then(result=>{
    config = result.config;
    providers = result.providers;
    node("translation-provider").replaceChildren(...Object.entries(providers).map(([id,value])=>new Option(value.name,id)));
    node("translation-provider").value = config.provider;
    for (const [field,id] of Object.entries(scopes)) node(id).checked = !!config[field];
    paint(); busyState(false);
  }).catch(error=>status(error.message,"error"));
})();
