import {instruments} from './orchestra.mjs';
import {tempoMap} from './tempo.mjs';
import {scheduleNote,playingStyles,sustainPlan,cutSilences,releaseTails} from './performance.mjs';
import {rehearsal} from './ensemble-route.mjs';
import {exitLevel} from './ramps.mjs';
import {time} from './model.mjs';
import {pressures} from './expression.mjs';
import {regular,roleAt} from './staff-roles.mjs';

export const toneOf=sheet=>{
 const part=sheet.name.toLowerCase();
 const chosen=instruments.find(t=>part.includes(t.name));
 if(chosen)return chosen;
 const key=[['clarinet','B♭クラリネット'],['flute','フルート'],['violin','ヴァイオリン'],['cello','チェロ'],
   ['piano','ピアノ'],['trumpet','トランペット'],['oboe','オーボエ'],['guitar','ギター'],['bassoon','ファゴット']]
   .find(([s])=>part.includes(s))?.[1]??'ピアノ';
 return instruments.find(t=>t.name===key);
};
// Rehearse one bounded window. The continuation retains the arithmetic
// route and score, never a copy of every preceding visit or audio buffer.
export function ensemblePlan(session,first,last,active=session.sheets.filter(regular),bpm=80,options){
 const run=rehearsal(session,first,last,active,bpm,options);
 return renderWindow(run,run.start);
}
function renderWindow(run,offset){
 const {session,active,bpm,rate,ramps,curves}=run;
 const {visits,clock,start,next}=run.chunk(offset);
 const timing=tempoMap(clock,start,visits.length,bpm,rate,ramps,curves);
 const sounds=[],starts=[],rests=[];
 let seconds=0;
 const edges=[];
 for(const [at,{index}] of visits.entries()){
   if(at&&visits[at-1].index+1!==index)edges.push(seconds);
   starts.push(seconds);
   for(const [a,b] of timing.rests[at])rests.push([seconds+a,seconds+b]);
   seconds+=timing.bars[at](session.sizes[index]/2);
 }
 for(const [part,sheet] of active.entries()){
   const primary=sheet.primary??sheet,contexts=new Map();
   const owner=i=>sheet.replaced?.get(i)??(roleAt(primary,i)==='regular'?primary:null);
   const changed=i=>i>0&&owner(i-1)!==owner(i);
   const local=[],cuts=[...edges];
   let lane=1;
   // Who plays it, for the sound engine. Not part of the plan itself.
   const add=(...args)=>local.push(Object.defineProperty(args,'from',{value:{part,sheet,lane,scale:1/Math.sqrt(active.length)}}));
   const instrument=toneOf(sheet);
   const tone=name=>instruments.find(t=>t.name===name)??instrument;
   const plan=sustainPlan(visits.map(({index})=>({index,measure:sheet.measures[index]})),timing);
   // Read dynamics, timbre, and playing style from their own written
   // staff, even when that staff was not sounding on an earlier visit.
   function context(source){
     if(!contexts.has(source)){
       const staff=clock.map(({index,restore})=>({index,restore,measure:source.measures[index]}));
       const styles=playingStyles(staff,start,source.measures,next<run.end?run.route.at(next).index:undefined);
       const levels=tempoMap(staff,start,visits.length,bpm,rate,ramps,curves).dynamics;
       contexts.set(source,{styles,levels});
     }
     return contexts.get(source);
   }
   for(const [at,{index:i}] of visits.entries()){
     if(at&&changed(i))cuts.push(starts[at]);
     const source=owner(i);
     if(!source)continue;
     const {styles,levels}=context(source);
     const m=sheet.measures[i],entry=levels[at];
     let current=tone(styles[at].soundName),elapsed=0;
     const timbres=m.events.map(n=>{
       if(n.soundName)current=tone(n.soundName);
       elapsed+=time(n)/2;
       return {end:elapsed,tone:current};
     });
     for(const [voice,row] of Object.entries({1:m.events,...m.layers})){
       const clock=timing.voiceClock[at](row);
       lane=+voice;
       let q=0,level=entry[voice-1]??entry[0],index=0;
       for(const [j,n] of row.entries()){
         if(n.dyn)level=pressures[n.dyn]??level;
         const pos=q,offset=clock(q);
         q+=time(n)/2;
         const span=clock(q)-offset-timing.silences[at](q);
         while(index+1<timbres.length&&timbres[index].end<=pos+1e-10)index++;
         scheduleNote(add,row,j,starts[at]+offset,span,timing.beatAt[at](pos),
           level/Math.sqrt(active.length),timbres[index].tone,m.chromatic??0,styles[at].styles.get(n)??n,plan[at][voice][j],
           level?exitLevel(level,ramps.get(n))/level:1,clock,pos);
         level=exitLevel(level,ramps.get(n));
       }
     }
   }
   // Damp only this staff's pedal tails when leaving it. Across a
   // scheduling boundary, look no further than the next written change.
   let end=run.end;
   if((sheet.replaced||primary.roles?.some(k=>k!=='regular'))&&local.some(n=>n[0]+n[2]>seconds+1e-9)){
     const last=visits.at(-1).index;
     for(let i=last+1;i<sheet.measures.length;i++)if(changed(i)){
       end=Math.min(end,next+i-last-1);break;
     }
   }
   local.sort((a,b)=>a[0]-b[0]);
   cutSilences(local,rests);
   releaseTails(local,cuts.sort((a,b)=>a-b),seconds,{route:run.route,next,end,visits,bpm,rate,ramps,curves});
   for(const note of local)sounds.push(note);
 }
 sounds.sort((a,b)=>a[0]-b[0]);
 const order=visits.map(({index,pass,count,jumped})=>({index,pass,count,jumped}));
 return {sounds,starts,seconds,order,offset,total:run.end-run.start,
   more:next<run.end?()=>renderWindow(run,next):null};
}
