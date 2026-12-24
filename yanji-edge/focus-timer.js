(() => {
  const C=YanjiFocusCore,key="focusTimer",alarmName="yanji-focus-deadline";
  let queue=Promise.resolve();
  const serial=fn=>{const job=queue.then(fn,fn);queue=job.catch(()=>{});return job;};
  async function load(){const value=(await chrome.storage.local.get(key))[key];return value?.version===1?value:C.initial();}
  async function alarm(state){
    if(!chrome.alarms)throw Error("请重新加载研迹扩展以启用专注计时。");
    if(state.session?.status==="running")await chrome.alarms.create(alarmName,{when:state.session.deadlineAt});else await chrome.alarms.clear(alarmName);
  }
  async function notify(record,state){
    if(!record||!state.settings.notifications||!chrome.notifications||!await chrome.permissions.contains({permissions:["notifications"]}))return;
    try{await chrome.notifications.create("yanji-focus-"+record.id,{type:"basic",iconUrl:chrome.runtime.getURL("icons/128.png"),title:record.kind==="focus"?"研迹 专注完成":"研迹 休息结束",message:record.kind==="focus"?"本轮专注已结束，可以休息一下。":"休息已结束，可以开始下一轮。"});}catch(error){console.error("研迹结束提醒失败",error);}
  }
  async function operate(action,value){
    return serial(async()=>{
      const state=await load(),now=Date.now(),completed=C.reconcile(state,now);let changed=false;
      if(completed){await chrome.storage.local.set({[key]:state});await alarm(state);await notify(completed,state);}
      if(action==="settings"){state.settings=C.settings({...state.settings,...value});changed=true;}
      else if(action==="start"){if(value.settings)state.settings=C.settings({...state.settings,...value.settings});C.start(state,value,now,crypto.randomUUID());changed=true;}
      else if(action==="pause"&&!completed){C.pause(state,now);changed=true;}
      else if(action==="resume"&&!completed){C.resume(state,now);changed=true;}
      else if(action==="finish"){if(state.session&&state.session.status!=="finished"){C.end(state,now,"interrupted");changed=true;}}
      if(changed)await chrome.storage.local.set({[key]:state});
      await alarm(state);return C.snapshot(state,Date.now());
    });
  }
  const get=()=>operate("get"),start=value=>operate("start",value||{}),pause=()=>operate("pause"),resume=()=>operate("resume"),finish=()=>operate("finish"),saveSettings=value=>operate("settings",value||{});
  globalThis.YanjiFocusTimer={get,start,pause,resume,finish,saveSettings};
  chrome.alarms?.onAlarm.addListener(event=>{if(event.name===alarmName)get().catch(error=>console.error("研迹计时恢复失败",error));});
  chrome.runtime.onStartup?.addListener(()=>get().catch(error=>console.error("研迹计时启动恢复失败",error)));
  if(chrome.alarms)get().catch(error=>console.error("研迹计时初始化失败",error));
})();
