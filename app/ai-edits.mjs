// The vocabulary shared by the MCP server and the app. Plain names in, checked
// edits out. Both sides run the same code, so a proposal that passes the server
// is applied through the ordinary edit, validation and undo of the app.
import {kinds,printed,dots,levels,withLevels,fitGroup,beamLevels} from './rhythm.mjs';
import {marksOf,setSlur,spans,changeMeter,dynamics} from './model.mjs';
import {removeSlur} from './connections.mjs';
import {bars,rowsOf,permille} from './ai-bars.mjs';
import {setClef} from './clefs.mjs';
import {finishEdit,hydrate} from './document.mjs';
import {reviewAudit} from './rehearsal.mjs';
import {pendingChecks} from './checks.mjs';
export {rowsOf};

const steps='CDEFGAB',marks={'-2':'bb','-1':'b',0:'',1:'#',2:'##'};
const values={maxima:null,breve:16,whole:8,half:4,quarter:2,eighth:1,'16th':.5,'32nd':.25,'64th':.125,'128th':.0625,'256th':.03125,'512th':.015625,'1024th':.0078125};
const valueName=d=>Object.entries(values).find(([,v])=>v===printed(d))?.[0]??String(d);
const articulations=['staccato','tenuto','accent','strong-accent','staccatissimo','detached-legato','fermata','trill','turn','inverted-turn','mordent','inverted-mordent','breath-mark','caesura'];
const fail=text=>{throw Error(text)};
// The server and the app apply the same proposal separately. Both must give a
// new note the same identity, or a later proposal could not refer to it.
let fresh=kind=>kind+'-'+crypto.randomUUID();

