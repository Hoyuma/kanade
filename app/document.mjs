import {checkPattern,checkPatternEdit} from './simile.mjs';
import {syncFrets} from './tab.mjs';
import {checkSlideEdits} from './slides.mjs';
import {checkOctaveEdits} from './octaves.mjs';
import {slurChannels} from './connections.mjs';
import {checkGroupEdits,divisions} from './rhythm.mjs';
import {check, valid, xml} from './score.mjs';
import {meterLength,ticks,checkLayer,checkSlurEdits,alterations} from './model.mjs';
import {region, rowPoint, splitStroke} from './alignment.mjs';

export const schemaVersion=2;
export const uid=kind=>kind+'-'+crypto.randomUUID();
const identifier=s=>typeof s==='string' && /^[a-zA-Z0-9_-]{1,128}$/.test(s);
const xmlId=s=>identifier(s) && /^[a-zA-Z_]/.test(s) && s!=='P1';
const bool=x=>typeof x==='boolean';
const short=s=>typeof s==='string' && s.length<1024 && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s);
const unit=x=>Number.isFinite(x) && x>=0 && x<=1;
const point=p=>unit(p.u) && Number.isFinite(p.v) && Math.abs(p.v)<=60;
function requireValid(ok) {
  if (!ok) throw Error('楽譜の形式または参照先を確認してください。');
}

export async function digest(blob) {
  const bytes=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}

// Read-only array views for the existing renderer. Only measures are serialized.
export function hydrate(c) {
  for (const [key,field] of [['bars','events'],['meters','meter'],['clefs','clef']]) {
    Object.defineProperty(c,key,{configurable:true,enumerable:false,get(){return this.measures.map(m=>m[field])}});
  }
  return c;
}

function validRegion(r,i) {
  return valid(r) && r.order===i && Number.isSafeInteger(r.page) && r.page>0 &&
    ['manual','yui','legacy','sample','scan'].includes(r.origin) && bool(r.manual) &&
    (r.pageRatio==null||Number.isFinite(r.pageRatio)&&r.pageRatio>0&&r.pageRatio<=100) &&
    Number.isFinite(r.staffSpace) && r.staffSpace>0 && Number.isFinite(r.staffTop) &&
    r.staffTop>=r.y && r.staffTop+4*r.staffSpace<=r.y+r.h+1e-8;
}

// Parts of the source that are left out on purpose. They belong to no measure.
export const validSkips=v=>Array.isArray(v)&&v.length<=512&&v.every(s=>s&&Object.keys(s).every(k=>['page','x','y','w','h','staffTop','staffSpace'].includes(k))&&
  Number.isSafeInteger(s.page)&&s.page>0&&valid(s)&&s.staffSpace>0&&s.staffTop>=s.y&&s.staffTop+4*s.staffSpace<=s.y+s.h+1e-8);

// Shared by the browser and the Worker. Only patches are transported.
// Replaying them against the verified original requires a DOM on the reader.
export function validEnsemble(value){
 const keys=(v,expected)=>v&&typeof v==='object'&&!Array.isArray(v)&&
   Object.keys(v).length===expected.length&&expected.every(k=>Object.hasOwn(v,k));
 if(!keys(value,['hash','draft'])||typeof value.hash!=='string'||!/^[a-f0-9]{64}$/.test(value.hash))return false;
 const d=value.draft;
 const pitch=t=>Array.isArray(t)&&t.length===2&&Number.isInteger(t[0])&&t[0]>=7&&t[0]<=56&&alterations.includes(t[1]);
 const staff=v=>typeof v==='string'&&/^[1-9][0-9]{0,3}$/.test(v);
 const patch=p=>Number.isSafeInteger(p?.serial)&&p.serial>=0&&
   (p.kind==='staff'?keys(p,['serial','from','to','kind'])&&staff(p.from)&&staff(p.to):
      keys(p,['serial','from','to'])&&pitch(p.from)&&pitch(p.to));
 return keys(d,['version','undo','redo'])&&d.version===1&&Array.isArray(d.undo)&&Array.isArray(d.redo)&&
   d.undo.length+d.redo.length<=4096&&d.undo.every(patch)&&d.redo.every(patch);
}

