import {exitLevel,hairpinSteps,curveSteps} from './ramps.mjs';
import {time,marksOf} from './model.mjs';
import {metricRatios,pressures} from './expression.mjs';
import {validFans} from './beaming.mjs';

// Practice defaults (quarter notes per minute). Explicit metronome
// values take precedence. The labels remain intact in the score.
export const tempoDefaults=Object.freeze({grave:40,largo:48,lento:52,larghetto:60,
 adagio:68,andante:76,andantino:84,moderato:96,allegretto:112,allegro:132,
 vivace:156,presto:184,prestissimo:208});
const wordsTempo=words=>{
 const key=words?.trim().toLowerCase();
 return Object.hasOwn(tempoDefaults,key)?tempoDefaults[key]:undefined;
};
// Use one clock for all voices. A hold extends the preceding note, a
// caesura inserts silence after it. Simultaneous marks are not summed.
function pauses(m){
 const marks=new Map();
 for(const row of [m.events,...Object.values(m.layers??{})]){
   let q=0;
   for(const e of row){
     const span=time(e)/2;q+=span;
     const art=marksOf(e);
     if(e.cue||!art.some(k=>k==='fermata'||k==='caesura'))continue;
     const end=Math.round(q*1e9)/1e9;
     const point=marks.get(end)??{hold:0,rest:0};
     if(art.includes('fermata'))point.hold=Math.max(point.hold,span*({angled:.25,square:1}[e.fermataShape]??.5));
     if(art.includes('caesura'))point.rest=.5;
     marks.set(end,point);
   }
 }
 return [...marks].sort(([a],[b])=>a-b);
}

