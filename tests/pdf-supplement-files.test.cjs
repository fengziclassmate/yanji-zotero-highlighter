const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const sync = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');

(async () => {
  const work = path.resolve('work');
  const root = await fs.mkdtemp(path.join(work,'pdf-supplement-files-'));
  const library = path.join(root,'PaperLib');
  const paper = path.join(library,'SCS','My article.pdf');
  const storedMain = path.join(root,'Zotero-storage','Stored main.pdf');
  const temporary = path.join(root,'Downloads','研迹临时');
  const preferences = new Map([['extensions.yanji.pdfFiles.root',library]]);
  const imports = [];
  const syncedOnly = [];
  const items = new Map();
  const mainBytes = Buffer.from('%PDF-1.7\nOriginal article\n%%EOF');
  const zip = content => Buffer.concat([Buffer.from([80,75,3,4]),Buffer.from(content)]);
  const hash = async file => crypto.createHash('md5').update(await fs.readFile(file)).digest('hex');
  const pdfAttachment = (file, key, parentItemID) => ({
    key,parentItemID,isPDFAttachment:()=>true,getFilePathAsync:async()=>file,
    get attachmentHash(){return hash(file)}
  });
  const parent = {id:5,libraryID:1,isRegularItem:()=>true,getAttachments:()=>[...syncedOnly,...imports.map(row=>row.attachment.key)]};
  items.set(parent.id,parent);
  items.set('MAIN0001',pdfAttachment(storedMain,'MAIN0001',parent.id));
  items.set('ORPHAN01',pdfAttachment(paper,'ORPHAN01',null));
  class LocalRoot {
    async _authenticateWriteRequest(request) {
      return request.headers.get('Zotero-API-Key') === 'test' ? null : [401,'text/plain','Unauthorized'];
    }
  }
  const Zotero = {
    isWin: process.platform==='win32', Libraries:{userLibraryID:1},
    Prefs:{get:key=>preferences.get(key),set:(key,value)=>preferences.set(key,value)},
    Items:{getByLibraryAndKey:(id,key)=>id===1 ? items.get(key) : undefined,
      getAsync:async ids=>Array.isArray(ids) ? ids.map(id=>items.get(id)) : items.get(ids)},
    Utilities:{randomString:()=>crypto.randomBytes(16).toString('hex'),Internal:{md5Async:hash}},
    Attachments:{importFromFile:async options=>{
      const attachment=pdfAttachment(options.file,'SUP0000'+(imports.length+1),options.parentItemID);
      items.set(attachment.key,attachment);
      imports.push({options,attachment});
      return attachment;
    }},
    Server:{Endpoints:{},LocalAPI:{Root:LocalRoot,getServerID:()=> 'test-server'}},
    logError:()=>{}
  };
  const IOUtils = {
    stat:async file=>{
      const info=await fs.lstat(file);
      return {type:info.isDirectory()?'directory':'regular',isSymlink:info.isSymbolicLink()};
    },
    makeDirectory:dir=>fs.mkdir(dir,{recursive:true}),
    getChildren:async dir=>(await fs.readdir(dir)).map(name=>path.join(dir,name)),
    exists:async file=>fs.access(file).then(()=>true,error=>{if(error.code==='ENOENT')return false;throw error}),
    read:async (file,{maxBytes})=>{
      const handle=await fs.open(file,'r');
      try{const data=Buffer.alloc(maxBytes);const {bytesRead}=await handle.read(data);return data.subarray(0,bytesRead)}
      finally{await handle.close()}
    },
    copy:(file,target)=>fs.copyFile(file,target,sync.constants.COPYFILE_EXCL),
    remove:async file=>(await fs.lstat(file)).isDirectory() ? fs.rmdir(file) : fs.unlink(file)
  };
  try {
    for (const file of [paper,storedMain]) {
      await fs.mkdir(path.dirname(file),{recursive:true});
      await fs.writeFile(file,mainBytes);
    }
    const scope = {Zotero,IOUtils,PathUtils:{join:path.join,parent:path.dirname,filename:path.basename,isAbsolute:path.isAbsolute},
      Headers,URLSearchParams,TextDecoder};
    vm.runInNewContext(sync.readFileSync('zotero/pdf-files.js','utf8'),scope);
    const native = scope.YanjiPDFFiles;
    native.start();
    const headers={'zotero-allowed-request':'true','zotero-server-id':'test-server','zotero-api-key':'test'};
    const request=(action,fields={},override={})=>{
      const endpoint = new Zotero.Server.Endpoints['/yanji/pdf/files']();
      return endpoint.init({headers:{...headers,...override},data:{action,...fields}});
    };
    async function ok(action,fields) {
      const [status,,body]=await request(action,fields);
      assert.equal(status,200,body);
      return JSON.parse(body);
    }
    async function reject(action,fields,message) {
      const [status,,body]=await request(action,fields);
      assert.equal(status,400,body);
      assert.match(JSON.parse(body).error,message);
    }
    const planRequest={pdfPath:paper, attachmentKey:'MAIN0001',filename:'dataset.zip',identity:'a'.repeat(64)};
    assert.equal((await ok('info')).supplementFiles,true);
    assert.equal((await request('supplement-prepare',planRequest,{'zotero-api-key':'wrong'}))[0],401);
    await reject('supplement-prepare',{...planRequest,identity:'not-a-sha256'},/来源无效/);
    await reject('supplement-prepare',{...planRequest,pdfPath:storedMain},/不在当前文献库/);
    await reject('supplement-prepare',{...planRequest,pdfPath:paper.replace('SCS','SCS'+path.sep+'..'+path.sep+'SCS')},/先将正文/);
    await reject('supplement-prepare',{...planRequest,filename:'../data.zip'},/文件名无效/);
    await reject('supplement-prepare',{...planRequest,filename:'payload.exe'},/不支持/);
    const targetDir=path.join(path.dirname(paper),'My article - 补充材料');
    const first=await ok('supplement-prepare',planRequest);
    assert.equal(await IOUtils.exists(targetDir),false);
    async function stage(plan,content) {
      const file=path.join(temporary,plan.temporaryName);
      await fs.mkdir(path.dirname(file),{recursive:true});
      await fs.writeFile(file,content);
      return {token:plan.token,path:file};
    }
    const download=await stage(first,zip('dataset example'));
    await reject('supplement-finish',{...download,path:download.path.replace('研迹临时','Elsewhere')},/不属于/);
    const original=await ok('supplement-finish',{...download,mime:'application/zip'});
    assert.equal(original.path,path.join(targetDir,'dataset.zip'));
    assert.deepEqual(await fs.readFile(original.path),zip('dataset example'));
    assert.equal(original.attachmentKey,'SUP00001');
    assert.equal(imports[0].options.parentItemID,parent.id);
    assert.equal(imports[0].options.contentType,'application/zip');
    assert.equal(await IOUtils.exists(download.path),false);
    assert.equal(await IOUtils.exists(path.dirname(download.path)),false);
    assert.deepEqual(await ok('supplement-finish',download),original);
    assert.ok(!(await ok('info')).folders.some(folder=>folder.endsWith(' - 补充材料')));

    native.stop();
    native.start();
    const retry=await ok('supplement-prepare',{...planRequest,filename:'renamed.zip'});
    assert.deepEqual(await ok('supplement-finish',await stage(retry,zip('dataset example'))),original);
    const collide=await ok('supplement-prepare',{...planRequest,identity:'b'.repeat(64)});
    const second=await ok('supplement-finish',await stage(collide,zip('different data')));
    assert.equal(path.basename(second.path),'dataset (2).zip');
    assert.notEqual(second.attachmentKey,original.attachmentKey);
    assert.deepEqual(await fs.readFile(original.path),zip('dataset example'));
    assert.equal(imports.length,2);

    const remoteBytes = zip('attachment already synced but not downloaded');
    syncedOnly.push('REMOTE01');
    items.set('REMOTE01',{
      key:'REMOTE01', attachmentHash:undefined,
      attachmentSyncedHash:crypto.createHash('md5').update(remoteBytes).digest('hex')
    });
    const remotePlan=await ok('supplement-prepare',{...planRequest,filename:'remote.zip',identity:'5'.repeat(64)});
    const remoteResult=await ok('supplement-finish',await stage(remotePlan,remoteBytes));
    assert.equal(remoteResult.attachmentKey,'REMOTE01');
    assert.equal(imports.length,2);
    assert.deepEqual(await fs.readFile(remoteResult.path),remoteBytes);

    const unnamed=await ok('supplement-prepare',{...planRequest,filename:'',attachmentKey:'',identity:'c'.repeat(64)});
    assert.equal(path.basename(unnamed.temporaryName),'补充材料.tmp');
    const unnamedPDF=await ok('supplement-finish',{
      ...await stage(unnamed,Buffer.from('%PDF-1.7\nSupplementary PDF\n%%EOF')),mime:'application/pdf'
    });
    assert.equal(path.basename(unnamedPDF.path),'补充材料.pdf');
    assert.equal(unnamedPDF.attachmentKey,undefined);
    const cdn=await ok('supplement-prepare',{...planRequest, filename:'',attachmentKey:'',identity:'3'.repeat(64)});
    const detected=await ok('supplement-finish',{...await stage(cdn,zip('generic archive')),mime:'application/octet-stream'});
    assert.equal(path.basename(detected.path),'补充材料.zip');
    const cdnImage=await ok('supplement-prepare',{...planRequest,filename:'Figure S1',attachmentKey:'',identity:'4'.repeat(64)});
    const detectedImage=await ok('supplement-finish',{
      ...await stage(cdnImage,Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])),mime:'application/octet-stream'
    });
    assert.equal(path.basename(detectedImage.path),'Figure S1.png');
    const guessed=await ok('supplement-prepare',{...planRequest,filename:'Supplementary tables',attachmentKey:'ORPHAN01',identity:'d'.repeat(64)});
    const guessedResult=await ok('supplement-finish',{
      ...await stage(guessed,zip('fake xlsx for magic-byte check')),filename:'Table S1.xlsx',mime:'application/octet-stream'
    });
    assert.equal(path.basename(guessedResult.path),'Table S1.xlsx');
    assert.match(guessedResult.warning,/正文未匹配/);
    assert.equal(imports.length,2);

    const html=await ok('supplement-prepare',{...planRequest,filename:'login.zip',identity:'e'.repeat(64)});
    await reject('supplement-finish',{...await stage(html,'\ufeff<!-- wait -->\n<!doctype html><html>Verify</html>'),mime:'application/zip'},/返回了网页/);
    assert.equal(await IOUtils.exists(path.join(targetDir,'login.zip')),false);
    const wrongType=await ok('supplement-prepare',{...planRequest,filename:'sheet.xlsx',identity:'f'.repeat(64)});
    await reject('supplement-finish',await stage(wrongType,'%PDF-1.7 File mislabeled as spreadsheet'),/类型不符/);
    const sameBody=await ok('supplement-prepare',{...planRequest,filename:'body.pdf',identity:'1'.repeat(64)});
    await reject('supplement-finish',await stage(sameBody,mainBytes),/与正文 PDF 相同/);

    const changed=await ok('supplement-prepare',{...planRequest,identity:'2'.repeat(64)});
    const changedFile=await stage(changed,zip('do not move'));
    preferences.set('extensions.yanji.pdfFiles.root',path.dirname(library));
    await reject('supplement-finish',changedFile,/根目录已改变/);
    assert.equal(await IOUtils.exists(changedFile.path),true);
    assert.deepEqual(await fs.readFile(paper),mainBytes);
    console.log('PASS supplement authentication, isolated staging, MIME and name validation, archival, collision, restart deduplication and parent ownership');
  } finally {
    if(path.dirname(root)!==work||!path.basename(root).startsWith('pdf-supplement-files-'))throw Error('Unsafe cleanup');
    await fs.rm(root,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1});