export function validate(c) {
  if(c.ensemble!=null){
    const link=c.measures?.[0]?.xmlLink;
    requireValid(validEnsemble(c.ensemble)&&(!link||link.returned||link.hash===c.ensemble.hash));
  }
  requireValid(c.schemaVersion===schemaVersion && identifier(c.id) && c.localOnly===true &&
    [c.title,c.part,c.genre,c.concert].every(short) && bool(c.bass) &&
    Array.isArray(c.measures) && c.measures.length<=512 && Array.isArray(c.notes) &&
    (!c.ref || (check(c.ref) && c.ref.length<=8)));
  checkPattern(c.measures);
  if(c.info!=null)requireValid(typeof c.info==='object'&&!Array.isArray(c.info)&&Object.entries(c.info).every(([k,v])=>
    ['composer','arranger','publisher','tempoNote','memo'].includes(k)&&typeof v==='string'&&v.length<=500&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v)));
  requireValid(c.sourceId===null || identifier(c.sourceId));
  requireValid(c.sourceHash===null || (c.sourceId && typeof c.sourceHash==='string' && /^[a-f0-9]{64}$/.test(c.sourceHash)));
  requireValid(!c.file || (c.sourceHash && short(c.file.name) && Number.isSafeInteger(c.file.size) &&
    c.file.size>0 && c.file.size<=96*1024*1024 && !c.ref));
  if(c.skips!=null)requireValid(c.sourceId&&validSkips(c.skips));
  let until=0;
  for(const [i,m] of c.measures.entries()){
    if(m.format!=null)requireValid(validFormat(m.format));
    if(m.staffKind!=null)requireValid(['percussion','TAB'].includes(m.staffKind)&&!m.clef&&!m.cLine&&!m.clefShift);
    if(m.atonal!=null)requireValid(m.atonal===true&&!m.fifths);
    if(m.breakBefore!=null)requireValid(['page','system'].includes(m.breakBefore));
    if(m.breakManual!=null)requireValid(m.breakManual===true);
    if(m.restSpan!=null){
      requireValid(i>=until&&Number.isInteger(m.restSpan)&&m.restSpan>=2&&i+m.restSpan<=c.measures.length);
      until=i+m.restSpan;
    }
    if(i<until&&(Object.keys(m.layers??{}).length||m.endClef||m.free||!m.events.every(n=>n.r&&!n.grace&&!n.inline)||m.events.reduce((s,n)=>s+ticks(n),0)!==meterLength(m.meter)*6))
      throw Error('長休符は休みの小節だけをまとめられます。先に「長休符」でまとめを解除してください。');
  }
  const used=new Set(), targets=new Map();
  function unique(id) {
    requireValid(xmlId(id) && !used.has(id));
    used.add(id);
  }
  for (const m of c.measures) {
    unique(m.id);
    if(m.recognition!=null){
      const {id,attempt,hash,remote}=m.recognition;
      requireValid(identifier(id)&&Number.isSafeInteger(attempt)&&attempt>0&&bool(remote)&&/^[a-f0-9]{64}$/.test(hash));
    }
    const audit=m.recognition?.audit??m.detachedAudit;
    if(audit!=null){
        const hash64=t=>typeof t==='string'&&/^[a-f0-9]{64}$/.test(t);
        const ids=xs=>Array.isArray(xs)&&xs.length<=512&&xs.every(xmlId);
        const reason=s=>typeof s==='string'&&s.length<=65536&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s);
        requireValid(identifier(audit.source)&&identifier(audit.revision)&&hash64(audit.base)&&
          (!m.recognition||hash64(m.recognition.resultHash)&&hash64(m.recognition.editionHash)&&
          (m.recognition.draft==null||identifier(m.recognition.draft)))&&
          short(audit.summary)&&Array.isArray(audit.global)&&audit.global.every(reason)&&
          Array.isArray(audit.groups)&&audit.groups.every(g=>g&&reason(g.reason)&&ids(g.ids))&&
          ids(audit.seen)&&audit.unverified===!!(audit.global.length||audit.groups.length));
      }
    if(m.review!=null){
      const {job,version,revision,decision,changes}=m.review;
      const pitch=v=>Array.isArray(v)&&v.length===2&&Number.isInteger(v[0])&&v[0]>=7&&v[0]<=56&&[-2,-1,0,1,2].includes(v[1]);
      requireValid([job,version,revision].every(identifier)&&['new','held','accepted','kept'].includes(decision)&&
        Array.isArray(changes)&&changes.length<=1&&changes.every(k=>xmlId(k?.id)&&pitch(k.from)&&pitch(k.to)&&
          (k.manualBefore===undefined||typeof k.manualBefore==='string'&&k.manualBefore.length>0&&k.manualBefore.length<=16384)));
    }
    if(m.request!=null)requireValid(typeof m.request==='string'&&m.request.trim()&&m.request.length<=500&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(m.request));
    if(m.xmlLink!=null){
      const {hash,lane,summary,returned,ids,chordIds}=m.xmlLink;
      if(m.xmlLink.returnChordHash!=null)requireValid(returned&&typeof m.xmlLink.returnChordHash==='string'&&/^[0-9a-f]{64}$/.test(m.xmlLink.returnChordHash));
      if(chordIds!=null)requireValid(!returned&&Array.isArray(chordIds)&&chordIds.length<=512&&
        chordIds.every(row=>Array.isArray(row)&&row.length<=4096&&row.every(group=>Array.isArray(group)&&
          group.length>=2&&group.length<=12&&group.every(xmlId))));
      requireValid(typeof hash==='string'&&/^[0-9a-f]{64}$/.test(hash)&&short(lane)&&short(summary)&&
        bool(returned)&&Array.isArray(ids)&&ids.length<=512&&ids.every(row=>Array.isArray(row)&&row.length<=4097&&row.every(xmlId)));
    }
    if(m.returnHash!=null)requireValid(typeof m.returnHash==='string'&&/^[0-9a-f]{64}$/.test(m.returnHash));
    if(m.returnIds!=null)requireValid(typeof m.returnIds==='string'&&/^[0-9a-f]{64}$/.test(m.returnIds)&&short(m.returnLane));
    requireValid(short(m.number) && bool(m.clef) && typeof m.meter==='string' && meterLength(m.meter) &&
      Array.isArray(m.events) && Array.isArray(m.regions) && Array.isArray(m.candidates) &&
      (c.sourceId || !(m.regions.length || m.candidates.length)) &&
      m.regions.every(validRegion) && m.candidates.every((r,i)=>validRegion(r,i) && !r.manual));
    if (m.sampleIndex!=null) requireValid(Number.isInteger(m.sampleIndex) && c.ref?.[m.sampleIndex]);
    if(m.layers!=null){
      requireValid(typeof m.layers==='object'&&!Array.isArray(m.layers));
      for(const [key,bar] of Object.entries(m.layers)){
        requireValid(['2','3','4'].includes(key)&&Array.isArray(bar)&&bar.length>0&&!m.restSpan);
        for(const n of bar){unique(n.id);requireValid(n.manual==null||bool(n.manual));for(const t of n.chord??[])unique(t.id)}
      }
    }
    const notes=new Set();
    targets.set(m.id,notes);
    let last=-1;
    for (const n of m.events) {
      unique(n.id);
      for(const tone of n.chord??[])unique(tone.id);
      requireValid((n.manual==null || bool(n.manual)) && (n.u==null || unit(n.u)));
      if (n.u!=null) { requireValid(n.u>last); last=n.u; }
      notes.add(n.id);
    }
  }
  requireValid(check(c.bars,c.meters,c.measures));
  for(const v of [2,3,4])requireValid(checkLayer(c.measures,v));
  // An endpoint collision may exceed MusicXML's numbering range even
  // if each individual voice is valid. Reject before committing the edit.
  slurChannels(c);
  divisions([...c.bars,...c.measures.flatMap(m=>Object.values(m.layers??{}))]);
  for (const a of c.notes) {
    unique(a.id);
    const page=a.page!=null;
    const location=page?Number.isSafeInteger(a.page)&&a.page>0&&c.sourceId&&a.sourceId===c.sourceId&&a.measureId==null&&a.noteId==null&&!a.needsTarget:
      targets.has(a.measureId)&&(a.noteId==null||targets.get(a.measureId).has(a.noteId));
    const position=p=>point(p)&&(!page||unit(p.v));
    requireValid(location && (a.group==null || ['self','ensemble','lesson'].includes(a.group)) &&
      (a.tool==null||['pen','marker','pencil'].includes(a.tool)) &&
      (a.needsTarget==null || bool(a.needsTarget)) && [0,1,2,3].includes(a.color) &&
      Number.isInteger(a.bpm) && a.bpm>=36 && a.bpm<=192 && ['source','edit'].includes(a.layer) &&
      (a.thick==null || bool(a.thick)) &&
      (a.points ? Array.isArray(a.points) && a.points.length && a.points.every(position) :
        short(a.text) && a.text.length<=500 && position(a)));
  }
  return c;
}

