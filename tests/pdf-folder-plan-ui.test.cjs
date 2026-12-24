const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');

(async () => {
  const root = path.resolve('work/pdf-folder-plan-' + Date.now());
  fs.mkdirSync(root, { recursive: true });
  const server = http.createServer((q, s) => {
    s.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' });
    s.end('<meta name="citation_title" content="Conference paper"><meta name="citation_doi" content="10.0000/folder-plan"><meta name="citation_conference_title" content="Proceedings of CIKM"><meta name="citation_publication_date" content="2026-11-07"><meta name="citation_pdf_url" content="/paper.pdf"><h1>Conference paper</h1><p>Body.</p>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/article';
  const context = await chromium.launchPersistentContext(path.join(root, 'profile'), {
    channel: 'msedge', headless: true,
    args: ['--disable-extensions-except=' + path.resolve('yanji-edge'), '--load-extension=' + path.resolve('yanji-edge')]
  });
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    await worker.evaluate(async () => {
      await chrome.storage.local.set({ settings: { ...Yanji.defaults, autoSyncOnOpen: false } });
      YanjiZotero.connect = async () => ({ serverID: 'test' });
      Object.defineProperty(YanjiZotero, 'connection', { get: () => ({ serverID: 'test' }) });
      YanjiZotero.findDOI = async () => [];
      self.info = {
        root: 'D:\\PaperLib', folder: '0-Confs/CIKM2026', newFolder: '0-Confs/CIKM2026',
        folders: ['', '0-Confs', '0-Confs/CIKM2026', '0-Confs/Existing', 'Misc'],
        abbreviation: 'CIKM2026', localImport: true, autoImport: true, openFolder: true,
        legacyConferenceDefault: { folder: '0-Confs/CIKM2P3ACMICIKM2026', abbreviation: 'CIKM2P3ACMICIKM' }
      };
      self.prepared = [];
      YanjiZotero.write = async (p, m, data) => {
        if (data.action === 'info') return structuredClone(self.info);
        assertNever(data.action, 'prepare');
        self.prepared.push(data);
        return { existing: true, autoImport: data.autoImport, path: self.info.root + '/' + data.folder + '/' + data.filename };
      };
      function assertNever(actual, expected) {
        if (actual !== expected) throw Error('Unexpected action ' + actual);
      }
      await chrome.storage.local.set({
        'pdfDownloadDraft:doi:10.0000/folder-plan': {
          version: 1, root: self.info.root, defaultFolder: self.info.legacyConferenceDefault.folder,
          values: { folder: self.info.legacyConferenceDefault.folder, journal: self.info.legacyConferenceDefault.abbreviation }
        }
      });
    });
    const article = await context.newPage();
    await article.goto(url);
    await article.waitForSelector('#yanji-root', { state: 'attached' });
    const panel = await context.newPage();
    await panel.setViewportSize({ width: 390, height: 950 });
    await panel.goto('chrome-extension://' + new URL(worker.url()).host + '/panel.html');
    async function open() {
      await worker.evaluate(async url => {
        await chrome.tabs.update((await chrome.tabs.query({})).find(tab => tab.url === url).id, { active: true });
      }, url);
      await panel.waitForFunction(() => document.querySelector('#title').textContent === 'Conference paper');
      await panel.locator('#download-open').click();
      await panel.waitForFunction(() => !document.querySelector('#download-save').disabled);
    }
    const input = id => panel.locator('#download-' + id);
    const close = () => input('close').click();
    await open();
    assert.equal(await input('journal').inputValue(), 'CIKM2026', 'Replace only the legacy automatic conference abbreviation');
    assert.equal(await input('folder-name').inputValue({ timeout: 3000 }), 'CIKM2026', 'Proposed name appears in an editable field');
    assert.ok(await input('open-folder').isDisabled(), 'Opening a proposed directory must wait until it exists');
    await input('folder-name').fill('../outside');
    await input('local').click();
    assert.equal(await worker.evaluate(() => self.prepared.length), 0, 'Reject path separators before using the local picker');
    await input('folder-name').fill('NUL.pdf');
    await input('local').click();
    assert.equal(await worker.evaluate(() => self.prepared.length), 0, 'Reject Windows device name');
    await input('folder-name').fill('exiSTing');
    await input('keywords').fill('阅读笔记');
    await input('date').fill('20261108');
    await input('filename').fill('Keep my filename.pdf');
    await input('local').click();
    await panel.waitForFunction(() => document.querySelector('#download-status').textContent === 'PDF 已保存');
    let prepared = (await worker.evaluate(() => self.prepared)).at(-1);
    assert.ok(await input('open-folder').isEnabled(), 'The successfully saved directory becomes available');
    assert.equal(prepared.folder, '0-Confs/Existing', 'Reuse a case-insensitive Windows directory match');
    assert.equal(prepared.createFolder, false);
    assert.equal(prepared.filename, 'Keep my filename.pdf');
    assert.equal(prepared.abbreviation, 'CIKM2026', 'Changing the directory does not overwrite the abbreviation field');
    await input('folder-name').fill('CIKM2026 Notes');
    await close();
    await worker.evaluate(() => {
      delete self.info.newFolder;
      self.info.folder = '0-Confs/Existing';
    });
    await open();
    assert.equal(await input('folder-name').inputValue(), 'CIKM2026 Notes');
    assert.equal(await input('date').inputValue(), '20261108');
    assert.equal(await input('date-lock').getAttribute('aria-pressed'), 'true');
    assert.equal(await input('keywords').inputValue(), '阅读笔记');
    assert.equal(await input('filename').inputValue(), 'Keep my filename.pdf');
    await input('local').click();
    await panel.waitForFunction(() => document.querySelector('#download-status').textContent === 'PDF 已保存');
    prepared = (await worker.evaluate(() => self.prepared)).at(-1);
    assert.equal(prepared.folder, '0-Confs/CIKM2026 Notes');
    assert.equal(prepared.createFolder, true);
    await close();
    await worker.evaluate(() => {
      delete self.info.newFolder;
      self.info.folders.push('0-Confs/CIKM2026 Notes');
    });
    await open();
    assert.equal(await input('folder').inputValue(), '0-Confs/CIKM2026 Notes', 'Restore the saved directory after creation');
    assert.ok(await input('folder-name').isHidden(), 'Existing directories use the ordinary selectors');
    await input('folder-level-1').selectOption('0-Confs/Existing');
    await close();
    await open();
    assert.equal(await input('folder').inputValue(), '0-Confs/Existing', 'Explicit existing-folder selection remains supported');
    await close();

    await worker.evaluate(async () => {
      self.info = {
        ...self.info, folder: '0-Confs/AAMAS/2026', newFolder: '0-Confs/AAMAS/2026',
        newFolderParent: '0-Confs/AAMAS', conferenceEditionFolder: '0-Confs/AAMAS/2026', abbreviation: 'AAMAS2026', editionFolders: true,
        folders: ['', '0-Confs', '0-Confs/AAMAS2026', '0-Confs/AAMAS/2026', 'Misc'],
        legacyConferenceDefault: { folder: '0-Confs/AAMAS2026', abbreviation: 'AAMAS' }
      };
      const key = 'pdfDownloadDraft:doi:10.0000/folder-plan';
      const draft = (await chrome.storage.local.get(key))[key];
      draft.values.folder = draft.defaultFolder = '0-Confs/AAMAS2026';
      draft.values.journal = 'AAMAS';
      draft.folderPlan = { proposal: '0-Confs/AAMAS2026', name: 'AAMAS2026' };
      await chrome.storage.local.set({ [key]: draft });
    });
    await panel.evaluate(() => {
      const readTab = YanjiPDFDocument.readTab;
      YanjiPDFDocument.readTab = async (...args) => {
        const response = await readTab(...args);
        return { ...response, data: { ...response.data, itemType:'conferencePaper', abbreviation:'AAMAS', conferenceYear:self.unknownEdition?'':'2026', conferenceCode:self.unknownEdition?'':'AAMAS2026', ...self.conferenceMetadata } };
      };
    });
    await open();
    assert.equal(await input('folder').inputValue(), '0-Confs/AAMAS/2026', 'Migrate the old automatic folder plan');
    assert.equal(await input('journal').inputValue(), 'AAMAS2026');
    assert.equal(await input('filename').inputValue(), 'Keep my filename.pdf', 'Preserve a hand-edited filename during migration');
    assert.equal(await input('folder-name').inputValue(), '2026');
    assert.equal(await input('folder-level-2').locator('option[value="0-Confs/AAMAS"]').getAttribute('disabled'), '');
    await input('folder-level-1').selectOption('0-Confs/AAMAS2026');
    await input('folder-level-1').selectOption('0-Confs/AAMAS');
    assert.equal(await input('folder').inputValue(), '0-Confs/AAMAS/2026', 'Selecting a virtual family routes to the year leaf');
    await input('folder-name').fill('2026 Notes');
    await close();
    await open();
    assert.equal(await input('folder-name').inputValue(), '2026 Notes', 'Remember custom year leaf before family folder exists');
    await input('link').check();
    await input('local').click();
    await panel.waitForFunction(() => document.querySelector('#download-status').textContent === 'PDF 已保存');
    prepared = (await worker.evaluate(() => self.prepared)).at(-1);
    assert.equal(prepared.folder, '0-Confs/AAMAS/2026 Notes');
    assert.equal(prepared.createFolder, true);
    assert.equal(prepared.metadata.conferenceCode, 'AAMAS2026');
    await close();

    await worker.evaluate(async () => {
      const key = 'pdfDownloadDraft:doi:10.0000/folder-plan';
      const draft = (await chrome.storage.local.get(key))[key];
      draft.values.folder = draft.defaultFolder = '0-Confs/AAMAS2025';
      draft.values.journal = 'AAMAS2025';
      delete draft.folderPlan;
      await chrome.storage.local.set({ [key]: draft });
    });
    await open();
    assert.equal(await input('folder').inputValue(), '0-Confs/AAMAS/2026', 'Replace a cached automatic guess from the wrong year');
    assert.equal(await input('journal').inputValue(), 'AAMAS2026', 'Do not retain a stale automatically guessed year code');
    await close();
    await worker.evaluate(async () => {
      const key = 'pdfDownloadDraft:doi:10.0000/folder-plan';
      const draft = (await chrome.storage.local.get(key))[key];
      draft.values.journal = 'My2026';
      await chrome.storage.local.set({ [key]: draft });
    });
    await open();
    assert.equal(await input('journal').inputValue(), 'My2026', 'Preserve a manually chosen abbreviation independently');
    await close();
    await panel.evaluate(() => { self.unknownEdition = true; });
    await worker.evaluate(async () => {
      Object.assign(self.info, {
        folder:null, abbreviation:'AAMAS', newFolder:undefined,
        newFolderParent:undefined, conferenceEditionFolder:undefined, legacyConferenceDefault:undefined
      });
      const key = 'pdfDownloadDraft:doi:10.0000/folder-plan';
      const draft = (await chrome.storage.local.get(key))[key];
      draft.values.folder = draft.defaultFolder = '0-Confs/AAMAS2026';
      draft.values.journal = 'AAMAS2026';
      delete draft.folderPlan;
      await chrome.storage.local.set({ [key]: draft });
    });
    await open();
    assert.equal(await input('folder').inputValue(), '__choose__', 'Unverified edition cannot reuse an old guessed default');
    assert.equal(await input('journal').inputValue(), 'AAMAS');
    await close();
    await worker.evaluate(async () => {
      Object.assign(self.info, {
        folder:'0-Confs/KDD/2026', abbreviation:'KDD2026', newFolder:undefined,
        conferenceEditionFolder:'0-Confs/KDD/2026', conferenceEditionNeedsYear:false,
        conferenceEditionSeries:{root:'0-Confs',keys:['kdd','sigkdd']},
        folders:['','0-Confs','0-Confs/KDD','0-Confs/KDD/2026','0-Confs/KDD/2025','0-Confs/【已完成】SIGKDD’25'],
        legacyConferenceDefault:undefined
      });
      const key = 'pdfDownloadDraft:doi:10.0000/folder-plan';
      const draft = (await chrome.storage.local.get(key))[key];
      draft.values.folder = draft.defaultFolder = '0-Confs/【已完成】SIGKDD’25';
      draft.values.journal = "SIGKDD'25";
      delete draft.folderPlan;
      await chrome.storage.local.set({ [key]: draft });
    });
    await open();
    assert.equal(await input('folder').inputValue(), '0-Confs/KDD/2026', 'Migrate annual folders beyond AAMAS, including aliases and completion prefixes');
    assert.equal(await input('journal').inputValue(), 'KDD2026');
    assert.equal(await input('filename').inputValue(), 'Keep my filename.pdf', 'Leave manual filenames untouched');
    await close();

    await panel.evaluate(() => { self.conferenceMetadata = { abbreviation:'ICLR', conferenceYear:'2026', conferenceCode:'ICLR2026' }; });
    await worker.evaluate(async () => {
      self.info = {
        ...self.info, folder:'0-Confs/ICLR/26', abbreviation:'ICLR26', newFolder:'0-Confs/ICLR/26',
        newFolderParent:undefined, newConferenceFolder:{root:'0-Confs',name:'ICLR',year:'26'},
        conferenceEditionFolder:'0-Confs/ICLR/26', conferenceEditionNeedsYear:false,
        conferenceEditionSeries:undefined, folders:['','0-Confs','0-Confs/ICLR','0-Confs/ICLR/25','0-Confs/ICLR/26']
      };
      const old = '0-Confs/IICLR2026';
      await chrome.storage.local.set({
        'pdfDownloadDraft:doi:10.0000/folder-plan': {
          version:1, root:self.info.root, defaultFolder:old, values:{folder:old,journal:'ICLR',keywords:'保留关键词'},
          folderPlan:{proposal:old,name:'ICLR2026'}
        }
      });
    });
    await panel.setViewportSize({width:320,height:950});
    await open();
    assert.equal(await input('conference-name').inputValue(), 'ICLR');
    assert.equal(await input('conference-year').inputValue(), '26');
    assert.equal(await input('conference-path').textContent(), '0-Confs/ICLR/26');
    assert.equal(await input('journal').inputValue(), 'ICLR26');
    assert.equal(await input('keywords').inputValue(), '保留关键词');
    assert.equal(await input('journal-label').textContent(), '会议简称');
    assert.ok(await input('folder-name').isHidden());
    assert.ok(await input('open-folder').isDisabled());
    async function checkLayout(width) {
      await panel.setViewportSize({width,height:950});
      assert.ok(await panel.evaluate(() => {
        const fields=document.querySelector('#download-conference-fields');
        const [name,year]=fields.children;
        const dialog=document.querySelector('#download-dialog');
        return !fields.hidden && name.getBoundingClientRect().y===year.getBoundingClientRect().y &&
          fields.scrollWidth<=fields.clientWidth+1 && dialog.scrollWidth<=dialog.clientWidth+1;
      }), 'Conference fields share a row without overflow at '+width+'px');
    }
    await checkLayout(320);
    await checkLayout(390);
    await close();
    await worker.evaluate(async () => {
      const key = 'pdfDownloadDraft:doi:10.0000/folder-plan';
      const draft = (await chrome.storage.local.get(key))[key];
      draft.folderPlan.name = 'ICLR Workshop2026';
      draft.values.journal = 'ICLR-OWN';
      draft.manualAbbreviation = true;
      draft.manualFilename = true;
      draft.values.filename = 'My original filename.pdf';
      await chrome.storage.local.set({[key]:draft});
    });
    await open();
    assert.equal(await input('conference-name').inputValue(), 'ICLR Workshop2026');
    assert.equal(await input('conference-path').textContent(), '0-Confs/ICLR Workshop2026/26');
    assert.equal(await input('journal').inputValue(), 'ICLR-OWN');
    assert.equal(await input('filename').inputValue(), 'My original filename.pdf');
    await close();
    await worker.evaluate(async () => {
      const key = 'pdfDownloadDraft:doi:10.0000/folder-plan';
      const draft = (await chrome.storage.local.get(key))[key];
      draft.folderPlan.name = 'ICLR2026';
      draft.values.journal = 'ICLR';
      draft.manualFilename = false;
      delete draft.manualAbbreviation;
      await chrome.storage.local.set({[key]:draft});
    });
    await open();
    const attempts=await worker.evaluate(() => self.prepared.length);
    await input('conference-name').fill('ICLR/Outside');
    await input('local').click();
    assert.equal(await worker.evaluate(() => self.prepared.length), attempts, 'Reject directory separators in conference name');
    await input('conference-name').fill('ICLR Workshop');
    assert.equal(await input('conference-path').textContent(), '0-Confs/ICLR Workshop/26');
    assert.equal(await input('journal').inputValue(), 'ICLR26', 'Editing the meeting name preserves the recognized acronym');
    await input('conference-year').fill('2');
    await input('save').click();
    await input('local').click();
    assert.equal(await worker.evaluate(() => self.prepared.length), attempts, 'Both save actions reject a one-digit year');
    await input('conference-year').fill('2027');
    assert.equal(await input('journal').inputValue(), 'ICLR27');
    assert.match(await input('filename').inputValue(), /_ICLR27_/);
    await input('filename').fill('Manual conference file.pdf');
    await input('journal').fill('ICLR-Own');
    await input('conference-year').fill('2028');
    assert.equal(await input('filename').inputValue(), 'Manual conference file.pdf');
    assert.equal(await input('journal').inputValue(), 'ICLR-Own');
    await close();
    await open();
    assert.equal(await input('conference-name').inputValue(), 'ICLR Workshop');
    assert.equal(await input('conference-year').inputValue(), '28');
    assert.equal(await input('journal').inputValue(), 'ICLR-Own');
    assert.equal(await input('filename').inputValue(), 'Manual conference file.pdf');
    await input('local').click();
    await panel.waitForFunction(() => document.querySelector('#download-status').textContent === 'PDF 已保存');
    prepared=(await worker.evaluate(() => self.prepared)).at(-1);
    assert.equal(prepared.folder, '0-Confs/ICLR Workshop/28');
    assert.equal(prepared.createFolder, true);
    assert.equal(prepared.abbreviation, 'ICLR-Own');
    await close();

    await worker.evaluate(() => {
      self.info.folders.push('0-Confs/ICLR Workshop','0-Confs/ICLR Workshop/28');
      self.info.folder='0-Confs/ICLR Workshop/28';
      delete self.info.newConferenceFolder;
      delete self.info.newFolder;
    });
    await open();
    assert.ok(await input('conference-fields').isHidden(), 'An already created draft target uses ordinary selectors');
    assert.equal(await input('folder').inputValue(), '0-Confs/ICLR Workshop/28');
    assert.ok(await input('open-folder').isEnabled());
    await close();

    await panel.evaluate(() => { self.conferenceMetadata = { abbreviation:'ICLR', conferenceYear:'', conferenceCode:'' }; });
    await worker.evaluate(async () => {
      Object.assign(self.info, {folder:null,abbreviation:'ICLR',conferenceEditionSeries:{root:'0-Confs',keys:['iclr'],code:'ICLR'},newConferenceFolder:{root:'0-Confs',name:'ICLR',year:''},conferenceEditionNeedsYear:true});
      delete self.info.conferenceEditionFolder;
      await chrome.storage.local.remove('pdfDownloadDraft:doi:10.0000/folder-plan');
    });
    await open();
    assert.equal(await input('conference-year').inputValue(), '');
    assert.ok(await input('conference-path').isHidden());
    await input('folder-level-1').selectOption('0-Confs/ICLR');
    await input('folder-level-2').selectOption('0-Confs/ICLR/25');
    assert.ok(await input('conference-fields').isHidden(), 'Blank proposed year does not stop selecting an existing edition');
    await input('local').click();
    await panel.waitForFunction(() => document.querySelector('#download-status').textContent === 'PDF 已保存');
    prepared=(await worker.evaluate(() => self.prepared)).at(-1);
    assert.equal(prepared.folder, '0-Confs/ICLR/25');
    assert.equal(prepared.abbreviation, 'ICLR25');
    assert.equal(prepared.createFolder, false);
    await close();
    console.log('PASS editable folder proposals, annual conference fields, draft migration and layout at 320/390px');
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
    if (path.dirname(root) !== path.resolve('work') || !path.basename(root).startsWith('pdf-folder-plan-')) throw Error('Unsafe cleanup');
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
