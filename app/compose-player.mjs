// Two ways to hear a piece. The finished sound is made by the PC once per
// version. Until it is ready the same player performs a small kit of
// recordings here, so an edit can be heard at once.
import {clock,Q} from './engine-notation.mjs';
import {voices} from './sound-voices.mjs';
export function player({fetchSound,fetchKit,askRender,onstate}){
 let ac,run=null,seq=0,url=null,key='';const audio=new Audio();
 const {context:open,kit,bus,sound,perform}=voices({fetchKit}),context=async()=>ac=await open();
 function click(at,strong,nodes){const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=strong?1500:1000;g.gain.setValueAtTime(.16,at);g.gain.exponentialRampToValueAtTime(.001,at+.05);o.connect(g).connect(ac.destination);o.start(at);o.stop(at+.06);nodes.add(o)}
 function halt(){seq++;if(run){clearInterval(run.timer);for(const n of run.nodes??[])try{n.stop()}catch{}for(const b of run.buses?.values()??[])b.disconnect();run=null}audio.pause()}
 async function draft(o,from){
   const id=seq,{piece}=o;await context();await Promise.all([...new Set(piece.parts.filter(p=>p.notes.length).map(p=>p.inst))].map(kit));if(id!==seq)return;
   const sec=clock(piece),nodes=new Set(),buses=new Map(piece.parts.map(p=>[p.id,bus(p.inst,piece.mix[p.id])])),takes=piece.parts.filter(p=>p.notes.length).flatMap(p=>perform(piece,p,{light:true}).map(v=>({v,p:p.id,t:v.synth?Math.max(0,v.when):v.start}))).sort((a,b)=>a.t-b.t);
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
   async note(piece,part,n){try{await context();await kit(part.inst);const one={...piece,parts:[{...part,notes:[{...n,at:0,dur:Math.min(n.dur,2*Q)}]}]},b=bus(part.inst,piece.mix[part.id]),nodes=new Set();for(const v of perform(one,one.parts[0],{light:true}))sound(v,b,ac.currentTime+.01+(v.synth?v.when:v.start),0,nodes);setTimeout(()=>b.disconnect(),5000)}catch{}}
 };
}
