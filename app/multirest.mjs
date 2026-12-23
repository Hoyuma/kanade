// The transport and stored data always use real bar indices. Only the
// engraving folds consecutive rests, and only when they share the same crop.
import {detailKeys} from './expression.mjs';
import {sameClef} from './clefs.mjs';
const instructions=['tempo','metric','words','lyric','motif','beatPattern','fermataShape',...detailKeys];
const needsOwnBar=m=>Object.keys(m.layers??{}).length||m.signs||m.format||m.pattern||m.endingStop!=null||m.endDynamics?.length||
 m.events.some(e=>instructions.some(k=>e[k]!=null)||e.dyn||e.extraDynamics?.length||e.wedge||e.finger||e.art||e.extraArts?.length);

export function printedBars(c,open=false){
 const audit=c.measures.find(m=>m.recognition)?.recognition?.audit??c.measures.find(m=>m.detachedAudit)?.detachedAudit;
 const unresolved=new Set(audit?.groups.flatMap(g=>g.ids)??[]);
 for(const id of audit?.seen??[])unresolved.delete(id);
 const ids=[],folds=new Map(),heads=[];
 const annotated=new Set(c.notes?.map(a=>a.measureId));
 for(let i=0;i<c.measures.length;){
   const m=c.measures[i],n=m.restSpan;
   ids.push(i);
   const folded=!open&&n>1&&!m.repeatEnd&&!needsOwnBar(m)&&m.sampleIndex==null&&c.measures.slice(i+1,i+n).every((b,k)=>
     (!b.repeatEnd||k===n-2)&&
     !b.rehearsal&&!b.repeatStart&&b.endingStart==null&&!b.breakBefore&&b.meter===m.meter&&b.timeSymbol===m.timeSymbol&&!b.free&&!m.free&&
     sameClef(m,b)&&b.staffLines===m.staffLines&&String(b.tuning)===String(m.tuning)&&
     b.chromatic===m.chromatic&&b.atonal===m.atonal&&b.fifths===m.fifths&&!annotated.has(b.id)&&b.sampleIndex==null&&
     !b.review&&!b.request&&!unresolved.has(b.id)&&JSON.stringify(b.candidates)===JSON.stringify(m.candidates)&&
     !needsOwnBar(b)&&JSON.stringify(b.regions)===JSON.stringify(m.regions));
   if(folded)folds.set(i,n);
   const end=i+(folded?n:1);
   while(heads.length<end)heads.push(i);
   i=end;
 }
 return {ids,heads,folds};
}

export function restStart(c,at){
 return c.measures.findIndex((m,i)=>i<=at&&i+m.restSpan>at);
}
