(() => {
 const clean=value=>String(value||'').replace(/[\u0000-\u0008\u00ad]/g,'').replace(/\s+/g,' ').trim();
 const softJoin=(left,right)=>!!left&&!!right&&/(?:[\u0002\u00ad]|[a-z]-)\s*$/i.test(left.str)&&/^[a-z]/.test(right.str.trimStart());
 const part=(item,next)=>String(item.str||'').replace(/[\u0000-\u0008\u00ad]/g,'')+(softJoin(item,next)?'':' ');
 function paragraphs(items,pageNumber){
  const groups=[];let group,previous,endedLine=false;
  for(const [i,item]of items.entries()){
   if(typeof item.str!=='string')continue;if(!item.str.trim()){endedLine=endedLine||item.hasEOL;continue;}
   const x=item.transform[4],y=item.transform[5],height=Math.abs(item.height||item.transform[3]||10);
   const lineEnd=previous&&(endedLine||previous.hasEOL||Math.abs(y-previous.transform[5])>height*.4);
   const breakLine=lineEnd&&(Math.abs(x-group.x)>height*4||Math.abs(y-previous.transform[5])>height*1.65||Math.abs(height-group.height)>2||x-group.x>height*.75&&/[.!?]$/.test(group.text));
   if(!group||group.text.length+item.str.length>1600&&!softJoin(previous,item)||breakLine){group={id:`pdf-p${pageNumber}-${groups.length}`,page:pageNumber,indices:[],text:'',x,y,height};groups.push(group);}
   group.indices.push(i);group.text=clean(group.text+(softJoin(previous,item)?'':' ')+item.str);previous=item;endedLine=!!item.hasEOL;
  }
  return groups;
 }
 function metadata(info,text,source,hint={}){
  const url=new URL(source),aamas=/^https:\/\/(?:www\.)?ifaamas\.org$/i.test(url.origin)&&!url.username&&!url.password&&/^\/Proceedings\/aamas(20\d{2})\/pdfs\/[^/]+\.pdf$/i.exec(url.pathname);
  const iclr=url.origin==="https://openreview.net"&&!url.username&&!url.password&&/^\/pdf(?:\/|$)/.test(url.pathname)&&
   /^Published as a conference paper at ICLR (20\d{2})(?:\s|$)/i.exec(clean(text));
  const arxiv=globalThis.YanjiPDFDocument?.arxivPaper?.(source);
  const foundDOI=arxiv?'':clean(text).match(/\b10\.\d{4,9}\/[A-Za-z0-9][^\s<>]+/i)?.[0]?.replace(/[.,;)]+$/,'')||'';
  const citation=/ACM Reference Format:\s*(.*?)\.\s*((?:19|20)\d{2})\./i.exec(clean(text));
  const authors=citation?citation[1].replace(/,?\s+and\s+/g,', ').split(',').map(clean).filter(Boolean):clean(info.Author)?[clean(info.Author)]:[];
  const result={title:clean(info.Title)||decodeURIComponent(url.pathname.split('/').at(-1)).replace(/\.pdf$/i,''),doi:foundDOI,url:source,authors,journal:aamas?'Proceedings of the International Conference on Autonomous Agents and Multiagent Systems':'',abbreviation:aamas?'AAMAS':'',itemType:aamas?'conferencePaper':'journalArticle',published:aamas?aamas[1]:'',accepted:'',articleKind:'research',conferenceYear:'',hasMetadata:!!citation};
  if(arxiv)Object.assign(result,{journal:"arXiv",abbreviation:"arXiv",itemType:"preprint",canonical:arxiv.canonical,published:arxiv.month});
  for(const [key,value]of Object.entries(hint))if(value!==undefined&&value!==null&&value!==''&&(!Array.isArray(value)||value.length))result[key]=value;
  if(aamas){
   const year=aamas[1];
   Object.assign(result,{
    journal:'AAMAS '+year+': Proceedings of the International Conference on Autonomous Agents and Multiagent Systems',
    abbreviation:'AAMAS',itemType:'conferencePaper',conferenceYear:year,conferenceCode:'AAMAS'+year
   });
  }
  if(iclr){
   const year=iclr[1];
   Object.assign(result,{journal:"ICLR "+year+": International Conference on Learning Representations",
    abbreviation:"ICLR",itemType:"conferencePaper",conferenceYear:year,conferenceCode:"ICLR"+year});
  }
  result.dateSources={...result.dateSources};
  if(aamas&&result.published===aamas[1]&&!result.dateSources.published)result.dateSources.published={type:'pdf-url',label:'PDF 地址中的会议年',detail:'/Proceedings/aamas'+aamas[1]+'/',value:aamas[1]};
  if(arxiv?.month&&result.published===arxiv.month&&!result.dateSources.published)result.dateSources.published={type:"pdf-url",label:"arXiv 首次提交年月",detail:"arXiv:" + arxiv.id,value:arxiv.month};
  for(const key of ['accepted','published'])if(result.dateSources[key]?.value!==result[key])delete result.dateSources[key];
  result.sourceHost=url.hostname;result.sources=[{url:source,label:'PDF'}];result.readerSource=true;
  return result;
 }
 function html(meta,groups){
  const esc=value=>String(value||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fields={citation_title:meta.title,citation_doi:meta.doi,citation_pdf_url:meta.sources[0].url,'yanji-source-url':meta.url,citation_publication_date:meta.published,citation_accepted_date:meta.accepted,citation_journal_abbrev:meta.abbreviation,citation_article_type:meta.articleKind==='review'?'Review article':meta.articleKind==='dataset'?'Data paper':'Article',[meta.itemType==='conferencePaper'?'citation_conference_title':'citation_journal_title']:meta.journal};
  const titleGroup=groups.find(group=>group.page===1&&clean(group.text)===clean(meta.title));
  let value='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(meta.title)+'</title>';
  for(const[name,content]of Object.entries(fields))value+='<meta name="'+esc(name)+'" content="'+esc(content)+'">';
  for(const author of meta.authors||[])value+='<meta name="citation_author" content="'+esc(author)+'">';
  value+='<style>body{font:18px/1.8 "Segoe UI","Microsoft YaHei",sans-serif;color:#202020;background:#fff;margin:0}header{padding:16px 24px;border-bottom:.5px solid #ddd}header a{font-size:14px;color:#555}main{max-width:880px;margin:32px auto;padding:0 28px 80px}h1{font-size:26px;line-height:1.5}h2{font-size:14px;color:#777;border-top:.5px solid #ddd;padding-top:24px;margin-top:40px}p{margin:16px 0;overflow-wrap:anywhere}</style></head><body><header data-yanji-ui><a href="'+esc(meta.url)+'" target="_blank" rel="noopener">原 PDF</a></header><main><h1'+(titleGroup?' id="'+titleGroup.id+'"':'')+'>'+esc(meta.title)+'</h1>';
  let page=0;for(const group of groups){if(group===titleGroup)continue;if(page!==group.page){page=group.page;value+='<h2>第 '+page+' 页</h2>';}value+='<p id="'+group.id+'" data-pdf-page="'+page+'">'+esc(group.text)+'</p>';}
  return value+'</main></body></html>';
 }
 globalThis.YanjiPDFText={part,paragraphs,metadata,html};
 if(typeof module!=='undefined')module.exports=globalThis.YanjiPDFText;
})();
