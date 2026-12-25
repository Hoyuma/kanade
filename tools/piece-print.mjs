// 原譜のどこに何小節目があるか（print.json）と、その元になった見つけた物（print-seen.json.gz）。
// 曲のフォルダーに置く。どちらも計算し直せる控えで、曲の版にも、外へ送る物にも入れない。
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {gunzip,gzip} from 'node:zlib';
import {checkMap} from '../app/print-map.mjs';
/** Raise when what is found changes its shape; older findings are then made anew. */
const FORM=1,pack=promisify(gzip),unpack=promisify(gunzip);
const pdfNow=async(store,id)=>{const pdf=(await store.meta(id)).about?.pdf?.[0];return pdf&&existsSync(join(store.dir(id),'source-'+pdf.hash.slice(0,32)+'.pdf'))?pdf.hash:null};
const places=(store,id)=>[join(store.dir(id),'print.json'),join(store.dir(id),'print-seen.json.gz')];
/** Findings of another PDF, of an older 奏, or a broken file count as none. */
export async function printOf(store,id){
 const source=await pdfNow(store,id);if(!source)return {pdf:false};
 let print=null;try{const p=JSON.parse(await readFile(places(store,id)[0],'utf8'));if(p.v===FORM&&p.source===source)print={form:p.form,map:checkMap(p.map)}}catch{}
 return {pdf:true,source,print};
}
export async function seenOf(store,id){
 const source=await pdfNow(store,id);try{const p=JSON.parse(await unpack(await readFile(places(store,id)[1]),{maxOutputLength:3e8}));if(p.v===FORM&&p.source===source&&Array.isArray(p.pages))return {pages:p.pages}}catch{}return {pages:null};
}
export async function keepPrint(store,id,{form,map,pages,source}){
 checkMap(map);if(typeof form!=='string'||form.length>2e5||pages!=null&&(!Array.isArray(pages)||pages.length!==map.pages.length))throw Error('原譜の小節の表を確認してください');
 // The PDF may have been changed for another while the old one was being read.
 if(source!==await pdfNow(store,id))throw Error('原譜が替わりました。もう一度開いてください');
 const [a,b]=places(store,id),{replace}=store.inner,head={v:FORM,source};
 if(pages)await replace(b,await pack(JSON.stringify({...head,pages})));await replace(a,JSON.stringify({...head,form,at:new Date().toISOString(),map}));return {ok:true};
}
