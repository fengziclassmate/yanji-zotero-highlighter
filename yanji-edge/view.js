(() => {
  const root = document.documentElement;
  for (const [name,value] of Object.entries(Yanji.uiColors)) root.style.setProperty(name,value);
  const view = ["panel","options","comparison","focus"].find(name=>document.body.classList.contains(name+"-body"));
  const button = document.querySelector("#view-zoom,#cmp-zoom,#focus-zoom");
  const study = view === "comparison" || view === "focus";
  const initial = study ? 100 : 110;
  const key = "uiZoom:" + view;
  root.dataset.view = view;
  let zoom = initial, changed = false, timer, pending = false;
  function layout() {
    const width = innerWidth / (zoom/100), height = innerHeight / (zoom/100);
    root.style.setProperty("--view-width",width+"px");
    root.style.setProperty("--view-height",height+"px");
    root.classList.toggle("ui-compact", width <= 650);
    root.classList.toggle("ui-wide", width >= 1200);
    root.classList.toggle("ui-tight", width < 240);
    root.classList.toggle("ui-short", height < 360);
    root.classList.toggle("ui-low", height < 190 || height < 270 && width < 270);
    if (view === "comparison") {
      root.style.setProperty("--comparison-width",width+"px");
      root.style.setProperty("--comparison-height",height+"px");
    }
    if (view === "options") root.dataset.settingsLayout = width < 365 ? "narrow" : width < 910 ? "stacked" : "side";
  }
  function apply(value) {
    zoom = Number.isFinite(value) ? Math.max(80,Math.min(study ? 180 : 200,value)) : initial;
    root.style.zoom = zoom + "%";
    root.style.setProperty("--ui-scale",zoom/100);
    button.textContent = zoom + "%";
    button.setAttribute("aria-label",`界面缩放 ${zoom}%，点击恢复 100%`);
    button.title = "Ctrl + 滚轮或加减号缩放，点击恢复 100%";
    layout();
  }
  function report(error) {
    console.error("研迹缩放",error);
    button.title = "缩放未保存，稍后再试。";
  }
  function flush() {
    clearTimeout(timer);
    if (!pending) return;
    pending = false;
    chrome.storage.local.set({[key]:zoom}).catch(report);
  }
  function change(value) {
    changed = pending = true;
    apply(value);
    clearTimeout(timer);
    timer = setTimeout(flush,150);
  }
  apply(zoom);
  chrome.storage.local.get(key).then(saved=>{if (!changed) apply(saved[key] ?? initial);}).catch(report);
  addEventListener("wheel",event=>{
    if (!event.ctrlKey || !event.deltaY) return;
    event.preventDefault();
    change(zoom+(event.deltaY<0 ? 10 : -10));
  },{passive:false});
  addEventListener("keydown",event=>{
    if (!event.ctrlKey || event.altKey || event.isComposing) return;
    const value = {"0":100,"+":zoom+10,"=":zoom+10,"-":zoom-10}[event.key];
    if (typeof value !== "number") return;
    event.preventDefault(); change(value);
  });
  button.onclick = () => change(100);
  addEventListener("resize",layout);
  addEventListener("pagehide",flush);
  document.addEventListener("visibilitychange",()=>{if (document.hidden) flush();});
})();
