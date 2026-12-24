(() => {
 const focus=document.getElementById("focus-tool"),text=document.getElementById("focus-tool-text"),compare=document.getElementById("comparison-tool");let snapshot,interval;
 document.getElementById("focus-tool-icon").innerHTML=Y.icon("focus");compare.innerHTML=Y.icon("compare")+"<span>文献比较</span>";
 const display=()=>({left:screen.availLeft,top:screen.availTop,width:screen.availWidth,height:screen.availHeight});
 const paper=()=>page?{id:page.id,title:page.title,doi:page.doi||"",url:page.url}:null;
 for(const[button,tool]of[[focus,"focus"],[compare,"comparison"]])button.onclick=async()=>{try{await send({type:"STUDY_OPEN",tool,paper:paper(),display:display()});}catch(error){report("#page-status",error);}};
 function paint(){const session=snapshot?.session;let label="专注计时";if(session?.status==="running"||session?.status==="paused"){const ms=session.status==="running"?Math.max(0,session.deadlineAt-Date.now()):session.remainingMs,seconds=Math.ceil(ms/1000);label=(session.kind==="break"?"休息 ":"")+String(Math.floor(seconds/60)).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0")+(session.status==="paused"?" 暂停":"");if(ms<=0&&session.status==="running")refresh();}else if(session?.status==="finished")label=session.kind==="break"?"休息结束":"专注结束";text.textContent=label;focus.classList.toggle("study-running",session?.status==="running");focus.title=session?.paper?.title?label+"："+session.paper.title:"专注计时";}
 function cadence(){clearInterval(interval);if(document.visibilityState==="visible"&&snapshot?.session?.status==="running")interval=setInterval(paint,1000);}
 let refreshing;function refresh(){if(refreshing)return refreshing;return refreshing=send({type:"FOCUS_GET"}).then(value=>{snapshot=value;paint();cadence();}).catch(error=>{console.error("研迹专注状态",error);}).finally(()=>{refreshing=null;});}
 chrome.storage.onChanged.addListener((changes,area)=>{if(area==="local"&&changes.focusTimer)refresh();});document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")refresh();else cadence();});window.addEventListener("pagehide",()=>clearInterval(interval));refresh();
})();
