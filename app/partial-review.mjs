import {jobBase,ensure} from './jobs.mjs';
import {hydrate,validate} from './document.mjs';
import {indexedRoute} from './route.mjs';
import {figureWindow} from './simile.mjs';
import {spans} from './model.mjs';
import {slides} from './slides.mjs';
import {lineOut} from './octaves.mjs';

// Only combine stable one-to-one measures. Never infer a correspondence from
// a repeated printed label, nor move a handwritten anchor to another event.
export const retainedReason='部分採用で元の小節を維持';
export async function withoutReceipt(score){
 const copy=structuredClone(score);
 for(const m of copy.measures){delete m.recognition;delete m.detachedAudit}
 return jobBase(copy);
}
// Only reopen untouched portions of this exact result. A receipt is not
// permission to rebase arbitrary edits or to skip remote head validation.
export async function resumeInfo(score,row,resultHash,xmlHash){
 const {spec,attempt}=row,ref=score.measures.find(m=>m.recognition)?.recognition;
 ensure(row.state==='done'&&spec.op==='transcribe'&&ref?.audit&&ref.id===spec.id&&ref.attempt===attempt&&
   score.id===spec.song&&score.sourceId===spec.version&&score.sourceHash===spec.hash&&
   ref.audit.source===spec.version&&ref.audit.base===spec.base&&ref.audit.revision===spec.revision&&
   ref.hash===xmlHash&&ref.resultHash===resultHash&&!ref.draft);
 const pending=new Set(ref.audit.groups.filter(g=>g.reason===retainedReason).flatMap(g=>g.ids));
 if(!pending.size)return null;
 const base=await jobBase(score);
 ensure(!ref.audit.global.length&&!ref.audit.seen.length&&await withoutReceipt(score)===ref.editionHash&&
   base===await jobBase(score)&&score.measures.filter(m=>pending.has(m.id)).length===pending.size);
 return {pending,base};
}
export function confirmedOnly(before,candidate,coverage,selection=null,pending=null){
 const original=before.measures,next=hydrate(structuredClone(candidate)),bars=next.measures;
 if(coverage.global.length||original.length!==bars.length||new Set(original.map(m=>m.number)).size!==bars.length||
    original.some((m,i)=>m.id!==bars[i].id||m.number!==bars[i].number))return null;
 const held=new Set(coverage.local.keys()),links=[],jumps=[];
 for(const [i,m] of original.entries()){
   if(pending&&!pending.has(m.id)||m.events.some(n=>n.manual)||m.events.some(n=>n.u!=null)&&m.regions.some(r=>r.manual)||m.voicesEdited||m.routeEdited||m.layers||m.review||
      before.notes.some(n=>n.measureId===m.id))held.add(i);
 }
 for(const measures of [original,bars]){
   const stack=[],targets=new Map();let implicit=0;
   const mapping=measures.flatMap((m,i)=>m.events.map(()=>i));
   for(const [a,b] of spans(measures.map(m=>m.events)))links.push([mapping[a],mapping[b]]);
   for(const voice of [2,3,4]){
     const lanes=measures.map(m=>m.layers?.[voice]??[]);
     const source=lanes.flatMap((bar,i)=>bar.map(()=>i));
     for(const [a,b] of spans(lanes))links.push([source[a],source[b]]);
   }
   for(const [i,m] of measures.entries()){
     for(const k of ['segno','coda'])if(m.signs?.[k])targets.set(k+m.signs[k],i);
     if(m.repeatStart)stack.push(i);
     if(m.repeatEnd){
       let end=i;
       if(m.endingStop!=null)while(measures[end+1]?.endingStart!=null){
         end++;while(end<measures.length&&measures[end].endingStop==null)end++;
       }
       links.push([stack.pop()??implicit,end]);
       if(!stack.length)implicit=i+1;
     }
     if(i&&[m.events,...Object.values(m.layers??{})].some(row=>row[0]?.motif||['continue','stop'].includes(row[0]?.wedgePhase)||['continue','stop'].includes(row[0]?.curvePhase)))links.push([i-1,i]);
     for(const v of [1,2,3,4]){
       const events=v===1?m.events:m.layers?.[v]??[];
       if(slides(events.at(-1))||lineOut(events.at(-1)))links.push([i,i+1]);
       if(i&&['continue','stop'].includes(events[0]?.trillPhase))links.push([i-1,i]);
       for(const [j,n] of events.entries())if(n.motif){
         const {start,end}=figureWindow(measures,i,j,v,n.motif);
         links.push([start,end]);
       }
     }
     if(m.pattern)links.push([i-m.pattern,i]);
     if(m.restSpan)links.push([i,i+m.restSpan-1]);
   }
   for(const [i,m] of measures.entries()){
     const s=m.signs??{};
     for(const [from,to] of [['tocoda','coda'],['dalsegno','segno']])if(s[from]){
       const other=targets.get(to+s[from]);if(other===undefined)return null;
       if(original[i].signs?.[from]!==bars[i].signs?.[from]||
          original[other].signs?.[to]!==bars[other].signs?.[to])jumps.push([i,other]);
     }
   }
 }
 // Changing the return command, Fine or the To Coda transition may
 // redirect an otherwise valid route. Take changed navigation as one edit.
 const nav=m=>JSON.stringify([m.signs,m.jumpMode]);
 const changed=bars.flatMap((m,i)=>nav(m)!==nav(original[i])?[i]:[]);
 for(const i of changed.slice(1))jumps.push([changed[0],i]);
 function closeDependencies(held){
 let prior;
 do{
   prior=held.size;
   // Keep changed commands and their targets together.
   for(const [a,b] of jumps)if(held.has(a)||held.has(b)){held.add(a);held.add(b)}
   for(const [a,b] of links){
     if(a<0||b>=bars.length)return null;
     for(let j=a;j<=b;j++)if(held.has(j)){
       for(let k=a;k<=b;k++)held.add(k);
       break;
     }
   }
 }while(prior!==held.size);
 return held;
 }
 if(!closeDependencies(held))return null;
 if(selection){
   const include=closeDependencies(new Set(selection));
   if(!include?.size||[...include].some(i=>held.has(i)||!bars[i]))return null;
   for(const [i] of bars.entries())if(!include.has(i))held.add(i);
 }
 if(!held.size||held.size>=bars.length)return null;
 const adopted=[];
 for(const [i,m] of original.entries()){
   if(held.has(i))bars[i]=structuredClone(m);
   else adopted.push(i+1);
 }
 try{indexedRoute(bars);validate(next)}catch{return null}
 return {next,adopted,held:[...held].filter(i=>!pending||pending.has(original[i].id)).sort((a,b)=>a-b)};
}
