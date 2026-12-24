const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

const fixtures = [
  {
    name: "ScienceDirect article-bound multimedia",
    url: "https://www.sciencedirect.com/science/article/abs/pii/S1877584522000594",
    html: '<meta name="citation_title" content="Paper"><a href="/science/article/pii/S1877584522000594/pdfft">Download PDF</a>'
      + '<a href="https://ars.els-cdn.com/content/image/1-s2.0-S1877584522000594-mmc1.docx">Download Word document</a>'
      + '<a href="/science/article/pii/S1877584522000594/mmc2?token=example">Download attachment</a>'
      + '<a href="https://ars.els-cdn.com/content/image/1-s2.0-OTHERPII-mmc1.pdf">Supplementary PDF from other paper</a>'
      + '<section class="cited-by"><a href="/science/article/pii/S1877584522000594/mmc3.zip">Supplementary material</a></section>'
      + '<nav><a href="/science/article/pii/S1877584522000594/mmc4.zip">Supplementary material</a></nav>',
    pdfs: ["https://www.sciencedirect.com/science/article/pii/S1877584522000594/pdfft"],
    files: [
      ["https://ars.els-cdn.com/content/image/1-s2.0-S1877584522000594-mmc1.docx", "1-s2.0-S1877584522000594-mmc1.docx"],
      ["https://www.sciencedirect.com/science/article/pii/S1877584522000594/mmc2?token=example", undefined]
    ]
  },
  {
    name: "Wiley same-DOI action and legacy download routes",
    url: "https://onlinelibrary.wiley.com/doi/full/10.1002/ece3.73271",
    html: '<meta name="citation_title" content="Paper"><a href="/doi/pdf/10.1002/ece3.73271">Download PDF</a>'
      + '<a href="/action/downloadSupplement?doi=10.1002%2Fece3.73271&amp;file=ece373271-sup-0002-Supinfo2.xlsx">Data S2</a>'
      + '<a href="/store/10.1002/ece3.73271/asset/supinfo/AppendixS1.pdf" title="Supporting Information">Appendix S1</a>'
      + '<a href="/doi/support/10.1002/ece3.73271/supinfo/Report.docx">Report</a>'
      + '<a href="/doi/support/10.1002/ece3.73271">Supporting Information</a>'
      + '<a href="/doi/suppl/10.1002/ece3.73270/supinfo/Other.pdf">Supporting Information</a>'
      + '<a href="/action/downloadSupplement?doi=10.1002/ece3.73271&amp;file=../Other.pdf">Supporting Information</a>'
      + '<a href="/action/downloadSupplement?doi=10.1002/ece3.73271&amp;doi=10.1002/ece3.73270&amp;file=Other.pdf">Supporting Information</a>',
    pdfs: ["https://onlinelibrary.wiley.com/doi/pdf/10.1002/ece3.73271"],
    files: [
      ["https://onlinelibrary.wiley.com/action/downloadSupplement?doi=10.1002%2Fece3.73271&file=ece373271-sup-0002-Supinfo2.xlsx", "ece373271-sup-0002-Supinfo2.xlsx"],
      ["https://onlinelibrary.wiley.com/store/10.1002/ece3.73271/asset/supinfo/AppendixS1.pdf", "AppendixS1.pdf"],
      ["https://onlinelibrary.wiley.com/doi/support/10.1002/ece3.73271/supinfo/Report.docx", "Report.docx"]
    ]
  },
  {
    name: "Springer asset with exact DOI in encoded path",
    url: "https://link.springer.com/article/10.1186/s12884-026-08791-1",
    html: '<meta name="citation_title" content="Paper"><meta name="citation_pdf_url" content="/content/pdf/10.1186/s12884-026-08791-1.pdf">'
      + '<a href="https://static-content.springer.com/esm/art%3A10.1186%2Fs12884-026-08791-1/MediaObjects/12884_2026_8791_MOESM1_ESM.zip">12884_2026_8791_MOESM1_ESM.zip</a>'
      + '<a href="https://static-content.springer.com/esm/art%3A10.1186%2Fother/MediaObjects/other.pdf">Supplementary material</a>',
    pdfs: ["https://link.springer.com/content/pdf/10.1186/s12884-026-08791-1.pdf"],
    files: [["https://static-content.springer.com/esm/art%3A10.1186%2Fs12884-026-08791-1/MediaObjects/12884_2026_8791_MOESM1_ESM.zip", "12884_2026_8791_MOESM1_ESM.zip"]]
  },
  {
    name: "Direct links in an explicit supplement section with deduplication",
    url: "https://journal.example/article",
    html: '<meta name="citation_pdf_url" content="/article.pdf"><section id="supplementary-information">'
      + '<a href="/article.pdf">Article PDF also linked here</a>'
      + '<a href="/files/补充%20数据.csv?key=sample#top">表 S1</a>'
      + '<a href="/files/补充%20数据.csv?key=sample#download">重复入口</a>'
      + '<a href="/files/methods.pdf" aria-label="Supplementary Methods">下载</a>'
      + '<a href="https://zenodo.org/records/123">Supplementary data repository</a>'
      + '<a href="/supplementary.html">Supplementary Information page</a><a href="#supplementary">Jump to supplements</a>'
      + '<a href="https://login:secret@journal.example/material.pdf">Supplementary material</a>'
      + '</section><a href="/files/model.zip" title="补充材料">下载模型</a>'
      + '<div class="references"><a href="/references/material.pdf">Supporting information</a></div>'
      + '<div class="recommended-articles"><a href="/others/material.pdf">Supplementary Information</a></div>',
    pdfs: ["https://journal.example/article.pdf"],
    files: [
      ["https://journal.example/files/%E8%A1%A5%E5%85%85%20%E6%95%B0%E6%8D%AE.csv?key=sample", "补充 数据.csv"],
      ["https://journal.example/files/methods.pdf", "methods.pdf"],
      ["https://journal.example/files/model.zip", "model.zip"]
    ]
  },
  {
    name: "Challenge screen and no fabricated downloads",
    url: "https://www.sciencedirect.com/science/article/pii/TEST-ARTICLE",
    html: "<title>Security verification</title>",
    pdfs: [],
    files: []
  }
];

(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage();
    await page.route("**/*", route => route.abort());
    for (const fixture of fixtures) {
      await page.setContent('<base href="' + fixture.url + '">' + fixture.html);
      await page.evaluate(url => Object.defineProperty(document, "URL", { value:url, configurable:true }), fixture.url);
      await page.addScriptTag({ path:path.resolve("yanji-edge/pdf-document.js") });
      const documentInfo = await page.evaluate(() => YanjiPDFDocument.describe());
      assert.deepEqual(documentInfo.sources.map(source => source.url), fixture.pdfs, fixture.name);
      assert.deepEqual(documentInfo.supplements.map(({url, filename}) => [url, filename]), fixture.files, fixture.name);
      assert.ok(documentInfo.supplements.every(supplement => supplement.label), fixture.name);
    }
    console.log("PASS supplementary material links, same article checks, PDF separation and deduplication");
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
