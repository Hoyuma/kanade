// Recordings and patches of the sound engine, played through Web Audio. Used by
// 作曲 for its draft and by the practice screens. The engine decides what is
// played; this file only makes it audible at once.
import {perform} from './engine-perform.mjs';
import {instruments} from './engine-library.mjs';
import {synth} from './engine-synth.mjs';
import {hall} from './engine-render.mjs';
const amp=x=>10**(x/20);let tail;
export function voices({fetchKit,create=()=>new AudioContext(),level=.55}){
 let ac,master,wet;const index={groups:{}},kits=new Map(),buffers=new Map(),made=new Map();
 /** Attach to a context, or make one. Loaded recordings are kept when it changes. */
 async function context(own){
   if(own&&own!==ac){ac=own;master=null;made.clear()}
   ac??=create();if(ac.state==='suspended'&&ac.resume&&!ac.startRendering)await ac.resume();
   if(!master){const limit=ac.createDynamicsCompressor();limit.threshold.value=-8;limit.ratio.value=8;limit.attack.value=.004;master=ac.createGain();master.gain.value=level;master.connect(limit).connect(ac.destination);
     if(tail?.rate!==ac.sampleRate)tail={rate:ac.sampleRate,ir:hall(1.9,ac.sampleRate)};
     wet=ac.createConvolver();const [l,r]=tail.ir,b=ac.createBuffer(2,l.length,ac.sampleRate);b.copyToChannel(l,0);b.copyToChannel(r,1);wet.normalize=false;wet.buffer=b;wet.connect(master)}
   return ac;
 }
 const kit=inst=>{
   if(instruments[inst].synth||instruments[inst].patch)return Promise.resolve();
   if(!kits.has(inst))kits.set(inst,(async()=>{const b=await fetchKit(inst),n=b.indexOf(10),head=JSON.parse(new TextDecoder().decode(b.subarray(0,n))),pcm=new Int16Array(b.slice(n+1).buffer);for(const g of Object.values(head.groups??{}))for(const t of g.takes)t.data=pcm.subarray(t.offset,t.offset+t.frames);Object.assign(index.groups,head.groups)})().catch(e=>{kits.delete(inst);throw e}));
   return kits.get(inst);
 };
 const bufferOf=t=>{if(!buffers.has(t)){const b=ac.createBuffer(1,t.data.length,t.rate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=t.data[i]/32768;buffers.set(t,b)}return buffers.get(t)};
 const synthOf=v=>{const id=[v.key??v.synth,v.midi,v.from,Math.round((v.beat??0)*100),Math.round(v.dur*8),Math.round(v.curve[0]*6)].join();if(!made.has(id)){const [l,r]=synth(v.synth,v,ac.sampleRate),b=ac.createBuffer(2,l.length,ac.sampleRate);b.copyToChannel(l,0);b.copyToChannel(r,1);made.set(id,b);if(made.size>240)made.delete(made.keys().next().value)}return made.get(id)};
 /** The strip of one part: its amplifier, seat and share of the hall. */
 function bus(inst,m={}){
   const def=instruments[inst],depth=m.depth??def.seat[1],g=ac.createGain(),strip=ac.createGain(),pan=ac.createStereoPanner(),send=ac.createGain();
   strip.gain.value=amp((m.gain??0)-depth*2.5);pan.pan.value=Math.max(-1,Math.min(1,(m.pan??def.seat[0])*.8));send.gain.value=(.2+.34*depth)*(m.wet??def.wet??1)*.8;
   let head=g;if(def.amp){const w=ac.createWaveShaper(),lo=ac.createBiquadFilter(),out=ac.createGain(),k={clean:1.5,crunch:14,drive:60,lead:40,bass:4}[def.amp],c=new Float32Array(1025);for(let i=0;i<1025;i++)c[i]=Math.tanh((i/512-1)*k)*(k>10?.16:.8);w.curve=c;lo.type='lowpass';lo.frequency.value={clean:6000,crunch:5000,drive:4300,lead:4800,bass:3800}[def.amp];g.connect(w).connect(lo).connect(out);head=out}head.connect(strip).connect(pan).connect(master);pan.connect(send).connect(wet);return g;
 }
 // One take: pitch by speed, loudness along the curve, a loop while it is held.
 // bend: semitones reached at the end, for slides.
 function sound(v,out,at,skip,nodes){
   const src=ac.createBufferSource(),g=ac.createGain(),env=ac.createGain(),length=(v.synth?v.patch?.hit?Math.max(.05,synthOf(v).duration):v.dur:v.hold)-skip,release=Math.min(v.synth?3:v.release,3);if(length<=0)return;
   if(v.synth)src.buffer=synthOf(v);else{src.buffer=bufferOf(v.take);src.playbackRate.value=v.ratio;if(v.cents&&src.detune)src.detune.value=v.cents;if(v.glide)src.playbackRate.setValueAtTime(v.ratio*2**(v.glide/12),at),src.playbackRate.setTargetAtTime(v.ratio,at,.032);if(v.take.loop&&v.move){src.loop=true;src.loopStart=v.take.loop[0]/v.take.rate;src.loopEnd=v.take.loop[1]/v.take.rate}}
   if(v.bend){const rate=v.synth?1:v.ratio;src.playbackRate.setValueAtTime(rate,at);src.playbackRate.exponentialRampToValueAtTime(rate*2**(v.bend/12),at+length)}
   const from=(v.synth?v.when:v.start)+skip,a=v.synth?v.when:v.curveFrom,d=v.synth?v.dur:v.curveDur,n=Math.max(2,Math.min(64,Math.ceil(length/.06))),curve=new Float32Array(n);
   for(let i=0;i<n;i++){const x=Math.min(1,Math.max(0,(from+length*i/(n-1)-a)/d))*(v.curve.length-1),k=Math.min(v.curve.length-2,x|0),lev=v.curve[k]+(v.curve[k+1]-v.curve[k])*(x-k);curve[i]=amp(v.gain-v.range*(1-lev));
     if(v.fade){const u=Math.min(1,Math.max(0,(lev-v.fade[1])/(v.fade[2]-v.fade[1]))),w=u*u*(3-2*u);curve[i]*=v.fade[0]?Math.cos(w*Math.PI/2):Math.sin(w*Math.PI/2)}}
   if(v.fade&&curve.every(x=>x<1e-5))return;
   g.gain.setValueCurveAtTime(curve,at,Math.max(.01,length));
   const rise=skip?.02:v.synth?.002:Math.max(.002,Math.min(v.fadeIn,length*.5));env.gain.setValueAtTime(0,at);env.gain.linearRampToValueAtTime(1,at+rise);
   if(!v.synth){env.gain.setValueAtTime(1,at+Math.max(rise,length));env.gain.linearRampToValueAtTime(0,at+Math.max(rise,length)+release)}
   let last=env;if(v.damp||v.tone<0){const lp=ac.createBiquadFilter();lp.type='lowpass';lp.frequency.value=Math.min(18000,9000*2**(v.tone??0));env.connect(lp);last=lp;if(v.damp)g.gain.cancelScheduledValues(at),g.gain.setValueAtTime(curve[0],at),g.gain.setTargetAtTime(0,at,v.damp)}
   src.connect(g).connect(env);last.connect(out);let offset=v.synth?skip:v.skip+skip*v.ratio;if(src.loop&&offset>src.loopEnd)offset=src.loopStart+(offset-src.loopStart)%(src.loopEnd-src.loopStart);
   if(offset>=src.buffer.duration)return;
   src.start(at,offset);src.stop(at+length+release+.05);nodes.add(src);src.onended=()=>nodes.delete(src);
 }
 return {context,kit,bus,sound,index,level(x){level=x;if(master)master.gain.value=x},perform:(piece,part,options)=>perform(piece,part,index,options)};
}
