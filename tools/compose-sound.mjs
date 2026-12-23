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
export const reportOf=async(store,id,version)=>{const f=soundFile(store,id,version).report;return existsSync(f)?JSON.parse(await readFile(f,'utf8')):null};
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const [id,version,mute]=process.argv.slice(2);
 try{await sound(pieceStore(),id,Number(version),mute?mute.split(','):[])}catch(e){process.stderr.write(e.message);process.exit(1)}
}
