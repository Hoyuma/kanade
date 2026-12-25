// 軽い音。圧縮した音を端末の中でほどき、止める・動かす・くり返す・速さ・
// パートの大きさを、待たずに変えられるようにする。仕上げの音の <audio> と同じ形で使う。
import {balance,measure} from './part-balance.mjs';
const RATE=24000;
/** Longer pieces would take too much of a phone's memory. */
export const lightLimit=900;
export function lightPlayer({onchange=()=>{},rate=RATE}={}){
 let ac=null,node=null,making=null,data=null,blobs=[],order=0,on=false,at=0,seen=null,speed=1,loop=null,levels=[],own=[],stats=null,length=0,gone=false;
 const send=m=>node?.port.postMessage(m);
 async function decode(){
   const reader=new OfflineAudioContext(1,1,rate),out=[];
   for(const b of blobs){const x=await reader.decodeAudioData(await b.arrayBuffer());length=x.duration;out.push(Array.from({length:Math.min(2,x.numberOfChannels)},(_,c)=>new Float32Array(x.getChannelData(c))))}
   return out;
 }
 /** Unpack the sounds. May be called before the first tap. */
 const load=()=>data??=decode().catch(e=>{data=null;throw e});
 async function engine(){
   const tracks=await load();if(gone)throw Error('閉じました');
   ac=new AudioContext({sampleRate:rate,latencyHint:'interactive'});await ac.audioWorklet.addModule('./light-worklet.mjs');
   const own=ac;node=new AudioWorkletNode(ac,'kanade-light',{numberOfInputs:0,outputChannelCount:[2]});node.connect(ac.destination);
   node.port.onmessage=({data:m})=>{if(m.order!==order||own!==ac)return;if(m.ended){on=false;at=0;seen=null;onchange('ended')}else seen=m};
   // The system took the sound away (a call, another app): that is a stop.
   ac.onstatechange=()=>{if(own===ac&&own.state!=='running'&&on&&!starting){at=time();on=false;seen=null;order++;send({on:false,order});onchange('pause')}};
   // A copy goes to the player; ours is let go. It is unpacked again if ever needed.
   if(tracks.length>1)stats??=tracks.map(t=>measure(t[0],rate,t[1]??t[0]));send({tracks,gains:mix(tracks.length),speed,loop});data=null;
 }
 const mix=n=>stats&&levels.length===n?balance(stats,levels,own):Array(n).fill(1);
 const drop=()=>{const old=ac;node?.port.postMessage({end:true});node?.disconnect();node=null;ac=null;making=null;if(old){old.onstatechange=null;old.close().catch(()=>{})}};
 let starting=false;
 async function ready(){
   if(navigator.audioSession)try{navigator.audioSession.type='playback'}catch{}
   await (making??=engine().catch(e=>{drop();throw e}));
   const go=()=>Promise.race([ac.resume(),new Promise(ok=>setTimeout(ok,900))]);if(ac.state!=='running')await go();
   if(ac.state!=='running'){drop();await (making=engine());await go();if(ac.state!=='running')throw Error('音を始められません。もう一度「再生」を押してください。')}
 }
 function time(){
   if(!on||!seen)return at;const t=seen.at/rate+(ac.currentTime-seen.t-(ac.outputLatency||0))*speed;
   return Math.max(0,Math.min(length||Infinity,loop?Math.max(loop[0],Math.min(loop[1],t)):t));
 }
 return {
   kind:'light',load,
   /** One sound with everything, or [everything else, part 1, …]. */
   set(list){drop();blobs=list;data=null;length=0;on=false;at=0;seen=null;order++;levels=[];own=[];stats=null},
   async play(){
     const mine=++order;on=true;seen=null;starting=true;onchange('play');
     try{await ready()}catch(e){if(mine===order){on=false;onchange('pause')}throw e}finally{starting=false}
     if(mine===order)send({on:true,at:at*rate,order});
   },
   pause(){if(!on)return;at=time();on=false;seen=null;order++;send({on:false,order});onchange('pause')},
   get paused(){return !on},get time(){return time()},get duration(){return length},
   set time(t){at=Math.max(0,length?Math.min(length-.05,t):t);seen=null;order++;if(on)send({at:at*rate,on:true,order})},
   speed(v){if(on&&seen){at=time();seen=null;order++}speed=v;send({speed,...(on?{at:at*rate,order}:{})})},
   loop(l){loop=l;send({loop:l&&l.map(t=>t*rate)})},
   /** One word for every track: '' as it is, 'up' or 'mute'; and what is added to 'up', in decibels. */
   levels(l,d=[]){levels=l;own=d;if(stats)send({gains:mix(l.length)})},
   close(){gone=true;order++;on=false;drop();data=null;blobs=[]}
 };
}
