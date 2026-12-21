// The transport and stored data always use real bar indices. Only the
// engraving folds consecutive rests, and only when they share the same crop.
export function printedBars(c,open=false){
 const ids=[],folds=new Map(),heads=[];
 const annotated=new Set(c.notes?.map(a=>a.measureId));
 for(let i=0;i<c.measures.length;){
   const m=c.measures[i],n=m.restSpan;
   ids.push(i);
   const folded=!open&&n>1&&c.measures.slice(i+1,i+n).every(b=>
     !b.rehearsal&&!b.repeatStart&&!b.endingStart&&!b.breakBefore&&b.meter===m.meter&&
     b.clef===m.clef&&b.fifths===m.fifths&&!annotated.has(b.id)&&b.sampleIndex==null&&
     !b.events.some(e=>e.dyn||e.finger||e.art)&&JSON.stringify(b.regions)===JSON.stringify(m.regions));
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
