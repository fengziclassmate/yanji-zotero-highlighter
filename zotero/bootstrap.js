var scope;
async function startup({ rootURI }) {
  await Zotero.initializationPromise;
  scope = { Zotero, Services };
  Services.scriptloader.loadSubScript(rootURI + "pdf-core.js", scope);
  Services.scriptloader.loadSubScript(rootURI + "bridge.js", scope);
  Services.scriptloader.loadSubScript(rootURI + "pdf-import-doi.js", scope);
  Services.scriptloader.loadSubScript(rootURI + "pdf-import.js", scope);
  Services.scriptloader.loadSubScript(rootURI + "pdf-reader.js", scope);
  Services.scriptloader.loadSubScript(rootURI + "pdf-files.js", scope);
  Services.scriptloader.loadSubScript(rootURI + "comparison.js", scope);
  Services.scriptloader.loadSubScript(rootURI + "item-fields.js", scope);
  Services.scriptloader.loadSubScript(rootURI + "library-tools.js", scope);
  scope.YanjiPDFImport.start();
  scope.YanjiPDFReader.start(rootURI);
  scope.YanjiPDFBridge.start();
  scope.YanjiPDFFiles.start();
  scope.YanjiLibraryTools.start();
}
function shutdown() { scope?.YanjiLibraryTools?.stop(); scope?.YanjiPDFBridge.stop(); scope?.YanjiPDFFiles.stop(); scope?.YanjiPDFReader.stop(); scope?.YanjiPDFImport.stop(); scope = null; }
function install() {}
function uninstall() {}
