import {add,beamAt,beamLevels} from './rhythm.mjs';
import {baseLine} from './clefs.mjs';
import {keyAlter} from './model.mjs';
import {ensembleNote} from './system.mjs';
import {roleAt} from './staff-roles.mjs';
import {hasInline} from './inline.mjs';

// A continuous beamed run with an explicit common voice can be displayed
// on both staves without transferring the notes to the other hand. Do not
// guess ownership from coincident noteheads in different voices.
export function beamOwners(index){
 const groups=new Map(),open=new Map();
 const role=e=>e.el.querySelector(':scope > beam:not([number]), :scope > beam[number="1"]')?.textContent.trim();
 for(const [serial,e] of index.events.entries()){
   const id=JSON.stringify([e.p,e.voice]);
   const type=role(e);
   if(e.chord||e.grace||!e.el.querySelector(':scope > pitch')||!e.el.querySelector(':scope > staff')||!e.el.querySelector(':scope > voice')){
     open.delete(id);continue;
   }
   if(type==='begin'){open.set(id,[serial]);continue}
   const run=open.get(id);
   if(!run)continue;
   const prev=index.events[run.at(-1)];
   if(!['continue','end'].includes(type)||e.i!==prev.i||String(add(prev.onset,prev.duration))!==String(e.onset)){
     open.delete(id);continue;
   }
   run.push(serial);
   if(type==='end'){
     const first=run[0];
     for(const i of run)groups.set(i,first);
     open.delete(id);
   }
 }
 return groups;
}
const sheetFor=(s,r,target)=>s.sheets.find(t=>t.p===r.sheet.p&&t.staff===target);
export function staffChoices(session,r){
 if(!r||r.group==null||r.group===r.serial)return [];
 const source=r.sheet.measures[r.i];
 return session.sheets.filter(s=>{
   const m=s.measures[r.i];
   return s.p===r.sheet.p&&roleAt(s,r.i)==='regular'&&roleAt(r.sheet,r.i)==='regular'&&
     !(m.staffKind||m.tuning||source.staffKind||source.tuning)&&
     !hasInline(source)&&!hasInline(m)&&!source.events.some(n=>n.octave)&&!m.events.some(n=>n.octave)&&
     m.chromatic===source.chromatic&&m.fifths===source.fifths;
 });
}
export function crossed(session,at){
 const groups=new Map();
 for(const r of session.byBar[at])if(r.group!=null){
   if(!groups.has(r.group))groups.set(r.group,[]);
   groups.get(r.group).push(r);
 }
 return [...groups.values()].filter(run=>run.some(r=>r.display!==r.sheet.staff));
}
export function validCrossing(session,records){
 const run=records;
 if(!run.length||run.some(r=>r.member||r.n.r||r.n.pair||r.n.chord?.length||r.n.ratio||r.n.tri||r.n.slur||r.n.tie||
    r.n.fan||r.n.trillPhase||r.n.glide||r.n.grace||r.n.graces||r.n.octave||r.n.delivery||r.n.drum!=null||!beamLevels(r.n)||r.sheet.voices[0]!==r.voice||
    r.el.querySelector('tie,tied,glissando,slide,bend,hammer-on,pull-off,harmonic')||
    r.display!==r.sheet.staff&&!staffChoices(session,r).some(s=>s.staff===r.display)))return false;
 return run[0].n.beam==='begin'&&run.at(-1).n.beam==='end'&&run.slice(1,-1).every(r=>r.n.beam==='continue');
}
// Accidentals follow the printed staff, including the normal notes before
// and after a run. Compute the prior value of each pitch in onset order.
export function staffAccidentals(session,at){
 const state=new Map(),before=new Map();
 const records=session.byBar[at].filter(r=>!r.n.r&&r.sheet.voices[0]===r.voice);
 records.sort((a,b)=>a.onset[0]/a.onset[1]-b.onset[0]/b.onset[1]);
 for(const r of records){
   const sheet=sheetFor(session,r,r.display);
   if(!state.has(sheet))state.set(sheet,new Map());
   if(!before.has(r.n))before.set(r.n,new Map());
   const {p,a}=r.t,previous=state.get(sheet);
   before.get(r.n).set(p,previous.get(p)??keyAlter(sheet.measures[at].fifths??0,p));
   previous.set(p,a);
 }
 return before;
}
export function drawCrossing(session,positions,run,x,accidentals){
 const staff=r=>positions.get(sheetFor(session,r,r.display));
 const a=Math.min(...run.map(r=>staff(r).bottom)),b=Math.max(...run.map(r=>staff(r).top));
 const mid=(a+b)/2;
 const events=run.map(r=>r.n);
 const tips=[];
 let out='<g data-cross="'+run[0].group+'">';
 for(const r of run){
   const {bottom:line,sheet,g}=staff(r);
   const measure=sheet.measures[r.i],level=r.n.p-baseLine(measure);
   const pos={n:r.n,x:x(r),y:line-level*5,step:g.bars[0].step,bar:g.bars[0],level};
   const sgn=line<mid?-1:1;
   tips.push(pos.x+5.25*sgn);
   out+=ensembleNote(pos,line,accidentals.get(r.n),false,{sgn,ty:mid});
 }
 for(let level=1;level<=Math.max(...events.map(beamLevels));level++){
   const y=mid+6*(level-1);
   let left;
   for(const [j,tx] of tips.entries()){
     const kind=beamAt(events,j,level);
     if(kind==='begin')left=tx;
     if(kind==='end')out+='<path d="M'+left+' '+y+'H'+tx+'" stroke="currentColor" stroke-width="4.6"/>';
     if(kind.endsWith('hook'))out+='<path d="M'+tx+' '+y+'h'+(kind==='forward hook'?10:-10)+'" stroke="currentColor" stroke-width="4.6"/>';
   }
 }
 return out+'</g>';
}
