(() => {
 const maxCell=50000,reserved=new Set(['__proto__','constructor','prototype']);
 const columns=[
  {id:'problem',label:'研究问题',aliases:['研究问题','科学问题','研究目的','问题定义','Research Question','Research Questions','Problem','Problem Definition']},
  {id:'data',label:'数据',aliases:['数据','数据集','实验数据','数据、材料与来源','Data','Dataset','Datasets']},
  {id:'method',label:'方法',aliases:['方法','研究方法','方法论','方法、关键步骤与假设','Method','Methods','Methodology']},
  {id:'results',label:'结果',aliases:['结果','实验结果','结论','主要发现与核心结论','关键图表、结果与证据','Results','Result','Conclusion','Conclusions']},
  {id:'contribution',label:'贡献',aliases:['贡献','主要贡献','创新点','创新与贡献','Innovation','Innovations','Contribution','Contributions']},
  {id:'limitations',label:'局限',aliases:['局限','局限性','研究局限','不足','疑问、竞争解释与改进','Limitations','Limitation','Shortcomings']},
  {id:'insight',label:'个人启发',aliases:['个人启发','个人思考','我的思考','个人总结','我的总结','思考启发','与我的研究的联系','我的研究问题 · 可借用的内容','阅读收获 · 判断变化与可复用材料','Personal Summary','Thought Inspiration']}
 ];
 const entity={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ensp:' ',emsp:' ',thinsp:' ',ndash:'–',mdash:'—',hellip:'…',bull:'•'};
 function decode(value){return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(all,key)=>{if(key[0]!=='#')return entity[key.toLowerCase()]??all;const code=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));return code>0&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff)?String.fromCodePoint(code):'\ufffd'});}
 function plain(value){return decode(value.replace(/<!--[\s\S]*?-->|<(script|style|textarea|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'').replace(/<br\b[^>]*>|<\/(?:p|div|li|blockquote|tr|h[1-6])\s*>/gi,'\n').replace(/<li\b[^>]*>/gi,'• ').replace(/<\/?(?:td|th)\b[^>]*>/gi,'\t').replace(/<[^>]*>/g,'')).replace(/[\u200b\ufeff]/g,'').replace(/[ \t]+/g,' ').replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim();}
 const headingKey=value=>plain(String(value)).normalize('NFKC').toLowerCase().replace(/^[\s\d\p{P}\p{S}]+/u,'').replace(/[^\p{L}\p{N}]/gu,'');
 function meaningful(text){return text.split('\n').map(v=>v.trim()).filter(Boolean).filter(line=>{const clean=line.replace(/^[\s•\-\[\(（<]+|[\s\]\)）>]+$/g,'');return clean&&!/^(?:待填写|待补充|在此填写|点击填写|写在这里|请在此填写|请输入(?:内容)?|TODO|TBD|Brief bullet points(?: here)?|Write (?:here|your notes here)|Enter (?:text|notes) here|Placeholder|[xX×]{2,}|[.。…_\-\s]+)[.。…:：!！\s]*$/i.test(clean);}).join('\n').trim();}
 function validateColumns(value=columns){if(!Array.isArray(value)||!value.length||value.length>16)throw Error('比较字段须为 1–16 列。');const seen=new Set();return value.map(c=>{if(!c||typeof c.id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(c.id)||reserved.has(c.id)||seen.has(c.id)||typeof c.label!=='string'||!c.label.trim()||c.label.length>80)throw Error('比较字段格式无效。');seen.add(c.id);const aliases=c.aliases??[];if(!Array.isArray(aliases)||aliases.length>30||aliases.some(v=>typeof v!=='string'||v.length>120))throw Error('字段别名格式无效。');return{id:c.id,label:c.label.trim(),aliases:[...new Set([c.label.trim(),...aliases.map(v=>v.trim()).filter(Boolean)])],hidden:c.hidden===true};});}
 function headingMatches(heading,cols){const key=headingKey(heading);return cols.filter(c=>c.aliases.some(a=>headingKey(a)===key));}
 function noteSections(note){
  if(!note||typeof note.key!=='string'||!/^[A-Z0-9]{8}$/.test(note.key)||typeof note.html!=='string'||note.html.length>200000)throw Error('笔记内容格式无效或过长。');
  let html=note.html.replace(/<!--[\s\S]*?-->|<(script|style|textarea|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,v=>' '.repeat(v.length));
  const headings=()=>[...html.matchAll(/<h([1-6])\b(?:"[^"]*"|'[^']*'|[^'">])*?>([\s\S]*?)<\/h\1\s*>/gi)];
  const managed=headings().find(m=>Number(m[1])===2&&headingKey(m[2])==='研迹网页标注');
  if(managed)html=html.slice(0,managed.index);
  else if(note.managed){const summary=headings().find(m=>Number(m[1])===2&&['我的总结','我的总结手写保留'].includes(headingKey(m[2])));if(!summary)return[];html=html.slice(summary.index);}
  const heads=headings(),sections=[],stack=[];
  function blocks(segment,parent,level){
   const found=[];let body=segment.replace(/<tr\b(?:"[^"]*"|'[^']*'|[^'">])*?>([\s\S]*?)<\/tr\s*>/gi,(all,inner)=>{const cells=[...inner.matchAll(/<t[dh]\b(?:"[^"]*"|'[^']*'|[^'">])*?>([\s\S]*?)<\/t[dh]\s*>/gi)].map(m=>plain(m[1]));if(cells.length<2||!cells[0]||cells[0].length>120)return all;found.push({heading:cells[0],text:meaningful(cells.slice(1).join('\n')),parent,level,kind:'table',noteKey:note.key});return ' ';});
   body=body.replace(/<p\b(?:"[^"]*"|'[^']*'|[^'">])*?>\s*<(strong|b)\b[^>]*>([\s\S]*?)<\/\1\s*>([\s\S]*?)<\/p\s*>/gi,(all,tag,label,tail)=>{const name=plain(label).replace(/[:：]\s*$/,'').trim(),text=meaningful(plain(tail).replace(/^[:：]\s*/,''));if(!name||name.length>120||!text)return all;found.push({heading:name,text,parent,level,kind:'label',noteKey:note.key});return ' ';});
   return{text:meaningful(plain(body)),found};
  }
  const pre=blocks(html.slice(0,heads[0]?.index??html.length),null,2);sections.push(...pre.found);
  for(let i=0;i<heads.length;i++){
   const h=heads[i],level=Number(h[1]);while(stack.length&&sections[stack.at(-1)].level>=level)stack.pop();
   const node={heading:plain(h[2]),text:'',noteKey:note.key,level,parent:stack.at(-1)??null,kind:'heading'},index=sections.length;sections.push(node);stack.push(index);
   const b=blocks(html.slice(h.index+h[0].length,heads[i+1]?.index??html.length),index,level+1);node.text=b.text;sections.push(...b.found);
  }
  return sections;
 }
 function remapRow(row,values=columns){
  const cols=validateColumns(values),sections=row.sourceSections||[];
  if(!Array.isArray(sections)||sections.length>5000||sections.some((s,i)=>!s||typeof s.heading!=='string'||s.heading.length>2000||typeof s.text!=='string'||s.text.length>50000||!/^[A-Z0-9]{8}$/.test(s.noteKey)||!Number.isInteger(s.level)||s.level<1||s.level>7||s.parent!==null&&(!Number.isInteger(s.parent)||s.parent<0||s.parent>=i||sections[s.parent].level>=s.level)))throw Error('笔记章节结构无效或内容过多，请分组比较。');
  const matches=sections.map(s=>s.level===1?[]:headingMatches(s.heading,cols)),ambiguous=matches.map(found=>found.length>1),mapped=matches.map(found=>found.length===1?found[0].id:null),children=sections.map(()=>[]),cells=Object.fromEntries(cols.map(c=>[c.id,{text:'',sources:[]}])) ,unmappedHeadings=[];
  for(let i=0;i<sections.length;i++){const p=sections[i].parent;if(p!==null&&Number.isInteger(p)&&p>=0&&p<i)children[p].push(i);}
  function content(index,field){const node=sections[index],parts=[node.text];for(const child of children[index]){if(ambiguous[child]||mapped[child]&&mapped[child]!==field)continue;const value=content(child,field);if(value)parts.push(sections[child].heading+'\n'+value);}return meaningful(parts.filter(Boolean).join('\n'));}
  for(let i=0;i<sections.length;i++){
   const section=sections[i],field=mapped[i];if(!field){if(section.level>=2&&section.heading&&section.heading.length<=80)unmappedHeadings.push({heading:section.heading,noteKey:section.noteKey});continue;}
   let ancestor=section.parent,same=false;while(ancestor!==null&&ancestor!==undefined){if(mapped[ancestor]===field){same=true;break;}ancestor=sections[ancestor]?.parent;}if(same)continue;
   const text=content(i,field);if(!text)continue;const cell=cells[field];cell.text+=(cell.text?'\n\n':'')+text;cell.sources.push({noteKey:section.noteKey,heading:section.heading});
   if(cell.text.length>maxCell)throw Error('比较字段内容超过 50000 字符，请减少所选笔记。');
  }
  const overrides={};for(const [key,value]of Object.entries(row.overrides||{}))if(!reserved.has(key)&&typeof value==='string')overrides[key]=value;
  return{...row,cells,overrides,unmappedHeadings:[...new Map(unmappedHeadings.map(x=>[x.noteKey+'|'+x.heading,x])).values()]};
 }
 function extractItem(item,values=columns){
  if(!item||typeof item.key!=='string'||!/^[A-Z0-9]{8}$/.test(item.key)||typeof item.title!=='string'||item.title.length>5000||!Array.isArray(item.notes||[])||(item.notes||[]).length>50)throw Error('比较文献信息无效。');
  const sourceSections=[];for(const note of item.notes||[]){const offset=sourceSections.length;for(const section of noteSections(note))sourceSections.push({...section,parent:section.parent===null?null:section.parent+offset});}
  const row={key:item.key,title:item.title,doi:String(item.doi||''),date:String(item.date||''),journal:String(item.journal||''),authors:String(item.authors||''),tags:(item.tags||[]).map(t=>typeof t==='string'?t:t.tag).filter(t=>typeof t==='string'),noteCount:(item.notes||[]).length,notes:(item.notes||[]).map(n=>({key:n.key,title:String(n.title||''),version:Number(n.version)||0})),sourceSections,cells:{},overrides:{}};
  return remapRow(row,values);
 }
 function fromItems(items,values=columns){if(!Array.isArray(items)||items.length>30)throw Error('一组最多比较 30 篇文献。');return [...new Map(items.map(item=>[item.key,extractItem(item,values)])).values()];}
 function value(row,id){return Object.hasOwn(row.overrides||{},id)?row.overrides[id]:(row.cells?.[id]?.text||'');}
 function discoverColumns(items){const seen=new Map();for(const item of items)for(const note of item.notes||[])for(const section of noteSections(note)){const key=headingKey(section.heading);if(section.level<2||!key||section.heading.length>80||['文献信息','论文信息','文献基本信息','文章信息','metadata','bibliography'].includes(key)||seen.has(key))continue;let hash=2166136261;for(const ch of key)hash=Math.imul(hash^ch.charCodeAt(0),16777619);seen.set(key,{id:'heading-'+(hash>>>0).toString(16),label:section.heading,aliases:[section.heading],hidden:false});}return [...seen.values()].slice(0,40);}
 const escapeMD=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/[\\`*_{}\[\]()#+!|]/g,'\\$&').replace(/\r?\n/g,'<br>');
 function sources(row,cols){return [...new Set(cols.flatMap(c=>(row.cells?.[c.id]?.sources||[]).map(s=>s.heading+' ['+s.noteKey+']')))].join('；');}
 function table(group){const cols=validateColumns(group.columns).filter(c=>!c.hidden);return{header:['文献','作者','年份/日期','来源','DOI',...cols.map(c=>c.label),'笔记出处'],rows:group.rows.map(r=>[r.title,r.authors,r.date,r.journal,r.doi,...cols.map(c=>value(r,c.id)),sources(r,cols)])};}
 function markdown(group){const t=table(group);return'# '+escapeMD(group.name)+'\n\n| '+t.header.map(escapeMD).join(' | ')+' |\n| '+t.header.map(()=>'---').join(' | ')+' |\n'+t.rows.map(r=>'| '+r.map(escapeMD).join(' | ')+' |').join('\n')+'\n';}
 function csv(group){const t=table(group),cell=value=>{let v=String(value??'');if(/^[\s\u200b\ufeff]*[=+\-@]|^[\t\r\n]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'};return'\ufeff'+[t.header,...t.rows].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n';}
 globalThis.YanjiComparisonCore={columns,validateColumns,plain,headingKey,noteSections,extractItem,fromItems,remapRow,value,discoverColumns,markdown,csv};
})();
