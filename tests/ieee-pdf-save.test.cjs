const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const articleUrl = 'https://ieeexplore.ieee.org/document/11806727';
const getPDF = 'https://ieeexplore.ieee.org/stampPDF/getPDF.jsp?tp=&arnumber=11806727&ref=';
const stamp = 'https://ieeexplore.ieee.org/stamp/stamp.jsp?arnumber=11806727';
const mainPDF = 'https://ieeexplore.ieee.org/ielx7/10000/11111/11806727.pdf?arnumber=11806727';

function event() {
  const listeners = new Set();
  return {
    addListener: fn => listeners.add(fn),
    removeListener: fn => listeners.delete(fn),
    emit: (...args) => { for (const fn of listeners) fn(...args); }
  };
}

function harness(extras = []) {
  const updated = event(), removed = event(), tabs = new Map([[1, {
    id: 1, windowId: 10, url: articleUrl, active: true, status: 'complete'
  }], ...extras.map(tab => [tab.id, {status:'complete', ...tab}])]);
  const page = {id:'ieee:11806727', url:articleUrl, title:'IEEE fixture', doi:''};
  const pages=new Map([[page.id,page]]);
  const calls = [], created = [], visibleWindows = [], probes = [], waits = [], windowRequests = [], local = {}, session = {};
  const onChanged=event(); let nextDownload=0, nextWindow=80;
  const downloads={
    onChanged,
    download: async opts=>{calls.push({action:'browser-download',url:opts.url});return ++nextDownload;},
    search: async ()=>[]
  };
  const area = store => ({
    get: async key => typeof key === 'string' && store[key] !== undefined ? { [key]: store[key] } : {},
    set: async values => Object.assign(store, values),
    remove: async key => { delete store[key]; }
  });
  const api = {
    readTab: async (id, type) => {
      probes.push([id, type]);
      const url = new URL(tabs.get(id).url);
      if (url.pathname === '/stamp/stamp.jsp') return {ok:true,data:{isPDF:false}};
      if (url.hostname === 'journals.sagepub.com' && url.pathname.startsWith('/doi/epub/')) return {ok:true,data:{accepted:'2026-01-28'}};
      throw Error('Could not establish connection. Receiving end does not exist.');
    },
    readerTab: () => false
  };
  const scope = {
    URL, setTimeout: (fn, ms) => {waits.push(ms);return setTimeout(fn, Math.min(ms, 80));}, clearTimeout, console,
    YanjiPDFDocument: api, YanjiJournals: { get: async () => ({}), apply: (prefs,document,result) => result },
    chrome: {
      tabs: {
        get: async id => ({...tabs.get(id)}),
        query: async info => [...tabs.values()].filter(tab => !info.windowId || tab.windowId === info.windowId).map(tab => ({...tab})),
        create: async opts => {
          const tab = {id:50+created.length, windowId:opts.windowId, openerTabId:opts.openerTabId, url:opts.url, active:opts.active, status:'complete'};
          created.push(tab);
          tabs.set(tab.id, tab);
          return {...tab};
        },
        update: async (id, opts) => {
          const tab=tabs.get(id);
          if(opts.active)for(const row of tabs.values())if(row.windowId===tab.windowId)row.active=false;
          return Object.assign(tab,opts);
        },
        move: async (id, opts) => Object.assign(tabs.get(id),opts),
        remove: async id => tabs.delete(id),
        sendMessage: async () => { throw Error('Legacy reader saving must not click a publisher control'); },
        onUpdated: updated, onRemoved: removed
      },
      windows: {
        update: async id => visibleWindows.push(id),
        get: async id => ({id}),
        create: async opts => {
          assert.equal(opts.type,'normal','A real address bar is available in the save window');
          windowRequests.push({...opts});
          const windowId=nextWindow++;
          const tab=opts.tabId ? Object.assign(tabs.get(opts.tabId),{windowId,active:true}) :
            await scope.chrome.tabs.create({url:opts.url,windowId,active:true});
          return {id:windowId,tabs:[{...tab}]};
        }
      },
      permissions: {contains: async () => true, onAdded: event()}, downloads,
      storage: { local: area(local), session: area(session) },
      runtime: {getURL: name => 'extension://' + name}
    },
    Z: {
      connect: async () => {},
      connection: { serverID:'test' },
      write: async (path, method, data) => {
        calls.push(data);
        if (data.action === 'info') return {folders:['SAGE']};
        if (data.action === 'pick-status') return scope.nativeStatus(data);
        if (data.action === 'prepare') return {readerSave:true, localImport:true, pickStatus:true, token:'test-'+data.sourceId, temporaryName:'test-'+data.sourceId+'/test.pdf'};
        if (data.action === 'reader' || data.action === 'pick') {
          if (scope.nativeAction) return scope.nativeAction(data);
          if (scope.readerError) throw Object.assign(Error(scope.readerError), {code:'READER_TEST'});
          return {path:'test/IEEE paper.pdf'};
        }
        throw Error('Unexpected native action: ' + data.action);
      }
    },
    getPage: async id => pages.get(id),
    mutate: async fn => fn()
  };
  vm.runInNewContext(fs.readFileSync('yanji-edge/pdf-document.js', 'utf8'), scope);
  Object.assign(scope.YanjiPDFDocument, api);
  vm.runInNewContext(fs.readFileSync('yanji-edge/pdf-download.js', 'utf8'), scope);
  const message = {pageId:page.id, meta:page, reader:true, tabId:1, url:getPDF,
    folder:'IEEE', filename:'IEEE paper.pdf', journal:'IEEE fixture', abbreviation:'IEEE'};
  const save = options => scope.YanjiPDFDownload.start({...message,...options});
  const start = (url = getPDF) => save({url});
  function addPaper(articleId, tabId, windowId) {
    const newPage={...page,id:'ieee:'+articleId,url:'https://ieeexplore.ieee.org/document/'+articleId};
    pages.set(newPage.id,newPage);
    tabs.set(tabId,{id:tabId,windowId,url:newPage.url,status:'complete'});
    const url='https://ieeexplore.ieee.org/stampPDF/getPDF.jsp?arnumber='+articleId;
    return {pageId:newPage.id,meta:newPage,tabId,url,filename:articleId+'.pdf'};
  }
  function navigate(id, url) {
    const tab = tabs.get(id);
    Object.assign(tab, {url, status:'complete'});
    delete tab.pendingUrl;
    updated.emit(id, {status:'complete', url}, {...tab});
  }
  return {scope, start, save, addPaper, navigate, calls, created, visibleWindows, probes, waits, windowRequests, local, session, page, pages, tabs};
}

