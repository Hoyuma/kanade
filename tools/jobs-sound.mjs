// Finished sound as work in the background: one at a time, the newest wish
// first, with progress, and stopped at once when it is no longer wanted.
import {closeSync,existsSync,openSync,readSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {sound} from './compose-sound.mjs';
import {renderPiece,wavFile} from './compose.mjs';
export function jobs(store){
 const all=new Map(),heard=new Map();let busy=null;
 const view=j=>({job:j.id,state:j.state,version:j.version,...(j.range?{bars:j.range.join('-')}:{}),progress:Math.round(j.progress*100),...(j.file?{file:j.file}:{}),...(j.error?{error:j.error}:{})});
 async function next(){
   if(busy)return;const j=[...all.values()].filter(j=>j.state==='waiting').at(-1);if(!j)return;busy=j;j.state='working';
   try{
     const options={signal:j.stop.signal,say:p=>j.progress=p};
     if(j.range){const {piece}=await store.load(j.piece,j.version),two=piece.sound===2,dir=join(store.dir(j.piece),'audio');if(!two)throw Error('一部だけを作れるのは sound 2 の曲です。範囲なしで作ってください');
       const known=heard.get(j.piece+'/'+j.version),r=await renderPiece(piece,{...options,from:j.range[0],to:j.range[1],gain:known?.out.meta?.gain??null});await mkdir(dir,{recursive:true});j.file=join(dir,'part v'+j.version+' '+j.range.join('-')+'.wav');await writeFile(j.file,wavFile(r.out.L,r.out.R));
     }else{const s=await sound(store,j.piece,j.version,[],options);j.file=s.path;heard.set(j.piece+'/'+s.version,{out:{meta:s.r.out.meta},stems:s.r.stems});while(heard.size>6)heard.delete(heard.keys().next().value)}
     j.state='ready';j.progress=1;
   }catch(e){j.state=j.stop.signal.aborted?'stopped':'error';j.error=e.message}
   busy=null;j.done();next();
 }
 return {
   start(piece,version,range){
     const same=[...all.values()].find(j=>j.piece===piece&&j.version===version&&String(j.range)===String(range)&&['waiting','working','ready'].includes(j.state)&&(!j.file||existsSync(j.file)));if(same)return view(same);
     if(all.size>40)for(const [k,j] of all)if(!['waiting','working'].includes(j.state)&&all.size>20)all.delete(k);
     const j={id:randomUUID().slice(0,8),piece,version,range,state:'waiting',progress:0,stop:new AbortController()};j.wait=new Promise(ok=>j.done=ok);all.set(j.id,j);next();return view(j);
   },
   async status(id,wait=0){const j=all.get(id);if(!j)throw Error('その job はありません');if(['waiting','working'].includes(j.state)&&wait)await Promise.race([j.wait,new Promise(ok=>setTimeout(ok,wait*1000).unref())]);return view(j)},
   stop(id){const j=all.get(id);if(!j)throw Error('その job はありません');if(j.state==='waiting'){j.state='stopped';j.done()}else if(j.state==='working')j.stop.abort();return view(j)},
   /** What was measured of a version, if it was made here. */
   async known(piece,version){const s=heard.get(piece+'/'+version);return s?{...s,moment:t=>momentOf(s.stems,t)}:null}
 };
}
/** The power of every part in the 50 ms after a moment, read from the kept stems. */
function momentOf(stems,t){
 if(!stems[0]?.file||!stems.every(s=>existsSync(s.file)))return null;
 return stems.map(s=>{const f=openSync(s.file,'r');try{const h=Buffer.alloc(4);readSync(f,h,0,4,0);const n=h.readUInt32LE(0),at=4+n+(4-(4+n)%4)%4,b=Buffer.alloc(2400*4);let e=0;for(const side of [0,s.length])if(readSync(f,b,0,b.length,at+(side+Math.round(t*48000))*4)===b.length)for(let i=0;i<2400;i++)e+=b.readFloatLE(i*4)**2;return e/2400}finally{closeSync(f)}});
}
