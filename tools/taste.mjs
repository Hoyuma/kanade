// Two ways to play the same bars, equally loud, and what the listener chose.
// The answers stay in one file on this computer and can be thrown away.
import {existsSync} from 'node:fs';
import {mkdir,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {asked,learn,nextPair,tasteLine} from '../engine/prefer.mjs';
import {settings} from '../engine/express.mjs';
import {plain} from '../engine/shape.mjs';
import {amp,loudness} from '../engine/dsp.mjs';
import {RATE} from '../engine/job.mjs';
import {clock} from '../engine/notation.mjs';
import {pieceHome} from './pieces.mjs';
import {renderPiece,wavFile} from './compose.mjs';
const place=()=>join(pieceHome(),'taste.json');
const read=async()=>{try{return JSON.parse(await readFile(place(),'utf8'))}catch{return {answers:[]}}};
const write=async x=>{await mkdir(pieceHome(),{recursive:true});await writeFile(place()+'.new',JSON.stringify(x));await rename(place()+'.new',place())};
/** Render the same bars of several pieces, then bring exactly those bars to one
 *  loudness: the louder of two always seems the better. */
async function clips(dir,list,from,to){
 await mkdir(dir,{recursive:true});const made=[];
 for(const [name,p] of list){
   let r;if(p.sound===2)r=(await renderPiece(p,{from,to})).out;
   else{const all=(await renderPiece(p)).out,sec=clock(p),a=Math.round(sec(p.starts[from])*RATE),z=Math.min(all.L.length,Math.round((sec(p.starts[to+1])+1.2)*RATE));r={L:all.L.slice(a,z),R:all.R.slice(a,z)}}
   let peak=1e-6;for(const x of [r.L,r.R])for(const v of x)peak=Math.max(peak,Math.abs(v));made.push({name,r,lufs:loudness(r.L,r.R,RATE).integrated,peak});
 }
 const target=Math.min(-18,...made.map(m=>m.lufs+20*Math.log10(.89/m.peak))),files={};
 for(const {name,r,lufs} of made){const g=lufs>-70?amp(target-lufs):1;for(const x of [r.L,r.R])for(let i=0;i<x.length;i++)x[i]*=g;const f=join(dir,name+'.wav');await writeFile(f,wavFile(r.L,r.R));files[name]=f}
 return files;
}
/** For the AI's compare: no expression, the older version, the newer one. */
export async function hearings(store,id,{a,b,from,to}){
 const [x,y]=[(await store.load(id,a)).piece,(await store.load(id,b)).piece],dir=join(store.dir(id),'audio','ab v'+a+'-v'+b+' '+from+'-'+to);
 return {files:await clips(dir,[['1 表情なし',plain(y)],['2 第'+a+'版',x],['3 第'+b+'版',y]],from,to),bars:from+'-'+to,note:'3つとも同じ音量。どれが良いかは利用者に聴いてもらう'};
}
let pair=null;
export const taste={
 async state(){const t=await read(),l=learn(t.answers);return {count:l.count,steady:l.steady,settings:Object.fromEntries(Object.entries(l.settings).map(([k,v])=>[k,{name:settings[k].name,value:v.value,usual:settings[k].value,sure:Math.round(v.sure*100),answers:v.answers}]))}},
 async line(bars){return tasteLine((await read()).answers,bars)},
 /** The next question, on bars of this piece that have something to hear. */
 async next(store,id,version){
   const {piece}=await store.load(id,version),t=await read(),q=nextPair(t.answers),sec=clock({...piece,sound:undefined}),load=b=>piece.parts.reduce((s,p)=>s+Math.min(6,p.notes.filter(n=>n.at>=piece.starts[b]&&n.at<piece.starts[b+1]).length),0);
   let from=1,best=-1;for(let b=1;b<=piece.bars;b++){let to=b;while(to<piece.bars&&sec(piece.starts[to+1])-sec(piece.starts[b])<9)to++;let s=0;for(let k=b;k<=to;k++)s+=load(k);s=s/(to-b+1)*(.8+.4*((b*7919+t.answers.length*31)%97)/97);if(s>best){best=s;from=b}}
   let to=from;while(to<piece.bars&&sec(piece.starts[to+1])-sec(piece.starts[from])<9)to++;
   const as=v=>{const p=structuredClone(piece);p.sound=2;p.play=[...(p.play??[]),{from:1,to:p.bars,...v}];return p},dir=join(store.dir(id),'audio','taste'),files=await clips(dir,[['a',as(q.a)],['b',as(q.b)]],from,to);
   pair={...q,files,at:Date.now()};return {bars:from+'-'+to,number:t.answers.length+1,pair:String(pair.at)};
 },
 async clip(id,which){if(!pair||String(pair.at)!==String(id)||!['a','b'].includes(which))throw Error('聴き比べを始め直してください');return readFile(pair.files[which])},
 async answer(id,pick){if(!pair||String(pair.at)!==String(id)||!['a','b','same','neither'].includes(pick))throw Error('聴き比べを始め直してください');const t=await read();t.answers.push({key:pair.key,a:pair.a,b:pair.b,pick,at:new Date().toISOString()});t.answers=t.answers.slice(-400);await write(t);pair=null;return taste.state()},
 async forget(){if(existsSync(place()))await rm(place());return taste.state()}
};
void asked;
