import {newMeasure,digest} from './document.mjs';
import {ticks} from './model.mjs';
import {region} from './alignment.mjs';

// Re-recognition can change bar counts. Never move existing annotations by
// guessing a correspondence from the new array index.
export function applyProposal(c,proposal,target,boxes={},preserve=new Map()) {
  const full=target===null;
  const byId=new Map(c.measures.map(m=>[m.id,m]));
  const protectedBars=new Set(c.notes.map(a=>a.measureId));
  const next=full?[]:[...c.measures];
  const conflict=()=>{throw Error('手修正・確認履歴または小節の対応を保てません。結果の XML を別の曲として開いてください。')};
  const indices=full?proposal.bars.keys():[target];
  for (const i of indices) {
    if(full&&preserve.has(i)){
      next[i]=preserve.get(i);
      continue;
    }
    const id=proposal.measureIds[i];
    const old=full?byId.get(id):c.measures[i];
    if (!full && id && id!==old.id) conflict();
    if(old?.voicesEdited||old?.routeEdited)conflict();
    if(full&&old?.review){
      if(old.number!==proposal.numbers[i])conflict();
      next[i]=old;
      continue;
    }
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
    if (!ids && (m.routeEdited || m.voicesEdited || m.review || protectedBars.has(m.id) || m.regions.length || m.sampleIndex!=null)) conflict();
    if (m.events.some(n=>n.manual && !ids?.has(n.id))) conflict();
  }
  c.measures=next;
  if (full) c.bass=proposal.bass;
}

// A repeated OMR pass usually regenerates every XML ID. Keep a protected bar
// whole only if the original page and its unique printed bar still agree.
// Never transplant notes by ordinal position across unrelated measures.
export function preservedRecognition(c,p,boxes){
  const preserved=new Map();
  const overlaps=(a,b)=>{
    if(!a||!b||a.page!==b.page)return false;
    const w=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x);
    const h=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
    return w>0&&h>0&&w*h>=.85*Math.max(a.w*a.h,b.w*b.h);
  };
  const marks=new Set(c.notes.map(a=>a.measureId));
  for(const m of c.measures){
    if(!m.routeEdited&&!m.voicesEdited&&!m.events.some(n=>n.manual)&&!m.regions.length&&!marks.has(m.id)&&!m.review)continue;
    const sources=m.regions.length?m.regions:m.candidates;
    if(sources.length!==1||!m.number||c.measures.filter(n=>n.number===m.number).length!==1)continue;
    const i=p.numbers.indexOf(m.number);
    if(i<0||p.numbers.lastIndexOf(m.number)!==i||!overlaps(sources[0],boxes[i]))continue;
    if(Object.values(boxes).filter(b=>overlaps(sources[0],b)).length!==1)continue;
    if(p.measureIds[i]&&c.measures.some(n=>n.id===p.measureIds[i]&&n!==m))continue;
    preserved.set(i,m);
  }
  return preserved;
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
