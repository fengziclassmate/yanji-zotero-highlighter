const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const copy=value=>structuredClone(value);
function harness(){
  const local=new Map(),notes=new Map(),writes=[],reads=[],bridgeCalls=[],tokens=new Map();let nextToken=0,storageWrites=0;
  const binding={serverID:'template-test-server',itemKey:'PARENT01',title:'绑定文献'};
  const parent={key:binding.itemKey,version:3,data:{key:binding.itemKey,itemType:'journalArticle',title:'绑定文献',DOI:'10.0000/template-sync-fixture'}};
  const storage={
    async get(keys){if(keys===null)return Object.fromEntries([...local].map(([k,v])=>[k,copy(v)]));const names=Array.isArray(keys)?keys:[keys];return Object.fromEntries(names.filter(k=>local.has(k)).map(k=>[k,copy(local.get(k))]));},
    async set(values){storageWrites++;for(const[k,v]of Object.entries(values))local.set(k,copy(v));},
    async remove(keys){for(const k of Array.isArray(keys)?keys:[keys])local.delete(k);},
    async getKeys(){return [...local.keys()];}
  };
  const Z={
    library:'users/0',tag:'研迹网页标注',connection:{serverID:binding.serverID},
    async connect(){return{serverID:binding.serverID};},
    async findDOI(){return[{key:parent.key,title:parent.data.title,doi:parent.data.DOI}];},
    async read(path,allow404=false){
      reads.push(path);
      if(path==='users/0/items/'+parent.key)return copy(parent);
      if(path==='users/0/items/'+parent.key+'/children?format=json')return [...notes.values()].filter(n=>n.data.parentItem===parent.key).map(copy);
      const key=path.split('/').at(-1),note=notes.get(key);
      if(note)return copy(note);if(allow404)return null;throw Error('Unexpected read: '+path);
    },
    async write(path,method,data,headers={}){
      if(path==='../yanji/library-tools'){
        bridgeCalls.push(copy(data));
        assert.equal(method,'POST');assert.equal(data.itemKey,parent.key);
        if(data.action==='preview'){
          const token='preview-'+(++nextToken),result={templateName:data.templateName,html:'<h1>'+data.templateName+'</h1><h2>研究方法</h2><p>模板人工区域。</p>',token};
          tokens.set(token,result);return copy(result);
        }
        if(data.action==='verify-preview'){assert.ok(tokens.has(data.token),'Preview token belongs to this preview');return copy(tokens.get(data.token));}
        throw Error('Unexpected template action: '+data.action);
      }
      writes.push({path,method,data:copy(data),headers:copy(headers)});
      if(path==='users/0/items'&&method==='POST'){
        assert.equal(data.length,1);const row=copy(data[0]);assert.equal(row.itemType,'note');assert.equal(row.parentItem,parent.key);assert.ok(!notes.has(row.key),'Never POST a duplicate note key');
        row.version=1;notes.set(row.key,{key:row.key,version:1,data:row});return{successful:{0:{key:row.key}}};
      }
      const key=path.split('/').at(-1),note=notes.get(key);
      assert.ok(note,'PATCH only updates an existing note');assert.equal(method,'PATCH');
      assert.equal(headers['If-Unmodified-Since-Version'],String(note.version),'Optimistic concurrency header preserved');
      Object.assign(note.data,copy(data));note.version++;note.data.version=note.version;return note.version;
    }
  };
  const Store={async ready(){},async write(page,extra={}){local.set('page:'+page.id,copy(page));for(const[k,v]of Object.entries(extra))local.set(k,copy(v));},async linked(b){return [...local].filter(([k,v])=>k.startsWith('page:')&&v.binding?.serverID===b.serverID&&v.binding.itemKey===b.itemKey).map(([,v])=>copy(v));}};
  const event={addListener(){}};
  const context={
    console,structuredClone,URL,TextEncoder,crypto:crypto.webcrypto,setTimeout,clearTimeout,
    chrome:{storage:{local:storage,session:storage},action:{setBadgeText:async()=>{},setBadgeBackgroundColor:async()=>{}},runtime:{getURL:path=>'chrome-extension://template-tests/'+path,onMessage:event,onInstalled:event},windows:{onBoundsChanged:event},sidePanel:{setPanelBehavior:async()=>{}}},
    YanjiZotero:Z,YanjiStore:Store,
    importScripts(...names){for(const name of names)if(name==='shared.js'||name==='template-note.js')vm.runInContext(fs.readFileSync('yanji-edge/'+name,'utf8'),context,{filename:name});}
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync('yanji-edge/background.js','utf8')+'\nglobalThis.__templateSyncTest={syncPage,previewTemplate,applyTemplate,syncAndRecord,Z};',context,{filename:'background.js'});
  local.set('settings',{...copy(context.Yanji.defaults),autoSyncOnOpen:false});
  function annotation(id,url,quote){return{id,url,title:'绑定文献',quote,comment:'自己的批注',category:'content',createdAt:'2026-11-13T01:00:00Z',segments:[{index:0,heading:'方法',translated:true,original:'Original context.',sentencePairs:[]}]};}
  function addPage(id='url:https://example.test/paper-a',url='https://example.test/paper-a',annotations=[annotation('ann-a',url,'摘录 A')]){
    const p={id,url,title:parent.data.title,doi:'',annotations:copy(annotations),binding:copy(binding),updatedAt:'2026-11-13T01:00:00Z'};local.set('page:'+id,p);return id;
  }
  const id=addPage(),linkKey='link:'+binding.serverID+':'+binding.itemKey;
  const managedNote=()=>[...notes.values()].find(n=>n.data.tags?.some(t=>t.tag===Z.tag));
  function editNote(html){const n=managedNote();n.data.note=html;n.version++;n.data.version=n.version;return n;}
  function updateQuote(text){const p=local.get('page:'+id);p.annotations[0].quote=text;}
  function addOtherNote(key='USERNT01',html='<h1>网页阅读标注</h1><p>用户自己的普通笔记。</p>'){notes.set(key,{key,version:1,data:{key,version:1,itemType:'note',parentItem:parent.key,note:html,tags:[]}});return key;}
  return{...context.__templateSyncTest,Y:context.Yanji,T:context.YanjiTemplateNotes,id,local,notes,writes,reads,bridgeCalls,linkKey,binding,parent,managedNote,editNote,updateQuote,annotation,addPage,addOtherNote,get storageWrites(){return storageWrites;}};
}
const template={templateName:'[item] 深读笔记',html:'<h1>自己的文献模板</h1><h2>研究问题</h2><p>研究问题写在这里。</p><h2>方法</h2><p>自己写的方法。</p>'};
const tests=[];
function test(name,run){tests.push({name,run});}