// A v2 reader ignores some unknown note fields. Mark records that need the
// notation reader so those clients skip them instead of editing a projection.
export const notationVersion=3;
import {validFormat} from './engraving.mjs';
import {detailKeys} from './expression.mjs';
import {techniqueKeys} from './techniques.mjs';
const extendedNote=n=>n.artSide||n.slurSide||n.inline||techniqueKeys.some(k=>n[k]!=null)||n.graces||n.wedgePhase||n.moreSlurs||n.roll||n.slurNumber||detailKeys.some(k=>n[k]!=null)||n.parenthesized||n.arpeggio||!Number.isInteger(n.a)||n.chord?.some(t=>t.cue||t.slur||t.tie||t.string||t.fret!=null||t.drum!=null||!Number.isInteger(t.a))||n.drum!=null||n.ratio||n.motif||n.beatPattern||n.slot||n.cue||n.head||n.fret!=null||n.string||n.words!=null||n.lyric!=null||
 n.stem||n.tempo||n.metric||n.beam||n.tech||n.fermataShape||n.pair||n.longGrace||n.graceType||n.tremolo>3||
 ![.125,.25,.5,.75,1,1.5,2,3,4,6,8].includes(n.d)||
 [n.art,...n.extraArts??[]].some(k=>!['','staccato','tenuto','accent','trill','fermata','staccatissimo','strong-accent','turn','mordent'].includes(k))||
 [n.dyn,...n.extraDynamics??[]].some(k=>!['','ppp','pp','p','mp','mf','f','ff','fff','sfz','fp'].includes(k));
