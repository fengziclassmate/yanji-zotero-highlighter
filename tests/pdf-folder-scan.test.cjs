const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path").posix;
const vm = require("node:vm");

(async () => {
  const root = "/library";
  const folder = root + "/Collected";
  const names = Array.from({length: 24}, (_, index) => "T_2026_TST_Paper " + index + ".pdf");
  names.push("T_2026_XYZ_Outside sample.pdf", "Subfolder", "Shortcut", ".Hidden", "研迹临时");
  const dirs = new Map([[root, ["Collected"]], [folder, names], [folder + "/Subfolder", []]]);
  const stats = [];
  let active = 0, concurrent = 0;
  const IOUtils = {
    getChildren: async dir => {
      assert.ok(dirs.has(dir), "Do not follow a shortcut or excluded directory");
      return dirs.get(dir).map(name => path.join(dir, name));
    },
    async stat(file, options) {
      assert.equal(options.followSymlinks, false);
      stats.push(file);
      concurrent = Math.max(concurrent, ++active);
      // Complete the first PDF after the other metadata requests in its batch.
      if (file.endsWith("Paper 0.pdf")) await new Promise(resolve => setImmediate(resolve));
      await new Promise(resolve => setImmediate(resolve));
      active--;
      return {type: dirs.has(file) || !file.endsWith(".pdf") ? "directory" : "regular",
        isSymlink: file.endsWith("/Shortcut")};
    }
  };
  const Zotero = {
    Prefs: {get(key) { if (key.endsWith(".root")) return root; }},
    Libraries: {userLibraryID: 1},
    Items: {getAsync: async () => []},
    Search: class {addCondition() {} async search() {return [];}}
  };
  const scope = {IOUtils, PathUtils:{join: path.join, filename: path.basename}, Zotero};
  vm.runInNewContext(fs.readFileSync(process.env.YANJI_PDF_FILES_SOURCE || "zotero/pdf-files.js", "utf8"), scope);
  const info = await scope.YanjiPDFFiles.info({journal: "Test Journal", abbreviation: "TST"});
  assert.ok(concurrent > 1 && concurrent <= 16, "Read metadata concurrently with a bounded number of requests");
  assert.ok(!stats.some(file => /\.(?:Hidden)$|研迹临时$/.test(file)), "Skip excluded names before reading metadata");
  assert.equal(info.folder,"Collected","Retain the original directory order and first 24 PDF names for journal matching");
  assert.deepEqual([...info.folders], ["","Collected","Collected/Subfolder"]);
  console.log("PASS save folder scan: bounded concurrent stats, stable journal matching, no symlink traversal or excluded entries");
})().catch(error => {console.error(error);process.exitCode = 1;});
