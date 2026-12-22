import {add} from './rhythm.mjs';
// The stored pitch remains on the staff. Only the XML pitch and the
// sounding pitch include octave. The clef only changes the staff origin.
const phase=(i,count)=>i===0?'start':i+1===count?'stop':'continue';
const fail=()=>{throw Error('同じ声部でオクターブ線の始点と終点を含めて選択してください')};
const validNumber=n=>Number.isInteger(n)&&n>=1&&n<=16;
const feasible=(n,shift)=>!n.slot&&n.drum==null&&[n,...n.chord??[],...n.graces??[]].every(t=>
 t.drum==null&&t.p+shift*7>=0&&t.p+shift*7<=69)&&
 (!n.grace||n.p+n.grace+shift*7>=0&&n.p+n.grace+shift*7<=69);
export function setOctave(notes,shift,number=1){
 if(!notes.length||notes[0].r||notes.at(-1).r||!validNumber(number)||![-2,-1,1,2].includes(shift))fail();
 const range=notes.length>1;
 if(notes.some(n=>n.octavePhase)&&(!range||notes.some((n,i)=>n.octavePhase!==phase(i,notes.length))))fail();
 const remove=notes.every(n=>n.octave===shift);
 if(!remove&&notes.some(n=>n.slot||!n.r&&!feasible(n,shift)))
   throw Error('オクターブ線の音域と声部の空白を確認してください');
 for(const [i,n] of notes.entries()){
   delete n.octavePhase;delete n.octaveNumber;
   if(remove){delete n.octave;continue}
   n.octave=shift;
   if(range)n.octavePhase=phase(i,notes.length);
   if(number!==1)n.octaveNumber=number;
 }
}
export const lineOut=n=>['start','continue'].includes(n?.octavePhase);
export const lineIn=n=>['stop','continue'].includes(n?.octavePhase);
export function validOctaves(rows){
 let start;
 for(const events of rows){
   if(!events.length&&start)return false;
   for(const n of events){
     const edge=n.octavePhase;
     if(n.octave==null){
       if(start||edge!=null||n.octaveNumber!=null)return false;
       continue;
     }
     if(![-2,-1,1,2].includes(n.octave)||!validNumber(n.octaveNumber??1)||n.slot||
        (n.r?edge!=='continue':!feasible(n,n.octave)))return false;
     if(!start){
       if(edge==null)continue;
       if(edge!=='start')return false;
       start=n;
     }else{
       if(start.octave!==n.octave||(start.octaveNumber??1)!==(n.octaveNumber??1))return false;
       if(edge==='stop')start=null;
       else if(edge!=='continue')return false;
     }
   }
 }
 return !start;
}
// A complete selected line may be removed or retuned. A deletion, paste,
// duration edit or split cannot silently shorten it, even by one middle rest.
export function checkOctaveEdits(measures,before){
 const members=new Map();
 for(const voice of [1,2,3,4]){
   let active;
   for(const m of before)for(const n of (voice===1?m.events:m.layers?.[voice])??[])if(n.octavePhase){
     if(n.octavePhase==='start')active={ids:[],voice};
     active.ids.push(n.id);
     members.set(n.id,active);
   }
 }
 if(!members.size)return;
 for(const voice of [1,2,3,4]){
   let active,index,cleared;
   for(const m of measures){
     const row=voice===1?m.events:m.layers?.[voice];
     if(active&&!row?.length)fail();
     for(const n of row??[]){
       const original=members.get(n.id);
       if(!active&&!original)continue;
       if(!active){active=original;index=0;cleared=!n.octavePhase}
       if(active.voice!==voice||active.ids[index]!==n.id||
          (cleared?n.octave!=null:n.octavePhase!==phase(index,active.ids.length)))fail();
       members.delete(n.id);
       if(++index===active.ids.length)active=null;
     }
   }
 }
 if(members.size)fail();
}

export function octaveXML(n,stop=false){
 if(!n.octave||n.octavePhase&&n.octavePhase!==(stop?'stop':'start'))return '';
 const type=stop?'stop':n.octave>0?'down':'up';
 const number=n.octaveNumber!=null||n.octavePhase?' number="'+(n.octaveNumber??1)+'"':'';
 return '<octave-shift type="'+type+'" size="'+(Math.abs(n.octave)===2?15:8)+'"'+number+'/>';
}