function memberDestination(measures){
  let prior;
  for(const m of measures)for(const n of m.events){
    if(prior?.tie&&(prior.p!==n.p||prior.a!==n.a))return true;
    prior=n;
  }
  return false;
}
export const storageVersion=c=>c.ensemble!=null||memberDestination(c.measures)||c.measures.some(m=>m.xmlLink?.chordIds||m.xmlLink?.returnChordHash||m.voicesEdited||m.routeEdited||m.layers||m.signs||m.pattern||
 m.repeatAfterJump!=null||m.format||m.endClef||m.timeSymbol||m.free||m.staffKind||m.staffLines||m.tuning||m.atonal||m.cLine||m.clefShift||m.breakBefore||m.barline||m.endingStart||m.endingStop||m.repeatEnd>2||
 !['2/4','3/4','4/4','5/4','6/4','3/8','4/8','5/8','6/8','7/8','9/8','12/8','2/2','3/2'].includes(m.meter)||m.events.some(extendedNote))?notationVersion:schemaVersion;

export function record(c) {
  validate(c);
  return {...c,schemaVersion:storageVersion(c),musicxml:xml(c)};
}

export function readRecord(value) {
  const {musicxml,...data}=value;
  if(data.ensemble!=null)requireValid(data.schemaVersion===notationVersion);
  if(data.schemaVersion===notationVersion)data.schemaVersion=schemaVersion;
  else if(data.schemaVersion!==schemaVersion)throw Error('新しい保存形式です。奏を更新してから開いてください');
  // musicxml is an exported copy for tools outside 奏. The measures are the
  // source of truth, so a change in how xml() writes never locks a score out.
  requireValid(typeof musicxml==='string');
  return validate(hydrate(data));
}

export function newMeasure(events,number,meter,clef,id=uid('m')) {
  return {id,number:String(number),events:events.map(n=>({...n,id:n.id??uid('n'),
    ...(n.chord?{chord:n.chord.map(t=>({...t,id:t.id??uid('n')}))}:{})})),
    meter,clef,regions:[],candidates:[]};
}

export function createScore(x) {
  const {id=crypto.randomUUID(),title,part,genre,concert,bass,ref=null}=x;
  const c=hydrate({schemaVersion,id,title,part,genre,concert,bass,ref,localOnly:true,
    sourceId:ref?uid('s'):null,sourceHash:null,file:null,notes:[],
    measures:x.bars.map((b,i)=>{
      const m=newMeasure(b,x.numbers?.[i]??i+1,x.meters?.[i]??'4/4',x.clefs?.[i]??bass,x.measureIds?.[i]);
      if(x.attributes?.[i])Object.assign(m,x.attributes[i]);
      if (ref?.[i]) m.sampleIndex=i;
      return m;
    })});
  return validate(c);
}

