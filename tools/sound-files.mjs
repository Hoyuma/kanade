// Where recordings and finished parts lie on this computer.
import {closeSync,existsSync,openSync,readFileSync,readSync,renameSync,statSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {soundHome} from './sounds.mjs';
import {myFile,myGroups} from './my-sounds.mjs';
const list=()=>join(soundHome,'ready','index.json');
export const soundsReady=()=>existsSync(list());
export const cache=()=>join(soundHome,'cache');
export const openStem=file=>{const b=readFileSync(file),head=b.readUInt32LE(0),meta=JSON.parse(b.toString('utf8',4,4+head)),n=meta.length,at=4+head+(4-(4+head)%4)%4,f=new Float32Array(b.buffer.slice(b.byteOffset+at,b.byteOffset+at+n*8));return {...meta,L:f.subarray(0,n),R:f.subarray(n)}};
const STEP=.005;
/** How each recorded attack grows, in 5 ms steps around its onset. The player
 *  reads from it when a note will be heard to begin. */
function rises(file,group){
 const f=openSync(file,'r');
 try{return group.takes.map(t=>{
   const from=Math.max(0,t.onset-.25),n=Math.max(0,Math.min(150,Math.floor((t.frames/t.rate-from)/STEP))),hop=Math.round(t.rate*STEP),b=Buffer.alloc(n*hop*4);
   readSync(f,b,0,b.length,t.offset+Math.round(from*t.rate)*4);const s=new Int16Array(b.buffer,b.byteOffset,b.length/2),e=[];let top=1;
   for(let k=0;k<n;k++){let q=0;for(let i=k*hop*2;i<(k+1)*hop*2;i++)q+=s[i]*s[i];const v=Math.sqrt(q/hop/2);e.push(v);top=Math.max(top,v)}
   return {from:Math.round(from*1000)/1000,e:e.map(v=>Math.round(v/top*250))};
 })}finally{closeSync(f)}
}
let kept;
export function index(){
 const i=soundsReady()?JSON.parse(readFileSync(list(),'utf8')):{groups:{}};
 if(soundsReady()){
   // Made once and set beside the recordings; made again when they change.
   const mark=statSync(list()).mtimeMs+'/'+statSync(list()).size,place=join(soundHome,'ready','attacks.json');
   if(kept?.mark!==mark){try{kept=JSON.parse(readFileSync(place,'utf8'))}catch{kept=null}
     if(kept?.mark!==mark){kept={mark,groups:{}};for(const [k,g] of Object.entries(i.groups))if(g.takes.some(t=>t.loop||t.onset>.01))kept.groups[k]=rises(join(soundHome,'ready',g.id+'.pcm'),g);try{const t=place+'.'+process.pid;writeFileSync(t,JSON.stringify(kept));renameSync(t,place)}catch{}}}
   for(const [k,r] of Object.entries(kept.groups))i.groups[k]?.takes.forEach((t,n)=>{t.attack=r[n]});
 }
 const mine=myGroups();for(const g of Object.values(mine))if(g.takes.some(t=>t.loop))try{const r=rises(myFile(g.id),g);g.takes=g.takes.map((t,n)=>({...t,attack:r[n]}))}catch{}
 Object.assign(i.groups,mine);return i;
}
