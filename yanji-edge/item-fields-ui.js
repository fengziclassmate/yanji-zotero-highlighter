(() => {
  const $field = name => document.getElementById("item-fields-" + name);
  const dialog = $field("dialog"), form = $field("form"), input = $field("inputs");
  let context, saved, sequence = 0, loading = false, saving = false, conflict = false;
  const fields = ["tags", "hashTags", "shortNote"];
  const textTags = value => value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  function values() {
    const tags = textTags($field("tags").value);
    const hashTags = textTags($field("hashTags").value).map(tag =>
      saved.hashPrefix && !tag.startsWith(saved.hashPrefix) ? saved.hashPrefix + tag : tag);
    return {tags, hashTags, shortNote: $field("shortNote").value};
  }
  function matchesArticle() {
    return page?.id === context?.pageId &&
      (!saved || !page.binding || (saved.itemKey === page.binding.itemKey && saved.serverID === page.binding.serverID));
  }
  function update() {
    const draft = saved && values();
    const changed = draft && fields.some(key => JSON.stringify(draft[key]) !== JSON.stringify(saved[key]));
    $field("save").disabled = !changed || loading || saving || conflict || !matchesArticle();
    input.disabled = !saved || loading || saving || !matchesArticle();
    $field("close").disabled = saving;
    $field("reload").disabled = loading || saving || !matchesArticle();
  }
  function error(message) { status("#item-fields-status", message, "error"); }
  function show(item) {
    saved = item;
    $field("title").textContent = item.title || "";
    $field("tags").value = item.tags.join("\n");
    $field("hashTags").value = item.hashTags.join("\n");
    $field("hashTags").placeholder = item.hashPrefix ? item.hashPrefix + "SCS" : "";
    $field("shortNote").value = item.shortNote;
    $field("legacy").hidden = item.shortNoteSource !== "legacy";
    conflict = false;
    $field("reload").hidden = true;
    update();
  }
  async function load() {
    const own = ++sequence;
    loading = true;
    status("#item-fields-status", "读取 Zotero 条目…");
    update();
    try {
      const result = await send({type:"ITEM_FIELDS_GET", ...context});
      if (own !== sequence || !dialog.open) return;
      show(result);
      if (matchesArticle()) status("#item-fields-status", "");
      else error("请切回原文献后继续。");
    } catch (reason) {
      if (own !== sequence || !dialog.open) return;
      error(reason.message);
      $field("reload").hidden = false;
    } finally {
      if (own === sequence) { loading = false; update(); }
    }
  }
  $field("open").onclick = () => {
    if (!page) return;
    context = {pageId:page.id, meta:{url:page.url, title:page.title, doi:page.doi, sourceType:page.sourceType}};
    saved = undefined;
    conflict = false;
    form.reset();
    $field("title").textContent = "";
    $field("legacy").hidden = $field("reload").hidden = true;
    dialog.showModal();
    load();
  };
  $field("close").innerHTML = Y.icon("close");
  $field("close").onclick = () => { if (!saving) dialog.close(); };
  dialog.addEventListener("cancel", event => { if (saving) event.preventDefault(); });
  dialog.addEventListener("close", () => { sequence++; saved = undefined; loading = false; });
  $field("reload").onclick = load;
  form.addEventListener("input", update);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if ($field("save").disabled) return;
    const own = ++sequence;
    saving = true;
    update();
    status("#item-fields-status", "保存到 Zotero…");
    try {
      const result = await send({
        type:"ITEM_FIELDS_SAVE", ...context, itemKey:saved.itemKey, serverID:saved.serverID, revision:saved.revision, ...values(),
      });
      if (own !== sequence || !dialog.open) return;
      show(result);
      status("#item-fields-status", "已保存到 Zotero", "success");
    } catch (reason) {
      if (own !== sequence || !dialog.open) return;
      error(reason.message);
      if (reason.code === "ITEM_FIELDS_CONFLICT") {
        conflict = true;
        $field("reload").hidden = false;
      }
    } finally {
      if (own === sequence) { saving = false; update(); }
    }
  });
  $field("open").disabled = !page;
  document.addEventListener("yanji-context-changed", () => {
    $field("open").disabled = !page;
    if (dialog.open && !matchesArticle()) error("请切回原文献后继续。");
    if (dialog.open) update();
  });
})();

