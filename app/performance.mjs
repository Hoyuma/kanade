import {marksOf,time} from './model.mjs';
import {drumSound} from './drums.mjs';
import {midi} from './score.mjs';
const hz=p=>440*2**((p-69)/12);
export function playCost(e){
 const strikes=e.roll||e.tremolo||e.effect==='tremolo'||e.ornament||marksOf(e).some(m=>['turn','inverted-turn','mordent','inverted-mordent','trill'].includes(m))?64:1;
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
     const rests=timing.rests?.[visit]??[];
     let q=0,cursor=0;
     plan[voice]=events.map(e=>{
       const start=clock(q);q+=time(e)/2;
       const gap=timing.silences?.[visit](q)??0;
       const end=clock(q),length=end-start-gap;
       while(cursor<rests.length&&rests[cursor][1]<=start+1e-8)cursor++;
       const interrupted=gap||cursor<rests.length&&rests[cursor][0]<end-1e-8;
       const last=e.cue?null:active.get(voice),next=new Map(),durations=[];
       for(const [i,n] of [e,...e.chord??[]].entries()){
         const key=n.p+':'+n.a;
         const prior=last?.get(key);
         durations.push(prior?0:length);
         if(prior)prior.array[prior.i]+=length;
         if(n.tie&&!e.cue&&!interrupted)next.set(key,prior??{array:durations,i});
       }
       active.set(voice,next);
       return durations;
     });
   }
   return plan;
 });
}
// Replay only the compressed prefix and the current audio buffer. Every
// backwards edge restores the first entrance, as it does for tempoMap.
export function playingStyles(visits,first=0){
 const entries=new Map(),saved=new Map(),needed=new Set(),result=[];
 for(let i=0;i<first;i++)if(visits[i].restore!=null)needed.add(visits[i].restore);
 let state={voices:[]},last=-1;
 for(const [i,{index,measure,restore}] of visits.entries()){
   if(i<first&&restore!=null)state=saved.get(restore);
   else{
     if(index<=last&&entries.has(index))state=entries.get(index);
     if(!entries.has(index))entries.set(index,state);
     const styles=i>=first?new Map():null;
     if(styles)result.push({soundName:state.soundName,styles});
     const voices=[];
     for(const voice of [1,2,3,4]){
       const events=voice===1?measure.events:measure.layers?.[voice];
       if(!events?.length||events[0].slot)continue;
       let {previous,carry,pizz=false}=state.voices[voice]??{};
       for(const e of events){
         const word=e.words?.trim().toLowerCase();
         if(e.soundName||word==='arco'||word==='ord.'||word==='ordinario'){pizz=false;previous=carry=null}
         if(word==='pizz.'||word==='pizzicato')pizz=true;
         if(word==='simile'||word==='sim.')carry=previous;
         else if(['legato','staccato','pizz.','pizzicato','arco','ord.','ordinario'].includes(word)||e.effect||e.tech)carry=null;
         if(e.r||e.cue)continue;
         const all=marksOf(e);
         const marks=all.filter(m=>['staccato','staccatissimo','accent','strong-accent','tenuto'].includes(m));
         if(all.length||e.short||e.vibrato){
           carry=null;
           previous=marks.length||e.short||e.vibrato?
             {art:marks[0]??'',extraArts:marks.slice(1),short:e.short,vibrato:e.vibrato}:null;
         }else previous=carry;
         if(styles&&(carry||pizz))styles.set(e,{...e,...carry,pizz});
       }
       voices[voice]={previous,carry,pizz};
     }
     state={voices,soundName:measure.events.findLast(e=>e.soundName)?.soundName??state.soundName};
   }
   last=index;
   if(needed.has(i))saved.set(i,state);
 }
 return result;
}
export function similePlan(measures){
 const map=new Map();
 for(const {styles} of playingStyles(measures.map((measure,index)=>({measure,index}))))
   for(const [e,value] of styles)map.set(e,value);
 return map;
}
export function scheduleNote(sound,events,index,t,total,beat,volume,instrument,chromatic,e=events[index],sustain,ratio=1){
 if(e.r||e.cue)return;
 const marks=marksOf(e),ornament=e.ornament;
 const conventional=marks.find(m=>['turn','inverted-turn','mordent','inverted-mordent'].includes(m));
 const pattern=({up:[-2,0,2,0],down:[2,0,2,0],prall:[0,2,0],
   turn:[2,0,-2,0],'inverted-turn':[-2,0,2,0],mordent:[0,-2,0],'inverted-mordent':[0,2,0]})[ornament??conventional];
 const trill=marks.includes('trill')||ornament==='trill';
 const tremolo=e.tremolo||(e.effect==='tremolo'||ornament==='picking'?3:0);
 const strikes=pattern?.length??(e.roll?Math.max(2,Math.min(64,Math.round(total*22))):trill?Math.max(2,Math.min(64,Math.round(total*12))):
   tremolo?Math.max(1,Math.min(64,Math.round((e.pair?time(e)/2:total/beat)*2**tremolo))):1);
 const delay=e.grace?Math.min(total*(e.longGrace?.45:.18),beat*({eighth:.5,'16th':.25,'32nd':.125}[e.graceType]??.125)):0;
 const shift=chromatic+12*(e.octave??0)+(e.effect==='harmonics'?12:0);
 if(delay)sound(t+(e.afterGrace?total-delay:0),hz(midi({p:e.p+e.grace,a:0})+shift),delay*.95,volume*.75,instrument);
 const duration=(total-delay)/strikes;
 for(let r=0;r<strikes;r++){
   const other=events[index+(e.pair==='start'?1:-1)];
   const swap=e.pair==='stop'&&strikes%2===0;
   const note=e.pair&&other&&(r%2===1)!==swap?other:e;
   const group=[note,...note.chord??[]];
   for(const [member,tone] of group.entries()){
     if(sustain?.[member]===0)continue;
     const span=sustain?.[member]==null?duration:(sustain[member]-delay)/strikes;
     const lag=e.arpeggio?member*Math.min(.045,span*.5/group.length):0;
     const pitch=midi(tone)+shift+(pattern?.[r]??(trill&&r%2?2:0));
     const target=e.glide&&events[index+1];
     const glideTo=target?hz(midi(target)+chromatic+12*(target.octave??0)):undefined;
     const length=e.pizz||['snap-pizzicato','left-pizzicato'].includes(e.tech)?.28:
       e.short||marks.includes('staccatissimo')?.22:marks.includes('staccato')?.4:
       marks.includes('detached-legato')?.72:marks.includes('breath-mark')?.78:e.pedal?1.35:marks.includes('tenuto')?1:.98;
     sound(t+(e.afterGrace?0:delay)+r*span+lag,hz(pitch),(span-lag)*length,
       (marks.includes('strong-accent')?volume*1.5:marks.includes('accent')?volume*1.35:marks.includes('stress')?volume*1.18:marks.includes('unstress')?volume*.82:volume)*ratio**(r/strikes)/Math.sqrt(group.length),tone.drum!=null?drumSound(tone.drum):instrument,
       {glideTo,vibrato:e.vibrato,effect:e.effect,levelRatio:ratio**(1/strikes)});
   }
 }
}

// Enforce a caesura on the whole ensemble. A pedal tail or held note
// that would straddle the cut must not fill the intended silence.
export function cutSilences(sounds,rests){
 if(!rests.length)return;
 let cursor=0,write=0;
 for(const sound of sounds){
   const when=sound[0];
   while(cursor<rests.length&&rests[cursor][1]<=when+1e-8)cursor++;
   if(cursor<rests.length)sound[2]=Math.min(sound[2],rests[cursor][0]-when);
   if(sound[2]>1e-8)sounds[write++]=sound;
 }
 sounds.length=write;
}
