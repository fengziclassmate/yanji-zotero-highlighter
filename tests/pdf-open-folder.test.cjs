const assert = require('node:assert/strict');
const fs = require('node:fs');
const { win32: path } = require('node:path');
const vm = require('node:vm');

(async () => {
  const root = 'D:\\文献库';
  const selected = 'Confs\\A & B';
  const target = path.join(root, selected);
  const folderInfo = {type:'directory', isSymlink:false};
  const nodes = new Map([
    [root, folderInfo],
    [path.join(root, 'Confs'), folderInfo],
    [target, folderInfo],
    [path.join(root, 'Confs', '论文.pdf'), {type:'regular', isSymlink:false}],
    [path.join(root, '外部链接'), {type:'directory', isSymlink:true}],
    [path.join(root, '外部链接', '别处'), folderInfo]
  ]);
  let configuredRoot = root;
  let beforeStat, launchFailure, creates = 0;
  const launches = [];
  class LocalRoot {
    async _authenticateWriteRequest(request) {
      return request.headers.get('Zotero-API-Key') === 'test-authorization' ? null : [401, 'text/plain', 'Unauthorized'];
    }
  }
  const Zotero = {
    isWin: true,
    File: {pathToFile: file => ({launch: () => {
      if (launchFailure) throw launchFailure;
      launches.push(file);
    }})},
    Prefs: {get: key => key.endsWith('.root') ? configuredRoot : undefined},
    Server: {Endpoints:{}, LocalAPI:{Root:LocalRoot, getServerID:() => 'test-library'}},
    logError: () => {}
  };
  const IOUtils = {
    stat: async file => {
      beforeStat?.(file);
      if (!nodes.has(file)) throw Object.assign(Error('Missing fixture folder'), {name:'NotFoundError'});
      return nodes.get(file);
    },
    getChildren: async file => [...nodes.keys()].filter(node => path.dirname(node) === file),
    makeDirectory: async () => { creates++; }
  };
  const scope = {Zotero, IOUtils, PathUtils:{join:path.join, parent:path.dirname, filename:path.basename, isAbsolute:path.isAbsolute}, Headers, URLSearchParams};
  vm.createContext(scope);
  vm.runInContext(fs.readFileSync('zotero/pdf-files.js','utf8'), scope);
  scope.YanjiPDFFiles.start();
  const endpoint = new Zotero.Server.Endpoints['/yanji/pdf/files']();
  const headers = {
    origin: 'chrome-extension://yanji',
    'zotero-allowed-request': 'true',
    'zotero-server-id': 'test-library',
    'zotero-api-key': 'test-authorization'
  };
  const send = (data, override = {}) => endpoint.init({headers:{...headers, ...override},data});
  const open = (folder, rootSnapshot = root, override = {}) => send({action:'open-folder',folder,root:rootSnapshot}, override);

  const info = await send({action:'info'});
  assert.equal(info[0], 200);
  assert.equal(JSON.parse(info[2]).openFolder, true);

  let response = await open(selected);
  assert.equal(response[0], 200);
  assert.deepEqual(JSON.parse(response[2]), {opened:true});
  assert.deepEqual(launches, [target], 'Launch the selected child, including valid non-ASCII and shell-like characters, as one native path');
  response = await send({action:'open-folder',folder:''});
  assert.equal(response[0], 200, 'Empty selection path identifies the existing configured root');
  assert.deepEqual(launches, [target, root]);

  assert.equal((await open(selected, root, {'zotero-api-key':'not-authorized'}))[0], 401);
  assert.equal((await open(selected, root, {origin:'https://website.test'}))[0], 403);
  assert.equal((await open(selected, root, {'zotero-server-id':'other-library'}))[0], 409);
  for (const invalid of [undefined, {}, 'C:\\Other', '..\\Other', 'Confs\\.. \\Other', 'Confs\\论文.pdf', '外部链接\\别处']) {
    assert.equal((await open(invalid))[0], 400, 'Reject invalid, out-of-library, or nonordinary folder');
  }
  response = await open('Confs\\将创建');
  assert.equal(response[0], 400);
  assert.match(JSON.parse(response[2]).error, /所选文件夹不存在/);
  assert.equal(creates, 0, 'The action never creates the proposed folder');

  response = await open(selected, 'D:\\旧文献库');
  assert.equal(response[0], 400);
  assert.match(JSON.parse(response[2]).error, /根目录已改变/);
  beforeStat = () => { configuredRoot = 'D:\\新的文献库'; };
  response = await open(selected);
  assert.equal(response[0], 400);
  assert.match(JSON.parse(response[2]).error, /根目录已改变/);
  beforeStat = undefined;
  configuredRoot = root;
  nodes.set(root, {type:'directory', isSymlink:true});
  assert.equal((await open(''))[0], 400, 'A linked root is not an ordinary folder');
  nodes.set(root, folderInfo);
  configuredRoot = '';
  response = await send({action:'open-folder',folder:selected});
  assert.equal(response[0], 400);
  assert.match(JSON.parse(response[2]).error, /先选择文献库根目录/);
  assert.deepEqual(launches, [target, root], 'No invalid or unauthorized request invokes the system file manager');

  configuredRoot = root;
  launchFailure = Error('File manager denied opening');
  response = await open(selected);
  assert.equal(response[0], 400);
  assert.match(JSON.parse(response[2]).error, /File manager denied opening/);
  scope.YanjiPDFFiles.stop();
  console.log('PASS authorized native directory open, selected and root paths, invalid-path and root-change guards, no creation, and launch failure');
})().catch(error => { console.error(error); process.exitCode = 1; });
