import {marksOf,time} from './model.mjs';
import {midi} from './score.mjs';
const hz=p=>440*2**((p-69)/12);
export function playCost(e){
 const strikes=e.tremolo||e.effect==='tremolo'||e.ornament||marksOf(e).includes('trill')?64:1;
 return (e.pair?12:1+(e.chord?.length??0))*strikes+(e.grace?1:0);
}
// Each physical edge is checked at the actual visit. Starting within a
// tie or jumping to a different bar must attack the note again.
export function sustainPlan(visits,timing){
 const active=new Map();
 return visits.map(({index,measure},visit)=>{
   const plan={},clock=timing.bars[visit],prev=visits[visit-1];
   for(const voice of [1,2,3,4]){
     const events=voice===1?measure.events:measure.layers?.[voice];
     if(!events||prev?.index+1!==index||(prev?.measure.chromatic??0)!==(measure.chromatic??0))active.delete(voice);
     if(!events)continue;
     let q=0;
     plan[voice]=events.map(e=>{
       const start=clock(q);q+=time(e)/2;
       const length=clock(q)-start;
       const last=e.cue?null:active.get(voice),next=new Map(),durations=[];
       for(const [i,n] of [e,...e.chord??[]].entries()){
         const key=n.p+':'+n.a;
         const prior=last?.get(key);
         durations.push(prior?0:length);
         if(prior)prior.array[prior.i]+=length;
         if(n.tie&&!e.cue)next.set(key,prior??{array:durations,i});
       }
       active.set(voice,next);
       return durations;
     });
   }
   return plan;
 });
}
// simile carries the preceding articulation within one physical voice.
// Resolve it before indexing visits, including when practice starts midway.
// Never copy a pitch, a duration, an ornament or a movement instruction.
export function similePlan(measures){
 const applied=new Map();
 for(const voice of [1,2,3,4]){
   let previous,carry,pizz=false;
   for(const measure of measures){
     const events=voice===1?measure.events:measure.layers?.[voice];
     if(!events?.length||events[0].slot){previous=carry=null;pizz=false;continue}
     for(const e of events){
       const word=e.words?.trim().toLowerCase();
       if(e.soundName||word==='arco'){pizz=false;previous=carry=null}
       if(word==='pizz.'||word==='pizzicato')pizz=true;
       if(word==='simile'||word==='sim.')carry=previous;
       else if(['legato','staccato','pizz.','pizzicato','arco','ord.','ordinario'].includes(word)||e.effect||e.tech)carry=null;
       if(e.r||e.cue)continue;
       const marks=marksOf(e).filter(m=>['staccato','staccatissimo','accent','strong-accent','tenuto'].includes(m));
       if(marksOf(e).length||e.short||e.vibrato){
         carry=null;
         previous=marks.length||e.short||e.vibrato?
           {art:marks[0]??'',extraArts:marks.slice(1),short:e.short,vibrato:e.vibrato}:null;
       }else previous=carry;
       if(carry||pizz)applied.set(e,{...e,...carry,pizz});
     }
   }
 }
 return applied;
}
export function scheduleNote(sound,events,index,t,total,beat,volume,instrument,chromatic,e=events[index],sustain){
 if(e.r||e.cue)return;
 const marks=marksOf(e),ornament=e.ornament;
 const pattern=({up:[-2,0,2,0],down:[2,0,2,0],prall:[0,2,0]})[ornament];
 const trill=marks.includes('trill')||ornament==='trill';
 const tremolo=e.tremolo||(e.effect==='tremolo'||ornament==='picking'?3:0);
 const strikes=pattern?.length??(trill?Math.max(2,Math.min(64,Math.round(total*12))):
   tremolo?Math.max(1,Math.min(64,Math.round(total/beat*2**tremolo))):1);
 const delay=e.grace?Math.min(total*(e.longGrace?.45:.18),beat*({eighth:.5,'16th':.25,'32nd':.125}[e.graceType]??.125)):0;
 const shift=chromatic+12*(e.octave??0)+(e.effect==='harmonics'?12:0);
 if(delay)sound(t+(e.afterGrace?total-delay:0),hz(midi({p:e.p+e.grace,a:0})+shift),delay*.95,volume*.75,instrument);
 const duration=(total-delay)/strikes;
 for(let r=0;r<strikes;r++){
   const other=events[index+(e.pair==='start'?1:-1)];
   const note=e.pair&&other&&(r%2===1)!==(e.pair==='stop')?other:e;
   const group=[note,...note.chord??[]];
   for(const [member,tone] of group.entries()){
     if(sustain?.[member]===0)continue;
     const span=sustain?.[member]==null?duration:(sustain[member]-delay)/strikes;
     const lag=e.arpeggio?member*Math.min(.045,span*.5/group.length):0;
     const pitch=midi(tone)+shift+(pattern?.[r]??(trill&&r%2?2:0));
     const target=e.glide&&events[index+1];
     const glideTo=target?hz(midi(target)+chromatic+12*(target.octave??0)):undefined;
     const length=e.pizz?.28:e.pedal?1.35:e.short||marks.includes('staccatissimo')?.22:marks.includes('staccato')?.4:.98;
     sound(t+(e.afterGrace?0:delay)+r*span+lag,hz(pitch),(span-lag)*length,
       (marks.includes('strong-accent')?volume*1.5:marks.includes('accent')?volume*1.35:volume)/Math.sqrt(group.length),instrument,
       {glideTo,vibrato:e.vibrato,effect:e.effect});
   }
 }
}
