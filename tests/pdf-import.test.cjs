const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function harness(options={}){
 const records=new Map(),byKey=new Map(),prefs=new Map(),files=new Map([['paper-a.pdf','hash-a'],['paper-b.pdf','hash-b']]),synced=new Map();const observers=new Map(),errors=[],itemReads=[];let next=0,copies=0,recognized=0,failCopy=false,lookups=0,lookupRows=[],lookupError,observerID=0,pdfReads=0;
 const notify=async(event,...ids)=>{for(const observer of observers.values())await observer.notify(event,'item',ids)};
 class Item{constructor(type){this.itemType=type;this.libraryID=1;this.fields={};this.deleted=false;this.creators=[];this.tags=[]}getField(k){return this.fields[k]||''}setField(k,v){this.fields[k]=v}setCreators(v){this.creators=v}isRegularItem(){return !['attachment','note','annotation'].includes(this.itemType)}isPDFAttachment(){return this.itemType==='attachment'}getAttachments(){return[...records.values()].filter(a=>a.parentItemID===this.id&&!a.deleted&&a.isPDFAttachment()).map(a=>a.id)}getCollections(){return this.collections||[]}addToCollection(id){this.collections=[...new Set([...(this.collections||[]),id])]}hasTag(tag){return this.tags.some(t=>t.tag===tag)}addTag(tag,type=0){if(!this.hasTag(tag))this.tags.push({tag,type})}getTags(){return this.tags}getNotes(){return[]}async saveTx(options){if(this.failSave){this.tags=[...this.savedTags];throw Error('Tag save failed')};const added=!this.id;if(added){this.id=++next;this.key=('ITEM'+this.id).padEnd(8,'0');records.set(this.id,this);byKey.set(this.key,this)}this.savedTags=[...this.tags];this.lastSaveOptions=options;await notify(added?'add':'modify',this.id);return this.id}async eraseTx(){this.deleted=true;records.delete(this.id);byKey.delete(this.key)}async getFilePathAsync(){return this.path}get attachmentHash(){return Promise.resolve(files.get(this.path))}}
 class Search{addCondition(field,op,value){this.field=field;this.op=op;this.value=value}async search(){return[...records.values()].filter(item=>item.isRegularItem()&&!item.deleted).filter(item=>{const value=item.getField(this.field).toLowerCase(),wanted=this.value.toLowerCase();return this.op==='is'?value===wanted:value.includes(wanted)}).map(item=>item.id)}}
 class DOITranslate{setIdentifier(v){assert.ok(v.DOI)}async getTranslators(){return [{label:'DOI lookup'}]}setTranslator(){}async translate(options){assert.equal(options.libraryID,false);assert.equal(options.saveAttachments,false);lookups++;if(lookupError)throw lookupError;return lookupRows}}
 const Z={Translate:{Search:DOITranslate},Item,Search,Libraries:{userLibraryID:1},Prefs:{get:k=>prefs.get(k),set:(k,v)=>prefs.set(k,v)},Items:{getByLibraryAndKey:(l,k)=>byKey.get(k),getAsync:async ids=>{itemReads.push(ids);return Array.isArray(ids)?ids.map(id=>records.get(id)):records.get(ids)}},Server:{LocalAPI:{getServerID:()=> 'test-server'}},DB:{columnQueryAsync:async(sql,[lib,hash])=>{assert.match(sql,/storageHash/);return synced.get(hash)||[]}},Utilities:{Internal:{md5Async:async path=>{if(!files.has(path))throw Error('Missing source');return files.get(path)}},cleanAuthor:(name,type,comma)=>({firstName:comma?name.split(',')[1].trim():name.split(' ').slice(0,-1).join(' '),lastName:comma?name.split(',')[0].trim():name.split(' ').at(-1),creatorType:type})},RecognizeDocument:{autoRecognizeItems:async items=>{recognized++;if(options.recognize)await options.recognize(items,Z)}},Attachments:{LINK_MODE_IMPORTED_FILE:0,LINK_MODE_IMPORTED_URL:1,LINK_MODE_LINKED_FILE:2,importFromFile:async({file,parentItemID})=>{if(failCopy)throw Error('Copy failed');copies++;const a=new Item('attachment');a.parentItemID=parentItemID||null;a.attachmentLinkMode=0;await a.saveTx();a.path='storage/'+a.key+'.pdf';files.set(a.path,files.get(file));return a}},Notifier:{registerObserver:(observer,types)=>{assert.deepEqual([...types],['item']);const id=++observerID;observers.set(id,observer);return id},unregisterObserver:id=>observers.delete(id)},logError:error=>errors.push(error)};
 if (options.pdfData) Z.PDFWorker = {getRecognizerData: async (id, priority) => {
   assert.equal(priority,true);
   assert.ok(records.get(id).isPDFAttachment());
   pdfReads++;
   return options.pdfData;
 }};
 const start=()=>{
  const scope={ChromeUtils:{importESModule:()=>({setTimeout:(fn,ms)=>setTimeout(fn,ms===20000?(options.lookupTimeout??ms):ms),clearTimeout})},Zotero:Z,IOUtils:{exists:async path=>files.has(path),stat:async()=>({size:options.fileSize??1024})},URL,console};
  vm.runInNewContext(fs.readFileSync('zotero/pdf-import-doi.js','utf8'),scope);
  vm.runInNewContext(fs.readFileSync('zotero/pdf-import.js','utf8'),scope);
  scope.YanjiPDFImport.start?.();
  return scope.YanjiPDFImport;
 };
 const raw={title:'A reproducible framework for urban heat modelling',doi:'10.0000/test-paper',url:'https://example.test/article',journal:'Example Journal',date:'20261106',authors:['Smith, Alice'],hasMetadata:true,itemType:'journalArticle',volume:'16',issue:'2',pages:'10-20',issn:'0000-0000'};
 return{api:start(),start,observers,errors,itemReads,notify,Z,raw,files,records,synced,get copies(){return copies},get recognized(){return recognized},get lookups(){return lookups},get pdfReads(){return pdfReads},set lookupRows(v){lookupRows=v},set lookupError(v){lookupError=v},set failCopy(v){failCopy=v},parents:()=>[...records.values()].filter(i=>i.isRegularItem())};
}
(async()=>{
 const h=harness();assert.throws(()=>h.api.metadata({...h.raw,doi:'invalid'}));assert.throws(()=>h.api.metadata({...h.raw,url:'file:///private.pdf'}));assert.throws(()=>h.api.metadata({...h.raw,authors:[{}]}));const m=h.api.metadata(h.raw);const a=await h.api.add('paper-a.pdf',m);assert.equal(h.parents().length,1);assert.equal(h.copies,1);assert.equal(a.stored,true);const p=h.parents()[0];assert.equal(p.getField('date'),'2026-11-06');assert.equal(p.getField('publicationTitle'),'Example Journal');assert.equal(p.creators[0].lastName,'Smith');assert.equal(h.files.get('paper-a.pdf'),'hash-a','Original library PDF preserved');const twice=await h.api.add('paper-a.pdf',m);assert.equal(twice.attachmentKey,a.attachmentKey);assert.equal(h.copies,1);p.setField('title','Manually edited title');await h.api.add('paper-b.pdf',m);assert.equal(h.parents().length,1);assert.equal(p.getField('title'),'Manually edited title');assert.equal(h.copies,2);
 const old=harness();const op=new old.Z.Item('journalArticle');op.setField('title','An existing old importer item');await op.saveTx();const oa=await old.Z.Attachments.importFromFile({file:'paper-a.pdf',parentItemID:op.id});old.synced.set('hash-a',[oa.id]);const known=await old.api.add('paper-a.pdf',old.api.metadata({...old.raw,doi:'',url:'',title:'Unknown',hasMetadata:false}));assert.equal(known.attachmentKey,oa.key);assert.equal(old.copies,1,'Stored hash lookup reuses previous importer PDFs');
 const amb=harness();for(let i=0;i<2;i++){const x=new amb.Z.Item('journalArticle');x.setField('title',amb.raw.title);x.setField('date','2026');await x.saveTx()}const ar=await amb.api.add('paper-a.pdf',amb.api.metadata({...amb.raw,doi:'',url:''}));assert.equal(amb.parents().length,2,'Ambiguous titles never create a third literature item');assert.equal(ar.parentItemKey,'');assert.match(ar.warning,/独立附件/);assert.equal(amb.recognized,0);const chosen=amb.parents()[0];const assigned=await amb.api.add('paper-a.pdf',amb.api.metadata({...amb.raw,doi:'',url:''}),chosen.key);assert.equal(assigned.parentItemKey,chosen.key);assert.equal(amb.copies,1,'Manual choice reparents its existing standalone PDF');
 const fallback=harness();const fr=await fallback.api.add('paper-a.pdf',fallback.api.metadata({...fallback.raw,title:'',doi:'',url:'',hasMetadata:false}));assert.equal(fallback.parents().length,0);assert.ok(fr.attachmentKey);assert.equal(fallback.recognized,1);
const missingAuthors=harness();const mr=await missingAuthors.api.add('paper-a.pdf',missingAuthors.api.metadata({...missingAuthors.raw,authors:[]}));assert.equal(missingAuthors.parents().length,0,'Never create a literature item with missing website authors');assert.ok(mr.attachmentKey);assert.equal(missingAuthors.recognized,1,'Let Zotero recognize metadata from the imported PDF');
 const resolved=harness();resolved.lookupRows=[{itemType:'journalArticle',title:resolved.raw.title,DOI:resolved.raw.doi,date:'2026-11',publicationTitle:'Example Journal',creators:[{firstName:'Alice',lastName:'Smith',creatorType:'author'}]}];const rm=resolved.api.metadata({...resolved.raw,authors:[]});const rr=await resolved.api.add('paper-a.pdf',rm);assert.ok(rr.parentItemKey,'Exact DOI fills missing website authors and creates a parent');assert.equal(resolved.parents().length,1);assert.equal(resolved.recognized,0,'Successful DOI lookup sends no PDF to the recognizer');assert.equal(resolved.parents()[0].creators[0].lastName,'Smith');assert.equal(resolved.lookups,1);await resolved.api.add('paper-a.pdf',rm);assert.equal(resolved.lookups,1,'Already parented import avoids repeated network queries');
 const orphan=harness();const om=orphan.api.metadata({...orphan.raw,authors:[]});const first=await orphan.api.add('paper-a.pdf',om);const attachment=orphan.records.get([...orphan.records.values()].find(i=>i.key===first.attachmentKey).id);attachment.annotations=['keep-annotation'];orphan.lookupRows=[{itemType:'journalArticle',title:orphan.raw.title,DOI:orphan.raw.doi,creators:[{firstName:'Alice',lastName:'Smith',creatorType:'author'}]}];const fixed=await orphan.api.add('paper-a.pdf',om);assert.ok(fixed.parentItemKey,'Retry repairs remembered standalone PDF');assert.equal(fixed.attachmentKey,first.attachmentKey);assert.equal(orphan.copies,1,'Repair reuses original attachment');assert.equal(attachment.annotations[0],'keep-annotation');await orphan.api.add('paper-a.pdf',om);assert.equal(orphan.parents().length,1,'Repair is idempotent');
 const byHash=harness();const single=await byHash.Z.Attachments.importFromFile({file:'paper-a.pdf'});byHash.synced.set('hash-a',[single.id]);const repaired=await byHash.api.add('paper-a.pdf',byHash.api.metadata(byHash.raw));assert.ok(repaired.parentItemKey,'Hash lookup also repairs standalone PDFs');assert.equal(repaired.attachmentKey,single.key);assert.equal(byHash.copies,1);
 const wrong=harness();wrong.lookupRows=[{itemType:'journalArticle',title:wrong.raw.title,DOI:'10.0000/other',creators:[{firstName:'Wrong',lastName:'Author',creatorType:'author'}]}];const wr=await wrong.api.add('paper-a.pdf',wrong.api.metadata({...wrong.raw,authors:[]}));assert.equal(wrong.parents().length,0,'Never use another DOI');assert.match(wr.warning,/独立|DOI/,'Standalone state is explicit');
 const unavailable=harness();unavailable.lookupError=Error('Lookup unavailable');const ur=await unavailable.api.add('paper-a.pdf',unavailable.api.metadata({...unavailable.raw,authors:[]}));assert.equal(unavailable.parents().length,0);assert.ok(ur.attachmentKey);assert.match(ur.warning,/DOI|独立/,'Failed metadata lookup is not reported as a completed parent');
 const timeout=harness({lookupTimeout:5});let late;timeout.lookupRows=new Promise(resolve=>{late=resolve});const timed=await timeout.api.add('paper-a.pdf',timeout.api.metadata({...timeout.raw,authors:[]}));assert.match(timed.warning,/超时/);late([{itemType:'journalArticle',title:timeout.raw.title,DOI:timeout.raw.doi,creators:[{firstName:'Alice',lastName:'Smith',creatorType:'author'}]}]);await new Promise(resolve=>setImmediate(resolve));assert.equal(timeout.parents().length,0,'Late DOI result never writes a parent after timeout');
 const collection=harness();const detached=await collection.Z.Attachments.importFromFile({file:'paper-a.pdf'});detached.collections=[3,7];collection.synced.set('hash-a',[detached.id]);const moved=await collection.api.add('paper-a.pdf',collection.api.metadata(collection.raw));assert.deepEqual([...collection.parents()[0].getCollections()],[3,7],'Standalone collections follow the parent');assert.equal(moved.attachmentKey,detached.key);
 const targetMissing=harness();await assert.rejects(targetMissing.api.add('paper-a.pdf',targetMissing.api.metadata(targetMissing.raw),'MISSING1'),/目标文献/);assert.equal(targetMissing.copies,0);
 const labeled=harness();const lm=labeled.api.metadata(labeled.raw,{abbreviation:'SCS',folder:'0-Elsevier/0-SCS'});assert.equal(lm.sourceLabel,'SCS');const labelResult=await labeled.api.add('paper-a.pdf',lm);const taggedParent=labeled.parents()[0];assert.ok(taggedParent.hasTag('#SCS'));taggedParent.addTag('#LLM');await labeled.api.add('paper-a.pdf',lm);assert.equal(taggedParent.getTags().filter(t=>t.tag==='#SCS').length,1,'Repeat does not duplicate source tag');assert.ok(taggedParent.hasTag('#LLM'),'Topic tags preserved');const custom=labeled.api.metadata(labeled.raw,{abbreviation:'MySCS',folder:'0-Survey'});await labeled.api.add('paper-a.pdf',custom);assert.ok(taggedParent.hasTag('#MySCS'),'Existing parent reuse also receives current selected source code');assert.equal(labeled.copies,1);assert.equal(labelResult.attachmentKey,[...labeled.records.values()].find(i=>i.isPDFAttachment()).key);
 assert.equal(labeled.api.metadata({...labeled.raw,itemType:'conferencePaper',date:'2025'}, {abbreviation:'AAAI',folder:'0-Confs/AAAI2026'}).sourceLabel,'AAAI26','Conference directory year beats publication year');assert.equal(labeled.api.metadata({...labeled.raw,itemType:'conferencePaper'}, {abbreviation:'AAAI2026',folder:'0-Confs/AAAI2026'}).sourceLabel,'AAAI26','No duplicated year');assert.equal(labeled.api.metadata({...labeled.raw,itemType:'conferencePaper',date:''}, {abbreviation:'AAAI',folder:'0-Confs/AAAI'}).sourceLabel,'AAAI','No invented year');assert.equal(labeled.api.metadata({...labeled.raw,journal:'IEEE Access'}, {abbreviation:'arXiv',folder:'0-arXiv'}).sourceLabel,'IEEEAccess','Do not mislabel IEEE Access as an arXiv preprint');assert.equal(labeled.api.metadata({...labeled.raw,sourceLabel:'#BED'}).sourceLabel,'BED');assert.equal(labeled.api.metadata({...labeled.raw,itemType:'conferencePaper',date:'2025',sourceLabel:'AAAI2026'}).sourceLabel,'AAAI26','DOI metadata refresh preserves the explicit conference year');assert.throws(()=>labeled.api.metadata({...labeled.raw,sourceLabel:'SCS\nOther'}));assert.throws(()=>labeled.api.metadata(labeled.raw,{abbreviation:{}}));
 assert.equal(labeled.api.metadata({...labeled.raw,itemType:'conferencePaper',date:'2025'}, {abbreviation:'KDD26',folder:'0-Confs/KDD/26'}).sourceLabel,'KDD26');
 assert.equal(labeled.api.metadata({...labeled.raw,itemType:'conferencePaper',date:'2026'}, {abbreviation:'KDD',folder:'0-Confs/KDD/25'}).sourceLabel,'KDD25');
 assert.equal(labeled.api.metadata({...labeled.raw,itemType:'conferencePaper',date:'2024'}, {abbreviation:"KDD'25"}).sourceLabel,'KDD25');
 for(const abbreviation of ['ICLR-2026','ICLR_26','ICLR 26','ICLR26']) {
   assert.equal(labeled.api.metadata({...labeled.raw,itemType:'conferencePaper'}, {abbreviation,folder:'0-Confs/ICLR/26'}).sourceLabel,'ICLR26');
 }
 const cikm=harness();

 const conferencePaper={title:'AAMAS year fixture',journal:'AAMAS 2025: Proceedings',itemType:'conferencePaper',date:'20260110'};
 assert.equal(cikm.api.metadata({...conferencePaper,conferenceCode:'AAMAS2025'},{abbreviation:'AAMAS',folder:'0-Confs/AAMAS/2025'}).sourceLabel,'AAMAS25');
 assert.equal(cikm.api.metadata({...conferencePaper,conferenceCode:'AAMAS2025'},{abbreviation:'AAMAS2026'}).sourceLabel,'AAMAS25');
 assert.equal(cikm.api.metadata(conferencePaper,{abbreviation:'AAMAS'}).sourceLabel,'AAMAS','Do not label an AAMAS edition based on publication year');
 assert.equal(cikm.api.metadata({...conferencePaper,conferenceCode:'AAMAS2025'},{abbreviation:'My AAMAS'}).sourceLabel,'AAMAS25','A custom filename does not change the confirmed source edition');
 const proceedings="CIKM '26: Proceedings of the 35th ACM International Conference on Information and Knowledge Management";
 const cikmPaper={...cikm.raw,itemType:'conferencePaper',journal:proceedings};
 for (const abbreviation of ["CIKM '26","CIKM\u2018262026","CIKM\u201926","CIKM2026","cikm","CIKM2P3ACMICIKM"]) {
   const metadata=cikm.api.metadata(cikmPaper,{abbreviation,folder:'0-Confs/CIKM2026'});
   assert.equal(metadata.sourceLabel,'CIKM26','Same CIKM edition regardless of the saved filename abbreviation');
   assert.equal(metadata.journal,proceedings);
 }
 const cikmCode=cikm.api.metadata({...cikmPaper,journal:''},{abbreviation:"CIKM\u201826",folder:'0-Confs/General'});
 assert.equal(cikmCode.sourceLabel,'CIKM26','A short edition in the selected code already supplies the year');
 assert.equal(cikm.api.metadata({...cikmPaper,journal:"CIKM '25: Proceedings"}, {abbreviation:'CIKM2025'}).sourceLabel,'CIKM25');
 const importedCikm=await cikm.api.add('paper-a.pdf',cikmCode);
 await cikm.api.add('paper-a.pdf',{...cikmCode,sourceLabel:"CIKM\u2018262026"},importedCikm.parentItemKey);
 assert.deepEqual(cikm.parents()[0].getTags().map(row=>row.tag),['#CIKM26'],'A legacy queued source label must not return alongside the canonical tag');
 assert.equal(cikm.copies,1);
 assert.equal(cikm.api.metadata({...cikmPaper,journal:''}, {abbreviation:'cikm',folder:'0-Confs/CIKM2026'}).sourceLabel,'CIKM26');
 const queuedCikm=harness();
 const queued=await queuedCikm.api.add('paper-a.pdf',{...cikmCode,title:'',doi:'',url:'',authors:[],hasMetadata:false,sourceLabel:"CIKM\u2018262026"});
 const queuedAttachment=[...queuedCikm.records.values()].find(item=>item.key===queued.attachmentKey);
 assert.equal(queued.parentItemKey,'');
 queuedCikm.api.stop();
 const assignedCikm=new queuedCikm.Z.Item('conferencePaper');
 assignedCikm.setField('proceedingsTitle',proceedings);
 await assignedCikm.saveTx();
 queuedAttachment.parentItemID=assignedCikm.id;
 await queuedAttachment.saveTx();
 const restartedCikm=queuedCikm.start();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(assignedCikm.getTags().map(row=>row.tag),['#CIKM26'],'Normalize a pending tag inherited from the earlier release');
 restartedCikm.stop();

 const lookupCikm=harness();
 lookupCikm.lookupRows=[{itemType:'conferencePaper',title:lookupCikm.raw.title,DOI:lookupCikm.raw.doi,
   proceedingsTitle:proceedings,creators:[{firstName:'Alice',lastName:'Smith',creatorType:'author'}]}];
 const incompleteCikm=lookupCikm.api.metadata({...lookupCikm.raw,journal:'',authors:[],hasMetadata:false},{abbreviation:'LOCAL'});
 await lookupCikm.api.add('paper-a.pdf',incompleteCikm);
 assert.deepEqual(lookupCikm.parents()[0].getTags().map(row=>row.tag),['#CIKM26'],'The resolved Zotero venue can establish the edition');
 let finishRecognition;const delayedRecognition=new Promise(resolve=>{finishRecognition=resolve});const recognizedLater=harness({recognize:async(items,Z)=>{await delayedRecognition;const p=new Z.Item('journalArticle');p.setField('title','Recognized later');await p.saveTx();items[0].parentItemID=p.id;await items[0].saveTx();}});const detachedResult=await recognizedLater.api.add('paper-a.pdf',recognizedLater.api.metadata({...recognizedLater.raw,title:'',doi:'',authors:[],hasMetadata:false,sourceLabel:'SCS'}));assert.equal(detachedResult.parentItemKey,'');finishRecognition();await new Promise(resolve=>setImmediate(resolve));assert.ok(recognizedLater.parents()[0].hasTag('#SCS'),'The one native recognition completion adds the original source label without library polling');
 const manual=harness();
 const original=await manual.api.add('paper-a.pdf',manual.api.metadata({...manual.raw,title:'',doi:'',authors:[],hasMetadata:false},{abbreviation:'MySCS'}));
 assert.equal(original.parentItemKey,'','Initial recognition completed unsuccessfully');
 const attachmentToRecognize=[...manual.records.values()].find(item=>item.key===original.attachmentKey);
 attachmentToRecognize.annotations=['keep-annotation'];
 manual.api.stop?.();
 assert.equal(manual.observers.size,0);
 const afterRestart=manual.start();
 const manualParent=new manual.Z.Item('journalArticle');
 manualParent.setField('title','Manually recovered title');
 manualParent.addTag('existing-topic');
 await manualParent.saveTx();
 const unrelated=await manual.Z.Attachments.importFromFile({file:'paper-b.pdf',parentItemID:manualParent.id});
 manual.itemReads.length=0;
 await manual.notify('modify',manualParent.id,unrelated.id);
 await new Promise(resolve=>setTimeout(resolve,15));
 assert.equal(manual.itemReads.length,0,'Unrelated modifications never load library items');
 attachmentToRecognize.parentItemID=manualParent.id;
 manualParent.failSave=true;
 await attachmentToRecognize.saveTx();
 await new Promise(resolve=>setTimeout(resolve,15));
 assert.equal(manualParent.hasTag('#MySCS'),false,'A failed tag write never appears as completed');
 assert.match(manual.errors.at(-1)?.message||'',/Tag save failed/);
 manualParent.failSave=false;
 await manual.notify('modify',attachmentToRecognize.id);
 await new Promise(resolve=>setTimeout(resolve,15));
 assert.deepEqual(manualParent.getTags(),[{tag:'existing-topic',type:0},{tag:'#MySCS',type:0}]);
 assert.equal(manualParent.lastSaveOptions.skipDateModifiedUpdate,true,'An automatic source tag preserves native recognition undo');
 assert.equal(manualParent.getField('title'),'Manually recovered title');
 assert.equal(attachmentToRecognize.key,original.attachmentKey);
 assert.deepEqual(attachmentToRecognize.annotations,['keep-annotation']);
 assert.equal(attachmentToRecognize.hasTag('#MySCS'),false,'Tags belong to the parent');
 manual.itemReads.length=0;
 await manual.notify('modify',attachmentToRecognize.id,attachmentToRecognize.id);
 await new Promise(resolve=>setTimeout(resolve,15));
 assert.equal(manual.itemReads.length,0,'Successful settlement forgets the pending attachment');
 afterRestart.stop?.();
 assert.equal(manual.observers.size,0);

 const ambiguousTag=harness();
 for(let i=0;i<2;i++){
  const item=new ambiguousTag.Z.Item('journalArticle');
  item.setField('title',ambiguousTag.raw.title);
  await item.saveTx();
 }
 const ambiguousResult=await ambiguousTag.api.add('paper-a.pdf',ambiguousTag.api.metadata({...ambiguousTag.raw,doi:'',url:''},{abbreviation:'SCS'}));
 const ambiguousPDF=[...ambiguousTag.records.values()].find(item=>item.key===ambiguousResult.attachmentKey);
 assert.equal(ambiguousTag.recognized,0,'An ambiguous import waits for assignment');
 ambiguousTag.api.stop();
 const [explicit,other]=ambiguousTag.parents();
 ambiguousPDF.parentItemID=explicit.id;
 await ambiguousPDF.saveTx();
 ambiguousTag.start();
 await new Promise(resolve=>setTimeout(resolve,15));
 assert.equal(explicit.hasTag('#SCS'),true,'Startup reconciles a tracked attachment assigned while the plugin was disabled');
 assert.equal(other.hasTag('#SCS'),false,'Do not tag the other ambiguous parent');

 for(const mismatch of ['key','libraryID']){
  const previousProfile=harness();
  await previousProfile.api.add('paper-a.pdf',previousProfile.api.metadata({...previousProfile.raw,title:'',doi:'',url:'',authors:[],hasMetadata:false},{abbreviation:'SCS'}));
  const sameID=[...previousProfile.records.values()][0];
  previousProfile.api.stop();
  sameID[mismatch]=mismatch==='key'?'DIFFERENT':2;
  const unrelatedParent=new previousProfile.Z.Item('journalArticle');
  await unrelatedParent.saveTx();
  sameID.parentItemID=unrelatedParent.id;
  await sameID.saveTx();
  previousProfile.start();
  await new Promise(resolve=>setTimeout(resolve,15));
  assert.equal(unrelatedParent.hasTag('#SCS'),false,'An ID collision must also match the original '+mismatch);
 }

 const embedded=harness({pdfData:{metadata:{Title:'A reproducible framework for urban heat modelling',DOI:'10.0000/from-pdf'}}});
 embedded.lookupRows=[{itemType:'journalArticle',title:embedded.raw.title,DOI:'10.0000/from-pdf',publicationTitle:'Example Journal',creators:[{firstName:'Alice',lastName:'Smith',creatorType:'author'}]}];
 const embeddedMeta=embedded.api.metadata({...embedded.raw,doi:'',authors:[],hasMetadata:false,sourceLabel:'SCS'});
 const embeddedResult=await embedded.api.add('paper-a.pdf',embeddedMeta);
 assert.ok(embeddedResult.parentItemKey,'Recover a missing page DOI from the local PDF before falling back to standalone');
 assert.equal(embeddedResult.reused,false);
 assert.equal(embedded.copies,1,'Use the first copy for local PDF DOI extraction and later reparenting');
 assert.equal(embedded.pdfReads,1);
 assert.equal(embedded.recognized,0);
 assert.ok(embedded.parents()[0].hasTag('#SCS'));
 assert.equal((await embedded.api.add('paper-a.pdf',embeddedMeta)).attachmentKey,embeddedResult.attachmentKey);
 assert.equal(embedded.pdfReads,1);
 const mismatchedPDF=harness({pdfData:{metadata:{Title:embedded.raw.title,DOI:'10.0000/reference'}}});
 mismatchedPDF.lookupRows=[{itemType:'journalArticle',title:'Another document unrelated to this PDF',DOI:'10.0000/reference',creators:[{firstName:'A',lastName:'Writer',creatorType:'author'}]}];
 const mismatched=await mismatchedPDF.api.add('paper-a.pdf',embeddedMeta);
 assert.equal(mismatched.parentItemKey,'','Do not create a parent for a DOI whose resolved title conflicts with the PDF title');
 assert.equal(mismatchedPDF.copies,1);
 const heavy=harness({pdfData:{metadata:{DOI:'10.0000/from-pdf'}},fileSize:64*1024*1024});
 await heavy.api.add('paper-a.pdf',embeddedMeta);
 assert.equal(heavy.pdfReads,0,'Keep local DOI recovery bounded for large files');
 const broken=harness();broken.failCopy=true;await assert.rejects(broken.api.add('paper-a.pdf',broken.api.metadata(broken.raw)),/Copy failed/);assert.equal(broken.parents().length,0,'Failed import removes only its own new empty parent');
 console.log('PASS per-file stored import, website metadata, DOI reuse, previous-import hash reuse, ambiguity, native recognition fallback and safe failure cleanup, DOI-only lookup, timeout, standalone repair, deferred source tags across restart, retry after write failure and pending-only item checks');
})().catch(error=>{console.error(error);process.exitCode=1});
