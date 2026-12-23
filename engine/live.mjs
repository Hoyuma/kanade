// A performance that is already decided: every attack has its second, pitch,
// length and loudness, as a practice player works them out from repeats, tempo
// changes and ornaments. Only the sound is chosen here. Nothing is moved.
import {instruments} from './library.mjs';
import {Q} from './notation.mjs';
import {perform} from './perform.mjs';
const far=1e9;
/** The articulation an instrument really has for what the page asks. */
export function artFor(def,want={}){
 const has=a=>!!(def.arts?.[a]||def.styles?.[a]);
 if(want.pizz&&has('pizz'))return 'pizz';
 if(want.mute==='harmon'&&has('harmon'))return 'harmon';
 if(want.mute&&has('mute')&&def.family!=='エレキ・ギター')return 'mute';
 if(want.short&&!def.keys&&!def.ring&&!def.hit)return has('stac')?'stac':has('spic')?'spic':'sus';
 if(want.vibrato&&has('vib'))return 'vib';
 return 'sus';
}
/** events: {at,dur (seconds),midi,vel,to (0–1),lane,want,join,stroke}. `before` are
 *  the last events of the previous call, so a slur goes on across the seam.
 *  Returns the voices of every event, in the order of the events. */
export function live(events,inst,index,{light=true,before=[]}={}){
 const def=instruments[inst];if(!def)throw Error('楽器を確認してください');
 const all=[...before,...events];if(!all.length)return [];
 const origin=Math.min(...all.map(e=>e.at))-1;
 const last=new Map(),notes=all.map((e,i)=>{
   const lane=e.lane??1,prior=last.get(lane),want=e.want??{};let art=artFor(def,want);
   // A slur or a trill joins this note to the one that has just ended.
   if(prior&&art==='sus'&&!def.strokes&&prior.some(p=>p.join&&Math.abs(p.at+p.dur-e.at)<.03)&&(def.styles?def.styles.leg:!def.hit&&!def.ring&&!def.keys))art='leg';
   if(!prior||Math.abs(prior[0].at-e.at)>1e-6)last.set(lane,[e]);else prior.push(e);
   return {id:'live.'+i,at:(e.at-origin)*Q,dur:Math.max(1e-3,e.dur)*Q,midi:e.midi,layer:lane,art,
     ...(def.strokes?{stroke:e.stroke}:{}),...(want.accent?{accent:want.accent}:{}),
     play:{vel:e.vel*100,to:(e.to??e.vel)*100,...(want.vibrato&&art!=='vib'?{vib:100}:{})}};
 });
 const piece={title:'live',exact:true,meters:[],tempos:[{bar:1,end:1,from:60,to:60,ramp:false}],starts:[0,0,far],bars:1,end:far,mix:{live:{human:0,tune:0}}};
 const by=new Map(notes.map((n,i)=>[n.id,i-before.length])),out=events.map(()=>[]);
 for(const v of perform(piece,{id:'live',inst,notes,dynamics:[]},index,{light})){
   const i=by.get(v.id);if(i<0)continue;
   // Times are kept relative to the attack that was asked for.
   const at=events[i].at-origin,from=v.synth?v.when:v.curveFrom;
   v.onset=from-at;v.lead=(v.synth?v.when:v.start)-at;
   if(v.synth)v.when-=at;else{v.start-=at;v.curveFrom-=at}
   out[i].push(v);
 }
 return out;
}
