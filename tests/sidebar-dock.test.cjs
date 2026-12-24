const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const dockHost = '#yanji-panel-dock';
const articleTitle = letter => 'Sidebar placement paper ' + letter;

async function choose(panel, placement) {
  await panel.locator('#panel-dock').click();
  await panel.locator('button[data-panel-placement="' + placement + '"]').click();
}

async function frameWithURL(page, predicate) {
  return page.frames().find(frame => predicate(frame.url()))
    || page.waitForEvent('framenavigated', { predicate: frame => predicate(frame.url()) });
}

async function verifyPosition(page, placement) {
  const host = page.locator(dockHost);
  await host.waitFor({ state: 'visible' });
  await page.waitForFunction(({ selector, edge }) => {
    const box = document.querySelector(selector)?.getBoundingClientRect();
    if (!box || box.width < innerWidth * .85 || box.height <= 0) return false;
    return edge === 'top' ? Math.abs(box.top) <= 2 : Math.abs(box.bottom - innerHeight) <= 2;
  }, { selector: dockHost, edge: placement });
  assert.equal(await host.count(), 1, 'Only one horizontal dock is mounted');
}

async function verifyTitle(frame, title) {
  await frame.waitForFunction(title => document.querySelector('#title')?.textContent.trim() === title, title);
}

