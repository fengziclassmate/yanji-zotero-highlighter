(() => {
  if (window !== window.top) return;
  const dockHeight = "clamp(280px, 46dvh, 460px)";
  const dockMaxHeight = "66dvh";
  let dock;
  function reserve(instance) {
    if (!instance.space) {
      const space = document.createElement("div");
      space.setAttribute("aria-hidden", "true");
      space.style.cssText = "all:initial!important;display:block!important;height:" + dockHeight
        + "!important;max-height:" + dockMaxHeight + "!important";
      instance.space = space;
    }
    // Reserve space outside the publisher's layout so the first/last line is reachable.
    if (instance.position === "top") document.body.before(instance.space);
    else document.body.after(instance.space);
  }
  const reader = location.href.startsWith(chrome.runtime.getURL("reader.html") + "?");
  let readerTabId;
  if (reader) chrome.tabs.getCurrent().then(tab => { readerTabId = tab?.id; });
  const tabsFromWorker = sender => sender.id === chrome.runtime.id && !sender.tab;
  function remove(instance) {
    if (dock !== instance) return;
    dock = undefined;
    clearTimeout(instance.timer);
    instance.host.remove();
    instance.space?.remove();
    instance.finish(false);
  }
  function render(token, position) {
    if (!/^[a-f0-9-]{32,36}$/i.test(token) || !["top", "bottom"].includes(position)) return false;
    if (dock?.token !== token) {
      if (dock) remove(dock);
      const host = document.createElement("div");
      host.id = "yanji-panel-dock";
      host.setAttribute("data-yanji-ui", "");
      const shadow = host.attachShadow({ mode: "closed" });
      const frame = document.createElement("iframe");
      frame.title = "研迹标注面板";
      frame.allow = "clipboard-write";
      frame.style.cssText = "display:block;width:100%;height:100%;border:0;background:Canvas";
      frame.src = chrome.runtime.getURL("dock.html") + "?token=" + encodeURIComponent(token);
      shadow.append(frame);
      let finish;
      const ready = new Promise(resolve => { finish = resolve; });
      const instance = { host, token, ready, finish };
      dock = instance;
      instance.timer = setTimeout(() => remove(instance), 3000);
      document.documentElement.append(host);
    }
    const style = dock.host.style;
    dock.position = position;
    for (const [name, value] of Object.entries({
      all: "initial", display: "block", position: "fixed", inset: "auto 0", [position]: "0",
      "z-index": "2147483646", "box-sizing": "border-box", overflow: "hidden",
      height: dockHeight, "max-height": dockMaxHeight,
      "box-shadow": position === "top" ? "0 3px 14px #0003" : "0 -3px 14px #0003",
    })) {
      style.setProperty(name, value, "important");
    }
    if (dock.space) reserve(dock);
    return dock.ready;
  }
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (!tabsFromWorker(sender)) return;
    if (reader && message.targetDockReaderTab !== readerTabId) return;
    if (message.type === "PANEL_DOCK_RENDER") {
      Promise.resolve(render(message.token, message.position)).then(respond);
      return true;
    }
    if (message.type === "PANEL_DOCK_READY" && dock?.token === message.token) {
      clearTimeout(dock.timer);
      reserve(dock);
      dock.finish(true);
      respond(true);
    }
    if (message.type === "PANEL_DOCK_HIDE" && dock?.token === message.token) {
      remove(dock);
      respond(true);
    }
  });
  async function restore() {
    const mode = (await chrome.storage.local.get("panelPlacement")).panelPlacement;
    if (!["top", "bottom"].includes(mode)) return;
    const response = await chrome.runtime.sendMessage({ type: "PANEL_DOCK_RESTORE" });
    if (!dock && response?.ok && response.data) render(response.data.token, response.data.position);
  }
  restore().catch(error => console.debug("研迹面板恢复", error.message));
})();

