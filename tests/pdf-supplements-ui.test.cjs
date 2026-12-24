const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const work = path.resolve('work');
  const root = fs.mkdtempSync(path.join(work, 'pdf-supplements-ui-'));
  const server = http.createServer((request, response) => {
    response.writeHead(200, {'Content-Type':'text/html;charset=utf-8'});
    response.end('<meta charset="utf-8"><meta name="citation_title" content="Paper with supplements"><meta name="citation_doi" content="10.0000/supplements-ui"><meta name="citation_journal_title" content="Fixture Journal"><meta name="citation_publication_date" content="2026-12-01"><meta name="citation_pdf_url" content="/paper.pdf"><h1>Paper with supplements</h1><p>Body.</p>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/article';
  const supplementA = new URL('/files/appendix.zip?part=1&v=2', url).href;
  const supplementB = new URL('/files/table.xlsx', url).href;
  let context;
  try {
    const extension = path.resolve('yanji-edge');
    context = await chromium.launchPersistentContext(path.join(root, 'profile'), {
      channel:'msedge', headless:true, args:['--disable-extensions-except='+extension, '--load-extension='+extension]
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    await worker.evaluate(async () => {
      await chrome.storage.local.set({settings:{...Yanji.defaults, autoSyncOnOpen:false}});
      self.actions = [];
      self.authorizedCapability = true;
      self.fixtureJob = null;
      const pdfPath = 'D:\\PaperLib\\Fixture\\Paper.pdf';
      YanjiPDFDownload.info = async () => ({
        root:'D:\\PaperLib', folder:'Fixture', folders:['','Fixture'], abbreviation:'FJ',
        localImport:true, autoImport:true, supplementFiles:self.authorizedCapability
      });
      YanjiPDFDownload.latest = async () => self.fixtureJob;
      YanjiPDFDownload.start = async message => {
        self.actions.push(message);
        self.fixtureJob = {
          pageId:message.pageId, state:'complete', filename:message.filename,
          result:{path:pdfPath},
          supplements:(message.supplementURLs || []).map(url => ({
            url, label:'Appendix', state:'error', error:'Fixture download failed'
          }))
        };
        return {id:'fixture'};
      };
      YanjiPDFDownload.startSupplements = async message => {
        self.actions.push(message);
        const selected = new Set(message.supplementURLs);
        const others = (self.fixtureJob.supplements || []).filter(row => !selected.has(row.url));
        const rows = [...selected].map(url => ({url,label:'Supplement',state:'downloading'}));
        self.fixtureJob.supplements = [...others,...rows];
        await chrome.storage.local.set({'pdfDownloadJob:fixture':self.fixtureJob});
        await new Promise(resolve => {self.finishSupplement = resolve;});
        self.fixtureJob.supplements = [...others,...rows.map(row => ({
          ...row,state:'complete',path:pdfPath,attachmentKey:self.fixtureJob.result.attachmentKey ? 'SUP00001' : ''
        }))];
        await chrome.storage.local.set({'pdfDownloadJob:fixture':self.fixtureJob});
        return {id:'fixture'};
      };
    });
    const article = await context.newPage();
    await article.goto(url);
    await article.waitForSelector('#yanji-root', {state:'attached'});
    const panel = await context.newPage();
    await panel.goto('chrome-extension://' + new URL(worker.url()).host + '/panel.html');
    await panel.setViewportSize({width:320,height:950});
    await worker.evaluate(async url => {
      const source = (await chrome.tabs.query({})).find(tab => tab.url === url);
      await chrome.tabs.update(source.id,{active:true});
    },url);
    await panel.waitForFunction(() => document.querySelector('#title').textContent === 'Paper with supplements');
    await panel.evaluate(({supplementA,supplementB}) => {
      const readTab = YanjiPDFDocument.readTab;
      YanjiPDFDocument.readTab = async (...args) => {
        const response = await readTab(...args);
        return {...response,data:{...response.data,readerSource:true,supplements:[
          {url:supplementA,label:'Appendix',filename:'appendix.zip'},
          {url:supplementB,label:'Supplementary table and demonstration dataset',filename:'table.xlsx'}
        ]}};
      };
      self.permissionRequests = [];
      self.grantDownloads = true;
      chrome.permissions.request = async options => {
        self.permissionRequests.push(options);
        return self.grantDownloads;
      };
    },{supplementA,supplementB});
    const input = id => panel.locator('#download-'+id);
    const details = input('supplements');
    const checkboxes = input('supplement-files').getByRole('checkbox');
    const supplementButton = input('supplement-save');
    const draftKey = 'pdfDownloadDraft:doi:10.0000/supplements-ui';
    async function open() {
      await input('open').click();
      await panel.waitForFunction(() => !document.querySelector('#download-save').disabled);
    }
    await open();
    await details.waitFor();
    assert.equal(await input('supplement-count').textContent(),'补充材料（2）');
    assert.equal(await details.evaluate(node => node.open),false);
    await details.locator('summary').click();
    assert.equal(await checkboxes.count(),2);
    assert.ok(!await checkboxes.nth(0).isChecked());
    assert.ok(!await checkboxes.nth(1).isChecked());
    assert.ok(await supplementButton.isHidden(),'Supplement-only download requires a finished main PDF');
    for (const width of [320,390]) {
      await panel.setViewportSize({width,height:950});
      assert.ok(await input('dialog').evaluate(node => node.scrollWidth<=node.clientWidth+1),'Compact supplement list at '+width);
    }
    await checkboxes.nth(0).check();
    await input('close').click();
    assert.equal(await worker.evaluate(async key => (await chrome.storage.local.get(key))[key],draftKey),undefined,
      'Supplement selection does not modify the PDF draft');

    await worker.evaluate(supplementA => {
      self.fixtureJob = {
        state:'error', error:'Main PDF download failed',
        supplements:[{url:supplementA,label:'Appendix',state:'queued'}]
      };
    },supplementA);
    await open();
    await details.locator('summary').click();
    assert.ok(await checkboxes.nth(0).isEnabled(),'A failed main PDF must not leave its queued supplement blocking retries');
    assert.ok(!await checkboxes.nth(0).isChecked());
    await checkboxes.nth(0).check();
    await input('local').click();
    await panel.waitForFunction(() => document.querySelector('#download-status').textContent === 'PDF 已保存');
    let actions = await worker.evaluate(() => self.actions);
    assert.equal(actions.length,1);
    assert.equal(actions[0].type,'PDF_DOWNLOAD_START');
    assert.equal(actions[0].localFile,true);
    assert.equal(actions[0].readerSource,true);
    assert.deepEqual(actions[0].supplementURLs,[supplementA]);
    assert.deepEqual(await panel.evaluate(() => self.permissionRequests),[{permissions:['downloads']}],
      'A local or reader PDF with selected supplements still needs downloads permission');
    await input('supplement-files').getByText('失败',{exact:true}).waitFor();

    await panel.evaluate(() => {self.grantDownloads=false;});
    await supplementButton.click();
    await input('supplement-status').getByText('未允许下载文件。').waitFor();
    assert.equal(await worker.evaluate(() => self.actions.length),1);
    await panel.evaluate(() => {self.grantDownloads=true;});
    await supplementButton.click();
    await input('supplement-files').getByText('下载中',{exact:true}).waitFor();
    assert.ok(await supplementButton.isDisabled());
    await worker.evaluate(() => self.finishSupplement());
    await input('supplement-files').getByText('已保存',{exact:true}).waitFor();
    assert.ok(await checkboxes.nth(0).isDisabled());
    actions = await worker.evaluate(() => self.actions);
    assert.equal(actions.length,2,'The retry sends no second main PDF request');
    assert.deepEqual(actions[1],{type:'PDF_DOWNLOAD_SUPPLEMENTS',pageId:actions[0].pageId,tabId:actions[0].tabId,supplementURLs:[supplementA]});
    await checkboxes.nth(1).check();
    await supplementButton.click();
    await input('supplement-files').getByText('下载中',{exact:true}).waitFor();
    await worker.evaluate(() => self.finishSupplement());
    await panel.waitForFunction(() => [...document.querySelectorAll('#download-supplement-files small')].filter(node => node.textContent==='已保存').length===2);
    actions = await worker.evaluate(() => self.actions);
    assert.equal(actions.length,3);
    assert.deepEqual(actions[2].supplementURLs,[supplementB],'Saving more materials excludes already completed files');

    await worker.evaluate(async () => {
      self.fixtureJob.result.attachmentKey = 'MAIN0001';
      await chrome.storage.local.set({'pdfDownloadJob:fixture':self.fixtureJob});
    });
    await checkboxes.nth(0).check();
    await supplementButton.click();
    await input('supplement-files').getByText('下载中',{exact:true}).waitFor();
    await worker.evaluate(() => self.finishSupplement());
    await input('supplement-files').getByText('已入库',{exact:true}).waitFor();
    assert.ok(await checkboxes.nth(0).isDisabled(),'Attached supplements stay disabled after success');
    assert.deepEqual((await worker.evaluate(() => self.actions)).at(-1).supplementURLs,[supplementA]);

    await input('close').click();
    await worker.evaluate(() => {self.authorizedCapability = false; self.fixtureJob = null;});
    await open();
    assert.ok(await details.isHidden(),'Older companion versions keep the original form');
    await input('local').click();
    await panel.waitForFunction(() => document.querySelector('#download-status').textContent === 'PDF 已保存');
    actions = await worker.evaluate(() => self.actions);
    assert.equal(actions.at(-1).supplementURLs,undefined);
    assert.equal((await panel.evaluate(() => self.permissionRequests)).length,5,'No new permission for the old local flow');
    console.log('PASS supplement opt-in, local picker permission, per-file failure/retry, no main redownload, narrow layout and old companion compatibility');
  } finally {
    await context?.close();
    await new Promise(resolve => server.close(resolve));
    if (path.dirname(root) !== work || !path.basename(root).startsWith('pdf-supplements-ui-')) throw Error('Unsafe cleanup');
    fs.rmSync(root,{recursive:true,force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