export const pitchName=({p,a})=>steps[p%7]+(marks[a]??(a>0?'+':'')+a)+Math.floor(p/7);
export function readPitch(text){
 const m=/^([A-Ga-g])(##|bb|x|#|b|n)?([0-8])$/.exec(String(text).trim().replaceAll('♯','#').replaceAll('♭','b').replaceAll('♮','n'));
 if(!m)fail('音名「'+text+'」を読めません。C4、F#4、Bb3 の形で指定してください。');
 const p=7*+m[3]+steps.indexOf(m[1].toUpperCase());
 if(p<7||p>56)fail('音域は C1〜C8 です。');
 return {p,a:({'#':1,b:-1,'##':2,x:2,bb:-2})[m[2]]??0};
}
const row=(m,voice)=>voice===1?m.events:m.layers?.[voice];
export function describeNote(n,hand){
 const out={id:n.id};
 if(n.slot)return {...out,empty:true};
 if(n.r)out.rest=true;else{out.pitch=pitchName(n);if(n.chord?.length)out.chord=n.chord.map(pitchName)}
 out.value=valueName(n.d);if(dots(n.d))out.dots=dots(n.d);
 const groups=levels(n).map(([actual,normal,start,stop])=>({actual,normal,...(start?{start:true}:{}),...(stop?{stop:true}:{})}));
 if(groups.length)out.tuplets=groups;
 if(n.tie||n.chord?.some(t=>t.tie))out.tie=true;
 if(marksOf(n).length)out.articulations=marksOf(n);
 for(const [name,key] of [['dynamic','dyn'],['fingering','finger'],['bow','bow'],['text','words'],['tempo','tempo'],['lyric','lyric'],['harmony','harmony']])if(n[key])out[name]=n[key];
 if(n.graces||n.grace)out.graceNotes=true;
 if(hand?hand.has(n.id):n.manual)out.correctedByHand=true;
 return out;
}
export function describeMeasures(c,from=1,to=c.measures.length,hand){
 const first=Math.max(0,Math.floor(from)-1),last=Math.min(c.measures.length,Math.floor(to));
 const at=new Map(c.measures.flatMap((m,i)=>m.events.map(n=>[n,i]))),all=c.bars.flat();
 const slurs=spans(c.bars).filter(([,,kind])=>kind==='slur').map(([a,b])=>[all[a],all[b]]);
 return c.measures.slice(first,last).map((m,k)=>{
   const i=first+k,out={measure:m.id,position:i+1,printedNumber:m.number,meter:m.meter,clef:m.cLine?'C'+m.cLine:m.clef?'bass':'treble',key:m.fifths??0,notes:m.events.map(n=>describeNote(n,hand))};
   if(m.request)out.userRequest=m.request;
   for(const [v,notes] of Object.entries(m.layers??{}))(out.otherVoices??={})[v]=notes.map(n=>describeNote(n,hand));
   const joined=slurs.filter(([a,b])=>at.get(a)<=i&&at.get(b)>=i).map(([a,b])=>({from:a.id,to:b.id}));
   if(joined.length)out.slurs=joined;
   if(m.regions.length)out.frame=m.regions.map(r=>({page:r.page,x:permille(r.x),w:permille(r.w)}));
   for(const key of ['rehearsal','restSpan','pickup','repeatStart','repeatEnd','endingStart'])if(m[key])out[key]=m[key];
   return out;
 });
}
/** What a proposal was based on. Any later change of the measure is detected. */
export const measureText=m=>JSON.stringify([m.events,m.layers??null,m.meter,m.fifths??0,m.rehearsal??'',m.clef,m.cLine??0,m.clefShift??0,m.staffKind??'',!!m.repeatStart,m.repeatEnd??0]);
/** Where the measure is on the source, and the length of a long rest. */
export const frameText=m=>JSON.stringify([m.regions.map(r=>[r.page,r.x,r.y,r.w,r.h]),m.restSpan??0]);
// A fingerprint against stale proposals, not a security boundary.
export function markOf(text){
 let a=0xdeadbeef,b=0x41c6ce57;
 for(let i=0;i<text.length;i++){const k=text.charCodeAt(i);a=Math.imul(a^k,2654435761);b=Math.imul(b^k,1597334677)}
 a=Math.imul(a^a>>>16,2246822507)^Math.imul(b^b>>>13,3266489909);b=Math.imul(b^b>>>16,2246822507)^Math.imul(a^a>>>13,3266489909);
 return (b>>>0).toString(16).padStart(8,'0')+(a>>>0).toString(16).padStart(8,'0');
}
export const contentMark=m=>markOf(measureText(m));
export const frameMark=m=>markOf(frameText(m));

function decorate(n,x){
 if(x.pitch!=null){Object.assign(n,readPitch(x.pitch));n.r=false}
 if(x.rest===true){if(!n.r)n.id=fresh('n');n.r=true;n.a=0;for(const key of ['chord','tie','grace','graces','graceType','longGrace','afterGrace','courtesy'])delete n[key];n.finger=n.bow=''}
 else if(x.rest===false)n.r=false;
 if(x.chord!=null){
   if(!Array.isArray(x.chord)||x.chord.length>11)fail('和音の追加音は11音までです。');
   const old=n.chord??[];
   n.chord=x.chord.map(readPitch).filter(t=>t.p!==n.p).map(t=>({...old.find(o=>o.p===t.p&&o.a===t.a),...t,id:old.find(o=>o.p===t.p&&o.a===t.a)?.id??fresh('n')}));
   if(!n.chord.length)delete n.chord;
 }
 if(x.articulations!=null){
   if(!Array.isArray(x.articulations)||x.articulations.some(a=>!articulations.includes(a)))fail('奏法は '+articulations.join('、')+' から指定してください。');
   const [first='',...rest]=new Set(x.articulations);
   n.art=first;if(rest.length)n.extraArts=rest;else delete n.extraArts;
 }
 if(x.dynamic!=null){if(!dynamics.includes(x.dynamic))fail('強弱記号「'+x.dynamic+'」は使えません。');n.dyn=x.dynamic}
 if(x.fingering!=null)n.finger=String(x.fingering);
 if(x.bow!=null){if(!['','up-bow','down-bow'].includes(x.bow))fail('運弓は up-bow か down-bow です。');n.bow=x.bow}
 if(x.text!=null){if(x.text)n.words=String(x.text);else delete n.words}
 if(x.tempo!=null){delete n.metric;delete n.unit;delete n.dottedBeat;if(x.tempo)n.tempo=Number(x.tempo);else delete n.tempo}
 if(x.tie!=null){if(x.tie)n.tie=true;else delete n.tie}
}
const readValue=x=>{
 const base=values[x.value];
 if(!base)fail('音価は '+Object.keys(values).filter(k=>values[k]).join('、')+' から指定してください。');
 const d=base*(2-2**-(x.dots??0));
 if(!kinds[d])fail('付点の数を確認してください。');
 return d;
};
function build(items,known,outer=[]){
 const out=[];
 for(const [i,x] of items.entries()){
   if(x?.tuplet){
     const {actual,normal}=x.tuplet;
     if(![actual,normal].every(n=>Number.isInteger(n)&&n>0&&n<=512)||!Array.isArray(x.notes)||!x.notes.length)fail('tuplet には actual・normal と notes を指定してください。');
     out.push(...build(x.notes,known,[...outer,[actual,normal]]));continue;
   }
   const old=x?.id?known.get(x.id):null;
   if(x?.id&&!old)fail('音 '+x.id+' は対象の小節にありません。');
   let n=old?structuredClone(old):{id:fresh('n'),p:30,a:0,r:true,d:2,art:'',dyn:'',finger:''};
   if(!old&&x.pitch==null&&!x.rest)fail((i+1)+'番目の音に pitch か rest を指定してください。');
   if(x.value!=null)n.d=readValue(x);else if(!old)fail((i+1)+'番目の音に value を指定してください。');
   for(const key of ['beam','fan','slot'])delete n[key];
   if(!old||x.value!=null)delete n.u;
   decorate(n,x);n.path=outer;out.push(n);
 }
 return out;
}
// Mark where each nested group opens and closes from the paths collected above.
function group(items){
 const flat=[];
 (function walk(list,rows){
   list.forEach((x,i)=>{
     const first=i===0,last=i===list.length-1,open=rows.map(([a,b,s,e])=>[a,b,s&&first,e&&last]);
     if(x?.tuplet)walk(x.notes,[...open,[x.tuplet.actual,x.tuplet.normal,true,true]]);
     else flat.push(open);
   });
 })(items,[]);
 return flat;
}
function arrange(items,known){
 const rows=group(items),result=build(items,known).map(({path,...n},i)=>withLevels(n,rows[i]));
 // A tuplet of short values reads best under one beam.
 for(let i=0;i<result.length;i++){
   if(!rows[i][0]?.[2])continue;
   let z=i;while(z<result.length&&!rows[z][0]?.[3])z++;
   const part=result.slice(i,z+1);
   if(part.length>1&&part.every(n=>beamLevels(n)))part.forEach((n,k)=>{n.beam=!k?'begin':k===part.length-1?'end':'continue'});
   i=z;
 }
 return result;
}
const measureOf=(c,id)=>{const i=c.measures.findIndex(m=>m.id===id);if(i<0)fail('小節 '+id+' がありません。score を読み直してください。');return i};
function noteOf(c,id){
 for(const [i,m] of c.measures.entries())for(const voice of [1,2,3,4]){
   const k=row(m,voice)?.findIndex(n=>n.id===id)??-1;
   if(k>=0)return {i,m,voice,k,n:row(m,voice)[k]};
 }
 fail('音 '+id+' がありません。score を読み直してください。');
}
const run={
 set_note(c,x){const {n}=noteOf(c,x.note);decorate(n,x)},
 replace_measure(c,x){
   const m=c.measures[measureOf(c,x.measure)],voice=x.voice??1,bar=row(m,voice);
   if(![1,2,3,4].includes(voice)||voice>1&&!m.layers)fail('声部を確認してください。');
   if(!Array.isArray(x.notes)||!x.notes.length||x.notes.length>512)fail('notes を指定してください。');
   const result=arrange(x.notes,new Map((bar??[]).map(n=>[n.id,n])));
   if(new Set(result.map(n=>n.id)).size!==result.length)fail('同じ音の id を2回使っています。');
   if(voice===1)m.events=result;else m.layers[voice]=result;
 },
 fit_tuplet(c,x){
   const a=noteOf(c,x.from),z=noteOf(c,x.to);
   if(a.m!==z.m||a.voice!==z.voice)fail('連符は1つの小節・声部の中で指定してください。');
   fitGroup(row(a.m,a.voice),Math.min(a.k,z.k),Math.max(a.k,z.k),x.value?readValue(x):undefined);
 },
 slur(c,x){
   const a=noteOf(c,x.from),b=noteOf(c,x.to);
   if(a.voice!==b.voice)fail('スラーは同じ声部の音で指定してください。');
   const rows=c.measures.map(m=>row(m,a.voice)??[]),all=rows.flat();
   const old=spans(rows).find(([i,j,kind,s,,e])=>kind==='slur'&&s==null&&e==null&&all[i]===a.n&&all[j]===b.n);
   if(x.remove){if(!old)fail('外すスラーがありません。');removeSlur(a.n,b.n,old[4]??1)}
   else if(!old)setSlur(rows,a.n,b.n);
 },
 set_measure(c,x){
   const i=measureOf(c,x.measure),m=c.measures[i],z=x.through!=null?measureOf(c,x.through):i;
   if(z<i)fail('through は measure より後の小節です。');
   if(x.key!=null&&(!Number.isInteger(x.key)||Math.abs(x.key)>7))fail('key は −7〜7（♭が負）です。');
   if(x.clef!=null&&!['G','F','C3','C4'].includes(x.clef))fail('clef は G、F、C3、C4 です。');
   for(let k=i;k<=z;k++){
     const t=c.measures[k];
     if(x.meter!=null&&t.meter!==x.meter){
       try{changeMeter(c,k,x.meter)}catch(e){fail('第'+(k+1)+'小節　'+e.message)}
       delete t.timeSymbol;
     }
     if(x.key!=null){delete t.atonal;t.fifths=x.key}
     if(x.clef!=null)setClef(t,x.clef);
   }
   if(x.rehearsal!=null)m.rehearsal=String(x.rehearsal).slice(0,80);
   if(x.repeatStart!=null){m.repeatStart=x.repeatStart===true;m.routeEdited=true}
   if(x.repeatEnd!=null){
     if(![0,2,3,4].includes(x.repeatEnd))fail('repeatEnd は演奏回数（2〜4）、外すときは 0 です。');
     m.repeatEnd=x.repeatEnd;if(!m.repeatEnd)delete m.repeatAfterJump;m.routeEdited=true;
   }
 },
 ...Object.fromEntries(Object.entries(bars).map(([op,fn])=>[op,(c,x)=>fn(c,x,{measure:id=>measureOf(c,id),id:kind=>fresh(kind),
   build:(notes,known)=>{
     if(!Array.isArray(notes)||!notes.length||notes.length>512)fail('音を指定してください。');
     const list=arrange(notes,known);
     if(new Set(list.map(n=>n.id)).size!==list.length)fail('同じ音の id を2回使っています。');
     return list;
   }})]))
};
export const editNames=Object.keys(run);
/** Apply to the given score. The caller validates and restores on failure. */
export function applyEdits(c,edits,seed=crypto.randomUUID()){
 if(!Array.isArray(edits)||!edits.length||edits.length>400)fail('edits は1〜400件で指定してください。');
 let count=0;const before=fresh;
 fresh=kind=>kind+'-'+seed+'-'+(count++).toString(36);
 try{
   for(const [i,x] of edits.entries()){
     if(!x||!Object.hasOwn(run,x.op))fail((i+1)+'件目の op は '+editNames.join('、')+' から指定してください。');
     try{run[x.op](c,x)}catch(e){throw Error((i+1)+'件目（'+x.op+'）　'+e.message)}
     // Rests added to fill a measure are named here, not at random later.
     for(const m of c.measures)for(const n of m.events)n.id??=fresh('n');
   }
 }finally{fresh=before}
}
/** Measures that differ, by position in the edited score. */
export function touched(before,after){
 const old=new Map(before.measures.map(m=>[m.id,m])),next=new Set(after.measures.map(m=>m.id));
 const list=after.measures.flatMap((m,i)=>{
   const o=old.get(m.id);
   if(o&&measureText(o)===measureText(m)&&frameText(o)===frameText(m))return [];
   return [{i,id:m.id,added:!o,framed:!o||frameText(o)!==frameText(m)}];
 });
 for(const [k,m] of before.measures.entries())if(!next.has(m.id)){
   // Shown where the measure used to be.
   const prior=before.measures.slice(0,k).reverse().find(x=>next.has(x.id));
   list.push({i:prior?after.measures.findIndex(x=>x.id===prior.id):0,id:m.id,removed:true,framed:true,was:k});
 }
 return list.sort((a,b)=>a.i-b.i);
}
const everyNote=c=>c.measures.flatMap(m=>[m.events,...Object.values(m.layers??{})].flat());
export const handNotes=c=>new Set(everyNote(c).filter(n=>n.manual).map(n=>n.id));
export const handWork=(before,after,hand=handNotes(before))=>{
 const bare=({manual,u,...n})=>JSON.stringify(n),next=new Map(everyNote(after).map(n=>[n.id,bare(n)]));
 return everyNote(before).filter(n=>hand.has(n.id)&&next.get(n.id)!==bare(n)).length;
};

// ---- Stages of a review and the proposals stacked on one another -----------
export const stages={bars:'小節割り',meter:'拍子と調号',notes:'音とリズム',signs:'記号'};
export function kindOf(edits){
 const has=test=>edits.some(test);
 if(has(x=>Object.hasOwn(bars,x.op)))return 'bars';
 if(has(x=>x.op==='set_measure'&&['meter','key','clef'].some(k=>x[k]!=null)))return 'meter';
 if(has(x=>['replace_measure','fit_tuplet'].includes(x.op)||x.op==='set_note'&&['pitch','rest','chord','tie'].some(k=>x[k]!=null)))return 'notes';
 return 'signs';
}
export function baseOf(before,changes){
 const old=new Map(before.measures.map(m=>[m.id,m]));
 return Object.fromEntries(changes.filter(x=>!x.added).map(x=>{const m=old.get(x.id);return [x.id,[contentMark(m),x.framed?frameMark(m):null]]}));
}
const copy=c=>hydrate(structuredClone(c));
/** One proposal on a copy, with the very validation used when it is accepted. */
export function attempt(c,p){
 const at=new Map(c.measures.map(m=>[m.id,m]));
 for(const [id,[content,frame]] of Object.entries(p.base??{})){
   const m=at.get(id);
   if(!m)throw Error('対象の小節がありません。先に採用する提案があるか、曲が変わっています。');
   if(contentMark(m)!==content||frame&&frameMark(m)!==frame)throw Error('対象の小節が、提案したときの内容と違います。先に採用する提案があるか、奏で直されています。');
 }
 const next=copy(c);
 applyEdits(next,p.edits,p.id);
 finishEdit(next,{measures:structuredClone(c.measures),notes:c.notes,bass:c.bass});
 return next;
}
/** Proposals in the order they were filed. Those that no longer fit are skipped. */
export function stack(c,proposals){
 let after=c;const problems=new Map(),used=[];
 for(const p of proposals)try{after=attempt(after,p);used.push(p)}catch(e){problems.set(p.id,e.message)}
 return {after,problems,used};
}
const spansText=list=>{
 const out=[];
 for(const n of list)if(out.at(-1)?.[1]===n-1)out.at(-1)[1]=n;else out.push([n,n]);
 return out.map(([a,b])=>a===b?String(a):a+'〜'+b).join('、');
};
/** Each stage expires only with what it is about: a new pitch leaves the bar lines checked. */
export const stageMark=(m,stage)=>stage==='bars'?frameMark(m):
 stage==='meter'?markOf(JSON.stringify([m.meter,m.fifths??0,m.clef,m.cLine??0,m.clefShift??0,m.staffKind??''])):contentMark(m);
/** What has been looked at. A measure changed since counts as not yet seen. */
export function coverage(c,progress={}){
 const checked=progress.checked??{},total=c.measures.length,out={};
 for(const stage of Object.keys(stages)){
   const left=c.measures.flatMap((m,i)=>{
     return checked[m.id]?.[stage]===stageMark(m,stage)?[]:[i+1];
   });
   out[stage]={done:total-left.length,total,left:spansText(left),first:left[0]??null};
 }
 return out;
}
/** Open checks of measures the AI has compared at every stage as they stand now.
 * What it could not decide, what waits for an answer or a memo stays with the user. */
export function comparedChecks(c,progress={},open=[]){
 const checked=progress.checked??{},held=new Set([...(progress.unsure??[]).map(u=>u.id),...open.flatMap(p=>Object.keys(p.base??{}))]);
 const all=pendingChecks(c),done=all.filter(p=>!p.request&&!p.pitch&&c.measures.slice(p.i,p.i+p.count).every(m=>
   !held.has(m.id)&&Object.keys(stages).every(s=>checked[m.id]?.[s]===stageMark(m,s))));
 return {done,left:all.length-done.length};
}
/** Findings of 結 the user has not yet settled, by position. */
export function openFindings(c){
 const audit=reviewAudit(c),at=new Map(c.measures.map((m,i)=>[m.id,i+1])),out=new Map();
 for(const g of audit?.groups??[])for(const id of g.ids)if(at.has(id)&&!audit.seen.includes(id)){
   if(!out.has(at.get(id)))out.set(at.get(id),[]);
   out.get(at.get(id)).push(g.reason);
 }
 return {global:audit?.global??[],measures:out};
}
