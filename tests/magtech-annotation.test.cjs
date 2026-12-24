const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const root = await fs.mkdtemp(path.resolve('work/magtech-annotation-'));
  const extension = path.resolve('yanji-edge');
  let browser;
  try {
    browser = await chromium.launchPersistentContext(root, {
      channel: 'msedge', headless: true,
      args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension]
    });
    const worker = browser.serviceWorkers()[0] || await browser.waitForEvent('serviceworker');
    await worker.evaluate(() => chrome.storage.local.set({
      settings: {...Yanji.defaults, autoSyncOnOpen: false, continuous: false, navDots: true}
    }));
    const doi = '10.0000/magtech-annotation-test';
    const url = 'https://www.dqxxkx.cn/CN/' + doi;
    const quote = '深度强化学习可辅助决策';
    await browser.route(url, route => route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><meta name="citation_doi" content="' + doi + '"><title>Magtech annotation</title><section id="bodyVue"></section>'
    }));
    const web = await browser.newPage();
    const readStored = () => worker.evaluate(async key => (await chrome.storage.local.get(key))[key], 'page:doi:' + doi);
    const showBody = () => web.locator('#bodyVue').evaluate(root => {
      root.innerHTML = '<div id="mag_rich_body_p_2" class="mag_rich_body_p">研究人员使用城市模拟分析道路网络，<span>深度强化学习可辅助决策</span>并帮助比较不同城市规划方案。</div>';
    });
    const highlightCount = () => web.evaluate(() => [...CSS.highlights.values()].reduce((sum, highlight) => sum + highlight.size, 0));
    const expectHighlight = () => web.waitForFunction(text =>
      [...CSS.highlights.values()].some(highlight => [...highlight].some(range => range.toString() === text && range.getClientRects().length)),
      quote, {timeout: 4000}
    );

    await web.goto(url);
    await web.locator('#yanji-root').waitFor({state:'attached'});
    await showBody();
    await web.locator('#mag_rich_body_p_2 span').evaluate(node => {
      const range = document.createRange();
      range.selectNodeContents(node);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      node.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, composed: true}));
    });
    await web.locator('#yanji-root .menu button[data-category]').first().click();
    const saved = await readStored();
    assert.equal(saved.annotations.length, 1, 'Saving writes one browser annotation');
    assert.equal(saved.annotations[0].segments[0].elementId, 'mag_rich_body_p_2');
    assert.equal(saved.annotations[0].quote, quote);
    await expectHighlight();
    assert.equal(await highlightCount(), 1);

    await web.reload();
    await web.locator('#yanji-root').waitFor({state:'attached'});
    assert.equal(await highlightCount(), 0, 'Deferred article content is not yet present');
    await showBody();
    await expectHighlight();
    const located = await worker.evaluate(async ({url, id}) => {
      const tab = (await chrome.tabs.query({})).find(tab => tab.url === url);
      return chrome.tabs.sendMessage(tab.id, {type:'LOCATE', id});
    }, {url, id: saved.annotations[0].id});
    assert.equal(located.data.status, 'exact', 'The sidebar locates the original rich-text paragraph');
    assert.deepEqual((await readStored()).annotations, saved.annotations, 'Reload and restore retain the existing record');
    console.log('PASS Magtech annotation save, delayed content restore, exact range and paragraph navigation');
  } finally {
    await browser?.close();
    if (path.dirname(root) !== path.resolve('work') || !path.basename(root).startsWith('magtech-annotation-')) throw Error('Unsafe test cleanup');
    await fs.rm(root, {recursive:true,force:true});
  }
})().catch(error => {console.error(error);process.exitCode=1});