(async () => {
  const workspace = path.resolve('work');
  const profile = fs.mkdtempSync(path.join(workspace, 'sidebar-dock-profile-'));
  const source = path.resolve('yanji-edge');
  const server = http.createServer((request, response) => {
    const letter = request.url === '/b' ? 'B' : 'A';
    const title = articleTitle(letter);
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end('<!doctype html><meta charset="utf-8"><meta name="citation_title" content="' +
      title + '"><title>' + title + '</title><h1>' + title + '</h1><p>Test article text.</p>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const site = 'http://127.0.0.1:' + server.address().port;
  let context, worker;
  const diagnostic = [];
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: 'msedge', headless: true, viewport: { width: 1100, height: 850 },
      args: ['--disable-extensions-except=' + source, '--load-extension=' + source],
    });
    context.setDefaultTimeout(12000);
    const badRequests = [];
    await context.route('http://127.0.0.1:23119/**', route => {
      badRequests.push(route.request().url());
      return route.abort();
    });
    worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    context.on('console', message => {
      if (['warning', 'error'].includes(message.type())) diagnostic.push(message.text());
    });
    const base = 'chrome-extension://' + new URL(worker.url()).hostname;
    const panelURL = base + '/panel.html';
    const isDock = url => url.startsWith(base + '/dock.html?');
    await worker.evaluate(async () => {
      self.fixtureDockErrors = [];
      for (const type of ['warn', 'error']) {
        const report = console[type].bind(console);
        console[type] = (...args) => {
          self.fixtureDockErrors.push(args.map(String).join(' '));
          report(...args);
        };
      }
      await chrome.storage.local.set({ settings: { ...Yanji.defaults, autoSyncOnOpen: false } });
      for (const name of ['connect', 'read', 'write']) YanjiZotero[name] = async () => {
        throw Error('The dock layout fixture must remain offline');
      };
      // A standalone panel.html tab substitutes for the browser-owned native sidebar in headless Edge.
      chrome.sidePanel.close = async () => {};
      chrome.sidePanel.open = async () => {};
    });
    const [a, b] = [await context.newPage(), await context.newPage()];
    for (const [page, url] of [[a, site + '/a'], [b, site + '/b']]) {
      await page.goto(url);
      await page.waitForSelector('#yanji-root', { state: 'attached' });
    }
    const native = await context.newPage();
    await native.goto(panelURL);
    await a.bringToFront();
    await verifyTitle(native, articleTitle('A'));

    await choose(native, 'top');
    await verifyPosition(a, 'top');
    const anchored = await frameWithURL(a, isDock);
    await verifyTitle(anchored, articleTitle('A'));
    await a.waitForFunction(selector => document.querySelector('h1').getBoundingClientRect().top
      >= document.querySelector(selector).getBoundingClientRect().bottom, dockHost);
    await a.evaluate(() => {
      const end = document.createElement('p');
      end.id = 'end-of-article';
      end.style.marginTop = '1400px';
      end.textContent = 'Final article paragraph.';
      document.body.append(end);
    });
    await anchored.evaluate(() => { window.fixtureMountedPanel = true; });

    await choose(anchored, 'bottom');
    await verifyPosition(a, 'bottom');
    await a.evaluate(() => scrollTo(0, document.scrollingElement.scrollHeight));
    await a.waitForFunction(selector => document.querySelector('#end-of-article').getBoundingClientRect().bottom
      <= document.querySelector(selector).getBoundingClientRect().top, dockHost);
    assert.equal(await anchored.evaluate(() => window.fixtureMountedPanel), true,
      'Changing the horizontal placement preserves the mounted panel');
    assert.equal(await worker.evaluate(async () => (await chrome.storage.local.get('panelPlacement')).panelPlacement),
      'bottom', 'The selected location is remembered');

    await b.bringToFront();
    const openCopy = async sourceURL => b.evaluate(url => {
      const frame = document.createElement('iframe');
      frame.src = url;
      document.body.append(frame);
    }, sourceURL);
    await openCopy(anchored.url());
    const denied = await frameWithURL(b, isDock);
    await denied.waitForLoadState('load');
    await verifyTitle(native, articleTitle('B'));
    await verifyTitle(anchored, articleTitle('A'));
    const deniedResponse = await denied.evaluate(() => chrome.runtime.sendMessage({
      type: 'PANEL_DOCK_INIT', token: new URL(location.href).searchParams.get('token'),
    }));
    assert.equal(deniedResponse.ok, false, 'The replayed token is rejected on another tab');
    assert.equal(await denied.locator('#title').count(), 0,
      'An arbitrary web iframe cannot initialize the verified panel UI');

    await a.bringToFront();
    await a.reload();
    await verifyPosition(a, 'bottom');
    const reloaded = await frameWithURL(a, isDock);
    await verifyTitle(reloaded, articleTitle('A'));
    await reloaded.evaluate(() => {
      chrome.sidePanel.open = details => chrome.storage.session.set({ fixtureNativeOpen: details });
    });
    await choose(reloaded, 'right');
    await a.locator(dockHost).waitFor({ state: 'detached' });
    assert.equal(await worker.evaluate(async () => (await chrome.storage.local.get('panelPlacement')).panelPlacement),
      'right', 'Returning to the original browser position is remembered');
    const owner = await worker.evaluate(async url => (await chrome.tabs.query({})).find(tab => tab.url === url),
      site + '/a');
    assert.deepEqual(await worker.evaluate(async () =>
      (await chrome.storage.session.get('fixtureNativeOpen')).fixtureNativeOpen),
      { windowId: owner.windowId }, 'The browser sidebar is opened in the article window');

    await native.reload();
    await a.bringToFront();
    await verifyTitle(native, articleTitle('A'));
    await choose(native, 'top');
    await verifyPosition(a, 'top');
    const reopened = await frameWithURL(a, isDock);
    await reopened.locator('#panel-dock-close').click();
    await a.locator(dockHost).waitFor({ state: 'detached' });
    assert.equal(await worker.evaluate(async () => (await chrome.storage.local.get('panelPlacement')).panelPlacement),
      'top', 'Closing the panel preserves the last selected location');
    assert.equal(await worker.evaluate(async id => Object.hasOwn(
      await chrome.storage.session.get('panelDock:' + id), 'panelDock:' + id), owner.id),
      false, 'A closed dock is removed from its tab session');
    assert.equal(badRequests.length, 0, 'Layout verification never contacts the Zotero instance');
    console.log('PASS top and bottom placement, persistence, article isolation, replay rejection, and native return routing');
  } catch (error) {
    console.error(diagnostic);
    if (worker) console.error(await worker.evaluate(() => self.fixtureDockErrors).catch(() => []));
    if (context) console.error(await Promise.all(context.pages().map(async page => [page.frames().map(frame => frame.url().split('?', 1)[0]), await page.locator('#panel-dock-status').allTextContents()])));
    throw error;
  } finally {
    await context?.close();
    await new Promise(resolve => server.close(resolve));
    if (path.dirname(profile) !== workspace || !path.basename(profile).startsWith('sidebar-dock-profile-')) {
      throw Error('Unsafe test-profile cleanup');
    }
    fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

