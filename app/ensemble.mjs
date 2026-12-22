import {indexMusic,partList,project} from './exchange.mjs';
import {members,alterations,meterLength,keyAlter} from './model.mjs';
import {total} from './rhythm.mjs';
import {accidental} from './score.mjs';
import {validTab} from './tab.mjs';
import {validFormat} from './engraving.mjs';
import {beamOwners,crossed,validCrossing,staffChoices} from './ensemble-beams.mjs';
import {staffRoles,regular} from './staff-roles.mjs';
import {staffTimes,validInline} from './inline.mjs';

const ensure=(condition,message='合奏譜と対象の音が一致しません')=>{if(!condition)throw Error(message)};
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
const key=t=>[t.p,t.a];
const serialize=doc=>new XMLSerializer().serializeToString(doc).replace(/^<\?xml\s+[^?]*\?>/i,'');
const byNumber=(a,b)=>a.localeCompare(b,'en',{numeric:true});

// A part-local projection avoids cloning an entire symphony for every voice.
// Keep source event ordinals for edits. Part names and printed numbers are
// labels and need not be unique; no source pointers are saved in a draft.
function localPart(index,part){
 if(index.parts.length===1)return index;
 const doc=index.doc.implementation.createDocument(null,'score-partwise');
 const list=doc.createElement('part-list');
 const entry=[...index.doc.querySelectorAll('part-list > score-part')].find(t=>t.getAttribute('id')===part.id);
 list.append(doc.importNode(entry,true));
 doc.documentElement.append(list,doc.importNode(index.parts[part.p],true));
 return indexMusic(serialize(doc));
}
function buildStaff(index,part,staff,lanes,sizes,spans,refs,records){
 const sheet={...part,staff,voices:[],measures:[]};
 sheet.roles=staffRoles(index.roles,staff,part.count);
 sheet.alternative=!regular(sheet);
 ensure(lanes.length<=4,'1五線に5声部以上あります');
 const coverage=lane=>new Set(refs.get(lane)?.map(r=>r.i)).size;
 const complete=!sizes.length&&coverage(lanes[0])<part.count&&lanes.find(lane=>coverage(lane)===part.count);
 const reference=complete&&project(index,complete,null,true).music;
 if(reference)for(const [i,bar] of reference.bars.entries()){
   const [a,d]=total(bar);
   sizes[i]=2*a/d;
 }
 for(const [slot,lane] of lanes.entries()){
   const {voice}=index.lanes.get(lane);
   const music=lane===complete?reference:project(index,lane,sizes.length?sizes:null,true).music;
   ensure(music.bars.length===part.count,'パート間の小節数が一致しません');
   const source=refs.get(lane)??[];
   let cursor=0;
   for(const [i,bar] of music.bars.entries()){
     const meta=music.attributes[i],meter=music.meters[i];
     ensure(!meta.format||validFormat(meta.format),'組版設定を確認してください');
     const [beats,den]=total(bar);
     const size=meta.free?2*beats/den:meta.pickup?meta.pickup/6:meterLength(meter);
     sizes[i]??=size;
     spans[i]??=[beats,den];
     ensure(size===sizes[i]&&same(spans[i],[beats,den]),
       '第'+(i+1)+'小節のパート間の長さが異なります');
     if(!slot)sheet.measures.push({...meta,meter,clef:music.clefs[i],number:music.numbers[i],events:bar});
     else{
       const m=sheet.measures[i];
       ensure(m.meter===meter&&m.clef===music.clefs[i]&&m.chromatic===meta.chromatic);
       ensure(!(meta.free||m.free),'第'+(i+1)+'小節の複声部と無拍子は原文で確認してください');
       if(!bar[0].slot)(m.layers??={})[slot+1]=bar;
     }
     for(const [j,n] of bar.entries()){
       if(n.slot)continue;
       for(const [member,t] of members(n).entries()){
         const ref=source[cursor++];
         ensure(ref&&ref.i===i&&ref.chord===(member>0),'和音の対象を確認してください');
         records.set(ref.serial,{...ref,sheet,voice,j,member,n,t,original:key(t)});
       }
     }
   }
   ensure(cursor===source.length,'投影できない音があります');
   sheet.voices.push(voice);
 }
 for(const m of sheet.measures){
   ensure(validTab(m,m.events),'声部間に弦の重複があります');
   ensure(validInline(m.events,m),'同一五線の途中変更を原文で確認してください');
 }
 sheet.bars=sheet.measures.map(m=>m.events);
 sheet.clefs=sheet.measures.map(m=>m.clef);
 sheet.meters=sheet.measures.map(m=>m.meter);
 return sheet;
}
export function ensemble(raw){
 const index=indexMusic(raw),parts=partList(index),sheets=[],records=new Map(),sizes=[];
 const refs=parts.map(()=>new Map()),spans=[];
 const groups=beamOwners(index);
 let projection;
 ensure(parts.length&&parts[0].count&&parts[0].count<=512&&parts.every(p=>p.count===parts[0].count),
   '各パートは同じ数の1〜512小節にしてください');
 for(const [serial,e] of index.events.entries()){
   if(e.grace)continue;
   const group=groups.get(serial),owner=group==null?e.staff:index.events[group].staff;
   if(owner!==e.staff){
     projection??=index.doc.cloneNode(true);
   }
   const lane=JSON.stringify([0,owner,e.voice]),map=refs[e.p];
   if(!map.has(lane))map.set(lane,[]);
   map.get(lane).push({serial,i:e.i,chord:e.chord,el:e.el,onset:e.onset,group,display:e.staff,printed:e.staff});
 }
 if(projection){
   const notes=projection.querySelectorAll('score-partwise > part > measure > note');
   for(const [serial,first] of groups)if(index.events[serial].staff!==index.events[first].staff)
     notes[serial].querySelector(':scope > staff').textContent=index.events[first].staff;
 }
 const source=projection?indexMusic(serialize(projection)):index;
 for(const part of parts){
   const local=localPart(source,part);
   const staves=new Map();
   for(const [lane,{staff}] of local.lanes){
     if(!staves.has(staff))staves.set(staff,[]);
     staves.get(staff).push(lane);
   }
   ensure(staves.size,'空のパートがあります');
   // An upper ossia can be silent for several whole measures. When the
   // lower staff is complete, use it to establish the real measure sizes.
   const covers=staff=>staves.get(staff).some(key=>new Set(refs[part.p].get(key)?.map(r=>r.i)).size===part.count);
   const order=[...staves.keys()].sort(byNumber);
   const reference=!sizes.length&&order.find(covers),start=sheets.length;
   for(const staff of reference?[reference,...order.filter(n=>n!==reference)]:order){
     const lanes=staves.get(staff).sort((a,b)=>byNumber(local.lanes.get(a).voice,local.lanes.get(b).voice));
     try{sheets.push(buildStaff(local,part,staff,lanes,sizes,spans,refs[part.p],records))}
     catch(e){throw Error('パート'+(part.p+1)+'・五線'+staff+'　'+e.message)}
   }
   if(reference&&reference!==order[0])sheets.push(...sheets.splice(start).sort((a,b)=>byNumber(a.staff,b.staff)));
 }
 ensure(records.size===index.events.filter(e=>!e.grace).length);
 const byBar=Array.from({length:sizes.length},()=>[]);
 for(const r of records.values())byBar[r.i].push(r);
 const session={raw,index,parts,sheets,byBar,records,sizes,changes:new Set(),undo:[],redo:[]};
 for(const i of byBar.keys())for(const run of crossed(session,i))
   ensure(validCrossing(session,run),'第'+(i+1)+'小節の五線間連桁は原文で確認してください');
 return session;
}
export function editable(r){
 return !!r&&!r.n.r&&!r.n.cue&&!r.t.cue&&!r.n.grace&&!r.n.graces&&!r.n.octave&&r.t.drum==null&&!r.t.string&&r.t.fret==null&&
   !r.el.querySelector('tie,tied,accidental-text,glissando,slide,bend,hammer-on,pull-off,harmonic')&&
   r.el.querySelectorAll(':scope > accidental').length<=1&&!r.el.querySelector(':scope > accidental > *, :scope > pitch > * > *')&&
   r.el.querySelectorAll(':scope > pitch').length===1;
}
function apply(session,patch){
 const {serial,from,to}=patch,r=session.records.get(serial);
 if(patch.kind==='staff'){
   ensure(r?.display===from&&staffChoices(session,r).some(s=>s.staff===to),'移動先の五線を確認してください');
   const run=session.byBar[r.i].filter(n=>n.group===r.group);
   ensure(validCrossing(session,run),'単音の連桁を選択してください');
   r.display=to;
 }else{
 ensure(editable(r)&&same(key(r.t),from),'対象音が変わったか、タイ・装飾・特殊記譜を含む音です');
 ensure(Number.isInteger(to[0])&&to[0]>=7&&to[0]<=56&&alterations.includes(to[1]),'音域・臨時記号を確認してください');
 ensure(!members(r.n).some(t=>t!==r.t&&same(key(t),to))||same(to,r.original),'和音の他の音と重なります');
 [r.t.p,r.t.a]=to;
 }
 if(same(key(r.t),r.original)&&r.display===r.printed)session.changes.delete(serial);else session.changes.add(serial);
}
export function changeStaff(session,serial,to){
 const from=session.records.get(serial)?.display;
 if(from===to)return;
 const patch={serial,from,to,kind:'staff'};
 apply(session,patch);
 session.undo.push(patch);session.redo.length=0;
}
export function changePart(session,serial,p,a){
 const r=session.records.get(serial);
 ensure(r);
 const patch={serial,from:key(r.t),to:[p,a]};
 if(same(patch.from,patch.to))return;
 apply(session,patch);
 session.undo.push(patch);session.redo.length=0;
}
export function stepPart(session,redo=false){
 const source=redo?session.redo:session.undo;
 const patch=source.at(-1);
 ensure(patch,'変更履歴がありません');
 apply(session,redo?patch:{...patch,from:patch.to,to:patch.from});
 (redo?session.undo:session.redo).push(source.pop());
 return patch.serial;
}
export function draftPart(session){
 return {version:1,undo:structuredClone(session.undo),redo:structuredClone(session.redo)};
}
export function restorePart(raw,draft){
 const session=ensemble(raw);
 if(!draft)return session;
 ensure(draft.version===1&&Array.isArray(draft.undo)&&Array.isArray(draft.redo),'合奏の保存形式を確認してください');
 for(const patch of draft.undo)apply(session,patch);
 session.undo=structuredClone(draft.undo);session.redo=structuredClone(draft.redo);
 const count=session.redo.length;
 for(let i=0;i<count;i++)stepPart(session,true);
 for(let i=0;i<count;i++)stepPart(session,false);
 return session;
}

