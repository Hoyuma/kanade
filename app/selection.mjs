import {outgoingTie} from './rhythm.mjs';
import {setSlur,spans,marksOf,tieOK,baseDuration} from './model.mjs';
import {changeLength} from './score.mjs';
import {removeSlur} from './connections.mjs';

export function selection(bars,id,n){
 const all=bars.flat(),a=all.findIndex(t=>t.id===id),b=all.indexOf(n);
 if(a<0||b<0)return [];
 return all.slice(Math.min(a,b),Math.max(a,b)+1);
}
// Caller applies this as one edit. Duration changes use a working copy so any
// invalid end or overlap leaves all measures, including slur endpoints, intact.
import {setHairpin} from './ramps.mjs';
export function applyRange(c,chosen,op,v,transpose){
 if(!chosen.length)throw Error('範囲を選択してください');
 if(chosen.some(n=>n.slot))throw Error('選択範囲に未入力の声部があります');
 const bars=c.bars,first=chosen[0],last=chosen.at(-1),notes=chosen.filter(t=>!t.r);
 if(op==='wedge')return setHairpin(chosen,v);
 if(op==='triplet'){
   const b=bars.find(bar=>bar.includes(first));
   if(chosen.length!==2||!b?.includes(last)||first.d!==last.d||
      chosen.some(t=>t.tri||t.ratio||t.pair||outgoingTie(t)||t.slot)||outgoingTie(b[b.indexOf(first)-1]))
     throw Error('同じ小節内でタイのない同じ音価の2音を選択してください');
   first.tri=1;last.tri=2;b.splice(b.indexOf(last)+1,0,{r:true,d:first.d,tri:3,p:last.p,a:0,dyn:'',art:'',finger:''});
   return;
 }
 if(op==='beam'){
   const b=bars.find(bar=>bar.includes(first));
   if(!b?.includes(last)||chosen.some(e=>e.r||baseDuration(e.d)>1)||chosen.length<2)
     throw Error('同じ小節で八分音符以下の音符を2音以上選択してください');
   if(v==='join'&&new Set(chosen.map(n=>n.stem).filter(Boolean)).size>1)throw Error('符幹の向きをそろえてください');
   // Reset the entire old connection, including endpoints just outside the new range.
   const a=b.indexOf(first),z=b.indexOf(last);
   for(let i=0;i<=z;i++)if(b[i].fan){
     let stop=i+1;while(b[stop]?.beam==='continue')stop++;
     if(stop>=a)throw Error('先に連桁の加速・減速を解除してください');
   }
   for(let i=0;i<b.length;i++)if(b[i].beam==='begin'){
     let stop=i+1;while(b[stop]?.beam==='continue')stop++;
     if(b[stop]?.beam==='end'&&i<=z&&stop>=a)for(let k=i;k<=stop;k++)delete b[k].beam;
   }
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
   const link=spans(bars).find(([a,b,k,start,,end])=>k==='slur'&&start==null&&end==null&&first===all[a]&&last===all[b]);
   if(link)removeSlur(first,last,link[4]);
   else setSlur(bars,first,last);
 }else if(op==='words'||op==='dyn'){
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
