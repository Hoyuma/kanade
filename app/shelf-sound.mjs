// The practice player keeps its own time; here its sounds are handed to the
// engine. Loaded only on the PC, where the recordings are.
import {instruments} from './engine-library.mjs';
import {live} from './engine-live.mjs';
import {voices} from './sound-voices.mjs';
import {eventOf} from './sound-choice.mjs';
import {toneOf} from './ensemble-play.mjs';
const post=async(url,body,raw)=>{const r=await fetch(url,{method:'POST',headers:{'x-kanade':'1'},body:JSON.stringify(body)});if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'この PC の音源につながりません');return raw?new Uint8Array(await r.arrayBuffer()):r.json()};
// A few instruments get the fuller kit. An orchestra gets the small one.
const makers=new Map();
const maker=fine=>{if(!makers.has(fine))makers.set(fine,voices({fetchKit:inst=>post('/vault/compose-kit',{inst,fine},true)}));return makers.get(fine)};
export const recorded=inst=>{const d=instruments[inst];return !d.patch&&!d.synth&&(!d.strokes||Object.values(d.strokes).some(v=>!v.patch))};
export const nameOf=inst=>instruments[inst].name;
const cutoff={on:2200,cup:1700,straight:3400,bucket:1100,harmon:2600,stop:1300};
/** Ready to play: `insts` are loaded, `play` takes the sounds of the old player. */
export async function shelfSound(ac,insts,{part,parts=1}={}){
 const list=[...new Set(insts)],fine=list.filter(recorded).length<=3,engine=maker(fine),light=fine?'fine':true;
 if(list.some(recorded)&&!(await post('/vault/compose',{action:'ready'})).ready)throw Error('録音の準備がまだです。「作曲」の「音源を準備する」で取得できます');
 await Promise.all(list.map(engine.kit));await engine.context(ac);
 // As loud as the old sound was. One player sits in front, an ensemble on its chairs.
 engine.level(Math.max(.55,2/Math.sqrt(parts)));
 const seat=parts>1?{}:{pan:0,depth:.15};
 for(const inst of list){const d=instruments[inst];for(const key of Object.values(d.arts??{}))if(!engine.index.groups[key])throw Error(d.name+'の録音がありません。「作曲」の「追加の録音を取得する」で足せます')}
 const buses=new Map(),tails=new Map();
 function busOf(e,id){
   // A mute, the bow's place and a flutter colour the sound after it is made.
   const real=instruments[e.inst].arts,hz=e.mute&&!(real?.mute||e.mute==='harmon'&&real?.harmon)?cutoff[e.mute]:e.contact?(e.contact==='sul pont.'?-1500:1500):e.delivery==='ghost'?700:0,flutter=e.delivery==='flutter';
   const key=[id,e.inst,hz,flutter].join();if(buses.has(key))return buses.get(key);
   const out=engine.bus(e.inst,seat);let head=out;const nodes=[];
   if(flutter){const gate=ac.createGain(),mod=ac.createOscillator(),depth=ac.createGain();gate.gain.value=.58;mod.frequency.value=25;depth.gain.value=.4;mod.connect(depth).connect(gate.gain);mod.start();gate.connect(head);head=gate;nodes.push(mod)}
   if(hz){const f=ac.createBiquadFilter();f.type=hz<0?'highshelf':'lowpass';f.frequency.value=Math.abs(hz);f.gain.value=5;f.connect(head);head=f}
   const b={head,out,nodes};buses.set(key,b);return b;
 }
 return {
   /** Give the next sounds their voices. offset: seconds from their zero to the clock. */
   prepare(sounds,offset=0){
     const groups=new Map();
     for(const s of sounds){
       if(!s[4]){s.voices=null;continue} // a click
       const e=eventOf(s,{part:s.from?.sheet?s[4]===toneOf(s.from.sheet)?s.from.sheet.name:undefined:s[4]===part?.tone?part.name:undefined});e.at+=offset;e.source=s;
       const key=(s.from?.part??0)+'/'+e.inst;e.id=key;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(e);
     }
     for(const [key,events] of groups){
       const before=tails.get(key)??[],made=live(events,events[0].inst,engine.index,{light,before});
       events.forEach((e,i)=>{for(const v of made[i])if(e.bend)v.bend=e.bend;e.source.voices={e,list:made[i]}});
       // The last attack of every line is remembered for a slur across the seam.
       const last=new Map();for(const e of [...before,...events]){const p=last.get(e.lane);if(!p||p[0].at<e.at-1e-6)last.set(e.lane,[e]);else p.push(e)}
       tails.set(key,[...last.values()].flat());
     }
   },
   /** Sound one of them. at: its time on the clock of the context. */
   play(sound,at,nodes){
     const {e,list}=sound.voices,b=busOf(e,sound.from?.part??0);
     for(const v of list){const begin=at+v.lead,now=ac.currentTime+.003,start=Math.max(begin,now);engine.sound(v,b.head,start,start-begin,nodes)}
   },
   end(){for(const b of buses.values()){for(const n of b.nodes)try{n.stop()}catch{}setTimeout(()=>b.out.disconnect(),2500)}buses.clear();tails.clear()}
 };
}
