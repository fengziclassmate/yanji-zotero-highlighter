(() => {
  const Y = globalThis.Yanji;
  const title = "研迹网页标注";
  const heading = "<h2>" + title + "</h2>";
  const failure = (message,code) => Object.assign(new Error(message),{code});
  function requireHTML(value) {
    if(typeof value!=="string")throw failure("模板笔记内容格式无效。","TEMPLATE_NOTE_FORMAT");
    return value;
  }
  function headingText(value) {
    return value.replace(/<[^>]*>/g,"").replace(/&#(x[0-9a-f]+|\d+);?/gi,(match,number)=>{
      const code=number[0].toLowerCase()==="x"?parseInt(number.slice(1),16):Number(number);
      return code>0&&code<=0x10ffff?String.fromCodePoint(code):"\ufffd";
    }).replace(/&(?:nbsp|Tab|NewLine);/gi," ").replace(/\s+/g,"");
  }
  function markers(html) {
    requireHTML(html);
    // Mask non-rendered source without changing offsets into the original note.
    const visible=html.replace(/<!--[\s\S]*?-->|<(script|style|textarea|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,value=>" ".repeat(value.length));
    return [...visible.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2\s*>/gi)].filter(match=>headingText(match[1])===title);
  }
  function split(html) {
    const found=markers(html);
    if(!found.length)throw failure("这份模板笔记缺少“研迹网页标注”分隔标题，已停止覆盖。","TEMPLATE_MARKER_MISSING");
    if(found.length!==1)throw failure("这份模板笔记有多个“研迹网页标注”分隔标题，已停止覆盖。","TEMPLATE_MARKER_AMBIGUOUS");
    return {prefix:html.slice(0,found[0].index),managed:html.slice(found[0].index)};
  }
  function plan(settings,parent,annotations,prefix="") {
    requireHTML(prefix);
    if(markers(prefix).length)throw failure("模板或人工区已含保留标题“研迹网页标注”，请使用其他标题。","TEMPLATE_MARKER_CONFLICT");
    const managed=heading+Y.renderManaged(settings,parent,annotations,{header:false});
    if(markers(managed).length!==1)throw failure("标注分类与保留标题“研迹网页标注”冲突，请更改分类名称。","TEMPLATE_MARKER_CONFLICT");
    const html=prefix+managed;
    if(html.length>Y.noteLimit)throw failure("模板、人工内容与网页摘录已超过一份笔记的安全长度，内容未截断，也未覆盖原笔记。","NOTE_TOO_LONG");
    return {html,prefix,managed,length:html.length};
  }
  const hasMarker=html=>markers(html).length>0;
  globalThis.YanjiTemplateNotes={title,heading,plan,split,hasMarker,isTemplate:hasMarker};
})();
