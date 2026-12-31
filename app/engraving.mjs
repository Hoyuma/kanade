import {outgoingTie} from './rhythm.mjs';
import {hasSlur} from './connections.mjs';
import {slides} from './slides.mjs';
import {validText} from './expression.mjs';
import {restFill,time} from './model.mjs';
import {midi,name} from './score.mjs';

const bounds={above:[0,240],below:[0,240],fixed:[0,240],horizontal:[0,400],vertical:[0,400],scale:[60,300]};
export function validFormat(f){
 return !!f&&typeof f==='object'&&!Array.isArray(f)&&!(f.section&&f.join)&&Object.entries(f).every(([k,v])=>
   k==='section'||k==='join'?v===true:k==='caption'?validText(v)&&v.length<=48:
   Object.hasOwn(bounds,k)&&Number.isInteger(v)&&v>=bounds[k][0]&&v<=bounds[k][1]);
}
export function setFormat(m,k,value){
 const f={...m.format};
 if(k==='reset'){delete m.format;delete m.breakBefore;delete m.breakManual;return}
 if(k==='section'||k==='join'){
   if(f[k])delete f[k];
   else{delete f[k==='section'?'join':'section'];f[k]=true;if(k==='join'){delete m.breakBefore;delete m.breakManual}}
 }else if(value==='')delete f[k];
 else f[k]=k==='caption'?value:Number(value);
 if(!validFormat(f))throw Error('余白は0〜240、フレームは0〜400、幅は60〜300%、文字は48文字までです');
 if(Object.keys(f).length)m.format=f;else delete m.format;
}
export function regroup(rows,measures){
 const result=[];
 for(const row of rows)for(const [column,i] of row.entries()){
   const m=measures?.[i]??{},prev=result.at(-1);
   if(!prev||m.breakBefore||m.format?.section||!column&&!m.format?.join)result.push([]);
   result.at(-1).push(i);
 }
 return result;
}
// Fill each row with the requested number of measures. Line breaks copied from
// the scan would cut rows short, so only breaks set in 奏 apply by default.
export function breaks(m,source=false){
 return !!m&&(!!m.format?.section||!!m.breakBefore&&(source||!!m.breakManual));
}
/** own: {bars,pages,stop}, places chosen by hand on this device: where rows begin instead of
 *  every cols measures, where pages begin, and whether to stop at the next page. */
export function rowsFrom(ids,measures,from,cols,limit=Infinity,source=false,own=null){
 const rows=[];
 for(let k=from;k<ids.length;k++){
   const m=measures?.[ids[k]],row=rows.at(-1);
   if(row&&own?.stop&&own.pages?.has(ids[k]))break;
   if(!row||own?.pages?.has(ids[k])||(own?.bars?own.bars.has(ids[k]):breaks(m,source)||row.length>=cols&&!m?.format?.join)){
     if(rows.length>=limit)break;
     rows.push([]);
   }
   rows.at(-1).push(ids[k]);
 }
 return rows;
}
export function rangeLabel(bars){
 let low,high;
 for(const bar of bars)for(const n of bar)if(!n.r)for(const t of [n,...n.chord??[]]){
   if(!low||midi(t)<midi(low))low=t;
   if(!high||midi(t)>midi(high))high=t;
 }
 return low?name(low)+' 〜 '+name(high):'音符がありません';
}
import {graceNotes,putGraces} from './graces.mjs';
export function shiftPitch(notes,delta){
 if(!Number.isInteger(delta)||Math.abs(delta)>48||!delta)throw Error('移調幅を半音数で入力してください（±1〜48）');
 const changes=[],ornaments=new Map();
 for(const n of notes)if(!n.r){
   const graces=graceNotes(n).map(g=>({...g}));
   if(graces.length)ornaments.set(n,graces);
   for(const t of [n,...n.chord??[],...graces]){
   const goal=midi(t)+delta,options=[];
   for(let p=7;p<=56;p++){
     const a=goal-midi({p,a:0});
     if(Math.abs(a)<=1.5)options.push({p,a});
   }
   const next=options.sort((a,b)=>Math.abs(a.a)-Math.abs(b.a)||delta*(b.a-a.a))[0];
   if(!next)throw Error('移調後の音が対応音域を越えます');
   changes.push([t,next]);
   }
 }
 if(!changes.length)throw Error('音符を選択してください');
 const targets=new Map(changes);
 for(const [n,graces] of ornaments){
   for(const g of graces)Object.assign(g,targets.get(g));
   putGraces({...n,...targets.get(n)},graces);
 }
 for(const [t,next] of changes)Object.assign(t,next);
 for(const [n,graces] of ornaments)putGraces(n,graces);
}
import {transposeChord} from './harmony.mjs';
export function concertSheet(c){
 const measures=c.measures.map(m=>{
   if(!m.chromatic)return m;
   const copy=structuredClone(m);
   for(const events of [copy.events,...Object.values(copy.layers??{})]){
     if(events.some(n=>!n.r))shiftPitch(events,m.chromatic);
     for(const e of events)if(e.harmony)e.harmony=transposeChord(e.harmony,m.chromatic,m.diatonic);
   }
   const transposeKey=f=>((f+7*m.chromatic+6)%12+12)%12-6;
   if(!m.atonal)copy.fifths=transposeKey(m.fifths??0);
   for(const events of [copy.events,...Object.values(copy.layers??{})])
     for(const e of events)if(e.inline?.fifths!=null)e.inline.fifths=transposeKey(e.inline.fifths);
   return copy;
 });
 return {measures,bars:measures.map(m=>m.events),clefs:c.clefs,meters:c.meters};
}
// Insertion spends only trailing plain rests. No note or connected endpoint
// may be pushed across a barline, even if another voice has spare time.
export function insertBefore(bar,index,events,meter){
 if(outgoingTie(bar[index-1])||slides(bar[index-1]))throw Error('接続された音の間には挿入できません');
 if(index<0||index>bar.length||!events.length||bar.some(n=>n.tri||n.ratio||n.beatPattern||n.pair||n.slot))
   throw Error('通常の音符と休符の小節で挿入してください');
 let needed=events.reduce((a,b)=>a+time(b),0),end=bar.length;
 while(needed>0&&end>index){
   const n=bar[end-1];
   if(!n.r||Object.keys(n).some(k=>!['id','p','d','r','a','manual','edited'].includes(k)&&n[k]))break;
   needed-=time(n);end--;
 }
 if(needed>0)throw Error('小節末の休符が足りないため挿入できません');
 const offset=bar.reduce((a,b)=>a+time(b),0)+needed;
 const tail=needed<0?restFill(-needed,bar.at(-1).p,meter,offset):[];
 bar.splice(end,bar.length-end,...tail);
 bar.splice(index,0,...events);
}
export function duplicateSelection(bar,notes,meter){
 const index=bar.indexOf(notes[0]);
 if(index<0||notes.some((e,i)=>bar[i+index]!==e||outgoingTie(e)||hasSlur(e)||e.beam||slides(e)||e.motif||e.beatPattern))throw Error('同じ小節で接続線や反復記号のない範囲を選択してください');
 const copies=structuredClone(notes);
 for(const n of copies)for(const t of [n,...n.chord??[]]){
   for(const key of ['id','review','point','u','anchor','manual','origin','source'])delete t[key];
   t.id='n-'+crypto.randomUUID();
 }
 insertBefore(bar,index+notes.length,copies,meter);
 return index+notes.length;
}
