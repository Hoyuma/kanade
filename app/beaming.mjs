import {add,length,beamLevels} from './rhythm.mjs';

// Groups count denominator units. An additive signature is already a
// grouping. For simple meters use beats, for compound meters dotted beats.
export function defaultGroups(meter){
 const [top,bottom]=meter.split('/');
 if(top.includes('+'))return top;
 const n=+top;
 if(+bottom>=8&&n>=6&&n%3===0)return Array(n/3).fill(3).join('+');
 if(+bottom>=8&&n>=4)return [...Array((n-(n%2?3:0))/2).fill(2),...(n%2?[3]:[])].join('+');
 return Array(n).fill(1).join('+');
}
export function metricBeams(events,meter,groups=defaultGroups(meter),respectManual=false,timeline){
 let [top,unit]=meter.split('/');
 const count=s=>s.split('+').reduce((a,v)=>a+Number(v),0);
 if(!/^[1-9]\d?(?:\+[1-9]\d?){0,98}$/.test(groups)||count(groups)!==count(top))
   throw Error('連桁の拍群は拍子の分子と同じ合計にしてください');
 let boundaries=groups.split('+').map(Number);
 const result=events.map(n=>respectManual?n.beam:undefined);
 let at=[0,1],limit=0,beat=0,run=[],direction;
 const flush=()=>{
   if(run.length>1)run.forEach((i,j)=>{result[i]=!j?'begin':j===run.length-1?'end':'continue'});
   else if(run.length)result[run[0]]='none';
   run=[];direction=null;
 };
 let previous;
 for(const [i,n] of events.entries()){
   const cell=timeline?.notes.get(n);
   if(cell?cell.meter!==previous?.meter:n.inline?.meter){
     flush();
     const signature=cell?.meter?.owner.inline.meter??n.inline.meter;
     unit=signature.split('/')[1];
     boundaries=defaultGroups(signature).split('+').map(Number);
     at=cell?add(cell.at,[-cell.meter.at[0],cell.meter.at[1]]):[0,1];limit=beat=0;
   }else if(cell?cell.change!==previous?.change:n.inline)flush();
   previous=cell;
   if(at[0]*unit>=limit*4*at[1]){
     flush();
     while(at[0]*unit>=limit*4*at[1])limit+=boundaries[beat++%boundaries.length];
   }
   if(n.groupStart||n.tri===1||n.stem&&direction&&n.stem!==direction)flush();
   at=add(at,length(n));
   if(!beamLevels(n)||n.pair||result[i]||at[0]*unit>limit*4*at[1])flush();
   else{run.push(i);direction??=n.stem}
   if(n.groupStop||n.tri===3)flush();
 }
 flush();
 return result;
}
export function applyBeams(events,meter,groups,timeline){
 if(events.some(n=>n.fan))throw Error('先に連桁の加速・減速を解除してください');
 const result=metricBeams(events,meter,groups,false,timeline);
 events.forEach((n,i)=>{if(result[i])n.beam=result[i];else delete n.beam});
}

// An automatic, layout-only beam has no stable endpoints to retime.
// Require a complete primary beam with equal written and sounding units.
function fanEnd(events,first){
 const head=events[first];
 if(head?.beam!=='begin')return -1;
 const [num,den]=length(head);
 let stem;
 for(let i=first;i<events.length;i++){
   const n=events[i];
   if(!beamLevels(n)||n.pair||n.cue||n.d!==head.d||n.stem&&stem&&stem!==n.stem||
      i>first&&(n.fan!=null||n.inline||!['continue','end'].includes(n.beam)))return -1;
   const [a,b]=length(n);
   if(a!==num||b!==den)return -1;
   stem??=n.stem;
   if(n.beam==='end')return i;
 }
 return -1;
}
export function validFans(events){
 return events.every((n,i)=>n.fan==null||['accel','rit'].includes(n.fan)&&fanEnd(events,i)>i);
}
export function setFan(events,first,mode){
 const end=fanEnd(events,first);
 if(end<0||!['accel','rit','plain'].includes(mode))
   throw Error('同じ音価の音符を連桁で結合し、先頭の音符を選択してください');
 if(mode!=='plain'&&events.slice(first,end).some(n=>[n.art,...n.extraArts??[]].some(v=>v==='fermata'||v==='caesura')))
   throw Error('加速・減速する連桁の途中にフェルマータまたは総休止があります');
 if(mode==='plain')delete events[first].fan;
 else events[first].fan=mode;
 // The change protects the complete performed group, including the
 // otherwise unmodified inner attacks, against automatic replacement.
 for(let i=first;i<=end;i++)events[i].manual=true;
}
