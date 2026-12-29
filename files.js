(function(root){
  'use strict';
  function connect({$,on,put,el,message,load,sample,fields,read,saved}){
    const C=GunClock;
    const hints={waves:'批次,发令',roster:'号码,批次',primary:'号码,过线',backup:'号码,过线'};
    const refs={},tickets=new Map(),pending=new Set(),failed=new Set();
    let projectTicket=0,saving=null;
    const normal=s=>s.replace(/\r\n?/g,'\n');
    const same=(draft,input)=>input&&fields.every(k=>draft[k]===normal(input[k]));
    const raw=()=>Object.fromEntries(fields.map(k=>[k,refs[k].area.value]));
    function sync(){
      const {model}=read(),draft=raw(),changed=!same(draft,model?.base.raw);
      $('apply').disabled=!!(pending.size||failed.size);
      const leftovers=fields.filter(k=>draft[k]===sample[k]);
      const isDemo=leftovers.length===fields.length;
      put('draftTitle',isDemo?'模拟比赛':changed?'新输入':'正在编辑本场');
      const notices=[];
      if(isDemo)notices.push('录入真实比赛前请先清空输入框。');
      else if(leftovers.length)notices.push(leftovers.map(k=>C.names[k]).join('、')+'与模拟数据完全相同，请核对是否误用示例。');
      if(failed.size)notices.push('有文件读取失败，请重新选择、手动录入或明确略过。');
      put('draftNotice',notices.join(' '));$('draftNotice').hidden=!notices.length;
      $('replaceBox').hidden=!changed||!model;
      if(!changed||!model)$('replace').checked=false;
      put('apply',!changed?'更新核实状态':'检查并载入');
    }
    function invalidate(k){
      tickets.set(k,(tickets.get(k)||0)+1);pending.delete(k);
      refs[k].omit.hidden=true;failed.delete(k);
      return tickets.get(k);
    }
    function modified(){
      $('replace').checked=false;$('clockOK').checked=false;
      message('inputMessage','');sync();
    }
    async function readFile(file,limit){
      if(file.size>limit)throw Error('文件超过 '+(limit/1048576)+' MiB');
      const bytes=await file.arrayBuffer();
      try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
      catch{throw Error('请将文件另存为 UTF-8 纯文本');}
    }
    for(const k of fields){
      const section=el('div','','source'),label=el('label'),title=el('b',C.names[k]+(k==='backup'?'（可选）':'')),
        area=el('textarea'),file=el('input'),status=el('small');
      area.placeholder=hints[k];area.spellcheck=false;area.id=k;area.autocomplete='off';area.wrap='off';
      file.type='file';file.accept='.txt,.csv,.tsv';file.id=k+'File';file.setAttribute('aria-label','读入'+C.names[k]);
      status.id=k+'State';status.setAttribute('role','status');
      const omit=el('button','略过此文件，保留空白','text');omit.hidden=true;
      label.append(title,area);section.append(label,file,status,omit);$('sources').append(section);
      refs[k]={area,file,status,omit};
      omit.addEventListener('click',()=>{
        invalidate(k);area.value='';status.textContent='已略过';modified();
      });
      area.addEventListener('input',()=>{
        invalidate(k);file.value='';status.textContent='';modified();
      });
      file.addEventListener('change',async()=>{
        const entry=file.files[0];file.value='';
        if(!entry)return;
        const id=invalidate(k);pending.add(k);area.value='';modified();status.textContent='读取中…';
        try{
          const value=await readFile(entry,C.limits.bytes);
          if(id!==tickets.get(k)||!$('inputs').open)return;
          area.value=value;status.textContent=entry.name+' · 已读入';
        }catch(err){
          if(id===tickets.get(k)){
            failed.add(k);omit.hidden=false;
            status.textContent=entry.name+' · 未读入，'+err.message;
          }
        }finally{
          if(id===tickets.get(k)){pending.delete(k);modified();}
        }
      });
    }
    function fill(input){
      for(const k of fields){
        invalidate(k);
        const {area,file,status}=refs[k];
        area.value=input?.[k]??'';file.value='';status.textContent='';
      }
      modified();
      $('clockOK').checked=!!input?.confirmed;
    }
    function apply(){
      if(pending.size||failed.size)return;
      const {model,dirty}=read(),draft=raw(),checked=$('clockOK').checked;
      const old=model?.base.raw,keep=same(draft,old);
      if(!keep&&model&&!$('replace').checked)return message('inputMessage','请确认替换当前记录和处理历史，或先保存交接。',true);
      try{
        const next=C.review(C.inputs({...(keep?old:draft),confirmed:checked}),keep?model.actions:[]);
        load(next,!!(dirty&&keep||!keep||checked!==old.confirmed));
        close($('inputs'));
      }catch(err){message('inputMessage',err.message+'。当前比赛未更改。',true);}
    }
    on('open',()=>{fill(read().model?.base.raw);$('inputs').showModal();});
    on('sample',()=>fill(sample));on('fresh',()=>{fill(null);refs.waves.area.focus();});on('apply',apply);
    function disableWhileReading(busy){
      if(busy)$('exports').querySelector('[data-close]').focus({preventScroll:true});
      $('restore').disabled=busy;$('replaceProject').disabled=busy;
      for(const id of ['save','summary','evidenceCSV','actionsCSV'])$(id).disabled=busy||!read().model;
    }
    function prune(){
      ++projectTicket;saving=null;
      $('project').value='';$('replaceProject').checked=false;$('saved').hidden=true;
      message('exportMessage','');put('coverage','');disableWhileReading(false);
    }
    function close(dialog){
      if(dialog.id==='inputs')fill(null);
      if(dialog.id==='exports')prune();
      if(dialog.id==='report')$('details').replaceChildren();
      dialog.close();
    }
    for(const btn of document.querySelectorAll('[data-close]'))btn.addEventListener('click',()=>close(btn.closest('dialog')));
    for(const d of document.querySelectorAll('dialog'))d.addEventListener('cancel',event=>{event.preventDefault();close(d);});
    document.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&$('exports').open&&$('restore').disabled){
        event.preventDefault();close($('exports'));
      }
    });
    on('handoff',()=>{
      prune();
      const m=read().model;
      $('restoreBox').hidden=!m;
      put('coverage',m?'共 '+m.athletes.length+' 个参赛号、'+m.base.scans.length+' 行过线记录和 '+m.actions.length+' 条人工处理。':'尚无数据，可打开已有交接文件。');
      $('exports').showModal();
    });
    on('restore',()=>{
      if(read().model&&!$('replaceProject').checked)return message('exportMessage','请先确认替换当前比赛。',true);
      $('project').click();
    });
    $('project').addEventListener('change',async()=>{
      const file=$('project').files[0];$('project').value='';
      if(!file||!$('exports').open||read().model&&!$('replaceProject').checked)return;
      const id=++projectTicket;
      disableWhileReading(true);$('saved').hidden=true;message('exportMessage','正在核对记录…');
      try{
        const data=await readFile(file,24*1048576);
        if(id!==projectTicket||!$('exports').open)return;
        const next=C.decode(data);
        load(next,false);close($('exports'));
      }catch(err){
        if(id===projectTicket){
          $('replaceProject').checked=false;
          message('exportMessage',err.message+'。未替换当前比赛。',true);
        }
      }finally{if(id===projectTicket)disableWhileReading(false);}
    });
    function download(body,type,name){
      const url=URL.createObjectURL(new Blob([body],{type}));
      const link=el('a');link.href=url;link.download=name;
      try{document.body.append(link);link.click();}
      finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
    }
    for(const [id,name,make] of [['save','完整交接',C.encode],['summary','复核草单',GunExport.summary],
      ['evidenceCSV','过线原行',GunExport.evidence],['actionsCSV','处理历史',GunExport.actions]]){
      on(id,()=>{
        const {model,dirty}=read();
        if(!model)return;
        const json=id==='save';
        try{
          const body=make(model);
          if(json&&new TextEncoder().encode(body).length>24*1048576)throw Error('交接文件超过 24 MiB');
          download(body,json?'application/json':'text/csv;charset=utf-8','过线簿-'+(model.base.demo?'模拟-':'')+name+(json?'.json':'.csv'));
          if(json){saving=model;$('saved').hidden=!dirty;}
          message('exportMessage','已发起下载，请在设备上核对文件。');
        }catch(err){message('exportMessage',err.message,true);}
      });
    }
    on('saved',()=>{
      if(saving&&read().model===saving){
        saved();saving=null;$('saved').hidden=true;message('exportMessage','已确认保存。之后的更改会重新提醒。');
      }
    });
    on('clear',()=>$('deleteBox').showModal());
    on('erase',()=>{
      load(null,false);fill(null);prune();close($('deleteBox'));$('open').focus();
    });
    window.addEventListener('beforeunload',event=>{
      if(read().dirty){event.preventDefault();event.returnValue=true;}
    });
  }
  root.GunFiles={connect};
})(globalThis);
