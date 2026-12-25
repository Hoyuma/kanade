// スマホにある原譜の画像。音の荷物から抜き出して別に置くので、開くときは重くならず、これだけを消せる。
import {io} from './storage.mjs';
import {checkMap} from './print-map.mjs';
const row=p=>['print',p],page=(p,n,k)=>['print-page',p,n,k],all=p=>IDBKeyRange.bound(['print-page',p],['print-page',p,[]]),webp=/^[A-Za-z0-9+/]+={0,2}$/;
const bytes=t=>{if(typeof t!=='string'||t.length>4e7||!webp.test(t))throw Error('原譜の画像が壊れています');return new Blob([Uint8Array.from(atob(t),c=>c.charCodeAt(0))],{type:'image/webp'})};
/** What a parcel brought, ready to be kept, or null. A broken one costs only the pictures. */
export function takePrint(x){
 try{
   if(x?.v!==1||typeof x.form!=='string'||x.form.length>2e5||!Array.isArray(x.pages)||!x.pages.length||x.pages.length>400)return null;const map=x.map?checkMap(x.map):null;let size=0;
   const pages=x.pages.map(p=>{if(![p.n,p.w,p.h].every(Number.isInteger)||p.n<0||p.w<1||p.h<1)throw Error();const small=bytes(p.small),full=p.full?bytes(p.full):null;size+=small.size+(full?.size??0);return {n:p.n,w:p.w,h:p.h,small,full}});
   return {row:{form:x.form,map,size,pages:pages.map(({n,w,h,full})=>({n,w,h,full:!!full}))},pages};
 }catch{return null}
}
/** Within a transaction: these pictures and no others. */
export function putPrint(files,state,piece,got){files.delete(all(piece));if(!got)return state.delete(row(piece));for(const p of got.pages){files.put(p.small,page(piece,p.n,'small'));if(p.full)files.put(p.full,page(piece,p.n,'full'))}return state.put(got.row,row(piece))}
export const dropPrint=(db,piece)=>io(db,(s,f,t)=>putPrint(f,t,piece,null));
export const printHere=(db,piece)=>io(db,(s,f,t)=>t.get(row(piece)));
export const pictureOf=(db,piece,n,size)=>io(db,(s,f)=>f.get(page(piece,n,size)));
