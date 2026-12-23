// The vocabulary shared by the MCP server and the app. Plain names in, checked
// edits out. Both sides run the same code, so a proposal that passes the server
// is applied through the ordinary edit, validation and undo of the app.
import {kinds,printed,dots,levels,withLevels,fitGroup,beamLevels} from './rhythm.mjs';
import {marksOf,setSlur,spans,changeMeter,dynamics} from './model.mjs';
import {removeSlur} from './connections.mjs';
import {insertBlank} from './bar-ops.mjs';

const steps='CDEFGAB',marks={'-2':'bb','-1':'b',0:'',1:'#',2:'##'};
const values={maxima:null,breve:16,whole:8,half:4,quarter:2,eighth:1,'16th':.5,'32nd':.25,'64th':.125};
const valueName=d=>Object.entries(values).find(([,v])=>v===printed(d))?.[0]??String(d);
const articulations=['staccato','tenuto','accent','strong-accent','staccatissimo','detached-legato','fermata','trill','turn','inverted-turn','mordent','inverted-mordent','breath-mark','caesura'];
const fail=text=>{throw Error(text)};

export const pitchName=({p,a})=>steps[p%7]+(marks[a]??(a>0?'+':'')+a)+Math.floor(p/7);
export function readPitch(text){
 const m=/^([A-Ga-g])(##|bb|x|#|b|n)?([0-8])$/.exec(String(text).trim().replaceAll('♯','#').replaceAll('♭','b').replaceAll('♮','n'));
 if(!m)fail('音名「'+text+'」を読めません。C4、F#4、Bb3 の形で指定してください。');
 const p=7*+m[3]+steps.indexOf(m[1].toUpperCase());
 if(p<7||p>56)fail('音域は C1〜C8 です。');
 return {p,a:({'#':1,b:-1,'##':2,x:2,bb:-2})[m[2]]??0};
}
const row=(m,voice)=>voice===1?m.events:m.layers?.[voice];
export function describeNote(n){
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
 if(n.manual)out.correctedByHand=true;
 return out;
}
export function describeMeasures(c,from=1,to=c.measures.length){
 const first=Math.max(0,Math.floor(from)-1),last=Math.min(c.measures.length,Math.floor(to));
 const at=new Map(c.measures.flatMap((m,i)=>m.events.map(n=>[n,i]))),all=c.bars.flat();
 const slurs=spans(c.bars).filter(([,,kind])=>kind==='slur').map(([a,b])=>[all[a],all[b]]);
 return c.measures.slice(first,last).map((m,k)=>{
   const i=first+k,out={measure:m.id,position:i+1,printedNumber:m.number,meter:m.meter,clef:m.cLine?'C'+m.cLine:m.clef?'bass':'treble',key:m.fifths??0,notes:m.events.map(describeNote)};
   for(const [v,notes] of Object.entries(m.layers??{}))(out.otherVoices??={})[v]=notes.map(describeNote);
   const joined=slurs.filter(([a,b])=>at.get(a)<=i&&at.get(b)>=i).map(([a,b])=>({from:a.id,to:b.id}));
   if(joined.length)out.slurs=joined;
   for(const key of ['rehearsal','restSpan','repeatStart','repeatEnd','endingStart'])if(m[key])out[key]=m[key];
   return out;
 });
}
/** What a proposal was based on. Any later change of the measure is detected. */
export const measureText=m=>JSON.stringify([m.events,m.layers??null,m.meter,m.fifths??0,m.rehearsal??'']);

function decorate(n,x){
 if(x.pitch!=null){Object.assign(n,readPitch(x.pitch));n.r=false}
 if(x.rest===true){n.r=true;n.a=0;for(const key of ['chord','tie','grace','graces','graceType','longGrace','afterGrace','courtesy'])delete n[key];n.finger=n.bow=''}
 else if(x.rest===false)n.r=false;
 if(x.chord!=null){
   if(!Array.isArray(x.chord)||x.chord.length>11)fail('和音の追加音は11音までです。');
   const old=n.chord??[];
   n.chord=x.chord.map(readPitch).filter(t=>t.p!==n.p).map(t=>({...old.find(o=>o.p===t.p&&o.a===t.a),...t,id:old.find(o=>o.p===t.p&&o.a===t.a)?.id??'n-'+crypto.randomUUID()}));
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
   let n=old?structuredClone(old):{id:'n-'+crypto.randomUUID(),p:30,a:0,r:true,d:2,art:'',dyn:'',finger:''};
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
   const next=build(x.notes,new Map((bar??[]).map(n=>[n.id,n]))),rows=group(x.notes);
   if(new Set(next.map(n=>n.id)).size!==next.length)fail('同じ音の id を2回使っています。');
   const result=next.map(({path,...n},i)=>withLevels(n,rows[i]));
   // A tuplet of short values reads best under one beam.
   for(let i=0;i<result.length;i++){
     if(!rows[i][0]?.[2])continue;
     let z=i;while(z<result.length&&!rows[z][0]?.[3])z++;
     const part=result.slice(i,z+1);
     if(part.length>1&&part.every(n=>beamLevels(n)))part.forEach((n,k)=>{n.beam=!k?'begin':k===part.length-1?'end':'continue'});
     i=z;
   }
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
   const i=measureOf(c,x.measure),m=c.measures[i];
   if(x.meter!=null){changeMeter(c,i,x.meter);delete m.timeSymbol}
   if(x.key!=null){if(!Number.isInteger(x.key)||Math.abs(x.key)>7)fail('key は −7〜7（♭が負）です。');delete m.atonal;m.fifths=x.key}
   if(x.rehearsal!=null)m.rehearsal=String(x.rehearsal).slice(0,80);
 },
 insert_measures(c,x){insertBlank(c,x.after==null?0:measureOf(c,x.after)+1,x.count??1)}
};
export const editNames=Object.keys(run);
/** Apply to the given score. The caller validates and restores on failure. */
export function applyEdits(c,edits){
 if(!Array.isArray(edits)||!edits.length||edits.length>400)fail('edits は1〜400件で指定してください。');
 for(const [i,x] of edits.entries()){
   if(!x||!Object.hasOwn(run,x.op))fail((i+1)+'件目の op は '+editNames.join('、')+' から指定してください。');
   try{run[x.op](c,x)}catch(e){throw Error((i+1)+'件目（'+x.op+'）　'+e.message)}
 }
}
/** Measures that differ, by position in the edited score. */
export function touched(before,after){
 const old=new Map(before.measures.map(m=>[m.id,m]));
 return after.measures.flatMap((m,i)=>!old.has(m.id)||measureText(old.get(m.id))!==measureText(m)?[{i,id:m.id,added:!old.has(m.id)}]:[]);
}
export const handWork=(before,after)=>{
 const next=new Map(after.measures.flatMap(m=>[m.events,...Object.values(m.layers??{})].flat()).map(n=>[n.id,JSON.stringify(n)]));
 return before.measures.flatMap(m=>[m.events,...Object.values(m.layers??{})].flat()).filter(n=>n.manual&&next.get(n.id)!==JSON.stringify(n)).length;
};