test('default notes keep the existing rendering and manual-summary behavior',async()=>{
  const h=harness(),first=await h.syncPage(h.id,false);
  assert.equal(h.notes.size,1);assert.equal(h.writes.filter(w=>w.method==='POST').length,1);
  const n=h.managedNote();assert.ok(n.data.note.startsWith('<h1>'+h.Y.defaults.noteTitle+'</h1>'));assert.ok(!h.T.hasMarker(n.data.note));
  assert.equal((await h.syncPage(h.id,false)).unchanged,true);assert.equal(h.writes.length,1);
  const manual='<h2>我的总结</h2><p>手写内容与链接 <a href="https://example.test/source">保持不变</a>。</p>';
  const managed=h.Y.splitNote(n.data.note).managed;h.editNote(managed+manual);h.updateQuote('默认笔记的新摘录');
  const updated=await h.syncPage(h.id,false);assert.equal(updated.noteKey,first.noteKey);assert.equal(h.Y.splitNote(h.managedNote().data.note).manual,manual);assert.equal(h.notes.size,1);
});

test('template creation is single-note and repeated choices preserve the created prefix',async()=>{
  const h=harness(),first=await h.syncPage(h.id,false,true,template);
  assert.equal(h.notes.size,1);assert.equal(h.writes.filter(w=>w.method==='POST').length,1);
  const n=h.managedNote();assert.equal(h.T.split(n.data.note).prefix,template.html);assert.ok(!n.data.note.includes('我的总结'));
  assert.equal(h.local.get(h.linkKey).layout,'template');assert.equal(h.local.get(h.linkKey).templateName,template.templateName);
  const repeated=await h.syncPage(h.id,false,true,{...template,html:'<h1>不能重复替换模板</h1>'});
  assert.equal(repeated.unchanged,true);assert.equal(repeated.noteKey,first.noteKey);assert.equal(h.writes.length,1);assert.equal(h.T.split(h.managedNote().data.note).prefix,template.html);
});