// A fan redistributes *elapsed seconds* inside a single voice only. Equal
// units have relative weights 4/3 ... 2/3 (or reversed), summing to count.
// Keep the two boundary instants exact, including a rest on the last beat.
function clocksFor(clock,base,stops){
 const cache=new WeakMap();
 return events=>{
   if(cache.has(events))return cache.get(events);
   if(!events.some(e=>e.fan)){cache.set(events,clock);return clock}
   if(!validFans(events))throw Error('加速・減速する連桁の範囲を確認してください');
   const runs=[];
   let q=0,cut=0;
   for(let i=0;i<events.length;i++){
     const first=events[i];
     if(!first.fan){q+=time(first)/2;continue}
     const start=q,unit=time(first)/2,head=i;
     while(events[i].beam!=='end')i++;
     const count=i-head+1;
     q+=unit*count;
     while(cut<stops.length&&stops[cut][0]<=start+1e-9)cut++;
     if(stops[cut]?.[0]<q-1e-9)throw Error('加速・減速連桁の途中にフェルマータまたは総休止があります。各声部の位置を確認してください');
     const begin=clock(start),step=(base(q)-base(start))/count;
     const dir=first.fan==='accel'?1:-1;
     runs.push({start,end:q,at:pos=>{
       const n=(pos-start)/unit,k=Math.floor(n),a=1+dir/3,b=dir/(3*(count-1));
       return begin+step*(k*(a-b*(k-1))+(n-k)*(a-2*b*k));
     }});
   }
   const local=pos=>{
     let a=0,b=runs.length;
     while(a<b){const mid=(a+b)>>1;if(runs[mid].end<=pos+1e-9)a=mid+1;else b=mid}
     return a<runs.length&&runs[a].start<pos-1e-9?runs[a].at(pos):clock(pos);
   };
   cache.set(events,local);
   return local;
 };
}
// Integrate the conductor voice once. All other layers and clicks query this
// same piecewise linear map, including notes spanning a change in speed.
export function tempoMap(visits,first,count,bpm,percent=100,ramps=hairpinSteps([...new Set(visits.map(v=>v.measure))],time),
 curves=curveSteps([...new Set(visits.map(v=>v.measure))],time)){
 if(!Number.isFinite(percent)||percent<25||percent>200)throw Error('練習倍率を25〜200%にしてください');
 let speed=bpm,original,prior,previous=-1,levels=[.16];
 const dynamics=[],silences=[],rests=[],beatAt=[],voiceClock=[];
 const entries=new Map(),bars=[],lengths=[],beats=[],exits=[];
 const save=new Set();
 for(let v=0;v<first;v++)if(visits[v].restore!=null)save.add(visits[v].restore);
 for(let v=0;v<first+count;v++){
   const {measure,index}=visits[v];
   if(v<first&&visits[v].restore!=null){
     ({speed,original,prior,levels}=exits[visits[v].restore]);previous=index;
     if(save.has(v))exits[v]={speed,original,prior,levels};
     continue;
   }
   if(index<=previous&&entries.has(index))({speed,original,prior,levels}=entries.get(index));
   if(!entries.has(index))entries.set(index,{speed,original,prior,levels});
   previous=index;
   if(v>=first)dynamics.push(levels);
   const inherited=levels[0];
   levels=levels.slice();
   for(const voice of [1,2,3,4]){
     const events=voice===1?measure.events:measure.layers?.[voice];
     for(const n of events??[]){
       if(n.dyn)levels[voice-1]=pressures[n.dyn];
       if(ramps.has(n))levels[voice-1]=exitLevel(levels[voice-1]??inherited,ramps.get(n));
     }
   }
   if(measure.endDynamics?.length)levels[0]=pressures[measure.endDynamics.at(-1)];
   let start=0,t=0;const segments=[],firstNote=lengths.length;
   for(const e of measure.events){
     const named=wordsTempo(e.words);
     if(e.tempo){prior=speed;speed=e.tempo}
     else if(e.metric){prior=speed;speed*=metricRatios[e.metric]}
     else if(named){prior=speed;speed=named}
     else if(/^a tempo$/i.test(e.words))speed=prior??speed;
     else if(/^tempo (primo|I)$/i.test(e.words))speed=original??bpm;
     original??=speed;
     if(!Number.isFinite(speed)||speed<10||speed>720)throw Error('拍の置き換え後のテンポが再生範囲外です');
     // Linear BPM ramp over the marked duration. Its integral also drives
     // clicks and other voices beginning partway through the same note.
     const span=time(e)/2,beat=6000/(speed*percent);
     const next=e.curve?Math.min(720,Math.max(10,speed*(curves.get(e)??1))):speed;
     const slope=(next-speed)/(speed*span);
     if(e.curve){
       if(!e.curvePhase||e.curvePhase==='start')prior=speed;
       speed=next;
     }
     if(v<first)continue;
     const elapsed=q=>beat*(slope?Math.log1p(slope*q)/slope:q);
     const duration=elapsed(span);
     if(slope||segments.at(-1)?.slope||segments.at(-1)?.beat!==beat)segments.push({start,t,beat,slope,elapsed});
     lengths.push(duration);beats.push(beat);
     t+=duration;start+=span;
   }
   if(save.has(v))exits[v]={speed,original,prior,levels};
   if(v<first)continue;
   const segment=q=>{
     let a=0,b=segments.length;
     while(b-a>1){const i=(a+b)>>1;if(segments[i].start<=q)a=i;else b=i}
     return segments[a];
   };
   const base=q=>{const s=segment(q);return s.t+s.elapsed(q-s.start)};
   beatAt.push(q=>{const s=segment(q+1e-10);return s.beat/(1+s.slope*(q-s.start))});
   const stops=pauses(measure);
   const gaps=new Map(),offsets=[];
   let extra=0;
   for(const [q,{hold,rest}] of stops){
     const step=Math.min(q,.001);
     const beat=(base(q)-base(q-step))/step;
     extra+=beat*(hold+rest);
     gaps.set(q,beat*rest);
     offsets.push([q,extra]);
   }
   const clock=!stops.length?base:q=>{
     let a=0,b=offsets.length;
     while(a<b){const i=(a+b)>>1;if(offsets[i][0]<=q+5e-10)a=i+1;else b=i}
     return base(q)+(a?offsets[a-1][1]:0);
   };
   const local=clocksFor(clock,base,stops);
   voiceClock.push(local);
   const primary=local(measure.events);
   if(stops.length||primary!==clock){
     let q=0;
     for(const [i,e] of measure.events.entries()){
       const begin=primary(q);q+=time(e)/2;
       lengths[firstNote+i]=primary(q)-begin;
     }
   }
   rests.push([...gaps].filter(([,gap])=>gap>0).map(([q,gap])=>[clock(q)-gap,clock(q)]));
   bars.push(clock);silences.push(q=>gaps.get(Math.round(q*1e9)/1e9)??0);
 }
 return {bars,lengths,beats,beatAt,dynamics,silences,rests,voiceClock};
}
