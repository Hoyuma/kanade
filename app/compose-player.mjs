// Two ways to hear a piece. The finished sound is made by the PC once per
// version. Until it is ready the same player performs a small kit of
// recordings here, so an edit can be heard at once.
import {clock,Q} from './engine-notation.mjs';
import {voices} from './sound-voices.mjs';
import {lightLimit,lightPlayer} from './light-player.mjs';
// Every order (play, stop, move) takes a number. Whatever was still on its way
// for an older number is dropped when it arrives, so the last order wins.
export function player({fetchSound,fetchKit,askRender,onstate}){
 let ac,run=null,seq=0,held=null; // held: the finished sound that is loaded, with the piece it belongs to
 const {context:open,kit,bus,sound,perform}=voices({fetchKit}),context=async()=>ac=await open();
 const nameOf=o=>[o.id,o.version,...o.mute].join('|');
 function click(at,strong,nodes){const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=strong?1500:1000;g.gain.setValueAtTime(.16,at);g.gain.exponentialRampToValueAtTime(.001,at+.05);o.connect(g).connect(ac.destination);o.start(at);o.stop(at+.06);nodes.add(o)}
 function halt(){
   const old=run;run=null;seq++;held?.audio.pause();held?.light?.pause();if(!old)return seq;clearInterval(old.timer);
   // A few milliseconds down to silence, so that stopping does not click. Nothing scheduled later can sound.
   const now=ac?.currentTime??0,buses=[...old.buses?.values()??[]];for(const b of buses){b.gain.cancelScheduledValues(now);b.gain.setTargetAtTime(0,now,.004)}
   for(const n of old.nodes??[])try{n.stop(now+.03)}catch{}setTimeout(()=>{for(const b of buses)b.disconnect()},120);return seq;
 }
 function drop(){if(!held)return;held.light?.close();held.audio.pause();held.audio.removeAttribute('src');held.audio.load();URL.revokeObjectURL(held.url);held=null}
 // Who plays what and when is worked out once per state of the music. A piece is
 // never changed in place, so stopping, moving and playing again reuse it.
 const worked=new WeakMap();
 function takesOf(piece){
   if(!worked.has(piece))worked.set(piece,piece.parts.filter(p=>p.notes.length).flatMap(p=>perform(piece,p,{light:true}).map(v=>({v,p:p.id,t:v.synth?Math.max(0,v.when):v.start}))).sort((a,b)=>a.t-b.t));
   return worked.get(piece);
 }
 async function draft(o,from){
   const id=seq,{piece}=o;await context();if(id!==seq)return;await Promise.all([...new Set(piece.parts.filter(p=>p.notes.length).map(p=>p.inst))].map(kit));if(id!==seq)return;
   const sec=clock(piece),nodes=new Set(),buses=new Map(piece.parts.map(p=>[p.id,bus(p.inst,piece.mix[p.id])])),takes=takesOf(piece);
   const lead=o.count?(sec(piece.starts[2])-sec(0))||2:0,zero=ac.currentTime+.12+lead-from,end=sec(piece.end)+2.5;let next=0;
   for(const [pid,b] of buses)b.gain.value=o.mute.includes(pid)?0:1;
   const beats=[];if(o.click)for(let t=0;t<piece.end;t+=Q)beats.push([sec(t),piece.starts.includes(t)]);if(lead){const step=sec(Q);for(let t=0;t<lead-.01;t+=step)click(zero+from-lead+t,t<.01,nodes)}
   let beat=beats.findIndex(b=>b[0]>=from-.001);
   const fill=()=>{const now=ac.currentTime-zero,until=now+1.4;
     while(next<takes.length&&takes[next].t<until){const {v,p,t}=takes[next++],long=v.synth?v.dur:v.hold;if(t+long<Math.max(from,now)+.02)continue;const start=Math.max(t,from,now+.01);sound(v,buses.get(p),zero+start,start-t,nodes)}
     while(beat>=0&&beat<beats.length&&beats[beat][0]<until)click(zero+beats[beat][0],beats[beat++][1],nodes);
     if(now>end)stop();};
   run={kind:'draft',nodes,buses,zero,o,position:()=>ac.currentTime-zero-(ac.outputLatency||0)};fill();run.timer=setInterval(fill,250);onstate();
 }
 /** Load the finished sound of this piece and version. False when a newer order came. */
 async function finished(o,id){
   const name=nameOf(o);if(held?.name===name)return true;
   const b=await fetchSound(o.version,o.mute,o.id);if(id!==seq)return false;
   // A fresh element each time: nothing of the sound before can come back.
   const audio=new Audio(),url=URL.createObjectURL(b);
   try{await new Promise((ok,no)=>{audio.onloadedmetadata=ok;audio.onerror=()=>no(Error('仕上げの音を再生できません'));audio.src=url})}catch(e){URL.revokeObjectURL(url);throw e}
   if(id!==seq){audio.removeAttribute('src');URL.revokeObjectURL(url);return false}
   drop();held={name,audio,url,blob:b};audio.onended=()=>{if(run?.audio===audio)stop()};return true;
 }
 async function start(o,from){
   // 軽い音: the same finished sound, unpacked, so that its speed can be changed.
   if(o.way==='light'&&held.audio.duration<=lightLimit){
     const id=halt(),mine=held;if(!mine.light){mine.light=lightPlayer({rate:held.audio.duration>300?24000:48000,onchange:what=>{if(run?.light===mine.light&&(what==='ended'||what==='pause'&&!run.leaving))stop()}});mine.light.set([mine.blob])}
     const l=mine.light;l.speed(o.speed??1);l.time=from;run={kind:'light',o,light:l,position:()=>l.time};onstate();
     try{await l.play()}catch(e){if(id!==seq)return;halt();onstate();throw e}
     if(id!==seq&&run?.light!==l)l.pause();return;
   }
   const id=halt(),{audio}=held;audio.currentTime=from;run={kind:'final',o,audio,position:()=>audio.currentTime};onstate();
   try{await audio.play()}catch(e){if(id!==seq)return;halt();onstate();throw e}
   if(id!==seq&&run?.audio!==audio)audio.pause();
 }
 function stop(){halt();onstate()}
 /** A new speed takes effect at once, from the place that sounds. */
 const speed=v=>{if(run?.light){run.o={...run.o,speed:v};run.light.speed(v)}};
 return {
   playing:()=>!!run,kind:()=>run?.kind??null,position:()=>run?run.position():null,piece:()=>run?.o.piece??null,stop,speed,
   /** o: id and piece, version (null while unsaved), mute, click, count. */
   async play(o,from=0){
     const id=halt();onstate();const late=()=>id!==seq;
     if(!o.click&&o.version&&held?.name===nameOf(o))return start(o,from);
     try{
     if(!o.click&&o.version&&!o.silent){const r=await askRender(o.version,o.mute,o.id);if(late())return;if(r.state==='ready'){if(await finished(o,id)&&!late())return start(o,from);return}if(r.state==='none')throw Error('音源の準備がまだです。設定を確認してください')}
     await draft(o,from);
     }catch(e){if(late())return;throw e}
     if(late())return;
     // The finished sound takes over at the same moment of the music.
     const mine=seq;if(!o.click&&o.version&&!o.silent)(async()=>{for(let n=0;n<240;n++){await new Promise(ok=>setTimeout(ok,700));if(mine!==seq)return;const r=await askRender(o.version,o.mute,o.id);if(mine!==seq)return;if(r.state==='error')return onstate(r.error);if(r.state==='ready'){if(await finished(o,mine)&&mine===seq&&run)await start(o,Math.max(0,run.position()));return}}})().catch(e=>{if(mine===seq)onstate(e.message)});
   },
   mute(list){if(run?.kind==='draft')for(const [id,b] of run.buses)b.gain.setTargetAtTime(list.includes(id)?0:1,ac.currentTime,.02)},
   async note(piece,part,n){try{await context();await kit(part.inst);const one={...piece,parts:[{...part,notes:[{...n,at:0,dur:Math.min(n.dur,2*Q)}]}]},b=bus(part.inst,piece.mix[part.id]),nodes=new Set();for(const v of perform(one,one.parts[0],{light:true}))sound(v,b,ac.currentTime+.01+(v.synth?v.when:v.start),0,nodes);setTimeout(()=>b.disconnect(),5000)}catch{}}
 };
}
