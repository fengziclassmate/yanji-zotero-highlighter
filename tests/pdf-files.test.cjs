const assert=require('node:assert/strict'),fs=require('node:fs/promises'),sync=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
require('../yanji-edge/pdf-document.js');
const D=globalThis.YanjiPDFDocument;
assert.equal(D.filename({state:'T',date:'20260203',dateType:'accepted',journal:'RS',keywords:'增强理解',title:'Aquila: A model?'}),'T260203a_RS_（增强理解）Aquila A model.pdf');
assert.equal(D.filename({state:'L',important:true,date:'2026',journal:'SCS',title:'Title'}),'SL26_SCS_（）Title.pdf');
assert.equal(D.filename({state:'G',important:true,date:'20240229',journal:'IJGIS',title:'Title'}),'SG240229_IJGIS_（）Title.pdf');
for(const date of ['20260229','20261301','20260431','20260001','20260100'])assert.throws(()=>D.filename({date,journal:'RS',title:'Title'}));
(async()=>{
const root=path.resolve('work/pdf-file-test-'+Date.now()),library=path.join(root,'library'),downloads=path.join(root,'downloads','研迹临时');await fs.mkdir(path.join(library,'0-Elsevier','0-SCS'),{recursive:true});await fs.mkdir(downloads,{recursive:true});
for(const [folder,abbr] of [['IEEE/1-TGRS','TGRS'],['Taylor/0-IJGIS','IJGIS'],['MDPI/RemoteSensing','RS'],['Nature/0-N','N'],['Data/SD','SD'],['Data/ESSD','ESSD'],['Confs/TMLR','TMLR'],['Misc/Journal','OTHER'],['IEEE/JSTARS','JSTARS']]){const dir=path.join(library,folder);await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,'T_2026_'+abbr+'_（）Fixture.pdf'),'%PDF-1.7 fixture')}

