var YanjiPDFImportDOI = (() => {
  const pattern = "10\\.\\d{4,9}/[a-z0-9][-._;()/:a-z0-9]*";
  const exact = new RegExp("^" + pattern + "$", "i");
  const prefix = /^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi\s*:\s*)/i;
  const labelled = new RegExp("\\b(?:https?://(?:dx\\.)?doi\\.org/\\s*|doi\\s*:\\s*|digital object identifier\\s*:?\\s*)(" + pattern + ")(?=$|[\\s,>\\]}])", "gi");
  const references = /^(?:(?:\d+(?:\.\d+)*|[ivxlcdm]+)[.)]?\s+)?(?:references|bibliography)\s*:?$/i;

  function extract(data) {
    const ids = new Set();
    const add = value => {
      if (!value || value.length > 300) return;
      let id = value.toLowerCase().replace(/[.,;:]+$/, "");
      while (id.endsWith(")") && id.split(")").length > id.split("(").length) id = id.slice(0, -1);
      if (exact.test(id)) ids.add(id);
    };
    for (const [field, text] of Object.entries(data?.metadata || {})) {
      if (typeof text !== "string") continue;
      if (/^(?:doi|citation[_:.]doi|prism[_:.]doi)$/i.test(field)) {
        add(text.trim().replace(prefix, ""));
      } else if (field.toLowerCase() === "subject") {
        // IEEE stores the article DOI as the final field in this PDF Info record.
        const ieee = /^IEEE [^;\r\n]+(?:;[^;\r\n]*){3};\s*(10\.1109\/[^;\r\n]+)$/i.exec(text.trim());
        add(ieee?.[1].trim() || text.trim());
      }
    }

    // Zotero's recognizer payload stores page lines as arrays of positioned words.
    const firstPageLines = data?.pages?.[0]?.[2]?.[0]?.[0]?.[0]?.[4] || [];
    const lines = [];
    for (const [words] of firstPageLines) {
      const line = words.map(word => word[13] + (word[5] ? " " : "")).join("").replace(/\u00ad/g, "").trim();
      if (references.test(line)) break;
      lines.push(line);
    }
    for (const match of lines.join("\n").matchAll(labelled)) add(match[1]);
    return ids.size === 1 ? ids.values().next().value : "";
  }
  return { extract };
})();

