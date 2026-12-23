import {newMeasure,digest} from './document.mjs';
import {symbols,attributes} from './notation-identity.mjs';
import {indexedRoute} from './route.mjs';
import {region} from './alignment.mjs';
import {reviewAudit} from './rehearsal.mjs';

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
    if(old?.layers||old?.voicesEdited||old?.routeEdited)conflict();
    if(full&&old?.review){
      if(old.number!==proposal.numbers[i])conflict();
      next[i]=old;
      continue;
    }
    const m=newMeasure(proposal.bars[i],proposal.numbers[i],proposal.meters[i],proposal.clefs[i],old?.id??id);
    if(proposal.attributes?.[i])Object.assign(m,proposal.attributes[i]);
    if (old) {
      // A single-bar adoption keeps the local measure attributes. Do not
      // interpret a fingering under another tuning or transposition.
      if((!full||old.events.some(n=>n.manual))&&
        (String(old.tuning)!==String(m.tuning)||(old.chromatic??0)!==(m.chromatic??0)||
         old.staffKind!==m.staffKind||old.staffLines!==m.staffLines))conflict();
      const original=new Map(old.events.map(n=>[n.id,n]));
      m.events=m.events.map(n=>{
        const prior=original.get(n.id);
        if (prior?.manual) return prior;
        if (prior?.u!=null) n.u=prior.u;
        return n;
      });
      next[i]={...old,events:m.events};
      if (full) Object.assign(next[i],{meter:m.meter,clef:m.clef,number:m.number});
      if (full && proposal.attributes?.[i]){
        // Keep local anchors and decisions. A missing notation attribute in
        // the replacement XML must not resurrect a sign from an older pass.
        for(const key of ['signs','jumpMode','endingStart','endingStop','endingType','repeatStart','repeatEnd','repeatAfterJump',
          'format','free','timeSymbol','endClef','staffKind','staffLines','tuning','atonal','pattern','cLine','clefShift','diatonic','endDynamics','restSpan','implicit','barline','breakBefore'])
          delete next[i][key];
        Object.assign(next[i],proposal.attributes[i]);
      }
    } else next[i]=m;
    if (full && boxes[i]) next[i].candidates=[region(boxes[i],'yui')];
  }
  const retained=new Map(next.map(m=>[m.id,new Set(m.events.map(n=>n.id))]));
  for (const m of c.measures) {
    const ids=retained.get(m.id);
    if (!ids && (m.layers || m.routeEdited || m.voicesEdited || m.review || protectedBars.has(m.id) || m.regions.length || m.sampleIndex!=null)) conflict();
    if (m.events.some(n=>n.manual && !ids?.has(n.id))) conflict();
  }
  if(full)indexedRoute(next);
  c.measures=next;
  if (full) c.bass=proposal.bass;
}

// A repeated OMR pass usually regenerates every XML ID. Keep a protected bar
// whole only if the original page and its unique printed bar still agree.
// Never transplant notes by ordinal position across unrelated measures.
export function preservedRecognition(c,p,boxes,restoreIds=false){
  const preserved=new Map();
  const overlaps=(a,b)=>{
    if(!a||!b||a.page!==b.page)return false;
    const w=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x);
    const h=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
    return w>0&&h>0&&w*h>=.85*Math.max(a.w*a.h,b.w*b.h);
  };
  const marks=new Set(c.notes.map(a=>a.measureId)),seen=new Set(reviewAudit(c)?.seen);
  for(const m of c.measures){
    const protect=m.layers||m.routeEdited||m.voicesEdited||m.events.some(n=>n.manual)||
      m.events.some(n=>n.u!=null)&&m.regions.some(r=>r.manual)||marks.has(m.id)||m.review||seen.has(m.id);
    if(!protect&&!restoreIds&&!m.regions.length)continue;
    const sources=m.regions.length?m.regions:m.candidates;
    if(sources.length!==1||!m.number||c.measures.filter(n=>n.number===m.number).length!==1)continue;
    const i=p.numbers.indexOf(m.number);
    if(i<0||p.numbers.lastIndexOf(m.number)!==i||!overlaps(sources[0],boxes[i]))continue;
    if(Object.values(boxes).filter(b=>overlaps(sources[0],b)).length!==1)continue;
    if(p.measureIds[i]&&c.measures.some(n=>n.id===p.measureIds[i]&&n!==m))continue;
    if(protect||m.regions.length&&(!restoreIds||p.measureIds.length!==c.measures.length||c.measures[i]!==m))preserved.set(i,m);
    else if(p.measureIds.length===c.measures.length&&c.measures[i]===m&&!p.measureIds.includes(m.id)&&
      !c.measures.some(other=>other!==m&&[...other.regions,...other.candidates].some(b=>overlaps(b,boxes[i])))){
      // A fresh XML ID can only be replaced with the ID of the very same
      // printed bar on the same source page. Never infer event identity.
      p.measureIds[i]=m.id;
    }
  }
  return preserved;
}


// MuseScore may strip element IDs. Match only a unique printed number and
// identical musical content at identical onsets; never guess at changed bars.
function fingerprint(events,meter,clef,meta) {
  const content=events.map(n=>[symbols(n),n.r?null:[n.p,n.a],(n.chord??[]).map(t=>[t.p,t.a])]);
  return digest(new Blob([JSON.stringify([meter,clef,attributes(meta),content])]));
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
    if (!m || m.layers || p.attributes?.[i]?.layers || p.measureIds[i] || events.some(n=>n.id)) return;
    const [a,b]=await Promise.all([fingerprint(m.events,m.meter,m.clef,m),
      fingerprint(events,p.meters[i],p.clefs[i],p.attributes?.[i])]);
    if (a!==b) return;
    p.measureIds[i]=m.id;
    events.forEach((n,j)=>n.id=m.events[j].id);
  }));
  return p;
}
