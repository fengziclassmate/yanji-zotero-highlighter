(() => {
  const defaults={focusMinutes:25,breakMinutes:5,notifications:false};
  const tasks={reading:"阅读文献",understanding:"理解内容",notes:"记录笔记",custom:"自定义目标"};
  const duration=value=>{if(!Number.isInteger(value)||value<1||value>180)throw Error("时长须为 1–180 分钟的整数。");return value;};
  function settings(value={}){return{focusMinutes:duration(value.focusMinutes??25),breakMinutes:duration(value.breakMinutes??5),notifications:value.notifications===true};}
  function initial(){return{version:1,settings:{...defaults},session:null,history:[]};}
  function paper(value){
    if(value==null)return null;
    if(typeof value!=="object"||Array.isArray(value))throw Error("文献信息无效。");
    const result={};for(const[key,max]of Object.entries({id:4096,title:5000,doi:300,url:4000})){const v=value[key]??"";if(typeof v!=="string"||v.length>max)throw Error("文献信息无效。");result[key]=v;}
    if(!result.title.trim())throw Error("文献标题不能为空。");
    if(result.url&&(!URL.canParse(result.url)||!/^https?:$|^file:$/.test(new URL(result.url).protocol)))throw Error("文献地址无效。");
    return result;
  }
  function remaining(session,now){return !session?0:session.status==="running"?Math.max(0,Math.min(session.remainingMs,session.deadlineAt-now)):session.status==="paused"?session.remainingMs:0;}
  function elapsed(session,now){return !session?0:Math.min(session.durationMs,session.activeMs+(session.status==="running"?Math.max(0,Math.min(session.remainingMs,now-session.segmentAt)):0));}
  function end(state,now,outcome){
    const s=state.session;if(!s||s.status==="finished")return null;
    const endedAt=outcome==="completed"&&s.status==="running"?s.deadlineAt:now;
    const record={id:s.id,kind:s.kind,task:s.task,goal:s.goal,paper:s.paper,startedAt:s.startedAt,endedAt,outcome,activeMs:elapsed(s,endedAt),durationMs:s.durationMs};
    state.history=[record,...state.history.filter(row=>row.id!==record.id)].slice(0,100);
    state.session={...s,status:"finished",remainingMs:0,activeMs:record.activeMs,endedAt,outcome,deadlineAt:null,segmentAt:null};return record;
  }
  function reconcile(state,now){const s=state.session;return s?.status==="running"&&now>=s.deadlineAt?end(state,now,"completed"):null;}
  function start(state,value,now,id){
    reconcile(state,now);if(state.session&&state.session.status!=="finished")throw Error("已有计时正在进行，请先暂停或结束。");
    const kind=value.kind??"focus";if(!["focus","break"].includes(kind))throw Error("计时类型无效。");
    const task=value.task??"reading";if(!Object.hasOwn(tasks,task))throw Error("专注目标无效。");
    const goal=value.goal??"";if(typeof goal!=="string"||goal.length>500)throw Error("目标最多 500 个字符。");
    if(task==="custom"&&kind==="focus"&&!goal.trim())throw Error("请填写本轮目标。");
    const minutes=duration(value.minutes??state.settings[kind==="focus"?"focusMinutes":"breakMinutes"]),durationMs=minutes*60000;
    state.session={id,kind,task,goal:goal.trim(),paper:paper(value.paper),status:"running",startedAt:now,segmentAt:now,deadlineAt:now+durationMs,durationMs,remainingMs:durationMs,activeMs:0};return state.session;
  }
  function pause(state,now){reconcile(state,now);const s=state.session;if(!s||s.status!=="running")throw Error("当前没有正在进行的计时。");const left=remaining(s,now),active=elapsed(s,now);state.session={...s,status:"paused",remainingMs:left,activeMs:active,segmentAt:null,deadlineAt:null};}
  function resume(state,now){const s=state.session;if(!s||s.status!=="paused")throw Error("当前没有暂停的计时。");state.session={...s,status:"running",segmentAt:now,deadlineAt:now+s.remainingMs};}
  function localDay(time){const d=new Date(time);return[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}
  function snapshot(state,now){const history=state.history.map(r=>({...r,day:localDay(r.endedAt)})),today=history.filter(r=>r.kind==="focus"&&r.day===localDay(now));return{settings:{...state.settings},session:state.session?{...state.session,remainingMs:remaining(state.session,now),activeMs:elapsed(state.session,now)}:null,history,today:{day:localDay(now),completed:today.filter(r=>r.outcome==="completed").length,activeMs:today.reduce((sum,r)=>sum+r.activeMs,0)},now};}
  globalThis.YanjiFocusCore={defaults,tasks,duration,settings,initial,paper,remaining,elapsed,end,reconcile,start,pause,resume,snapshot,localDay};
})();
