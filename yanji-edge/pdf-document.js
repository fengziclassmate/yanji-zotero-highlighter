(() => {
  const clean = text => String(text || "").replace(/\s+/g, " ").trim();
  const articleDOI = value => {
    const normalized = clean(value).replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi\s*:\s*)/i, "").toLowerCase();
    return /^10\.\d{4,9}\/[^\s<>"?#]+$/.test(normalized) ? normalized : "";
  };
  const taylorRelayHost = "www-tandfonline-com-s-289.libdb.csu.edu.cn";
  const taylorRelayOrigin = "https://" + taylorRelayHost;
  function taylorRelayDOI(value) {
    if (!URL.canParse(value)) return "";
    const url = new URL(value);
    if (url.origin !== taylorRelayOrigin || url.username || url.password) return "";
    return /^\/doi\/(?:(?:full|abs|pdf|epdf)\/)?(10\.\d{4,9}\/[^/].*?)\/?$/.exec(url.pathname)?.[1] || "";
  }
  function taylorRelayPDFURL(value, doi) {
    if (!URL.canParse(value)) return null;
    const url = new URL(value);
    if (url.username || url.password || (url.origin !== taylorRelayOrigin && url.origin !== "https://www.tandfonline.com")) return null;
    const requestedDOI = /^\/doi\/(?:pdf|epdf)\/(10\.\d{4,9}\/[^/].*?)\/?$/.exec(url.pathname)?.[1];
    if (requestedDOI?.toLowerCase() !== doi.toLowerCase()) return null;
    url.hostname = taylorRelayHost;
    url.pathname = "/doi/pdf/" + doi;
    return url;
  }
  function ygxbArticleID(value) {
    if (!URL.canParse(value)) return "";
    const url = new URL(value);
    if (url.origin !== "https://www.ygxb.ac.cn" || url.username || url.password) return "";
    return /^\/(?:cn|en)\/article\/(\d+)\/?$/.exec(url.pathname)?.[1] || "";
  }
  function ygxbAttachmentID(value) {
    if (!URL.canParse(value)) return "";
    const url = new URL(value);
    if (url.origin !== "https://www.ygxb.ac.cn" || url.username || url.password) return "";
    if (url.pathname === "/rc-pub/front/front-article/download") {
      const ids = url.searchParams.getAll("id"), types = url.searchParams.getAll("attachType");
      return ids.length === 1 && /^\d+$/.test(ids[0]) && types.length === 1 &&
        /^(?:enhancedpdf|lowqualitypdf)$/.test(types[0]) ? ids[0] : "";
    }
    if (url.searchParams.has("id") || url.searchParams.has("attachType")) return "";
    return /^\/rc-pub\/front\/front-article\/download\/(\d+)\/(?:enhancedpdf|lowqualitypdf)\/[^/]+\.pdf$/i.exec(url.pathname)?.[1] || "";
  }
  function magtechDOI(value, pdf = false) {
    if (!URL.canParse(value)) return "";
    const url = new URL(value);
    if (!["https://www.dqxxkx.cn", "https://dqxxkx.cn", "https://www.progressingeography.com"].includes(url.origin) || url.username || url.password) return "";
    const path = pdf ? /^\/(?:CN|EN)\/PDF\/(10\.\d{4,9}\/[^/].*?)\/?$/i : /^\/(?:CN|EN)\/(10\.\d{4,9}\/[^/].*?)\/?$/i;
    return path.exec(url.pathname)?.[1].toLowerCase() || "";
  }
  function castArticleID(value, pdf = false) {
    if (!URL.canParse(value)) return "";
    const url = new URL(value);
    if (url.origin !== "https://castjournals.cast.org.cn" || url.username || url.password) return "";
    const route = pdf ? /^\/joweb\/chxb\/(?:CN|EN)\/PDF\/(\d+)\/?$/i : /^\/joweb\/chxb\/(?:CN|EN)\/(\d+)\/?$/i;
    return route.exec(url.pathname)?.[1] || "";
  }
  function pdfURL(value) {
    const url=new URL(value);
    const doi=url.hostname==="journals.sagepub.com"&&/^\/doi\/(?:(?:abs|full|pdf|epdf|epub|reader)\/)?(10\.[^?#]+?)\/?$/.exec(url.pathname)?.[1];
    if(doi){url.pathname="/doi/pdf/"+doi;url.searchParams.delete("download")}
    const acm=url.hostname==="dl.acm.org"&&/^\/doi\/(?:(?:abs|full|pdf|epdf)\/)?(10\.[^?#]+?)\/?$/.exec(url.pathname)?.[1];
    if(acm){url.pathname="/doi/pdf/"+acm;url.searchParams.delete("download");}
    const wiley=url.hostname==="onlinelibrary.wiley.com"&&/^\/doi\/(?:(?:abs|full|pdf|epdf|pdfdirect)\/)?(10\.[^?#]+?)\/?$/.exec(url.pathname)?.[1];
    if(wiley){url.pathname="/doi/pdf/"+wiley;url.searchParams.delete("download")}
    return url;
  }
  const monthPattern = /^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/i;
  const monthCodes = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];

  function calendarDate(year, month, day) {
    if (!/^[12]\d{3}$/.test(year)) return "";
    if (month == null) return year;
    const m = monthPattern.test(month) ? monthCodes.indexOf(month.slice(0,3).toLowerCase()) + 1 : Number(month);
    if (!Number.isInteger(m) || m < 1 || m > 12) return "";
    const ym = year + String(m).padStart(2,"0");
    if (day == null) return ym;
    const d = Number(day);
    if (!Number.isInteger(d) || d < 1 || d > new Date(Date.UTC(Number(year),m,0)).getUTCDate()) return "";
    return ym + String(d).padStart(2,"0");
  }

  function date(value) {
    // Keep the publisher's calendar day, even when its timestamp has a time-zone offset.
    const text = clean(value).normalize("NFKC").replace(/[‐‑‒–−⁃]/g,"-")
      .replace(/(\d)(?:st|nd|rd|th)\b/gi,"$1").replace(/\.$/,"");
    let m = /^(\d{4})(?:(\d{2})(\d{2})?)?$/.exec(text);
    if (m) return calendarDate(m[1],m[2],m[3]);
    m = /^(\d{4})\s*[-/.]\s*(\d{1,2})(?:\s*[-/.]\s*(\d{1,2})(?:[T ]\d{1,2}:\d{2}(?::\d{2}(?:[.,]\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?)?$/i.exec(text);
    if (m) return calendarDate(m[1],m[2],m[3]);
    m = /^(\d{4})\s*年(?:\s*(\d{1,2})\s*月(?:\s*(\d{1,2})\s*日?)?)?$/.exec(text);
    if (m) return calendarDate(m[1],m[2],m[3]);
    m = /^(\d{1,2})[\s-]*([A-Za-z]+)\.?[\s,-]*(\d{4})$/.exec(text);
    if (m) return calendarDate(m[3],m[2],m[1]);
    m = /^([A-Za-z]+)\.?[\s-]*(?:(\d{1,2})\s*,?\s*)?(\d{4})$/.exec(text);
    if (m) return calendarDate(m[3],m[1],m[2]);
    m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(text);
    if (m && +m[1] > 12) return calendarDate(m[3],m[2],m[1]);
    if (m && +m[2] > 12) return calendarDate(m[3],m[1],m[2]);
    return "";
  }
  function dated(values,details={}) {
    const dateSources={};
    for(const key of ["accepted","published"])if(values[key])dateSources[key]={type:"web",label:key==="accepted"?"网页接收日期":"网页发表日期",detail:clean(details[key]||"文章日期记录"),value:values[key]};
    return{...values,dateSources};
  }
  function openReviewText(node) {
    if (!node) return "";
    const copy = node.cloneNode(true);
    for (const translated of copy.querySelectorAll(".immersive-translate-target-wrapper,.immersive-translate-target-inner,[data-immersive-translate-translation-element]")) translated.remove();
    return clean(copy.textContent);
  }
  function openReviewDates(root){
    const text=openReviewText;
    const day=value=>date(/^(\d{1,2}\s+[A-Za-z]+\s+\d{4}|\d{4}[-/]\d{1,2}[-/]\d{1,2})/.exec(value)?.[1]||'');
    const main=text(root.querySelector('.forum-meta > .date.item'));
    const published=/^Published\s*:/i.test(main)?day(main.replace(/^Published\s*:\s*/i,'')):'';
    const decisions=[];
    for(const note of root.querySelectorAll('.note[data-id]')){
      const own=selector=>[...note.querySelectorAll(selector)].filter(node=>node.closest('.note')===note);
      if(!/^(?:Final\s+)?Decision$/i.test(text(own('.subheading .invitation')[0])))continue;
      const created=text(own('.subheading .created-date')[0]),accepted=day(created);
      if(!accepted)continue;
      const field=own('.note-content-field').find(node=>/^(?:Decision|Recommendation)\s*:?$/i.test(text(node)));
      const value=text(field?.parentElement.querySelector('.note-content-value'));
      const time=/,\s*(\d{1,2}):(\d{2})/.exec(created);
      decisions.push({day:accepted,stamp:accepted+(time?time[1].padStart(2,'0')+time[2]:'0000'),value,created});
    }
    decisions.sort((a,b)=>b.stamp.localeCompare(a.stamp));
    const latest=decisions[0];
    return dated({published,accepted:latest&&/^accept(?:ed)?(?:$|[\s(:])/i.test(latest.value)?latest.day:''},{published:main,accepted:latest?'Decision '+latest.value+'；Created '+latest.created:''});
  }
  const translatedDates = ".immersive-translate-target-wrapper,.immersive-translate-target-inner,[data-immersive-translate-translation-element],.immersive-translate-target,[data-yanji-ref-translation]";
  const nonArticleDates = [
    "#yanji-root", "script", "style", "template", "noscript", "nav", "[role='doc-bibliography']",
    ".references", ".bibliography", ".ref-list", "#references", "#bibliography", ".c-article-references",
    ".article-section__references", ".reference-list", ".cited-by", "#cited-by", ".citing-articles", "#citing-articles",
    ".related-articles", "#related-articles", ".recommended-articles", "#recommended-articles",
    "[data-section-name='recommended-articles' i]", "[data-section-name='cited-by' i]",
    "[data-testid='recommendations']", "[data-title='References' i]", translatedDates
  ].join(",");
  const wileySite = host => /(^|\.)onlinelibrary\.wiley\.com$/i.test(host);
  const scienceDirectSite = host => /(^|\.)sciencedirect\.com$/i.test(host);
  const dateLabels = {
    accepted: /\b(?:date of acceptance|acceptance date|accepted(?: date| for publication)?(?: on)?)\b|(?:正式)?(?:接收|接受|录用|录稿|接納|接受刊登|錄用)(?:日期|时间|時間)?/i,
    online: /\b(?:available online|first published(?: online)?|published online(?: by Cambridge University Press)?|version of record online|online published|date of publication|early access date|online publication date)\b|(?:网络首发|网络出版|在线出版|在线发表|优先出版|网络发表|上线)(?:日期|时间)?/i,
    published: /\b(?:published|publication date|published in issue)\b|(?:正式出版|纸质出版|出版|发表|刊出)(?:日期|时间)?/i,
    posted: /发布日期|发布时间/
  };
  const historyStamp = /^(?:\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日?|\d{4}\s*[-/.]\s*\d{1,2}\s*[-/.]\s*\d{1,2}|\d{8}|\d{1,2}(?:st|nd|rd|th)?[\s-]*[a-z]{3,9}\.?[\s,-]*\d{4}|[a-z]{3,9}\.?[\s-]*\d{1,2}(?:st|nd|rd|th)?\s*,?\s*\d{4}|\d{1,2}[./-]\d{1,2}[./-]\d{4}|[a-z]{3,9}\.?[\s,]+\d{4})(?!\d)/i;
  function dateFields(text, add) {
    text = clean(text).normalize("NFKC").replace(/[‐‑‒–−⁃]/g,"-");
    for (const [kind,label] of Object.entries(dateLabels)) {
      for (const match of text.matchAll(new RegExp(label.source,"gi"))) {
        const rest = text.slice(match.index + match[0].length).replace(/^\s*(?:on\s+)?[:：]?\s*/i,"");
        const stamp = historyStamp.exec(rest)?.[0];
        if (stamp) add(kind,stamp,clean(text.slice(match.index,text.length-rest.length+stamp.length)));
      }
    }
  }
  function historyText(node) {
    if (!node) return "";
    const copy = node.cloneNode(true);
    for (const child of copy.querySelectorAll(nonArticleDates)) child.remove();
    for (const time of copy.querySelectorAll("time[datetime]")) {
      const raw = time.getAttribute("datetime");
      if (date(raw).length === 8 && !date(time.textContent)) time.textContent = raw.slice(0,10);
    }
    const nodes = copy.ownerDocument.createTreeWalker(copy,NodeFilter.SHOW_TEXT);
    const parts = [];
    while (nodes.nextNode()) parts.push(nodes.currentNode.nodeValue);
    return clean(parts.join(" ")).replace(/\s+([,.:;])/g,"$1");
  }

  function tableHistory(table, add) {
    let headings = [];
    for (const row of table.rows) {
      const cells = Array.from(row.cells,historyText);
      if (cells.length === 2 && date(cells[1])) {
        dateFields(cells.join(" "),add);
        continue;
      }
      if ([...row.cells].some(cell => cell.localName === "th")) headings = cells;
      else if (headings.length === cells.length) {
        cells.forEach((value,i) => dateFields(headings[i]+" "+value,add));
        headings = [];
      }
    }
  }

  function historySelectors(host) {
    const selectors = [".article-history",".articleHistory","#article-history",".publication-history",
      "#publication-history","[data-testid='article-history']","[data-testid='publication-history-item']",
      ".article-dates","#article-dates",".pub-history",".pubhistory",".history-entry",
      ".c-bibliographic-information__list-item",".new_full_Article_history",".mag_yidongduan"];
    if (host === "dl.acm.org") selectors.push(".core-published","#core-history");
    if (host === "journals.sagepub.com") selectors.push(".meta-panel__onlineDate",".details-entry",".epub-sections");
    if (host === "sage.cnpereading.com") selectors.push("main span");
    if (wileySite(host)) selectors.push(".epub-sections",".article-info__history");
    if (host === "ieeexplore.ieee.org") selectors.push(".document-abstract-pubdate",".doc-abstract-pubdate",".doc-abstract-date",".document-abstract-dates");
    if (/(^|\.)springer(?:nature)?\.com$|(^|\.)nature\.com$/i.test(host)) selectors.push("#article-info-content li","#article-info li",".c-article-identifiers__item");
    if (/(^|\.)mdpi\.com$/i.test(host)) selectors.push(".m-accordion__body");
    if (/(^|\.)frontiersin\.org$/i.test(host)) selectors.push(".Summary__dates");
    if (/(^|\.)sciopen\.com$/i.test(host)) selectors.push(".v4-art-main-right-des");
    if (host === "journals.plos.org") selectors.push(".articleinfo > p","#artPubDate");
    if (host === "academic.oup.com") selectors.push(".history-elements",".history-events",".pub-date");
    if (host === "www.cambridge.org") selectors.push(".published-date");
    if (/(^|\.)journal-buildingscities\.org$/.test(host)) selectors.push("span");
    if (host === "www.ygxb.ac.cn") selectors.push(".history-time p");
    if (host === "ch.whu.edu.cn") selectors.push(".article-related li");
    if (host === "castjournals.cast.org.cn") selectors.push("#wenzhang .fjridsh li");
    if (scienceDirectSite(host)) selectors.push(".author-group","#author-group",".ArticleDates",".article-info",".dates");
    return selectors.join(",");
  }

  function structuredHistory(root, host, doi, add) {
    for (const node of root.querySelectorAll("article-meta > history > date[date-type='accepted'],article-meta > pub-date")) {
      if (node.closest(nonArticleDates)) continue;
      const year = clean(node.querySelector("year")?.textContent);
      const month = clean(node.querySelector("month")?.textContent);
      const day = clean(node.querySelector("day")?.textContent);
      const value = node.getAttribute("iso-8601-date") || calendarDate(year,month||undefined,day||undefined);
      const type = node.getAttribute("pub-type") || node.getAttribute("publication-format");
      const kind = node.localName === "date" ? "accepted" : /^(epub|electronic)$/.test(type) ? "online" : "published";
      add(kind,value,"JATS "+kind+" "+value);
    }
    // Only trust structured article data that identifies the same work.
    if (doi) for (const script of root.querySelectorAll('script[type="application/ld+json"]')) {
      if (script.textContent.length > 1000000) continue;
      let data;
      try { data = JSON.parse(script.textContent); }
      catch (error) { if (error instanceof SyntaxError) continue; throw error; }
      const records = Array.isArray(data) ? data : Array.isArray(data?.["@graph"]) ? data["@graph"] : [data];
      for (const record of records) {
        if (!record || ![record["@type"]].flat().some(type => /^(?:Article|ScholarlyArticle|MedicalScholarlyArticle)$/i.test(type))) continue;
        const identifiers = [record.doi,record.identifier,record["@id"],record.sameAs].flat();
        if (!identifiers.some(id => articleDOI(typeof id==="string"?id:id?.value)===doi)) continue;
        add("accepted",record.dateAccepted,"JSON-LD dateAccepted: "+record.dateAccepted);
        add("published",record.datePublished,"JSON-LD datePublished: "+record.datePublished);
      }
    }
    if (host === "castjournals.cast.org.cn") {
      const id=castArticleID(root.URL || root.baseURI);
      if (id) for (const node of root.querySelectorAll("body > div")) {
        const record = node.firstChild?.nodeValue?.trim();
        if (!record?.startsWith("Article(id="+id+",")) continue;
        for (const [key,kind] of [["acceptedDateStr","accepted"],["onlineDateStr","online"],["pubDateStr","published"]]) {
          const stamp = new RegExp("\\b"+key+"=(\\d{4}-\\d{2}-\\d{2})\\b").exec(record)?.[1];
          if (stamp) add(kind,stamp,key+": "+stamp);
        }
      }
    }
  }
  function history(root, host=new URL(root.URL || root.baseURI).hostname, doi="") {
    if (host==="openreview.net" && new URL(root.URL || root.baseURI).pathname==="/forum") return openReviewDates(root);
    const fields = {};
    function add(kind,stamp,detail) {
      const value = date(stamp);
      if (!value) return;
      (fields[kind] ??= new Map()).set(value,detail);
    }
    const taylor = /(^|\.)tandfonline\.com$/i.test(host) || host === taylorRelayHost;
    const primary = taylor ? [...root.querySelectorAll(".itemPageRangeHistory")].filter(node => !node.closest(nonArticleDates)) : [];
    const nodes = primary.length ? primary : root.querySelectorAll(historySelectors(host));
    for (const node of nodes) {
      if (node.closest(nonArticleDates)) continue;
      if (node.localName === "table") {
        tableHistory(node,add);
        continue;
      }
      if (node.matches(".details-entry")) {
        const label = historyText(node.querySelector(".details-label")).replace(/:$/,"");
        const value = historyText(node.querySelector(".details-value"));
        if (/^Online$/i.test(label)) add("online",value,"Online: "+value);
        if (/^Accepted$/i.test(label)) add("accepted",value,"Accepted: "+value);
        continue;
      }
      if (node.textContent.length > 5000) continue;
      if (node.localName === "span" && !/^\s*(?:Accepted on|Published on|First published online)\b/i.test(node.textContent)) continue;
      dateFields(historyText(node),add);
    }
    if (host === "dl.acm.org") {
      const published = historyText(root.querySelector(".core-date-published"));
      add("published",published,published);
    }
    if (scienceDirectSite(host) && !fields.accepted) {
      for (const node of root.querySelectorAll("p,span,li,div")) {
        if (node.children.length > 10 || node.closest(nonArticleDates)) continue;
        const text = node.textContent;
        if (text.length <= 650 && /^\s*(?:Received|Accepted|Available\s+online|Published\s+online|First\s+published)\b/i.test(text)) {
          dateFields(historyText(node),add);
        }
      }
    }
    if (host === "kns.cnki.net") {
      const year = root.querySelector("input#article-year")?.value;
      if (/^(?:19|20)\d{2}$/.test(year)) add("published",year,"知网期刊年份 "+year);
    }
    structuredHistory(root,host,doi,add);
    // Different versions or unrelated cards can coexist. Never guess between tied dates.
    function unique(kind) {
      const list = fields[kind];
      if (!list) return;
      const entries=[...list].sort(([a],[b])=>b.length-a.length);
      const [value,detail]=entries[0];
      if (entries.every(([candidate])=>value.startsWith(candidate))) return {value,detail};
    }
    const acceptance = unique("accepted");
    const publication = unique("online") || unique("published") || unique("posted");
    return dated({accepted:acceptance?.value||"",published:publication?.value||""},
      {accepted:acceptance?.detail,published:publication?.detail});
  }

  function metadataDates(root, ieeeMetadata, allowGeneric) {
    const meta = new Map();
    for (const node of root.querySelectorAll("meta[content]")) {
      if (node.closest(nonArticleDates)) continue;
      const name = node.getAttribute("name") || node.getAttribute("property");
      if (!name || !/date|published_time/i.test(name)) continue;
      const value = date(node.content);
      if (value) {
        const key = name.toLowerCase();
        if (!meta.has(key) || meta.get(key).value.length < value.length) meta.set(key,{value,detail:name+": "+node.content});
      }
    }
    function field(names, ieeeKeys=[]) {
      const options = names.map(name => meta.get(name.toLowerCase())).filter(Boolean);
      for (const key of ieeeKeys) {
        const value = date(ieeeMetadata[key]);
        if (value) options.push({value,detail:"IEEE "+key+": "+ieeeMetadata[key]});
      }
      return options.sort((a,b)=>b.value.length-a.value.length)[0];
    }
    const accepted = field(["citation_acceptance_date","citation_accepted_date","citation_date_accepted",
      "dc.date.accepted","dc.dateAccepted","dcterms.dateAccepted","prism.acceptanceDate","prism.dateAccepted"],
      ["acceptanceDate","dateOfAcceptance","acceptedDate"]);
    const online = field(["citation_online_date","citation_first_online_date","prism.onlineDate","dc.date.available",
      "article:published_time - datetime","article:published_time"],["dateOfPublication"]);
    const published = field(["citation_publication_date","prism.publicationDate","dcterms.issued",
      ...(allowGeneric ? ["citation_date","dc.date","dc.date.issued"] : [])],
      ["displayPublicationDate","publicationDate","publicationYear"]);
    return { accepted, published: online || published };
  }
  // Validation and article metadata always use the full calendar year.
  const namingYear = value => String(value || "").replace(/^20(?=\d{2}$)/, "");
  function namingDateError(day) {
    if (!/^\d{4}(?:\d{2}(?:\d{2})?)?$/.test(day || "")) return "请输入年份、年月或年月日，如 2026、202610、20261027。";
    const year = Number(day.slice(0,4)), month = Number(day.slice(4,6));
    if (!year || (day.length >= 6 && (month < 1 || month > 12))) return "日期无效，请核对年份和月份。";
    if (day.length === 8) {
      const d = Number(day.slice(6));
      if (!d || d > new Date(Date.UTC(year,month,0)).getUTCDate()) return "日期无效，请核对当月天数。";
    }
    return "";
  }
  function filename({prefix, state = "T", important = false, date: day, dateType = "published", journal, keywords = "", title}) {
    if (prefix===undefined?!["T", "G", "L"].includes(state):typeof prefix!=="string"||!prefix||prefix.length>40||!/^[\p{L}\p{N}★↑!+]+(?:-[\p{L}\p{N}★↑!+]+)*$/u.test(prefix))throw Error("文献状态标识无效。");
    if (!["published", "accepted"].includes(dateType)) throw Error("日期类型无效。");
    const dateError = namingDateError(day);
    if (dateError) throw Error(dateError);
    if (!clean(journal) || !clean(title)) throw Error("请填写期刊简称和标题。");
    const safe = value => clean(value).replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim();
    const stamp = namingYear(day.slice(0,4)) + day.slice(4);
    return `${prefix??((important?"S":"")+state)}${stamp}${dateType === "accepted" ? "a" : ""}_${safe(journal)}_（${safe(keywords)}）${safe(title).replace(/[. ]+$/, "")}.pdf`;
  }
  function arxivPaper(value) {
    const id = globalThis.Yanji?.arxivID?.(value);
    if (!id || !URL.canParse(value)) return null;
    const path = /^\/(?:abs|html|pdf)\/(.+?)\/?$/i.exec(new URL(value).pathname);
    if (!path) return null;
    const versioned = path[1].replace(/\.pdf$/i, "");
    const first = id.split("/").at(-1);
    const prefix = /^([0-9]{2})(0[1-9]|1[0-2])/.exec(first);
    const year = (id.includes("/") && Number(prefix?.[1]) >= 91 ? 1900 : 2000) + Number(prefix?.[1]);
    const month = prefix ? String(year) + prefix[2] : "";
    return {id, versioned, month, pdf:"https://arxiv.org/pdf/" + versioned, canonical:"https://arxiv.org/abs/" + versioned};
  }
  function huggingFacePaper(root=document){
    const url=new URL(root.URL||root.baseURI),id=url.hostname==='huggingface.co'&&/^\/papers\/(\d{4}\.\d{4,5}(?:v\d+)?)\/?$/.exec(url.pathname)?.[1];
    if(!id)return null;
    let paper;
    const props=root.querySelector('[data-target="PaperContent"][data-props]')?.getAttribute('data-props');
    if(props)try{const parsed=JSON.parse(props).paper;if(parsed?.id===id)paper=parsed;}catch(error){if(!(error instanceof SyntaxError))throw error;console.warn('Hugging Face 论文元数据格式无效',error.message);}
    const title=clean(typeof paper?.title==='string'?paper.title:root.querySelector('h1')?.textContent);
    const authors=Array.isArray(paper?.authors)?paper.authors.slice(0,100).map(author=>typeof author?.name==='string'?clean(author.name):'').filter(Boolean):[];
    return{id,title,authors,published:typeof paper?.publishedAt==='string'?date(paper.publishedAt):''};
  }
  function aamasEdition(source, venues) {
    const officialPDF = ["https://ifaamas.org", "https://www.ifaamas.org"].includes(source.origin)
      && !source.username && !source.password
      && /^\/Proceedings\/aamas(20\d{2})\/pdfs\/[^/]+\.pdf$/i.exec(source.pathname);
    if (officialPDF) return officialPDF[1];
    if (source.origin !== "https://dl.acm.org") return null;
    const years = new Set();
    let recognized = false;
    for (const venue of venues.map(clean)) {
      const label = /(?:^|\(\s*)AAMAS(?:\s*['’‘]\s*(\d{2})|\s*-?\s*(20\d{2}))?(?=\s*(?:[:：)]|$))/i.exec(venue);
      const proceedings = /^(?:Proc(?:eedings)?\.? of (?:the )?)?(?:(20\d{2}|24th|25th) )?International (?:Joint )?Conference on Autonomous Agents and Multi[- ]?agent Systems\b/i.exec(venue);
      if (!label && !proceedings) continue;
      recognized = true;
      if (label?.[1]) years.add("20" + label[1]);
      if (label?.[2]) years.add(label[2]);
      const edition = proceedings?.[1]?.toLowerCase();
      if (edition) {
        // The official IFAAMAS proceedings identify AAMAS 2025 as the 24th edition and AAMAS 2026 as the 25th.
        years.add(edition === "24th" ? "2025" : edition === "25th" ? "2026" : edition);
      }
    }
    if (!recognized) return null;
    return years.size === 1 ? years.values().next().value : "";
  }
  const conferenceAliases = {
    "ACM-MM":"ACMMM", MM:"ACMMM", SIGKDD:"KDD", SIGSAPTIAL:"SIGSPATIAL",
    ACMSIGGRAPH:"SIGGRAPH", THEWEBCONF:"WWW", WEBCONF:"WWW", ISPRSGEOSPATIALWEEK:"ISPRSGSW"
  };
  const conferenceVenues = [
    ["CIKM", /(?:ACM )?International Conference on Information and Knowledge Management/i],
    ["ICLR", /\bInternational Conference on Learning Representations\b/i],
    ["KDD", /\b(?:SIGKDD|Knowledge Discovery and Data Mining)\b/i],
    ["ACMMM", /\bACM (?:International Conference on Multimedia|MM)\b/i],
    ["SIGSPATIAL", /\b(?:SIGSPATIAL|SIGSAPTIAL|ACM International Conference on Advances in Geographic Information Systems)\b/i],
    ["WWW", /\b(?:The (?:ACM )?Web Conference|International World Wide Web Conference)\b/i],
    ["AAAI", /\bAAAI Conference on Artificial Intelligence\b/i],
    ["ICRA", /\bInternational Conference on Robotics and Automation\b/i],
    ["ICDE", /\bInternational Conference on Data Engineering\b/i],
    ["ICDM", /\bInternational Conference on Data Mining\b/i],
    ["IGARSS", /\bInternational Geoscience and Remote Sensing Symposium\b/i],
    ["IROS", /\bInternational Conference on Intelligent Robots and Systems\b/i],
    ["IJCAI", /\bInternational Joint Conference on Artificial Intelligence\b/i],
    ["UAI", /\bConference on Uncertainty in Artificial Intelligence\b/i],
    ["WACV", /\bWinter Conference on Applications of Computer Vision\b/i],
    ["UBICOMP", /\bInternational (?:Joint )?Conference on Pervasive and Ubiquitous Computing\b/i],
    ["VLDB", /\bInternational Conference on Very Large Data Bases\b/i],
    ["SIGGRAPH", /\b(?:ACM )?SIGGRAPH\b/i],
    ["SIGMOD", /\b(?:ACM SIGMOD|SIGMOD\/PODS|International Conference on Management of Data)\b/i],
    ["ICMSEM", /\bInternational Conference on Management Science and Engineering Management\b/i],
    ["ITQM", /\bInternational Conference on Information Technology and Quantitative Management\b/i],
    ["ISPRSCONGRESS", /\bISPRS Congress\b/i],
    ["ISPRSGSW", /\bISPRS Geospatial Week\b/i],
    ["SPATIALDI", /\bSpatialDI\b/i]
  ];
  function conferenceEdition(venues, abbreviation, published) {
    const canonical = code => conferenceAliases[code] || code;
    const rows = venues.map(clean).filter(Boolean).map(venue => {
      const labeled = /^([A-Z][A-Z0-9-]{1,15}?)\s*(?:['’‘]\s*(\d{2})|-?\s*(20\d{2}))(?=\s|:|$)/.exec(venue);
      const shortLabel = /\(([A-Z][A-Z0-9-]{1,15})\s*(?:(?:20\d{2}|['’‘]\d{2})\s*)?\)\s*$/.exec(venue);
      const known = conferenceVenues.find(([,pattern]) => pattern.test(venue));
      // Acronym and edition must come from venue metadata, never the title of the paper.
      const code = known?.[0] || canonical(labeled?.[1] || shortLabel?.[1] || "");
      const shortYear = labeled?.[2] || (code && /\b[A-Z0-9-]{2,16}\s*['’‘]\s*(\d{2})(?=\W|$)/.exec(venue)?.[1]);
      const years = shortYear ? ["20" + shortYear] : labeled?.[3] ? [labeled[3]] :
        [...venue.matchAll(/\b20\d{2}\b/g)].map(match => match[0]);
      return {code,years};
    });
    const provided = clean(abbreviation).toUpperCase();
    const explicit = /^([A-Z][A-Z0-9-]{1,15}?)(?:\s*['’‘]\s*(\d{2})|\s*(20\d{2}))?$/.exec(provided);
    const series = rows.find(row => row.code)?.code || canonical(explicit?.[1] || "");
    const years = new Set(rows.filter(row => !row.code || row.code === series).flatMap(row => row.years));
    const issuedEdition = explicit && canonical(explicit[1]) === series && (explicit[2] ? "20" + explicit[2] : explicit[3]);
    if (issuedEdition) years.add(issuedEdition);
    const conflict = years.size > 1;
    // SIGMOD can publish proceedings articles in the year before their assigned conference.
    const fallbackYear = series === "SIGMOD" ? "" : published.match(/^20\d{2}/)?.[0] || "";
    const year = conflict ? "" : years.values().next().value || fallbackYear;
    return {series,year,code:series && year ? series + year : "",conflict};
  }
  const articleLinksExcluded = "#yanji-root, .bibliography, .references, .ref-list, #references, #bibliography, #recommended-articles, #cited-by, #citing-articles";
  const supplementsExcluded = articleLinksExcluded + ", nav, footer, [role='navigation'], [role='doc-bibliography'], .c-article-references, .article-section__references, [data-title='References' i], .related-articles, #related-articles, .recommended-articles, .cited-by, .citing-articles, [data-section-name='recommended-articles' i], [data-section-name='cited-by' i]";
  const supplementSection = "#supplementary-information, #supplementary-material, #supplementary-materials, #supplemental-information, #supporting-information, .supplementary-material, .supplementary-information, .supporting-information, .article-section__supporting, .article-section__supplementary, [data-title='Supplementary Information' i], [data-title='Supporting Information' i], [data-title='Supplementary Material' i]";
  const supplementLabel = /^(?:supplements?)(?:\s+\d+)?$|\b(?:supplementary|supplemental|supporting)\s+(?:information|materials?|data|appendi(?:x|ces)|files?|tables?|figures?|documents?|media|videos?|audio|movies?|methods|notes?|software)\b|[补補]充(?:信息|資訊|材料|[数數][据據]|[资資]料|文件|附件)|支持(?:信息|材料|数据)/i;
  const attachmentExtension = /\.(?:pdf|zip|7z|rar|tar|gz|bz2|xz|xls[xmb]?|ods|csv|tsv|docx?|odt|rtf|pptx?|odp|txt|json|xml|mat|nc|tiff?|jpe?g|png|gif|webp|svg|mp4|mov|avi|webm|mp3|wav|m4a)$/i;
  const attachmentFilename = name => !!name && attachmentExtension.test(name) && !/[\\/<>:"|?*\u0000-\u001f]/.test(name);
  function supplementLink(link, base, articleURL, pii, doi) {
    const href = link.getAttribute("href");
    if (!href || href.startsWith("#") || !URL.canParse(href, base)) return null;
    const url = new URL(href, base);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    let path;
    try { path = decodeURIComponent(url.pathname); }
    catch (error) { if (error instanceof URIError) return null; throw error; }
    const leaf = path.split("/").at(-1);
    const wiley = /(^|\.)onlinelibrary\.wiley\.com$/i.test(url.hostname);
    const wileyDownload = wiley && /^\/action\/downloadSupplement$/i.test(path);
    const wileyFile = wiley && /^\/(?:doi\/(?:support|suppl)|store)\/(10\.\d{4,9}\/.+?)\/(?:asset\/)?(?:supinfo|suppl_file|support)\/([^/]+)$/i.exec(path);
    const springerFile = url.hostname === "static-content.springer.com" && /^\/esm\/art:(10\.\d{4,9}\/.+?)\/MediaObjects\/([^/]+)$/i.exec(path);
    const science = /(^|\.)sciencedirect\.com$/i.test(url.hostname) || url.hostname === "ars.els-cdn.com";
    const scienceFile = science && /(?:\/science\/article\/(?:abs\/)?pii\/([A-Z0-9]+)\/mmc\d+(?:\.[^/]+)?\/?$|\/1-s2\.0-([A-Z0-9]+)-mmc\d+(?:\.[^/]+)?(?:\/|$))/i.exec(path);
    const file = wileyDownload && url.searchParams.getAll("file").length === 1 ? url.searchParams.get("file") : leaf;
    const download = link.getAttribute("download") || "";
    const directFile = attachmentFilename(file) || (url.origin === articleURL.origin && attachmentFilename(download) && !/\.html?$/i.test(leaf));
    if (!directFile && !scienceFile && !wileyDownload && !wileyFile && !springerFile) return null;
    const label = clean(link.getAttribute("aria-label") || link.textContent || link.title);
    const specified = supplementLabel.test(label) || supplementLabel.test(link.title) || link.closest(supplementSection);
    if (!specified && !scienceFile && !wileyDownload && !wileyFile && !springerFile) return null;
    if (link.closest(supplementsExcluded)) return false;
    if (scienceFile && (!pii || (scienceFile[1] || scienceFile[2]).toUpperCase() !== pii.toUpperCase())) return false;
    if (wileyDownload && (!doi || !attachmentFilename(file) || url.searchParams.getAll("doi").length !== 1
        || articleDOI(url.searchParams.get("doi")) !== doi || url.searchParams.getAll("file").length !== 1)) return false;
    if ((wileyFile || springerFile) && (!doi || !directFile || articleDOI((wileyFile || springerFile)[1]) !== doi)) return false;
    url.hash = "";
    const filename = [download, file].find(attachmentFilename);
    return {url:url.href, label:label || filename || "补充材料", ...(filename ? {filename} : {})};
  }
  function describe(root = document) {
    const metaEntry=names=>names.map(name=>({name,value:root.querySelector(`meta[name="${name}" i],meta[property="${name}" i]`)?.content})).find(row=>row.value)||{name:"",value:""};
    const meta=names=>metaEntry(names).value;
    const articleURL = new URL(root.URL || root.baseURI);
    const sciencedirect = /(^|\.)sciencedirect\.com$/i.test(articleURL.hostname);
    const knownChallenge = articleURL.origin === "https://ch.whu.edu.cn" && /^\/captcha\/page(?:\/|$)/.test(articleURL.pathname)
      || articleURL.origin === "https://openreview.net" && /^403(?: Forbidden)?$/i.test(clean(root.title))
      || articleURL.origin === "https://ieeexplore.ieee.org" && /IEEE Xplore\s*[-–]\s*Unable to Load Page/i.test(root.title)
        && /(?:Error Code:\s*418\b|Unusual Traffic Detected)/i.test(root.body?.textContent || "");
    if (!meta(["citation_title","dc.title","og:title"]) && (knownChallenge || /Just a moment|Security verification|Access Denied|Problem processing your request|Verifying your browser|Verify you are human|请稍[候后]/i.test(root.title))) return {title:clean(root.title),journal:"",abbreviation:"",published:"",accepted:"",sources:[],supplements:[],blocked:true};
    const sources = new Map();
    const supplements = new Map();
    const hf=huggingFacePaper(root);
    const exportedSource=articleURL.protocol==='file:'?meta(['yanji-source-url']):'';
    const readingSource=exportedSource&&URL.canParse(exportedSource)&&/^https?:$/.test(new URL(exportedSource).protocol)?new URL(exportedSource):null;
    const arxiv = arxivPaper((readingSource || articleURL).href);
    const articlePII = sciencedirect && /^\/science\/article\/(?:abs\/)?pii\/([^/]+)/.exec(articleURL.pathname)?.[1];
    const acmDOI=articleURL.hostname==='dl.acm.org'&&/^\/doi\/(?:(?:abs|full|pdf|epdf)\/)?(10\.[^?#]+?)\/?$/.exec(articleURL.pathname)?.[1];
    const ieee = articleURL.hostname === "ieeexplore.ieee.org";
    const ieeeID = ieee && (/\/document\/(\d+)/.exec(articleURL.pathname)?.[1] || articleURL.searchParams.get("arnumber"));
    const taylorDOI = /(^|\.)tandfonline\.com$/i.test(articleURL.hostname) && /^\/doi\/(?:full|abs|pdf|epdf)\/(10\.[^?#]+)/.exec(articleURL.pathname)?.[1];
    const relayDOI = taylorRelayDOI(articleURL);
    const ygxbID = ygxbArticleID(articleURL);
    const magtechID = magtechDOI(articleURL);
    const castID = castArticleID(articleURL);
    const wileyDOI=articleURL.hostname==='onlinelibrary.wiley.com'&&/^\/doi\/(?:(?:abs|full|pdf|epdf|pdfdirect)\/)?(10\.[^?#]+?)\/?$/.exec(articleURL.pathname)?.[1];
    const mdpi = /(^|\.)mdpi\.com$/i.test(articleURL.hostname) && /^(\/\d{4}-\d{4}\/(\d+)\/\d+\/(\d+))(?:\/|$)/.exec(articleURL.pathname);
    const natureID = /(^|\.)nature\.com$/i.test(articleURL.hostname) && /^\/articles\/([^/.]+)/.exec(articleURL.pathname)?.[1];
    const copernicus = /(^|\.)copernicus\.org$/i.test(articleURL.hostname) && /^\/articles\/(\d+|[IVXLCDM]+(?:-[A-Z0-9]+)+)\/(\d+)\/(\d{4})(?:\/|$)/i.exec(articleURL.pathname);
    const reviewIDs = /(^|\.)openreview\.net$/i.test(articleURL.hostname) ? articleURL.searchParams.getAll("id") : [];
    const reviewID = reviewIDs.length === 1 ? reviewIDs[0] : "";
    const reviewForum=articleURL.hostname==='openreview.net'&&articleURL.pathname==='/forum';
    const sagePDF=pdfURL(articleURL),sageDOI=articleURL.hostname==="journals.sagepub.com"&&/^\/doi\/pdf\/(10\..+)/.exec(sagePDF.pathname)?.[1];
    const natureButtons = natureID ? [...root.querySelectorAll('a[data-track-action="download pdf" i][href]')].map(link => new URL(link.href,root.baseURI)).filter(url => url.hostname === articleURL.hostname && [natureID + ".pdf",natureID + "_reference.pdf"].includes(url.pathname.split("/").at(-1))) : [];
    let ieeeMetadata = {};
    if (ieeeID) for (const script of root.querySelectorAll("script")) {
      const match = script.textContent.match(/(?:xplGlobal|global)\.document\.metadata\s*=\s*(\{[\s\S]*?\})\s*;/);
      if (!match) continue;
      try {
        const parsed = JSON.parse(match[1]);
        if (parsed.articleNumber && ieeeNumber(parsed.articleNumber) !== ieeeNumber(ieeeID)) continue;
        ieeeMetadata = Object.fromEntries(["doi","title","pdfUrl","publicationTitle","displayPublicationDate","dateOfPublication","publicationDate","publicationYear","acceptanceDate","dateOfAcceptance","acceptedDate","volume","issue","startPage","endPage"].filter(key => typeof parsed[key] === "string").map(key => [key,parsed[key]]));
        if(typeof parsed.isJournal==="boolean")ieeeMetadata.isJournal=parsed.isJournal;
        if(Array.isArray(parsed.authors))ieeeMetadata.authors=parsed.authors.slice(0,100).filter(author=>author&&typeof author==="object"||typeof author==="string").map(author=>typeof author==="string"?author:typeof author.name==="string"?author.name:[author.firstName,author.lastName].filter(value=>typeof value==="string").join(" ")).filter(Boolean);
      }
      catch (error) { if (!(error instanceof SyntaxError)) throw error; console.warn("IEEE 页面元数据格式无效", error.message); }
      break;
    }
    const springerDOI = /^link\.(?:springer|springernature)\.com$/i.test(articleURL.hostname)
      && /^\/(?:article|chapter)\/(10\..+?)\/?$/.exec(articleURL.pathname)?.[1];
    const doi = [meta(["citation_doi","dc.identifier.doi","prism.doi"]), ieeeMetadata.doi,
      acmDOI, sageDOI, wileyDOI, taylorDOI, springerDOI, meta(["dc.identifier"])].map(articleDOI).find(Boolean) || "";
    function add(value, label) {
      if (!value || !URL.canParse(value, root.baseURI)) return;
      let url = pdfURL(new URL(value, root.baseURI));
      if (!/^https?:$/.test(url.protocol) || url.username || url.password) return;
      if(hf&&(url.hostname!=="arxiv.org"||!new RegExp("^/pdf/"+hf.id.replace(".","\\.")+"(?:\\.pdf)?$").test(url.pathname)))return;
      if (arxiv && url.href !== arxiv.pdf) return;
      if (ygxbID && ygxbAttachmentID(url) !== ygxbID) return;
      if (magtechID && (url.origin !== articleURL.origin || magtechDOI(url, true) !== magtechID)) return;
      if (castID && castArticleID(url, true) !== castID) return;
      if(acmDOI&&(url.hostname!==articleURL.hostname||url.pathname!=="/doi/pdf/"+acmDOI))return;
      if(sageDOI&&(url.hostname!==articleURL.hostname||url.pathname!=="/doi/pdf/"+sageDOI))return;
      if (ieeeID) {
        if (ieeePDFId(url) !== ieeeID) return;
        if (url.pathname === "/stamp/stamp.jsp") {
          url.pathname = "/stampPDF/getPDF.jsp";
          url.searchParams.set("ref", "");
        }
      }
      if (taylorDOI) {
        if (url.hostname !== articleURL.hostname || !["/doi/pdf/" + taylorDOI,"/doi/epdf/" + taylorDOI].includes(url.pathname)) return;
        url.pathname = "/doi/pdf/" + taylorDOI;
      }
      if (relayDOI) {
        url = taylorRelayPDFURL(url, relayDOI);
        if (!url) return;
      }
      if(wileyDOI&&(url.hostname!==articleURL.hostname||url.pathname!=="/doi/pdf/"+wileyDOI))return;
      if (mdpi) {
        const gateway = url.hostname === articleURL.hostname && url.pathname === mdpi[1] + "/pdf";
        const deployed = /(^|\.)mdpi-res\.com$/i.test(url.hostname) && url.pathname.includes("/article_deploy/") && url.pathname.endsWith("-" + mdpi[2] + "-" + mdpi[3].padStart(5,"0") + ".pdf");
        if (!gateway && !deployed) return;
      }
      if (natureID) {
        const allowed = natureButtons.length ? natureButtons.some(button => url.hostname === button.hostname && url.pathname === button.pathname) : url.hostname === articleURL.hostname && url.pathname === "/articles/" + natureID + ".pdf";
        if (!allowed) return;
      }
      if (copernicus) {
        const filename = articleURL.hostname.split(".")[0] + "-" + copernicus.slice(1).join("-") + ".pdf";
        if (url.origin !== articleURL.origin || url.pathname !== "/articles/" + copernicus.slice(1).join("/") + "/" + filename) return;
      }
      if (reviewID || reviewForum) {
        const ids = url.searchParams.getAll("id");
        if (!reviewID || url.origin !== articleURL.origin || !["/pdf","/attachment"].includes(url.pathname)
            || ids.length !== 1 || ids[0] !== reviewID) return;
        const names = url.searchParams.getAll("name");
        if (url.pathname === "/attachment" && (names.length !== 1 || names[0] !== "pdf")) return;
      }
      if (articlePII && /(^|\.)sciencedirect\.com$/i.test(url.hostname)) {
        const pii = /\/science\/article\/pii\/([^/]+)/.exec(url.pathname)?.[1];
        if (pii && pii !== articlePII) return;
      }
      url.hash = "";
      if (!sources.has(url.href)) sources.set(url.href, {url:url.href, label:clean(label) || "PDF"});
    }
    if (arxiv) add(arxiv.pdf, "arXiv PDF");
    if(hf)add("https://arxiv.org/pdf/"+hf.id,"arXiv PDF");
    for (const url of natureButtons) add(url.href, "文章 PDF");
    add(meta(["citation_pdf_url", "wkhealth_pdf_url"]), "文章 PDF");
    if (ieeeID) {
      for (const frame of root.querySelectorAll('iframe[src],frame[src],embed[src],object[data]')) add(frame.src || frame.data, "文章 PDF");
      add(ieeeMetadata.pdfUrl, "文章 PDF");
    }
    if (castID) {
      for (const link of root.querySelectorAll("a[onclick]")) {
        const handler = link.getAttribute("onclick");
        const href = /^\s*openPDFLink\(\s*event\s*,\s*(["'])([^"']+)\1\s*\)\s*;?\s*$/.exec(handler)?.[2];
        if (href) add(href, link.title || link.textContent);
      }
    }
    for (const link of root.querySelectorAll('a[href]')) {
      if (link.closest(articleLinksExcluded)) continue;
      const href = link.getAttribute("href");
      if (href.startsWith("#")) continue;
      const supplement = supplementLink(link, root.baseURI, articleURL, articlePII, doi);
      if (supplement !== null) {
        if (supplement && !supplements.has(supplement.url)) supplements.set(supplement.url, supplement);
        continue;
      }
      if (/(?:supplement|supporting|附件|补充材料)/i.test(link.textContent + " " + href)) continue;
      if ((ygxbID && ygxbAttachmentID(link.href)) || (magtechID && magtechDOI(link.href, true)) || (castID && castArticleID(link.href, true))) add(href, link.textContent);
      else if (link.type === "application/pdf" || /\.pdf(?:[?#]|$)|\/pdfft(?:[?#]|$)|\/doi\/(?:e?pdf)\/|\/pdf(?:[?#]|$)|\/stamp(?:PDF)?\/(?:stamp|getPDF)\.jsp(?:[?#]|$)/i.test(href)) add(href, link.textContent);
    }
    if (!sources.size) {
      if (ieeeID) add("/stampPDF/getPDF.jsp?tp=&arnumber=" + ieeeID + "&ref=", "文章 PDF");
      else if (taylorDOI || relayDOI) add("/doi/pdf/" + (taylorDOI || relayDOI), "文章 PDF");
      else if (wileyDOI) add("/doi/pdf/" + wileyDOI, "文章 PDF");
      else if (mdpi) add(mdpi[1] + "/pdf", "文章 PDF");
      else if (reviewID && articleURL.pathname === "/forum") add("/pdf?id=" + encodeURIComponent(reviewID), "文章 PDF");
      else if(sageDOI)add("/doi/pdf/"+sageDOI,"文章 PDF");
    }
    const acm=articleURL.hostname==='dl.acm.org',acmBook=acm?root.querySelector('.core-self-citation [typeof="Book"] [property="name"]'):null;
    const authors=[...root.querySelectorAll('meta[name="citation_author" i]')].map(node=>clean(node.content)).filter(Boolean).slice(0,100);
    if(!authors.length&&sciencedirect)for(const node of root.querySelectorAll('.author-group .author, .author-group [data-xocs-content-type="author"]')){
      const name=[node.querySelector('.given-name'),node.querySelector('.surname')].filter(Boolean).map(part=>clean(part.textContent)).filter(Boolean).join(" ");
      if(name&&authors.length<100)authors.push(name);
    }
    if(!authors.length)authors.push(...meta(["citation_authors"]).split(";").map(clean).filter(Boolean).slice(0,100));
    const sageContent=sageDOI?(root.querySelector('iframe.iframe-fixed')?.contentDocument||root):null;
    const sageJournal=clean(sageContent?.querySelector('[typeof="Periodical"] [property="name"]')?.textContent);
    if(!authors.length&&acm)for(const person of root.querySelectorAll('[property="author"][typeof="Person"][role="listitem"]')){
      const name=[person.querySelector('[property="givenName"]'),person.querySelector('[property="familyName"]')].filter(Boolean).map(n=>clean(n.textContent)).join(' ');if(name)authors.push(name);
    }
    if(!authors.length&&sageContent)for(const node of sageContent.querySelectorAll('.authors [typeof="Person"]')){const name=[node.querySelector('[property="givenName"]'),node.querySelector('[property="familyName"]')].filter(Boolean).map(n=>clean(n.textContent)).join(' ');if(name&&authors.length<100)authors.push(name);}
    if (!authors.length) authors.push(...new Set([...root.querySelectorAll('meta[name="dc.creator" i],meta[property="dc.creator" i],meta[name="dcterms.creator" i],meta[property="dcterms.creator" i]')].map(node => clean(node.content)).filter(Boolean)));
    const firstPage=meta(["citation_firstpage"])||ieeeMetadata.startPage||(acm?clean(root.querySelector('[property="pageStart"]')?.textContent):""),lastPage=meta(["citation_lastpage"])||ieeeMetadata.endPage||(acm?clean(root.querySelector('[property="pageEnd"]')?.textContent):"");
    const dates = history(root,articleURL.hostname,doi);
    const declared = metadataDates(root,ieeeMetadata,!sageDOI && !acm);
    // Prefer the precise citation date on abstract pages even in a reduced document view.
    if (arxiv && !declared.published && /^\/abs\//.test(articleURL.pathname)) {
      const citation = root.querySelector('meta[name="citation_date" i]');
      const value = !citation?.closest?.(nonArticleDates) && date(citation?.content);
      if (value) declared.published = {value,detail:"citation_date: "+citation.content};
    }
    const types=[meta(["citation_article_type","citation_type","dc.type","prism.genre"]),...[...root.querySelectorAll('.publication-type,.publicationType,.article-type,[data-testid="article-type"]')].filter(n=>!n.closest('#yanji-root,.references,.bibliography,.ref-list,#recommended-articles,#cited-by')).map(n=>clean(n.textContent))];
    const articleKind=types.some(t=>/^(?:review(?: article)?|literature review|systematic review|综述)$/i.test(t))?'review':types.some(t=>/^(?:data(?: article| paper| descriptor)|dataset|数据集|数据论文)$/i.test(t))?'dataset':'research';
    const stamp = arxiv && /^arXiv:(\S+)\s+\[[^\]]+\]\s+(\d{1,2}\s+[A-Za-z]+\s+\d{4})$/i.exec(clean(root.querySelector("#watermark-tr")?.textContent));
    const stampDate = stamp && stamp[1].toLowerCase() === arxiv.versioned.toLowerCase() ? date(stamp[2]) : "";
    const selectedDates = {}, dateSources = {};
    for (const key of ["accepted","published"]) {
      const published = key === "published";
      const label = published ? "网页发表日期" : "网页接收日期";
      const evidence = dates.dateSources[key];
      const fallback = declared[key];
      let chosen = evidence;
      if (hf) {
        chosen = published && hf.published ? {value:hf.published,type:"web",label:"Hugging Face 原始发布日期",detail:"PaperContent.paper.publishedAt"} : null;
      } else if (!reviewForum && fallback && (!chosen || fallback.value.length > chosen.value.length && fallback.value.startsWith(chosen.value))) {
        chosen = {...fallback,type:readingSource?"pdf-reader":"web",label:readingSource?"PDF 阅读页日期":label};
      }
      if (published && !chosen && arxiv && (stampDate || arxiv.month)) {
        chosen = {value:stampDate || arxiv.month,type:"web",label:stampDate?"arXiv 提交日期":"arXiv 首次提交年月",
          detail:stampDate?clean(root.querySelector("#watermark-tr").textContent):"arXiv:"+arxiv.id};
      }
      selectedDates[key] = chosen?.value || "";
      if (chosen) dateSources[key] = chosen;
    }

    const reviewEdition = reviewForum && /^ICLR\s+(20\d{2})\s+(?:Poster|Oral|Spotlight|Accepted)$/i
      .exec(openReviewText(root.querySelector(".forum-meta > .item:nth-child(2)")))?.[1];
    const reviewVenue = reviewEdition ? "ICLR " + reviewEdition : "";
    const conferenceTitle=meta(["citation_conference_title"])||reviewVenue, journalTitle=meta(["citation_journal_title"]);
    const bookTitle=clean(acmBook?.textContent);
    const journal=clean((hf||arxiv?"arXiv":"")||journalTitle||conferenceTitle||meta(["prism.publicationName","dc.source"])||ieeeMetadata.publicationTitle||sageJournal||bookTitle);
    const providedAbbreviation=clean(meta(["citation_journal_abbrev","citation_journal_abbreviation","prism.abbreviation"]));
    const aamasYear = aamasEdition(readingSource || articleURL, [bookTitle, conferenceTitle, journal, providedAbbreviation]);
    const aamas = aamasYear !== null;
    const conferencePaper = aamas || Boolean(reviewVenue || conferenceTitle && !journalTitle || ieeeMetadata.isJournal === false || acmBook ||
      /^Proceedings of the AAAI Conference on Artificial Intelligence$/i.test(journalTitle));
    const edition = conferencePaper && !aamas
      ? conferenceEdition([bookTitle, conferenceTitle, reviewVenue, ieeeMetadata.publicationTitle, journal], providedAbbreviation, reviewForum ? "" : selectedDates.published)
      : null;
    const conferenceYear = aamas ? aamasYear : edition?.year || "";
    const conferenceCode = aamas ? conferenceYear && "AAMAS" + conferenceYear : edition?.code || "";

    return {
      doi,
      title:clean(hf?.title||meta(["citation_title", "dc.title"]) || ieeeMetadata.title || (!acm?meta(["og:title"]):"") || (acm?root.querySelector("h1")?.textContent:"") || root.title),
      journal:journal||(aamas?"Proceedings of the International Conference on Autonomous Agents and Multiagent Systems":""),
      abbreviation:hf||arxiv?"arXiv":aamas?"AAMAS":edition?.series||providedAbbreviation,
      published:selectedDates.published,
      accepted:selectedDates.accepted,
      dateSources,
      articleKind,
      sourceHost:readingSource?.hostname||articleURL.hostname,
      conferenceYear,
      ...(conferenceCode?{conferenceCode}:{}),
      ...(edition?.conflict?{conferenceEditionConflict:true}:{}),
      preferBrowserDownload:!!mdpi || !!hf || ((!!ygxbID || !!magtechID || !!castID) && sources.size > 0),
      canonical:(hf?"https://arxiv.org/abs/"+hf.id:"")||arxiv?.canonical||readingSource?.href||root.querySelector('link[rel="canonical"]')?.href||articleURL.href,
      hasMetadata:!!(hf?.title||meta(["citation_title","dc.title"])||ieeeMetadata.title||ieeeMetadata.publicationTitle||sageJournal||acmBook||conferenceCode),
      itemType:hf||arxiv?"preprint":conferencePaper?"conferencePaper":/(^|\.)arxiv\.org$/i.test(articleURL.hostname)?"preprint":"journalArticle",
      authors:hf?hf.authors:authors.length?authors.slice(0,100):ieeeMetadata.authors||[],
      volume:clean(meta(["citation_volume"])||ieeeMetadata.volume),issue:clean(meta(["citation_issue"])||ieeeMetadata.issue),
      pages:firstPage+(lastPage&&lastPage!==firstPage?"-"+lastPage:""),issn:clean(meta(["citation_issn"])),
      sources:[...sources.values()].slice(0, 12),
      supplements:[...supplements.values()].filter(attachment => !sources.has(attachment.url))
    };
  }
  async function prepare(root=document) {
    let info=describe(root);
    const address=new URL(root.URL||root.baseURI);
    if(address.hostname==='journals.sagepub.com'&&/^\/doi\/(?:epub|reader)\//.test(address.pathname)&&!info.blocked&&!info.accepted&&!info.published){
      let observer,timer;
      try{await new Promise(resolve=>{const done=()=>{clearTimeout(timer);observer.disconnect();resolve()};observer=new MutationObserver(()=>{const dates=history(root);if(dates.accepted||dates.published)done()});observer.observe(root.documentElement,{subtree:true,childList:true,characterData:true});timer=setTimeout(done,5000);const dates=history(root);if(dates.accepted||dates.published)done()});info=describe(root)}finally{clearTimeout(timer);observer?.disconnect()}
    }
    if(!info.accepted && wileySite(address.hostname)){
      const details=root.querySelector('article[data-details]')?.getAttribute('data-details');
      if(!details)return info;
      const article=new URL(root.URL||root.baseURI),url=new URL(details,article),doi=/^\/doi\/(?:(?:abs|full)\/)?(10\..+?)\/?$/.exec(article.pathname)?.[1];
      if(url.origin!==article.origin||url.pathname!=='/action/ajaxShowPubInfo'||url.searchParams.get('doi')?.toLowerCase()!==doi?.toLowerCase())throw Error('期刊文章信息地址不匹配。');
      const response=await fetch(url.href,{credentials:'same-origin',signal:AbortSignal.timeout(6000)});
      if(!response.ok)throw Error('期刊文章信息读取失败（'+response.status+'）。');
      const parsed=new DOMParser().parseFromString(await response.text(),'text/html'),dates=history(parsed,article.hostname);
      return {...info,accepted:dates.accepted||info.accepted,published:dates.published||info.published,dateSources:{...info.dateSources,...dates.dateSources}};
    }
    if(info.accepted||!/(^|\.)sciencedirect\.com$/i.test(new URL(root.URL||root.baseURI).hostname))return info;
    const visible=n=>n.getClientRects().length>0&&getComputedStyle(n).visibility!=='hidden';
    const candidates=[...root.querySelectorAll('.author-group button,#author-group button,button[data-aa-name="show-more"],button#show-more-btn')].filter(n=>visible(n)&&/^(?:show more|显示更多|展开更多)$/i.test(clean(n.textContent)));
    const buttons=candidates.length?candidates:[...root.querySelectorAll('button,[role="button"]')].filter(n=>visible(n)&&/^(?:show more|显示更多|展开更多)$/i.test(clean(n.textContent))&&!n.closest('#yanji-root,.references,.bibliography,.ref-list'));
    if(buttons.length!==1)return info;
    const button=buttons[0],expanded=button.getAttribute('aria-expanded');
    if(expanded==='true')return info;
    let observer,timer;
    try{
      await new Promise(resolve=>{
        const done=()=>{clearTimeout(timer);observer.disconnect();resolve()};
        observer=new MutationObserver(()=>{if(history(root).accepted)done()});
        observer.observe(root.body,{subtree:true,childList:true,characterData:true});
        timer=setTimeout(done,1800);button.click();if(history(root).accepted)done();
      });
      info=describe(root);
    }finally{
      clearTimeout(timer);observer?.disconnect();
      if(button.isConnected&&(button.getAttribute('aria-expanded')==='true'||/^(?:show less|收起)$/i.test(clean(button.textContent))))button.click();
    }
    return info;
  }
  function ieeeURL(value) {
    if (!value || !URL.canParse(value)) return;
    const url = new URL(value);
    if (url.origin === "https://ieeexplore.ieee.org" && !url.username && !url.password) return url;
  }
  function ieeeNumber(value) {
    const digits = String(value ?? "");
    return /^\d{1,12}$/.test(digits) ? digits.replace(/^0+(?=\d)/, "") : undefined;
  }
  function ieeeArticleId(value) {
    const url = ieeeURL(value);
    if (url) return ieeeNumber(/^\/(?:abstract\/)?document\/(\d+)\/?$/i.exec(url.pathname)?.[1]);
  }
  function ieeePDFId(value) {
    const url = ieeeURL(value);
    if (!url) return;
    if (/^\/(?:stamp\/stamp|stampPDF\/getPDF)\.jsp$/i.test(url.pathname)) {
      const ids = url.searchParams.getAll("arnumber");
      return ids.length === 1 ? ieeeNumber(ids[0]) : undefined;
    }
    const id = /^\/ielx?\d+\/(?:\d+\/)+(\d+)\.pdf$/i.exec(url.pathname)?.[1];
    const ids = url.searchParams.getAll("arnumber");
    if (ids.length && (ids.length !== 1 || ieeeNumber(ids[0]) !== ieeeNumber(id))) return;
    return ieeeNumber(id);
  }
  async function articleTab(tab) {
    const url = new URL(tab.url);
    const ieeeId = ieeePDFId(url);
    if (ieeeId) {
      const articles = (await chrome.tabs.query({})).filter(row => row.incognito === tab.incognito && ieeeArticleId(row.url) === ieeeId);
      return articles.find(row => row.id === tab.openerTabId) ||
        articles.find(row => row.windowId === tab.windowId) || articles[0] || tab;
    }
    if(url.hostname==='onlinelibrary.wiley.com'&&/^\/doi\/(?:pdf|epdf|pdfdirect)\/10\./.test(url.pathname)){
      const article=(await chrome.tabs.query({windowId:tab.windowId})).find(row=>{
        if(!row.url||!URL.canParse(row.url))return false;
        const other=new URL(row.url);
        return other.hostname===url.hostname&&!/^\/doi\/(?:pdf|epdf|pdfdirect)\//.test(other.pathname)&&pdfURL(other).pathname===pdfURL(url).pathname;
      });
      if(!article)throw Error("请先打开这份 PDF 对应的文章正文页。");
      return article;
    }
    if(url.hostname==="journals.sagepub.com"&&/^\/doi\/pdf\/10\./.test(url.pathname)){
      const article=(await chrome.tabs.query({windowId:tab.windowId})).find(row=>{
        if(!row.url||!URL.canParse(row.url))return false;
        const other=new URL(row.url);
        return other.hostname===url.hostname&&other.pathname!==url.pathname&&pdfURL(other).pathname===url.pathname;
      });
      if(!article)throw Error("请先打开这份 PDF 对应的文章正文页。");
      return article;
    }
    const pii = url.origin === "https://pdf.sciencedirectassets.com" && !url.username && !url.password
      && /\/1-s2\.0-([^/]+)\/main\.pdf$/i.exec(url.pathname)?.[1];
    if (!pii) return tab;
    const articles = (await chrome.tabs.query({})).filter(row => {
      if (row.incognito !== tab.incognito || !URL.canParse(row.url)) return false;
      const source = new URL(row.url);
      return ["https://www.sciencedirect.com","https://sciencedirect.com"].includes(source.origin)
        && !source.username && !source.password && source.pathname.replace(/\/$/,"") === "/science/article/pii/" + pii;
    });
    const article = articles.find(row => row.id === tab.openerTabId)
      || articles.find(row => row.windowId === tab.windowId) || articles[0];
    if (!article) throw Error("请先打开这份 PDF 对应的文章正文页。");
    return article;
  }
  const pdfAddress=value=>!!ieeePDFId(value)||/\.pdf(?:[?#]|$)|\/doi\/(?:pdf|epdf|pdfdirect)\/|\/pdf(?:[/?#]|$)/i.test(value||'');
  const readerTab=tab=>!!tab?.url?.startsWith(chrome.runtime.getURL('reader.html'));
  async function sendTab(tabId,message){
    const tab=await chrome.tabs.get(tabId);
    return readerTab(tab)?chrome.runtime.sendMessage({...message,targetReaderTab:tabId}):chrome.tabs.sendMessage(tabId,message);
  }
  async function readTab(tabId, type = "PDF_DOCUMENT") {
    const tab = await chrome.tabs.get(tabId);
    if (tab.frozen || tab.discarded) await chrome.tabs.update(tabId, {active:true});
    let timer;
    try {
      return await Promise.race([
        sendTab(tabId, {type}),
        new Promise((resolve,reject) => { timer = setTimeout(() => reject(Error("文章页未响应，请切回文章页并刷新后重试。")), 10000); })
      ]);
    } finally { clearTimeout(timer); }
  }
  globalThis.YanjiPDFDocument = {huggingFacePaper,arxivPaper,describe, prepare, filename, namingYear, namingDateError, date, readTab, sendTab,readerTab,articleTab,pdfAddress,pdfURL,taylorRelayDOI,taylorRelayPDFURL,ygxbArticleID,ygxbAttachmentID,magtechDOI,dqxxkxDOI:magtechDOI,castArticleID,ieeePDFId,ieeeArticleId};
})();