test('arbitrary template/manual edits survive subsequent managed updates',async()=>{
  const h=harness();await h.syncPage(h.id,false,true,template);
  const original=h.T.split(h.managedNote().data.note),prefix='<h1>我改过的标题</h1><section><h2>方法</h2><p>自己的分析。</p></section><h2>我的总结</h2><p>总结放在人工前缀也应保留。</p>';
  h.editNote(prefix+original.managed);h.updateQuote('更新后的网页摘录');
  await h.syncPage(h.id,false);
  const saved=h.T.split(h.managedNote().data.note);assert.equal(saved.prefix,prefix);assert.ok(saved.managed.includes('更新后的网页摘录'));assert.ok(!saved.managed.includes('摘录 A'));assert.equal(h.notes.size,1);
});

test('managed changes reject ordinary sync and force preserves all manual content',async()=>{
  const h=harness();await h.syncPage(h.id,false,true,template);const parts=h.T.split(h.managedNote().data.note),prefix=parts.prefix+'<p>我后来增加的手写内容。</p>';
  h.editNote(prefix+parts.managed.replace('摘录 A','Zotero 内改过的摘录'));const before=h.managedNote().data.note,writes=h.writes.length;
  await assert.rejects(h.syncPage(h.id,false),e=>e.code==='MANAGED_CONFLICT');assert.equal(h.writes.length,writes);assert.equal(h.managedNote().data.note,before);
  await h.syncPage(h.id,true);assert.equal(h.T.split(h.managedNote().data.note).prefix,prefix);assert.ok(h.managedNote().data.note.includes('摘录 A'));assert.ok(!h.managedNote().data.note.includes('Zotero 内改过的摘录'));
});

test('missing template marker never falls back to legacy layout even on force',async()=>{
  const h=harness();await h.syncPage(h.id,false,true,template);const parts=h.T.split(h.managedNote().data.note),prefix=parts.prefix+'<h2>我的总结</h2><p>模板人工区必须全部保留。</p>';
  h.editNote(prefix+parts.managed.replace('<h2>研迹网页标注</h2>','<h2>被改掉的分隔标题</h2>'));const before=h.managedNote().data.note,writes=h.writes.length;
  await assert.rejects(h.syncPage(h.id,true),e=>e.code==='TEMPLATE_MARKER_MISSING');assert.equal(h.writes.length,writes);assert.equal(h.managedNote().data.note,before);
});

test('duplicate template markers reject even on force',async()=>{
  const h=harness();await h.syncPage(h.id,false,true,template);h.editNote(h.managedNote().data.note+'<h2><strong>研迹网页标注</strong></h2><p>额外区域</p>');const before=h.managedNote().data.note,writes=h.writes.length;
  await assert.rejects(h.syncPage(h.id,true),e=>e.code==='TEMPLATE_MARKER_AMBIGUOUS');assert.equal(h.writes.length,writes);assert.equal(h.managedNote().data.note,before);
});

test('legacy managed note converts in place and preserves its nonempty manual summary',async()=>{
  const h=harness(),first=await h.syncPage(h.id,false);const managed=h.Y.splitNote(h.managedNote().data.note).managed,manual='<h2>我的总结</h2><p>原笔记手写总结。</p><ul><li>自己补写的想法</li></ul>';
  h.editNote(managed+manual);const converted=await h.syncPage(h.id,false,true,template);
  assert.equal(converted.noteKey,first.noteKey);assert.equal(h.notes.size,1);assert.equal(h.writes.filter(w=>w.method==='POST').length,1);assert.equal(h.writes.filter(w=>w.method==='PATCH').length,1);
  assert.equal(h.T.split(h.managedNote().data.note).prefix,template.html+manual);assert.equal(h.local.get(h.linkKey).layout,'template');
  const repeated=await h.syncPage(h.id,false,true,template);assert.equal(repeated.unchanged,true);
});

test('converting an empty default summary does not add another manual-summary section',async()=>{
  const h=harness();await h.syncPage(h.id,false);await h.syncPage(h.id,false,true,template);
  assert.equal(h.T.split(h.managedNote().data.note).prefix,template.html);assert.ok(!h.managedNote().data.note.includes('我的总结'));
});

test('choosing another template cannot replace an existing handwritten template region',async()=>{
  const h=harness();await h.syncPage(h.id,false,true,template);const parts=h.T.split(h.managedNote().data.note),prefix=parts.prefix+'<p>我已写下的重要分析。</p>';h.editNote(prefix+parts.managed);const before=h.managedNote().data.note,writes=h.writes.length;
  await assert.rejects(h.syncPage(h.id,false,true,{templateName:'[item] 速读笔记',html:'<h1>另一模板</h1>'}),e=>e.code==='TEMPLATE_ALREADY_CREATED');assert.equal(h.managedNote().data.note,before);assert.equal(h.writes.length,writes);assert.equal(h.notes.size,1);
});

