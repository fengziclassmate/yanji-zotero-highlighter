(() => {
  const Z=YanjiZotero,Y=Yanji;
  const titleKey=value=>value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
  function reference(value){
    if(!value||typeof value!=="object")throw Error("引用信息无效。");
    const doi=value.doi??"",title=value.title??"",url=value.url??"";
    if(typeof doi!=="string"||doi.length>300||typeof title!=="string"||title.length>2000||typeof url!=="string"||url.length>4000)throw Error("引用信息无效。");
    const normalized=Y.doi(doi);
    if(normalized&&!/^10\.\d{4,9}\/\S+$/.test(normalized))throw Error("引用 DOI 无效。");
    if(!normalized&&titleKey(title).length<3)throw Error("这条引用缺少可查询的 DOI 或完整标题。");
    return{doi:normalized,title:title.trim()};
  }
  async function lookup(value){
    const ref=reference(value);await Z.connect();
    let items=ref.doi?await Z.findDOI(ref.doi):await Z.search(ref.title);
    items=items.filter(item=>/^[A-Z0-9]{8}$/.test(item.key)&&(ref.doi?Y.doi(item.doi)===ref.doi:typeof item.title==="string"&&titleKey(item.title)===titleKey(ref.title)));
    const rows=[...new Map(items.map(item=>[item.key,{key:item.key,title:item.title,doi:item.doi||"",date:item.date||"",authors:item.authors||""}])).values()];
    return{state:rows.length===1?"found":rows.length?"ambiguous":"missing",items:rows.slice(0,20)};
  }
  async function open(key){
    if(typeof key!=="string"||!/^[A-Z0-9]{8}$/.test(key))throw Error("文献标识无效。");
    await Z.connect();return Z.write("../yanji/library-tools","POST",{action:"open-item",itemKey:key});
  }
  globalThis.YanjiReferenceLibrary={lookup,open,reference};
})();
