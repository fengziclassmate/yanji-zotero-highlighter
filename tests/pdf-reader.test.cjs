const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
const written=new Map(),calls=[],removed=[];let response={ok:true},exitCode=0;
const proc={stdout:{readString:async()=>''},stderr:{readString:async()=>''},wait:async()=>{const request=JSON.parse([...written.entries()].find(([p])=>p.endsWith('request.json'))[1]);written.set(request.resultPath,JSON.stringify(response));return{exitCode}},kill:()=>{throw Error('Unexpected kill')}};
const token='a'.repeat(32),scope={Zotero:{isWin:true,getTempDirectory:()=>({path:'/tmp'}),File:{getContentsAsync:async()=> '# trusted bundled script'},Prefs:{},Utilities:{}},Services:{env:{get:()=> 'C:\\Windows'}},PathUtils:{join:path.join},IOUtils:{exists:async p=>written.has(p),makeDirectory:async()=>{},writeUTF8:async(p,s)=>written.set(p,s),readJSON:async p=>JSON.parse(written.get(p)),remove:async p=>removed.push(p)},ChromeUtils:{importESModule:uri=>uri.includes('Timer')?{setTimeout,clearTimeout}:uri.includes('NetUtil')?{NetUtil:{asyncFetch:(options,callback)=>{assert.ok(options.uri.startsWith('jar:file:///plugin.xpi!/'));assert.equal(options.loadUsingSystemPrincipal,true);callback({available:()=>10},0)},readInputStreamToString:()=> '# trusted bundled script'}}:{Subprocess:{call:async options=>{calls.push(options);return proc}}}},setTimeout,clearTimeout,URL};
vm.runInNewContext(fs.readFileSync('zotero/pdf-reader.js','utf8'),scope);scope.YanjiPDFReader.start('jar:file:///plugin.xpi!/');
const output=await scope.YanjiPDFReader.save({token,temporaryName:'T_2026_TEST_（）Paper.pdf',url:'https://example.test/article.pdf'});
assert.ok(output.includes('研迹临时'));const options=calls[0];assert.ok(options.arguments.includes('Hidden'));assert.ok(options.arguments.includes('-File'));assert.equal(options.arguments.some(a=>a.includes('example.test')),false,'URLs must be data in a request file, never shell arguments');const request=[...written.entries()].find(([p])=>p.endsWith('request.json'));assert.equal(JSON.parse(request[1]).url,'https://example.test/article.pdf');assert.equal(JSON.parse(request[1]).outputPath,output);assert.ok(removed.some(p=>p.endsWith('request.json')));assert.ok(removed.some(p=>p.endsWith('result.json')));
await assert.rejects(scope.YanjiPDFReader.save({token:'../escape',temporaryName:'paper.pdf',url:'https://example.test/paper.pdf'}),/任务/);
await assert.rejects(scope.YanjiPDFReader.save({token,temporaryName:'paper.pdf',url:'file:///private'}),/地址/);
response={ok:false,error:'PDF 页面已切换，已停止保存。'};exitCode=1;await assert.rejects(scope.YanjiPDFReader.save({token,temporaryName:'paper.pdf',url:'https://example.test/paper.pdf'}),/页面已切换/);
scope.Zotero.isWin=false;await assert.rejects(scope.YanjiPDFReader.save({token,temporaryName:'paper.pdf',url:'https://example.test/paper.pdf'}),/Windows/);
await lifecycle();await processDeadline();testReaderWait();console.log('PASS reader broker uses a hidden bounded helper, checks staged reader waits, validates inputs and returns explicit automation errors');
})().catch(e=>{console.error(e);process.exitCode=1});

async function lifecycle(){
 const timers=new Map(),removed=[],writes=[];let channelCancelled=0,nextTimer=0,fetchCount=0;
 const scope={Zotero:{isWin:true,getTempDirectory:()=>({path:'/tmp'}),logError:error=>{throw error}},Services:{},PathUtils:{join:path.join},IOUtils:{remove:async p=>removed.push(p),writeUTF8:async p=>writes.push(p)},URL,ChromeUtils:{importESModule:uri=>uri.includes('Timer')?{setTimeout:(fn,ms)=>{const id=++nextTimer;timers.set(id,{fn,ms});return id},clearTimeout:id=>timers.delete(id)}:{NetUtil:{asyncFetch:()=>{fetchCount++;return{cancel:()=>channelCancelled++}}}}}};
 vm.runInNewContext(fs.readFileSync('zotero/pdf-reader.js','utf8'),scope);const R=scope.YanjiPDFReader;R.start('jar:file:///plugin.xpi!/');const args={token:'b'.repeat(32),temporaryName:'paper.pdf',url:'https://example.test/a.pdf'};
 const task=R.save(args);assert.equal(task,R.save(args),'Same task shares its promise');assert.equal(fetchCount,1);
 const check=assert.rejects(task,e=>e.code==='SAVE_TIMEOUT');[...timers.values()].find(t=>t.ms===8000).fn();await check;assert.equal(channelCancelled,1);assert.equal(R.isActive(args.token),false);assert.equal(writes.length,0,'A timed-out component must not start a late reader save');
 const next=R.save(args),cancelled=assert.rejects(next,e=>e.code==='SAVE_CANCELLED');R.stop();await cancelled;assert.equal(R.status().length,0);
}

