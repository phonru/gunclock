(function(root){
  'use strict';
  // Number of strictly earlier times. Equal elapsed times share their place.
  function faster(sorted,ms){
    let lo=0,hi=sorted.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(sorted[mid]<ms)lo=mid+1;else hi=mid;
    }
    return lo;
  }
  function solve(groups){
    if(!Array.isArray(groups)||groups.length>10000)throw Error('参与比较的号码超限');
    let total=0;
    const values=groups.map(times=>{
      if(!Array.isArray(times)||!times.length||(total+=times.length)>60000)throw Error('每人至少一条，合计最多 60,000 个候选');
      if(times.some(t=>!Number.isSafeInteger(t)||t<0||t>=86400000))throw Error('候选必须为同日的整数毫秒');
      return [...new Set(times)].sort((a,b)=>a-b);
    });
    const minima=values.map(v=>v[0]).sort((a,b)=>a-b);
    const maxima=values.map(v=>v.at(-1)).sort((a,b)=>a-b);
    return values.map(v=>{
      const ranges=[],candidates=[];
      for(const time of v){
        // Own maximum cannot be below this choice. Own minimum may be, so exclude it.
        const low=faster(maxima,time)+1;
        const high=faster(minima,time)+1-Number(v[0]<time);
        candidates.push({time,low,high});
        const end=ranges.at(-1);
        if(end&&end[1]+1>=low)end[1]=Math.max(end[1],high);
        else ranges.push([low,high]);
      }
      return {ranges,candidates,first:ranges[0][0],last:ranges.at(-1)[1]};
    });
  }
  function show(ranges){
    return ranges.map(([low,high])=>low===high?String(low):low+'–'+high).join('、');
  }
  const api={solve,show};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.GunRanks=api;
})(globalThis);
