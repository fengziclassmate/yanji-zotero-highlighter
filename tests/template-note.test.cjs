const assert = require('node:assert/strict');
require('../yanji-edge/shared.js');
const Y = globalThis.Yanji;
const annotation = {
  id:'template-annotation',url:'https://example.test/paper',title:'Example paper',
  quote:'中文摘录 <script>应转义</script>',category:'content',comment:'手写批注 & 评价',
  createdAt:'2026-11-13T00:00:00Z',
  segments:[{index:2,heading:'方法',translated:true,original:'First sentence. Unselected context.',sentencePairs:[{index:0,chinese:'中文摘录',english:['First sentence.']}]}]
};
const parent = {title:'题名 <unsafe>'};
const legacy = Y.renderManaged(Y.defaults,parent,[annotation]);
const body = Y.renderManaged(Y.defaults,parent,[annotation],{header:false});
assert.ok(!body.includes('<h1>'),'Template managed body omits the default note title');
assert.ok(!body.includes('网页摘录由研迹更新'),'Template body omits the default manual-region instructions');
assert.ok(!body.includes(parent.title),'Template body omits duplicate parent metadata');
assert.ok(body.startsWith('<h2>Content</h2>'));
assert.equal(Y.renderManaged(Y.defaults,parent,[annotation],{header:true}),legacy,'Default note rendering remains unchanged');
assert.equal(Y.renderManaged(Y.defaults,parent,[],{header:false}),'');
for(const name of ['info','lock','unlock','template']){
  const svg=Y.icon(name);assert.ok(svg.startsWith('<svg '));assert.ok(!svg.includes('undefined'),name+' icon exists');
}
assert.notEqual(Y.icon('lock'),Y.icon('unlock'));
require('../yanji-edge/template-note.js');
const T = globalThis.YanjiTemplateNotes;
const marker = '<h2>研迹网页标注</h2>';
const prefix = '<h1 style="color:#864300">用户模板</h1><h2>方法</h2><p>自己写的方法。</p><h2>我的总结</h2><p>旧笔记总结全部保留。</p>';
const first = T.plan(Y.defaults,parent,[annotation],prefix);
assert.equal(first.prefix,prefix);
assert.equal(first.managed,marker+body);
assert.equal(first.html,prefix+marker+body);
assert.equal(first.length,first.html.length);
assert.ok(first.managed.includes('&lt;script&gt;应转义&lt;/script&gt;'),'Annotation HTML is still escaped');
assert.ok(first.managed.includes('First sentence.'));
assert.ok(!first.managed.includes('Unselected context.'));
assert.ok(!first.managed.includes('我的总结'),'No additional empty summary region');
assert.deepEqual(T.split(first.html),{prefix,managed:first.managed});
assert.equal(T.hasMarker(first.html),true);
assert.equal(T.isTemplate(first.html),true);
assert.equal(T.hasMarker(prefix),false);
const editedPrefix=prefix.replace('自己写的方法。','修改后的方法与想法。')+'<p>新的手写内容</p>';
const normalizedHeading='<h2 id="managed"><span style="font-size:14px"><strong>研迹<span>网页</span>标注</strong></span></h2>';
const parsed=T.split(editedPrefix+normalizedHeading+body);
assert.equal(parsed.prefix,editedPrefix,'Manual prefix remains byte-for-byte unchanged');
assert.equal(parsed.managed,normalizedHeading+body,'Keep persisted heading formatting for conflict checks');
const second=T.plan(Y.defaults,parent,[{...annotation,quote:'更新后的摘录'}],parsed.prefix);
assert.ok(second.html.startsWith(editedPrefix));
assert.ok(second.html.includes('更新后的摘录'));
assert.ok(!second.html.includes(annotation.quote));
assert.equal((second.html.match(/<h2>我的总结<\/h2>/g)||[]).length,1,'An existing summary belongs to the preserved prefix');
assert.equal(T.split('<p>手写区</p><H2><b>&#30740;&#36857;网&#x9875;标注</b></H2><p>摘录</p>').prefix,'<p>手写区</p>','Numeric heading entities and common inline formatting are recognized');
assert.equal(T.split('<h2><span>研迹</span>&nbsp;<strong>网页标注</strong></h2><p>x</p>').prefix,'');
assert.equal(T.hasMarker('<!-- '+marker+' --><script>'+JSON.stringify(marker)+'</script>'),false,'Comments and script text are not visible markers');
const opaquePrefix='<!-- '+marker+' --><style>'+marker+'</style><p>人工区</p>';
assert.equal(T.split(opaquePrefix+marker).prefix,opaquePrefix);
assert.throws(()=>T.split(prefix),error=>error.code==='TEMPLATE_MARKER_MISSING');
assert.throws(()=>T.split(prefix+marker+body+normalizedHeading),error=>error.code==='TEMPLATE_MARKER_AMBIGUOUS');
assert.equal(T.hasMarker(marker+marker),true,'Ambiguous notes still route to the template splitter and fail safely');
assert.throws(()=>T.plan(Y.defaults,parent,[annotation],prefix+normalizedHeading),error=>error.code==='TEMPLATE_MARKER_CONFLICT');
assert.throws(()=>T.plan({...Y.defaults,categories:Y.defaults.categories.map(c=>c.id==='content'?{...c,name:'研迹网页标注'}:c)},parent,[annotation],prefix),error=>error.code==='TEMPLATE_MARKER_CONFLICT','A category cannot create a second reserved heading');
assert.throws(()=>T.split(null),error=>error.code==='TEMPLATE_NOTE_FORMAT');
assert.throws(()=>T.plan(Y.defaults,parent,[],{}),error=>error.code==='TEMPLATE_NOTE_FORMAT');
const managedEmpty=T.plan(Y.defaults,parent,[],'').managed;
const exactPrefix='<p>'+'字'.repeat(Y.noteLimit-managedEmpty.length-7)+'</p>';
assert.equal(T.plan(Y.defaults,parent,[],exactPrefix).length,Y.noteLimit);
assert.throws(()=>T.plan(Y.defaults,parent,[],exactPrefix+'字'),error=>error.code==='NOTE_TOO_LONG');
assert.equal(first.prefix,prefix,'Failures never mutate an earlier plan');
console.log('PASS template notes: preserved template/manual prefix, formatted unique marker, escaped managed content, safe ambiguity/conflicts and full-length limit');
