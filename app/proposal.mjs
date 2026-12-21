import {newMeasure,digest} from './document.mjs';
import {ticks} from './model.mjs';
import {region} from './alignment.mjs';

// Re-recognition can change bar counts. Never move existing annotations by
// guessing a correspondence from the new array index.
export function applyProposal(c,proposal,target,boxes={}) {
  const full=target===null;
  const byId=new Map(c.measures.map(m=>[m.id,m]));
  const protectedBars=new Set(c.notes.map(a=>a.measureId));
  const next=full?[]:[...c.measures];
  const conflict=()=>{throw Error('手修正または小節の対応を保てません。結果の XML を別の曲として開いてください。')};
  const indices=full?proposal.bars.keys():[target];
  for (const i of indices) {
    const id=proposal.measureIds[i];
    const old=full?byId.get(id):c.measures[i];
    if (!full && id && id!==old.id) conflict();
    const m=newMeasure(proposal.bars[i],proposal.numbers[i],proposal.meters[i],proposal.clefs[i],old?.id??id);
    if(proposal.attributes?.[i])Object.assign(m,proposal.attributes[i]);
    if (old) {
      const original=new Map(old.events.map(n=>[n.id,n]));
      m.events=m.events.map(n=>{
        const prior=original.get(n.id);
        if (prior?.manual) return prior;
        if (prior?.u!=null) n.u=prior.u;
        return n;
      });
      next[i]={...old,events:m.events};
      if (full) Object.assign(next[i],{meter:m.meter,clef:m.clef,number:m.number});
      if (full && proposal.attributes?.[i])Object.assign(next[i],proposal.attributes[i]);
    } else next[i]=m;
    if (full && boxes[i]) next[i].candidates=[region(boxes[i],'yui')];
  }
  const retained=new Map(next.map(m=>[m.id,new Set(m.events.map(n=>n.id))]));
  for (const m of c.measures) {
    const ids=retained.get(m.id);
    if (!ids && (protectedBars.has(m.id) || m.regions.length || m.sampleIndex!=null)) conflict();
    if (m.events.some(n=>n.manual && !ids?.has(n.id))) conflict();
  }
  c.measures=next;
  if (full) c.bass=proposal.bass;
}


// MuseScore may strip element IDs. Match only a unique printed number and
// identical musical content at identical onsets; never guess at changed bars.
function fingerprint(events,meter,clef,{fifths=0,chromatic=0,pickup=null,rehearsal='',repeatStart=false,repeatEnd=0}={}) {
  let tick=0;
  const content=events.map(n=>{
    const onset=tick;
    tick+=ticks(n);
    return [onset,n.d,n.tri||0,n.r,n.r?null:n.p,n.r?null:n.a,n.art,n.finger,n.dyn,
      n.bow||'',n.slur||'',!!n.tie,n.wedge||'',n.grace||0,!!n.courtesy,n.tremolo||0,
      (n.chord??[]).map(t=>[t.p,t.a])];
  });
  return digest(new Blob([JSON.stringify([meter,clef,fifths,chromatic,pickup,rehearsal,repeatStart,repeatEnd,content])]));
}

export async function matchMissingIds(c,p) {
  const unique=new Map(),seen=new Set();
  for (const m of c.measures) unique.set(m.number,unique.has(m.number)?null:m);
  for (const number of p.numbers) {
    if (seen.has(number)) unique.delete(number);
    seen.add(number);
  }
  await Promise.all(p.bars.map(async (events,i)=>{
    const m=unique.get(p.numbers[i]);
    if (!m || p.measureIds[i] || events.some(n=>n.id)) return;
    const [a,b]=await Promise.all([fingerprint(m.events,m.meter,m.clef,m),
      fingerprint(events,p.meters[i],p.clefs[i],p.attributes?.[i])]);
    if (a!==b) return;
    p.measureIds[i]=m.id;
    events.forEach((n,j)=>n.id=m.events[j].id);
  }));
  return p;
}