const prefs=new Map([['extensions.yanji.pdfFiles.root',library]]),files=[],items=new Map();const parent={id:1,key:'PARENT01',deleted:false,isRegularItem:()=>true,getAttachments:()=>files.map(f=>f.key)};items.set(parent.key,parent);let links=0,searchCalls=0;
const historicalPDF={key:'HISTPDF1',deleted:false,isPDFAttachment:()=>true,getFilePathAsync:async()=>path.join(library,'IEEE/JSTARS/T_2026_JSTARS_（）Fixture.pdf')};const historical={id:2,key:'HIST0001',deleted:false,isRegularItem:()=>true,getField:field=>field==='publicationTitle'?'Nonstandard Journal Name':field==='journalAbbreviation'?'JSTARS':'',getAttachments:()=>[historicalPDF.key]};items.set(2,historical);items.set(historical.key,historical);items.set(historicalPDF.key,historicalPDF);
class Search{addCondition(field,operator,value){assert.ok(['publicationTitle','proceedingsTitle'].includes(field));assert.equal(operator,'is');this.journal=value}async search(){searchCalls++;return this.journal==='Nonstandard Journal Name'?[2]:[]}};
class Root{async _authenticateWriteRequest(r){return r.headers.get('Zotero-API-Key')==='test' ? null:[401,'text/plain','Unauthorized']}}
const Z={Search,isWin:process.platform==='win32',Prefs:{get:k=>prefs.get(k),set:(k,v)=>prefs.set(k,v)},Items:{getByLibraryAndKey:(l,k)=>items.get(k),getAsync:async keys=>keys.map(k=>items.get(k))},Libraries:{userLibraryID:1},Utilities:{randomString:()=>crypto.randomBytes(16).toString('hex'),Internal:{md5Async:async p=>crypto.createHash('md5').update(await fs.readFile(p)).digest('hex')}},Attachments:{linkFromFile:async({file})=>{links++;const attachment={key:'PDF00001',deleted:false,isPDFAttachment:()=>true,getFilePathAsync:async()=>file};files.push(attachment);items.set(attachment.key,attachment);return attachment}},Server:{Endpoints:{},LocalAPI:{Root,getServerID:()=> 'server1'}},logError:()=>{}};
const io={makeDirectory:p=>fs.mkdir(p,{recursive:true}),stat:async p=>{const s=await fs.lstat(p);return{type:s.isDirectory()?'directory':'regular',isSymlink:s.isSymbolicLink()}},getChildren:async p=>(await fs.readdir(p)).map(n=>path.join(p,n)),exists:async p=>{try{await fs.access(p);return true}catch(e){if(e.code==='ENOENT')return false;throw e}},read:async(p,{maxBytes})=>{const f=await fs.open(p);try{const b=Buffer.alloc(maxBytes);const r=await f.read(b,0,maxBytes,0);return b.subarray(0,r.bytesRead)}finally{await f.close()}},copy:(a,b)=>fs.copyFile(a,b,sync.constants.COPYFILE_EXCL),remove:async p=>(await fs.lstat(p)).isDirectory()?fs.rmdir(p):fs.unlink(p)};
let selectedFile,pickerCount=0;class FilePicker{modeOpen=1;returnOK=0;init(){pickerCount++}appendFilter(){}async show(){this.file=selectedFile;return selectedFile?0:1}}
const sandbox={ChromeUtils:{importESModule:()=>({FilePicker})},Zotero:{...Z,getMainWindow:()=>({})},IOUtils:io,PathUtils:{join:path.join,filename:path.basename,parent:path.dirname,isAbsolute:path.isAbsolute},TextDecoder,Headers,URLSearchParams,Date,console};vm.runInNewContext(sync.readFileSync(process.env.YANJI_PDF_FILES_SOURCE||'zotero/pdf-files.js','utf8'),sandbox);const F=sandbox.YanjiPDFFiles;async function picked(token){const initial=await F.pick({token});assert.ok(initial.pending||initial.path);for(let i=0;i<100;i++){await new Promise(r=>setTimeout(r,5));const state=F.pickStatus({token});if(!state.pending)return state}throw Error('Picker did not finish')};
try{
for(const[journal,folder,abbreviation]of [['IEEE Transactions on Geoscience and Remote Sensing','IEEE/1-TGRS','TGRS'],['International Journal of Geographical Information Science','Taylor/0-IJGIS','IJGIS'],['Remote Sensing','MDPI/RemoteSensing','RS'],['Scientific Data','Data/SD','SD'],['Earth System Science Data','Data/ESSD','ESSD'],['Transactions on Machine Learning Research','Confs/TMLR','TMLR'],['Nature','Nature/0-N','N']]){const suggestion=await F.info({journal,abbreviation:''});assert.equal(suggestion.folder,folder,journal);assert.equal(suggestion.abbreviation,abbreviation,journal)}
assert.equal(searchCalls,0,'Recognized folders do not query Zotero library');
prefs.set('extensions.yanji.pdfFiles.journals',JSON.stringify({'Remote Sensing':{folder:'Misc/Journal',abbreviation:'MyRS'}}));const manual=await F.info({journal:'REMOTE SENSING',abbreviation:''});assert.equal(manual.folder,'Misc/Journal');assert.equal(manual.abbreviation,'MyRS');prefs.delete('extensions.yanji.pdfFiles.journals');
const associated=await F.info({journal:'',abbreviation:'',parentItemKey:historical.key});assert.equal(associated.folder,'IEEE/JSTARS');assert.equal(associated.journal,'Nonstandard Journal Name');
const history=await F.info({journal:'Nonstandard Journal Name',abbreviation:''});assert.equal(history.folder,'IEEE/JSTARS');assert.equal(history.abbreviation,'JSTARS');
for(const folder of ['Dup1/AJ','Dup2/AJ'])await fs.mkdir(path.join(library,folder),{recursive:true});assert.equal((await F.info({journal:'Ambiguous Journal',abbreviation:''})).folder,null);
const info=await F.info({journal:'Sustainable Cities and Society',abbreviation:'SCS'});assert.equal(info.folder,'0-Elsevier/0-SCS');
assert.equal(info.localImport,true);
const data={folder:info.folder,filename:'T_2026_SCS_（测试）Title.pdf',journal:'Sustainable Cities and Society',abbreviation:'SCS',parentItemKey:'PARENT01'};
await assert.rejects(F.prepare({...data,folder:'../outside'}));await assert.rejects(F.prepare({...data,filename:'../wrong.pdf'}));await assert.rejects(F.prepare({...data,filename:'con.pdf'}));
const plan=await F.prepare(data),source=path.join(downloads,plan.temporaryName);assert.equal(path.basename(plan.temporaryName),data.filename,'Browser download uses readable filename');await fs.mkdir(path.dirname(source),{recursive:true});await fs.writeFile(source,'%PDF-1.7\nsynthetic payload');const result=await F.finish({token:plan.token,path:source});assert.equal(result.attachmentKey,'PDF00001');assert.equal(links,1);assert.equal(await fs.readFile(result.path,'utf8'),'%PDF-1.7\nsynthetic payload');assert.equal(await io.exists(source),false);assert.equal(await io.exists(path.dirname(source)),false,'Own staging directory removed');assert.equal((await F.finish({token:plan.token,path:source})).attachmentKey,'PDF00001');assert.equal(links,1);assert.equal((await F.prepare(data)).existing,true);
assert.equal((await F.info({journal:data.journal,abbreviation:''})).abbreviation,'SCS');
const bad=await F.prepare({...data,filename:'bad.pdf'});await fs.mkdir(path.dirname(path.join(downloads,bad.temporaryName)),{recursive:true});await fs.writeFile(path.join(downloads,bad.temporaryName),'<html>Login</html>');await assert.rejects(F.finish({token:bad.token,path:path.join(downloads,bad.temporaryName)}),/不是 PDF/);assert.equal(await io.exists(path.join(library,info.folder,'bad.pdf')),false);
const race=await F.prepare({...data,filename:'collision.pdf'}),racePath=path.join(downloads,race.temporaryName);await fs.mkdir(path.dirname(racePath),{recursive:true});await fs.writeFile(racePath,'%PDF-1.7\nnew');await fs.writeFile(path.join(library,info.folder,'collision.pdf'),'%PDF-1.7\nexisting');await assert.rejects(F.finish({token:race.token,path:racePath}),/未覆盖/);assert.equal(await fs.readFile(path.join(library,info.folder,'collision.pdf'),'utf8'),'%PDF-1.7\nexisting');
const long=await F.prepare({...data,filename:'T_2026_SCS_（）'+'长'.repeat(160)+'.pdf'});assert.ok(path.basename(long.temporaryName).length<=120);const guard=await F.prepare({...data,filename:'guard.pdf'});const wrong=path.join(downloads,'guard.pdf');await fs.writeFile(wrong,'%PDF-1.7 guard');await assert.rejects(F.finish({token:guard.token,path:wrong}),/不属于/);
selectedFile=path.join(root,'reader-export.pdf');await fs.writeFile(selectedFile,'%PDF-1.7\nreader export');const localPlan=await F.prepare({...data,filename:'local.pdf'});const local=await picked(localPlan.token);assert.equal(await fs.readFile(local.path,'utf8'),'%PDF-1.7\nreader export');assert.equal(await io.exists(selectedFile),true,'Never delete a user-selected PDF');const count=pickerCount;assert.equal((await picked(localPlan.token)).attachmentKey,local.attachmentKey);assert.equal(pickerCount,count,'Repeated result is idempotent');
const cancelled=await F.prepare({...data,filename:'cancelled.pdf'});selectedFile=null;assert.equal((await picked(cancelled.token)).cancelled,true);assert.equal(await io.exists(path.join(library,info.folder,'cancelled.pdf')),false);
const invalidLocal=await F.prepare({...data,filename:'invalid-local.pdf'});selectedFile=path.join(root,'html.pdf');await fs.writeFile(selectedFile,'<html>Verification</html>');await assert.rejects(picked(invalidLocal.token),/不是 PDF/);assert.equal(await io.exists(selectedFile),true);assert.equal(await io.exists(path.join(library,info.folder,'invalid-local.pdf')),false);
const collisionLocal=await F.prepare({...data,filename:'collision-local.pdf'});selectedFile=path.join(root,'reader-export.pdf');await fs.writeFile(path.join(library,info.folder,'collision-local.pdf'),'%PDF-1.7 different');await assert.rejects(picked(collisionLocal.token),/未覆盖/);

for(const [folder,code]of [['0-Survey/0-八仙过海','TGRS'],['0-Survey/2-CSR','CSR'],['1-DataSource/SD','SD']]){const dir=path.join(library,folder);await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,'T_2026_'+code+'_（）Fixture.pdf'),'%PDF-1.7 fixture')}
let classified=await F.info({journal:'Computer Science Review',abbreviation:'CSR',articleKind:'review'});assert.equal(classified.folder,'0-Survey/2-CSR');assert.equal(classified.abbreviation,'CSR');
classified=await F.info({journal:'IEEE Transactions on Geoscience and Remote Sensing',abbreviation:'TGRS',articleKind:'review'});assert.equal(classified.folder,'0-Survey/0-八仙过海');assert.equal(classified.abbreviation,'TGRS');
classified=await F.info({journal:'Remote Sensing',abbreviation:'RS',articleKind:'dataset'});assert.equal(classified.folder,'1-DataSource');assert.equal(classified.abbreviation,'RS','Data folder must not replace the journal code');
const kindPlan=await F.prepare({...data,folder:'0-Survey/0-八仙过海',filename:'T_2026_SCS_（）Review.pdf',articleKind:'review'});const kindPath=path.join(downloads,kindPlan.temporaryName);await fs.mkdir(path.dirname(kindPath),{recursive:true});await fs.writeFile(kindPath,'%PDF-1.7 kind');await F.finish({token:kindPlan.token,path:kindPath});assert.equal((await F.info({journal:data.journal,abbreviation:'',articleKind:'research'})).folder,'0-Elsevier/0-SCS','Saving a review must not reroute regular articles of the same journal');assert.equal((await F.info({journal:data.journal,abbreviation:'',articleKind:'review'})).folder,'0-Survey/0-八仙过海');

