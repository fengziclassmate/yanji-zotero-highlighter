(() => {
  const toggle = $("#panel-dock"), menu = $("#panel-dock-menu"), close = $("#panel-dock-close");
  const buttons = [...menu.querySelectorAll("[data-panel-placement]")];
  let position = panelDockContext?.position || "right";
  const draw = () => {
    toggle.innerHTML = Y.icon("dock-" + position);
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.panelPlacement === position));
    }
  };
  for (const button of buttons) button.querySelector("span").innerHTML = Y.icon("dock-" + button.dataset.panelPlacement);
  close.innerHTML = Y.icon("close");
  close.hidden = !panelDockContext;
  draw();

  async function change(next) {
    const tab = panelDockContext ? { id: panelDockContext.tabId } : activePanelTab();
    // Call before any await so Edge sees the click from the embedded panel.
    if (next === "right" && panelDockContext) {
      await chrome.sidePanel.open({ windowId: panelDockContext.windowId });
    }
    const target = await tab;
    if (!target?.id) throw Error("请先打开文章页面。");
    await send({ type: "PANEL_DOCK_SET", position: next, tabId: target.id, token: panelDockContext?.token });
    position = next;
    draw();
  }
  menu.addEventListener("toggle", () => {
    toggle.setAttribute("aria-expanded", String(menu.matches(":popover-open")));
  });
  for (const button of buttons) button.addEventListener("click", async () => {
    const next = button.dataset.panelPlacement;
    if (next === position) { menu.hidePopover(); return; }
    toggle.disabled = true;
    for (const option of buttons) option.disabled = true;
    try { await change(next); menu.hidePopover(); }
    catch (error) { menu.hidePopover(); report("#panel-dock-status", error); }
    finally { toggle.disabled = false; for (const option of buttons) option.disabled = false; }
  });
  close.onclick = async () => {
    close.disabled = true;
    try { await send({ type: "PANEL_DOCK_CLOSE", tabId: panelDockContext.tabId, token: panelDockContext.token }); }
    catch (error) { report("#panel-dock-status", error); close.disabled = false; }
  };
})();

