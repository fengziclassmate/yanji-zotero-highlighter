var YanjiPDFDownload = (() => {
  const prefix = "pdfDownloadJob:";
  const flights = new Map();
  const starts = new Map();
  const readerLoadTimeout = 90000;
  let dialogTail = Promise.resolve();
  let dialogCount = 0;

  function withPDFDialog(run, onQueued) {
    const queued = dialogCount++ > 0;
    // Reserve the turn before starting any asynchronous setup or moving focus.
    const notice = queued && onQueued
      ? Promise.resolve().then(onQueued).catch(error => console.error("显示 PDF 排队状态失败", error))
      : Promise.resolve();
    const task = dialogTail.then(() => notice).then(run).finally(() => { dialogCount--; });
    dialogTail = task.catch(() => {});
    return task;
  }
  const progress = (pageId,text) => chrome.storage.session.set({["pdfDownloadStart:" + pageId]:text});
  function publicReaderPDF(value) {
    if (!URL.canParse(value)) return null;
    const url = new URL(value);
    if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
    if (["arxiv.org","www.arxiv.org","export.arxiv.org"].includes(url.hostname)) {
      const arxiv = /^\/pdf\/((?:\d{4}\.\d{4,5}|[a-z][a-z0-9.-]*\/\d{7}))(v[1-9]\d*)?(?:\.pdf)?\/?$/i.exec(url.pathname);
      return arxiv ? {identity:"arxiv:"+arxiv[1].toLowerCase(),version:arxiv[2] || ""} : null;
    }
    if (url.origin === "https://openreview.net" && ["/pdf","/attachment"].includes(url.pathname)) {
      const ids = url.searchParams.getAll("id"), names = url.searchParams.getAll("name");
      return ids.length === 1 && /^[\w-]+$/.test(ids[0]) &&
        (url.pathname === "/pdf" || names.length === 1 && names[0] === "pdf")
        ? {identity:"openreview:"+ids[0]} : null;
    }
    const path = url.pathname;
    const acm = url.origin === "https://dl.acm.org" && /^\/doi\/pdf\/10\.\d{4,9}\/[^/]+/i.test(path);
    const springer = ["link.springer.com","link.springernature.com"].includes(url.hostname) && /^\/content\/pdf\/10\.\d{4,9}\/.+\.pdf$/i.test(path);
    const nature = url.origin === "https://www.nature.com" && /^\/articles\/[^/]+\.pdf$/i.test(path);
    const copernicus = ["essd.copernicus.org","isprs-annals.copernicus.org","isprs-archives.copernicus.org"].includes(url.hostname)
      && /^\/articles\/[\w-]+\/\d+\/\d{4}\/[^/]+\.pdf$/i.test(path);
    const aamas = ["ifaamas.org","www.ifaamas.org"].includes(url.hostname) && /^\/Proceedings\/aamas\d{4}\/pdfs\/[^/]+\.pdf$/i.test(path);
    const ijcai = ["ijcai.org","www.ijcai.org"].includes(url.hostname) && /^\/proceedings\/\d{4}\/\d+\.pdf$/i.test(path);
    return acm || springer || nature || copernicus || aamas || ijcai
      ? {identity:url.origin+url.pathname+url.search} : null;
  }
  function attachmentArticleID(value, pdf = false) {
    return YanjiPDFDocument.magtechDOI(value, pdf) || YanjiPDFDocument.castArticleID(value, pdf);
  }
  async function pdfSource(url, tabId, pageId, reader = false) {
    url=YanjiPDFDocument.pdfURL(url);
    const articleURL = (await chrome.tabs.get(tabId)).url;
    const ygxbID = YanjiPDFDocument.ygxbArticleID(articleURL);
    if (ygxbID) {
      if (YanjiPDFDocument.ygxbAttachmentID(url) !== ygxbID) {
        throw Error("PDF 链接不属于当前遥感学报文章，请返回原文页。");
      }
      if (reader) throw Error("遥感学报 PDF 使用附件保存，请重新打开保存窗口。");
      return {url:url.href, ygxbID};
    }
    const attachmentID = attachmentArticleID(articleURL);
    if (attachmentID) {
      if (url.origin !== new URL(articleURL).origin || attachmentArticleID(url, true) !== attachmentID) {
        throw Error("PDF 链接不属于当前期刊文章，请返回原文页。");
      }
      if (reader) throw Error("本站 PDF 使用附件保存，请重新打开保存窗口。");
      return {url:url.href, officialAttachmentPDF:url.href};
    }
    const relayDOI = YanjiPDFDocument.taylorRelayDOI(articleURL);
    if (relayDOI) {
      const pdf = YanjiPDFDocument.taylorRelayPDFURL(url, relayDOI);
      if (!pdf) throw Error("PDF 链接不属于当前文章，请返回文章页重试。");
      return {url:pdf.href,taylorRelay:true};
    }
    if(["journals.sagepub.com","onlinelibrary.wiley.com","dl.acm.org"].includes(url.hostname)&&/^\/doi\/pdf\/10\./.test(url.pathname)){
      const source=YanjiPDFDocument.pdfURL(articleURL);
      if(source.hostname!==url.hostname||source.pathname!==url.pathname)throw Error("PDF 链接不属于当前文章，请返回文章页重试。");
    }
    const article = URL.canParse(articleURL) ? new URL(articleURL) : null;
    if (article?.origin === "https://openreview.net" && article.pathname === "/forum") {
      const ids = article.searchParams.getAll("id");
      const pdf = publicReaderPDF(url);
      if (ids.length !== 1 || pdf?.identity !== "openreview:"+ids[0]) {
        throw Error("PDF 链接不属于当前 OpenReview 文章，请返回原文页。");
      }
    }
    const assetPII = /(^|\.)sciencedirectassets\.com$/i.test(url.hostname) && /\/1-s2\.0-([^/]+)\/main\.pdf$/i.exec(url.pathname)?.[1];
    if (assetPII) url = new URL("https://www.sciencedirect.com/science/article/pii/" + encodeURIComponent(assetPII) + "/pdfft");
    if (!/(^|\.)sciencedirect\.com$/i.test(url.hostname) || !/\/pdfft\/?$/.test(url.pathname)) return {url:url.href};
    const resolve = () => scienceDirectSource(url, tabId, pageId, reader);
    // This path may focus a verification tab, unlike an ordinary browser download.
    return reader ? resolve() : withPDFDialog(resolve, () => progress(pageId, "正在排队，等待打开 PDF 页面…"));
  }
  async function scienceDirectSource(url, tabId, pageId, reader) {
    const pii = /\/science\/article\/pii\/([^/]+)\/pdfft/.exec(url.pathname)?.[1];
    if (!pii) throw Error("ScienceDirect PDF 地址无效。");
    const isPDF = value => {
      if (!value || !URL.canParse(value)) return false;
      const parsed = new URL(value);
      const signed = parsed.searchParams.get("X-Amz-Date");
      if (signed&&!reader) {
        const parts = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(signed);
        if (!parts) return false;
        const start = Date.UTC(+parts[1], +parts[2] - 1, +parts[3], +parts[4], +parts[5], +parts[6]);
        if (!(start + Number(parsed.searchParams.get("X-Amz-Expires")) * 1000 > Date.now() + 10000)) return false;
      }
      return parsed.protocol === "https:" && /(^|\.)sciencedirectassets\.com$/i.test(parsed.hostname) && parsed.pathname.includes("1-s2.0-" + pii + "/") && /\.pdf$/i.test(parsed.pathname);
    };
    const source = await chrome.tabs.get(tabId), sourceURL = new URL(source.url);
    if (!/(^|\.)sciencedirect\.com$/i.test(sourceURL.hostname) || /\/science\/article\/pii\/([^/]+)/.exec(sourceURL.pathname)?.[1] !== pii) throw Error("PDF 链接不属于当前文章，请返回文章页重试。");
    const tabs = await chrome.tabs.query(reader ? {} : {windowId:source.windowId});
    const candidates = tabs.filter(tab => tab.incognito === source.incognito && tab.status === "complete" && !tab.discarded && isPDF(tab.url));
    const existing = candidates.find(tab=>tab.active)||candidates[0];
    if (existing) return {url:existing.url,tabId:existing.id};
    const document = await YanjiPDFDocument.readTab(tabId);
    if (!document?.ok) throw Error("读取网页 PDF 入口失败，请刷新文章页。");
    const current = document.data.sources.find(row => {
      const parsed = new URL(row.url);
      return parsed.hostname === url.hostname && parsed.pathname === url.pathname;
    });
    const pending = tabs.find(tab => {
      if (tab.id === tabId || tab.incognito !== source.incognito || !URL.canParse(tab.url || "")) return false;
      const parsed = new URL(tab.url);
      return parsed.hostname === url.hostname && parsed.pathname === url.pathname || /(^|\.)sciencedirectassets\.com$/i.test(parsed.hostname) && parsed.pathname === "/craft/capi/cfts/init" && (parsed.searchParams.get("p") || "").includes("1-s2.0-" + pii + "/");
    });
    const preview = pending || await chrome.tabs.create({url:current?.url || url.href, active:false, openerTabId:tabId, windowId:source.windowId});
    return new Promise((resolve,reject) => {
      function clean() { clearTimeout(timer); chrome.tabs.onUpdated.removeListener(updated); chrome.tabs.onRemoved.removeListener(removed); }
      let verificationShown=false;
      function inspect(tab) {
        if (tab.status === "complete" && isPDF(tab.url)) { clean(); resolve({url:tab.url,tabId:tab.id,closeTabId:pending?undefined:preview.id}); return; }
        if(!verificationShown&&tab.url&&URL.canParse(tab.url)){
          const u=new URL(tab.url);
          if(/(^|\.)sciencedirectassets\.com$/i.test(u.hostname)&&u.pathname==="/craft/capi/cfts/init"){
            verificationShown=true;
            Promise.all([chrome.tabs.update(preview.id,{active:true}),progress(pageId,"请在 PDF 页完成网站验证…")]).catch(error=>{clean();reject(error)});
          }
        }
      }
      function updated(id, change, tab) { if (id === preview.id) inspect(tab); }
      function removed(id) { if (id === preview.id) { clean(); reject(Error("PDF 页面已关闭，请重试。")); } }
      const timer = setTimeout(() => {
        clean();
        chrome.tabs.update(preview.id,{active:true}).then(
          () => reject(Error("请在已打开的 PDF 页面完成网站验证，再返回文章重新保存。")),
          () => reject(Error("PDF 页面已关闭，请重试。"))
        );
      }, reader ? readerLoadTimeout : 30000);
      chrome.tabs.onUpdated.addListener(updated); chrome.tabs.onRemoved.addListener(removed);
      chrome.tabs.get(preview.id).then(inspect, error => { clean(); reject(error); });
    });
  }
  async function readerTab(source, articleId, loadTimeout = 30000, capture) {
    const article = await chrome.tabs.get(articleId);
    const ieeeId = YanjiPDFDocument.ieeePDFId(source.url);
    if (ieeeId && ieeeId !== YanjiPDFDocument.ieeeArticleId(article.url)) {
      throw Error("PDF 链接不属于当前文章，请返回文章页重试。");
    }
    const isSameIEEE = value => YanjiPDFDocument.ieeePDFId(value) === ieeeId;
    let tab;
    if (source.tabId) {
      tab = await chrome.tabs.get(source.tabId);
    } else if (ieeeId) {
      const matches = (await chrome.tabs.query({})).filter(row =>
        row.id !== articleId && row.incognito === article.incognito && !row.discarded &&
        isSameIEEE(row.pendingUrl || row.url));
      // Prefer a loaded direct PDF over an HTML wrapper when both are open.
      const loaded = matches.filter(row => row.status === "complete" && !row.pendingUrl);
      tab = loaded.find(row => /\.pdf(?:[?#]|$)/i.test(row.url)) ||
        loaded.find(row => row.windowId === article.windowId) || loaded[0] ||
        matches.find(row => row.windowId === article.windowId) || matches[0];
    } else {
      const windows = capture ? {} : {windowId:article.windowId};
      tab = (await chrome.tabs.query(windows)).find(row => row.id !== articleId &&
        row.incognito === article.incognito &&
        (row.pendingUrl || row.url)?.split("#")[0] === source.url.split("#")[0] && !row.discarded);
    }
    if (capture) tab = await isolateReaderTab(tab, source, article, capture);
    else if (!tab) tab = await chrome.tabs.create({url:source.url, active:true, windowId:article.windowId, openerTabId:articleId});
    if (!tab.active) await chrome.tabs.update(tab.id, {active:true});
    await chrome.windows.update(tab.windowId, {focused:true});
    const ready = value => value.status === "complete" && !value.pendingUrl &&
      (!ieeeId || isSameIEEE(value.url));
    const current = await chrome.tabs.get(tab.id);
    if (ready(current)) return current;
    return new Promise((resolve, reject) => {
      function clean() {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(updated);
        chrome.tabs.onRemoved.removeListener(removed);
      }
      function inspect(value) { if (ready(value)) { clean(); resolve(value); } }
      function updated(id, change, value) { if (id === tab.id) inspect(value); }
      function removed(id) {
        if (id !== tab.id) return;
        clean();
        reject(Error("PDF 页面已关闭，请重新打开后保存。"));
      }
      const timer = setTimeout(() => {
        clean();
        reject(Error(ieeeId
          ? "IEEE PDF 尚未就绪，请在已打开的页面完成网站验证或等待文档显示，再返回重试。"
          : "PDF 阅读器尚未完成加载，请等待文档显示后重试。"));
      }, loadTimeout);
      chrome.tabs.onUpdated.addListener(updated);
      chrome.tabs.onRemoved.addListener(removed);
      chrome.tabs.get(tab.id).then(inspect, error => { clean(); reject(error); });
    });
  }
  async function isolateReaderTab(tab, source, article, capture) {
    const newWindow = {type:"normal", focused:false, incognito:!!article.incognito};
    if (tab) {
      const peers = await chrome.tabs.query({windowId:tab.windowId});
      if (tab.windowId !== article.windowId && peers.length === 1) return tab;
      // Detach the loaded tab without navigating again, including signed PDF URLs.
      const window = await chrome.windows.create({...newWindow, tabId:tab.id});
      Object.assign(capture, {windowId:window.id, tabId:tab.id, url:source.url});
      if (source.closeTabId === tab.id) capture.temporary = true;
      else capture.previous = {windowId:tab.windowId, index:tab.index ?? -1};
      return chrome.tabs.get(tab.id);
    }
    const window = await chrome.windows.create({...newWindow, url:source.url});
    const [created] = window.tabs || await chrome.tabs.query({windowId:window.id});
    if (!created) throw Error("无法打开独立 PDF 保存窗口。");
    Object.assign(capture, {windowId:window.id, tabId:created.id, url:source.url, temporary:true});
    return created;
  }
  async function releaseReaderTab(capture) {
    if (!capture.tabId) return;
    try {
      const tab = (await chrome.tabs.query({windowId:capture.windowId})).find(row => row.id === capture.tabId);
      if (!tab) return;
      const current = (tab.pendingUrl || tab.url)?.split("#")[0];
      const ieeeId = YanjiPDFDocument.ieeePDFId(capture.url);
      if (current !== capture.url?.split("#")[0] && (!ieeeId || YanjiPDFDocument.ieeePDFId(current) !== ieeeId)) return;
      if (capture.previous) {
        await chrome.windows.get(capture.previous.windowId);
        await chrome.tabs.move(tab.id, capture.previous);
      } else if (capture.temporary && capture.saved) {
        await chrome.tabs.remove(tab.id);
      }
    } catch (error) {
      console.warn("PDF 保存窗口未能自动还原或关闭", error);
    }
  }
  async function context(meta, pageId) {
    await Z.connect();
    let page = await getPage(pageId);
    if (!page) {
      page = (await pageGet(meta)).page;
      await mutate(() => S.write(page));
    }
    if (!page.binding && page.doi) page = await matchDOI(page.id);
    if (page.binding && page.binding.serverID !== Z.connection.serverID) throw Error("当前 Zotero 文献库已改变，请重新关联。");
    return page;
  }
  const isHFPapers=page=>{const url=new URL(page.url);return url.hostname==='huggingface.co'&&/^\/papers\/\d{4}\.\d{4,5}(?:v\d+)?\/?$/.test(url.pathname);};
  const bridge = data => Z.write("../yanji/pdf/files", "POST", data, {}, true, 120000);
  const supplementIndex = "pdfSupplementJobs";
  const supplementFlights = new Map();
  const supplementaryActive = job => job?.state === "complete" && job.supplements?.some(row => ["queued","downloading"].includes(row.state));

  async function readSupplements(message, page) {
    const urls = message.supplementURLs;
    if (urls === undefined || Array.isArray(urls) && !urls.length) return [];
    if (!Array.isArray(urls) || urls.length > 25 || urls.some(url => typeof url !== "string" || url.length > 8192)) {
      throw Error("补充材料选择无效。");
    }
    if (!await chrome.permissions.contains({permissions:["downloads"]})) throw Error("请允许研迹下载补充材料。");
    const tab = await chrome.tabs.get(message.tabId);
    const response = await YanjiPDFDocument.readTab(tab.id);
    const document = response?.data;
    if (!response?.ok || document?.blocked || !tab.url) throw Error("请打开原文章页面后再保存补充材料。");
    const samePage = Y.pageID({url:document.canonical || tab.url, doi:document.doi}) === page.id ||
      Y.cleanURL(tab.url) === Y.cleanURL(page.url);
    if (!samePage) throw Error("文章已切换，请重新打开这篇文章的保存窗口。");
    const sources = new Map((document.supplements || []).map(source => [source.url,source]));
    return [...new Set(urls)].map(value => {
      const source = sources.get(value), url = new URL(value);
      if (!source || !/^https?:$/.test(url.protocol) || url.username || url.password) {
        throw Error("所选补充材料链接已变化，请重新打开保存窗口。");
      }
      return {url:value,label:source.label,filename:source.filename || "",state:"queued"};
    });
  }
  function queueSupplements(job, selected) {
    if (!selected.length) return job;
    const rows = new Map((job.supplements || []).map(row => [row.url,row]));
    for (const row of selected) {
      const previous = rows.get(row.url);
      if (!previous || previous.state === "error" ||
          previous.state === "complete" && job.result?.attachmentKey && !previous.attachmentKey) rows.set(row.url,row);
    }
    return {...job,supplements:[...rows.values()]};
  }
  async function recordCompleted(job) {
    await mutate(async () => {
      const values = {[prefix+job.id]:job,["pdfDownloadPage:"+job.pageId]:job.id};
      if (job.supplements?.length) {
        const index = (await chrome.storage.local.get(supplementIndex))[supplementIndex] || {};
        if (supplementaryActive(job)) index[job.id] = job.supplements.find(row => row.state === "downloading")?.downloadId ?? null;
        else delete index[job.id];
        values[supplementIndex] = index;
      }
      await chrome.storage.local.set(values);
    });
  }
  async function finishSupplement(row, id) {
    const [download] = await chrome.downloads.search({id:row.downloadId});
    if (!download) throw Error("浏览器下载记录已丢失，可重新勾选保存。");
    if (download.byExtensionId !== chrome.runtime.id) throw Error("下载来源不属于研迹。");
    const html = /text\/html|application\/xhtml/i.test(download.mime || "");
    if (download.state === "in_progress" && !html) return null;
    if (html) {
      if (download.state === "in_progress") await chrome.downloads.cancel(row.downloadId);
      throw Error("网站返回了验证或登录页面，请确认访问权限后重试。");
    }
    if (download.state !== "complete") throw Error("补充材料下载中断：" + (download.error || "请重试"));
    await Z.connect();
    if (id !== Z.connection.serverID) throw Error("Zotero 文献库已改变，请重新连接后重试。");
    let filename = row.filename;
    if (!filename) {
      const url = new URL(download.finalUrl || download.url);
      const leaf = url.pathname.split("/").at(-1);
      try { filename = decodeURIComponent(leaf || ""); } catch { filename = leaf || ""; }
      if (!/\.[A-Za-z0-9]{1,8}$/.test(filename) || /[\\/]/.test(filename)) filename = "";
    }
    const result = await bridge({action:"supplement-finish",token:row.token,path:download.filename,mime:download.mime||"",filename});
    const staging = download.filename.split(/[\\/]/);
    if (staging.at(-2) === row.token && staging.at(-3) === "研迹临时") {
      try { await chrome.downloads.erase({id:row.downloadId}); }
      catch (error) { console.warn("清理补充材料下载记录失败",error); }
    }
    return result;
  }
  function runSupplements(id) {
    if (supplementFlights.has(id)) return supplementFlights.get(id);
    const task = (async () => {
      const key = prefix+id;
      const job = (await chrome.storage.local.get(key))[key];
      if (job?.state !== "complete" || !supplementaryActive(job)) return;
      for (const row of job.supplements) {
        if (!["queued","downloading"].includes(row.state)) continue;
        try {
          if (row.state === "queued") {
            await Z.connect();
            if (job.serverID !== Z.connection.serverID) throw Error("Zotero 文献库已改变，请重新连接后重试。");
            const identity = [...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(row.url)))].map(byte => byte.toString(16).padStart(2,"0")).join("");
            const plan = await bridge({action:"supplement-prepare",pdfPath:job.result.path,
              attachmentKey:job.result.attachmentKey || "",filename:row.filename,identity});
            listen();
            const downloadId = await chrome.downloads.download({url:row.url,filename:"研迹临时/"+plan.temporaryName,conflictAction:"uniquify",saveAs:false});
            Object.assign(row,{token:plan.token,downloadId,state:"downloading"});
            await recordCompleted(job);
          }
          const result = await finishSupplement(row,job.serverID);
          if (!result) return;
          Object.assign(row,{state:"complete",path:result.path,attachmentKey:result.attachmentKey || "",warning:result.warning || ""});
        } catch (error) {
          Object.assign(row,{state:"error",error:error.message});
        }
        delete row.token;
        delete row.downloadId;
        await recordCompleted(job);
      }
    })().finally(() => supplementFlights.delete(id));
    supplementFlights.set(id,task);
    return task;
  }
  function startSupplements(message) {
    if (starts.has(message.pageId)) throw Error("这篇文章正在保存，请稍候。");
    const task = (async () => {
      const page = await getPage(message.pageId), job = await latest(message.pageId);
      if (!page || job?.state !== "complete" || !job.result?.path) throw Error("请先用研迹保存正文 PDF。");
      if (supplementaryActive(job)) throw Error("这篇文章的补充材料正在保存。");
      const selected = await readSupplements(message,page);
      const queued = queueSupplements(job,selected);
      await recordCompleted(queued);
      await runSupplements(job.id);
      return {id:job.id};
    })().finally(() => starts.delete(message.pageId));
    starts.set(message.pageId,task);
    return task;
  }
  async function info(message) {
    const page = await context(message.meta, message.pageId);
    let dates;
    // Prefer the article date when another task owns the reader, so this form can open immediately.
    if(dialogCount===0&&message.readReaderDates&&message.document.sourceHost==='journals.sagepub.com'&&!message.document.accepted){
      dates = await withPDFDialog(async () => {
        const article=await chrome.tabs.get(message.tabId),expected=YanjiPDFDocument.pdfURL(page.url),current=YanjiPDFDocument.pdfURL(article.url);
        if(current.hostname!==expected.hostname||current.pathname!==expected.pathname)throw Error('文章已切换，无法读取对应阅读器日期。');
        const url=new URL(current);url.pathname=url.pathname.replace('/doi/pdf/','/doi/epub/');
        const existing=(await chrome.tabs.query({windowId:article.windowId})).find(row=>{if(!row.url||!URL.canParse(row.url))return false;const candidate=new URL(row.url);return candidate.hostname===url.hostname&&/^\/doi\/(?:epub|reader)\//.test(candidate.pathname)&&YanjiPDFDocument.pdfURL(candidate).pathname===expected.pathname});
        let reader=await readerTab({url:url.href,...(existing?{tabId:existing.id}:{})},article.id),response;
        for(let attempt=0;attempt<10;attempt++){
          try{response=await YanjiPDFDocument.readTab(reader.id);break}
          catch(error){
            if(!/receiving end|could not establish|message port closed|extension context invalidated|接收端|无法建立连接/i.test(error.message)||attempt===9)throw error;
            if(attempt===0&&existing){await chrome.tabs.reload(reader.id);await new Promise(resolve=>setTimeout(resolve,200));reader=await readerTab({url:url.href,tabId:reader.id},article.id)}
            else await new Promise(resolve=>setTimeout(resolve,200));
          }
        }
        if(!response?.ok)throw Error(response?.error||'SAGE 阅读器信息读取失败。');
        if(response.data.blocked)throw Error('请先完成 SAGE 阅读器访问验证，再重新打开保存窗。');
        if(YanjiPDFDocument.pdfURL((await chrome.tabs.get(reader.id)).url).pathname!==expected.pathname)throw Error('阅读器已切换到其他文献。');
        return {accepted:response.data.accepted,published:response.data.published,dateSources:response.data.dateSources};
      });
    }
    const arxiv = globalThis.YanjiPDFDocument?.arxivPaper?.(page.url);
    const document = message.document;
    const needsEditionYear = /^(?:AAMAS|SIGMOD)(?:20\d{2})?$/i.test(document.conferenceCode || document.abbreviation || "");
    const conferenceYear = !arxiv && document.itemType === "conferencePaper"
      ? document.conferenceYear || (needsEditionYear || document.sourceHost === "openreview.net" || document.conferenceEditionConflict ? undefined : document.published?.match(/^20\d{2}/)?.[0])
      : undefined;
    const pageKey = "pdfDownloadPage:" + page.id;
    const jobId = (await chrome.storage.local.get(pageKey))[pageKey];
    const jobKey = prefix + jobId;
    const previous = jobId === undefined ? null : (await chrome.storage.local.get(jobKey))[jobKey];
    const previousPDFPath = previous?.state === "complete" && previous.serverID === Z.connection.serverID
      ? previous.result?.path : undefined;
    let result = await bridge({action:"info", previousPDFPath, journal:document.journal, abbreviation:document.abbreviation,articleKind:document.articleKind||"research",sourceHost:document.sourceHost,itemType:document.itemType,conferenceYear,conferenceCode:document.conferenceCode,parentItemKey:page.binding?.itemKey});
    if (previousPDFPath && result.renamedPath) {
      const path = result.renamedPath;
      await mutate(async () => {
        const current = (await chrome.storage.local.get(jobKey))[jobKey];
        if (current?.state !== "complete" || current.result.path !== previousPDFPath) return;
        const supplements = current.supplements?.map(row => row.path?.startsWith(previousPDFPath.slice(0,-4)+" - 补充材料")
          ? {...row,path:path.slice(0,-4)+row.path.slice(previousPDFPath.length-4)} : row);
        const updated = {...current,filename:path.split(/[\\/]/).at(-1),result:{...current.result,path}};
        if (supplements) updated.supplements = supplements;
        await chrome.storage.local.set({[jobKey]:updated});
      });
    }
    result=YanjiJournals.apply(await YanjiJournals.get(),message.document,result);
    const huggingFace = isHFPapers(page);
    if ((arxiv || huggingFace) && (!message.document.articleKind || message.document.articleKind === "research")) {
      const roots=result.folders.filter(folder=>!folder.includes('/')&&/^(?:\d+[-_ ]*)?arxiv$/i.test(folder));
      if (roots.length === 1 && huggingFace) {
        const folder=roots[0]+'/HFPapers',exists=result.folders.includes(folder);
        result={...result,folder,folders:exists?result.folders:[...result.folders,folder],newFolder:exists?undefined:folder,folderRedirect:{from:roots[0],to:folder}};
      } else if (roots.length === 1 && arxiv && !result.preferenceConflict &&
          (result.folder == null || result.folder === roots[0]+"/HFPapers" && !result.journalPreference)) {
        result = {...result, folder:roots[0]};
      }
    }
    return {...result, abbreviation:result.abbreviation || ((arxiv || huggingFace) ? "arXiv" : ""), binding:page.binding, ambiguous:page.match?.status === "ambiguous",...(dates?{dates}:{})};
  }
  async function associate(pageId,result,serverID) {
    if(!result.parentItemKey)return;
    const changed=await mutate(async()=>{
      const page=await getPage(pageId);
      if(!page||page.binding)return false;
      page.binding={serverID,itemKey:result.parentItemKey,title:result.parentTitle,via:"pdf-import"};
      page.match={status:"linked"};delete page.sync;await S.write(page);return true;
    });
    if(changed)await pageOpen(pageId);
  }
  async function closePreview(job,result) {
    if(!job?.previewTabId)return;
    try{
      const tab=(await chrome.tabs.query({})).find(row=>row.id===job.previewTabId);
      if(tab&&!tab.active&&tab.url&&URL.canParse(tab.url)){
        const url=new URL(tab.url);
        if(/(^|\.)sciencedirectassets\.com$/i.test(url.hostname)&&url.pathname===job.previewPath)await chrome.tabs.remove(tab.id);
      }
    }catch(error){console.error("PDF 已保存，临时页未能关闭",error);result.warning=[result.warning,"PDF 已保存，临时页未能关闭。"].filter(Boolean).join("\n");}
  }
  async function settle(id) {
    if (flights.has(id)) return flights.get(id);
    const task = (async () => {
      const key = prefix + id, job = (await chrome.storage.local.get(key))[key];
      if (!job || job.state !== "downloading") return;
      const [download] = await chrome.downloads.search({id});
      if (!download || download.state === "in_progress" && !/text\/html|application\/xhtml/i.test(download.mime || "")) return;
      try {
        if (download.byExtensionId !== chrome.runtime.id) throw Error("下载来源不属于研迹。");
        if (/text\/html|application\/xhtml/i.test(download.mime || "")) {
          if (download.state === "in_progress") await chrome.downloads.cancel(id);
          throw Error("下载请求被网站验证拦住。请用 PDF 阅读器的下载按钮保存，再点击“选择已下载 PDF”。");
        }
        if (download.state !== "complete") throw Error(["SERVER_FORBIDDEN", "SERVER_UNAUTHORIZED"].includes(download.error) ? "网站拒绝了下载，请先在网页打开 PDF，再返回文章重新保存。" : "下载中断：" + (download.error || "请重试"));
        if (job.ygxbID && YanjiPDFDocument.ygxbAttachmentID(download.finalUrl || download.url) !== job.ygxbID) {
          throw Error("遥感学报下载结果不属于当前文章，未归档。");
        }
        const attachment = job.officialAttachmentPDF || job.dqxxkxPDF;
        if (attachment) {
          const finalURL = download.finalUrl || download.url;
          const finalID = attachmentArticleID(finalURL, true);
          if (!finalID || finalID !== attachmentArticleID(attachment, true)
              || new URL(finalURL).origin !== new URL(attachment).origin) {
            throw Error("下载结果不属于当前期刊文章，未归档。");
          }
        }
        await Z.connect();
        if (job.serverID !== Z.connection.serverID) throw Error("Zotero 文献库已改变，PDF 暂留浏览器下载目录。");
        await chrome.storage.local.set({[key]:{...job,phase:"saving",updatedAt:Date.now()}});
        const result = await bridge({action:"finish", token:job.token, path:download.filename});
        await closePreview(job,result);
        const completed={...job, state:"complete", result, updatedAt:Date.now()};
        await recordCompleted(completed);
        await clearRecord(completed,download);
        if (supplementaryActive(completed)) runSupplements(completed.id).catch(error => console.error("补充材料任务恢复失败",error));
        await associate(job.pageId,result,job.serverID);
      } catch (error) {
        console.error("PDF 保存失败", error);
        await chrome.storage.local.set({[key]:{...job, state:"error", error:error.message, updatedAt:Date.now()}});
      }
      await mutate(async () => {
        const pending = (await chrome.storage.local.get("pdfDownloadPending")).pdfDownloadPending || [];
        await chrome.storage.local.set({pdfDownloadPending:pending.filter(value => value !== id)});
      });
    })().finally(() => flights.delete(id));
    flights.set(id, task);
    return task;
  }
  async function clearRecord(job, download) {
    if(job.localFile)return job;
    if(!download)[download]=await chrome.downloads.search({id:job.id});
    if(!download||download.byExtensionId!==chrome.runtime.id||download.state!=="complete")return job;
    const parts=download.filename.split(/[\\/]/);
    if(!parts.includes(job.token)&&parts.at(-1)!==`yanji-${job.token}.pdf`)return job;
    try { await chrome.downloads.erase({id:job.id}); }
    catch(error){
      console.error("PDF 已保存，浏览器中转记录清理失败",error);
      job={...job,result:{...job.result,warning:[job.result.warning,"PDF 已保存，浏览器中转记录未能清理。"].filter(Boolean).join("\n")}};
      await mutate(async () => {
        const key = prefix+job.id, current = (await chrome.storage.local.get(key))[key];
        if (current) await chrome.storage.local.set({[key]:{...current,result:{...current.result,warning:job.result.warning}}});
      });
    }
    return job;
  }
  async function startOne(message, capture) {
    await progress(message.pageId,"检查下载任务…");
    if(!message.localFile&&!message.reader&&!message.readerSource){
      const candidates=(await chrome.tabs.query({})).filter(tab=>YanjiPDFDocument.readerTab(tab)&&new URL(tab.url).searchParams.get('url')===message.url);
      if(candidates.length===1)message={...message,readerSource:true,tabId:candidates[0].id};
    }
    if (!message.localFile && !message.reader && !message.readerSource && !await chrome.permissions.contains({permissions:["downloads"]})) throw Error("请允许研迹下载文件后重试。");
    if(message.journalRevision!==undefined&&message.journalRevision!==(await YanjiJournals.get()).revision)throw Error('期刊偏好已更新，请重新打开保存窗口。填写内容已记忆。');
    const previous = await latest(message.pageId);
    if (previous?.state === "downloading") return {id:previous.id};
    if (supplementaryActive(previous)) throw Error("这篇文章的补充材料正在保存。");
    const url = message.localFile ? null : new URL(message.url);
    if (url&&(!/^https?:$/.test(url.protocol) || url.username || url.password)) throw Error("PDF 链接须为 HTTP 或 HTTPS 地址。");
    await progress(message.pageId,"连接 Zotero…");
    const page = await context(message.meta, message.pageId);
    const selected = await readSupplements(message,page);
    const parentItemKey = message.link||message.autoImport ? page.binding?.itemKey : "";
    if(message.autoImport&&!parentItemKey&&page.match?.status==="ambiguous")throw Error("匹配到多条文献，请先在侧栏选择对应条目，或关闭自动入库。");
    if (message.link && !parentItemKey&&!message.autoImport) throw Error("请先关联对应 Zotero 文献，或取消关联选项，仅保存 PDF。");
    const existingPath=previous?.state==="complete"&&previous.filename===message.filename?previous.result.path:undefined;
    await progress(message.pageId,"准备保存位置…");
    const plan = await bridge({action:"prepare", sourceId:page.id, folder:message.folder,createFolder:message.createFolder===true, filename:message.filename, journal:isHFPapers(page)?"":message.journal, abbreviation:message.abbreviation,articleKind:message.articleKind||"research", parentItemKey,autoImport:message.autoImport===true,metadata:message.metadata,existingPath});
    if(message.autoImport&&!plan.autoImport)throw Error("请将 Zotero 研迹配套插件更新至 0.3.0，以使用自动入库。");
    if (plan.existing){
      const same = previous?.state === "complete" && existingPath === plan.path;
      if (same || selected.length) {
        const id = same ? previous.id : "existing-"+crypto.randomUUID();
        const job = queueSupplements({...same ? previous : {localFile:true},id,pageId:page.id,serverID:Z.connection.serverID,state:"complete",
          filename:message.filename,result:{...plan,warning:plan.warning || ""},updatedAt:Date.now()},selected);
        await recordCompleted(job);
        if (supplementaryActive(job)) runSupplements(id).catch(error => console.error("补充材料任务恢复失败",error));
        if (selected.length) {
          await associate(page.id,plan,Z.connection.serverID);
          return {id};
        }
      }
      await associate(page.id,plan,Z.connection.serverID);
      return plan;
    }
    if(message.readerSource){
      const tab=await chrome.tabs.get(message.tabId);if(!YanjiPDFDocument.readerTab(tab))throw Error('请在研迹 PDF 阅读器中保存。');
      if(!plan.readerUpload)throw Error('请更新 Zotero 研迹配套插件至 0.6.0。');
      const check=await YanjiPDFDocument.readTab(tab.id);if(!check.ok||check.data.sources?.[0]?.url!==url.href)throw Error('PDF 已切换，请重新打开保存窗口。');
      let offset=0,result;
      do{const r=await YanjiPDFDocument.sendTab(tab.id,{type:'READER_BYTES',offset,length:393216});if(!r?.ok||!r.data.length)throw Error(r?.error||'读取 PDF 数据失败。');
        const part=r.data;await progress(message.pageId,'正在保存 PDF… '+Math.round(offset/part.total*100)+'%');result=await bridge({action:'reader-upload',token:plan.token,total:part.total,offset,base64:part.base64});offset+=part.length;
        if(result.complete)break;
      }while(offset<100*1024*1024);
      if(!result?.complete)throw Error('PDF 保存未完成。');
      const id='upload-'+plan.token;
      const job=queueSupplements({id,pageId:page.id,serverID:Z.connection.serverID,localFile:true,via:'yanji-reader',state:'complete',filename:message.filename,result:result.result,updatedAt:Date.now()},selected);
      await recordCompleted(job);
      if (supplementaryActive(job)) runSupplements(id).catch(error => console.error("补充材料任务恢复失败",error));
      await associate(page.id,result.result,Z.connection.serverID);return{id};
    }
    if(message.localFile||message.reader){
      let action;
      if(message.reader){
        if(!plan.readerSave)throw Error("请将 Windows 版 Zotero 研迹配套插件更新至 0.4.1，以自动调用 Edge 阅读器。");
        await progress(message.pageId, "等待 PDF 页面打开…");
        const source = await pdfSource(url, message.tabId, page.id, true);
        const tab = await readerTab(source, message.tabId, readerLoadTimeout, capture);
        capture.url = tab.url;
        if (source.taylorRelay && tab.url.split("#")[0] !== source.url.split("#")[0]) {
          throw Error("PDF 链接不属于当前文章，请返回文章页重试。");
        }
        const sourcePDF = publicReaderPDF(source.url);
        if (sourcePDF) {
          const actual = publicReaderPDF(tab.url);
          if (actual?.identity !== sourcePDF.identity || (sourcePDF.version && actual.version !== sourcePDF.version)) {
            throw Error("PDF 阅读器跳转到其他地址，未保存。请在原文页重新打开同篇 PDF。");
          }
        }
        const expectedIEEE = YanjiPDFDocument.ieeePDFId(source.url);
        // IEEE stamp wrappers and Edge's native PDF tabs do not reliably answer
        // PDF_VIEWER. Native checks the exact address, toolbar and output bytes.
        if (!expectedIEEE || YanjiPDFDocument.ieeePDFId(tab.url) !== expectedIEEE) {
          let viewer;
          try { viewer=await YanjiPDFDocument.readTab(tab.id,"PDF_VIEWER"); }
          catch(error){if(!/receiving end|could not establish|message port closed|extension context invalidated|接收端|无法建立连接/i.test(error.message))throw error}
          const location=new URL(tab.url);
          const requested = new URL(source.url);
          const expectedPII = /(^|\.)sciencedirectassets\.com$/i.test(requested.hostname)
            ? /\/1-s2\.0-([^/]+)\/main\.pdf$/i.exec(requested.pathname)?.[1] : undefined;
          const keptPII=/\/1-s2\.0-([^/]+)\/main\.pdf$/i.exec(location.pathname)?.[1];
          const sageSource=YanjiPDFDocument.pdfURL(page.url);
          const keptSage=location.hostname==="journals.sagepub.com"&&/^\/doi\/pdf\/10\./.test(location.pathname)&&sageSource.hostname===location.hostname&&sageSource.pathname===location.pathname;
          const keptPDF=viewer===undefined&&(sourcePDF||source.taylorRelay||keptSage||!!expectedPII&&keptPII===expectedPII&&/(^|\.)sciencedirectassets\.com$/i.test(location.hostname));
          // Wiley's PDF reader reports text/html; the native helper verifies its URL and the PDF.
          const wileyReader=location.hostname==='onlinelibrary.wiley.com'&&/^\/doi\/pdf\/10\./.test(location.pathname)&&sageSource.hostname===location.hostname&&sageSource.pathname===location.pathname;
          if (!wileyReader && !keptPDF && (!viewer?.ok || !viewer.data.isPDF)) {
            throw Error("当前页面不是已加载的 PDF，请完成网站验证后重试。");
          }
        }
        action={action:"reader",token:plan.token,url:tab.url};
        await progress(message.pageId, "正在独立窗口保存，可切回文献页继续提交…");
      }else{
        if(!plan.localImport||!plan.pickStatus)throw Error("请将 Zotero 研迹配套插件更新至 0.3.2，以选择已下载 PDF。");
        await progress(message.pageId,"请在 Zotero 窗口选择已下载的 PDF…");action={action:"pick",token:plan.token};
      }
      let result=await bridge(action);
      for(let attempts=0;result.pending&&attempts<400;attempts++){
        await new Promise(resolve=>setTimeout(resolve,attempts === 0 ? 350 : 1500));
        result=await bridge({action:"pick-status",token:plan.token});
      }
      if (result.pending) throw Error(message.reader
        ? "阅读器保存任务仍未完成，请查看 PDF 页面或保存对话框后重试。"
        : "PDF 选择尚未完成，请先完成或取消 Zotero 中的选择窗口。");
      if(result.cancelled)return result;
      capture.saved = message.reader;
      await closePreview(previous,result);
      const id=(message.reader?"reader-":"local-")+plan.token;
      const job=queueSupplements({id,pageId:page.id,serverID:Z.connection.serverID,localFile:true,via:message.reader?"reader":"local",state:"complete",filename:message.filename,result,updatedAt:Date.now()},selected);
      await recordCompleted(job);
      if (supplementaryActive(job)) runSupplements(id).catch(error => console.error("补充材料任务恢复失败",error));
      if(previous?.state==="complete")await chrome.storage.local.remove(prefix+previous.id);
      await associate(page.id,result,Z.connection.serverID);
      return {id};
    }
    await progress(message.pageId,"获取 PDF 地址…");
    const source = await pdfSource(url, message.tabId, page.id);
    listen();
    await progress(message.pageId,"等待 Edge 启动下载；如出现提示，请选择“保存”。");
    const id = await chrome.downloads.download({url:source.url, filename:"研迹临时/" + plan.temporaryName, conflictAction:"uniquify", saveAs:false});
    const job = queueSupplements({id, pageId:page.id, token:plan.token, serverID:Z.connection.serverID, state:"downloading", filename:message.filename,previewTabId:source.closeTabId,previewPath:new URL(source.url).pathname, ...(source.ygxbID ? {ygxbID:source.ygxbID} : {}), ...(source.officialAttachmentPDF ? {officialAttachmentPDF:source.officialAttachmentPDF} : {}), updatedAt:Date.now()},selected);
    await mutate(async () => {
      const pending = (await chrome.storage.local.get("pdfDownloadPending")).pdfDownloadPending || [];
      await chrome.storage.local.set({[prefix + id]:job, ["pdfDownloadPage:" + page.id]:id, pdfDownloadPending:[...pending,id]});
      if (previous?.state === "complete") await chrome.storage.local.remove(prefix + previous.id);
    });
    await settle(id);
    return {id};
  }
  function start(message) {
    if (starts.has(message.pageId)) return starts.get(message.pageId);
    const errorKey = "pdfDownloadError:" + message.pageId;
    const run = async () => {
      await chrome.storage.session.remove(errorKey);
      const capture = {};
      try { return await startOne(message, capture); }
      finally { await releaseReaderTab(capture); }
    };
    const task = (async () => {
      try {
        if (message.reader || message.localFile) {
          return await withPDFDialog(run, async () => {
            await chrome.storage.session.remove(errorKey);
            await progress(message.pageId, "正在排队，上一份 PDF 处理完后自动继续…");
          });
        }
        return await run();
      } catch (error) {
        await chrome.storage.session.set({[errorKey]:{message:error.message, code:error.code || ""}});
        throw error;
      } finally {
        try { await chrome.storage.session.remove("pdfDownloadStart:" + message.pageId); }
        finally { starts.delete(message.pageId); }
      }
    })();
    starts.set(message.pageId, task);
    return task;
  }
  async function latest(pageId) {
    const id = (await chrome.storage.local.get("pdfDownloadPage:" + pageId))["pdfDownloadPage:" + pageId];
    if (id === undefined) return null;
    const permitted=await chrome.permissions.contains({permissions:["downloads"]});
    if(permitted)await settle(id);
    const job=(await chrome.storage.local.get(prefix + id))[prefix + id] || null;
    if (permitted && job?.state === "complete" && supplementaryActive(job)) runSupplements(job.id).catch(error => console.error("补充材料任务恢复失败",error));
    return permitted&&job?.state==="complete"?clearRecord(job):job;
  }
  let listening = false;
  function listen() {
    if (!chrome.downloads || listening) return;
    listening = true;
    chrome.downloads.onChanged.addListener(delta => {
      if (!(delta.state || delta.error || delta.mime)) return;
      settle(delta.id).catch(error => console.error("PDF 下载状态更新失败",error));
      chrome.storage.local.get(supplementIndex).then(result => {
        const id = Object.keys(result[supplementIndex] || {}).find(key => result[supplementIndex][key] === delta.id);
        if (id === undefined) return;
        const active = supplementFlights.get(id);
        if (active) return active.then(() => runSupplements(id));
        return runSupplements(id);
      }).catch(error => console.error("补充材料下载状态更新失败",error));
    });
  }
  async function resume() {
    if (!await chrome.permissions.contains({permissions:["downloads"]})) return;
    const pending = (await chrome.storage.local.get("pdfDownloadPending")).pdfDownloadPending || [];
    const keys = pending.map(id => prefix + id);
    for (const job of Object.values(await chrome.storage.local.get(keys))) if (job.state === "downloading") await settle(job.id);
    const supplements = (await chrome.storage.local.get(supplementIndex))[supplementIndex] || {};
    await Promise.all(Object.keys(supplements).map(runSupplements));
  }
  resume().catch(error => console.error("恢复 PDF 下载失败", error));
  listen();
  chrome.permissions.onAdded.addListener(() => { listen(); resume().catch(error => console.error("恢复 PDF 下载失败", error)); });
  // Session storage can outlive a stopped service worker.
  chrome.storage.session.getKeys?.().then(keys => {
    const prefix = "pdfDownloadStart:";
    const orphaned = keys.filter(key => key.startsWith(prefix) && !starts.has(key.slice(prefix.length)));
    if (orphaned.length) return chrome.storage.session.remove(orphaned);
  }).catch(error => console.error("清理中断的 PDF 保存状态失败", error));
  return {info, start, startSupplements, latest, root:() => bridge({action:"root"}), openFolder:(folder, root) => bridge({action:"open-folder", folder, root}), settle};
})();
