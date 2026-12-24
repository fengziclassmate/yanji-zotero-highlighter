const assert = require("node:assert/strict");
require("../yanji-edge/shared.js");
require("../yanji-edge/annotation-list.js");
const Y = Yanji;
const legacy=structuredClone(Y.defaults);
delete legacy.annotationLines;
assert.equal(Y.validateSettings(legacy).annotationLines,3);
assert.equal(Y.validateSettings({...legacy,annotationLines:0}).annotationLines,0);
assert.throws(()=>Y.validateSettings({...legacy,annotationLines:999}),/行数/);
const segment = {
  index:1, heading:"Results", quote:"低效用地", translated:true,
  original:"This entire paragraph is not part of the selected quote.",
  sentencePairs:[{index:0, chinese:"低效用地", english:["Inefficient urban land."]}]
};
const original = {id:"one", category:"content", updatedAt:1, comment:"需要验证", quote:segment.quote, segments:[segment]};
const next = structuredClone(original);
next.segments[0] = Object.fromEntries(Object.entries(segment).reverse());
next.comment = "对照组";
next.updatedAt = 2;
assert.equal(Y.annotationsChanged([original],[next]),true,"Show the latest comment");
assert.equal(Y.annotationsChanged([original],[next],true),false,"Reordered properties do not move highlights");
const moved = structuredClone(next);
moved.segments[0].sentencePairs[0].english = ["A new aligned sentence."];
assert.equal(Y.annotationsChanged([original],[moved],true),true,"English highlights follow the corrected sentence");
const draft=YanjiAnnotationList.editorDrafts();
draft.remember("A",original,{category:"terms",comment:"未提交"});
assert.equal(draft.get("A",next).conflict,true);
assert.deepEqual(draft.get("B",original),{category:"content",comment:"需要验证"});
draft.forget("A",original.id);
assert.equal(draft.get("A",next).comment,"对照组");

const total=10000;
const notes = Array.from({length:total},(_,i)=>({
  ...original,id:"n"+i,category:Y.defaults.categories[i%9].id,
  quote:"样本 "+i,comment:i===9999?"保留批注":"",
  segments:[{...segment,index:total-i}]
}));
const index=YanjiAnnotationList.build(notes,Y.defaults.categories);
assert.equal(index.rows.size,total);
assert.equal([...index.counts.values()].reduce((a,b)=>a+b),total);
assert.equal(notes[0].id,"n0","Never reorder stored annotations");
assert.equal(index.filter({})[0].id,"n9999");
assert.equal(index.filter({comments:true,category:"content",query:"ＵＲＢＡＮ  ９９９９"}).length,1);
assert.equal(index.filter({query:"Results 保留"}).length,1);
assert.equal(index.filter({query:"entire paragraph"}).length,0);
assert.equal(index.filter({query:"["}).length,0,"Treat input as literal text");
assert.equal(index.filter({category:"terms",comments:true}).length,0);
assert.equal(YanjiAnnotationList.size,50);
console.log("PASS local index: 10,000 annotations, normalized filtering, scoped edits and selective highlighter invalidation");
