import {hydrate,validate} from './document.mjs';
import {itinerary} from './route.mjs';
import {spans} from './model.mjs';

// Only combine stable one-to-one measures. Never infer a correspondence from
// a repeated printed label, nor move a handwritten anchor to another event.
export function confirmedOnly(before,candidate,coverage,selection=null){
 const original=before.measures,next=hydrate(structuredClone(candidate)),bars=next.measures;
 if(coverage.global.length||original.length!==bars.length||new Set(original.map(m=>m.number)).size!==bars.length||
    original.some((m,i)=>m.id!==bars[i].id||m.number!==bars[i].number))return null;
 const held=new Set(coverage.local.keys()),links=[],jumps=[];
 for(const [i,m] of original.entries()){
   if(m.events.some(n=>n.manual)||m.voicesEdited||m.routeEdited||m.layers||m.review||
      before.notes.some(n=>n.measureId===m.id))held.add(i);
 }
 for(const measures of [original,bars]){
   const stack=[],targets=new Map();
   const mapping=measures.flatMap((m,i)=>m.events.map(()=>i));
   for(const [a,b] of spans(measures.map(m=>m.events)))links.push([mapping[a],mapping[b]]);
   for(const [i,m] of measures.entries()){
     for(const k of ['segno','coda'])if(m.signs?.[k])targets.set(k+m.signs[k],i);
     if(m.repeatStart)stack.push(i);
     if(m.repeatEnd){
       let end=i;
       if(m.endingStop!=null)while(measures[end+1]?.endingStart!=null){
         end++;while(end<measures.length&&measures[end].endingStop==null)end++;
       }
       links.push([stack.pop()??0,end]);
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
 try{itinerary(bars);validate(next)}catch{return null}
 return {next,adopted,held:[...held].sort((a,b)=>a-b)};
}