export function insertMeasure(c,index,events) {
  requireValid(Number.isInteger(index) && index>=0 && index<=c.measures.length && c.measures.length<512);
  const prev=c.measures[Math.max(0,index-1)];
  const m=newMeasure(events.map(n=>({...n,id:uid('n')})),c.measures.length+1,prev.meter,prev.clef);
  if(prev.timeSymbol)m.timeSymbol=prev.timeSymbol;
  if(prev.cLine)m.cLine=prev.cLine;
  if(prev.staffKind)m.staffKind=prev.staffKind;
  if(prev.staffLines)m.staffLines=prev.staffLines;
  if(prev.tuning)m.tuning=[...prev.tuning];
  if(prev.atonal)m.atonal=true;
  if(prev.clefShift)m.clefShift=prev.clefShift;
  if(prev.fifths)m.fifths=prev.fifths;
  if(prev.chromatic)m.chromatic=prev.chromatic;
  if(prev.diatonic!=null)m.diatonic=prev.diatonic;
  c.measures.splice(index,0,m);
  try { validate(c); } catch (e) { c.measures.splice(index,1); throw e; }
  return m;
}

// Printed numbers are labels. Repetitions are a playback-only list of IDs.
export function playOrder(c,ids) {
  const bars=new Map(c.measures.map(m=>[m.id,m]));
  return ids.map(id=>{
    requireValid(bars.has(id));
    return bars.get(id);
  });
}

// Consecutive empty bars with the very same confirmed crop share a long rest.
function writingTarget(measures,at) {
  const m=measures[at];
  if (!m.regions.length || !m.events.every(n=>n.r)) return m;
  const same=other=>other.events.every(n=>n.r) && other.regions.length===m.regions.length &&
    m.regions.every((r,k)=>['page','x','y','w','h'].every(key=>other.regions[k][key]===r[key]));
  while (at>0 && same(measures[at-1])) at--;
  return measures[at];
}

export function annotation(c,m) {
  const bar=writingTarget(c.measures,m.at);
  const style={layer:m.layer??'edit',bpm:m.bpm,color:m.color??0,thick:m.thick??false};
  if(m.group)style.group=m.group;
  if(m.tool)style.tool=m.tool;
  if (m.points) {
    const points=m.points.map(p=>({at:p.at,...rowPoint(p)}));
    const parts=splitStroke(c.measures,points);
    return parts.map(a=>{
      const at=c.measures.findIndex(b=>b.id===a.measureId);
      return {...a,...style,measureId:writingTarget(c.measures,at).id,id:uid('a')};
    });
  }
  const target=bar.events[m.j];
  return [{...style,id:uid('a'),measureId:bar.id,...(target?{noteId:target.id}:{needsTarget:true}),
    ...rowPoint({x:m.x??.12,y:m.y??-68,musicX:m.musicX}),text:m.text}];
}

export function resolveMark(c,m) {
  const at=c.measures.findIndex(b=>b.id===m.measureId);
  return {at,j:c.measures[at]?.events.findIndex(n=>n.id===m.noteId)??-1};
}

// Run after an edit, never as an automatic repair of an untrusted backup.
/** `stepped`: the change is a series whose every step passed these checks. Its two
 * ends may join a slur differently, by way of a step that took it off. */
