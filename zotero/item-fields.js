var YanjiItemFields = (() => {
  const defaultMatcher = "/^#(?:.+/)*(.+)/";
  const preference = "extensions.zotero.zoterostyle.textTagsColumn.match";
  const remarkPrefix = "remark: ";
  const invalid = message => Object.assign(Error(message), { code: "ITEM_FIELDS_INVALID" });
  const conflict = (message, code = "ITEM_FIELDS_CONFLICT") => Object.assign(Error(message), { code, status: 409 });
  let queue = Promise.resolve();

  function matcher() {
    const setting = Zotero.Prefs.get(preference, true);
    const compile = raw => {
      const parts = raw.match(/^\/(.+)\/(\w*)$/);
      const negative = !parts && raw.startsWith("~~");
      const source = parts ? parts[1] : negative ? "^([^" + raw.slice(2) + "].+)" : "^" + raw + "(.+)";
      const regex = new RegExp(source, parts?.[2] || "");
      // Only suggest a prefix that every match must actually begin with.
      const literal = parts
        ? (parts[2] ? "" : source.match(/^\^(.+)\(\.\+\)\$?$/)?.[1] || "")
        : negative ? "" : raw;
      const prefix = raw === defaultMatcher ? "#" : /[\s\\.^$*+?()[\]{}|]/.test(literal) ? "" : literal;
      return {
        raw, prefix,
        matches(tag) {
          regex.lastIndex = 0;
          const match = tag.match(regex);
          return !!(match && (match.slice(1).join("") || match[0]));
        }
      };
    };
    if (typeof setting === "string" && setting.length > 0 && setting.length <= 128) {
      try { return compile(setting); }
      catch (error) { Zotero.logError(error); }
    }
    return compile(defaultMatcher);
  }

  function tagNames(values, filter, hash, existing) {
    if (!Array.isArray(values) || values.length > 1000) throw invalid("标签列表无效。");
    return [...new Set(values.map(value => {
      if (typeof value !== "string") throw invalid("标签必须是文字。");
      const tag = existing.has(value) ? value : value.trim().normalize();
      if (!tag || !existing.has(tag) && (tag.length > 255 || /[\u0000-\u001f\u007f]/.test(tag))) throw invalid("标签为空、太长或包含不支持的字符。");
      if (filter.matches(tag) !== hash) throw invalid("请把标签放在与 Zotero 列设置相符的位置。");
      return tag;
    }))];
  }

  function extraRemark(extra) {
    const lines = extra.split("\n").filter(line => line.startsWith(remarkPrefix));
    return { lines, value: (lines[0] || "").slice(remarkPrefix.length).replace(/\r$/, "") };
  }

  function writeRemark(extra, value) {
    const lines = extra ? extra.split("\n") : [];
    const next = [];
    let replaced = false;
    for (const line of lines) {
      if (!line.startsWith(remarkPrefix)) next.push(line);
      else if (!replaced && value) {
        next.push(remarkPrefix + value + (line.endsWith("\r") ? "\r" : ""));
        replaced = true;
      }
    }
    if (value && !replaced) {
      next.unshift(remarkPrefix + value + (extra.includes("\r\n") ? "\r" : ""));
    }
    return next.join("\n");
  }

  async function legacyRemark(item) {
    const ids = item.getNotes();
    if (!ids.length) return { key: "", paragraph: "", value: "" };
    const notes = await Zotero.Items.getAsync(ids);
    const note = notes.find(row => row?.isNote() && !row.deleted && row.parentItemID === item.id && row.hasTag("remark"));
    const paragraph = note?.getNote().match(/<p>(.+?)<\/p>/)?.[1] || "";
    const value = Zotero.Utilities.unescapeHTML(paragraph).trim();
    return { key: note?.key || "", paragraph, value };
  }

  async function snapshot(item, filter = matcher()) {
    const legacy = await legacyRemark(item);
    const extra = item.getField("extra") || "";
    const remark = extraRemark(extra);
    const rows = item.getTags().map(({ tag, type }) => ({ tag, type: type === 1 ? 1 : 0 }));
    rows.sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0) || a.type - b.type);
    const tags = [], hashTags = [];
    for (const row of rows) (filter.matches(row.tag) ? hashTags : tags).push(row.tag);
    const revision = Zotero.Utilities.Internal.md5(JSON.stringify([
      item.id, item.key, filter.raw, rows, remark.lines, legacy.key, legacy.paragraph,
    ]));
    return {
      extra, legacy, rows,
      view: {
        itemKey: item.key,
        title: item.getDisplayTitle(),
        tags, hashTags,
        shortNote: remark.value || legacy.value,
        shortNoteSource: remark.value ? "extra" : legacy.paragraph ? "legacy" : "none",
        revision,
        hashPrefix: filter.prefix,
      }
    };
  }

  function serial(fn) {
    const result = queue.then(fn);
    queue = result.catch(() => {});
    return result;
  }

  const read = getItem => serial(async () => (await snapshot(getItem())).view);

  function save(getItem, data) {
    return serial(async () => {
      if (typeof data.revision !== "string" || !/^[0-9a-f]{32}$/i.test(data.revision) || typeof data.shortNote !== "string") {
        throw invalid("编辑内容或版本无效，请重新打开。");
      }
      const filter = matcher();
      const item = getItem();
      const state = await snapshot(item, filter);
      if (item !== getItem() || state.view.revision !== data.revision) {
        throw conflict("Zotero 中的标签或简记已更改，请重新读取后再编辑。");
      }
      const types = new Map(state.rows.map(({ tag, type }) => [tag, type]));
      const names = tagNames(data.tags, filter, false, types).concat(tagNames(data.hashTags, filter, true, types));
      const tagsChanged = types.size !== names.length || names.some(name => !types.has(name));
      const noteChanged = data.shortNote !== state.view.shortNote;
      const shortNote = data.shortNote.trim();
      if (noteChanged && (shortNote.length > 3000 || /[\u0000-\u001f\u007f]/.test(shortNote))) {
        throw invalid("简记请填写一行文字，最多 3000 字。");
      }
      if (noteChanged && !shortNote && state.legacy.paragraph) {
        throw conflict("此条目有一份旧版简记，清空后仍会显示。请在 Zotero 处理带 remark 标签的子笔记，或在这里填入新简记。", "LEGACY_REMARK");
      }
      if (!tagsChanged && !noteChanged) return state.view;
      if (tagsChanged) item.setTags(names.map(tag => ({ tag, type: types.get(tag) || 0 })));
      if (noteChanged) item.setField("extra", writeRemark(state.extra, shortNote));
      await item.saveTx();
      return (await snapshot(item)).view;
    });
  }

  return { read, save };
})();

