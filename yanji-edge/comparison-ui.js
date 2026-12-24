(() => {
  const Y=Yanji,C=YanjiComparisonCore,$=id=>document.getElementById('cmp-'+id);
  let state={index:{groups:[],activeId:null},group:null},busy=false,pickerSeq=0,pickerRows=[],picked=new Set(),editor=null,groupMode='create',fieldDraft=[];
  const send=async message=>{const r=await chrome.runtime.sendMessage(message);if(!r?.ok)throw Object.assign(Error(r?.error||'操作未完成，请重试。'),{code:r?.code});return r.data;};
  function node(tag,className,text){const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;}
  function message(text='',where='status',error=false){$(where).textContent=text;$(where).className='status'+(error?' error':'');}
  const icon=(name,label,action)=>{const b=node('button','icon');b.type='button';b.title=label;b.setAttribute('aria-label',label);b.innerHTML=Y.icon(name);if(action)b.onclick=action;return b;};
  function controls(){for(const id of ['group','new-group','selected','search-open','refresh','fields','current','rename','delete-group'])$(id).disabled=busy||(['refresh','fields','rename','delete-group'].includes(id)&&!state.group);$('export').hidden=!state.group;}
  function adopt(next){if (state.group?.id!==next.group?.id) $("filter").value="";state=next;const group=state.group,index=state.index||{groups:[]};$('group').replaceChildren(new Option('选择比较组',''),...index.groups.map(g=>new Option(g.name+'（'+g.count+'）',g.id)));$('group').value=group?.id||'';$('count').textContent=group?group.rows.length+' 篇文献':'';$('current').hidden=!state.context?.itemKey;$('current').title=state.context?.title||'加入当前文献';$('empty').querySelector('p').textContent=group?'从 Zotero 选取或查找文献，加入本组。':'新建比较组，或从 Zotero 选择文献。';controls();renderTable();}
  async function execute(operation,where='status'){if(busy)return;busy=true;controls();try{return await operation();}catch(error){message(error.message,where,true);}finally{busy=false;controls();}}
  async function load(groupId){const next=await send({type:'CMP_STATE',...(groupId?{groupId}:{})});adopt(next);}
  const rowSearch = new WeakMap();
  function rowText(row) {
    if (!rowSearch.has(row)) {
      const tags = (row.tags || []).map(t=>typeof t === "string" ? t : t?.tag);
      const fields = [row.title,row.doi,row.journal,row.authors,row.date,...tags,...state.group.columns.map(c=>C.value(row,c.id))];
      rowSearch.set(row,Y.searchText(fields.filter(Boolean).join(" ")));
    }
    return rowSearch.get(row);
  }
  function renderTable() {
    const group = state.group, terms = Y.searchTerms($("filter").value);
    const rows = group ? group.rows.filter(r=>!terms.length || Y.matchesTerms(rowText(r), terms)) : [];
    const columns = group ? group.columns.filter(c=>!c.hidden) : [];
    $("count").textContent = group ? (terms.length ? rows.length+" / " : "") + group.rows.length+" 篇文献" : "";
    $('head').replaceChildren();$('rows').replaceChildren();$('empty').hidden=!!group?.rows.length;$('table-wrap').hidden=!group?.rows.length;
    if(!group)return;const head=node('tr');head.append(node('th','', '文献'));for(const column of columns)head.append(node('th','',column.label));$('head').append(head);
    if(!rows.length&&group.rows.length){const tr=node('tr'),td=node('td','','没有符合筛选的文献');td.colSpan=columns.length+1;tr.append(td);$('rows').append(tr);return;}
    const body = document.createDocumentFragment();
    for (const cell of head.cells) cell.scope="col";
    for(const row of rows){
      const tr=node('tr');tr.dataset.key=row.key;const paper=node('td'),title=node('button','paper-title',row.title);title.type='button';title.onclick=()=>openItem(row.key);paper.append(title);
      const meta=[Array.isArray(row.authors)?row.authors.join('、'):row.authors,row.date,row.journal].filter(Boolean);paper.append(node('p','paper-meta',meta.join('，')));
      if(row.doi)paper.append(node('p','paper-meta','DOI '+row.doi));const bottom=node('div','paper-bottom'),tags=(row.tags||[]).map(t=>typeof t==='string'?t:t.tag).filter(t=>t?.startsWith('#'));bottom.append(node('span','paper-tag',tags.join(' ')));const remove=icon('trash','移出当前比较组',()=>removeRow(row));remove.classList.add('paper-remove','danger');bottom.append(remove);paper.append(bottom);tr.append(paper);
      for(const column of columns){const td=node('td'),value=C.value(row,column.id),manual=Object.hasOwn(row.overrides||{},column.id),text=node('button','comparison-cell-value'+(!value?' empty':''),value||(manual?'空白':'补写'));text.type='button';text.dataset.field=column.id;text.setAttribute('aria-label','编辑 '+row.title+' 的'+column.label);text.title=value||'填写'+column.label;text.onclick=()=>editCell(row,column);td.append(text);const tools=node('div','comparison-cell-meta');if(manual)tools.append(node('span','override-label','已补写'));const sources=row.cells?.[column.id]?.sources||[];if(sources.length){const source=node('button','source-button',sources.length===1?'来源':'来源 '+sources.length);source.type='button';source.title=sources.map(s=>s.heading).join('；');source.onclick=()=>editCell(row,column);tools.append(source);}if(manual){const reset=icon('refresh','恢复笔记来源',()=>resetCell(row,column));tools.append(reset);}td.append(tools);tr.append(td);}
      body.append(tr);
    }
    $("rows").append(body);
  }

  // Keep the document column visible while moving between comparable fields.
  $("rows").addEventListener("keydown",event=>{
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    const cell = event.target.closest("td"), row = cell?.parentElement;
    if (!row || !event.target.matches(".paper-title,.comparison-cell-value")) return;
    let r = row.sectionRowIndex, c = cell.cellIndex;
    switch (event.key) {
      case "ArrowLeft": c--; break;
      case "ArrowRight": c++; break;
      case "ArrowUp": r--; break;
      case "ArrowDown": r++; break;
      case "Home": c = 0; break;
      case "End": c = row.cells.length-1; break;
      default: return;
    }
    const target = $("rows").rows[r]?.cells[c]?.querySelector(".paper-title,.comparison-cell-value");
    if (!target) return;
    event.preventDefault();
    target.focus({preventScroll:true});
    if (!c) $("table-wrap").scrollLeft = 0;
    target.scrollIntoView({block:"nearest",inline:"nearest"});
  });
  $("cell-dialog").addEventListener("close",()=>{
    if (!editor || editor.groupId !== state.group?.id) return;
    const row = [...$("rows").rows].find(r=>r.dataset.key===editor.itemKey);
    const target = row && [...row.querySelectorAll("[data-field]")].find(n=>n.dataset.field===editor.field);
    (target || $("filter")).focus({preventScroll:true});
    editor = null;
  });
  async function openItem(key){try{await send({type:'CMP_OPEN_ITEM',key});}catch(error){message(error.message,'status',true);}}
  async function openNote(key){try{await send({type:'CMP_OPEN_NOTE',key});}catch(error){message(error.message,'cell-status',true);}}
  async function ensureGroup(){if(!state.group)adopt(await send({type:'CMP_GROUP_CREATE',name:'文献比较'}));return state.group.id;}
  async function removeRow(row){if(!confirm('移出“'+row.title+'”并清除该行补写内容？'))return;await execute(async()=>{adopt(await send({type:'CMP_REMOVE',groupId:state.group.id,itemKey:row.key}));message('已移出比较组。');});}
  function groupDialog(mode){groupMode=mode;$('group-dialog-title').textContent=mode==='create'?'新建比较组':'重命名比较组';$('group-name').value=mode==='create'?'':state.group?.name||'';message('','group-status');$('group-dialog').showModal();$('group-name').focus();}
  $('new-group').onclick=()=>groupDialog('create');$('rename').onclick=()=>groupDialog('rename');
  $('group-form').onsubmit=async event=>{event.preventDefault();const name=$('group-name').value.trim();if(!name)return;await execute(async()=>{adopt(await send({type:groupMode==='create'?'CMP_GROUP_CREATE':'CMP_GROUP_RENAME',groupId:state.group?.id,name}));$('group-dialog').close();message('');},'group-status');};
  $('delete-group').onclick=async()=>{if(!state.group||!confirm('删除“'+state.group.name+'”及本组补写内容？'))return;await execute(async()=>{adopt(await send({type:'CMP_GROUP_DELETE',groupId:state.group.id}));message('比较组已删除。');});};
  $('group').onchange=()=>execute(()=>load($('group').value));$("filter").oninput=event=>{if (!event.isComposing) renderTable();};
  function pickedCount(){$('picked-count').textContent=picked.size?'已选 '+picked.size+' 篇':'';$('add').disabled=!picked.size;$('check-all').checked=pickerRows.some(r=>!state.group?.rows.some(a=>a.key===r.key))&&pickerRows.filter(r=>!state.group?.rows.some(a=>a.key===r.key)).every(r=>picked.has(r.key));}
  function renderPicker(){
    $('picker-results').replaceChildren();for(const row of pickerRows){const exists=state.group?.rows.some(r=>r.key===row.key),label=node('label','picker-result'+(exists?' already':'')),check=node('input');check.type='checkbox';check.value=row.key;check.checked=picked.has(row.key);check.disabled=!!exists;check.onchange=()=>{if(check.checked)picked.add(row.key);else picked.delete(row.key);pickedCount();};const text=node('span');text.append(node('strong','',row.title));text.append(node('small','',[Array.isArray(row.authors)?row.authors.join('、'):row.authors,row.date,row.journal,exists?'已加入':''].filter(Boolean).join('，')));label.append(check,text);$('picker-results').append(label);}pickedCount();
  }
  async function queryPicker(type){const own=++pickerSeq;message(type==='CMP_SELECTED'?'读取 Zotero 所选文献…':'查找文献…','picker-status');$('query-button').disabled=true;$('add').disabled=true;try{const result=await send({type,...(type==='CMP_SEARCH'?{query:$('query').value.trim()}:{})});if(own!==pickerSeq||!$('picker-dialog').open)return;pickerRows=result.items;picked=new Set(type==='CMP_SELECTED'?pickerRows.filter(r=>!state.group?.rows.some(a=>a.key===r.key)).map(r=>r.key):[]);renderPicker();message(!pickerRows.length?(type==='CMP_SELECTED'?'请先在 Zotero 选择文献。':'没有找到符合条件的文献。'):'','picker-status');}catch(error){if(own===pickerSeq)message(error.message,'picker-status',true);}finally{if(own===pickerSeq)$('query-button').disabled=false;}}
  function showPicker(selected){pickerSeq++;pickerRows=[];picked.clear();$('query').value='';$('picker-results').replaceChildren();pickedCount();message('','picker-status');$('picker-dialog').showModal();if(selected)queryPicker('CMP_SELECTED');else $('query').focus();}
  $('selected').onclick=()=>showPicker(true);$('search-open').onclick=()=>showPicker(false);$('picker-search').onsubmit=e=>{e.preventDefault();if($('query').value.trim())queryPicker('CMP_SEARCH');};$('picker-dialog').onclose=()=>{pickerSeq++;};
  $('check-all').onchange=()=>{picked=new Set($('check-all').checked?pickerRows.filter(r=>!state.group?.rows.some(a=>a.key===r.key)).map(r=>r.key):[]);renderPicker();};
  $('add').onclick=async()=>{if(!picked.size)return;await execute(async()=>{const groupId=await ensureGroup();adopt(await send({type:'CMP_ADD',groupId,keys:[...picked]}));$('picker-dialog').close();message('已加入比较组。');},'picker-status');};
  $('current').onclick=()=>execute(async()=>{const key=state.context?.itemKey;if(!key)return;const groupId=await ensureGroup();adopt(await send({type:'CMP_ADD',groupId,keys:[key]}));message('已加入当前文献。');});
  $('refresh').innerHTML=Y.icon('refresh');$('rename').innerHTML='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 4 5 5M4 20l5-1L20 8a2 2 0 0 0-4-4L5 15Z"/></svg>';$('delete-group').innerHTML=Y.icon('trash');$('refresh').onclick=()=>execute(async()=>{adopt(await send({type:'CMP_REFRESH',groupId:state.group.id}));message('来源已刷新，补写内容已保留。');});
  function editCell(row,column){editor={groupId:state.group.id,itemKey:row.key,field:column.id};$('cell-label').textContent=column.label;$('cell-paper').textContent=row.title;$('cell-value').value=C.value(row,column.id);$('cell-reset').hidden=!Object.hasOwn(row.overrides||{},column.id);$('cell-sources').replaceChildren();for(const source of row.cells?.[column.id]?.sources||[]){const b=node('button','source-button',source.heading||'打开来源笔记');b.type='button';b.title='打开来源笔记';b.onclick=()=>openNote(source.noteKey);$('cell-sources').append(b);}message('','cell-status');$('cell-dialog').showModal();$('cell-value').focus();}
  async function resetCell(row,column){if(!confirm('恢复“'+column.label+'”的笔记来源内容，清除本格补写？'))return;await execute(async()=>{adopt(await send({type:'CMP_CELL_RESET',groupId:state.group.id,itemKey:row.key,field:column.id}));message('已恢复来源内容。');});}
  $('cell-save').onclick=()=>execute(async()=>{if(!editor)return;adopt(await send({type:'CMP_CELL_SAVE',...editor,value:$('cell-value').value}));$('cell-dialog').close();message('补写已保存。');},'cell-status');
  $('cell-value').onkeydown=event=>{if(!event.isComposing&&event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();$('cell-save').click();}};
  $('cell-reset').onclick=()=>execute(async()=>{if(!editor)return;adopt(await send({type:'CMP_CELL_RESET',...editor}));$('cell-dialog').close();message('已恢复来源内容。');},'cell-status');
  function renderFields(){$('field-list').replaceChildren();for(const field of fieldDraft){const label=node('label','field-choice'),check=node('input');check.type='checkbox';check.checked=!field.hidden;check.setAttribute('aria-label','显示比较字段 '+field.label);check.onchange=()=>{field.hidden=!check.checked;};const text=node('input');text.type='text';text.maxLength=80;text.value=field.label;text.setAttribute('aria-label','比较字段名称');text.oninput=()=>{field.label=text.value;check.setAttribute('aria-label','显示比较字段 '+text.value);};label.append(check,text);$('field-list').append(label);}}
  function addField(name){name=name.trim();if(!name)return;if(fieldDraft.some(c=>c.label.trim()===name)){message('已有同名字段。','fields-status',true);return;}if(fieldDraft.length>=16){message('最多保留 16 项比较字段。','fields-status',true);return;}fieldDraft.push({id:crypto.randomUUID(),label:name,aliases:[name]});$('new-field').value='';message('','fields-status');renderFields();}
  $('fields').onclick=()=>{if(!state.group)return;fieldDraft=structuredClone(state.group.columns);renderFields();$('new-field').value='';message('','fields-status');$('heading-list').replaceChildren();const names=[...new Set(state.group.rows.flatMap(r=>(r.unmappedHeadings||[]).map(h=>h.heading)))].filter(Boolean).filter(name=>!fieldDraft.some(c=>c.label===name));$('heading-suggestions').hidden=!names.length;for(const name of names){const b=node('button','',name);b.type='button';b.onclick=()=>addField(name);$('heading-list').append(b);}$('fields-dialog').showModal();};
  $('add-field').onclick=()=>addField($('new-field').value);$('new-field').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addField($('new-field').value);}};
  $('fields-save').onclick=()=>execute(async()=>{if(!fieldDraft.some(c=>!c.hidden)){message('至少显示一个比较字段。','fields-status',true);return;}if(fieldDraft.some(c=>!c.label.trim())){message('请填写字段名称。','fields-status',true);return;}adopt(await send({type:'CMP_COLUMNS',groupId:state.group.id,columns:fieldDraft.map(c=>({...c,label:c.label.trim()}))}));$('fields-dialog').close();message('比较字段已保存。');},'fields-status');
  document.querySelectorAll('[data-close]').forEach(button=>{button.innerHTML=Y.icon('close');button.onclick=()=>document.getElementById(button.dataset.close).close();});
  document.querySelectorAll('[data-export]').forEach(button=>button.onclick=()=>execute(async()=>{const result=await send({type:'CMP_EXPORT',groupId:state.group.id,format:button.dataset.export});const text=button.dataset.export==='csv'&&!result.text.startsWith('\ufeff')?'\ufeff'+result.text:result.text,url=URL.createObjectURL(new Blob([text],{type:result.mime})),a=node('a');a.href=url;a.download=result.filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);$('export').open=false;message('已导出本组比较表。');}));
  document.addEventListener('click',event=>{if(!$('export').contains(event.target))$('export').open=false;});
  addEventListener('focus',()=>{if(!busy&&!document.querySelector('dialog[open]'))execute(()=>load(state.group?.id));});
  execute(()=>load());
})();