F.start();const endpoint=new Z.Server.Endpoints['/yanji/pdf/files']();assert.equal((await endpoint.init({headers:{'zotero-allowed-request':'true','zotero-server-id':'server1'},data:{action:'info'}}))[0],401);assert.equal((await endpoint.init({headers:{'zotero-allowed-request':'true','zotero-server-id':'other','zotero-api-key':'test'},data:{action:'info'}}))[0],409);assert.equal((await endpoint.init({headers:{'zotero-allowed-request':'true','zotero-server-id':'server1','zotero-api-key':'test',origin:'https://evil.example'},data:{action:'info'}}))[0],403);
const queueHeaders={'zotero-allowed-request':'true','zotero-server-id':'server1','zotero-api-key':'test'};
const targetToHold = path.join(library, info.folder, 'pending-native.pdf');
const originalExists = io.exists;
let markPrepareEntered, releasePrepare;
const prepareEntered = new Promise(resolve => { markPrepareEntered = resolve; });
const prepareBlocked = new Promise(resolve => { releasePrepare = resolve; });
io.exists = async target => {
  if (target === targetToHold) {
    markPrepareEntered();
    await prepareBlocked;
  }
  return originalExists(target);
};
const pendingPrepare = endpoint.init({
  headers: queueHeaders, data: {...data, action: 'prepare', filename: 'pending-native.pdf'}
});
let timeout;
try {
  await Promise.race([prepareEntered, pendingPrepare.then(() => {
    throw Error('Expected prepare to wait at the target file check');
  })]);
  const infoWhileSaving = await Promise.race([
    endpoint.init({headers: queueHeaders, data: {action: 'info', journal: data.journal}}),
    new Promise((resolve, reject) => {
      timeout = setTimeout(() => reject(Error('Read-only PDF form info waited on an unrelated save')), 1000);
    })
  ]);
  assert.equal(infoWhileSaving[0], 200);
  assert.equal(JSON.parse(infoWhileSaving[2]).folder, info.folder);
} finally {
  clearTimeout(timeout);
  releasePrepare();
  io.exists = originalExists;
}
assert.equal((await pendingPrepare)[0], 200);
const parallelPlans=await Promise.all(['first','second'].map(name=>endpoint.init({
  headers:queueHeaders,
  data:{...data,action:'prepare',filename:'queued-'+name+'.pdf'}
})));
assert.deepEqual(parallelPlans.map(row=>row[0]),[200,200],'Parallel browser saves must both reach prepare');
assert.notEqual(JSON.parse(parallelPlans[0][2]).token,JSON.parse(parallelPlans[1][2]).token);
let readerCalls=0,readerSource;sandbox.Zotero.isWin=true;sandbox.YanjiPDFReader={save:async({token,temporaryName})=>{readerCalls++;readerSource=path.join(downloads,token,temporaryName);await fs.mkdir(path.dirname(readerSource),{recursive:true});await fs.writeFile(readerSource,'%PDF-1.7\nnative reader bytes\n%%EOF');return readerSource}};const readerPlan=await F.prepare({...data,filename:'reader.pdf'});assert.equal(readerPlan.readerSave,true);const otherPlan=await F.prepare({...data,filename:'other-reader.pdf'});assert.equal(F.reader({token:readerPlan.token,url:'https://example.test/reader.pdf'}).pending,true);assert.equal(F.reader({token:readerPlan.token,url:'https://example.test/reader.pdf'}).pending,true);assert.throws(()=>F.pick({token:otherPlan.token}),e=>e.code==='NATIVE_SAVE_BUSY');let readerResult;for(let i=0;i<100;i++){await new Promise(r=>setTimeout(r,5));readerResult=F.pickStatus({token:readerPlan.token});if(!readerResult.pending)break}assert.ok(readerResult.path);assert.equal(readerCalls,1);for(let i=0;i<100&&await io.exists(readerSource);i++)await new Promise(r=>setTimeout(r,5));assert.equal(await io.exists(readerSource),false,'Remove only native temporary export after successful archival');assert.equal(F.reader({token:readerPlan.token}).path,readerResult.path);assert.equal(readerCalls,1,'Repeated save must reuse the native result');
// Reopening a save window must rejoin the active task, never hold a second global lock.
let releaseReader,failReader; sandbox.YanjiPDFReader.save=()=>new Promise((resolve,reject)=>{releaseReader=resolve;failReader=reject});
const resumedData={...data,sourceId:'doi:10.0000/lifecycle',filename:'resumed.pdf'};
const pendingPlan=await F.prepare(resumedData);F.reader({token:pendingPlan.token,url:'https://example.test/resumed.pdf'});
const resumed=await F.prepare(resumedData);assert.equal(resumed.token,pendingPlan.token);assert.equal(resumed.resumed,true);
assert.equal(F.pick({token:resumed.token}).operation,'reader','Do not open a file picker while the same reader task is pending');
assert.notEqual((await F.prepare({...resumedData,sourceId:'doi:10.0000/other'})).token,pendingPlan.token,'Never merge tasks for different papers');
failReader(Object.assign(Error('save deadline'),{code:'SAVE_TIMEOUT'}));await new Promise(r=>setTimeout(r,0));
assert.throws(()=>F.pickStatus({token:pendingPlan.token}),e=>e.code==='SAVE_TIMEOUT');
const nextPlan=await F.prepare(resumedData);assert.notEqual(nextPlan.token,pendingPlan.token,'A failed task must release the save lane');
F.reader({token:nextPlan.token,url:'https://example.test/resumed.pdf'});failReader(Error('test cleanup'));await new Promise(r=>setTimeout(r,0));
const health=new Z.Server.Endpoints['/yanji/health']();sandbox.Zotero.initialized=false;assert.equal(JSON.parse((await health.init({headers:{'zotero-allowed-request':'true'}}))[2]).ready,false);sandbox.Zotero.initialized=true;assert.equal(JSON.parse((await health.init({headers:{'zotero-allowed-request':'true'}}))[2]).serverID,'server1');assert.equal((await health.init({headers:{origin:'https://evil.test'}}))[0],403);
console.log('PASS journal auto folders/codes, manual priority, bounded Zotero lookup, ambiguity, readable staging, task path isolation and PDF/link deduplication');
const fresh=await F.info({journal:'Artificial Intelligence Science and Engineering',abbreviation:'',sourceHost:'ieeexplore.ieee.org'});assert.equal(fresh.folder,'IEEE/AISE');assert.equal(fresh.abbreviation,'AISE');assert.equal(fresh.newFolder,'IEEE/AISE');assert.equal(await io.exists(path.join(library,fresh.folder)),false,'Only create the journal directory on save');
const newPlan=await F.prepare({folder:fresh.folder,createFolder:true,filename:'SS-P1-R-G_202609_AISE_（）Test.pdf',journal:fresh.journal,abbreviation:fresh.abbreviation});assert.equal(await io.exists(path.join(library,fresh.folder)),true);assert.equal((await F.info({journal:fresh.journal,sourceHost:'ieeexplore.ieee.org'})).newFolder,undefined,'Existing journal directories must be reused');await assert.rejects(F.prepare({folder:'../escape',createFolder:true,filename:'test.pdf'}));
assert.equal((await F.info({journal:'Another New Journal',sourceHost:'unknown.example'})).folder,null,'Unknown publishers must keep the manual folder choice');const ambiguous=await F.info({journal:'Ambiguous Journal',sourceHost:'ieeexplore.ieee.org'});assert.equal(ambiguous.folder,null);assert.equal(ambiguous.newFolder,undefined,'Ambiguous existing journal matches must never create a duplicate');
await fs.mkdir(path.join(library,'0-Elsevier/US'),{recursive:true});await fs.writeFile(path.join(library,'0-Elsevier/US/T_2026_US_（）Fixture.pdf'),'%PDF-1.7 fixture');prefs.set('extensions.yanji.pdfFiles.journals',JSON.stringify({'Urban Studies':{folder:'0-Elsevier/US',abbreviation:'US'}}));let sage=await F.info({journal:'Urban Studies',sourceHost:'journals.sagepub.com'});assert.equal(sage.folder,null,'Reject an existing directory under a conflicting publisher');await fs.mkdir(path.join(library,'0-SAGE'));sage=await F.info({journal:'Urban Studies',sourceHost:'journals.sagepub.com'});assert.equal(sage.folder,'0-SAGE/US');assert.equal(sage.newFolder,'0-SAGE/US');await fs.mkdir(path.join(library,'0-SAGE/US'));sage=await F.info({journal:'Urban Studies',sourceHost:'journals.sagepub.com'});assert.equal(sage.folder,'0-SAGE/US');await fs.mkdir(path.join(library,'Custom/US'),{recursive:true});prefs.set('extensions.yanji.pdfFiles.journals',JSON.stringify({'Urban Studies':{folder:'Custom/US',abbreviation:'US'}}));assert.equal((await F.info({journal:'Urban Studies',sourceHost:'journals.sagepub.com'})).folder,'Custom/US','Keep deliberate project folders outside publisher roots');console.log('PASS publisher conflict rejection and custom-folder priority');
await fs.mkdir(path.join(library,'0-Springer'));
for(const sourceHost of ['link.springer.com','link.springernature.com']){
 const springer=await F.info({journal:'Autonomous Agents and Multi-Agent Systems',abbreviation:'Auton Agent Multi-Agent Syst',sourceHost});
 assert.equal(springer.folder,'0-Springer/AAMAS');assert.equal(springer.abbreviation,'AAMAS');assert.equal(springer.newFolder,springer.folder);assert.equal(await io.exists(path.join(library,springer.folder)),false);
}
const springerPlan=await F.prepare({folder:'0-Springer/AAMAS',createFolder:true,filename:'T_20260902a_AAMAS_（）Test.pdf',journal:'Autonomous Agents and Multi-Agent Systems',abbreviation:'AAMAS'});
assert.equal(await io.exists(path.join(library,'0-Springer/AAMAS')),true);assert.equal((await F.info({journal:'Autonomous Agents and Multi-Agent Systems',sourceHost:'link.springer.com'})).newFolder,undefined);
console.log('PASS Springer publisher, compact journal code, save-time creation and existing folder reuse');
function aamasEdition(year) {
  return {
    journal: "AAMAS " + year + ": Proceedings of the International Conference on Autonomous Agents and Multiagent Systems",
    abbreviation:"AAMAS", sourceHost:"dl.acm.org", itemType:"conferencePaper", conferenceYear:year,
    conferenceCode:"AAMAS"+year
  };
}
const editionPrefs = 'extensions.yanji.pdfFiles.journals';
const iclr = {
  journal:'ICLR 2026 Conference',abbreviation:'ICLR',sourceHost:'openreview.net',
  itemType:'conferencePaper',conferenceYear:'2026',conferenceCode:'ICLR2026'
};
await fs.mkdir(path.join(library,'Confs/ICLR2026'));
const newEdition = await F.info(iclr);
assert.equal(newEdition.folder,'Confs/ICLR/26','Plan a nested directory for a conference series not yet in the library');
assert.equal(newEdition.newFolder,newEdition.folder);
assert.equal(newEdition.newFolderParent,'Confs/ICLR');
assert.equal(newEdition.abbreviation,'ICLR26');
assert.deepEqual(JSON.parse(JSON.stringify(newEdition.newConferenceFolder)),{root:'Confs',name:'ICLR',year:'26'});
assert.equal(await io.exists(path.join(library,'Confs/ICLR')),false,'A proposal does not create the series directory');
const missingIclrYear = await F.info({...iclr,conferenceYear:'',conferenceCode:''});
assert.equal(missingIclrYear.folder,null,'No earlier edition is inferred from the flat archive');
assert.equal(missingIclrYear.newFolder,undefined);
assert.equal(missingIclrYear.conferenceEditionNeedsYear,true);
assert.deepEqual(JSON.parse(JSON.stringify(missingIclrYear.newConferenceFolder)),{root:'Confs',name:'ICLR',year:''});
await F.prepare({folder:newEdition.folder,createFolder:true,filename:'ICLR-test.pdf',journal:iclr.journal,abbreviation:newEdition.abbreviation});
assert.equal(await io.exists(path.join(library,newEdition.folder)),true,'One save request creates the series and year');
assert.equal(await io.exists(path.join(library,'Confs/ICLR2026')),true,'Existing flat archives are left where they are');
assert.equal((await F.info(iclr)).newConferenceFolder,undefined,'An existing edition needs no proposal');
const priorPath=path.join(library,'Confs/ICLR/2026/T_20260126a_ICLR2026_（）Paper.pdf');
const nextPath=path.join(library,'Confs/ICLR/26/T260126a_ICLR26_（）Paper.pdf');
await fs.writeFile(nextPath,'%PDF-1.7 test');
assert.equal((await F.info({...iclr,previousPDFPath:priorPath})).renamedPath,nextPath);
assert.equal((await F.info({...iclr,previousPDFPath:path.join(root,'outside.pdf')})).renamedPath,undefined);
const olderEdition = await F.info({...iclr,conferenceYear:'1999',conferenceCode:'ICLR1999'});
assert.deepEqual(JSON.parse(JSON.stringify(olderEdition.newConferenceFolder)),{root:'Confs',name:'ICLR',year:'1999'});
await F.prepare({folder:olderEdition.folder,createFolder:true,filename:'older-edition-test.pdf',journal:iclr.journal,abbreviation:olderEdition.abbreviation});
assert.equal(await io.exists(path.join(library,'Confs/ICLR/1999')),true);
for (const year of ['2025','2026']) await fs.mkdir(path.join(library,'Confs/AAMAS'+year));
prefs.set(editionPrefs, JSON.stringify({
  [aamasEdition('2025').journal]:{folder:'Confs/AAMAS2025',abbreviation:'AAMAS'},
  [aamasEdition('2026').journal]:{folder:'Confs/AAMAS2025',abbreviation:'AAMAS'}
}));
let meeting;
for (const year of ['2025','2026']) {
  const input=aamasEdition(year);
  meeting=await F.info(input);
  assert.equal(meeting.folder,'Confs/AAMAS/'+year.slice(2),'Use the confirmed edition, including when legacy AAMAS mappings or directories exist');
  assert.equal(meeting.abbreviation,'AAMAS'+year.slice(2));
  assert.equal(meeting.newFolder,meeting.folder);
  assert.equal(meeting.editionFolders,true);
  assert.equal(meeting.newFolderParent,year==='2025'?'Confs/AAMAS':undefined);
  assert.equal(meeting.legacyConferenceDefault.folder,'Confs/AAMAS'+year);
  assert.equal(meeting.legacyConferenceDefault.abbreviation,'AAMAS');
  assert.equal(await io.exists(path.join(library,meeting.folder)),false,'Folder preview is read-only');
  await F.prepare({folder:meeting.folder,createFolder:true,filename:'T_'+year+'_AAMAS'+year+'_Test.pdf',journal:input.journal,abbreviation:meeting.abbreviation});
  assert.equal(await io.exists(path.join(library,meeting.folder)),true,'Create year under the conference family on save');
  assert.equal((await F.info(input)).newFolder,undefined);
  assert.equal(await io.exists(path.join(library,'Confs/AAMAS'+year)),true,'Keep the parallel legacy directory');
}
assert.equal((await F.info({...aamasEdition('2026'),conferenceYear:'',conferenceCode:'',journal:'AAMAS'})).newFolder,undefined,'Unknown edition does not create a guessed annual directory');
for(const folder of ['Custom/Untested/2027','Confs/Untested/notes','Confs/Untested/2027/extra','Confs//Untested/2027','Confs/CON/2027']){
  await assert.rejects(F.prepare({folder,createFolder:true,filename:'test.pdf',journal:'Fixture',abbreviation:'FIX'}),'Reject unpermitted nested creation: '+folder);
}
assert.equal(await io.exists(path.join(library,'Confs/Untested')),false);
assert.equal(await io.exists(path.join(library,'Confs/CON')),false);
await fs.mkdir(path.join(library,'Confs/Example/2025'),{recursive:true});
const knownHierarchy = await F.info({
  journal:'Example 2026: Proceedings of the Example Conference',abbreviation:'EXAMPLE',
  sourceHost:'dl.acm.org',itemType:'conferencePaper',conferenceYear:'2026',conferenceCode:'EXAMPLE2026'
});
assert.equal(knownHierarchy.folder,'Confs/Example/26','Respect an established explicit annual folder structure');
assert.equal(knownHierarchy.abbreviation,'EXAMPLE26');
prefs.delete(editionPrefs);
const cikm = {
  journal: "CIKM '26: Proceedings of the 35th ACM International Conference on Information and Knowledge Management",
  abbreviation: 'CIKM', sourceHost: 'dl.acm.org', itemType: 'conferencePaper',
  conferenceYear: '2026', conferenceCode: 'CIKM2026'
};
const legacyFolder = 'Confs/CIKM2P3ACMICIKM2026';
const preference = 'extensions.yanji.pdfFiles.journals';
prefs.set(preference, JSON.stringify({[cikm.journal]:{folder:legacyFolder, abbreviation:'CIKM2P3ACMICIKM'}}));
await fs.mkdir(path.join(library,'Confs/CIKM2025'));
let cikmInfo = await F.info(cikm);
assert.equal(cikmInfo.folder,'Confs/CIKM/26','Use the explicit ACM conference name and edition year');
assert.equal(cikmInfo.newFolder,'Confs/CIKM/26');
assert.equal(cikmInfo.abbreviation,'CIKM26');
assert.equal(cikmInfo.legacyConferenceDefault.folder,legacyFolder);
assert.equal(cikmInfo.legacyConferenceDefault.abbreviation,'CIKM2P3ACMICIKM');
assert.equal(await io.exists(path.join(library,cikmInfo.folder)),false,'Opening the form does not create a folder');
await fs.mkdir(path.join(library,legacyFolder));
assert.equal((await F.info(cikm)).folder,'Confs/CIKM/26','An old generated association does not beat the corrected default');
await F.prepare({folder:cikmInfo.folder,createFolder:true,filename:'T_20261106_CIKM2026_Test.pdf',journal:cikm.journal,abbreviation:cikmInfo.abbreviation});
cikmInfo = await F.info(cikm);
assert.equal(cikmInfo.folder,'Confs/CIKM/26');
assert.equal(cikmInfo.newFolder,undefined,'Reuse the same edition directory');
assert.equal(await io.exists(path.join(library,legacyFolder)),true,'Keep any directory created by an older version');
await F.prepare({folder:'Confs/CIKM 2026 Papers',createFolder:true,filename:'T_20261106_CIKM2026_Test.pdf',journal:cikm.journal,abbreviation:'CIKM2026'});
prefs.set(preference, JSON.stringify({[cikm.journal]:{folder:'Confs/CIKM 2026 Papers', abbreviation:'MyCIKM'}}));
assert.equal((await F.info(cikm)).folder,'Confs/CIKM 2026 Papers','A manually chosen directory takes precedence');
assert.equal((await F.info(cikm)).abbreviation,'MyCIKM');
prefs.delete(preference);
await fs.mkdir(path.join(library,'Confs/CIKM/2025'),{recursive:true});
await fs.mkdir(path.join(library,'Confs/CIKM/2026'),{recursive:true});
prefs.set(preference, JSON.stringify({[cikm.journal]:{folder:'Confs/【已完成】CIKM25',abbreviation:'CIKM25'}}));
assert.equal((await F.info(cikm)).folder,'Confs/CIKM/26','A stale disappeared mapping does not block an established annual destination');
prefs.set(preference, JSON.stringify({[cikm.journal]:{folder:'Confs/CIKM2025',abbreviation:'CIKM2025'}}));
assert.equal((await F.info(cikm)).folder,'Confs/CIKM/26','A still-existing legacy folder from another edition must not override the real year');
prefs.set(preference, JSON.stringify({[cikm.journal]:{folder:'Confs/CIKM/2025',abbreviation:'CIKM2025'}}));
assert.equal((await F.info(cikm)).folder,'Confs/CIKM/26','An established sibling edition is not a manual project mapping');
let uncertain=await F.info({...cikm,conferenceYear:'',conferenceCode:''});
assert.equal(uncertain.folder,null,'The conference year must be determined before matching earlier yearly aliases');
assert.equal(uncertain.conferenceEditionNeedsYear,true);
prefs.delete(preference);
await fs.mkdir(path.join(library,'Confs/KDD/2025'),{recursive:true});
let sigkdd=await F.info({...cikm,journal:'2025 ACM SIGKDD Conference on Knowledge Discovery and Data Mining',abbreviation:'SIGKDD',conferenceYear:'2025',conferenceCode:'SIGKDD2025'});
assert.equal(sigkdd.folder,'Confs/KDD/2025');
assert.equal(sigkdd.abbreviation,'KDD25');
for (const [acronym,folder,year] of [['ACMMM','ACM MM','2024'],['ISPRSCONGRESS','ISPRS Congress','2026'],['ISPRSGSW','ISPRS Geospatial Week','2025'],['UBICOMP','UbiComp','2025']]) {
  await fs.mkdir(path.join(library,'Confs',folder,year),{recursive:true});
  const selected=await F.info({...cikm,journal:folder,abbreviation:acronym,conferenceYear:year,conferenceCode:acronym+year});
  assert.equal(selected.folder,'Confs/'+folder+'/'+year);
  assert.equal(selected.abbreviation,acronym+year.slice(2));
}
assert.equal((await F.info({journal:'Transactions on Machine Learning Research',abbreviation:'TMLR',itemType:'journalArticle'})).folder,'Confs/TMLR','Conference series logic must leave the TMLR journal intact');
console.log('PASS ACM edition folder and abbreviation, old automatic mapping, manual override and custom directory creation');
sandbox.Zotero.getTempDirectory=()=>({path:path.join(root,'tmp')});sandbox.Zotero.File={putContentsAsync:(p,html)=>fs.writeFile(p,html,'utf8'),pathToFile:p=>({path:p})};sandbox.Services={io:{newFileURI:file=>({spec:'file:///'+file.path.replace(/\\/g,'/')})}};sandbox.IOUtils.write=(p,data,options)=>fs.writeFile(p,Buffer.from(data),{flag:options.mode==='append'?'a':'wx'});
const readable=await F.readerHTML({key:'a'.repeat(64),html:'<!doctype html><html><head><title>Test</title></head><body><p>Readable text</p></body></html>'});assert.ok(readable.url.endsWith('.html'));await assert.rejects(F.readerHTML({key:'../escape',html:'<!doctype html>bad'}),/无效/);await assert.rejects(F.readerHTML({key:'a'.repeat(64),html:'<!doctype html><script>alert(1)</script>'}),/无效/);
const uploadPlan=await F.prepare({folder:'Confs/AAMAS/26',filename:'T260524_AAMAS26_（）Upload.pdf',journal:meeting.journal,abbreviation:'AAMAS2026'}),binary=Buffer.from('%PDF-1.7\n'+('verified PDF bytes '.repeat(1000))+'\n%%EOF');
await assert.rejects(F.readerUpload({token:uploadPlan.token,offset:1,total:binary.length,base64:binary.subarray(0,1024).toString('base64')}),/不是 PDF/);
let uploaded;for(let offset=0;offset<binary.length;offset+=1024)uploaded=await F.readerUpload({token:uploadPlan.token,offset,total:binary.length,base64:binary.subarray(offset,offset+1024).toString('base64')});assert.equal(uploaded.complete,true);assert.deepEqual(await fs.readFile(uploaded.result.path),binary);assert.equal((await F.readerUpload({token:uploadPlan.token})).result.path,uploaded.result.path,'Repeated completed upload reuses its result');
console.log('PASS conference/year folders, escaped reader cache and ordered native PDF byte upload with idempotent completion');
await fs.mkdir(path.join(library,'0-Elsevier/APG'),{recursive:true});const apgName='T261102a_APG_（）Catalog fixture.pdf';await fs.writeFile(path.join(library,'0-Elsevier/APG',apgName),'%PDF-1.7 fixture');sandbox.Zotero.Feeds={getAll:()=>[{name:'Nature'}]};sandbox.Zotero.ItemFields={getID:field=>{assert.equal(field,'publicationTitle');return 12}};sandbox.Zotero.DB={queryAsync:async(sql,args)=>{assert.ok(sql.startsWith('SELECT '));assert.equal(args[1],1);return[{path:'storage:'+apgName,journal:'Applied Geography'}]}};const catalog=await F.catalog();assert.equal(catalog.root,library);const apg=catalog.rows.find(row=>row.folder==='0-Elsevier/APG');assert.equal(apg.journal,'Applied Geography');assert.equal(apg.abbreviation,'APG');assert.ok(catalog.rows.every(row=>!row.folder.endsWith('/HFPapers')));assert.equal((await F.info({journal:'Applied Geography'})).journalCatalog,true);
console.log('PASS new journal directory planning, save-time creation, segmented prefix compatibility and directory reuse');
let sourceContext;sandbox.YanjiPDFImport={metadata:(data,context)=>{sourceContext=context;return{...data,sourceLabel:context.abbreviation}},add:async()=>({attachmentKey:'STORED01',parentItemKey:'PARENT01'})};await F.prepare({folder:'0-Elsevier/0-SCS',filename:'T_2026_SCS_（）Tagged metadata fixture.pdf',journal:'Sustainable Cities and Society',abbreviation:'SCS',autoImport:true,metadata:{title:'Fixture',authors:['Alice Smith']}});assert.equal(sourceContext.abbreviation,'SCS');assert.equal(sourceContext.folder,'0-Elsevier/0-SCS','Source label uses selected library code and directory');delete sandbox.YanjiPDFImport;
}finally{if(path.dirname(root)!==path.resolve('work')||!path.basename(root).startsWith('pdf-file-test-'))throw Error('Unsafe cleanup');await fs.rm(root,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