// A direction without an explicit voice applies to its staff. With backup
// and forward, XML order alone cannot locate it in a projected voice.
// Move markers only on the disposable copy, to an exact temporal boundary.
export function projectOctaves(index,copy,nodes,lane){
 if(!index.octaves?.length)return;
 const {p,staff,voice}=index.lanes.get(lane);
 const marks=copy.querySelectorAll('part > measure > direction:has(octave-shift)');
 const rows=new Map(),omitted=new Map();
 for(const [k,e] of index.events.entries())if(e.lane===lane&&!e.chord){
   if(!rows.has(e.i))rows.set(e.i,{onsets:new Map(),after:new Map()});
   const row=rows.get(e.i),key=String(e.onset);
   if(e.grace&&e.el.querySelector('grace[steal-time-previous]')){
     row.after.set(key,k);continue;
   }
   if(!row.onsets.has(key))row.onsets.set(key,nodes[k]);
   if(!e.grace)row.end=String(add(e.onset,e.duration));
 }
 const reject=()=>{throw Error('オクターブ線を同時刻の音に対応付けられません。原文の五線と声部を確認してください')};
 for(const [k,mark] of index.octaves.entries()){
   if(mark.p!==p)continue;
   const node=marks[k];
   const own=key=>node.querySelector(':scope > '+key)?.textContent.trim();
   if((own('staff')??'1')!==staff||own('voice')&&own('voice')!==voice){node.remove();continue}
   if(mark.graceLane===lane)reject();
   const row=rows.get(mark.i);
   if(!row){
     if(own('voice'))reject();
     // A whole unvoiced span within a missing bar is irrelevant. Never
     // discard just an endpoint of a staff-wide line on a sparse voice.
     for(const t of node.querySelectorAll('octave-shift')){
       const key=mark.i+':'+Number(t.getAttribute('number')??1),type=t.getAttribute('type');
       if(type==='up'||type==='down'){
         if(omitted.has(key))reject();
         omitted.set(key,true);
       }else if(type==='stop'){
         if(!omitted.delete(key))reject();
       }else if(type!=='continue'||!omitted.has(key))reject();
     }
     node.remove();continue;
   }
   if(row.after.get(String(mark.at))>=mark.next)reject();
   if(node.querySelectorAll(':scope > staff').length>1||node.querySelectorAll(':scope > voice').length>1||
      [...node.children].some(e=>!['direction-type','voice','staff','offset'].includes(e.localName))||
      node.querySelector('direction-type > :not(octave-shift)'))reject();
   const anchor=row.onsets.get(String(mark.at));
   if(anchor)anchor.before(node);
   else if(row.end===String(mark.at))node.parentNode.append(node);
   else reject();
 }
 if(omitted.size)reject();
}

// Consume paired directions in one projected voice. A continue at a new
// system restates a line; it must not compound its pitch transformation.
export function readOctaves(){
 let active;
 const reject=()=>{throw Error('オクターブ線の番号・長さ・位置・両端を原文で確認してください')};
 return {
   get shift(){return active?.shift??0},
   mark(node,direction){
     const type=node.getAttribute('type'),size=Number(node.getAttribute('size')??active?.size??8);
     const raw=(node.getAttribute('number')??'1').trim(),number=Number(raw);
     if(!/^\+?\d+$/.test(raw)||!validNumber(number)||![8,15].includes(size)||
        node.parentNode.localName!=='direction-type'||node.parentNode.parentNode!==direction||
        [...direction.querySelectorAll('offset')].some(t=>Number(t.textContent)!==0))reject();
     if(type==='up'||type==='down'){
       if(active)reject();
       active={number,size,shift:(type==='down'?1:-1)*(size===15?2:1),notes:[]};
     }else{
       if(!active||active.number!==number||active.size!==size||!['continue','stop'].includes(type))reject();
       if(type==='continue')return;
       const {notes}=active;
       if(!notes.length||notes[0].r||notes.at(-1).r)reject();
       for(const [i,n] of notes.entries()){
         if(notes.length>1)n.octavePhase=phase(i,notes.length);
         if(number!==1)n.octaveNumber=number;
       }
       active=null;
     }
   },
   append(n){
     if(!active)return;
     n.octave=active.shift;
     active.notes.push(n);
   },
   finish(){if(active)reject()}
 };
}
