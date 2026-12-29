'use strict';
const a=require('node:assert/strict'),test=require('node:test'),C=require('../core.js');
const source={waves:'批次,发令\n甲,09:00:00\n乙,09:13:20',
  roster:'号码,批次\n007,甲\nB,乙',primary:'号码,过线\n007,09:42:10.15\nB,09:51:30.05',backup:'',confirmed:true};
const model=(extra,actions)=>C.review(C.inputs({...source,...extra}),actions);
const action=(type,value='',bib='007')=>({type,value,bib,reason:'核实纸记'});
test('zero-based integer clock and day boundaries',()=>{
  a.equal(C.clock('00:00:00'),0);a.equal(C.clock('23:59:59.999'),86399999);
  a.equal(C.clock('00:00:00.015'),15);a.equal(C.clock('00:00:00.15'),150);
  for(const text of ['9:01:00','24:00:00','23:59:60','12:10:01.','12:10:01.0000','00:00',null])a.equal(C.clock(text),null);
  a.equal(C.duration(86399999),'23:59:59.999');a.equal(C.duration(0),'00:00.000');
});
test('later finish can have shorter gun time',()=>{
  const [a1,b]=model().athletes;
  a.equal(C.duration(a1.choices[0]),'42:10.150');a.equal(C.duration(b.choices[0]),'38:10.050');
  a.equal(a1.choices[0]-b.choices[0],240100);a.equal(a1.rank.first,2);a.equal(b.rank.first,1);
});
test('unverified input never assigns ranks, even after manual correction',()=>{
  const r=model({confirmed:false},[action('paper','09:34:59')]);
  a.equal(r.ranked.length,0);a.ok(r.athletes.every(e=>e.rank===null));
});
test('preserve source index through BOM, CR, blank records, header and TSV',()=>{
  const r=model({primary:'\uFEFF号码\t过线\r\r007\t09:00:00\rB\t09:15:00.001'});
  a.equal(r.base.scans[0].key,'A-3');a.equal(r.base.scans[1].elapsed,100001);
});
test('preserve every time issue instead of guessing missing IDs or tomorrow',()=>{
  const r=model({primary:'007,\n,09:10:00\nNO,09:12:00\nB,09:09:00\nB,wrong'});
  a.deepEqual(r.base.scans.map(s=>s.issue),['缺少钟点','缺少号码','名单外号码','早于本批发令','钟点格式异常']);
  a.equal(r.ranked.length,0);a.equal(r.base.unknown.length,2);
});
test('external zero variants isolate every numeric alias even if a row matches exactly',()=>{
  const raw={roster:'007,甲\n7,乙',primary:'007,09:42:10.15\n7,09:51:30.05\n07,09:51:29'};
  const r=model(raw);a.equal(r.ranked.length,0);a.deepEqual(r.base.collisions,[['007','7','07']]);
  a.equal(r.base.unknown.length,1);
  const b=model(raw,[action('use','A-1'),action('use','A-2','7')]);
  a.equal(b.ranked.length,2);a.equal(b.index.get('007').rank.first,2);
  a.throws(()=>model(raw,[action('use','A-3','7')]));
  a.throws(()=>model(raw,[action('use','A-1','7')]));
});
test('manual selection recalculates others, paper replaces only one row and reset restores the dispute',()=>{
  const raw={backup:'007,09:35:00'};
  a.equal(model(raw).index.get('B').rank.last,2);
  const log=[action('use','A-2')];
  a.equal(model(raw,log).index.get('B').rank.last,1);
  log.push(action('paper','09:36:30'));a.equal(model(raw,log).index.get('B').rank.first,2);
  log.push(action('exclude'));a.equal(model(raw,log).ranked.length,1);
  log.push(action('reset'));const r=model(raw,log);a.equal(r.index.get('007').state,'disputed');
  a.equal(r.index.get('007').history.length,4);a.equal(r.base.scans.length,3);
  const next=C.decode(C.encode(r));a.equal(C.encode(next),C.encode(r));
});
test('same copy does not count as agreement, different rows retain provenance',()=>{
  const first=model({backup:source.primary});a.ok(first.base.sameCopy);
  a.ok(model({backup:'B,09:51:30.050\n007,09:42:10.150'}).base.sameCopy);
  a.equal(first.athletes[0].state,'single');a.equal(first.athletes[0].scans.length,2);
  const second=model({backup:'007,09:42:10.150'});a.equal(second.athletes[0].state,'equal');
  const padded=model({backup:'B,09:51:30.05\n007,09:42:10.150\n,\nX,09:22:00'});
  a.ok(padded.base.sameCopy);a.ok(padded.athletes.every(p=>p.state==='single'));
  a.ok(model({backup:source.primary+'\nB,09:51:30.05'}).base.sameCopy);
  const third=model({backup:'007,09:42:10.150\n007,09:42:10.150'});
  a.equal(third.athletes[0].choices.length,1);a.equal(third.athletes[0].state,'single');
});
test('conflicting metadata and unsupported timestamps reject the transaction',()=>{
  for(const opt of [{waves:'甲,09:00:00\n甲,09:01:00'},{roster:'007,甲\n007,乙'},{roster:'007,丙'},
    {roster:'007 ,甲'},{roster:'007\u200B,甲'},{primary:'7,2026-12-29 10:05:00.150'},
    {primary:'Bib,Finish Time'},{primary:'ABC'},{primary:'1,2,3'},{confirmed:'yes'}])a.throws(()=>model(opt));
});
test('invalid handback and fake decisions are rejected; no hidden data used as results',()=>{
  const r=model();
  for(const entry of [action('use','A-3'),action('paper','08:59:59'),action('exclude','oops'),action('reset'),
    {...action('use','A-2'),reason:''},action('other')])a.throws(()=>C.review(r.base,[entry]));
  const doc=JSON.parse(C.encode(r));doc.rank=77;
  a.throws(()=>C.decode(JSON.stringify(doc)));a.throws(()=>C.decode('{"format":1}'));
});
test('empty TSV fields retain physical positions, rejected controls cannot hide inside blanks',()=>{
  const r=model({primary:'号码\t过线\n\t\n\n007\t09:08:02'});
  a.deepEqual(r.base.unknown.map(s=>[s.line,s.issue]),[[2,'缺少号码']]);
  a.equal(r.base.scans[1].key,'A-4');
  for(const line of ['\u000b','\f','\t\t',' \t '])a.throws(()=>model({primary:line}));
  for(const reason of ['\u2800\u2800','\uFE0F甲','😀','甲  '])a.throws(()=>model({},[{...action('exclude'),reason}]));
});
