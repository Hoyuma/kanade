// 曲の元になった PDF。受け取ったまま、曲のフォルダーに内容の印（SHA-256）の名前で置く。上書きしない。
// 外へは出さない。スマホへは、曲ごとに許したときだけ画面の側が送る。
import {createHash,randomUUID} from 'node:crypto';
import {readFile,rename,rm,stat,writeFile} from 'node:fs/promises';
import {basename,join} from 'node:path';
import {putPdf} from '../app/about.mjs';
export const pdfMax=96*1024*1024;
const place=(store,id,hash)=>join(store.dir(id),'source-'+hash.slice(0,32)+'.pdf');
export async function attachPdf(store,id,name,bytes,who){
 await store.meta(id);if(!bytes.length||bytes.length>pdfMax)throw Error('PDF は 96 MB までです');
 if(!bytes.subarray(0,1024).includes('%PDF-'))throw Error('PDF ではないようです');
 const hash=createHash('sha256').update(bytes).digest('hex'),file=place(store,id,hash);
 if((await stat(file).catch(()=>null))?.size!==bytes.length){const temp=file+'.'+randomUUID();try{await writeFile(temp,bytes,{mode:0o600});await rename(temp,file)}catch(e){await rm(temp,{force:true});throw e}}
 return store.about(id,a=>putPdf(a,{name:basename(String(name)).slice(0,120),size:bytes.length,hash},who));
}
/** For an AI on this PC that worked from a file. */
export async function attachPath(store,id,path,who){
 if(typeof path!=='string'||!/\.pdf$/i.test(path))throw Error('pdf には、この PC にある .pdf の場所を渡してください');
 const s=await stat(path).catch(()=>null);if(!s?.isFile())throw Error('PDF が見つかりません　'+path.slice(0,200));if(s.size>pdfMax)throw Error('PDF は 96 MB までです');
 return attachPdf(store,id,path,await readFile(path),who);
}
export async function readPdf(store,id){
 const pdf=(await store.meta(id)).about?.pdf?.[0];if(!pdf)throw Error('元の PDF はありません');
 const b=await readFile(place(store,id,pdf.hash)).catch(()=>null);if(!b)throw Error('元の PDF は、入れた PC にあります');
 if(createHash('sha256').update(b).digest('hex')!==pdf.hash)throw Error('元の PDF が壊れています。もう一度入れてください');return b;
}
