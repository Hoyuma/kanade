// MusicXML 4.0 staff-type describes the purpose of a staff, not its clef.
// Each change applies to this staff until another explicit change.
export const roleNames={regular:'通常譜',ossia:'代替譜',editorial:'校訂案',alternate:'別表記',cue:'合図譜'};
export const roleAt=(sheet,i)=>sheet.roles?.[i]??(sheet.alternative?'ossia':'regular');
export const maySubstitute=role=>role==='ossia'||role==='editorial';
export const regular=sheet=>sheet.roles?sheet.roles.includes('regular'):!sheet.alternative;
export const alternative=sheet=>sheet.roles?sheet.roles.some(maySubstitute):!!sheet.alternative;
const fail=(i,reason)=>{throw Error('第'+(i+1)+'小節　'+reason+'。代替譜と通常譜の指定を確認してください')};
export function roleChanges(parts){
 const changes=[];
 for(const [p,part] of parts.entries()){
   const state=new Map();
   let i=-1,staves=Infinity;
   for(const measure of part.children){
     if(measure.tagName!=='measure')continue;
     i++;
     let advanced=false;
     const seen=new Set(),items=[];
     const tags=measure.querySelectorAll('staff-type');
     if(tags.length!==measure.querySelectorAll(':scope > attributes > staff-details > staff-type').length)
       fail(i,'譜表の種類の記載場所が不正です');
     for(const item of measure.children){
       if(['note','forward','backup'].includes(item.tagName))advanced=true;
       if(item.tagName==='note'||item.tagName==='forward'){
         const staff=item.querySelector(':scope > staff')?.textContent.trim()??'1';
         if(!/^[1-9]\d*$/.test(staff)||!Number.isSafeInteger(+staff)||+staff>staves)
           fail(i,'音の所属五線を特定できません');
       }
       if(item.tagName!=='attributes')continue;
       const count=item.querySelector(':scope > staves')?.textContent.trim();
       if(count!=null){
         if(!/^\d+$/.test(count)||!Number.isSafeInteger(+count)||+count<1)
           fail(i,'譜表の数が不正です');
         staves=+count;
       }
       for(const tag of item.querySelectorAll(':scope > staff-details > staff-type')){
         const num=tag.parentElement.getAttribute('number')??'1',kind=tag.textContent.trim();
         if(advanced||tag.childElementCount||!/^\d+$/.test(num)||!Number.isSafeInteger(+num)||+num<1||+num>staves||
           seen.has(+num)||!Object.hasOwn(roleNames,kind))fail(i,'譜表の種類または変更位置が不正です');
         seen.add(+num);
         if(kind!==(state.get(+num)??'regular'))items.push([p,i,+num,kind]);
         state.set(+num,kind);
       }
     }
     items.sort((a,b)=>a[2]-b[2]);
     for(const change of items)changes.push(change);
   }
 }
 return changes;
}
export function staffRoles(changes,staff,size){
 const roles=Array(size);
 let kind='regular';
 for(const [,at,num,value] of changes)if(num===+staff)roles[at]=value;
 for(let i=0;i<size;i++)roles[i]=kind=roles[i]??kind;
 return roles;
}
// Keep the printed staff order within each category. A small ossia
// printed above the main staff is not the default editable voice.
export function orderedLanes(index){
 const byStaff=new Map();
 for(const [p,,staff,role] of index.roles??[]){
   const key=p+':'+staff;
   if(!byStaff.has(key))byStaff.set(key,new Set());
   byStaff.get(key).add(roleNames[role]);
 }
 const lanes=[...index.lanes].map(([lane,row])=>{
   const kinds=byStaff.get(row.p+':'+Number(row.staff));
   return {lane,...row,label:kinds?[...kinds].join('／'):''};
 });
 return lanes.sort((a,b)=>Number(!!a.label)-Number(!!b.label));
}
const rows=m=>[m.events,...Object.values(m.layers??{})];
const pitches=m=>rows(m).some(row=>row.some(n=>!n.r&&!n.cue&&!n.slot));
function connected(m,next){
 return rows(m).some(row=>{
   const e=next?row[0]:row.at(-1);
   if(!e)return false;
   return !next&&(e.tie||e.glide||e.delivery==='slide'||e.chord?.some(t=>t.tie))||
     [e.wedgePhase,e.curvePhase,e.trillPhase,e.octavePhase].some(k=>k==='continue'||k===(next?'stop':'start'));
 });
}
const muted=m=>({events:m.events.map(({d,tri,ratio})=>({d,tri,ratio,r:true}))});
const samePart=(a,b)=>a!==b&&a.p===b.p;
export function replacementTargets(sheets,source){
 return sheets.filter(target=>samePart(source,target)&&regular(target)&&source.measures.some((m,i)=>
   maySubstitute(roleAt(source,i))&&pitches(m)&&roleAt(target,i)==='regular'));
}

// Build at most one effective row per ordinary staff. An empty alternative
// leaves the ordinary music intact. Never store the temporary selection in
// score records or multiply the number of rows by the repeat count.
export function arrangeParts(session,requested,replacements=[]){
 const originals=session.sheets;
 const normal=originals.filter(regular);
 if(new Set(requested).size!==requested.length||!requested.every(s=>normal.includes(s)))
   throw Error('代替譜には差し替える通常譜を選択してください。別表記と合図譜は参照用です');
 const plans=new Map(),used=new Set();
 for(const [source,target] of replacements){
   if(!originals.includes(source)||used.has(source)||!requested.includes(target)||!samePart(source,target)||!alternative(source))
     throw Error('代替譜と同じパートの再生対象から通常譜を選択してください');
   const plan=plans.get(target)??new Map(),before=plan.size;
   for(const [i,m] of source.measures.entries()){
     if(!maySubstitute(roleAt(source,i))||!pitches(m))continue;
     if(plan.has(i)||roleAt(target,i)!=='regular')fail(i,'差し替え先の譜表が重複または不在です');
     if(m.meter!==target.measures[i].meter)fail(i,'拍子が異なります');
     plan.set(i,source);
   }
   if(before===plan.size)throw Error('代替譜に演奏する音がありません');
   plans.set(target,plan);used.add(source);
 }
 const base=normal.map(sheet=>{
   if(!sheet.roles?.some(kind=>kind!=='regular'))return sheet;
   const measures=sheet.measures.map((m,i)=>{
     if(i&&roleAt(sheet,i)!==roleAt(sheet,i-1)&&
       (connected(sheet.measures[i-1],false)||connected(m,true)))fail(i,'譜表の種類が接続線の途中で変わります');
     return roleAt(sheet,i)==='regular'?m:muted(m);
   });
   return {...sheet,measures};
 });
 const active=requested.map(sheet=>{
   const primary=base[normal.indexOf(sheet)],plan=plans.get(sheet);
   if(!plan)return primary;
   const measures=primary.measures.map((original,i)=>{
     const source=plan.get(i),current=source?.measures[i]??original;
     if(i&&source!==plan.get(i-1)){
       const previous=plan.get(i-1)?.measures[i-1]??primary.measures[i-1];
       if(connected(previous,false)||connected(current,true)||connected(primary.measures[i-1],false)||connected(original,true))
         fail(i,'接続線の途中で演奏する譜表が変わります');
     }
     return current;
   });
   return {...primary,measures,replaced:plan,primary};
 });
 return {base,active};
}
