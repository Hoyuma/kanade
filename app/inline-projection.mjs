// MusicXML backup changes stream position, not the effective staff state.
// Preserve the node's owner for a complete staff projection. When selecting
// just one voice, only an exact attack may carry a change from another row.
const compare=([a,b],[c,d])=>a*d-b*c;
// MusicXML 4.0: an unnumbered clef belongs to staff 1. An unnumbered
// key or time instead applies to every staff in the part.
// Staff numbers are positiveInteger values, not XML IDs. Normalize only
// in the parsed working document, never in the original file. Do not
// touch voice names, slur numbers, measure numbers or part identifiers.
export function normalizeStaffNumbers(doc){
 const norm=raw=>{
   const value=raw.trim();
   if(!/^\+?0*[1-9]\d*$/.test(value)||!Number.isSafeInteger(+value))throw Error('五線番号を確認してください');
   return String(+value);
 };
 for(const el of doc.querySelectorAll('part > measure > attributes > [number]')){
   if(!['clef','key','time','transpose','staff-details','measure-style','for-part'].includes(el.tagName))continue;
   const raw=el.getAttribute('number'),number=norm(raw);
   if(raw!==number)el.setAttribute('number',number);
 }
 for(const el of doc.querySelectorAll('part > measure > * > staff')){
   if(el.childElementCount)throw Error('五線番号を確認してください');
   const raw=el.textContent,number=norm(raw);
   if(raw!==number)el.textContent=number;
 }
}
export const selectedStaff=(tag,staff)=>
 (tag.getAttribute('number')??(tag.tagName==='clef'?'1':staff))===staff;
const meaningful=tag=>['clef','time','key'].includes(tag.tagName);
const hold=()=>{throw Error('小節途中の譜表変更の位置を声部間で照合できません。原文を確認してください')};

// A numbered attribute persists on that staff alone. A later common
// declaration replaces it on all staves, including previously silent ones.
export function staffAttributes(state,marks,events){
 marks.sort((a,b)=>compare(a.at,b.at));
 if(marks.at(-1)?.at[0])events.sort((a,b)=>compare(a.onset,b.onset));
 const apply=x=>{
   for(const tag of x.children){
     const staff=tag.getAttribute('number')??'';
     const text=k=>tag.querySelector(k)?.textContent.trim();
     let field,value;
     if(tag.tagName==='key'){field=state.key;value=Number(text('fifths'))}
     else if(tag.tagName==='time'){field=state.time;value=text('beats')+'/'+text('beat-type')}
     else if(tag.tagName==='transpose'){
       field=state.transpose;value=Number(text('chromatic'))+12*Number(text('octave-change')||0);
     }else continue;
     if(!staff)field.clear();
     field.set(staff,value);
   }
 };
 let j=0;
 for(const e of events){
   while(j<marks.length&&compare(marks[j].at,e.onset)<=0)apply(marks[j++].el);
   e.fifths=state.key.get(e.staff)??state.key.get('')??0;
   e.meter=state.time.get(e.staff)??state.time.get('')??'';
   e.transpose=state.transpose.get(e.staff)??state.transpose.get('')??0;
 }
 while(j<marks.length)apply(marks[j++].el);
}

export function projectStaff(index,copy,nodes,p,staff,lane,shared){
 if(!index.staffChanges?.length)return;
 if([...index.lanes.values()].filter(v=>v.p===p).length===1&&!index.parts[p].querySelector('backup,forward'))return;
 const byStart=new Map();
 for(const [k,e] of index.events.entries())if(e.p===p&&e.staff===staff&&!e.chord&&!e.grace){
   const at=e.i+':'+e.onset;
   if(!byStart.has(at))byStart.set(at,new Map());
   byStart.get(at).set(e.lane,k);
 }
 const attributes=copy.querySelectorAll('part > measure > attributes');
 const measures=copy.querySelectorAll('score-partwise > part')[p].querySelectorAll(':scope > measure');
 const carriers=new Map(),tails=new Map();
 for(const mark of index.staffChanges){
   if(mark.p!==p)continue;
   const x=attributes[mark.index];
   const tags=[...x.children].filter(t=>meaningful(t)&&selectedStaff(t,staff));
   if(!tags.length)continue;
   if(!mark.at[0]){
     // A backup to zero can put the initial clef after another voice.
     // It belongs to the entire staff, even on the first projection.
     if([...x.children].some(t=>!meaningful(t)))hold();
     const first=measures[mark.i].querySelector(':scope > :is(note,backup,forward)');
     if(!first)hold();
     const attr=x.cloneNode(false);
     attr.append(...tags);
     first.before(attr);
     continue;
   }
   if(mark.end){
     // An end clef is outside the voices. It still belongs at the tail
     // of every projection, after the last event of that voice.
     if(tags.some(t=>t.tagName!=='clef')||[...x.children].some(t=>!meaningful(t)))hold();
     carriers.get(mark.i+1)?.delete('clef');
     const tail=x.cloneNode(false);
     tail.append(...tags);
     measures[mark.i].append(tail);
     tails.set(mark.i,tail);
     continue;
   }
   if([...x.children].some(t=>!meaningful(t)))hold();
   const found=byStart.get(mark.i+':'+mark.at);
   const owner=found?.has(mark.owner)?mark.owner:found?.keys().next().value;
   if(owner==null)hold();
   if(shared&&owner!==lane){
     for(const t of tags)t.remove();
   }else{
     const target=nodes[found.get(lane)];
     if(!target)hold();
     const attr=x.cloneNode(false);
     attr.append(...tags);
     target.before(attr);
   }
   // A held note can span an entire key change. All voices, including
   // those without an onset, must inherit the last written staff state
   // unless the next measure explicitly resets it.
   if(mark.i+1<measures.length){
     if(!carriers.has(mark.i+1))carriers.set(mark.i+1,new Map());
     for(const t of tags)carriers.get(mark.i+1).set(t.tagName,t);
   }
 }
 for(const [i,items] of carriers){
   if(!items.size)continue;
   const x=copy.createElement('attributes');
   for(const tag of items.values())x.append(tag.cloneNode(true));
   measures[i].prepend(x);
 }
 return tails;
}
