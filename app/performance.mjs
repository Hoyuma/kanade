import {marksOf,time,keyAlter,matchesTone,members} from './model.mjs';
import {graceTiming} from './graces.mjs';
import {drumSound} from './drums.mjs';
import {midi} from './score.mjs';
import {staffTimes} from './inline.mjs';
import {slides} from './slides.mjs';
import {hasSlur,slurPoints} from './connections.mjs';
const arrival=Symbol('next physical note');
const joined=Symbol('legato members');
const hz=p=>440*2**((p-69)/12);
export function playCost(e){
 const strikes=e.roll||e.tremolo||e.effect==='tremolo'||e.ornament||marksOf(e).some(m=>['turn','inverted-turn','mordent','inverted-mordent','trill'].includes(m))?64:1;
 return (e.pair?12:1+(e.chord?.length??0))*strikes+(e.graces?.length??(e.grace?1:0));
}
// Each physical edge is checked at the actual visit. Starting within a
// tie or jumping to a different bar must attack the note again.
export function sustainPlan(visits,timing){
 const active=new Map();
 return visits.map(({index,measure},visit)=>{
   const plan={},prev=visits[visit-1];
   // A TAB string can become unavailable even though the *written*
   // durations do not overlap, when independent fans shift the attacks.
   const tab=measure.tuning||measure.staffKind==='TAB';
   const strings=tab&&measure.layers&&[measure.events,...Object.values(measure.layers)].some(row=>row.some(n=>n.fan))?[]:null;
   for(const voice of [1,2,3,4]){
     const events=voice===1?measure.events:measure.layers?.[voice];
     if(!events||prev?.index+1!==index||(prev?.measure.chromatic??0)!==(measure.chromatic??0))active.delete(voice);
     if(!events)continue;
     const clock=timing.voiceClock?.[visit](events)??timing.bars[visit];
     const rests=timing.rests?.[visit]??[];
     let q=0,cursor=0;
     plan[voice]=events.map(e=>{
       const start=clock(q);q+=time(e)/2;
       const gap=timing.silences?.[visit](q)??0;
       const end=clock(q),length=end-start-gap;
       while(cursor<rests.length&&rests[cursor][1]<=start+1e-8)cursor++;
       const interrupted=gap||cursor<rests.length&&rests[cursor][0]<end-1e-8;
       const reattack=e.tremolo||e.roll||e.effect==='tremolo'||e.ornament==='picking'||e.trillPhase;
       const last=e.cue||reattack?null:active.get(voice),next=new Map(),durations=[];
       for(const [i,n] of [e,...e.chord??[]].entries()){
         if(e.cue||n.cue){durations.push(0);continue}
         if(strings&&!e.r&&n.string)strings.push([start,end-gap,n.string,voice]);
         const key=n.p+':'+n.a;
         const prior=last?.get(key);
         durations.push(prior?0:length);
         if(prior)prior.array[prior.i]+=length;
         if(n.tie&&!e.cue&&!interrupted&&!reattack)next.set(key,prior??{array:durations,i});
       }
       active.set(voice,next);
       return durations;
     });
   }
   if(strings){
     const busy=new Map();
     for(const [start,end,string,voice] of strings.sort((a,b)=>a[0]-b[0])){
       const old=busy.get(string);
       if(old&&old.voice!==voice&&old.end>start+1e-8)
         throw Error('第'+(index+1)+'小節の加速・減速により第'+string+'弦の発音が重なります。運指を確認してください');
       busy.set(string,{end,voice});
     }
   }
   return plan;
 });
}
// An explicit upper-neighbour accidental belongs to the line, never to
// subsequent notes in that measure. Inline keys apply to all voices.
function trillSteps(measure,events,prior){
 if(!events.some(n=>n.trillPhase))return;
 const timeline=staffTimes(measure),previous=new Map(),steps=new Map();
 let key,fifths=measure.fifths??0;
 for(const n of events){
   const current=timeline?.notes.get(n)?.key;
   if(current!==key){
     key=current;fifths=key.inline.fifths;previous.clear();
   }
   if(n.trillPhase){
     const p=n.p+1,a=n.trillAlter??previous.get(p)??keyAlter(fifths,p);
     steps.set(n,midi({p,a})-midi(n));
   }
   if(!n.r&&!n.cue)for(const t of members(n)){
     if(t.cue)continue;
     if(!t.courtesy&&members(prior).some(p=>p.tie&&matchesTone(p,t)))continue;
     previous.set(t.p,t.a);
   }
   prior=n;
 }
 return steps;
}
// Replay only the compressed prefix and the current audio buffer. Every
// backwards edge restores the first entrance, as it does for tempoMap.
export function playingStyles(visits,first=0,score,continuation){
 const entries=new Map(),saved=new Map(),needed=new Set(),result=[];
 const written=score?null:new Map(visits.map(({index,measure})=>[index,measure]));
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
       const prior=score?score[index-1]:written.get(index-1);
       const steps=styles&&trillSteps(measure,events,(voice===1?prior?.events:prior?.layers?.[voice])?.at(-1));
       let {previous,carry,pizz=false,mute,contact,open=0}=state.voices[voice]??{};
       if(last+1!==index)open=0;
       for(const [position,e] of events.entries()){
         // A slur closes the normal articulation gap; unlike a tie it
         // never suppresses the next attack. At an ambiguous intervening
         // chord only explicitly marked tones receive the change.
         let mask=0;
         if(hasSlur(e))for(const [type,id,member] of slurPoints(e)){
           if(type==='stop')open&=~(1<<id);
           else{open|=1<<id;mask|=1<<member}
         }
         if(open&&!e.chord?.length)mask=1;
         const word=e.words?.trim().toLowerCase();
         if(e.soundName||word==='arco'||word==='ord.'||word==='ordinario'){pizz=false;previous=carry=null}
         if(e.soundName){mute=contact=undefined}
         if(word==='con sord.'||word==='con sordino')mute='on';
         if(word==='senza sord.'||word==='senza sordino')mute=undefined;
         if(e.mute)mute=e.mute==='off'?undefined:e.mute;
         if(['sul pont.','sul tasto','ord.','ordinario'].includes(word))contact=word.startsWith('sul ')?word:undefined;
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
         if(styles&&(carry||pizz||mute||contact||e.trillPhase))styles.set(e,{...e,...carry,pizz,mute,contact,
           ...(e.trillPhase?{trillStep:steps.get(e)}:{})});
         if(styles&&mask){
           let target=events[position+1];
           if(!target&&(visits[i+1]?.index??continuation)===index+1){
             const next=visits[i+1]?.measure??score?.[index+1];
             target=(voice===1?next?.events:next?.layers?.[voice])?.[0];
           }
           if(target&&!target.r&&!target.cue)styles.set(e,{...styles.get(e)??e,[joined]:mask});
         }
       }
       // A refill may fall exactly on the barline. Look up only the next
       // physical arrival, never a skipped ending or the start of a loop.
       const from=events.at(-1);
       if(styles&&slides(from)&&(visits[i+1]?.index??continuation)===index+1){
         const next=visits[i+1]?.measure??score?.[index+1];
         const target=(voice===1?next?.events:next?.layers?.[voice])?.[0];
         if(target&&!target.r&&!target.cue)styles.set(from,{...styles.get(from)??from,
           [arrival]:hz(midi(target)+(next.chromatic??0)+12*(target.octave??0))});
       }
       voices[voice]={previous,carry,pizz,mute,contact,open};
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
export function scheduleNote(sound,events,index,t,total,beat,volume,instrument,chromatic,e=events[index],sustain,ratio=1,clock,q=0){
 if(e.r||e.cue)return;
 const marks=marksOf(e),ornament=e.ornament;
 const conventional=marks.find(m=>['turn','inverted-turn','mordent','inverted-mordent'].includes(m));
 const pattern=({up:[-2,0,2,0],down:[2,0,2,0],prall:[0,2,0],
   turn:[2,0,-2,0],'inverted-turn':[-2,0,2,0],mordent:[0,-2,0],'inverted-mordent':[0,2,0]})[ornament??conventional];
 const trill=marks.includes('trill')||ornament==='trill';
 const trillStep=e.trillPhase?e.trillStep??midi({p:e.p+1,a:e.trillAlter??0})-midi(e):2;
 if(e.trillPhase&&trillStep<=0)throw Error('トリルの補助音が主音以下です。調号と補助音の臨時記号を確認してください');
 const tremolo=e.tremolo||(e.effect==='tremolo'||ornament==='picking'?3:0);
 const strikes=pattern?.length??(e.roll?Math.max(2,Math.min(64,Math.round(total*22))):e.trillPhase?Math.max(2,Math.min(64,2*Math.round(total*6))):trill?Math.max(2,Math.min(64,Math.round(total*12))):
   tremolo?Math.max(1,Math.min(64,Math.round(time(e)/2*2**tremolo))):1);
 const {lead,tail,attacks}=graceTiming(e,total,beat),delay=lead+tail;
 const shift=chromatic+12*(e.octave??0)+(e.effect==='harmonics'?12:0);
 let front=t,back=t+total-tail;
 for(const {g,d} of attacks){
   sound(g.after?back:front,hz(midi(g)+shift),d*.95,volume*.75,instrument);
   if(g.after)back+=d;else front+=d;
 }
 const duration=(total-delay)/strikes;
 const metered=clock&&tremolo&&strikes>1&&!delay&&!pattern&&!e.roll&&!trill;
 const point=r=>r===strikes?total:clock(q+time(e)*r/(2*strikes))-clock(q);
 for(let r=0;r<strikes;r++){
   const other=events[index+(e.pair==='start'?1:-1)];
   const swap=e.pair==='stop'&&strikes%2===0;
   const note=e.pair&&other&&(r%2===1)!==swap?other:e;
   if(note.cue)continue;
   const group=[note,...note.chord??[]],audible=group.filter(t=>!t.cue).length;
   let position=-1;
   for(const [member,tone] of group.entries()){
     if(tone.cue)continue;
     position++;
     if(sustain?.[member]===0)continue;
     const exact=metered&&!(sustain?.[member]>total+1e-7);
     const span=exact?point(r+1)-point(r):sustain?.[member]==null?duration:(sustain[member]-delay)/strikes;
     const lag=e.arpeggio?position*Math.min(.045,span*.5/audible):0;
     const pitch=midi(tone)+shift+(pattern?.[r]??(trill&&r%2?trillStep:0));
     const target=slides(e)&&events[index+1];
     const glideTo=target?hz(midi(target)+chromatic+12*(target.octave??0)):e[arrival];
     const length=['slap','pop','ghost'].includes(e.delivery)?.42:e.pizz||['snap-pizzicato','left-pizzicato'].includes(e.tech)?.28:
       e.short||marks.includes('staccatissimo')?.22:marks.includes('staccato')?.4:
       marks.includes('detached-legato')?.72:marks.includes('breath-mark')?.78:e.pedal?1.35:
       marks.includes('tenuto')||strikes===1&&!tone.tie&&(e[joined]&(1<<member))?1:.98;
     const soft=['hammer','pull'].includes(events[index-1]?.delivery);
     const want={short:!!e.short||marks.includes('staccato')||marks.includes('staccatissimo'),pizz:!!e.pizz||['snap-pizzicato','left-pizzicato'].includes(e.tech),
       accent:marks.includes('strong-accent')?2:marks.includes('accent')?1:0,vibrato:!!e.vibrato,mute:e.mute,
       join:!!(e[joined]&(1<<member))||r+1<strikes&&!!(pattern||trill||e.trillPhase),drum:tone.drum};
     const touch=e.delivery==='ghost'?.23:e.delivery==='slap'?1.35:e.delivery==='pop'?1.22:soft?.7:1;
     sound(t+lead+(exact?point(r):r*span)+lag,hz(pitch)*(e.partial??1),(span-lag)*length,
       (marks.includes('strong-accent')?volume*1.5:marks.includes('accent')?volume*1.35:marks.includes('stress')?volume*1.18:marks.includes('unstress')?volume*.82:volume)*touch*ratio**(r/strikes)/Math.sqrt(audible),tone.drum!=null?drumSound(tone.drum):instrument,
       {glideTo,vibrato:e.vibrato,effect:e.effect,mute:e.mute,contact:e.contact,delivery:e.delivery,levelRatio:ratio**(1/strikes),audible,want});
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

import {tempoMap} from './tempo.mjs';
// A cut may be in the next scheduling window. Follow only physically
// adjacent bars while there is still a tail to damp. Never synthesize or
// keep the future notes, even on a multi-million-visit route.
export function releaseTails(sounds,edges,seconds,{route,next,end,visits,bpm,rate,ramps,curves}){
 let until=seconds;
 for(const [start,,duration] of sounds)until=Math.max(until,start+duration);
 let index=visits.at(-1).index;
 lookahead:while(seconds<until-1e-9){
   const ahead=[];
   while(ahead.length<8&&next+ahead.length<end){
     const v=route.at(next+ahead.length);
     if(v.index!==index+1)break;
     ahead.push(v);index++;
   }
   if(!ahead.length){edges.push(seconds);break}
   const prefix=route.prefix(next);
   const timing=tempoMap([...prefix,...ahead],prefix.length,ahead.length,bpm,rate,ramps,curves);
   for(const [i,{measure}] of ahead.entries()){
     const cut=timing.rests[i][0];
     if(cut){edges.push(seconds+cut[0]);break lookahead}
     seconds+=timing.bars[i](measure.events.reduce((q,n)=>q+time(n)/2,0));
     if(seconds>=until-1e-9)break lookahead;
   }
   next+=ahead.length;
 }
 let cursor=0;
 for(const note of sounds){
   while(cursor<edges.length&&edges[cursor]<=note[0]+1e-9)cursor++;
   if(cursor<edges.length)note[2]=Math.min(note[2],edges[cursor]-note[0]);
 }
}
