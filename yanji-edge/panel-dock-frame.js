(() => {
  if (window === window.top) return;
  const token = new URL(location.href).searchParams.get("token");
  if (!token) return;

  async function load() {
    const response = await chrome.runtime.sendMessage({ type: "PANEL_DOCK_INIT", token });
    if (!response?.ok || !response.data) return;
    self.YanjiDockContext = Object.freeze({ ...response.data, token });

    // This public shell only loads the private panel after authenticating the dock.
    const template = await fetch(chrome.runtime.getURL("panel.html"));
    if (!template.ok) throw Error("研迹面板无法载入。");
    const panel = new DOMParser().parseFromString(await template.text(), "text/html");
    const scripts = [...panel.scripts].map(script => {
      const source = script.getAttribute("src");
      script.remove();
      return source;
    });
    document.body.className = panel.body.className;
    document.body.replaceChildren(...panel.body.childNodes);
    for (const sheet of panel.head.querySelectorAll('link[rel="stylesheet"]')) document.head.append(sheet);

    for (const source of scripts) {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = chrome.runtime.getURL(source);
        script.onload = resolve;
        script.onerror = () => reject(Error("研迹面板脚本无法载入。"));
        document.head.append(script);
      });
    }
    await chrome.runtime.sendMessage({ type: "PANEL_DOCK_READY", token });
  }
  load().catch(error => console.error("研迹面板", error));
})();

