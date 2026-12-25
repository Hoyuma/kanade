// One finished sound per version (and set of silenced parts), kept on disk.
// Run as a program it renders one file, so the app's server stays responsive.
import {createHash,randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir,readFile,readdir,rename,rm,stat,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {listen} from '../engine/listen.mjs';
import {check} from '../engine/piece.mjs';
import {pieceStore} from './pieces.mjs';
import {renderPiece,wavFile} from './compose.mjs';
export function soundFile(store,id,version,mute=[]){
 if(!Number.isInteger(version)||version<1)throw Error('版を確認してください');
 const stem='v'+String(version).padStart(5,'0')+(mute.length?'-'+createHash('sha1').update([...mute].sort().join()).digest('hex').slice(0,8):'');
 return {dir:join(store.dir(id),'audio'),wav:join(store.dir(id),'audio',stem+'.wav'),report:join(store.dir(id),'audio',stem+'.json')};
}
export async function sound(store,id,version,mute=[],options={}){
 const {meta,piece}=await store.load(id,version),n=version??meta.version,f=soundFile(store,id,n,mute);
 await mkdir(f.dir,{recursive:true});
 const r=await renderPiece(piece,piece.sound===2?options:{},null,mute),report={...listen(piece,r.out,r.stems),checks:check(piece)};
 const put=async(path,data)=>{const t=path+'.'+randomUUID();await writeFile(t,data);await rename(t,path)};
 await put(f.report,JSON.stringify(report));await put(f.wav,wavFile(r.out.L,r.out.R));
 const files=(await Promise.all((await readdir(f.dir)).filter(x=>x.endsWith('.wav')).map(async x=>({x,t:(await stat(join(f.dir,x))).mtimeMs})))).sort((a,b)=>b.t-a.t);
 for(const {x} of files.slice(12))await rm(join(f.dir,x),{force:true});
 return {piece,version:n,path:f.wav,r,report};
}
// ---- 分けて送る音。選んだパートと、ほか全部。足すと仕上げの音になる
const splitOf=(store,id,version,parts)=>{const f=soundFile(store,id,version,parts);return {dir:f.dir,done:f.wav.replace(/\.wav$/,'.split'),file:k=>f.wav.replace(/\.wav$/,'.part'+k)}};
export const splitReady=(store,id,version,parts)=>existsSync(splitOf(store,id,version,parts).done);
/** k=0: everything but the chosen parts. k=1…: one chosen part each. Mono, 16 bit. */
export const splitFile=(store,id,version,parts,k)=>{if(!Number.isInteger(k)||k<0||k>parts.length)throw Error('パートを確認してください');return splitOf(store,id,version,parts).file(k)};
function mono({L,R}){
 const n=L.length,b=Buffer.alloc(44+n*2);b.write('RIFF',0);b.writeUInt32LE(36+n*2,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(48000,24);b.writeUInt32LE(96000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);
 for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.max(-1,Math.min(1,(L[i]+R[i])/2))*32767),44+i*2);return b;
}
export async function split(store,id,version,parts){
 const {piece}=await store.load(id,version),all=piece.parts.map(p=>p.id),o=splitOf(store,id,version,parts);
 if(!parts.length||parts.length>3||parts.some(p=>!all.includes(p)))throw Error('分けて送るパートは3つまでです');
 await mkdir(o.dir,{recursive:true});const whole=await renderPiece(piece),gain=whole.out.gain??whole.out.meta?.gain;
 for(const [k,mute] of [parts,...parts.map(p=>all.filter(q=>q!==p))].entries()){const r=mute.length<all.length?await renderPiece(piece,{gain},null,mute):{out:{L:new Float32Array(whole.out.L.length),R:new Float32Array(whole.out.L.length)}},t=o.file(k)+'.'+randomUUID();await writeFile(t,mono(r.out));await rename(t,o.file(k))}
 // Only the newest few are kept: they are as large as the sound itself.
 const old=(await Promise.all((await readdir(o.dir)).filter(x=>x.endsWith('.split')).map(async x=>({x,t:(await stat(join(o.dir,x))).mtimeMs})))).sort((a,b)=>b.t-a.t).slice(3);
 for(const {x} of old)for(const f of (await readdir(o.dir)).filter(f=>f.startsWith(x.slice(0,-6))&&/\.(split|part\d)$/.test(f)))await rm(join(o.dir,f),{force:true});
 await writeFile(o.done,JSON.stringify({parts}));
}
export const reportOf=async(store,id,version)=>{const f=soundFile(store,id,version).report;return existsSync(f)?JSON.parse(await readFile(f,'utf8')):null};
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const [id,version,mute,how]=process.argv.slice(2),parts=mute?mute.split(','):[];
 try{await (how==='split'?split:sound)(pieceStore(),id,Number(version),parts)}catch(e){process.stderr.write(e.message);process.exit(1)}
}
