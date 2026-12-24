const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {chromium} = require('playwright');

(async () => {
  const root = fs.mkdtempSync(path.resolve('work/item-fields-ui-'));
  const source = path.resolve('yanji-edge');
  const server = http.createServer((request, response) => {
    response.setHeader('Content-Type', 'text/html;charset=UTF-8');
    const other = request.url === '/other';
    const title = other ? 'Other paper' : 'Editable paper';
    response.end('<title>' + title + '</title><meta name="citation_title" content="' + title
      + '"><meta name="citation_doi" content="10.0000/' + (other ? 'other' : 'fields') + '"><p>Fixture.</p>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const site = 'http://127.0.0.1:' + server.address().port;
  let context;
  try {
    context = await chromium.launchPersistentContext(path.join(root, 'profile'), {
      channel: 'msedge', headless: true, viewport: {width: 390, height: 720},
      args: ['--disable-extensions-except=' + source, '--load-extension=' + source],
    });
    context.setDefaultTimeout(10000);
    const realCalls = [];
    await context.route('http://127.0.0.1:23119/**', route => {
      realCalls.push(route.request().url());
      return route.abort();
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    await worker.evaluate(async () => {
      await chrome.storage.local.set({settings:{...Yanji.defaults,autoSyncOnOpen:false}});
      const Z = YanjiZotero;
      Z.connect = async () => ({serverID:'item-fields-fixture'});
      Object.defineProperty(Z,'connection',{get:()=>({serverID:'item-fields-fixture'})});
      Z.findDOI = async doi => [{key:doi.endsWith('other')?'PARENT02':'PARENT01',title:'Linked item',doi}];
      self.fixtureCalls = [];
      self.itemVersion = 1;
      self.fixtureFields = {tags:["已有主题"],hashTags:["#交通/出行"],shortNote:"旧简记"};
      Z.write = async (endpoint, method, data) => {
        if (endpoint !== '../yanji/library-tools' || method !== 'POST') throw Error('Unexpected write');
        self.fixtureCalls.push(data);
        if (data.action === 'item-fields-save') {
          if (data.revision !== 'v'+self.itemVersion) {
            throw Object.assign(Error('条目信息已变化，请重新读取。'),{code:'ITEM_FIELDS_CONFLICT'});
          }
          self.fixtureFields = {tags:data.tags,hashTags:data.hashTags,shortNote:data.shortNote};
          self.itemVersion++;
        } else if (data.action !== 'item-fields-get') throw Error('Unexpected operation');
        return {itemKey:data.itemKey,title:'与页面对应的 Zotero 论文',...self.fixtureFields,
          shortNoteSource:'extra',hashPrefix:'#',revision:'v'+self.itemVersion};
      };
    });
    const article = await context.newPage();
    await article.goto(site + '/article');
    await article.waitForSelector('#yanji-root', {state:'attached'});
    const panel = await context.newPage();
    await panel.goto('chrome-extension://' + new URL(worker.url()).hostname + '/panel.html');
    await article.bringToFront();
    await panel.waitForFunction(() => document.querySelector('#title').textContent === 'Editable paper');
    await panel.locator('#item-fields-open').click();
    const tags = panel.locator('#item-fields-tags');
    await tags.waitFor({state:'visible'});
    await panel.waitForFunction(() => document.querySelector('#item-fields-tags').value === '已有主题');
    assert.equal(await panel.locator('#item-fields-hashTags').inputValue(), '#交通/出行');
    assert.equal(await panel.locator('#item-fields-shortNote').inputValue(), '旧简记');
    assert.equal(await panel.locator('#item-fields-save').isEnabled(), false);
    await tags.fill('已有主题\n新增研究主题');
    await panel.locator('#item-fields-hashTags').fill('#交通/出行\nSCS');
    await panel.locator('#item-fields-shortNote').fill('新简记：标点保留');
    await panel.locator('#item-fields-save').click();
    await panel.waitForFunction(() => document.querySelector('#item-fields-status').textContent === '已保存到 Zotero');
    const calls = await worker.evaluate(() => self.fixtureCalls);
    assert.deepEqual(calls.map(x => [x.action,x.itemKey]), [
      ['item-fields-get','PARENT01'],['item-fields-save','PARENT01']
    ]);
    assert.deepEqual(calls[1].tags,['已有主题','新增研究主题']);
    assert.deepEqual(calls[1].hashTags,['#交通/出行','#SCS']);
    assert.equal(calls[1].shortNote,'新简记：标点保留');
    await worker.evaluate(() => {self.itemVersion++;});
    await panel.locator('#item-fields-shortNote').fill('待合并草稿');
    await panel.locator('#item-fields-save').click();
    await panel.locator('#item-fields-reload').waitFor({state:'visible'});
    assert.equal(await panel.locator('#item-fields-shortNote').inputValue(),'待合并草稿');
    assert.equal(await panel.locator('#item-fields-save').isEnabled(),false);
    await panel.locator('#item-fields-reload').click();
    await panel.waitForFunction(() => document.querySelector('#item-fields-shortNote').value === '新简记：标点保留');

    const other = await context.newPage();
    await other.goto(site+'/other');
    await other.waitForSelector('#yanji-root',{state:'attached'});
    await panel.waitForFunction(() => document.querySelector('#title').textContent === 'Other paper');
    assert.equal(await panel.locator('#item-fields-save').isEnabled(),false);
    assert.deepEqual(realCalls,[]);
    console.log('PASS Zotero item fields UI: read, edit, write exact item and raw tags, stale draft conflict, reread and tab isolation');
  } finally {
    await context?.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode=1; });

