(() => {
  const C=YanjiFocusCore,$=id=>document.getElementById("focus-"+id);
  let state,contextPaper=null,working=false,tick,waitingForFinish=false;
  const send=async(type,extra={})=>{const r=await chrome.runtime.sendMessage({type,...extra});if(!r.ok)throw Error(r.error);return r.data;};
  const status=(text,error=false)=>{$("status").textContent=text;$("status").className="status"+(error?" error":"");};
  const clock=ms=>{const total=Math.ceil(Math.max(0,ms)/1000);return String(Math.floor(total/60)).padStart(2,"0")+":"+String(total%60).padStart(2,"0");};
  function paintClock(){
    if(!state)return;const session=state.session,now=Date.now();
    const left=session?.status==="running"?Math.max(0,session.deadlineAt-now):session?.status==="paused"?session.remainingMs:session?.status==="finished"?0:state.settings.focusMinutes*60000;
    $("clock").textContent=clock(left);document.title=(session?.status==="running"||session?.status==="paused"?clock(left)+" ":"")+"研迹 专注计时";
    if(session?.status==="running"&&left===0&&!waitingForFinish){waitingForFinish=true;refresh().finally(()=>{waitingForFinish=false;});}
  }
  function updateTick(){clearInterval(tick);if(document.visibilityState==="visible"&&state?.session?.status==="running")tick=setInterval(paintClock,1000);}
  function paintHistory(){
    $("today").textContent="今日完成 "+state.today.completed+" 轮，专注 "+Math.floor(state.today.activeMs/60000)+" 分钟";
    const container=$("history-items");container.replaceChildren();let day;
    const records=state.history.filter(r=>r.kind==="focus");if(!records.length){const empty=document.createElement("p");empty.className="focus-history-empty";empty.textContent="完成第一轮后，记录会保存在这里。";container.append(empty);return;}
    for(const row of records){
      if(day!==row.day){day=row.day;const heading=document.createElement("p");heading.className="focus-history-day";heading.textContent=day;container.append(heading);}
      const item=document.createElement("div");item.className="focus-history-row";const goal=document.createElement("strong");goal.textContent=row.goal||C.tasks[row.task];const outcome=document.createElement("span");outcome.className="focus-outcome"+(row.outcome==="interrupted"?" interrupted":"");outcome.textContent=(row.outcome==="completed"?"完成":"中断")+" "+Math.floor(row.activeMs/60000)+" 分钟";const paper=document.createElement("small");paper.textContent=row.paper?.title||"未绑定文献";item.append(goal,outcome,paper);container.append(item);
    }
  }
  function paint(value,fillSettings=false){
    state=value;const s=state.session,active=s&&s.status!=="finished",finished=s?.status==="finished";
    if(fillSettings){$("minutes").value=state.settings.focusMinutes;$("break-minutes").value=state.settings.breakMinutes;$("notifications").checked=state.settings.notifications;if(s){$("task").value=s.task;$("goal").value=s.kind==="focus"?s.goal:"";}}
    $("phase").textContent=!s?"准备开始":s.status==="paused"?"已暂停":finished?(s.outcome==="completed"?(s.kind==="focus"?"本轮专注已完成":"休息已结束"):"本轮已提前结束"):(s.kind==="focus"?"专注中":"休息中");
    $("running-goal").hidden=!s;$("running-goal").textContent=s?(s.kind==="break"?"休息一下":s.goal||C.tasks[s.task]):"";
    $("running-paper").hidden=!s?.paper;$("running-paper").textContent=s?.paper?.title||"";
    $("paper-choice").hidden=!!active||!contextPaper;
    $("start").hidden=active;$("start").textContent=finished?"开始下一轮":"开始专注";$("pause").hidden=s?.status!=="running";$("resume").hidden=s?.status!=="paused";$("finish").hidden=!active;$("break").hidden=!finished||s.kind!=="focus";
    for(const id of ["task","goal","minutes","break-minutes","notifications","bind-paper"])$(id).disabled=working||!!active;
    for(const id of ["start","pause","resume","finish","break"])$(id).disabled=working;
    paintClock();paintHistory();updateTick();
  }
  async function refresh(){try{paint(await send("FOCUS_GET"),!state);}catch(error){status(error.message,true);}}
  async function action(type,extra){if(working)return;working=true;status("");if(state)paint(state);try{paint(await send(type,extra),true);}catch(error){status(error.message,true);await refresh();}finally{working=false;if(state)paint(state);}}
  const settings=()=>({focusMinutes:$("minutes").valueAsNumber,breakMinutes:$("break-minutes").valueAsNumber,notifications:$("notifications").checked});
  $("config").onsubmit=e=>e.preventDefault();
  $("start").onclick=()=>{if(!$("config").reportValidity())return;action("FOCUS_START",{value:{kind:"focus",task:$("task").value,goal:$("goal").value,minutes:$("minutes").valueAsNumber,paper:$("bind-paper").checked?contextPaper:null,settings:settings()}});};
  $("pause").onclick=()=>action("FOCUS_PAUSE");$("resume").onclick=()=>action("FOCUS_RESUME");$("finish").onclick=()=>action("FOCUS_FINISH");
  $("break").onclick=()=>action("FOCUS_START",{value:{kind:"break",task:state.session.task,goal:"",minutes:state.settings.breakMinutes,paper:state.session.paper}});
  $("notifications").onchange=async()=>{if($("notifications").checked){try{const granted=await chrome.permissions.request({permissions:["notifications"]});if(!granted){$("notifications").checked=false;status("未开启桌面提醒，计时仍可正常使用。");}}catch(error){$("notifications").checked=false;status(error.message,true);}}await saveSettings();};
  async function saveSettings(){if(working||state?.session?.status==="running"||state?.session?.status==="paused"||!$("config").checkValidity())return;try{paint(await send("FOCUS_SETTINGS",{value:settings()}));}catch(error){status(error.message,true);}}
  for(const id of ["minutes","break-minutes"])$(id).onchange=saveSettings;
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==="local"&&changes.focusTimer)refresh();if(area==="session"&&changes.studyContext)readContext();});
  document.addEventListener("visibilitychange",()=>{updateTick();if(document.visibilityState==="visible")refresh();});
  async function readContext(){try{const value=await send("FOCUS_CONTEXT");contextPaper=value?.paper||null;$("context-paper").textContent=contextPaper?"绑定文献："+contextPaper.title:"";$("paper-choice").hidden=!contextPaper||!!(state?.session&&state.session.status!=="finished");}catch(error){status(error.message,true);}}
  Promise.all([refresh(),readContext()]);
})();
