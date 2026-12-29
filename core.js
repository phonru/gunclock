(function(root){
  'use strict';
  const solver=typeof module==='object'&&module.exports?require('./ranks.js'):root.GunRanks;
  const limits={waveCount:500,rosterCount:10000,count:25000,bytes:2*1024*1024,actions:12000};
  const names={waves:'发令批次',roster:'参赛号码',primary:'主记录',backup:'独立备份'};
  const enc=new TextEncoder();
  const sample=Object.freeze({
    waves:'批次,发令\n甲,09:00:00\n乙,09:13:20',
    roster:'号码,批次\n104,甲\n016,乙\n231,甲\n305,乙\n007,甲\n7,乙\n090,甲',
    primary:'号码,过线\n104,09:42:10.150\n016,09:51:30.050\n231,09:38:20.000\n305,09:51:30.050\n007,09:45:05.075\n7,09:55:24\n090,08:59:00\nX9,09:53:30',
    backup:'号码,过线\n104,09:38:00.150\n016,09:51:30.050\n231,09:41:40.000\n305,09:55:21.000',
    confirmed:true
  });
  function requireValue(ok,message){if(!ok)throw Error(message);}
  function clock(text){
    if(typeof text!=='string')return null;
    const m=/^([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.(\d{1,3}))?$/.exec(text);
    return !m?null:((Number(m[1])*60+Number(m[2]))*60+Number(m[3]))*1000+Number((m[4]||'').padEnd(3,'0'));
  }
  function duration(t){
    if(!Number.isSafeInteger(t)||t<0)return '—';
    const h=Math.floor(t/3600000),m=Math.floor(t/60000)%60,s=Math.floor(t/1000)%60;
    const two=n=>String(n).padStart(2,'0');
    return (h?h+':':'')+two(m)+':'+two(s)+'.'+String(t%1000).padStart(3,'0');
  }
  function twoColumns(text,field,header,limit){
    const label=names[field];
    requireValue(typeof text==='string'&&text.length<=limits.bytes&&enc.encode(text).length<=limits.bytes,label+'最多 2 MiB');
    requireValue(!/[\p{Cs}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(text),label+'中存在无效字符');
    const rows=[];
    let first=true;
    const lines=text.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/);
    requireValue(lines.length<=limit+1000,label+'物理行过多');
    for(const [i,line] of lines.entries()){
      if(/^ *$/.test(line))continue;
      const position=label+'第 '+(i+1)+' 行';
      requireValue(!line.includes('"'),position+' 不支持引号字段，请用两列纯文本');
      const cells=line.split(/[,\t]/);
      requireValue(cells.length===2,position+' 应有两列，用逗号或制表符分隔');
      if(first&&cells[0]===header[0]&&cells[1]===header[1]){first=false;continue;}
      first=false;
      requireValue(rows.length<limit,position+' 超过记录上限 '+limit);
      requireValue(cells.every(s=>s.length<=64&&s===s.trim()&&!/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/u.test(s)),
        position+' 存在首尾空白、隐藏字符或超过 64 个字符单位的值');
      rows.push({line:i+1,position,a:cells[0],b:cells[1]});
    }
    return rows;
  }
  const bibOK=s=>/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/.test(s);
  const exact=(obj,keys)=>obj&&!Array.isArray(obj)&&typeof obj==='object'&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
  function inputs(raw){
    requireValue(exact(raw,['waves','roster','primary','backup','confirmed'])&&typeof raw.confirmed==='boolean','需要四份输入和时钟核实状态');
    const waves=new Map(),people=new Map(),scans=[],unknown=[],numeric=new Map(),byKey=new Map();
    const addAlias=bib=>{
      if(!/^\d+$/.test(bib))return;
      const k=bib.replace(/^0+(?=\d)/,'');
      if(!numeric.has(k))numeric.set(k,new Set());
      numeric.get(k).add(bib);
    };
    for(const {line,position,a,b} of twoColumns(raw.waves,'waves',['批次','发令'],limits.waveCount)){
      requireValue(a&&clock(b)!==null,position+' 需要批次和当天发令钟点 HH:MM:SS[.sss]');
      requireValue(!waves.has(a),position+' 批次重复');
      waves.set(a,{wave:a,line,text:b,start:clock(b)});
    }
    requireValue(waves.size,'请提供发令批次');
    for(const {line,position,a,b} of twoColumns(raw.roster,'roster',['号码','批次'],limits.rosterCount)){
      requireValue(bibOK(a),position+' 号码为字母或数字开头的 1–32 个字母、数字、下划线或短横线');
      requireValue(!people.has(a),position+' 号码重复，名单每人只能一行');
      requireValue(waves.has(b),position+' 找不到对应的发令批次');
      people.set(a,{bib:a,line,wave:waves.get(b),scans:[],collision:false});addAlias(a);
    }
    requireValue(people.size,'请提供参赛号码与对应批次');
    for(const side of ['primary','backup']){
      const rows=twoColumns(raw[side],side,['号码','过线'],limits.count);
      for(const {line,a:bib,b:text,position} of rows){
        requireValue(!/^\d{4}-\d\d-\d\d[ T]/.test(text),position+' 含日期，不能直接导入。请核实原始时钟与号码，勿将同源导出当作备份');
        requireValue(!['Finish Time','Time','枪时','用时','成绩'].includes(text),position+' 应为钟点，不接收累计用时表');
        const person=people.get(bib);
        const key=(side==='primary'?'A':'B')+'-'+line;
        const time=clock(text);
        const issue=!bib?'缺少号码':!person?'名单外号码':!text?'缺少钟点':time===null?'钟点格式异常':time<person.wave.start?'早于本批发令':'';
        const scan={key,bib,side,line,text,time,issue,elapsed:issue?null:time-person.wave.start};
        scans.push(scan);byKey.set(key,scan);addAlias(bib);
        if(person)person.scans.push(scan);else unknown.push(scan);
      }
    }
    const collisions=[];
    for(const set of numeric.values())if(set.size>1){
      collisions.push([...set]);
      for(const bib of set)if(people.has(bib))people.get(bib).collision=true;
    }
    const a=scans.filter(s=>s.side==='primary'),b=scans.filter(s=>s.side==='backup');
    // Reordering or adding trailing fractional zeros must not turn a copy into a second source.
    const key=s=>JSON.stringify([s.bib,s.time??s.text]);
    function sameRows(left,right){
      if(!left.length||left.length!==right.length)return false;
      const counts=new Map();
      for(const scan of left){const k=key(scan);counts.set(k,(counts.get(k)||0)+1);}
      for(const scan of right){
        const k=key(scan),count=counts.get(k);
        if(!count)return false;
        if(count===1)counts.delete(k);else counts.set(k,count-1);
      }
      return counts.size===0;
    }
    const distinct=rows=>[...new Map(rows.filter(s=>s.elapsed!==null).map(s=>[key(s),s])).values()];
    const sameCopy=sameRows(a,b)||sameRows(distinct(a),distinct(b));
    const demo=Object.keys(names).every(k=>raw[k].replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim()===sample[k]);
    return {raw:{...raw},waves,people,scans,unknown,collisions,sameCopy,byKey,demo};
  }
  function validate(base,action){
    requireValue(exact(action,['bib','type','value','reason']),'操作字段不完整或有未知字段');
    const {bib,type,value,reason}=action,p=base.people.get(bib);
    requireValue(p&&typeof value==='string'&&typeof reason==='string'&&reason.length<=160&&
      !/[\p{Cc}\p{Cs}\p{Cf}\p{Zl}\p{Zp}]/u.test(reason),'号码、操作值或说明格式异常');
    requireValue([...reason.replace(/[\s\p{Default_Ignorable_Code_Point}\u2800]/gu,'')].length>=2,'请至少写两个字符说明依据');
    if(type==='use'){
      const row=base.byKey.get(value);
      requireValue(row&&row.bib===bib&&row.elapsed!==null,'只能采纳本号码的有效原行');
    }else if(type==='paper'){
      requireValue(clock(value)!==null&&clock(value)>=p.wave.start,'补录需为同日不早于发令的有效钟点');
    }else requireValue((type==='exclude'||type==='reset')&&value==='','未知操作或有多余内容');
  }
  function review(base,actions=[]){
    requireValue(Array.isArray(actions)&&actions.length<=limits.actions,'人工处理记录超过上限');
    const decisions=new Map(),history=new Map();
    for(const [i,action] of actions.entries()){
      validate(base,action);
      if(action.type==='reset'){
        requireValue(decisions.has(action.bib),'无法撤销空决定');decisions.delete(action.bib);
      }else decisions.set(action.bib,action);
      if(!history.has(action.bib))history.set(action.bib,[]);
      history.get(action.bib).push({...action,seq:i+1});
    }
    const athletes=[],ranked=[],index=new Map();
    for(const p of base.people.values()){
      const decision=decisions.get(p.bib),valid=p.scans.filter(s=>s.elapsed!==null);
      let choices=[...new Set(valid.map(s=>s.elapsed))].sort((a,b)=>a-b);
      const flags=[];
      if(p.collision)flags.push('前导零近似号');
      if(p.scans.length>valid.length)flags.push('无效行');
      if(!valid.length)flags.push('无可用钟点');
      if(choices.length>1)flags.push('钟点分歧');
      if(valid.length>new Set(valid.map(s=>s.side)).size)flags.push('同源重记');
      if(valid.length===1)flags.push('单条记录');
      if(decision?.type==='exclude')choices=[];
      else if(decision?.type==='use')choices=[base.byKey.get(decision.value).elapsed];
      else if(decision?.type==='paper')choices=[clock(decision.value)-p.wave.start];
      else if(p.collision)choices=[];
      const state=decision?(decision.type==='exclude'?'excluded':'picked'):
        !choices.length?'blocked':choices.length>1?'disputed':
        valid.length===2&&!base.sameCopy&&valid[0].side!==valid[1].side&&p.scans.length===2?'equal':'single';
      const athlete={...p,decision,choices,flags,state,history:history.get(p.bib)||[],rank:null};
      athletes.push(athlete);index.set(p.bib,athlete);
      if(choices.length&&base.raw.confirmed)ranked.push(athlete);
    }
    const rankings=solver.solve(ranked.map(a=>a.choices));
    for(const [i,r] of rankings.entries())ranked[i].rank=r;
    return {base,athletes,ranked,index,actions:actions.map(a=>({...a})),decisions};
  }
  function encode(model){
    return JSON.stringify({format:'gunclock-1',inputs:model.base.raw,actions:model.actions});
  }
  function decode(text){
    requireValue(typeof text==='string'&&text.length<=24*1024*1024&&enc.encode(text).length<=24*1024*1024,'交接文件超过 24 MiB');
    let doc;
    try{doc=JSON.parse(text.replace(/^\uFEFF/,''));}catch{throw Error('交接文件不是有效的 JSON');}
    requireValue(exact(doc,['format','inputs','actions'])&&doc.format==='gunclock-1','交接版本不符或字段异常');
    return review(inputs(doc.inputs),doc.actions);
  }
  const api={inputs,review,encode,decode,clock,duration,limits,names,sample};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.GunClock=api;
})(globalThis);
