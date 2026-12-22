import {setSlur,spans,marksOf,tieOK} from './model.mjs';
import {changeLength} from './score.mjs';

export function selection(bars,id,n){
 const all=bars.flat(),a=all.findIndex(t=>t.id===id),b=all.indexOf(n);
 if(a<0||b<0)return [];
 return all.slice(Math.min(a,b),Math.max(a,b)+1);
}
// Caller applies this as one edit. Duration changes use a working copy so any
// invalid end or overlap leaves all measures, including slur endpoints, intact.
export function applyRange(c,chosen,op,v,transpose){
 if(!chosen.length)throw Error('範囲を選択してください');
 if(chosen.some(n=>n.slot))throw Error('選択範囲に未入力の声部があります');
 const bars=c.bars,first=chosen[0],last=chosen.at(-1),notes=chosen.filter(t=>!t.r);
 if(op==='triplet'){
   const b=bars.find(bar=>bar.includes(first));
   if(chosen.length!==2||!b?.includes(last)||first.d!==last.d||
      chosen.some(t=>t.tri||t.ratio||t.pair||t.tie||t.slot)||b[b.indexOf(first)-1]?.tie)
     throw Error('同じ小節内でタイのない同じ音価の2音を選択してください');
   first.tri=1;last.tri=2;b.splice(b.indexOf(last)+1,0,{r:true,d:first.d,tri:3,p:last.p,a:0,dyn:'',art:'',finger:''});
   return;
 }
 if(op==='beam'){
   const b=bars.find(bar=>bar.includes(first));
   if(!b?.includes(last)||chosen.some(e=>e.r||e.d>1||e.d!==first.d)||chosen.length<2)
     throw Error('同じ小節で同じ音価の八分音符以下を2音以上選択してください');
   chosen.forEach((e,i)=>{if(v==='auto')delete e.beam;else e.beam=v==='break'?'none':i===0?'begin':e===last?'end':'continue'});
   return;
 }
 if(op==='dur'){
   const work=structuredClone(bars),wanted=new Set(chosen.map(n=>n.id));
   for(const [i,b] of work.entries()){
     for(let j=b.length-1;j>=0;j--)if(wanted.has(b[j].id))changeLength(work,i,j,+v,c.meters[i]);
   }
   for(const b of work)for(const n of b)wanted.delete(n.id);
   if(wanted.size)throw Error('範囲内で選択した音が重なります。音を一つ選んでください');
   work.forEach((b,i)=>c.measures[i].events=b);
   return;
 }
 if(!notes.length)throw Error('範囲に音符がありません');
 if(op==='semi'){
   const all=bars.flat(),selected=new Set(chosen);
   if(spans(bars).some(([a,b,k])=>k==='tie'&&selected.has(all[a])!==selected.has(all[b])))
     throw Error('タイの両端を選択してください');
   for(const t of notes)transpose(t,+v);
 }else if(op==='tie'){
   const links=chosen.slice(0,-1);
   if(!links.length||!links.every((n,i)=>tieOK(n,chosen[i+1])))throw Error('同じ高さの音だけを連続して選択してください');
   const on=!links.every(t=>t.tie);for(const t of links)t.tie=on;
 }else if(op==='slur'){
   const all=bars.flat();
   if(spans(bars).some(([a,b,k])=>k==='slur'&&first===all[a]&&last===all[b])){delete first.slur;delete last.slur}
   else setSlur(bars,first,last);
 }else if(op==='words'||op==='dyn'||op==='wedge'){
   if(notes[0][op]===v){if(op==='words')delete notes[0][op];else notes[0][op]=''}
   else notes[0][op]=v;
 }else if(op==='art'){
   const add=v.split(','),clear=notes.every(t=>add.every(x=>marksOf(t).includes(x)));
   for(const t of notes){
     const marks=clear?marksOf(t).filter(x=>!add.includes(x)):[...new Set([...marksOf(t),...add])];
     t.art=marks.shift()||'';if(marks.length)t.extraArts=marks;else delete t.extraArts;
     if(!marksOf(t).includes('fermata'))delete t.fermataShape;
   }
 }else if(op==='finger'||op==='bow'){
   const clear=notes.every(t=>t[op]===v);
   for(const t of notes)t[op]=clear?'':v;
 }else throw Error('この操作は単音を選択してください');
}
