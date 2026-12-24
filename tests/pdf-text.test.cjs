const assert=require('node:assert/strict'),{part,paragraphs,metadata,html}=require('../yanji-edge/pdf-text.js');
const item=(str,x,y,height=10,hasEOL=false)=>({str,transform:[height,0,0,height,x,y],height,width:str.length*5,hasEOL});
const groups=paragraphs([item('A title',10,750,20),item('',10,750,20,true),item('First paragraph begins.',10,720),item('',10,720,10,true),item('It continues on the next line.',10,707),item('',10,707,10,true),item('A second paragraph.',20,694),item('',20,694,10,true),item('A new column.',320,720)],1);
assert.equal(groups.length,4);assert.equal(groups[0].text,'A title');assert.equal(groups[1].text,'First paragraph begins. It continues on the next line.');assert.equal(groups[2].text,'A second paragraph.');assert.equal(groups[3].text,'A new column.');assert.deepEqual(groups.map(g=>g.id),['pdf-p1-0','pdf-p1-1','pdf-p1-2','pdf-p1-3']);
const soft=paragraphs([item('Limited re\u0002',10,700),item('',10,700,10,true),item('sources are available.',10,687)],1);assert.equal(soft[0].text,'Limited resources are available.');assert.equal(paragraphs([item('Limited re\u00ad',10,700),item('sources are available.',10,687)],1)[0].text,'Limited resources are available.');assert.equal(part(item('re\u0002',0,0),item('sources',0,0)),'re');assert.equal(paragraphs([item('LLM-',10,700),item('driven reasoning',10,687)],1)[0].text,'LLM-driven reasoning');
const m=metadata({Title:'A title',CreationDate:'D:20240301',Author:'Partial Author'},'ACM Reference Format: Alice Smith, Bob Jones, and Carol Lee. 2026. A title. https://doi.org/10.65109/EXAMPLE','https://ifaamas.org/Proceedings/aamas2026/pdfs/EXAMPLE.pdf');assert.equal(m.published,'2026');assert.equal(m.accepted,'');assert.equal(m.dateSources.published.type,'pdf-url');assert.equal(m.dateSources.published.value,'2026');assert.match(m.dateSources.published.detail,/aamas2026/);const hinted=metadata({},'', 'https://ifaamas.org/Proceedings/aamas2026/pdfs/EXAMPLE.pdf',{published:'20260524'});assert.equal(hinted.dateSources.published,undefined,'Do not claim a precise hint date came from the URL conference year');assert.equal(m.itemType,'conferencePaper');assert.deepEqual(m.authors,['Alice Smith','Bob Jones','Carol Lee']);assert.equal(m.hasMetadata,true);const value=html({...m,title:'A title'},groups);assert.equal((value.match(/A title/g)||[]).length,3,'Title is in metadata, document title and one heading, not a duplicate paragraph');assert.match(value,/<h1 id="pdf-p1-0">/);assert.doesNotMatch(value,/<p id="pdf-p1-0"/);assert.match(html({...m,title:'<script>alert(1)</script>',authors:['A <B>']},groups),/&lt;script&gt;/);
for (const year of ['2025','2026']) {
  const source='https://ifaamas.org/Proceedings/aamas'+year+'/pdfs/paper.pdf';
  const otherYear=year==='2025'?'2026':'2025';
  const edition=metadata({},'',source,{
    conferenceYear:otherYear,conferenceCode:'AAMAS'+otherYear,
    journal:'AAMAS '+otherYear+': Proceedings',published:otherYear+'0104'
  });
  assert.equal(edition.conferenceYear,year,'The original proceedings URL identifies its edition');
  assert.equal(edition.conferenceCode,'AAMAS'+year);
  assert.equal(edition.published,otherYear+'0104','The chosen edition does not overwrite a precise date');
  assert.match(html(edition,[]),new RegExp('citation_conference_title" content="AAMAS '+year+':'));
}
const iclrURL='https://openreview.net/pdf?id=fixture_ICLR';
const iclr=metadata({Title:'Conference paper'},'Published as a conference paper at ICLR 2026\nConference paper',iclrURL,{accepted:'20251220'});
assert.equal(iclr.itemType,'conferencePaper');
assert.equal(iclr.conferenceYear,'2026');
assert.equal(iclr.conferenceCode,'ICLR2026');
assert.equal(iclr.accepted,'20251220');
assert.equal(iclr.published,'','Do not treat the venue year as a publication date');
assert.equal(metadata({},'Under review as a conference paper at ICLR 2026',iclrURL).conferenceCode,undefined);
assert.equal(metadata({},'This work was inspired by a paper Published as a conference paper at ICLR 2026',iclrURL).conferenceCode,undefined);
console.log('PASS PDF text: empty EOL items, fonts, paragraph/column breaks, stable ids, authoritative metadata, ignored creation date and escaped nonduplicate reading title');
