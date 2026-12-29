'use strict';
const a=require('node:assert/strict'),test=require('node:test');
const {solve,show}=require('../ranks.js'),{ranks}=require('./oracle.cjs');
function expand(groups){return solve(groups).map(r=>r.ranges.flatMap(([lo,hi])=>Array.from({length:hi-lo+1},(_,i)=>i+lo)));}
test('places can be non-contiguous and ties are counted without tie breaking',()=>{
  const groups=[[2530150,2280150],[2290050],[2300000,2500000],[2290050,2520100]];
  a.deepEqual(expand(groups),[[1,4],[1,2],[2,3,4],[1,2,3,4]]);
  a.equal(show(solve(groups)[0].ranges),'1、4');
  a.deepEqual(expand([[10,40],[20],[20]]),[[1,3],[1,2],[1,2]]);
  a.deepEqual(expand([[10],[10],[15]]),[[1],[1],[3]]);
  a.deepEqual(expand([[10,20],[20]]),[[1],[1,2]]);
  a.deepEqual(expand([[10,30],[20]]),[[1,2],[1,2]]);
});
test('conditional extrema exclude the runner at either end',()=>{
  const {candidates}=solve([[10,40,40,30],[20,35],[30,35]])[0];
  a.deepEqual(candidates,[{time:10,low:1,high:1},{time:30,low:1,high:2},{time:40,low:3,high:3}]);
});
test('750 independent small enumerations check every rank and each pinned choice',()=>{
  let seed=809;
  function rnd(k){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return (seed>>>13)%k;}
  for(let i=0;i<750;i++){
    const groups=Array.from({length:1+rnd(6)},()=>Array.from({length:1+rnd(3)},()=>rnd(11)));
    a.deepEqual(expand(groups),ranks(groups));
    const pin=rnd(groups.length);
    for(const c of solve(groups)[pin].candidates){
      const fixed=groups.map((v,j)=>pin===j?[c.time]:v);
      const all=ranks(fixed)[pin];
      a.equal(all[0],c.low);a.equal(all.at(-1),c.high);
      a.equal(c.high-c.low+1,all.length);
    }
  }
});
test('input order does not matter, same-source duplicates receive no extra votes',()=>{
  const times=[[0,2,0,2,0],[0,2],[3,3,3],[1,2,3,0]];
  const original=JSON.stringify(times);
  a.deepEqual(expand(times),expand(times.map(v=>Array.from(new Set(v)).reverse())));
  a.deepEqual(expand(times),expand([...times].reverse()).reverse());
  a.equal(JSON.stringify(times),original);
});
test('empty field and maximum realistic inputs',()=>{
  a.deepEqual(solve([]),[]);
  const groups=Array.from({length:10000},(_,i)=>[i*100+50,i*100+60]);
  const scores=solve(groups);
  a.equal(scores.length,10000);a.ok(scores.every((r,i)=>r.first===i+1&&r.last===i+1));
  a.throws(()=>solve([...groups,[5]]));
  for(const v of [[[]],[[0.1]],[[-1]],[[86400000]],[[NaN]],[[Infinity]]])a.throws(()=>solve(v));
});
