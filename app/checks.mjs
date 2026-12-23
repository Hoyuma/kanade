// What still needs a person's eye, one printed measure at a time.
import {openReview,outstanding,reviewAudit,decide} from './rehearsal.mjs';
import {printedBars} from './multirest.mjs';

/** Measures that wait for a decision. A folded long rest is one entry. */
export function pendingChecks(c){
 const {ids,folds}=printedBars(c),audit=reviewAudit(c),seen=new Set(audit?.seen),found=new Map();
 // Drawn on every screen, so the findings are looked up once and not per measure.
 for(const g of audit?.groups??[])for(const id of g.ids)if(!seen.has(id)){if(!found.has(id))found.set(id,[]);found.get(id).push(g.reason)}
 return ids.flatMap(i=>{
   const count=folds.get(i)??1,members=c.measures.slice(i,i+count),m=members[0];
   const reasons=[...new Set(members.flatMap(m=>found.get(m.id)??[]))].sort((a,b)=>b.startsWith('原譜では、')-a.startsWith('原譜では、')),frame=members.some(m=>m.candidates.length),review=openReview(m),request=m.request??'';
   if(!frame&&!reasons.length&&!review&&!request)return [];
   return [{i,count,frame,reasons,review,pitch:review&&m.review.changes[0]||null,request,frameOnly:frame&&!reasons.length&&!review&&!request}];
 });
}

/** Close every open question of one entry. The notes change only with accept. */
export function settleCheck(c,i,{accept=false,confirmManual=false}={}){
 const item=pendingChecks(c).find(p=>p.i===i);
 if(!item)throw Error('この小節の確認は済んでいます。');
 if(accept&&!item.pitch)throw Error('音高の変更候補がありません。');
 const members=c.measures.slice(i,i+item.count);
 for(const m of members){
   if(outstanding(c,m).length)reviewAudit(c).seen.push(m.id);
   if(m.candidates.length&&!m.regions.length)m.regions=m.candidates.map(r=>({...r,manual:true}));
   m.candidates=[];
   delete m.request;
 }
 if(item.review)decide(c,i,accept?'accepted':'kept',{confirmManual});
}

/** Keep how to correct a measure, for later or for an AI. Empty text removes it. */
export function setRequest(c,i,text){
 const value=text.trim();
 if(value)c.measures[i].request=value;else delete c.measures[i].request;
}
const words={リズム:/リズム|拍/,音価:/音価|長さ|付点|分音符|分休符/,臨時記号:/臨時|シャープ|フラット|ナチュラル|[♯♭♮]/,奏法記号:/奏法|スタッカート|アクセント|テヌート/,強弱:/強弱|クレッシェンド|フォルテ|ピアノ/,'スラー・タイ':/スラー|タイ/,装飾音:/装飾|前打音|トリル/,'運指・弓':/運指|指番号|弓/,連符:/連符/,繰り返し:/反復|繰り返し|リピート/,文字:/文字|歌詞/};
/** The written measures as targets for 結, which takes 32 at a time. */
export function requestTargets(c,known=[]){
 const taken=new Set(known.map(t=>t.measure));
 return c.measures.flatMap((m,index)=>{
   if(!m.request||taken.has(m.id))return [];
   const kinds=Object.keys(words).filter(k=>words[k].test(m.request));
   if(!kinds.length||/[ドレミファソラシ]|音高|高さ|半音/.test(m.request))kinds.unshift('音高');
   return [{index,measure:m.id,kinds,text:m.request.replace(/\s+/g,' ').slice(0,240)}];
 }).slice(0,Math.max(0,32-known.length));
}

/** The frame with its surroundings, so that a wrong bar line is visible. */
export function surroundings(r){
 const w=Math.min(1,Math.max(r.w*1.5,.3)),h=Math.min(1,r.h*1.12);
 const x=Math.min(1-w,Math.max(0,r.x+r.w/2-w/2)),y=Math.min(1-h,Math.max(0,r.y+r.h/2-h/2));
 return {box:{page:r.page,x,y,w,h},frame:{x:(r.x-x)/w,y:(r.y-y)/h,w:r.w/w,h:r.h/h}};
}