export function finishEdit(c,before,manual=true,stepped=false) {
  if(manual)syncFrets(c,before);
  const oldMeasures=new Map(before.measures.map(m=>[m.id,m]));
  const previous=new Map(before.measures.flatMap(m=>m.events.map(n=>[n.id,n])));
  const targets=new Map();
  for (const m of c.measures) {
    const ids=new Set(),old=oldMeasures.get(m.id);
    if(manual&&old&&['rehearsal','fifths','clef','meter','cLine','clefShift','chromatic','diatonic','barline',
      'staffKind','staffLines','atonal','free','timeSymbol','endClef','breakBefore','restSpan','repeatStart','repeatEnd','repeatAfterJump','endingStart','endingStop','endingType','jumpMode','pattern']
      .some(k=>old[k]!==m[k])||manual&&old&&['format','tuning'].some(k=>JSON.stringify(old[k])!==JSON.stringify(m[k])))m.routeEdited=true;
    if(manual&&old)for(const [v,events] of Object.entries(m.layers??{})){
      const prior=new Map(old.layers?.[v]?.map(n=>[n.id,n]));
      for(const n of events)if(JSON.stringify(prior.get(n.id))!==JSON.stringify(n)){
        n.manual=true;m.voicesEdited=true;
      }
    }
    for (const n of m.events) {
      if(n.slot&&(!n.r||m.events.length>1))delete n.slot;
      // A whole rest stands in the middle of its bar, which says nothing
      // about where a shorter event in its place begins.
      if(n.u!=null&&old?.events.length===1&&old.events[0].r&&old.events[0].id===n.id&&m.events.length>1)delete n.u;
      if (previous.get(n.id)?.r===false && n.r) n.id=uid('n');
      n.id??=uid('n');
      for(const tone of n.chord??[])tone.id??=uid('n');
      if (manual && JSON.stringify(previous.get(n.id))!==JSON.stringify(n)) n.manual=true;
      ids.add(n.id);
    }
    targets.set(m.id,ids);
  }
  for (const a of c.notes) {
    if (a.noteId && !targets.get(a.measureId)?.has(a.noteId)) {
      delete a.noteId;
      a.needsTarget=true;
    }
  }
  // Older records may contain a tie entering a cue. Keep them readable,
  // but never introduce a new connection across a guide/player boundary.
  const mixedTies=measures=>{
    const keys=new Set();
    for(const v of [1,2,3,4]){
      let previous;
      for(const m of measures)for(const n of v===1?m.events:m.layers?.[v]??[]){
        if(!!previous?.cue!==!!n.cue&&(previous?.tie||previous?.chord?.some(t=>t.tie)))
          keys.add(JSON.stringify([v,previous.id,n.id]));
        previous=n;
      }
    }
    return keys;
  };
  const mixed=mixedTies(c.measures);
  if(mixed.size&&!stepped){
    const old=mixedTies(before.measures);
    for(const key of mixed)if(!old.has(key))throw Error('キューと通常音をタイで接続できません');
  }
  if(!stepped){
    checkGroupEdits(c.measures,before.measures);
    checkSlideEdits(c.measures,before.measures);
    checkOctaveEdits(c.measures,before.measures);
    checkSlurEdits(c.measures,before.measures);
  }
  validate(c);
  if(!stepped)checkPatternEdit(c.measures,before.measures);
}

export async function migrate(value,file) {
  if (value.schemaVersion===notationVersion) return readRecord(structuredClone(value));
  if (value.schemaVersion===schemaVersion) {
    requireValid(value.ensemble==null);
    return validate(hydrate(structuredClone(value)));
  }
  requireValid(value.schemaVersion===undefined && identifier(value.id) && Array.isArray(value.notes) &&
    value.boxes && !Array.isArray(value.boxes) && typeof value.boxes==='object' &&
    check(value.bars,value.meters) && (!value.meters || value.bars.length===value.meters.length) &&
    (!value.clefs || value.bars.length===value.clefs.length));
  const x=structuredClone(value);
  // A retry after an aborted transaction produces the same identities.
  x.measureIds=x.bars.map((b,i)=>{
    // 0.2 did not record which pitches were corrected by hand.
    b.forEach((n,j)=>{
      n.id='n-'+x.id+'-'+i+'-'+j;
      if (!n.r) n.manual=true;
    });
    return 'm-'+x.id+'-'+i;
  });
  const c=createScore(x);
  if (file || x.ref || Object.keys(x.boxes).length || x.notes.some(m=>m.layer==='source')) c.sourceId='s-'+x.id;
  if (x.file && !file) throw Error('旧データの原譜が見つかりません。');
  if (file) {
    requireValid(!x.file || x.file.size===file.size);
    c.sourceHash=await digest(file);
    c.file={name:file.name,size:file.size};
  }
  for (const [k,b] of Object.entries(x.boxes)) {
    requireValid(/^\d+$/.test(k) && c.measures[k] && valid(b));
    c.measures[k].regions=[{...region(b,'legacy'),manual:true}];
  }
  for (const m of x.notes) {
    requireValid(Number.isInteger(m.at) && c.measures[m.at] && Number.isInteger(m.j) && m.j>=0);
    if (m.points) requireValid(Array.isArray(m.points) && m.points.length);
    for (const p of m.points??[m]) {
      requireValid(Number.isInteger(p.at) && c.measures[p.at] &&
        (m.points || p.x!=null || p.y!=null ? unit(p.x) && Number.isFinite(p.y) && Math.abs(p.y)<500 : true) &&
        (p.musicX==null || Number.isFinite(p.musicX) && Math.abs(p.musicX)<=1));
    }
    for (const a of annotation(c,m)) {
      a.id='a-'+x.id+'-'+c.notes.length;
      c.notes.push(a);
    }
  }
  return validate(c);
}
