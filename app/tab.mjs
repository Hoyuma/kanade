import {divisions,duration} from './rhythm.mjs';

// A linked measure has one sounding open-string pitch per string, highest
// line first. The score pitch remains written. Clefs do not transpose it.
const offsets=[0,2,4,5,7,9,11];
export const midi=n=>12*(1+Math.floor(n.p/7))+offsets[n.p%7]+n.a;
const shift=(m,n)=>(m.chromatic??0)+12*(n.octave??0);
const pitchNames=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const pitchName=p=>pitchNames[p%12]+(Math.floor(p/12)-1);
export const tuningLabel=tuning=>tuning.map(pitchName).join(' ');
const tuningOK=t=>Array.isArray(t)&&t.length>=1&&t.length<=12&&t.every(p=>Number.isInteger(p)&&p>=12&&p<=127);
const fretOK=f=>Number.isInteger(f)&&f>=0&&f<=36;
const members=n=>[n,...n.chord??[]];
function spell(pitch){
 const key=pitchNames[pitch%12];
 if(!key||pitch<24||pitch>108)throw Error('記譜できる音域を越えています');
 return {p:7*(Math.floor(pitch/12)-1)+'CDEFGAB'.indexOf(key[0]),a:key.length-1};
}
export function readTuning(text){
 const tuning=text.normalize('NFKC').replaceAll('♯','#').replaceAll('♭','b').trim().split(/[、,\s]+/).map(s=>{
   const match=/^([A-Ga-g])([#b]?)([0-9])$/.exec(s);
   if(!match)return NaN;
   return 12*(+match[3]+1)+offsets['CDEFGAB'.indexOf(match[1].toUpperCase())]+({b:-1,'#':1,'':0})[match[2]];
 });
 if(!tuningOK(tuning))throw Error('第1弦から順に、音名とオクターブを入力してください（1〜12弦）');
 return tuning;
}
// All voices share the same set of physical strings. Queue by integral ticks
// so coinciding tuplet boundaries do not cause spurious overlap.
function* onsets(m,row){
 const rows=[row,...Object.values(m.layers??{})],div=divisions(rows);
 const queue=new Map();
 for(const events of rows){
   let at=0;
   for(const n of events){
     const end=at+duration(n,div);
     if(!n.r){
       if(!queue.has(at))queue.set(at,[]);
       queue.get(at).push({n,end});
     }
     at=end;
   }
 }
 const busy=new Map();
 for(const at of [...queue.keys()].sort((a,b)=>a-b)){
   for(const [string,end] of busy)if(end<=at)busy.delete(string);
   yield {notes:queue.get(at),busy};
 }
}
export function validTab(m,row){
 if(m?.tuning==null)return row.every(n=>!n.chord?.some(t=>t.string!=null&&(!Number.isInteger(t.string)||t.string<1||t.string>12)||
   t.fret!=null&&!fretOK(t.fret)));
 if(!tuningOK(m.tuning)||m.staffKind==='percussion')return false;
 for(const {notes,busy} of onsets(m,row))for(const {n,end} of notes)for(const t of members(n)){
   if(busy.has(t.string)||!Number.isInteger(t.string)||!fretOK(t.fret)||
      m.tuning[t.string-1]+t.fret!==midi(t)+shift(m,n))return false;
   busy.set(t.string,end);
 }
 return true;
}
// Give manually selected strings priority. Match remaining chord members
// to distinct reachable strings without enumerating all fingerings.
function assignStrings(m,{notes,busy},old,prior){
 const tuning=m.tuning;
 const plans=notes.flatMap(({n,end})=>members(n).map(t=>{
   const transposition=shift(m,n);
   const prev=prior.get(t.id);
   const pitch=midi(t)+transposition;
   const tabChange=prev&&old.tuning&&(prev.string!==t.string||prev.fret!==t.fret);
   if(tabChange){
     const target=tuning[t.string-1]+t.fret;
     if(!Number.isInteger(t.string)||!fretOK(t.fret)||!Number.isInteger(target))throw Error('弦とフレットの両方を指定してください');
     if(pitch!==prev.pitch&&pitch!==target)throw Error('弦・フレットと五線の音が一致しません');
     return {t,end,choices:[t.string],pitch:target,spelling:target===pitch?{}:spell(target-transposition)};
   }
   const choices=tuning.map((p,i)=>i+1).filter(i=>fretOK(pitch-tuning[i-1]));
   choices.sort((a,b)=>tuning[b-1]-tuning[a-1]);
   // Keep usable fingerings, also when linking an existing part or
   // retuning other strings. Ordinary pitch edits stay on their string.
   if(t.string!=null&&(String(m.tuning)===String(old?.tuning)||tuning[t.string-1]+t.fret===pitch))
     return {t,end,pitch,choices:choices.filter(i=>i===t.string)};
   if(choices.includes(t.string))choices.unshift(...choices.splice(choices.indexOf(t.string),1));
   return {t,end,pitch,choices};
 }));
 const used=new Map();
 function place(plan,visited){
   for(const string of plan.choices){
     if(busy.has(string)||visited.has(string))continue;
     visited.add(string);
     if(!used.has(string)||place(used.get(string),visited)){used.set(string,plan);return true}
   }
   return false;
 }
 for(const plan of plans)if(!place(plan,new Set()))throw Error('調弦と音域を確認してください。同時に使える弦がありません（0〜36フレット）');
 for(const [string,{end}] of used)busy.set(string,end);
 return [...used].map(([string,{t,pitch,spelling}])=>[t,{...spelling,string,fret:pitch-tuning[string-1]}]);
}
export function syncFrets(c,before,approve){
 if(!c.measures.some(m=>m.tuning!=null))return;
 const old=new Map(before.measures.map(m=>[m.id,m]));
 const changes=[],displaced=[];
 for(const m of c.measures){
   if(m.tuning==null)continue;
   if(!tuningOK(m.tuning)||m.staffKind==='percussion')throw Error('譜表と調弦を確認してください');
   const was=old.get(m.id),prior=new Map();
   if(was)for(const row of [was.events,...Object.values(was.layers??{})])for(const n of row)for(const t of members(n))
     prior.set(t.id,{pitch:midi(t)+shift(was,n),string:t.string,fret:t.fret,manual:n.manual||t.manual});
   const retuning=String(m.tuning)!==String(was?.tuning);
   for(const group of onsets(m,m.events))for(const entry of assignStrings(m,group,was,prior)){
     const [t,next]=entry,prev=prior.get(t.id);
     if(retuning&&prev?.manual&&(t.string!=null&&next.string!==t.string||t.fret!=null&&next.fret!==t.fret))
       displaced.push({id:t.id,from:[t.string,t.fret],to:[next.string,next.fret]});
     changes.push(entry);
   }
 }
 if(displaced.length&&!approve?.(displaced))throw Error('手修正した運指を保つため、調弦の変更を取り消しました');
 for(const [target,change] of changes)Object.assign(target,change);
}
export function tabDetails(m,previous){
 if(!m?.tuning)return previous?.tuning?'<staff-details><staff-lines>'+(m?.staffKind==='TAB'?6:5)+'</staff-lines></staff-details>':'';
 if(String(m.tuning)===String(previous?.tuning)&&m.staffKind===previous?.staffKind)return '';
 const tuning=m.tuning;
 return '<staff-details><staff-lines>'+(m.staffKind==='TAB'?tuning.length:5)+'</staff-lines>'+
   tuning.toReversed().map((pitch,i)=>{
     const key=pitchNames[pitch%12];
     return '<staff-tuning line="'+(i+1)+'"><tuning-step>'+key[0]+'</tuning-step>'+
       (key.length===2?'<tuning-alter>1</tuning-alter>':'')+
       '<tuning-octave>'+(Math.floor(pitch/12)-1)+'</tuning-octave></staff-tuning>';
   }).join('')+'</staff-details>';
}
export function fromDetails(details){
 const items=[...details.querySelectorAll('staff-tuning')];
 if(!items.length)return;
 const tuning=Array(items.length).fill(null);
 for(const item of items){
   const read=k=>item.querySelector('tuning-'+k)?.textContent.trim();
   const line=+item.getAttribute('line'),step=read('step');
   if(!Number.isInteger(line)||line<1||line>items.length||!step||step.length!==1||!read('octave')||details.querySelector('capo'))
     throw Error('弦の番号、開放弦とカポを確認してください');
   tuning[items.length-line]=12*(Number(read('octave'))+1)+offsets['CDEFGAB'.indexOf(step)]+Number(read('alter')??0);
 }
 if(!tuningOK(tuning))throw Error('原文の調弦を確認してください');
 return tuning;
}
export const fretXML=n=>n.string||n.fret!=null?'<technical>'+(n.string?'<string>'+n.string+'</string>':'')+(n.fret!=null?'<fret>'+n.fret+'</fret>':'')+'</technical>':'';
