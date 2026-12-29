(function(){
  'use strict';
  const C=GunClock,$=id=>document.getElementById(id);
  const put=(id,t)=>{$(id).textContent=t;};
  const el=(tag,value='',cls='')=>{
    const node=document.createElement(tag);
    node.textContent=value;
    if(cls)node.className=cls;
    return node;
  };
  const message=(id,value,error=false)=>{
    put(id,value);$(id).classList.toggle('error',error);
  };
  const on=(id,f)=>$(id).addEventListener('click',f);
  const sample=C.sample;
  const fields=Object.keys(C.names);
  const state={disputed:'钟点分歧',equal:'两源一致',picked:'人工确定',excluded:'人工排除',blocked:'待查证',single:'单条或重记'};
  const actionText=d=>({use:'采纳原行 '+d.value,paper:'补录 '+d.value,exclude:'不纳入',reset:'撤回决定'})[d.type]+' · '+d.reason;
  const vary=a=>a.rank&&a.rank.first!==a.rank.last;
  const rankText=a=>a.rank?GunRanks.show(a.rank.ranges):'—';
  const size=20,perScan=6;
  let model=null,dirty=false,selected='',page=0,scanPage=0,chosen='',rows=[],reportPage=0,reportMode='';
  const active=()=>model?.index.get(selected);
  let aliases=new Map();
  function overview(){
    const all=model?.athletes||[],base=model?.base,n=model?.ranked.length||0;
    const confirmed=base?.raw.confirmed;
    const demo=base?.demo;
    $('demo').hidden=!demo;
    put('nRank',n+' / '+all.length);
    put('nDebate',all.filter(a=>a.choices.length>1).length);
    put('nShift',all.filter(vary).length);
    put('nHold',all.length-n);
    $('wavesInfo').replaceChildren();
    for(const w of base?.waves.values()||[]){
      const line=el('div','','wave'),name=el('span',w.wave+' 批发令');
      name.title=name.textContent;
      line.append(name,el('code',w.text));$('wavesInfo').append(line);
    }
    put('basis',!model?'从「录入数据」开始，或打开交接文件。':
      (confirmed?'按实际发令后的用时比较。每号独立选一个候选，绿色为可取名次，并列同名次。':'尚未核实时钟和赛程，所有排名暂停。可从「录入数据」核实。')+
      (dirty?'　有更改未保存交接。':''));
    const advice=[];
    if(base?.sameCopy)advice.push('两表全同或有效读数完全相同，不能据此互证。请查原始来源。');
    if(base?.unknown.length)advice.push(base.unknown.length+' 行未归号，请点上方「未归号」核查。');
    if(base?.collisions.length)advice.push(base.collisions.length+' 组近似号码须分别核对原件。');
    put('warning',advice.join(' '));$('warning').hidden=!advice.length;
    put('unknown','未归号 '+(base?.unknown.length||0));put('log','处理记录 '+(model?.actions.length||0));
    $('unknown').disabled=!base?.unknown.length;$('log').disabled=!model?.actions.length;
    for(const key of ['filter','query','order','clear'])$(key).disabled=!model;
  }
  function filterRows(){
    const q=$('query').value.toLowerCase().trim(),filter=$('filter').value,order=$('order').value;
    rows=(model?.athletes||[]).filter(a=>
      (filter==='all'||filter===a.state||filter==='vary'&&vary(a)||filter==='handled'&&a.decision)&&
      (!q||a.bib.toLowerCase().includes(q)||a.wave.wave.toLowerCase().includes(q)));
    if(order==='wave')rows.sort((a,b)=>a.wave.line-b.wave.line);
    if(order==='best')rows.sort((a,b)=>(a.rank?.first??Infinity)-(b.rank?.first??Infinity));
    page=Math.min(page,Math.max(0,Math.ceil(rows.length/size)-1));
  }
  function row(a){
    const btn=el('button','','record'),info=el('span'),times=el('span'),rank=el('span'),badge=el('span');
    btn.dataset.bib=a.bib;btn.setAttribute('aria-current',String(a.bib===selected));
    info.append(el('b',a.bib),el('small',a.wave.wave+' 批'));
    info.title=a.bib+' · '+a.wave.wave;
    for(const t of a.choices.slice(0,2))times.append(el('code',C.duration(t)));
    if(a.choices.length>2)times.append(el('small','另 '+(a.choices.length-2)+' 个候选'));
    if(!a.choices.length)times.append('—');
    const word=el('span',rankText(a),'rankText');rank.title=word.textContent;
    if(a.rank&&model.ranked.length<=5){
      const strip=el('span','','rankStrip');strip.setAttribute('aria-hidden','true');
      for(let i=1;i<=model.ranked.length;i++){
        const yes=a.rank.ranges.some(([lo,hi])=>lo<=i&&i<=hi);
        strip.append(el('i',i,yes?'yes':''));
      }
      rank.append(strip);
    }
    rank.append(word);badge.append(el('span',state[a.state],'pill '+a.state));
    btn.setAttribute('aria-label',info.title+'，'+state[a.state]+'，可取名次 '+word.textContent);
    btn.append(info,times,rank,badge);
    btn.addEventListener('click',()=>{
      if(selected!==a.bib){
        selected=a.bib;displaySelection();renderEditor();
      }
      if(matchMedia('(max-width:920px)').matches)$('editor').focus();
    });
    return btn;
  }
  function displaySelection(){
    for(const btn of $('rows').querySelectorAll('button'))btn.setAttribute('aria-current',String(btn.dataset.bib===selected));
  }
  function renderList(follow=false){
    filterRows();
    const ix=rows.findIndex(a=>a.bib===selected);
    if(follow&&ix!==-1)page=Math.floor(ix/size);
    const visible=rows.slice(page*size,(page+1)*size);
    if(!visible.some(a=>a.bib===selected))selected=visible[0]?.bib||'';
    $('rows').replaceChildren(...visible.map(row));
    if(!visible.length)$('rows').append(el('div',model?'没有匹配的号码':'尚未录入参赛号码','empty'));
    $('rows').scrollTop=0;
    put('page',rows.length?(page+1)+' / '+Math.ceil(rows.length/size)+' 页 · 共 '+rows.length+' 号':'0 号');
    $('prev').disabled=!page;$('next').disabled=(page+1)*size>=rows.length;
    $('unfilter').hidden=!$('query').value&&$('filter').value==='all';
    renderEditor();
  }
  function resetList(){
    $('query').value='';$('filter').value='all';$('order').value='best';
    page=0;selected='';renderList();
  }
  function renderScans(){
    const a=active(),box=$('evidence');box.replaceChildren();
    const list=a?.scans||[];
    put('evidenceCount',list.length+' 行');$('scanPager').hidden=list.length<=perScan;
    put('scanPage',(scanPage+1)+' / '+Math.ceil(list.length/perScan));
    $('scanPrev').disabled=!scanPage;$('scanNext').disabled=(scanPage+1)*perScan>=list.length;
    if(!a)return;
    if(!list.length)box.append(el('small','未找到该号码的原行。'));
    const byTime=new Map((a.rank?.candidates||[]).map(r=>[r.time,r]));
    for(const s of list.slice(scanPage*perScan,(scanPage+1)*perScan)){
      const label=el('label','','observation'),radio=el('input'),info=el('span'),result=el('span');
      radio.type='radio';radio.name='pick';radio.value=s.key;radio.disabled=!!s.issue;radio.checked=chosen===s.key;
      radio.addEventListener('change',()=>{
        chosen=s.key;$('method').value='use';methodChanged();
      });
      info.append(el('small',C.names[s.side]+' · '+s.key),el('code',s.text||'（空）'));
      const r=byTime.get(s.elapsed);
      result.append(el('small',s.issue||(r?'可取第 '+GunRanks.show([[r.low,r.high]])+' 名':'发令后用时')),el('code',C.duration(s.elapsed)));
      label.append(radio,info,result);box.append(label);
    }
  }
  function methodChanged(){
    if($('method').value!=='use'){
      chosen='';
      for(const radio of $('evidence').querySelectorAll('input'))radio.checked=false;
    }
    $('manualBox').hidden=$('method').value!=='paper';
    message('editMessage',$('method').value==='use'&&chosen?'待采纳 '+chosen+' · '+model.base.byKey.get(chosen).text:'');
  }
  function renderEditor(){
    const a=active();chosen='';scanPage=0;
    $('empty').hidden=!!a;$('panel').hidden=!a;
    for(const key of ['bib','raceInfo','decision','detailRank','risks','editMessage'])put(key,'');
    for(const key of ['paper','reason','method'])$(key).value='';
    $('manualBox').hidden=true;renderScans();
    if(!a)return;
    put('bib',a.bib);put('raceInfo','名单第 '+a.line+' 行　·　'+a.wave.wave+' 批　·　'+a.wave.text+' 发令');
    const result=$('detailRank');
    if(a.rank)result.append('可取第 ',el('b',rankText(a)),' 名',vary(a)?'　随所选记录变化':'　当前名次固定');
    else result.append(!model.base.raw.confirmed?'核实时钟与赛程后再计算名次':'暂未纳入比较');
    const cautions=[];
    if(a.collision)cautions.push('近似号码 '+aliases.get(a.bib)+'，须先核查原始号码。');
    if(a.flags.includes('同源重记'))cautions.push('同一来源有重复记录。');
    if(a.flags.includes('无效行'))cautions.push('有无效行，请查原件。');
    if(a.flags.includes('单条记录'))cautions.push('仅有一条有效记录。');
    if(cautions.length)$('risks').append(el('div',cautions.join(' '),'warn'));
    put('decision',a.decision?'当前 #'+a.history.at(-1).seq+'　'+actionText(a.decision):'尚无决定，原始记录将保留。');
    $('method').querySelector('[value=reset]').disabled=!a.decision;
    $('method').querySelector('[value=use]').disabled=!a.scans.some(s=>!s.issue);
  }
  function decide(){
    const bib=selected,type=$('method').value;
    if(!type)return message('editMessage','请先选择操作。',true);
    const value=type==='use'?chosen:type==='paper'?$('paper').value:'';
    const reason=$('reason').value;
    try{
      model=C.review(model.base,[...model.actions,{bib,type,value,reason}]);dirty=true;
      overview();renderList(true);
      const status='已记录 '+bib+' 的决定 #'+model.actions.length+'，已重算。';
      if(bib===selected)message('editMessage',status);
      else put('basis',$('basis').textContent+' '+status+'该号码已移出当前筛选。');
    }catch(err){message('editMessage',err.message,true);}
  }
  on('decide',decide);$('method').addEventListener('change',methodChanged);
  for(const key of ['filter','order','query'])$(key).addEventListener(key==='query'?'input':'change',()=>{
    page=0;renderList();
  });
  on('unfilter',resetList);on('prev',()=>{page--;renderList();});on('next',()=>{page++;renderList();});
  on('scanPrev',()=>{scanPage--;renderScans();});on('scanNext',()=>{scanPage++;renderScans();});
  on('toList',()=>($('rows').querySelector('[aria-current=true]')||$('filter')).focus());
  function details(){
    const unknown=reportMode==='unknown';
    const list=unknown?model.base.unknown:model.actions;
    const total=Math.ceil(list.length/size);
    put('reportTitle',unknown?'尚未归号的过线记录':'人工处理记录');
    put('reportIntro',unknown?'按原表顺序列出，未分配给任何人。请核对号码与原件。':'按时间倒序，序号最大的决定最新。撤回会恢复原始候选。');
    $('details').replaceChildren();
    for(let i=reportPage*size;i<Math.min(list.length,(reportPage+1)*size);i++){
      const x=unknown?list[i]:list[list.length-1-i],item=el('article');
      if(unknown)item.append(el('b',C.names[x.side]+' · '+x.key+' · '+x.issue),el('p',(x.bib||'（空号）')+'　'+(x.text||'（空时）')));
      else item.append(el('b','#'+(list.length-i)+'　'+x.bib),el('p',actionText(x)));
      $('details').append(item);
    }
    put('detailPage',(reportPage+1)+' / '+total+' 页 · '+list.length+' 条');
    $('older').disabled=!reportPage;$('newer').disabled=reportPage+1>=total;
    $('report').scrollTop=0;
  }
  for(const id of ['unknown','log'])on(id,()=>{
    reportMode=id;reportPage=0;details();$('report').showModal();
  });
  on('older',()=>{reportPage--;details();});on('newer',()=>{reportPage++;details();});
  on('how',()=>$('guide').showModal());
  function load(next,changed){
    model=next;dirty=changed;
    aliases=new Map();
    for(const group of model?.base.collisions||[]){
      const text=group.join(' / ');
      for(const id of group)aliases.set(id,text);
    }
    $('details').replaceChildren();
    overview();resetList();
  }
  GunFiles.connect({$,on,put,el,message,load,sample,fields,read:()=>({model,dirty}),saved:()=>{dirty=false;overview();}});
  load(C.review(C.inputs(sample)),false);
})();
