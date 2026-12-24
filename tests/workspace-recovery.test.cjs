const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {workspace}=require('./helpers/workspace.cjs');

workspace(chromium,async({panel:p,worker,select,tabs})=>{
  const field = name=>p.locator('#download-'+name);
  const ready = ()=>p.waitForFunction(()=>document.querySelector('#download-dialog').open&&!document.querySelector('#download-save').disabled);
  const editor = tabs.a.locator('#yanji-root .editor');
  const menu = tabs.a.locator('#yanji-root .menu');
  const pick = async keyboard=>tabs.a.evaluate(keyboard=>{
    const range=document.createRange();range.selectNodeContents(document.querySelector('p'));
    const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
    if (keyboard) {
      document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',shiftKey:true,bubbles:true}));
      document.body.dispatchEvent(new KeyboardEvent('keyup',{key:'Shift',bubbles:true}));
    } else document.dispatchEvent(new MouseEvent('pointerup',{bubbles:true}));
  },keyboard);
  await pick(true);
  await menu.waitFor({state:'visible'});
  await tabs.a.keyboard.press('ArrowRight');
  assert.equal(await tabs.a.evaluate(()=>document.querySelector('#yanji-root').shadowRoot.activeElement?.dataset.category),'challenge');
  await tabs.a.keyboard.press('Escape');
  await menu.waitFor({state:'hidden'});
  await pick(false);
  await menu.locator('[data-do="comment"]').click();
  await editor.getByRole('textbox').fill('撤回到编辑器的未提交批注');
  const id=await p.evaluate(()=>page.annotations[0]?.id);
  assert.ok(id);
  await editor.locator('[data-do="cancel"]').click();
  await p.evaluate(async id=>YanjiPDFDocument.sendTab(tabId,{type:'EDIT',id}),id);
  await editor.waitFor({state:'visible'});
  assert.equal(await editor.getByRole('textbox').inputValue(),'撤回到编辑器的未提交批注');
  await p.waitForTimeout(600);
  const info=()=>p.evaluate(async()=>(await YanjiPDFDocument.sendTab(tabId,{type:'CONTEXT'})).data.diagnostics);
  const before=await info();
  await editor.getByRole('textbox').press('Control+Enter');
  await editor.waitFor({state:'hidden'});
  await p.waitForFunction(()=>document.querySelector('.comment')?.textContent.includes('未提交批注'));
  assert.equal((await info()).restoreCount,before.restoreCount,'Comment-only edits must not rebuild highlights');
  await field('open').click();await ready();
  assert.equal(await field('date').inputValue(),'20261027');
  await field('keywords').fill('活动空间');
  await field('date').fill('20260229');
  assert.equal(await field('date').getAttribute('aria-invalid'),'true');
  assert.match(await field('date-hint').innerText(),/日期无效/);
  await field('date').fill('20261105');
  await field('filename').fill('手动归档.pdf');
  await field('close').click();
  await worker.evaluate(()=>{self.failInfo=true;});
  await field('open').click();
  await field('retry').waitFor({state:'visible'});
  assert.equal(await field('save').isDisabled(),true);
  assert.equal(await field('folder-levels').locator('select').count(),0);
  await worker.evaluate(()=>{self.failInfo=false;});
  await field('retry').click();await ready();
  assert.equal(await field('date').inputValue(),'20261105');
  assert.equal(await field('keywords').inputValue(),'活动空间');
  assert.match(await field('use-date').textContent(),/2026-10-27/);
  await field('use-date').click();
  assert.equal(await field('date').inputValue(),'20261027');
  assert.equal(await field('date-lock').getAttribute('aria-pressed'),'false');
  assert.equal(await field('filename').inputValue(),'手动归档.pdf');
  await field('regenerate').click();
  assert.match(await field('filename').inputValue(),/^T261027a_UC_（活动空间）/);
  await field('regenerate').click();
  assert.equal(await field('filename').inputValue(),'手动归档.pdf');
  await field('close').click();

  const issues=[];
  for(const [width,height,zoom] of [[320,700,110],[390,750,150],[320,720,200],[430,700,200],[900,220,100]]){
    await worker.evaluate(zoom=>chrome.storage.local.set({'uiZoom:panel':zoom}),zoom);
    await p.setViewportSize({width,height});await p.reload();
    await p.waitForFunction(zoom=>document.querySelector('#view-zoom').textContent===zoom+'%'&&document.querySelector('#title').textContent.includes('green space'),zoom);
    await field('open').click();await ready();
    await field('date-source').click();
    await p.waitForSelector('.date-source-detail:popover-open');
    const overflow=await p.evaluate(()=>{
      const panel=document.querySelector('#download-dialog');
      const popup=document.querySelector('.date-source-detail').getBoundingClientRect();
      const fixed = [...panel.querySelectorAll('#download-close,#download-save')].some(button=>{
        const box = button.getBoundingClientRect();
        return box.top < -1 || box.bottom > innerHeight + 1 || box.left < -1 || box.right > innerWidth + 1;
      });
      return {elements:[panel,document.querySelector('#download-fields'),...panel.querySelectorAll('fieldset,.download-date-row,.field,.dialog-actions')].filter(n=>n.clientWidth && n.scrollWidth>n.clientWidth+2).map(n=>n.id||n.className),
        fixed,popup:popup.left<0||popup.right>innerWidth+2||popup.top<0||popup.bottom>innerHeight+2};
    });
    if(overflow.elements.length||overflow.popup||overflow.fixed)issues.push({width,height,zoom,...overflow});
    await p.keyboard.press('Escape');
    assert.equal(await field('dialog').isVisible(),true);
    await field('close').click();
  }
  assert.deepEqual(issues,[],'Save controls and date source should fit the visible dialog');
  await select('c');
  assert.equal(await p.locator('.annotation').count(),0);
  console.log('PASS recovery: keyboard highlight, edit drafts, stable highlights, retry with drafts, lock and manual filename recovery, five dialog viewports');
}).catch(e=>{console.error(e);process.exitCode=1;});
