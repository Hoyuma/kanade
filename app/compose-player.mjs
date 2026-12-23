// Two ways to hear a piece. The finished sound is made by the PC once per
// version. Until it is ready the same player performs a small kit of
// recordings here, so an edit can be heard at once.
import {clock,Q} from './engine-notation.mjs';
import {perform} from './engine-perform.mjs';
import {instruments} from './engine-library.mjs';
import {synth} from './engine-synth.mjs';
import {hall} from './engine-render.mjs';
const amp=x=>10**(x/20);
export function player({fetchSound,fetchKit,askRender,onstate}){
 let ac,index={groups:{}},master,wet,run=null,seq=0,url=null,key='';const kits=new Map(),buffers=new Map(),made=new Map(),audio=new Audio();
 async function context(){
   ac??=new AudioContext();if(ac.state!=='running')await ac.resume();
   if(!master){const limit=ac.createDynamicsCompressor();limit.threshold.value=-8;limit.ratio.value=8;limit.attack.value=.004;master=ac.createGain();master.gain.value=.55;master.connect(limit).connect(ac.destination);
     wet=ac.createConvolver();const [l,r]=hall(1.9,ac.sampleRate),b=ac.createBuffer(2,l.length,ac.sampleRate);b.copyToChannel(l,0);b.copyToChannel(r,1);wet.normalize=false;wet.buffer=b;wet.connect(master)}
   return ac;
 }
 const kit=inst=>{
   if(instruments[inst].synth||instruments[inst].patch)return Promise.resolve();
   if(!kits.has(inst))kits.set(inst,(async()=>{const b=await fetchKit(inst),n=b.indexOf(10),head=JSON.parse(new TextDecoder().decode(b.subarray(0,n))),pcm=new Int16Array(b.slice(n+1).buffer);for(const g of Object.values(head.groups))for(const t of g.takes)t.data=pcm.subarray(t.offset,t.offset+t.frames);Object.assign(index.groups,head.groups)})().catch(e=>{kits.delete(inst);throw e}));
   return kits.get(inst);
 };
 const bufferOf=t=>{if(!buffers.has(t)){const b=ac.createBuffer(1,t.data.length,t.rate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=t.data[i]/32768;buffers.set(t,b)}return buffers.get(t)};
 const synthOf=v=>{const id=[v.key??v.synth,v.midi,v.from,Math.round((v.beat??0)*100),Math.round(v.dur*8),Math.round(v.curve[0]*6)].join();if(!made.has(id)){const [l,r]=synth(v.synth,v,ac.sampleRate),b=ac.createBuffer(2,l.length,ac.sampleRate);b.copyToChannel(l,0);b.copyToChannel(r,1);made.set(id,b);if(made.size>240)made.delete(made.keys().next().value)}return made.get(id)};
 function bus(piece,part){
   const m=piece.mix[part.id]??{},def=instruments[part.inst],depth=m.depth??def.seat[1],g=ac.createGain(),level=ac.createGain(),pan=ac.createStereoPanner(),send=ac.createGain();
   level.gain.value=amp((m.gain??0)-depth*2.5);pan.pan.value=Math.max(-1,Math.min(1,(m.pan??def.seat[0])*.8));send.gain.value=(.2+.34*depth)*(m.wet??def.wet??1)*.8;
   let head=g;if(def.amp){const w=ac.createWaveShaper(),lo=ac.createBiquadFilter(),out=ac.createGain(),k={clean:1.5,drive:60,lead:40,bass:4}[def.amp],c=new Float32Array(1025);for(let i=0;i<1025;i++)c[i]=Math.tanh((i/512-1)*k)*(k>10?.16:.8);w.curve=c;lo.type='lowpass';lo.frequency.value={clean:6000,drive:4300,lead:4800,bass:3800}[def.amp];g.connect(w).connect(lo).connect(out);head=out}head.connect(level).connect(pan).connect(master);pan.connect(send).connect(wet);return g;
 }
 // One take: pitch by speed, loudness along the curve, a loop while it is held.
 function sound(v,out,at,skip,nodes){
   const src=ac.createBufferSource(),g=ac.createGain(),env=ac.createGain(),length=(v.synth?v.patch?.hit?Math.max(.05,synthOf(v).duration):v.dur:v.hold)-skip,release=Math.min(v.synth?3:v.release,3);if(length<=0)return;
   if(v.synth)src.buffer=synthOf(v);else{src.buffer=bufferOf(v.take);src.playbackRate.value=v.ratio;if(v.glide)src.playbackRate.setValueAtTime(v.ratio*2**(v.glide/12),at),src.playbackRate.setTargetAtTime(v.ratio,at,.032);if(v.take.loop&&v.move){src.loop=true;src.loopStart=v.take.loop[0]/v.take.rate;src.loopEnd=v.take.loop[1]/v.take.rate}}
   const from=(v.synth?v.when:v.start)+skip,a=v.synth?v.when:v.curveFrom,d=v.synth?v.dur:v.curveDur,n=Math.max(2,Math.min(64,Math.ceil(length/.06))),curve=new Float32Array(n);
   for(let i=0;i<n;i++){const x=Math.min(1,Math.max(0,(from+length*i/(n-1)-a)/d))*(v.curve.length-1),k=Math.min(v.curve.length-2,x|0);curve[i]=amp(v.gain-v.range*(1-(v.curve[k]+(v.curve[k+1]-v.curve[k])*(x-k))))}
   g.gain.setValueCurveAtTime(curve,at,Math.max(.01,length));
   const rise=skip?.02:v.synth?.002:Math.max(.002,Math.min(v.fadeIn,length*.5));env.gain.setValueAtTime(0,at);env.gain.linearRampToValueAtTime(1,at+rise);
   if(!v.synth){env.gain.setValueAtTime(1,at+Math.max(rise,length));env.gain.linearRampToValueAtTime(0,at+Math.max(rise,length)+release)}
   src.connect(g).connect(env).connect(out);let offset=v.synth?skip:v.skip+skip*v.ratio;if(src.loop&&offset>src.loopEnd)offset=src.loopStart+(offset-src.loopStart)%(src.loopEnd-src.loopStart);
   if(offset>=src.buffer.duration)return;
   src.start(at,offset);src.stop(at+length+release+.05);nodes.add(src);src.onended=()=>nodes.delete(src);
 }
 function click(at,strong,nodes){const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=strong?1500:1000;g.gain.setValueAtTime(.16,at);g.gain.exponentialRampToValueAtTime(.001,at+.05);o.connect(g).connect(ac.destination);o.start(at);o.stop(at+.06);nodes.add(o)}
 function halt(){seq++;if(run){clearInterval(run.timer);for(const n of run.nodes??[])try{n.stop()}catch{}for(const b of run.buses?.values()??[])b.disconnect();run=null}audio.pause()}
 async function draft(o,from){
   const id=seq,{piece}=o;await context();await Promise.all([...new Set(piece.parts.filter(p=>p.notes.length).map(p=>p.inst))].map(kit));if(id!==seq)return;
   const sec=clock(piece),nodes=new Set(),buses=new Map(piece.parts.map(p=>[p.id,bus(piece,p)])),voices=piece.parts.filter(p=>p.notes.length).flatMap(p=>perform(piece,p,index,{light:true}).map(v=>({v,p:p.id,t:v.synth?Math.max(0,v.when):v.start}))).sort((a,b)=>a.t-b.t);
   const lead=o.count?(sec(piece.starts[2])-sec(0))||2:0,zero=ac.currentTime+.12+lead-from,end=sec(piece.end)+2.5;let next=0;
   for(const [pid,b] of buses)b.gain.value=o.mute.includes(pid)?0:1;
   const beats=[];if(o.click)for(let t=0;t<piece.end;t+=Q)beats.push([sec(t),piece.starts.includes(t)]);if(lead){const step=sec(Q);for(let t=0;t<lead-.01;t+=step)click(zero+from-lead+t,t<.01,nodes)}
   let beat=beats.findIndex(b=>b[0]>=from-.001);
   const fill=()=>{const now=ac.currentTime-zero,until=now+1.4;
     while(next<voices.length&&voices[next].t<until){const {v,p,t}=voices[next++],long=v.synth?v.dur:v.hold;if(t+long<Math.max(from,now)+.02)continue;const start=Math.max(t,from,now+.01);sound(v,buses.get(p),zero+start,start-t,nodes)}
     while(beat>=0&&beat<beats.length&&beats[beat][0]<until)click(zero+beats[beat][0],beats[beat++][1],nodes);
     if(now>end)stop();};
   run={kind:'draft',nodes,buses,zero,o,position:()=>ac.currentTime-zero-(ac.outputLatency||0)};fill();run.timer=setInterval(fill,250);onstate();
 }
 async function finished(o,name){
   if(name!==key){const id=seq,b=await fetchSound(o.version,o.mute);if(id!==seq)return false;if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(b);audio.src=url;key=name;await new Promise((ok,no)=>{audio.onloadedmetadata=ok;audio.onerror=()=>no(Error('仕上げの音を再生できません'))})}
   return true;
 }
 async function start(o,from){halt();audio.currentTime=from;await audio.play();run={kind:'final',o,position:()=>audio.currentTime};onstate()}
 audio.onended=()=>stop();
 function stop(){halt();onstate()}
 return {
   playing:()=>!!run,kind:()=>run?.kind??null,position:()=>run?run.position():null,stop,
   /** o: piece, version (null while unsaved), mute, click, count. */
   async play(o,from=0){
     halt();const id=seq,name=o.version+'|'+o.mute.join();onstate();
     if(!o.click&&o.version&&name===key)return start(o,from);
     if(!o.click&&o.version&&!o.silent){const r=await askRender(o.version,o.mute);if(id!==seq)return;if(r.state==='ready'&&await finished(o,name))return start(o,from);if(r.state==='none')throw Error('音源の準備がまだです。設定を確認してください')}
     await draft(o,from);
     // The finished sound takes over at the same moment of the music.
     const mine=seq;if(!o.click&&o.version&&!o.silent)(async()=>{for(let n=0;n<240;n++){await new Promise(ok=>setTimeout(ok,700));if(mine!==seq)return;const r=await askRender(o.version,o.mute);if(mine!==seq)return;if(r.state==='error')return onstate(r.error);if(r.state==='ready'){if(await finished(o,name)&&mine===seq&&run)await start(o,Math.max(0,run.position()));return}}})().catch(e=>onstate(e.message));
   },
   mute(list){if(run?.kind==='draft')for(const [id,b] of run.buses)b.gain.setTargetAtTime(list.includes(id)?0:1,ac.currentTime,.02)},
   async note(piece,part,n){try{await context();await kit(part.inst);const one={...piece,parts:[{...part,notes:[{...n,at:0,dur:Math.min(n.dur,2*Q)}]}]},b=bus(one,part),nodes=new Set();for(const v of perform(one,one.parts[0],index,{light:true}))sound(v,b,ac.currentTime+.01+(v.synth?v.when:v.start),0,nodes);setTimeout(()=>b.disconnect(),5000)}catch{}}
 };
}
