const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {webcrypto:crypto} = require("node:crypto");

(async () => {
  const article = "https://journal.test/papers/one";
  const pdfPath = "D:\\PaperLib\\Journal\\Paper.pdf";
  const page = {id:"doi:10.0000/supplement-queue", url:article, binding:{serverID:"library",itemKey:"PARENT01"}};
  const sources = [
    {url:article+"/mmc1",label:"Supporting data"},
    {url:article+"/review.zip",label:"Review data",filename:"review.zip"}
  ];
  const records = {}, notes = [], downloads = new Map();
  let listener, switched = false, permit = true, transaction = Promise.resolve(), workingRetry = false;
  const local = {
    get:async key => Object.fromEntries((Array.isArray(key)?key:[key]).map(k => [k,structuredClone(records[k])]).filter(([,v]) => v !== undefined)),
    set:async value => Object.assign(records,structuredClone(value)),
    remove:async key => {delete records[key];}
  };
  const blank = {set:async () => {},remove:async () => {}};
  function boot() {
    const context = {
      crypto, URL, TextEncoder, console, setTimeout, clearTimeout,
      Y:{pageID:meta => "doi:" + meta.doi,cleanURL:input => input.split("#")[0]},
      Z:{connection:{serverID:"library"},connect:async () => {},
        write:async (_url,_method,data) => {
          notes.push(structuredClone(data));
          if (data.action === "prepare") return {token:"PRIMARY",localImport:true,pickStatus:true};
          if (data.action === "pick") return {path:pdfPath,attachmentKey:"PDF00001"};
          if (data.action === "supplement-prepare") {
            assert.equal(data.pdfPath,pdfPath);
            assert.equal(data.attachmentKey,"PDF00001");
            assert.match(data.identity,/^[a-f0-9]{64}$/);
            const token = "FILE"+notes.length;
            return {token,temporaryName:token+"/supplement.tmp"};
          }
          if (data.action === "supplement-finish") {
            assert.equal(data.filename,data.mime === "application/pdf" ? "dataset.pdf" : "review.zip");
            return {path:"Saved Supplement",attachmentKey:"CHILD001"};
          }
          throw Error("Unexpected Native action "+data.action);
        }},
      YanjiPDFDocument:{readTab:async () => ({ok:true,data:{doi:switched?"10.0000/other":"10.0000/supplement-queue",canonical:article,supplements:sources}})},
      mutate:fn => {transaction=transaction.then(fn,fn);return transaction;},
      getPage:async id => id === page.id ? structuredClone(page) : null,
      chrome:{
        runtime:{id:"yanji"},
        permissions:{contains:async () => permit,onAdded:{addListener:() => {}}},
        tabs:{get:async id => ({id,url:switched?"https://journal.test/papers/other":article})},
        storage:{local,session:blank},
        downloads:{
          onChanged:{addListener:fn => {listener=fn;}},
          search:async ({id}) => downloads.has(id) ? [downloads.get(id)] : [],
          download:async input => {
            assert.equal(input.saveAs,false);
            const id=downloads.size+10, first=input.url===sources[0].url;
            const mime=first?"application/pdf":workingRetry?"application/zip":"text/html";
            const finalUrl=first?article+"/dataset.pdf":input.url;
            downloads.set(id,{id,byExtensionId:"yanji",state:first?"in_progress":"complete",
              url:input.url,finalUrl,mime,filename:"D:\\Downloads\\"+input.filename.replace(/\//g,"\\")});
            return id;
          },
          erase:async ({id}) => {downloads.get(id).erased=true;},
          cancel:async () => {throw Error("unexpected cancellation");}
        }
      }
    };
    vm.runInNewContext(fs.readFileSync("yanji-edge/pdf-download.js","utf8"),context);
    return context.YanjiPDFDownload;
  }
  const message = {pageId:page.id,tabId:21,supplementURLs:sources.map(row => row.url)};
  const key = "pdfDownloadJob:local-PRIMARY";
  const tick = async (test) => {
    for(let count=0;count<100;count++) {
      if(test()) return;
      await new Promise(resolve => setTimeout(resolve,10));
    }
    throw Error("Expected supplement queue state was not reached");
  };
  records["pdfDownloadPage:"+page.id] = "failed-primary";
  records["pdfDownloadJob:failed-primary"] = {id:"failed-primary",pageId:page.id,state:"error",
    supplements:sources.map(row => ({...row,state:"queued"}))};
  let api=boot();
  await api.start({...message,meta:page,localFile:true,folder:"Journal",filename:"Paper.pdf",journal:"Journal",abbreviation:"J"});
  await tick(() => records[key]?.supplements?.[0].state === "downloading");
  assert.deepEqual(records[key].supplements.map(row => row.state),["downloading","queued"]);
  assert.equal(records[key].state,"complete","PDF success is independent of supplement status");
  downloads.get(10).state="complete";
  api=boot();
  await tick(() => records[key]?.supplements[1].state === "error");
  assert.deepEqual(records[key].supplements.map(row => row.state),["complete","error"]);
  assert.match(records[key].supplements[1].error,/验证或登录/);
  assert.equal(downloads.get(10).erased,true);
  assert.equal(notes.filter(row => row.action === "supplement-finish").length,1);
  workingRetry=true;
  await api.startSupplements(message);
  assert.deepEqual(records[key].supplements.map(row => row.state),["complete","complete"]);
  assert.equal(notes.filter(row => row.action === "prepare").length,1,"Retry does not save the PDF again");
  assert.equal(notes.filter(row => row.action === "supplement-prepare").length,3,"Successful files are not redownloaded");
  await assert.rejects(api.startSupplements({...message,supplementURLs:[article+"/unlisted.zip"]}),/链接已变化/);
  switched=true;
  await assert.rejects(api.startSupplements(message),/文章已切换/);
  switched=false;permit=false;
  await assert.rejects(api.startSupplements(message),/允许研迹下载/);
  assert.equal(downloads.size,3);
  assert.equal(typeof listener,"function");
  console.log("PASS supplement queue: verified article, PDF first, suspension recovery, retry, HTML and unrelated URL rejection");
})().catch(error => {console.error(error);process.exitCode=1;});
