import {io} from './storage.mjs';

// Kept in the local Windows WebView or HTTPS browser profile only. This does not defend against code
// already running in that profile. Never export through score, vault or backup.
const key=['windows-session'];
const context=(origin,id)=>new TextEncoder().encode(JSON.stringify([origin,id]));
export async function seal(token,origin,id){
 if(!token||!origin||!id)throw Error('ログイン情報がありません');
 const cipher=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:context(origin,id)},cipher,new TextEncoder().encode(token));
 return {cipher,iv,encrypted};
}
export async function unseal(record,origin,id){
 const {cipher,iv,encrypted}=record;
 return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:context(origin,id)},cipher,encrypted));
}
export const forget=db=>io(db,(s,f,t)=>t.delete(key));
export const load=db=>io(db,(s,f,t)=>t.get(key));
export const save=(db,row)=>io(db,(s,f,t)=>t.put(row,key));
