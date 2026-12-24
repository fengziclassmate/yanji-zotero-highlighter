const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const base = 'https://journals.sagepub.com';
const papers = ['A', 'B'].map(letter => ({
  doi: '10.1177/YANJI-FOCUS-' + letter, title: 'PDF queue fixture ' + letter
}));
for (const paper of papers) paper.url = base + '/doi/full/' + paper.doi;
const form = paper => '<meta charset="utf-8"><meta name="citation_title" content="' + paper.title +
  '"><meta name="citation_doi" content="' + paper.doi + '">' +
  '<meta name="citation_journal_title" content="Urban Studies">' +
  '<meta property="article:published_time - datetime" content="November 2, 2026">' +
  '<title>' + paper.title + '</title><p>Article body.</p>';
const reader = paper => '<meta charset="utf-8"><title>' + paper.title + '</title>' +
  '<div class="details-entry"><span class="details-label">Accepted</span>' +
  '<span class="details-value">September 14, 2026</span></div>';

(async () => {
  const root = path.resolve('work/sage-save-queue-ui-' + Date.now());
  const extension = path.join(root, 'extension');
  fs.mkdirSync(root, { recursive: true });
  fs.cpSync(process.env.YANJI_EDGE_SOURCE || 'yanji-edge', extension, { recursive: true });
  const context = await chromium.launchPersistentContext(path.join(root, 'profile'), {
    channel: 'msedge', headless: true,
    args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension]
  });
  try {
    await context.route(base + '/**', route => {
      const requestPath = new URL(route.request().url()).pathname;
      const paper = papers.find(item => requestPath.endsWith('/' + item.doi));
      const body = !paper ? '<title>Unexpected page</title>'
        : requestPath.startsWith('/doi/epub/') ? reader(paper) : form(paper);
      return route.fulfill({contentType: 'text/html;charset=utf-8', body});
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    await worker.evaluate(async () => {
      await chrome.storage.local.set({settings:{...Yanji.defaults,autoSyncOnOpen:false}});
      YanjiZotero.connect = async () => ({serverID:'isolated'});
      Object.defineProperty(YanjiZotero, 'connection', {get: () => ({serverID:'isolated'})});
      YanjiZotero.findDOI = async () => [];
      self.bridgeCalls = [];
      self.releaseFirstSave = false;
      const plans = new Map();
      YanjiZotero.write = async (_path, _method, data) => {
        bridgeCalls.push(data);
        if (data.action === 'info') return {root:'Library',folders:['','SAGE','SAGE/US'],
          folder:'SAGE/US',abbreviation:'US',publisherFolders:true,classifiedFolders:true,
          readerSave:true,localImport:true,pickStatus:true};
        if (data.action === 'prepare') {
          const token = 'plan-' + (plans.size + 1);
          plans.set(token, data.filename);
          return {token,temporaryName:'fixture.pdf',readerSave:true};
        }
        if (data.action === 'reader' && data.token === 'plan-1') return {pending:true};
        if (data.action === 'pick-status' && !releaseFirstSave) return {pending:true};
        if (data.action === 'reader' || data.action === 'pick-status') {
          return {path:'Library/' + plans.get(data.token),attachmentKey:''};
        }
        throw Error('Unexpected native action ' + data.action);
      };
      // Let Playwright attach routes for a newly opened tab before its first navigation.
      const create = chrome.tabs.create.bind(chrome.tabs);
      chrome.tabs.create = async options => {
        const tab = await create({...options,url:'about:blank',active:false});
        await new Promise(resolve => setTimeout(resolve,100));
        return chrome.tabs.update(tab.id,{url:options.url,active:options.active});
      };
      const createWindow = chrome.windows.create.bind(chrome.windows);
      chrome.windows.create = async options => {
        if (!options.url || options.tabId != null) return createWindow(options);
        const window = await createWindow({...options,url:'about:blank'});
        const [tab] = await chrome.tabs.query({windowId: window.id});
        await new Promise(resolve => setTimeout(resolve,100));
        await chrome.tabs.update(tab.id,{url:options.url});
        return chrome.windows.get(window.id,{populate:true});
      };
      const send = chrome.tabs.sendMessage.bind(chrome.tabs);
      chrome.tabs.sendMessage = (id, message, ...rest) => message.type === 'PDF_VIEWER'
        ? Promise.resolve({ok:true,data:{isPDF:true}}) : send(id, message, ...rest);
    });
    for (const paper of papers) {
      const tab = await context.newPage();
      await tab.goto(paper.url);
      await tab.waitForSelector('#yanji-root', {state:'attached'});
    }
    const panel = await context.newPage();
    await panel.goto('chrome-extension://' + new URL(worker.url()).host + '/panel.html');
    const activate = async paper => {
      await worker.evaluate(async url => {
        const target = (await chrome.tabs.query({})).find(tab => tab.url === url);
        await chrome.tabs.update(target.id, {active:true});
        await chrome.windows.update(target.windowId, {focused:true});
      }, paper.url);
      await panel.waitForFunction(title => document.querySelector('#title').textContent === title, paper.title);
    };
    const open = async () => {
      await panel.locator('#download-open').click();
      try {
        await panel.locator('#download-save:enabled').waitFor({timeout:10000});
      } catch (error) {
        console.error('Save form status', await panel.locator('#download-status').textContent(),
          await worker.evaluate(() => bridgeCalls.map(call => call.action)));
        throw error;
      }
    };
    await activate(papers[0]);
    await open();
    await panel.locator('#download-save').click();
    await panel.waitForFunction(() => document.querySelector('#download-status').textContent.includes('正在独立窗口保存'));
    const windows = await worker.evaluate(async doi => {
      const tabs = await chrome.tabs.query({});
      return {
        source: tabs.find(tab => tab.url?.endsWith('/doi/full/' + doi))?.windowId,
        pdf: tabs.find(tab => tab.url?.endsWith('/doi/pdf/' + doi))?.windowId
      };
    }, papers[0].doi);
    assert.ok(windows.source != null && windows.pdf != null);
    assert.notEqual(windows.pdf, windows.source, 'Keeping the active PDF in its own window preserves its address after a source-tab switch');
    // Keep A waiting on the mock native save while the user switches to article B.
    await activate(papers[1]);
    await open();
    assert.equal(await panel.locator('#download-date-type').inputValue(), 'published');
    assert.equal(await panel.locator('#download-date').inputValue(), '20261102');
    assert.ok(!(await worker.evaluate(async () => (await chrome.tabs.query({}))
      .some(tab => tab.url?.includes('/doi/epub/10.1177/YANJI-FOCUS-B')))), 'B must not open the extra date reader');
    await panel.locator('#download-save').click();
    await panel.waitForFunction(() => document.querySelector('#download-status').textContent.includes('正在排队'));
    assert.equal(await worker.evaluate(() => bridgeCalls.filter(call => call.action === 'reader').length), 1);
    await worker.evaluate(() => { releaseFirstSave = true; });
    await worker.evaluate(async () => {
      for (let count=0; count<100; count++) {
        const jobs = Object.values(await chrome.storage.local.get(null)).filter(
          value => value?.state === 'complete' && value.filename?.includes('PDF queue fixture')
        );
        if (jobs.length === 2) return;
        await new Promise(resolve => setTimeout(resolve,100));
      }
      throw Error('The queued second PDF did not finish');
    });
    const saved = await worker.evaluate(() => bridgeCalls.filter(call => call.action === 'prepare').map(call => call.filename));
    assert.deepEqual(saved, ['T260914a_US_（）PDF queue fixture A.pdf', 'T261102_US_（）PDF queue fixture B.pdf']);
    console.log('PASS second SAGE save form stays usable while the first PDF reader is busy');
  } finally {
    await context.close();
    if (path.dirname(root) !== path.resolve('work') || !path.basename(root).startsWith('sage-save-queue-ui-')) throw Error('Unsafe cleanup');
    fs.rmSync(root, {recursive:true,force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
