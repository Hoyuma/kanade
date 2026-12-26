// 流す曲の列。並び順・シャッフル・くり返し・次に流す。音も画面も知らない。
export const mix=(l,random=Math.random)=>{l=[...l];for(let i=l.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[l[i],l[j]]=[l[j],l[i]]}return l};
export const empty=()=>({base:[],list:[],at:0,shuffle:false,repeat:'off',label:''});
/** can: whether a song has something to play. Those that have not stay in the list and are passed over. */
export function start(ids,{first,shuffle=false,label='',repeat='off',can=()=>true}={},random){
 const base=[...new Set(ids)];if(first&&!base.includes(first))base.unshift(first);
 const list=shuffle?first?[first,...mix(base.filter(i=>i!==first),random)]:mix(base,random):[...base],at=first?list.indexOf(first):list.findIndex(can);
 return {base,list,at,shuffle,repeat,label};
}
export const now=q=>q.list[q.at]??null;
/** The place of the song that comes next, or -1. own: the listener asked for it, so 1曲のくり返し
 *  does not hold it back, and after the last one it begins again. */
export function ahead(q,d=1,{own=false,can=()=>true}={}){
 if(!own&&q.repeat==='one')return can(now(q))?q.at:-1;const n=q.list.length;
 for(let i=1,k=q.at;i<=n;i++){k+=d;if(k>=n){if(q.repeat==='off'&&!own)return -1;k=0}if(k<0)k=n-1;if(can(q.list[k]))return k}
 return -1;
}
/** The song that sounds goes on. Only what has not been played yet is mixed. */
export function shuffled(q,on,random){
 const id=now(q);if(on){const past=q.list.slice(0,q.at+1);return {...q,shuffle:true,list:[...past,...mix(q.base.filter(x=>!past.includes(x)),random)]}}
 return {...q,shuffle:false,list:[...q.base],at:Math.max(0,q.base.indexOf(id))};
}
/** Next, or at the end. A song that is in the list already moves there. */
export function put(q,id,next=true){
 const cur=now(q);if(id===cur)return q;const list=q.list.filter(x=>x!==id),at=list.indexOf(cur);list.splice(next?at+1:list.length,0,id);
 const base=q.base.filter(x=>x!==id);base.splice(next?base.indexOf(cur)+1:base.length,0,id);return {...q,list,base,at:Math.max(0,at)};
}
/** Take one out. The one that sounds cannot be taken out here. */
export function drop(q,k){if(k===q.at||!q.list[k])return q;const id=q.list[k];return {...q,list:q.list.filter((_,i)=>i!==k),base:q.base.filter(x=>x!==id),at:k<q.at?q.at-1:q.at}}
/** What sounds next within one song, when only some of its bars are played.
 *  spans: [from,to] in seconds. place: {k,turn}. Returns null while it goes on. */
export function hop(spans,place,time,times=1){
 const s=spans[place.k];if(!s||time<s[1])return null;
 if(place.turn+1<times)return {k:place.k,turn:place.turn+1,to:s[0]};
 return spans[place.k+1]?{k:place.k+1,turn:0,to:spans[place.k+1][0]}:{end:true};
}
/** After a move by hand: the span that comes first from there. */
export const spanAt=(spans,time)=>{const k=spans.findIndex(s=>time<s[1]-.01);return {k:k<0?spans.length:k,turn:0}};
export const cleanRanges=(l,bars=2000)=>(Array.isArray(l)?l:[]).filter(r=>Array.isArray(r)&&r.length===2&&r.every(Number.isInteger)&&r[0]>=1&&r[1]>=r[0]&&r[0]<=bars).map(([a,b])=>[a,Math.min(b,bars)]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]).slice(0,40);
