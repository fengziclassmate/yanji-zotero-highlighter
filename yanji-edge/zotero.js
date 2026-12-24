(() => {
  const base = "http://127.0.0.1:23119/api/";
  const library = "users/0";
  const tag = "研迹网页标注";
  let connection;
  async function request(path, options = {}) {
    let response;
    try {
      response = await fetch(base + path, { ...options, headers: { "Zotero-API-Version": "3", "Zotero-Allowed-Request": "true", ...options.headers }, signal: AbortSignal.timeout(options.timeout || (options.authorizing ? 120000 : 20000)) });
    } catch (error) {
      if (!options.authorizing) {
        let alive = false;
        try {
          const ping = await fetch(new URL("../connector/ping", base), { headers: { "Zotero-Allowed-Request": "true" }, signal: AbortSignal.timeout(1500) });
          alive = ping.ok && (await ping.text()).includes("Zotero is running");
        } catch (pingError) { error.pingCause = pingError; }
        if (alive) throw Object.assign(new Error("Zotero 正在运行，但本机 API 未及时响应。请等待文献库加载完成后，点击检查连接重试。", { cause: error }), { code: "API_NOT_READY" });
      }
      throw Object.assign(new Error(options.authorizing ? "Zotero 授权未完成。请在 Zotero 窗口确认后重试。" : "无法连接 Zotero 本机服务。请打开 Zotero 10，并检查高级设置中的本机通信选项。", { cause: error }), { code: "OFFLINE" });
    }
    if (response.status === 503) throw Object.assign(new Error("Zotero 正在启动，本机 API 尚未就绪。请稍后点击检查连接重试。"), { code: "API_NOT_READY" });
    const body = await response.text();
    const data = body && /^[\[{]/.test(body.trim()) ? JSON.parse(body) : body;
    return { response, data };
  }
  async function connect() {
    if (!(await chrome.permissions.contains({origins:chrome.runtime.getManifest().host_permissions}))) throw Object.assign(new Error("Edge 尚未允许访问本机 Zotero。请点击侧栏 Zotero 右侧的‘检查连接’并允许访问。"),{code:"HOST_PERMISSION_REQUIRED"});
    const savedState=await chrome.storage.local.get(["zoteroAuth","zoteroBridgeExpected"]);
    const health=await request("../yanji/health",{timeout:4000});
    let serverID;
    if(health.response.ok&&health.data?.ready===true&&health.data.serverID){
      serverID=health.data.serverID;
      if(!savedState.zoteroBridgeExpected)await chrome.storage.local.set({zoteroBridgeExpected:true});
    }else{
      if(savedState.zoteroBridgeExpected||health.response.status!==404)throw Object.assign(new Error("研迹 Zotero 配套插件尚未就绪，请等待 Zotero 加载完成并确认配套插件已启用后重试。"),{code:"API_NOT_READY"});
      // Notes-only installations without the companion keep the standard local API handshake.
      const result=await request("",{timeout:4000});
      if(!result.response.ok)throw new Error(`Zotero 本地接口返回 ${result.response.status}。请检查本地通信设置。`);
      serverID=result.response.headers.get("Zotero-Server-ID");
      if(!serverID)throw new Error("本地接口没有提供 Zotero 10 的实例标识，请确认 Zotero 版本。");
    }
    const saved=savedState.zoteroAuth;
    connection = { serverID, key: saved?.serverID === serverID ? saved.key : null, remember: saved?.serverID === serverID };
    return { serverID };
  }
  async function read(path, allow404 = false) {
    const { response, data } = await request(path);
    if (allow404 && response.status === 404) return null;
    if (!response.ok) throw new Error(`读取 Zotero 失败（${response.status}）：${typeof data === "string" ? data.slice(0, 180) : JSON.stringify(data)}`);
    return data;
  }
  async function authorize() {
    const { response, data } = await request("local/authorize", { method: "POST", authorizing: true, headers: { "Content-Type": "application/json", "Zotero-Server-ID": connection.serverID }, body: JSON.stringify({ appName: "研迹 · 网页标注" }) });
    if (!response.ok) throw new Error(response.status === 403 ? "你未允许研迹写入 Zotero，标注仍保存在浏览器中。" : `Zotero 授权失败（${response.status}）。`);
    connection.key = data.key;
    connection.remember = data.remember;
    if (data.remember) await chrome.storage.local.set({ zoteroAuth: { serverID: connection.serverID, key: data.key } });
  }
  async function write(path, method, body, headers = {}, interactive = true, timeout) {
    const requireAuthorization = async () => {
      if (!interactive) throw Object.assign(new Error("已关联，点击更新笔记以授权写入。"), { code: "AUTH_REQUIRED" });
      await authorize();
    };
    if (!connection.key) await requireAuthorization();
    const send = () => request(path, { method, headers: { "Content-Type": "application/json", "Zotero-Server-ID": connection.serverID, "Zotero-API-Key": connection.key, ...headers }, body: JSON.stringify(body), timeout });
    let result = await send();
    if (result.response.status === 401) {
      await chrome.storage.local.remove("zoteroAuth");
      connection.key = null;
      await requireAuthorization();
      result = await send();
    }
    if (!connection.remember) connection.key = null;
    if (!result.response.ok) {
      if (result.response.status === 404 && path.includes("yanji/pdf/files")) throw new Error("请将 Zotero 中的研迹配套插件升级至 0.2.0，再保存 PDF。");
      if(path.includes("yanji/pdf/files")&&result.data?.error)throw Object.assign(new Error("保存 PDF 失败："+result.data.error.slice(0,220)),{code:result.data.code||"PDF_SAVE_ERROR"});
      if(path.includes("yanji/library-tools")&&result.data?.error)throw Object.assign(new Error(result.data.error.slice(0,500)),{code:result.data.code||"LIBRARY_TOOLS_ERROR"});
      const error = new Error(result.response.status === 412 ? "写入前笔记已被修改，已停止覆盖。请刷新后重试。" : `写入 Zotero 失败（${result.response.status}）：${(result.data?.error || JSON.stringify(result.data)).slice(0, 220)}`);
      error.code = result.response.status === 412 ? "CONFLICT" : "API_ERROR";
      throw error;
    }
    if (result.data?.failed && Object.keys(result.data.failed).length) {
      console.error("Zotero 写入失败",result.data.failed);
      const failure=Object.values(result.data.failed)[0];
      throw new Error(/Invalid annotation color/i.test(failure.message)?"标注颜色未被 Zotero 接受，请更新研迹后重试。":`Zotero 未保存：${failure.message}`);
    }
    return result.data;
  }
  const candidates = (items, exactDOI) => {
    const rows = items.filter(item => !["attachment", "note", "annotation"].includes(item.data.itemType) && !item.data.deleted);
    return rows.map(item => ({ key: item.key, title: item.data.title, doi: item.data.DOI || "", date: item.data.date || "", authors: (item.data.creators || []).map(author => author.lastName || author.name).filter(Boolean).slice(0, 3).join("、"), exact: !!exactDOI && Yanji.doi(item.data.DOI) === Yanji.doi(exactDOI) })).sort((a, b) => Number(b.exact) - Number(a.exact));
  };
  const search = async (query, exactDOI = "") => candidates(await read(`${library}/items/top?format=json&limit=100&qmode=everything&q=${encodeURIComponent(query)}`), exactDOI);
  async function findExact(query, filter) {
    const found = new Map();
    for (let start = 0; ; start += 100) {
      const items = await read(`${library}/items/top?format=json&limit=100&start=${start}&qmode=everything&q=${encodeURIComponent(query)}`);
      for (const row of filter(items)) found.set(row.key, row);
      if (items.length < 100) break;
    }
    return [...found.values()];
  }
  const findDOI = doi => findExact(Yanji.doi(doi), items => candidates(items, doi).filter(row => row.exact));
  const isArxivArchive = value => /^arxiv$/i.test(String(value || "").trim());
  function findArxiv(value) {
    const identifier = Yanji.arxivID(value);
    if (!identifier) return [];
    return findExact(identifier, items => candidates(items.filter(({ data }) => {
      const archiveID = String(data.archiveID || "").trim();
      const extra = [...String(data.extra || "").matchAll(/^\s*(?:archive\s+id\s*:\s*arxiv\s*:\s*|arxiv(?:\s+id)?\s*:\s*|doi\s*:\s*(?=(?:https?:\/\/(?:dx\.)?doi\.org\/)?10\.48550\/arxiv\.))([^\s]+)(?:\s+\[[^\r\n\]]+\])?\s*$/gim)].map(match => match[1]);
      const archiveIDTrusted = /^arxiv\s*:/i.test(archiveID) || isArxivArchive(data.archive) || isArxivArchive(data.repository);
      const identifiers = new Set([data.DOI, data.url, archiveIDTrusted ? archiveID : "", ...extra].map(Yanji.arxivID).filter(Boolean));
      return identifiers.size === 1 && identifiers.has(identifier);
    })));
  }
  async function locatePDF(data) {
    const {response,data:result} = await request("../yanji/pdf/locate",{method:"POST",timeout:120000,headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
    if(response.status===404) throw new Error("请先在 Zotero 10 中安装并启用‘研迹 · PDF 句对定位’配套插件。");
    if(!response.ok) throw new Error(result.error || `PDF 定位失败（${response.status}）。`);
    return result;
  }
  globalThis.YanjiZotero = { connect, read, write, search, findDOI, findArxiv, locatePDF, library, tag, get connection() { return connection; } };
})();