test('ordinary user notes are never mistaken for the owned managed note',async()=>{
  const h=harness(),key=h.addOtherNote(),original=copy(h.notes.get(key));await h.syncPage(h.id,false,true,template);
  assert.deepEqual(h.notes.get(key),original);assert.equal(h.notes.size,2);assert.notEqual(h.managedNote().key,key);
  const other=harness(),otherKey=other.addOtherNote();other.local.set(other.linkKey,{noteKey:otherKey,lastManaged:'irrelevant'});
  await assert.rejects(other.syncPage(other.id,true,true,template),/归属、标记已改变/);assert.equal(other.writes.length,0);assert.equal(other.notes.size,1);
});

test('preview reads the selected template without writing notes, apply creates once',async()=>{
  const h=harness(),preview=await h.previewTemplate({pageId:h.id,templateName:template.templateName});
  assert.equal(h.notes.size,0);assert.equal(h.writes.length,0);assert.equal(h.storageWrites,0);assert.equal(h.bridgeCalls.length,1);assert.equal(h.bridgeCalls[0].action,'preview');assert.ok(h.T.hasMarker(preview.html));assert.ok(preview.token);
  const applied=await h.applyTemplate({pageId:h.id,token:preview.token});assert.equal(h.notes.size,1);assert.equal(h.bridgeCalls[1].action,'verify-preview');
  assert.equal(h.local.get('page:'+h.id).sync.noteKey,applied.noteKey);assert.equal(h.local.get(h.linkKey).templateName,template.templateName);
  const repeat=await h.syncPage(h.id,false);assert.equal(repeat.noteKey,applied.noteKey);assert.equal(repeat.unchanged,true);assert.equal(h.writes.filter(w=>w.method==='POST').length,1);
});

test('two pages bound to one parent share the same note and merged annotations',async()=>{
  const h=harness(),url='https://example.test/paper-b',secondId=h.addPage('url:'+url,url,[h.annotation('ann-b',url,'第二页摘录'),h.annotation('ann-a','https://example.test/paper-a','摘录 A')]);
  const first=await h.syncPage(h.id,false,true,template),second=await h.syncPage(secondId,false);
  assert.equal(first.noteKey,second.noteKey);assert.equal(first.count,2);assert.equal(second.count,2);assert.equal(h.notes.size,1);assert.equal(h.writes.filter(w=>w.method==='POST').length,1);assert.ok(h.managedNote().data.note.includes('第二页摘录'));
});

test('an edit during the write keeps a pending status and reuses the same note on retry',async()=>{
  const h=harness(),source=h.local.get('page:'+h.id),sendWrite=h.Z.write;
  let initial=true;
  h.Z.write=async(...args)=>{
    const result=await sendWrite(...args);
    if(initial){
      initial=false;
      const changed=copy(h.local.get('page:'+h.id));
      changed.annotations.push(h.annotation('ann-b',changed.url,'写入期间添加的标注'));
      changed.updatedAt='2026-12-01T00:00:00Z';
      h.local.set('page:'+h.id,changed);
    }
    return result;
  };
  const first=await h.syncAndRecord(source,false,true);
  assert.equal(first.result.pending,true);
  assert.equal(first.page.sync.status,'pending');
  assert.equal(first.page.annotations.length,2);
  assert.equal(first.result.noteKey,first.page.sync.noteKey);
  const second=await h.syncAndRecord(first.page,false,true);
  assert.equal(second.page.sync.status,'synced');
  assert.equal(second.result.noteKey,first.result.noteKey);
  assert.equal(second.result.count,2);
  assert.equal(h.notes.size,1);
  assert.match(h.managedNote().data.note,/写入期间添加的标注/);
});
test('a stale sync request cannot target a newly bound parent',async()=>{
  const h=harness(),source=copy(h.local.get('page:'+h.id));
  h.local.get('page:'+h.id).binding.itemKey='NEWPARENT';
  await assert.rejects(h.syncAndRecord(source,false,true),/关联文献已变化/);
  assert.equal(h.writes.length,0);
});

(async()=>{
  const failures=[];
  for(const{name,run}of tests){try{await run();console.log('PASS template sync: '+name);}catch(error){console.error('FAIL template sync: '+name+'\n'+error.stack);failures.push(name);}}
  if(failures.length)throw Error(failures.length+' template sync checks failed: '+failures.join('; '));
})().catch(error=>{console.error(error.message);process.exitCode=1;});
