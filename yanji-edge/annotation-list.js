// A panel-local index. No background library scan or persistent copy of annotation text.
(() => {
  const {searchText, searchTerms, matchesTerms, alignedEnglish} = Yanji;
  const size = 50;
  function build(annotations, categories) {
    const labels = new Map(categories.map(group => [group.id, group]));
    const ordered = [...annotations].sort((a,b) => a.segments[0].index - b.segments[0].index);
    const rows = new Map(ordered.map(item => [item.id, item]));
    const counts = new Map();
    const documents = new WeakMap();
    for (const item of ordered) counts.set(item.category, (counts.get(item.category) || 0) + 1);
    function searchable(item) {
      if (!documents.has(item)) {
        // Never include the surrounding paragraph: unrelated sentences create false matches.
        const fields = [item.quote, item.comment, labels.get(item.category)?.name,
          ...item.segments.map(segment => segment.heading), ...alignedEnglish(item)];
        documents.set(item, searchText(fields.filter(Boolean).join(" ")));
      }
      return documents.get(item);
    }
    function filter({category, comments, query}) {
      const terms = searchTerms(query);
      if (!category && !comments && !terms.length) return ordered;
      return ordered.filter(item => (!category || category === item.category) &&
        (!comments || !!item.comment?.trim()) && (!terms.length || matchesTerms(searchable(item), terms)));
    }
    return { labels, rows, counts, filter };
  }

  // Edits only live in this panel. A switch or re-render may hide an editor, never submit it.
  function editorDrafts() {
    const drafts = new Map();
    const key = (article, id) => JSON.stringify([article, id]);
    const current = row => ({comment: row.comment || "", category: row.category});
    function remember(article, row, value) {
      const id = key(article,row.id);
      if (value.category === row.category && value.comment === (row.comment || "")) {
        drafts.delete(id);
        return;
      }
      drafts.set(id, {...value, base: drafts.get(id)?.base || current(row)});
    }
    function get(article, row) {
      const draft = drafts.get(key(article,row.id));
      if (!draft) return current(row);
      const conflict = draft.base.comment !== (row.comment || "") || draft.base.category !== row.category;
      return {...draft, conflict};
    }
    return {remember, get, forget: (article,id) => drafts.delete(key(article,id))};
  }
  globalThis.YanjiAnnotationList = {build, editorDrafts, size};
})();