async function processDeadline(){
 const timers=new Map(),files=new Map();let serial=0,killed=0,finish;
 const proc={stdout:{readString:async()=>''},stderr:{readString:async()=>''},wait:()=>new Promise(resolve=>finish=resolve),kill:async()=>{killed++;finish({exitCode:1});}};
 const scope={Zotero:{isWin:true,getTempDirectory:()=>({path:'/tmp'}),logError:error=>{throw error}},Services:{env:{get:()=>'/windows'}},PathUtils:{join:path.join},IOUtils:{exists:async p=>files.has(p),remove:async p=>files.delete(p),makeDirectory:async()=>{},writeUTF8:async(p,v)=>files.set(p,v)},URL,ChromeUtils:{importESModule:uri=>uri.includes('Timer')?{setTimeout:(fn,ms)=>{const id=++serial;timers.set(id,{fn,ms});return id},clearTimeout:id=>timers.delete(id)}:uri.includes('NetUtil')?{NetUtil:{asyncFetch:(args,cb)=>cb({available:()=>3},0),readInputStreamToString:()=> 'trusted script'}}:{Subprocess:{call:async()=>proc}}}};
 vm.runInNewContext(fs.readFileSync('zotero/pdf-reader.js','utf8'),scope);const R=scope.YanjiPDFReader;R.start('jar:file:///plugin.xpi!/');const token='c'.repeat(32),task=R.save({token,temporaryName:'paper.pdf',url:'https://example.test/a.pdf'});
 for(let i=0;i<20&&!finish;i++)await Promise.resolve();assert.equal(typeof finish,'function');const rejected=assert.rejects(task,e=>e.code==='SAVE_TIMEOUT');const deadline=[...timers.values()].find(t=>t.ms===180000);assert.ok(deadline,'The broker must account for slower toolbar readiness and Save As');deadline.fn();await rejected;assert.equal(killed,1);assert.equal(R.isActive(token),false);for(let i=0;i<20&&files.size;i++)await Promise.resolve();assert.equal(files.size,1,'Only the shared trusted helper script remains; per-task requests/results are removed');
}

function testReaderWait() {
 if (process.platform !== 'win32') return;
 const {execFileSync} = require('node:child_process');
 // Exercise the actual polling helper without opening Edge or invoking any real controls.
 const code = [
  "$ErrorActionPreference='Stop'",
  "$source=[IO.File]::ReadAllText((Resolve-Path 'zotero/reader-save.ps1'),[Text.Encoding]::UTF8)",
  "$parseErrors=$null",
  "$ast=[System.Management.Automation.Language.Parser]::ParseInput($source,[ref]$null,[ref]$parseErrors)",
  "if($parseErrors){throw ($parseErrors.Message -join '; ')}",
  "$wait=$ast.Find({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Wait-ReaderStep'},$true)",
  "if(!$wait){throw 'Missing reader wait helper'}",
  "$save=$ast.Find({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Invoke-ReaderSave'},$true)",
  "$stages=@($save.FindAll({param($node) $node -is [System.Management.Automation.Language.CommandAst] -and $node.GetCommandName() -eq 'Wait-ReaderStep'},$true))",
  "if($stages.Count -ne 2 -or $stages[0].CommandElements[1].Value -ne 90 -or $stages[1].CommandElements[1].Value -ne 30){throw 'Toolbar and Save As need their separate wait budgets'}",
  ". ([ScriptBlock]::Create($wait.Extent.Text))",
  "$address=$ast.Find({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Test-ReaderAddress'},$true)",
  ". ([ScriptBlock]::Create($address.Extent.Text))",
  "$wiley=[uri]'https://onlinelibrary.wiley.com/doi/pdf/10.1111/tgis.70476'",
  "if(!(Test-ReaderAddress $wiley.AbsoluteUri $wiley)){throw 'Match the exact Wiley PDF reader URL'}",
  "foreach($url in @('https://onlinelibrary.wiley.com/doi/epdf/10.1111/tgis.70476','https://onlinelibrary.wiley.com/doi/pdfdirect/10.1111/tgis.70476','https://onlinelibrary.wiley.com/doi/pdf/10.1111/tgis.70476?src=reader','https://onlinelibrary.wiley.com/doi/abs/10.1111/tgis.70476','https://onlinelibrary.wiley.com/doi/pdf/10.1111/tgis.70429','https://wiley.example/doi/pdf/10.1111/tgis.70476','https://onlinelibrary.wiley.com:8443/doi/pdf/10.1111/tgis.70476','http://onlinelibrary.wiley.com/doi/pdf/10.1111/tgis.70476')){if(Test-ReaderAddress $url $wiley){throw 'A changed Wiley reader URL was accepted'}}",
  "if(Test-ReaderAddress 'https://example.test/other.pdf' ([uri]'https://example.test/test.pdf')){throw 'Other sites keep exact address checks'}",
  "function Start-Sleep {param([int]$Milliseconds)}",
  "$script:probes=0",
  "$late=Wait-ReaderStep 30 100 { $script:probes++; if($script:probes -eq 100){return 'Save As'} }",
  "if($late -ne 'Save As' -or $probes -ne 100){throw 'A delayed Save As window must still be detected'}",
  "$ready=Wait-ReaderStep 90 200 {$script:probes++; return 'Toolbar'}",
  "if($ready -ne 'Toolbar' -or $probes -ne 101){throw 'A ready toolbar must return without waiting for the deadline'}",
  "$missing=Wait-ReaderStep 0 100 {return $null}",
  "if($null -ne $missing){throw 'A timed-out wait must return no match'}"
 ].join("\n");
 execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(code,'utf16le').toString('base64')],{windowsHide:true,timeout:10000,stdio:'pipe'});
}
