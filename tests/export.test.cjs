'use strict';
const a=require('node:assert/strict'),test=require('node:test');
const C=require('../core.js'),E=require('../export.js');
const raw={waves:'批次,发令\n甲,09:00:00\n乙,09:13:20',roster:'号码,批次\n007,甲\nB,乙\nC,甲\nD,甲\nE,甲',
  primary:'号码,过线\n\n007,09:42:10.150\nB,09:51:30.05\nC,09:38:20\nD,09:38:10.050',
  backup:'007,09:38:00.15\nC,09:41:40\nD,09:42:01',confirmed:true};
const make=(changes={},log=[])=>C.review(C.inputs({...raw,...changes}),log);
const act=(type,value='',reason='查纸记',bib='007')=>({type,bib,value,reason});
// Independent CSV reader. Check bytes and parse doubled quotes, not comma splitting.
function read(csv){
  const bytes=Buffer.from(csv);
  a.equal(bytes.subarray(0,3).toString('hex'),'efbbbf');
  const s=bytes.subarray(3).toString();
  a.ok(s.endsWith('\r\n'));a.doesNotMatch(s.replaceAll('\r\n',''),/[\r\n]/);
  const lines=s.slice(0,-2).split('\r\n').map(line=>{
    const values=[],cell=/"((?:[^"]|"")*)"(,|$)/y;
    let i=0;
    do{
      const m=cell.exec(line);a.ok(m);a.equal(m.index,i);i=cell.lastIndex;
      values.push(m[1].replaceAll('""','"'));
      if(!m[2])break;
    }while(true);
    a.equal(i,line.length);
    return values;
  });
  const keys=lines.shift();
  a.equal(new Set(keys).size,keys.length);
  return lines.map(row=>{
    a.equal(row.length,keys.length);
    return Object.fromEntries(keys.map((key,i)=>[key,row[i]]));
  });
}
test('roster order, true starts and discrete ranks, no place without verification',()=>{
  const rows=read(E.summary(make()));
  a.deepEqual(rows.map(r=>r.号码),["'007","'B","'C","'D","'E"]);
  a.ok(rows.every(r=>r.参与比较人数==='4'&&r.名单总数==='5'&&r.用途.includes('非正式')));
  a.equal(rows[0].可能名次,'1、4');a.equal(rows[4].可能名次,'');
  a.equal(rows[1].实发令,'09:13:20');a.equal(rows[1].候选枪时,'00:38:10.050');
  a.match(rows[0].风险提示,/钟点分歧/);a.match(rows[0].比较条件,/独立/);
  a.ok(Object.values(rows[0]).some(v=>v.includes('A-3 09:42:10.150')&&v.includes('B-1 09:38:00.15')));
  const off=read(E.summary(make({confirmed:false},[act('use','A-3')])));
  a.ok(off.every(r=>!r.可能名次&&r.参与比较人数==='0'&&r.核实状态.includes('未核实')));
  a.deepEqual(read(E.actions(make())),[]);
});
test('keep bad rows, physical lines and exact bib identity, never borrow an alias',()=>{
  const m=make({backup:'7,09:00:00\n,09:45:00\n007,08:00:00\n007,bad\nB,\n007,09:40:00'});
  const rows=read(E.evidence(m));
  a.equal(rows.length,10);a.equal(rows[0].源行,'3');a.equal(rows[0].处理状态,'近似号隔离');
  a.equal(rows[4].名单行,'');a.equal(rows[4].原始号码,"'7");a.equal(rows[5].原始号码,'');
  a.deepEqual(rows.slice(4,9).map(r=>r.原行问题),['名单外号码','缺少号码','早于本批发令','钟点格式异常','缺少钟点']);
  a.equal(read(E.summary(m))[0].可能名次,'');
  const used=read(E.evidence(C.review(m.base,[act('use','B-6')])));
  a.deepEqual(used.filter(r=>r.人工采纳==='是').map(r=>r.原行标识),['B-6']);
  a.ok(read(E.evidence(make({backup:raw.primary}))).every(r=>r.来源风险.includes('不能互证')));
});
test('decision history keeps source provenance, reversals and escaped reasons',()=>{
  const reason=' =1+2,"复查"';
  const m=make({},[act('use','A-3'),act('exclude','','取消','B'),act('paper','09:33:30.0'),act('reset'),act('use','B-1',reason)]);
  const h=read(E.actions(m)),s=read(E.summary(m));
  a.deepEqual(h.map(r=>r.替代或撤销的决定序号),['','','1','3','']);
  a.deepEqual(h.map(r=>r.当前有效决定),['否','是','否','否','是']);
  a.equal(h[0].出处,'主记录');a.equal(h[0].源行,'3');a.equal(h[2].过线钟点,'09:33:30.0');
  a.equal(h[4].出处,'独立备份');a.equal(h[4].说明,"'"+reason);
  a.equal(s[0].决定说明,h[4].说明);a.equal(s[0].采纳原行,'B-1');a.equal(s[1].可能名次,'');
});
test('dangerous prefixes and literal apostrophes survive a reversible text escape',()=>{
  const vals=["'test",'=1','+1','-1','@A','＠B','＝C','＋D','－E'];
  const m=make({waves:"'甲,09:00:00",roster:"007,'甲",primary:vals.map(v=>v+','+v).join('\n'),backup:''},
    [act('paper','09:00:00',"'保留")]);
  const e=read(E.evidence(m)),s=read(E.summary(m))[0];
  a.deepEqual(e.map(r=>r.原始号码),vals.map(v=>"'"+v));
  a.deepEqual(e.map(r=>r.原始过线),vals.map(v=>"'"+v));
  a.equal(s.批次,"''甲");a.equal(s.决定说明,"''保留");a.equal(s.候选枪时,'00:00:00.000');
});
test('large repeated sources stay separate, oversized cells are rejected',()=>{
  const m=make({primary:'007,09:01:00\n'.repeat(3000),backup:''});
  const row=read(E.summary(m))[0];
  a.equal(row.原行数,'3000');a.ok(Object.values(row).some(v=>v.includes('详见过线证据表')));
  const csv=E.evidence(m);a.ok(csv.length<500000);a.equal(read(csv).length,3000);
  m.base.scans[0].text='z'.repeat(32768);
  a.throws(()=>E.evidence(m),/单元格超过/);
});
function classic(Encoder){
  const vm=require('node:vm'),fs=require('node:fs'),context=vm.createContext({TextEncoder:Encoder});
  for(const file of ['ranks','export'])vm.runInContext(fs.readFileSync(require.resolve('../'+file+'.js'),'utf8'),context);
  return context.GunExport;
}
test('classic browser scripts and Node expose matching results',()=>{
  const browser=classic(TextEncoder);
  const m=make();
  for(const method of ['summary','evidence','actions'])a.equal(browser[method](m),E[method](m));
});
test('aggregate byte cap includes BOM and rejects one byte over (simulated encoder sizes)',()=>{
  const m=make({},[act('exclude')]);
  // No giant allocation. Charge two rows exactly the limit including BOM, then one byte more.
  let extra=0;
  const browser=classic(class {
    encode(line){return {length:12*1024*1024+(line.includes('序号')?-3:extra)};}
  });
  a.equal(browser.actions(m),E.actions(m));
  extra=1;
  a.throws(()=>browser.actions(m),/超过 24 MiB/);
});
test('sample labels survive data handoff and processing for all three CSV reports',()=>{
  const raw={...C.sample,primary:C.sample.primary.replaceAll('\n','\r\n')+'\r\n'};
  const m=C.decode(C.encode(C.review(C.inputs(raw),[act('use','A-2','模拟选行','104')])));
  for(const op of [E.evidence,E.actions,E.summary])a.ok(read(op(m)).every(r=>r.核实状态.includes('模拟数据')));
  a.ok(!make().base.demo);
});
