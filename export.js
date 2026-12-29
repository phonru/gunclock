(function(root){
  'use strict';
  const node=typeof module==='object'&&module.exports;
  const ranks=node?require('./ranks.js'):root.GunRanks;
  const names={primary:'主记录',backup:'独立备份'};
  const states={equal:'两源一致',single:'单一用时，待核查',disputed:'钟点分歧',blocked:'暂不纳入',picked:'人工确定',excluded:'人工排除'};
  const verbs={use:'采纳原行',paper:'纸记补录',exclude:'排除',reset:'撤销决定'};
  const maxCell=32767,maxBytes=24*1024*1024;
  const encoder=new TextEncoder();
  // Prefix each nonempty bib, dangerous text and existing apostrophes exactly once.
  // To recover any original text, remove just one leading apostrophe if present.
  const literal=(s,bib=false)=>s&&(bib||/^[\s\p{Default_Ignorable_Code_Point}\u2800]*['=+@\-＝＋＠－]/u.test(s))?"'"+s:(s??'');
  const verified=m=>m.base.demo?(m.base.raw.confirmed?'模拟数据，仅供演示':'模拟数据，未核实，禁止排名'):
    m.base.raw.confirmed===true?'已核实':'未核实，禁止排名';
  const warning=m=>m.base.sameCopy?'两表全同或有效读数完全相同，不能互证':'';
  function elapsed(ms){
    if(ms===null)return '';
    const pad=n=>String(n).padStart(2,'0');
    return pad(Math.floor(ms/3600000))+':'+pad(Math.floor(ms/60000)%60)+':'+
      pad(Math.floor(ms/1000)%60)+'.'+String(ms%1000).padStart(3,'0');
  }
  function quote(value){
    const s=String(value);
    if(s.length>maxCell)throw Error('导出单元格超过 32,767 个字符单位，请保存交接文件');
    return '"'+s.replace(/"/g,'""')+'"';
  }
  function csv(header,rows){
    const out=['\uFEFF'];
    let bytes=3;
    function push(row){
      const line=row.map(quote).join(',')+'\r\n';
      bytes+=encoder.encode(line).length;
      if(bytes>maxBytes)throw Error('导出超过 24 MiB，请保存交接文件');
      out.push(line);
    }
    push(header);
    for(const row of rows)push(row);
    return out.join('');
  }
  function list(values,format,fallback){
    let result='';
    for(const value of values){
      const part=format(value);
      if(result.length+part.length+2>maxCell)return fallback;
      result+=(result?'、':'')+part;
    }
    return result;
  }
  function* summaries(m){
    const checked=m.base.raw.confirmed===true;
    for(const p of m.athletes){
      const d=p.decision,chosen=d?.type==='use'?m.base.byKey.get(d.value):null;
      const sources=list(p.scans,s=>s.key+' '+(s.text||'（空）'),'原行过多，详见过线证据表');
      const times=list(p.choices,elapsed,'候选过多，详见过线证据表');
      yield ['赛后复核草单（非正式）',verified(m),checked?m.ranked.length:0,m.athletes.length,
        p.line,literal(p.bib,true),literal(p.wave.wave),p.wave.line,literal(p.wave.text),
        p.scans.length,sources,states[p.state],d?verbs[d.type]:'',d?p.history.at(-1).seq:'',
        chosen?.key||'',literal(chosen?.text??(d?.type==='paper'?d.value:'')),literal(d?.reason),
        p.choices.length,literal(times),checked&&p.rank?ranks.show(p.rank.ranges):'',
        '仅限当前参与者，每人独立取一个候选枪时，严格更快者人数加一，并列同名次',
        [warning(m),...p.flags,'仅按照录钟点，未计漏读和计时误差'].filter(Boolean).join('；')];
    }
  }
  function summary(m){
    return csv(['用途','核实状态','参与比较人数','名单总数','名单行','号码','批次','发令行','实发令',
      '原行数','原始过线依据（A 主记录，B 独立备份）','复核状态','人工决定','决定序号','采纳原行',
      '采纳或补录钟点','决定说明','候选枪时数','候选枪时','可能名次','比较条件','风险提示'],summaries(m));
  }
  function* scans(m){
    // Look up the athlete once per scan. Never repeat a bib's whole scan list in each row.
    for(const s of m.base.scans){
      const p=m.index.get(s.bib),d=p?.decision;
      const used=d?.type==='use'&&d.value===s.key;
      const status=used?'人工采纳':s.issue?'无效或未匹配':d?'未采纳':p?.collision?'近似号隔离':'候选，未经人工采纳';
      yield ['过线证据（非正式）',verified(m),names[s.side],s.line,s.key,literal(s.bib,true),literal(s.text),
        p?.line??'',literal(p?.wave.wave),literal(p?.wave.text),literal(elapsed(s.elapsed)),
        s.issue,p?.collision?'前导零近似号':'',warning(m),used?'是':'否',status,d?p.history.at(-1).seq:''];
    }
  }
  function evidence(m){
    return csv(['用途','核实状态','来源','源行','原行标识','原始号码','原始过线','名单行','批次','实发令',
      '原行枪时','原行问题','号码风险','来源风险','人工采纳','处理状态','当前决定序号'],scans(m));
  }
  function* history(m){
    const previous=new Map();
    for(const [i,d] of m.actions.entries()){
      const p=m.index.get(d.bib),s=d.type==='use'?m.base.byKey.get(d.value):null;
      const source=s?names[s.side]:d.type==='paper'?'纸记补录':'';
      yield ['人工复核历史（非正式）',verified(m),i+1,p.line,literal(d.bib,true),literal(p.wave.wave),
        literal(p.wave.text),verbs[d.type],previous.get(d.bib)??'',source,s?.line??'',s?.key??'',
        literal(s?.text??(d.type==='paper'?d.value:'')),literal(d.reason),
        p.decision&&p.history.at(-1).seq===i+1?'是':'否'];
      if(d.type==='reset')previous.delete(d.bib);
      else previous.set(d.bib,i+1);
    }
  }
  function actions(m){
    return csv(['用途','核实状态','序号','名单行','号码','批次','实发令','操作','替代或撤销的决定序号',
      '出处','源行','原行标识','过线钟点','说明','当前有效决定'],history(m));
  }
  const api={summary,evidence,actions};
  if(node)module.exports=api;else root.GunExport=api;
})(globalThis);