(async () => {
  const legacy = harness();
  await legacy.start();
  assert.deepEqual(legacy.windowRequests,[{type:'normal',focused:false,incognito:false,url:getPDF}],
    'Open the selected PDF URL directly in an independent window');
  assert.equal(legacy.calls.find(call => call.action === 'reader').url,getPDF);
  assert.equal(legacy.tabs.get(1).url,articleUrl,'Keep the source article in its original tab');
  assert.equal(legacy.tabs.has(legacy.created[0].id),false,'Close the temporary reader after a successful save');

  const pastedArticle = harness();
  await assert.rejects(pastedArticle.start(articleUrl+'?arnumber=11806727'),/当前页面不是已加载的 PDF/);
  assert.equal(pastedArticle.calls.some(call=>call.action==='reader'),false,'Do not pass an article page to the native reader');

  const reused = harness([{id:2, windowId:20, active:true, url:mainPDF}]);
  await reused.start();
  assert.equal(reused.created.length, 0, 'Reuse the loaded IEEE PDF in another Edge window');
  assert.equal(reused.calls.find(call => call.action === 'reader').url, mainPDF);
  assert.equal(reused.probes.length, 0, 'Same-article IEEE viewer does not wait on an inaccessible content script');
  assert.ok(reused.visibleWindows.includes(20));

  const wrapper = harness([{id:2, windowId:10, index:1, url:stamp}]);
  wrapper.scope.readerError = 'PDF toolbar not ready';
  await assert.rejects(wrapper.start(), /PDF toolbar not ready/);
  assert.equal(wrapper.session['pdfDownloadError:'+wrapper.page.id].message, 'PDF toolbar not ready');
  delete wrapper.scope.readerError;
  await wrapper.start();
  assert.equal(wrapper.created.length, 0, 'Retry via the same IEEE stamp wrapper');
  assert.ok(wrapper.windowRequests.every(request=>request.tabId===2&&!request.url),'Detach the loaded reader without reopening it');
  assert.equal(wrapper.tabs.get(2).windowId,10,'Return the reused reader to its original window');
  assert.equal(wrapper.tabs.get(2).index,1,'Return the reused reader to its original tab position');
  assert.equal(wrapper.calls.filter(call => call.action === 'reader').length, 2);
  assert.equal(wrapper.session['pdfDownloadError:'+wrapper.page.id], undefined);

  const pending = harness([{id:2, windowId:10, status:'loading', url:'about:blank', pendingUrl:stamp}]);
  const pendingSave = pending.start();
  setTimeout(() => pending.navigate(2, mainPDF), 10);
  await pendingSave;
  assert.equal(pending.created.length, 0, 'Wait for the already loading PDF tab');
  assert.equal(pending.calls.find(call => call.action === 'reader').url, mainPDF);

  const unrelated = harness([
    {id:2, windowId:10, url:'https://ieeexplore.ieee.org/stampPDF/getPDF.jsp?arnumber=11806729'},
    {id:3, windowId:10, url:'https://unrelated.test/ielx7/10000/11111/11806727.pdf'}
  ]);
  await unrelated.start();
  assert.equal(unrelated.created.length, 1, 'Do not reuse another paper or another host');
  assert.equal(unrelated.calls.find(call => call.action === 'reader').url, getPDF);
  await assert.rejects(unrelated.start('https://ieeexplore.ieee.org/stampPDF/getPDF.jsp?arnumber=11806729'), /不属于当前文章/);

  const redirected = harness([{id:2, windowId:10, status:'loading', url:'about:blank', pendingUrl:stamp}]);
  const redirectedSave = redirected.start();
  setTimeout(() => redirected.navigate(2, 'https://unrelated.test/view.pdf'), 10);
  await assert.rejects(redirectedSave, /网站验证|尚未|已切换/);
  assert.equal(redirected.calls.some(call => call.action === 'reader'), false, 'Do not send unrelated redirect to native');

  const userTab = harness([{id:2, windowId:30, status:'loading',url:'about:blank',pendingUrl:stamp}]);
  const existingSave = userTab.start();
  setTimeout(() => userTab.navigate(2, articleUrl), 5);
  await assert.rejects(existingSave,/IEEE PDF 尚未就绪/);
  assert.equal(userTab.tabs.has(2),true,'An existing user tab must not be closed after a redirect');

  const queue = harness();
  const secondPaper=queue.addPaper('11806728',2,10);
  const independentPaper=queue.addPaper('11806729',3,30);
  const localPaper=queue.addPaper('11806730',4,40);
  let rejectFirst, releaseSecond, firstPolled;
  const firstGate=new Promise((resolve,reject)=>{rejectFirst=reject});
  const secondGate=new Promise(resolve=>{releaseSecond=resolve});
  const pollStarted=new Promise(resolve=>{firstPolled=resolve});
  const nativeOrder=[];
  queue.scope.nativeAction=(data)=>{
    nativeOrder.push(data.action+':'+data.token);
    if(nativeOrder.length===1)return {pending:true};
    if(nativeOrder.length===2)return secondGate;
    return {path:'test/'+data.token+'.pdf'};
  };
  queue.scope.nativeStatus=()=>{firstPolled();return firstGate};
  const firstJob=queue.start();
  const failedCheck=assert.rejects(firstJob,/First PDF blocked/);
  await pollStarted;
  await queue.scope.chrome.tabs.update(secondPaper.tabId,{active:true});
  const firstReader=[...queue.tabs.values()].find(tab=>tab.url===getPDF);
  assert.notEqual(firstReader.windowId,10,'Native save must not use the article window');
  assert.ok(firstReader.active,'Switching article tabs must not replace the active PDF in its window');
  const secondJob=queue.save(secondPaper);
  const localJob=queue.save({...localPaper,reader:false,localFile:true,url:''});
  assert.equal(queue.save(secondPaper),secondJob,'Same page keeps the original queued request');
  const downloadJob=await queue.save({...independentPaper,reader:false});
  assert.equal(downloadJob.id,1,'A direct browser download completes its launch while the reader waits');
  await pollStarted;
  assert.deepEqual(nativeOrder,['reader:test-ieee:11806727'],'Only the first dialog is active');
  assert.equal(queue.visibleWindows.length,1,'No competing reader may switch the foreground window');
  assert.match(queue.session['pdfDownloadStart:'+secondPaper.pageId],/排队/,'The second page reports a queued save');
  assert.match(queue.session['pdfDownloadStart:'+localPaper.pageId],/排队/,'The local file dialog joins the same queue');
  rejectFirst(Error('First PDF blocked'));
  await failedCheck;
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(nativeOrder,['reader:test-ieee:11806727','reader:test-ieee:11806728'],'The second reader starts after the first fails');
  assert.equal(queue.visibleWindows.length,2);
  releaseSecond({path:'test/second.pdf'});
  await Promise.all([secondJob,localJob]);
  assert.deepEqual(nativeOrder,['reader:test-ieee:11806727','reader:test-ieee:11806728','pick:test-ieee:11806730']);
  assert.equal(queue.session['pdfDownloadStart:'+secondPaper.pageId],undefined);
  assert.equal(queue.session['pdfDownloadStart:'+localPaper.pageId],undefined);
  assert.equal(pending.waits.includes(90000),true,'Allow slow reader pages ninety seconds to navigate');

  const sage = harness();
  const sagePage = {id:'sage:fixture',url:'https://journals.sagepub.com/doi/full/10.1177/SAGE-TEST',title:'SAGE fixture'};
  sage.pages.set(sagePage.id,sagePage);
  sage.tabs.set(2,{id:2,windowId:20,url:sagePage.url,status:'complete'});
  let closeNative;
  sage.scope.nativeAction = () => new Promise(resolve=>{closeNative=resolve});
  const readerJob = sage.start();
  const request = {pageId:sagePage.id,tabId:2,meta:sagePage,
    readReaderDates:true,document:{sourceHost:'journals.sagepub.com',published:'20260218'}};
  let infoWhileSaving;
  const info = sage.scope.YanjiPDFDownload.info(request).then(result => { infoWhileSaving = result; });
  try {
    await new Promise(resolve=>setImmediate(resolve));
    assert.ok(infoWhileSaving, 'SAGE save form data is available while a different PDF is still saving');
    assert.equal(infoWhileSaving.dates, undefined, 'Use the article page date while the reader is occupied');
  } finally {
    assert.ok(closeNative);
    closeNative({path:'test/native.pdf'});
    await readerJob;
    await info;
  }
  assert.equal(sage.visibleWindows.length,1,'Opening the second save form must not activate the SAGE date reader');
  const sageInfo = await sage.scope.YanjiPDFDownload.info(request);
  assert.equal(sageInfo.dates.accepted,'2026-01-28','The SAGE date probe still runs when idle');
  assert.equal(sage.visibleWindows.at(-1),20);

  console.log('PASS legacy IEEE independent reader, same-article reuse, pending tabs, exact selection, and serialized PDF dialogs');
})().catch(error => { console.error(error); process.exitCode = 1; });
