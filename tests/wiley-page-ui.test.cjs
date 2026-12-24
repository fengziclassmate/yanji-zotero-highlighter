const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {chromium} = require("playwright");

const origin = "https://onlinelibrary.wiley.com";
const doi = "10.1111/tgis.70476";
const article = origin + "/doi/" + doi;
const wrapper = origin + "/doi/pdf/" + doi;
const viewer = origin + "/doi/epdf/" + doi;
const fixturePDF = require("./helpers/pdf-fixture.cjs")(1);

(async () => {
  const workspace = path.resolve("work");
  const profile = fs.mkdtempSync(path.join(workspace, "wiley-page-save-"));
  const extension = path.resolve("yanji-edge");
  const context = await chromium.launchPersistentContext(profile,{
    channel:"msedge",headless:true,
    args:["--disable-extensions-except="+extension,"--load-extension="+extension,
      "--host-resolver-rules=MAP onlinelibrary.wiley.com ~NOTFOUND"]
  });
  try {
    const requests = [];
    await context.route("http://127.0.0.1:23119/**",route => route.abort());
    await context.route(origin + "/**",route => {
      const url = route.request().url();
      requests.push(url);
      if (url === article) return route.fulfill({contentType:"text/html",body:
        '<title>Wiley TGIS fixture</title><meta name="citation_title" content="Wiley TGIS fixture">' +
        '<meta name="citation_publication_date" content="2026-11-23"><meta name="citation_journal_title" content="Transactions in GIS">' +
        '<meta name="citation_pdf_url" content="' + wrapper + '"><a href="' + viewer + '">PDF</a>'});
      if (url === wrapper) return route.fulfill({contentType:"application/pdf",body:fixturePDF});
      return route.abort();
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker");
    await worker.evaluate(async root => {
      self.fixtureCalls = [];
      self.readerWindows = [];
      const openWindow = chrome.windows.create.bind(chrome.windows);
      chrome.windows.create = async options => {
        readerWindows.push(options);
        if (!options.url) return openWindow(options);
        // Let the test context attach its route before the new tab navigates.
        const window = await openWindow({...options,url:"about:blank"});
        await new Promise(resolve=>setTimeout(resolve,150));
        await chrome.tabs.update(window.tabs[0].id,{url:options.url});
        return window;
      };
      Object.defineProperty(YanjiZotero,"connection",{get:()=>({serverID:"wiley-page-test"})});
      YanjiZotero.connect = async () => ({serverID:"wiley-page-test"});
      YanjiZotero.findDOI = async () => [];
      YanjiZotero.write = async (_path,_method,data) => {
        fixtureCalls.push(data);
        if (data.action === "info") return {root,folders:[""],folder:"",abbreviation:"TGIS",readerSave:true,readerUpload:true};
        if (data.action === "prepare") return {token:"token-"+fixtureCalls.length,readerSave:true,readerUpload:true};
        if (data.action === "reader") return {path:root+"/fixture.pdf"};
        throw Error("Unexpected save action "+data.action);
      };
      await chrome.storage.local.set({
        settings:{...Yanji.defaults,autoSyncOnOpen:false},
        "pdfDownloadPage:doi:10.1111/tgis.70476":468,
        "pdfDownloadJob:468":{
          id:468,pageId:"doi:10.1111/tgis.70476",state:"error",retryWithReader:true,
          readerRetryURL:"https://onlinelibrary.wiley.com/doi/pdf/10.1111/tgis.70476"
        }
      });
    },profile);
    const web = await context.newPage();
    await web.goto(article);
    await web.waitForSelector("#yanji-root",{state:"attached"});
    const panel = await context.newPage();
    await panel.goto("chrome-extension://"+new URL(worker.url()).hostname+"/panel.html");
    await worker.evaluate(async url => {
      const tab = (await chrome.tabs.query({})).find(t=>t.url===url);
      await chrome.tabs.update(tab.id,{active:true});
    },article);
    await panel.waitForFunction(()=>document.querySelector("#title").textContent==="Wiley TGIS fixture");
    await panel.locator("#download-open").click();
    await panel.locator("#download-save:enabled").waitFor();
    assert.equal(await panel.locator("#download-url").inputValue(),wrapper);
    assert.equal(await panel.locator("#download-save").textContent(),"保存 PDF","Old browser-download errors do not force the new Wiley flow into a reader");
    const initialPages = context.pages().length;
    await panel.locator("#download-save").click();
    await panel.waitForFunction(()=>document.querySelector("#download-status").textContent==="PDF 已保存");
    assert.equal(web.url(),article);
    assert.equal(context.pages().length,initialPages);
    assert.equal(await worker.evaluate(()=>chrome.permissions.contains({permissions:["downloads"]})),false);
    const calls = await worker.evaluate(()=>fixtureCalls);
    const windows = await worker.evaluate(()=>readerWindows);
    assert.deepEqual(calls.map(call=>call.action),["info","prepare","reader"]);
    assert.equal(calls.find(call=>call.action==="reader").url,wrapper);
    assert.equal(windows.length,1);
    assert.equal(windows[0].type,"normal");
    assert.equal(windows[0].url,wrapper);
    assert.equal(requests.filter(url=>url===wrapper).length,1);
    assert.ok(!requests.includes(viewer));
    console.log("PASS Edge Wiley 0.21 native save opens the canonical PDF reader and retains the article");
  } finally {
    await context.close();
    if (path.dirname(profile) !== workspace || !path.basename(profile).startsWith("wiley-page-save-")) throw Error("Unsafe fixture profile");
    fs.rmSync(profile,{recursive:true,force:true});
  }
})().catch(error => {console.error(error);process.exitCode=1;});
