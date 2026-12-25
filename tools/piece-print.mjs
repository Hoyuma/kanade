// 原譜のどこに何小節目があるか（print.json）と、その元になった見つけた物（print-seen.json.gz）。
// 曲のフォルダーに置く。どちらも計算し直せる控えで、曲の版にも、外へ送る物にも入れない。
// 人が決めた段だけは作り直せないので、別の print-user.json に、PDF ごとに残す。
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {gunzip,gzip} from 'node:zlib';
import {checkMap,checkPin,movedPins,samePlace,withPin} from '../app/print-map.mjs';
/** Raise when what is found changes its shape; older findings are then made anew. */
const FORM=2,pack=promisify(gzip),unpack=promisify(gunzip);
const pdfNow=async(store,id)=>{const pdf=(await store.meta(id)).about?.pdf?.[0];return pdf&&existsSync(join(store.dir(id),'source-'+pdf.hash.slice(0,32)+'.pdf'))?pdf.hash:null};
const places=(store,id)=>[join(store.dir(id),'print.json'),join(store.dir(id),'print-seen.json.gz')];
/** Findings of another PDF, of an older 奏, or a broken file count as none. */
export async function printOf(store,id){
 const source=await pdfNow(store,id);if(!source)return {pdf:false};
 let print=null;try{const p=JSON.parse(await readFile(places(store,id)[0],'utf8'));if(p.v===FORM&&p.source===source)print={form:p.form,map:checkMap(p.map)}}catch{}
 let user=null,lost;try{user=(await usersOf(store,id))[source]??null}catch(e){lost=e.message}
 return {pdf:true,source,print,user,...(lost?{lost}:{})};
}
const usersFile=(store,id)=>join(store.dir(id),'print-user.json');
async function usersOf(store,id){
 let text;try{text=await readFile(usersFile(store,id),'utf8')}catch(e){if(e.code==='ENOENT')return {};throw e}
 // Never written over when it cannot be read: these are decisions, not findings.
 try{const p=JSON.parse(text);if(p.v===1&&p.by&&Object.values(p.by).every(u=>Array.isArray(u.marks)&&u.pins.every(checkPin)))return p.by}catch{}throw Error('決めた段の記録（print-user.json）が読めません');
}
/** set: a system somebody has settled. drop: forget that one. marks: the bars of the piece as it is now. */
export async function pinPrint(store,id,{source,marks,set,drop},by='user'){
 if(!Array.isArray(marks)||marks.length>2000||marks.some(m=>typeof m!=='string'||m.length>9))throw Error('曲の小節を確認してください');
 return store.inner.locked(id,async()=>{
   if(source!==await pdfNow(store,id))throw Error('原譜が替わりました。もう一度開いてください');
   const all=await usersOf(store,id);let pins=movedPins(all[source],marks);
   if(drop)pins=pins.filter(p=>!samePlace(p,drop)||p.by==='user'&&by!=='user');
   if(set)pins=withPin(pins,{...set,by,at:new Date().toISOString()});if(pins.length>4000)throw Error('決めた段が多すぎます');
   all[source]={marks,pins};await store.inner.replace(usersFile(store,id),JSON.stringify({v:1,by:all}));return {user:all[source]};
 });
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
