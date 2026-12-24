const YanjiPanelDock = (() => {
  const preference = "panelPlacement";
  const positions = ["right", "top", "bottom"];
  const queue = new Map();
  const sessionKey = tabId => "panelDock:" + tabId;
  const resource = url => typeof url === "string" ? url.split(/[?#]/, 1)[0] : "";
  const isPage = (url, file) => resource(url) === chrome.runtime.getURL(file);
  const isReader = tab => isPage(tab?.url, "reader.html");
  const supported = tab => Number.isInteger(tab?.id) && (/^(https?:|file:)/.test(tab.url || "") || isReader(tab));
  const directPDF = tab => /\.pdf$/i.test(new URL(tab.url).pathname);
  const canCloseNative = () => typeof chrome.sidePanel.close === "function";
  const log = error => console.warn("研迹面板位置", error);
  const active = async tabId => (await chrome.storage.session.get(sessionKey(tabId)))[sessionKey(tabId)] || null;
  const preferred = async () => {
    const value = (await chrome.storage.local.get(preference))[preference];
    return positions.includes(value) && canCloseNative() ? value : "right";
  };

  function oneAtATime(tabId, work) {
    const previous = queue.get(tabId) || Promise.resolve();
    const task = previous.then(work, work);
    queue.set(tabId, task);
    return task.finally(() => { if (queue.get(tabId) === task) queue.delete(tabId); });
  }

  function toHost(tab, message) {
    if (isReader(tab)) return chrome.runtime.sendMessage({ ...message, targetDockReaderTab: tab.id });
    return chrome.tabs.sendMessage(tab.id, message, { frameId: 0 });
  }

  async function setPreference(position) {
    await chrome.storage.local.set({ [preference]: position });
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: position === "right" });
  }

  async function dismiss(tab) {
    const row = await active(tab.id);
    if (!row) return;
    await chrome.storage.session.remove(sessionKey(tab.id));
    await toHost(tab, { type: "PANEL_DOCK_HIDE", token: row.token }).catch(log);
  }

  async function mount(tab, position) {
    if (!canCloseNative()) throw Error("当前 Edge 版本暂不支持切换到横向面板。");
    if (!supported(tab)) throw Error("当前页面请使用 Edge 右侧栏。");
    const key = sessionKey(tab.id), previous = await active(tab.id);
    const next = { token: previous?.token || crypto.randomUUID(), position };
    await chrome.storage.session.set({ [key]: next });
    try {
      const ready = await toHost(tab, { type: "PANEL_DOCK_RENDER", ...next });
      if (ready !== true) throw Error("The panel host did not confirm its mounted frame");
    } catch (error) {
      log(error);
      if (previous) {
        await chrome.storage.session.set({ [key]: previous });
      } else {
        await dismiss(tab);
      }
      throw Error("当前页面无法显示横向面板，请保留右侧栏或刷新网页后重试。");
    }
    return next;
  }

  function verifySender(sender) {
    if (sender.id !== chrome.runtime.id || (sender.documentLifecycle && sender.documentLifecycle !== "active")) {
      throw Error("面板操作来源无效。");
    }
  }

  function verifyHost(sender) {
    if (sender.frameId !== 0 || !supported(sender.tab) ||
        sender.tab.url.split("#", 1)[0] !== sender.url?.split("#", 1)[0]) {
      throw Error("面板宿主不属于当前网页。");
    }
    return sender.tab;
  }

  async function verifyFrame(message, sender, file) {
    if (!(sender.frameId > 0) || !supported(sender.tab) || !isPage(sender.url, file) || typeof message.token !== "string") {
      throw Error("横向面板来源无效。");
    }
    const current = await active(sender.tab.id);
    if (current?.token !== message.token) throw Error("此横向面板已经关闭或失效。");
    return current;
  }

  async function handle(message, sender) {
    verifySender(sender);
    const { type, position, tabId } = message;
    if (type === "PANEL_DOCK_RESTORE") return active(verifyHost(sender).id);
    if (type === "PANEL_DOCK_INIT" || type === "PANEL_DOCK_READY") {
      const current = await verifyFrame(message, sender, "dock.html");
      if (type === "PANEL_DOCK_READY") return toHost(sender.tab, { type, token: current.token });
      return { tabId: sender.tab.id, windowId: sender.tab.windowId, position: current.position };
    }
    if (type === "PANEL_DOCK_OPEN") {
      const tab = verifyHost(sender);
      if (!isReader(tab)) throw Error("面板只能从研迹阅读器打开。");
      return oneAtATime(tab.id, async () => {
        const mode = await preferred();
        if (mode === "right") return false;
        await mount(tab, mode);
        return true;
      });
    }
    const embedded = sender.frameId > 0;
    if (!["PANEL_DOCK_SET", "PANEL_DOCK_CLOSE"].includes(type) ||
        !isPage(sender.url, embedded ? "dock.html" : "panel.html") ||
        !Number.isInteger(tabId) || (type === "PANEL_DOCK_SET" && !positions.includes(position))) {
      throw Error("面板位置无效。");
    }
    if (embedded && sender.tab?.id !== tabId || type === "PANEL_DOCK_CLOSE" && !embedded) {
      throw Error("面板与目标标签页不一致。");
    }
    return oneAtATime(tabId, async () => {
      if (embedded) await verifyFrame(message, sender, "dock.html");
      const tab = await chrome.tabs.get(tabId);
      if (type === "PANEL_DOCK_CLOSE") await dismiss(tab);
      else if (position === "right") {
        await setPreference(position);
        await dismiss(tab);
      } else {
        const before = await active(tabId);
        await mount(tab, position);
        if (!embedded) {
          try { await chrome.sidePanel.close({ windowId: tab.windowId }); }
          catch (error) {
            if (!before) await dismiss(tab);
            log(error);
            throw Error("Edge 右侧栏未能收起，请稍后重试。");
          }
        }
        await setPreference(position);
      }
      return true;
    });
  }

  function openNative(tab) {
    return chrome.sidePanel.open({ windowId: tab.windowId });
  }

  chrome.action.onClicked.addListener(tab => {
    // While the native action is disabled, protected pages still need its
    // synchronous user gesture to enter the fallback.
    if (!supported(tab) || directPDF(tab)) {
      openNative(tab).catch(log);
      return;
    }
    oneAtATime(tab.id, async () => {
      const mode = await preferred();
      if (mode === "right") return;
      if (await active(tab.id)) {
        await dismiss(tab);
        return;
      }
      try { await mount(tab, mode); }
      catch (error) {
        log(error);
        await openNative(tab).catch(log);
      }
    }).catch(log);
  });
  chrome.tabs.onRemoved.addListener(tabId => {
    oneAtATime(tabId, () => chrome.storage.session.remove(sessionKey(tabId))).catch(log);
  });
  preferred().then(mode => chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: mode === "right" })).catch(log);

  return { handle };
})();

