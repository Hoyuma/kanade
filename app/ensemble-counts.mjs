import {arrangeParts,regular,roleAt} from './staff-roles.mjs';
import {graceNotes} from './graces.mjs';
import {members,matchesTone} from './model.mjs';

// One written pitch or percussion head is one unit, including ties and
// grace notes. No traversal, timing or MIDI deduplication belongs here.
const empty=()=>({written:0,player:0,guide:0,reference:0,rests:0,slots:0,unknown:0,
  chord:0,before:0,after:0,tied:0,drums:0});
function head(count,cue,role='regular'){
 count.written++;
 if(cue||role==='cue')count.guide++;
 else if(role==='regular')count.player++;
 else count.reference++;
}
function add(total,source){
 for(const key of Object.keys(total))total[key]+=source[key];
}
function limit(first,last,size){
 if(!Number.isInteger(first)||!Number.isInteger(last)||first<0||last<first||last>=size)
   throw Error('音数を調べる小節範囲を確認してください');
}
const row=(measure,v)=>v===1?measure?.events:measure?.layers?.[v];
function measureCounts(count,m,previous,voice){
 for(const v of voice?[voice]:[1,2,3,4]){
   let prior=row(previous,v)?.at(-1);
   for(const n of row(m,v)??[]){
     if(n.slot)count.slots++;
     else if(n.r)count.rests++;
     else{
       for(const t of members(n)){
         head(count,n.cue||t.cue);
         if(t!==n)count.chord++;
         if(t.drum!=null)count.drums++;
         if(members(prior).some(x=>x.tie&&matchesTone(t,x)))count.tied++;
       }
       for(const g of graceNotes(n)){
         head(count,n.cue);
         if(g.after)count.after++;else count.before++;
       }
     }
     prior=n;
   }
 }
}
export function writtenCounts(measures,first=0,last=measures.length-1,voice){
 limit(first,last,measures.length);
 if(voice!=null&&![1,2,3,4].includes(voice))throw Error('声部を確認してください');
 const total=empty();
 for(let i=first;i<=last;i++)measureCounts(total,measures[i],measures[i-1],voice);
 return total;
}

export function ensembleCounts(session,first=0,last=session.sizes.length-1,requested=session.sheets.filter(regular),replacements=[]){
 limit(first,last,session.sizes.length);
 const {active}=arrangeParts(session,requested,replacements);
 const total=empty();
 for(const s of active)for(let i=first;i<=last;i++){
   if(!s.replaced?.has(i)&&roleAt(s.primary??s,i)!=='regular')continue;
   measureCounts(total,s.measures[i],s.measures[i-1]);
 }
 return total;
}

// Use the original DOM rather than an editable projection. This includes
// unselected staves, unsupported chord members and cue-only parts.
export function originalCounts(index){
 const parts=index.parts.map(empty),total=empty(),roles=new Map();
 let next=0;
 for(const {p,i,staff,el,grace,chord} of index.events){
   while(next<index.roles.length){
     const [part,at,num,role]=index.roles[next];
     if(part>p||part===p&&at>i)break;
     roles.set(part+':'+num,role);next++;
   }
   const count=parts[p],role=roles.get(p+':'+Number(staff));
   const shapes=el.querySelectorAll(':scope > rest,:scope > pitch,:scope > unpitched');
   if(shapes.length!==1){count.unknown++;continue}
   if(shapes[0].tagName==='rest'){count.rests++;continue}
   if(shapes[0].tagName==='unpitched')count.drums++;
   head(count,el.querySelector(':scope > cue'),role);
   if(grace){
     if(el.querySelector(':scope > grace[steal-time-previous]'))count.after++;
     else count.before++;
   }
   if(chord)count.chord++;
   if(el.querySelector(':scope > tie[type="stop"],:scope > notations > tied:is([type="stop"],[type="continue"])'))count.tied++;
 }
 for(const part of parts)add(total,part);
 return {total,parts};
}

export const countRule='和音は構成音ごとに、タイの終点と前後打音も各1音。休符・空白は別集計します。反復を展開する前の音数で、演奏時の発音回数とは異なります。';
export function countLabel(n,raw=false){
 const other=(n.reference?'・参照譜 '+n.reference:'')+(n.unknown?'・判定不能 '+n.unknown:'');
 const parts=(n.drums?'・打楽器 '+n.drums:'')+(n.slots?'・未入力 '+n.slots:'');
 return (raw?'通常譜の奏者 ':'奏者 ')+n.player+'音 ／ 記譜 '+n.written+'音（キュー・合図譜 '+n.guide+other+
   '）。和音追加音 '+n.chord+'・前打 '+n.before+'・後打 '+n.after+'・タイ終点 '+n.tied+parts+'・休符 '+n.rests;
}
