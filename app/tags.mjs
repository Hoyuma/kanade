// タグ。「どの曲に、どのタグを、いつ付けた・外した」を1件ずつの記録で持つ。
// 端末どうしは記録を持ち寄り、1件ごとに新しい方を採る。別々の端末で付けたタグは互いに消えない。
import {io} from './storage.mjs';
import {cloud,signedIn} from './sync.mjs';
import {factOk} from './tag-facts.mjs';
export const nameMax=30;
export const tidyName=s=>String(s??'').normalize('NFC').replace(/\s+/g,' ').trim().slice(0,nameMax).trim();
/** One way to write it for looking up: width, case and katakana do not matter. */
export const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[\u30a1-\u30f6]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
// The same name made on two devices is the same tag: its key comes from the name.
function mix(s,seed){let a=0xdeadbeef^seed,b=0x41c6ce57^seed;for(const c of s){const n=c.codePointAt(0);a=Math.imul(a^n,2654435761);b=Math.imul(b^n,1597334677)}a=Math.imul(a^a>>>16,2246822507)^Math.imul(b^b>>>13,3266489909);b=Math.imul(b^b>>>16,2246822507)^Math.imul(a^a>>>13,3266489909);return (4294967296*(2097151&b)+(a>>>0)).toString(36)}
export const idOf=name=>'n'+mix(name,1)+mix(name,2);
const newer=(a,b)=>!b||a[1]>b[1]||a[1]===b[1]&&a[2]>b[2];
export const blank=()=>({facts:{},wait:{},seq:0,recent:[]});
/** Two tabs of one device wrote: keep the newer of each. */
export function combine(mine,other){
 if(!other)return mine;const out={...mine,facts:{...mine.facts},wait:{...mine.wait},seq:Math.max(mine.seq,other.seq)};
 for(const [k,f] of Object.entries(other.facts))if(newer(f,out.facts[k])){out.facts[k]=f;if(other.wait[k]!=null)out.wait[k]=other.wait[k];else delete out.wait[k]}
 return out;
}
export function tagBook(state=blank(),{now=Date.now,by='here',random=()=>crypto.randomUUID().slice(0,18)}={}){
 let S=state,view=null;
 const get=k=>S.facts[k]?.[0],put=(k,v)=>{if(get(k)===v)return;const at=Math.max(now(),(S.facts[k]?.[1]??0)+1);S.facts[k]=[v,at,by];S.wait[k]=at;view=null};
 // Tags of the same name, however they came to be, are shown as one.
 function look(){
   if(view)return view;const byName=new Map(),byId=new Map(),songs=new Map();
   for(const k of Object.keys(S.facts)){const [kind,id,field]=k.split('/');if(kind!=='t'||field!=='name'||get('t/'+id+'/gone'))continue;const name=get(k);if(!name)continue;
     let t=byName.get(name);if(!t)byName.set(name,t={name,ids:[],yomi:'',pin:false,songs:new Set()});t.ids.push(id);t.yomi||=get('t/'+id+'/yomi')??'';t.pin||=!!get('t/'+id+'/pin');byId.set(id,t)}
   for(const k of Object.keys(S.facts)){if(k[0]!=='s'||!get(k))continue;const [,song,id]=k.split('/'),t=byId.get(id);if(!t)continue;t.songs.add(song);let l=songs.get(song);if(!l)songs.set(song,l=new Set());l.add(t.name)}
   for(const t of byName.values())t.ids.sort();return view={byName,songs};
 }
 const tag=name=>look().byName.get(name),book={
   get state(){return S},set state(s){S=s;view=null},
   names:()=>[...look().byName.keys()],known:name=>!!tag(name),yomi:name=>tag(name)?.yomi||name,pinned:name=>!!tag(name)?.pin,
   of:song=>[...look().songs.get(song)??[]],has:(song,name)=>!!look().songs.get(song)?.has(name),songs:name=>tag(name)?.songs??new Set(),
   make(raw,yomi=''){
     const name=tidyName(raw);if(!name||tag(name))return name;
     // A name that was once done away with starts anew, without its old songs.
     let id=idOf(name);if(S.facts['t/'+id+'/name'])id='r'+random();
     put('t/'+id+'/name',name);if(yomi&&yomi!==name)put('t/'+id+'/yomi',yomi.slice(0,60));return name;
   },
   add(song,name){const t=tag(name);if(!t||t.songs.has(song))return;put('s/'+song+'/'+t.ids[0],true);S.recent=[name,...S.recent.filter(x=>x!==name)].slice(0,6)},
   remove(song,name){for(const id of tag(name)?.ids??[])if(get('s/'+song+'/'+id))put('s/'+song+'/'+id,false)},
   /** To a name that is there already: from then on they are one. */
   rename(old,raw){const t=tag(old),name=tidyName(raw);if(!t||!name||name===old)return old;for(const id of t.ids){put('t/'+id+'/name',name);if(get('t/'+id+'/yomi'))put('t/'+id+'/yomi','')}S.recent=[...new Set(S.recent.map(x=>x===old?name:x))];return name},
   drop(name){for(const id of tag(name)?.ids??[])put('t/'+id+'/gone',true);S.recent=S.recent.filter(x=>x!==name)},
   pin(name){const t=tag(name);if(!t)return;const on=!t.pin;for(const id of t.ids)put('t/'+id+'/pin',on)},
   recent:()=>S.recent.filter(x=>tag(x)),
   /** The folders of old: the same names, the same songs. Anything done later wins over them. */
   carry({names=[],of={}}){const put=(k,v)=>{if(!S.facts[k]){S.facts[k]=[v,1,by];S.wait[k]=1}},all=new Set([...names,...Object.values(of)]);for(const n of all)if(tidyName(n))put('t/'+idOf(tidyName(n))+'/name',tidyName(n));for(const [song,n] of Object.entries(of))if(tidyName(n)&&/^[\w-]{1,128}$/.test(song))put('s/'+song+'/'+idOf(tidyName(n)),true);view=null},
   pending:(max=400)=>Object.entries(S.wait).slice(0,max).map(([k])=>[k,...S.facts[k]]),
   /** What was sent has arrived. The cloud's rows count, unless something newer was done here meanwhile. */
   settle(sent,rows,seq){for(const [k,,at] of sent)if(S.wait[k]===at)delete S.wait[k];let changed=false;for(const row of rows){if(!factOk(row))continue;const [k,...f]=row;if(S.wait[k]!=null&&newer(S.facts[k],f))continue;delete S.wait[k];if(S.facts[k]?.join()!==f.join()){S.facts[k]=f;changed=true}}S.seq=seq;if(changed)view=null;return changed}
 };
 return book;
}
// ---- この端末の1冊
let db=null,busy=false,again=false,later;const heard=new Set();
export let book=tagBook();
export const onTags=f=>(heard.add(f),()=>heard.delete(f));
const tell=()=>{for(const f of heard)f()};
const keep=()=>db?io(db,(s,f,t)=>{const r=t.get(['tags']);r.onsuccess=()=>{book.state=combine(book.state,r.result);t.put(book.state,['tags'])};return r}):Promise.resolve();
export async function loadTags(library){
 db=library;if(!db)return;let by;try{by=localStorage.getItem('kanade-tag-by');if(!by)localStorage.setItem('kanade-tag-by',by=crypto.randomUUID().slice(0,8))}catch{by='here'}
 const saved=await io(db,(s,f,t)=>t.get(['tags']));book=tagBook(saved??blank(),{by});
 // The old folders stay where they are, untouched.
 if(!saved){const old=await io(db,(s,f,t)=>t.get(['folders']));if(old)book.carry(old);await keep()}
}
/** After anything was changed: keep it, and pass it on a moment later. */
export async function changed(){await keep();clearTimeout(later);later=setTimeout(()=>syncTags(),1500)}
export async function syncTags(own=false){
 if(!db||!signedIn()||own===true&&!book.pending(1).length)return;if(busy){again=true;return}busy=true;let fresh=false;
 try{
   for(let turn=0;turn<60;turn++){
     const sent=book.pending(),r=await (await cloud('tags',JSON.stringify({since:book.state.seq,facts:sent}))).json();
     fresh=book.settle(sent,[...r.rows,...r.now],r.seq)||fresh;await keep();
     if(!r.more&&!book.pending(1).length)break;
   }
 }catch(e){if(![404].includes(e.status))console.info('タグの共有は、あとで試します。')}
 finally{busy=false;if(fresh)tell();if(again){again=false;syncTags()}}
}
