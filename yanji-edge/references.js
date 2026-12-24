(() => {
  if(globalThis.YanjiSage?.skip||globalThis.YanjiSage?.wrapper)return;
  if (globalThis.YanjiReferences) return;
  const Y = Yanji;
  const sage=location.hostname==='journals.sagepub.com'||globalThis.YanjiSage?.frame===true;
  const copernicus=/(^|\.)copernicus\.org$/i.test(location.hostname);
  const springer=/^link\.(?:springer|springernature)\.com$/i.test(location.hostname);
  const roots = '.c-article-references,[role="doc-bibliography"],#references,#references-section,#reference-list,#bibliography,.bibliography,.ref-list,.references,.references-container,.c-article-references__list';
  const rows = 'li,[role="doc-biblioentry"],.reference-container,.reference,.csl-entry,.ref,.cit,.citations';
  const titles = '.contribution .title,.ref-title,.article-title,.articleTitle,.reference-title,.cit-article-title,.hlFld-Title,[data-testid="reference-title"],[itemprop="headline"],[itemtype$="/ScholarlyArticle"]>[itemprop="name"],[itemtype$="/Book"]>[itemprop="name"]';
  const excluded = '[data-yanji-ref-library],[data-yanji-ref-translation],.immersive-translate-target-wrapper,.immersive-translate-target-inner,[data-immersive-translate-translation-element],script,style,button'+(sage?',.external-links,.to-citation,[role="doc-backlink"],[role="menuitem"]':'');
  const relatedAreas = {
    recommended: '#recommended-articles,[data-section-name="recommended-articles"]',
    citedBy: '#cited-by,#citing-articles,[data-section-name="cited-by"]'
  };
  const records = new Map(), libraryRecords = new Map();
  let config = { enabled: false }, generation = 0, working = false, pending = [], lastError = "", timer, currentURL = location.href;
  const send = async message => {
    const result = await chrome.runtime.sendMessage(message);
    if (!result.ok) throw Object.assign(Error(result.error), { code: result.code });
    return result.data;
  };
  function sourceText(node) {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, { acceptNode: text => text.parentElement.closest(excluded) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    const pieces = [];
    while (walker.nextNode()) pieces.push(walker.currentNode.textContent);
    return Y.normalize(pieces.join(""));
  }
  const eligible = text => text.length >= 3 && text.length <= 2000 && /[a-z]{2}/i.test(text) && (text.match(/[\u3400-\u9fff]/g)?.length || 0) < text.length / 5 && !/^https?:|^doi\b/i.test(text);
  const enabled = area => !!config[Y.translationScopes[area]];
  const active = () => ["references", "recommended", "citedBy"].some(enabled);
  function collectRelatedTitles() {
    const found = new Map();
    for (const [area, selector] of Object.entries(relatedAreas)) {
      for (const root of document.querySelectorAll(selector)) {
        for (const candidate of root.querySelectorAll('a[id$="-title"],.related-article-card .article-title,.related-article-card h3')) {
          const entry = candidate.matches("a") ? candidate : candidate.querySelector("a") || candidate;
          if (entry.closest(excluded) || found.has(entry)) continue;
          const text = sourceText(entry);
          if (eligible(text)) found.set(entry, { title: text, area });
        }
      }
    }
    if ((location.hostname === "scopus.com" || location.hostname.endsWith(".scopus.com")) && /^\/(?:results|pages\/results)(?:\/|$)/.test(location.pathname)) {
      for (const entry of document.querySelectorAll('table h3 a[href*="/pages/publications/"]')) {
        if (entry.closest(excluded)) continue;
        const text = sourceText(entry);
        if (eligible(text)) found.set(entry, { title: text, area: "citedBy", mount: entry.closest("h3") });
      }
    }
    return found;
  }
  function collectReferenceTitles() {
    const found = new Map();
    for (const root of document.querySelectorAll(roots)) {
      if(copernicus)for(const entry of root.querySelectorAll('p.ref[id]')){const title=copernicusCitationTitle(entry);if(title)found.set(entry,{title,area:'references',mount:entry});}
      if(springer)for(const entry of root.querySelectorAll('.c-article-references__item')){
        const title=springerCitationTitle(entry);
        if(title)found.set(entry,{title,area:'references',mount:entry.querySelector('.c-article-references__text')||entry});
      }
      if(sage)for(const entry of root.querySelectorAll('.citations')){
        const title=sageCitationTitle(entry);
        if(title)found.set(entry,{title,area:'references',mount:entry.querySelector('.citation-content')||entry.querySelector('.citation')||entry});
      }
      for (const title of root.querySelectorAll(titles)) {
        if (title.closest(excluded)) continue;
        const entry = title.closest(rows), text = sourceText(title);
        if (entry && root.contains(entry) && !found.has(entry) && eligible(text)) found.set(entry, { title: text, area: "references" });
      }
      for (const entry of root.querySelectorAll(rows)) {
        if(sage&&entry.closest('.citations')||springer&&entry.closest('.c-article-references__item')||copernicus&&entry.matches('p.ref[id]'))continue;
        if (found.has(entry) || entry.closest(excluded) || entry.querySelector(rows)) continue;
        const text = sourceText(entry), quote = [...text.matchAll(/["“]([^"”]{3,2000})["”]/g)].map(match => match[1]).find(eligible);
        if (quote) { found.set(entry, { title: quote, area: "references" }); continue; }
        const link = [...entry.querySelectorAll('a[href]')].filter(node => !node.closest(excluded)).map(sourceText).find(value => eligible(value) && (value.match(/[a-z]{2,}/gi)?.length || 0) >= 3 && !/^(?:view|show|open|download|find|read|visit|access|available)\b|google scholar|crossref|full text|web of science|pubmed/i.test(value));
        if (link) found.set(entry, { title: link, area: "references" });
      }
    }
    return found;
  }
  function copernicusCitationTitle(entry){
    const citation=entry.querySelector('.mixed-citation');if(!citation)return '';
    const copy=citation.cloneNode(true);copy.querySelectorAll('a.scrollto').forEach(node=>node.remove());
    const links=[...copy.querySelectorAll('a[href]')].filter(node=>URL.canParse(node.getAttribute('href'),document.baseURI)&&/^https?:$/.test(new URL(node.getAttribute('href'),document.baseURI).protocol));
    const doi=links.find(node=>/^(?:dx\.)?doi\.org$/i.test(new URL(node.getAttribute('href'),document.baseURI).hostname)),boundary=doi||links[0];
    const range=document.createRange();range.selectNodeContents(copy);if(boundary)range.setEndBefore(boundary);
    const holder=document.createElement('span');holder.append(range.cloneContents());
    const text=sourceText(holder),separator=/:\s+/.exec(text);if(!separator)return '';
    const body=text.slice(separator.index+separator[0].length).replace(/[,\s]+$/,'');let title='';
    // Copernicus keeps the title and publication in one unstructured citation.
    const numbered=/,\s*\d+(?:\s*\([^)]*\))?\s*,\s*[A-Za-z]?\d+[A-Za-z0-9]*(?:\s*[–—-]\s*[A-Za-z]?\d+[A-Za-z0-9]*)?\s*$/.exec(body);
    if(numbered){
      const leading=body.slice(0,numbered.index);let cut=leading.lastIndexOf(',');
      if(/,\s*(?:and|&)\s+[^,]+$/i.test(leading)){
        const venues=[...leading.matchAll(/,\s*(?:(?:IEEE|ACM)\s+)?(?:Transactions|Proceedings|(?:International\s+)?Journal)\s+(?:of|in|on)\b/gi)];
        if(!venues.length)return '';cut=venues.at(-1).index;
      }
      if(cut>0)title=leading.slice(0,cut);
    }else{
      const tagged=/^(.*),\s*[^,]+\[(?:preprint|data\s*set|code|software)\]$/i.exec(body),report=/,\s*(?:Tech\.\s*rep\.|Technical report)\s*,/i.exec(body);
      if(tagged)title=tagged[1];else if(report)title=body.slice(0,report.index);else if(boundary&&!doi&&!body.includes(','))title=body;
    }
    title=title.trim().replace(/[.\s]+$/,'');return eligible(title)?title:'';
  }
  function scholarTitle(entry,selector){
    for(const link of entry.querySelectorAll(selector)){
      const href=link.getAttribute('href');if(!URL.canParse(href,document.baseURI))continue;
      const url=new URL(href,document.baseURI),title=Y.normalize(url.searchParams.get('title')||'');
      if(url.hostname==='scholar.google.com'&&url.pathname==='/scholar_lookup'&&eligible(title))return title;
    }
    return '';
  }
  function springerCitationTitle(entry){
    const exact=scholarTitle(entry,'a[href*="scholar_lookup"]');
    if(exact)return exact;
    const citation=entry.querySelector('.c-article-references__text');
    if(!citation)return '';
    const text=sourceText(citation),year=/\((?:\d{4}[a-z]?|n\.?\s*d\.?)\)\.?\s*/i.exec(text);
    const firstItalic=citation.querySelector('i,em');
    if(year&&/^In:\s/i.test(text.slice(year.index+year[0].length))&&firstItalic){
      const title=sourceText(firstItalic).replace(/[.\s]+$/,'');
      return eligible(title)?title:'';
    }
    const boundary=citation.querySelector('i,em,a[href]'),range=document.createRange();
    range.selectNodeContents(citation);if(boundary)range.setEndBefore(boundary);
    const node=document.createElement('span');node.append(range.cloneContents());
    const leading=sourceText(node),match=/\((?:\d{4}[a-z]?|n\.?\s*d\.?)\)\.?\s*(.*)$/i.exec(leading);
    const rawTitle=match?match[1]:/^Documentation\s+of\b/i.test(leading)?leading:'';
    // Springer sometimes puts both a chapter title and its book title in one italic span.
    const title=(match&&!rawTitle&&firstItalic?sourceText(firstItalic).split(/\.\s+(?=[A-Z])/)[0]:rawTitle).split(/\s+In:|https?:\/\//i)[0].replace(/[.\s]+$/,'').trim();
    return eligible(title)?title:'';
  }
  function sageCitationTitle(entry){
    const exact=scholarTitle(entry,'.core-xlink-google-scholar a[href]');
    if(exact)return exact;
    const citation=entry.querySelector('.citation-content')||entry.querySelector('.citation')||entry,publication=[...citation.querySelectorAll('em,i')].at(-1);
    let text;
    if(publication){const range=document.createRange();range.selectNodeContents(citation);range.setEndBefore(publication);const node=document.createElement('span');node.append(range.cloneContents());text=sourceText(node);}
    else text=sourceText(citation);
    const match=/\((?:\d{4}[a-z]?|n\.?\s*d\.?)\)\s*(.*)$/i.exec(text);
    if(!match)return '';
    const title=(match[1]||publication&&sourceText(publication)||'').split(/\s+(?:In:|Available at:|Retrieved from:)|https?:\/\//i)[0].replace(/[.\s]+$/,'').trim();
    return eligible(title)?title:'';
  }
  function collect() {
    const found = enabled("references") ? collectReferenceTitles() : new Map();
    for (const [entry, source] of collectRelatedTitles()) if (enabled(source.area)) found.set(entry,source);
    return found;
  }
  function collectBookmarkTitles() {
    const found = collectRelatedTitles(), handled = new Set();
    const referenceLink = (row,candidate) => {
      const links = [...row.querySelectorAll("a[href]")].filter(a=>/^https?:/.test(a.href) && !a.getAttribute("href").startsWith("#"));
      const direct = candidate?.matches("a[href]") ? candidate : candidate?.querySelector("a[href]");
      return (links.includes(direct) ? direct : null) || links.find(a=>/^https?:\/\/(?:dx\.)?doi\.org\//i.test(a.href)) || links.find(a=>/\/science\/article\//.test(a.href) || /^view at publisher$/i.test(sourceText(a)));
    };
    for (const root of document.querySelectorAll(roots)) for (const candidate of root.querySelectorAll(titles)) {
      if (candidate.closest(excluded)) continue;
      const row = candidate.closest(rows), title = sourceText(candidate);
      if (!row || !title || title.length > 2000 || handled.has(row)) continue;
      const link = referenceLink(row,candidate);
      if (link) {found.set(candidate, { title, url: link.href, mount: candidate.matches("a") ? candidate.parentElement : candidate, area: "references" });handled.add(row);}
    }
    for(const [row,reference] of collectReferenceTitles()) if(!handled.has(row)) {
      const link=referenceLink(row,null);
      if(link)found.set(row,{title:reference.title,url:link.href,mount:row,area:"references"});
    }
    return found;
  }
  const libraryIcon = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h4v15H3zM10 4h4v7M10 18v1h4"/><circle cx="17" cy="15" r="4"/><path d="m20 18 3 3"/></svg>';
  function safeReferenceURL(value) {
    if(!value||!URL.canParse(value,document.baseURI))return '';
    const url=new URL(value,document.baseURI);
    return /^https?:$/.test(url.protocol)&&!url.username&&!url.password?url.href:'';
  }
  function referenceDOI(value) {
    let doi=Y.doi(value).replace(/[.,;]+$/,'');
    if(doi.endsWith(')')&&!doi.includes('('))doi=doi.slice(0,-1);
    return /^10\.\d{4,9}\/[^\s<>"'#]+$/.test(doi)?doi:'';
  }
  function referenceIdentity(entry) {
    const dois=new Set(),links=[...entry.querySelectorAll('a[href]')].filter(link=>!link.closest('[data-yanji-ref-library],[data-yanji-ref-translation],.immersive-translate-target-wrapper,.immersive-translate-target-inner,[data-immersive-translate-translation-element],.to-citation,[role=doc-backlink]'));
    for(const link of links){
      const href=safeReferenceURL(link.getAttribute('href'));if(!href)continue;
      const url=new URL(href),path=/\/(?:doi\/(?:(?:abs|full|pdf|epub|reader)\/)?|article\/)(10\.\d{4,9}\/.+)$/i.exec(url.pathname);
      const raw=/^(?:dx\.)?doi\.org$/i.test(url.hostname)?url.pathname.slice(1):path?.[1]||((url.hostname==='scholar.google.com'&&url.pathname==='/scholar_lookup')?url.searchParams.get('doi'):'');
      if(raw)try{const doi=referenceDOI(decodeURIComponent(raw));if(doi)dois.add(doi);}catch(error){if(!(error instanceof URIError))throw error;}
    }
    if(!dois.size)for(const match of sourceText(entry).matchAll(/\b10\.\d{4,9}\/[^\s<>"']+/gi)){const doi=referenceDOI(match[0]);if(doi)dois.add(doi);}
    const doi=dois.size===1?[...dois][0]:'';
    if(doi)return{doi,url:'https://doi.org/'+doi};
    const candidate=entry.querySelector(titles),titleLink=candidate?.closest('a[href]')||candidate?.querySelector('a[href]');
    const eligibleLinks=links.filter(link=>{const url=safeReferenceURL(link.getAttribute('href'));return url&&!/(^|\.)scholar\.google\./i.test(new URL(url).hostname)&&!/(?:google scholar|show references|show abstract|back to|return to)/i.test(sourceText(link));});
    const link=eligibleLinks.includes(titleLink)?titleLink:eligibleLinks.find(link=>/\/science\/article\/|\/doi\/|\/document\//i.test(link.href)||/view at publisher|view article|查看原文|全文/i.test(sourceText(link)))||(eligibleLinks.length===1?eligibleLinks[0]:null);
    return{doi:'',url:link?safeReferenceURL(link.getAttribute('href')):''};
  }
  function collectLibraryReferences() {
    const found=collectReferenceTitles();
    for(const root of document.querySelectorAll(roots)){
      for(const node of root.querySelectorAll(titles)){
        if(node.closest(excluded))continue;const entry=node.closest(rows),title=sourceText(node);
        if(entry&&root.contains(entry)&&!found.has(entry)&&title.length>=3&&title.length<=2000)found.set(entry,{title,area:'references'});
      }
      for(const entry of root.querySelectorAll(rows))if(!found.has(entry)&&!entry.closest(excluded)&&!entry.querySelector(rows)&&referenceIdentity(entry).doi)found.set(entry,{title:'',area:'references'});
    }
    return new Map([...found].map(([entry,source])=>[entry,{...source,...referenceIdentity(entry)}]));
  }
  function closeLibraryPanels(except) {
    for(const row of libraryRecords.values())if(row!==except){
      row.dismissed=true;
      if(row.panel.matches(':popover-open'))row.panel.hidePopover();row.panel.hidden=true;row.button.setAttribute('aria-expanded','false');
    }
  }
  function libraryPanel(row) {
    closeLibraryPanels(row);row.panel.hidden=false;row.button.setAttribute('aria-expanded','true');
    if(!row.panel.matches(':popover-open'))row.panel.showPopover();
    const button=row.button.getBoundingClientRect(),rect=row.panel.getBoundingClientRect();
    row.panel.style.left=Math.max(8,Math.min(innerWidth-rect.width-8,button.right-rect.width))+'px';
    row.panel.style.top=Math.max(8,Math.min(innerHeight-rect.height-8,button.bottom+6))+'px';
  }
  function libraryStatus(row,text) {
    row.panel.replaceChildren();const close=document.createElement('button');close.type='button';close.className='close';close.title='关闭文库查询';close.setAttribute('aria-label',close.title);Y.html(close,Y.icon('close'));close.onclick=event=>{event.preventDefault();event.stopPropagation();closeLibraryPanels();row.button.focus();};const status=document.createElement('div');status.setAttribute('role','status');status.textContent=text;row.panel.append(close,status);libraryPanel(row);
  }
  async function openLibraryItem(row,item) {
    row.button.disabled=true;
    try{await send({type:'REF_LIBRARY_OPEN',key:item.key});row.result={state:'found',items:[item]};row.button.title='在 Zotero 中打开文献';row.button.setAttribute('aria-label',row.button.title);row.button.dataset.state='found';Y.html(row.button,Y.icon('external'));closeLibraryPanels();}
    catch(error){row.result=null;row.button.dataset.state='';row.button.title='查 Zotero 文库';row.button.setAttribute('aria-label',row.button.title);Y.html(row.button,libraryIcon);if(!row.dismissed&&row.host.isConnected)libraryStatus(row,error.message);}
    finally{row.button.disabled=false;}
  }
  async function lookupReference(row) {
    if(row.busy)return;
    if(row.result?.state==='found')return openLibraryItem(row,row.result.items[0]);
    row.busy=true;row.button.disabled=true;closeLibraryPanels();row.dismissed=false;
    try{
      const result=await send({type:'REF_LIBRARY_LOOKUP',doi:row.doi,title:row.title,url:row.url});
      if(!row.host.isConnected||row.dismissed)return;
      if(result.state==='found'&&result.items?.length===1){await openLibraryItem(row,result.items[0]);return;}
      row.result=result;
      if(result.state==='ambiguous'&&result.items?.length){
        libraryStatus(row,'选择文献');
        for(const item of result.items){const choice=document.createElement('button');choice.type='button';choice.className='choice';const title=document.createElement('span');title.textContent=item.title;const detail=document.createElement('small');detail.textContent=[item.authors,item.date].filter(Boolean).join('，');choice.append(title,detail);choice.onclick=event=>{event.preventDefault();event.stopPropagation();openLibraryItem(row,item);};row.panel.append(choice);}
        libraryPanel(row);
      }else{
        libraryStatus(row,'文库中未找到');
        if(row.url){
          const saved=new Set(await send({type:'READ_STATUS',urls:[row.url]}));if(row.dismissed||!row.host.isConnected)return;const save=document.createElement('button');save.type='button';save.className='save';
          const paint=value=>{save.textContent=value?'已加入稍后读':'加入稍后读';save.disabled=value;};paint(saved.has(row.url));
          save.onclick=async event=>{event.preventDefault();event.stopPropagation();save.disabled=true;try{const result=await send({type:'READ_TOGGLE',url:row.url,title:row.title||row.doi,saved:true});paint(result.saved);}catch(error){save.disabled=false;if(!row.dismissed&&row.host.isConnected)libraryStatus(row,error.message);}};row.panel.append(save);libraryPanel(row);
        }
      }
    }catch(error){if(row.host.isConnected&&!row.dismissed)libraryStatus(row,error.message);}
    finally{row.busy=false;row.button.disabled=false;}
  }
  function scanLibrary() {
    const found=collectLibraryReferences();
    for(const[entry,row]of libraryRecords)if(!entry.isConnected||!row.host.isConnected||!found.has(entry)||['title','doi','url'].some(key=>found.get(entry)[key]!==row[key])){if(row.panel.matches(':popover-open'))row.panel.hidePopover();row.host.remove();libraryRecords.delete(entry);}
    for(const[entry,source]of found)if(!libraryRecords.has(entry)){
      const host=document.createElement('span');host.dataset.yanjiRefLibrary='';host.className='notranslate';host.setAttribute('translate','no');const shadow=host.attachShadow({mode:'open'}),style=document.createElement('style');
      style.textContent=`:host{display:inline-flex;float:right;position:relative;vertical-align:middle;margin:0 0 0 4px;line-height:1}*{box-sizing:border-box}button{font:inherit;color:inherit;cursor:pointer;border:.5px solid ${Y.uiColors['--control-line']};border-radius:4px;background:${Y.uiColors['--bg']};padding:4px 8px;min-height:30px}button:hover{background:${Y.uiColors['--element']}}button:focus-visible{outline:1px solid ${Y.uiColors['--text']};outline-offset:2px}button:disabled{cursor:default;opacity:.6}.lookup{display:inline-flex;align-items:center;justify-content:center;min-width:24px;width:24px;min-height:24px;height:24px;padding:4px;border-color:transparent;color:${Y.uiColors['--muted']}}.lookup[data-state=found]{color:${Y.uiColors['--success']}}svg{width:16px;height:16px;pointer-events:none}.panel{position:fixed;inset:auto;margin:0;width:min(300px,calc(100vw - 24px));max-height:min(360px,calc(100vh - 24px));overflow:auto;padding:10px;border:.5px solid ${Y.uiColors['--control-line']};border-radius:5px;background:${Y.uiColors['--bg']};color:${Y.uiColors['--text']};font:13px/1.6 "Segoe UI","Microsoft YaHei",sans-serif;box-shadow:0 3px 12px #0002}.panel[hidden]{display:none}.panel [role=status]{overflow-wrap:anywhere;padding-right:24px}.close{position:absolute;top:5px;right:5px;display:inline-flex;align-items:center;justify-content:center;min-width:24px;width:24px;min-height:24px;height:24px;padding:4px;border-color:transparent}.choice{display:block;text-align:left;width:100%;margin-top:6px;line-height:1.5;overflow-wrap:anywhere}.choice small{display:block;font-size:12px;color:${Y.uiColors['--muted']}}.save{margin-top:8px}`;
      const button=document.createElement('button');button.type='button';button.className='lookup';button.title='查 Zotero 文库';button.setAttribute('aria-label',button.title);button.setAttribute('aria-expanded','false');Y.html(button,libraryIcon);
      const panel=document.createElement('div');panel.className='panel';panel.popover='manual';panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-label','参考文献文库查询');shadow.append(style,button,panel);
      const row={entry,host,button,panel,...source,result:null,busy:false};button.onclick=event=>{event.preventDefault();event.stopPropagation();lookupReference(row);};host.addEventListener('pointerup',event=>event.stopPropagation());
      const mount=source.mount||entry;(mount.matches('a')?mount.parentElement:mount).prepend(host);libraryRecords.set(entry,row);
    }
  }
  document.addEventListener('pointerdown',event=>{if(!event.composedPath().some(node=>node?.hasAttribute?.('data-yanji-ref-library')))closeLibraryPanels();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape')closeLibraryPanels();});
  const progress = () => ({ enabled: active(), found: records.size, done: [...records.values()].filter(row => row.done).length, error: lastError });
  function notify() { send({ type: "REF_PROGRESS", progress: progress() }).catch(error => console.error("研迹参考文献", error)); }
  function clear() {
    generation++;
    observer.disconnect();
    visible.disconnect();
    clearTimeout(timer);
    for (const row of records.values()) row.node?.remove();
    records.clear();
    pending = [];
    lastError = "";
  }
  async function pump() {
    if (working || !active() || document.hidden || lastError) return;
    working = true;
    try {
      while (pending.length && active() && !document.hidden && !lastError) {
        const row = pending.shift(), run = generation;
        if (!row.entry.isConnected || records.get(row.entry) !== row) continue;
        try {
          const text = await send({ type: "REF_TRANSLATE", text: row.title, area: row.area });
          if (run !== generation || !row.entry.isConnected || records.get(row.entry) !== row) continue;
          const node = document.createElement("span");
          node.dataset.yanjiRefTranslation = "";
          node.className = "notranslate";
          node.setAttribute("translate", "no");
          node.lang = "zh-CN";
          node.style.cssText = `display:block;margin:4px 0 0;font:inherit;line-height:1.65;color:${Y.uiColors["--muted"]}`;
          node.textContent = text;
          (row.mount || row.entry).append(node);
          row.node = node;
          row.done = true;
        } catch (error) { if (run === generation && records.get(row.entry) === row && enabled(row.area) && error.code !== "TRANSLATION_CANCELLED") { console.error("研迹文献翻译", error); lastError = error.message; } }
        notify();
      }
    } finally { working = false; }
    if (pending.length && active() && !document.hidden && !lastError) pump();
  }
  const visible = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const row = records.get(entry.target);
      if (entry.isIntersecting && row && !row.queued) { row.queued = true; pending.push(row); visible.unobserve(entry.target); }
    }
    pump();
  }, { rootMargin: "400px" });
  function scan() {
    if (document.hidden) return;
    if (location.href !== currentURL) { clear(); closeLibraryPanels();for(const row of libraryRecords.values())row.host.remove();libraryRecords.clear();currentURL = location.href; observer.observe(document.body, { childList: true, characterData: true, subtree: true }); }
    scanLibrary();
    if(!active())return;
    const found = collect();
    for (const [entry, row] of records) if (!entry.isConnected || (row.node && !row.node.isConnected) || found.get(entry)?.title !== row.title || found.get(entry)?.area !== row.area || found.get(entry)?.mount !== row.mount) { row.node?.remove(); visible.unobserve(entry); records.delete(entry); }
    for (const [entry, source] of found) if (!records.has(entry)) { const row = { entry, ...source, queued: false, done: false }; records.set(entry, row); visible.observe(entry); }
    notify();
    pump();
  }
  const observer = new MutationObserver(mutations => {
    if (document.hidden || !mutations.some(mutation => !(mutation.target.nodeType === Node.ELEMENT_NODE ? mutation.target : mutation.target.parentElement)?.closest(excluded) && (mutation.type === "characterData" || [...mutation.addedNodes, ...mutation.removedNodes].some(node => node.nodeType !== Node.ELEMENT_NODE || !node.matches('[data-yanji-ref-translation],[data-yanji-ref-library]'))))) return;
    clearTimeout(timer);
    timer = setTimeout(scan, 350);
  });
  function apply(next, serviceChanged = true) {
    if (serviceChanged) clear();
    config = { enabled: next.enabled, recommendedEnabled: next.recommendedEnabled || false, citedByEnabled: next.citedByEnabled || false, provider: next.provider };
    lastError = "";
    if(!active()){clear();notify();}
    observer.observe(document.body, { childList: true, characterData: true, subtree: true });scan();
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    const change = changes.referenceTranslation;
    if (area === "local" && change) apply(change.newValue, change.oldValue?.provider !== change.newValue.provider || JSON.stringify(change.oldValue?.credentials) !== JSON.stringify(change.newValue.credentials));
  });
  chrome.runtime.onMessage.addListener((message, sender, respond) => { if (message.type === "REFERENCE_STATUS") respond({ ok: true, data: progress() }); });
  addEventListener("visibilitychange", () => { if (!document.hidden) scan(); });
  globalThis.YanjiReferences = { collect, collectRelatedTitles, collectBookmarkTitles, collectLibraryReferences, sourceText, progress };
  send({ type: "REF_STATE" }).then(apply).catch(error => console.error("研迹参考文献", error));
})();