function setPitch(note,r){
 const doc=note.ownerDocument,tag=k=>doc.createElementNS(note.namespaceURI,k);
 const pitch=note.querySelector(':scope > pitch'),step=pitch.querySelector('step'),octave=pitch.querySelector('octave');
 let alter=pitch.querySelector('alter');
 ensure('CDEFGAB'.indexOf(step.textContent.trim())+7*Number(octave.textContent)===r.original[0]&&
   Number(alter?.textContent??0)===r.original[1]);
 step.textContent='CDEFGAB'[r.t.p%7];octave.textContent=Math.floor(r.t.p/7);
 if(!alter){alter=tag('alter');pitch.insertBefore(alter,octave)}
 alter.textContent=r.t.a;
 setSign(note,r.t.a);
}
function setSign(note,value){
 let mark=note.querySelector(':scope > accidental');
 if(!mark){
   mark=note.ownerDocument.createElementNS(note.namespaceURI,'accidental');
   const next=[...note.children].find(e=>['time-modification','stem','notehead','notehead-text','staff','beam','notations','lyric','play','listen'].includes(e.tagName));
   note.insertBefore(mark,next??null);
 }
 mark.textContent=accidental(value);
}
// Only supply newly necessary signs. Preserve existing editorial signs,
// unknown notation, and the original pitches of all following notes.
function followingSigns(session,notes,bar){
 const rows=session.byBar[bar].slice().sort((a,b)=>a.onset[0]/a.onset[1]-b.onset[0]/b.onset[1]);
 const states=new Map();
 const timing=new Map(session.sheets.map(s=>[s,staffTimes(s.measures[bar])]));
 function needed(r,staff,side,skip,p,a){
   const id=JSON.stringify([r.sheet.p,staff,side]);
   if(!states.has(id))states.set(id,{fifths:r.sheet.measures[bar].fifths??0,active:new Map()});
   const state=states.get(id);
   const key=timing.get(r.sheet)?.notes.get(r.n)?.key;
   if(key!==state.key){
     state.key=key;state.fifths=key.inline.fifths;state.active.clear();
   }
   if(skip)return false;
   const prior=state.active.get(p)??keyAlter(state.fifths,p);
   state.active.set(p,a);
   return prior!==a;
 }
 for(const r of rows){
   const skip=r.n.r||r.t.drum!=null||r.el.querySelector('tie[type="stop"],tied[type="stop"]');
   const old=needed(r,r.printed,'before',skip,...r.original);
   const now=needed(r,r.display,'after',skip,r.t.p,r.t.a);
   if(!old&&now&&!notes[r.serial].querySelector(':scope > accidental'))setSign(notes[r.serial],r.t.a);
 }
}
// Do not regenerate a score from a staff projection. Patch a detached
// copy of the encoded pitches and signs, then check the whole tree.
export function ensembleXML(session){
 if(!session.changes.size)return session.raw.replace(/^<\?xml\s+[^?]*\?>/i,
   declaration=>declaration.replace(/\bencoding\s*=\s*(['"])utf-16(?:le|be)?\1/i,'encoding="UTF-8"'));
 const doc=session.index.doc.cloneNode(true);
 const notes=doc.querySelectorAll('score-partwise > part > measure > note');
 const changedBars=new Set();
 for(const serial of session.changes){
   const r=session.records.get(serial);
   changedBars.add(r.i);
   if(!same(key(r.t),r.original)){
     ensure(editable(r));
     setPitch(notes[serial],r);
   }
   if(r.display!==r.printed)notes[serial].querySelector(':scope > staff').textContent=r.display;
 }
 for(const i of changedBars)followingSigns(session,notes,i);
 const text=serialize(doc),returned=indexMusic(text);
 ensure(returned.doc.documentElement.isEqualNode(doc.documentElement),'出力と原文の未編集部分が一致しません');
 for(const i of session.changes){
   const n=returned.events[i],r=session.records.get(i);
   ensure(n.pitch==='CDEFGAB'[r.t.p%7]+Math.floor(r.t.p/7)&&n.alter===r.t.a&&same(r.onset,n.onset)&&n.staff===r.display);
 }
 return text;
}
