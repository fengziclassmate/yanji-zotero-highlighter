var YanjiPDFReader = (() => {
  const {setTimeout,clearTimeout}=ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");
  // The Windows helper has separate 90s toolbar, 30s dialog and 35s output waits.
  const saveTimeoutMs = 180000;
  let rootURI;
  const active = new Map();
  function cancelled(state){if(state.cancelled)throw state.reason;}
  async function run({token,temporaryName,url},state){
    const base=Zotero.getTempDirectory().path,work=PathUtils.join(base,"研迹阅读器",token),staging=PathUtils.join(base,"研迹临时",token);
    const request=PathUtils.join(work,"request.json"),result=PathUtils.join(work,"result.json"),output=PathUtils.join(staging,temporaryName);
    try{
      state.phase='component';
      const {NetUtil}=ChromeUtils.importESModule("resource://gre/modules/NetUtil.sys.mjs");
      let componentTimer;
      const scriptText=await new Promise((resolve,reject)=>{
        componentTimer=setTimeout(()=>{state.cancel(Object.assign(Error('读取 PDF 保存组件超时，请重新打开保存窗口后重试。'),{code:'SAVE_TIMEOUT'}));reject(state.reason);},8000);
        state.channel=NetUtil.asyncFetch({uri:rootURI+"reader-save.ps1",loadUsingSystemPrincipal:true},(stream,status)=>{
          clearTimeout(componentTimer);
          if(state.cancelled){reject(state.reason);return;}
          if(status!==0){reject(Error('无法读取阅读器保存组件（'+status+'）'));return;}
          try{resolve(NetUtil.readInputStreamToString(stream,stream.available(),{charset:'UTF-8'}));}catch(error){reject(error);}
        });
      }).finally(()=>clearTimeout(componentTimer));
      cancelled(state);state.phase='prepare';
      await IOUtils.makeDirectory(work,{createAncestors:true,ignoreExisting:true});
      await IOUtils.makeDirectory(staging,{createAncestors:true,ignoreExisting:true});
      const script=PathUtils.join(base,'研迹阅读器','reader-save.ps1');await IOUtils.writeUTF8(script,'\uFEFF'+scriptText);
      await IOUtils.writeUTF8(request,JSON.stringify({url,outputPath:output,resultPath:result}));
      cancelled(state);state.phase='reader';
      const {Subprocess}=ChromeUtils.importESModule('resource://gre/modules/Subprocess.sys.mjs');
      state.process=await Subprocess.call({command:PathUtils.join(Services.env.get('SystemRoot'),'System32','WindowsPowerShell','v1.0','powershell.exe'),arguments:['-NoLogo','-NoProfile','-NonInteractive','-WindowStyle','Hidden','-ExecutionPolicy','Bypass','-File',script,'-RequestPath',request],stderr:'pipe'});
      if(state.cancelled){await state.process.kill();throw state.reason;}
      const streams=Promise.all([state.process.stdout.readString(),state.process.stderr.readString()]);
      const exit=await state.process.wait();const [,stderr]=await streams;cancelled(state);state.phase='result';
      if(!await IOUtils.exists(result))throw Error('阅读器保存未完成：'+(stderr.trim().slice(0,300)||'未返回保存结果'));
      const response=await IOUtils.readJSON(result);if(!response.ok||exit.exitCode!==0)throw Error(response.error||'阅读器保存失败。');
      cancelled(state);return output;
    }finally{
      await IOUtils.remove(request,{ignoreAbsent:true});await IOUtils.remove(result,{ignoreAbsent:true});await IOUtils.remove(work,{ignoreAbsent:true});
    }
  }
  function save(args){
    if(!Zotero.isWin)return Promise.reject(Error('自动调用 Edge 阅读器目前需要 Windows。'));
    if(!/^[A-Za-z0-9]{32}$/.test(args.token)||typeof args.temporaryName!=='string'||/[\\/]/.test(args.temporaryName))return Promise.reject(Error('PDF 保存任务无效。'));
    if(!URL.canParse(args.url)||!/^https?:$/.test(new URL(args.url).protocol)||new URL(args.url).username||new URL(args.url).password)return Promise.reject(Error('PDF 地址无效。'));
    if(active.has(args.token))return active.get(args.token).task;
    const state={phase:'start',startedAt:Date.now(),cancelled:false},reason=()=>Object.assign(Error('阅读器保存超时，请确认 PDF 已显示后重新打开保存窗口重试。'),{code:'SAVE_TIMEOUT'});
    let timer;
    const deadline=new Promise((resolve,reject)=>{state.cancel=error=>{if(state.cancelled)return;state.cancelled=true;state.reason=error;try{state.channel?.cancel?.(0x804b0002);}catch(channelError){Zotero.logError(channelError);}if(state.process)Promise.resolve(state.process.kill()).catch(error=>Zotero.logError(error));reject(error);};timer=setTimeout(()=>state.cancel(reason()),saveTimeoutMs);});
    state.task=Promise.race([run(args,state),deadline]).finally(()=>{clearTimeout(timer);active.delete(args.token);});
    active.set(args.token,state);return state.task;
  }
  return{save,isActive:token=>active.has(token),status:()=>[...active].map(([token,state])=>({token,phase:state.phase,startedAt:state.startedAt})),start(uri){rootURI=uri},stop(){for(const state of active.values())state.cancel(Object.assign(Error('PDF 保存组件已重新加载，请重试。'),{code:'SAVE_CANCELLED'}));active.clear();}};
})();
