// Store edges on timed events. An isolated symbol retains the old one-event
// interpretation. No generated IDs or pointer offsets are serialized.
const phase=(i,count)=>i===0?'start':i+1===count?'stop':'continue';
const conflict=()=>{throw Error('松葉の始点と終点を含めて同じ声部を選択してください')};
export function setHairpin(events,kind){
 if(!events.length||events.some(n=>n.slot))conflict();
 const clear=events.every((n,i)=>n.wedge===kind&&n.wedgePhase===(events.length>1?phase(i,events.length):undefined));
 if(events.some((n,i)=>n.wedgePhase&&(events.length===1||n.wedgePhase!==phase(i,events.length))))conflict();
 events.forEach((n,i)=>{
   n.wedge=clear?'':kind;
   if(clear||events.length===1)delete n.wedgePhase;
   else n.wedgePhase=phase(i,events.length);
 });
}
export function validHairpins(rows){
 let active;
 for(const row of rows)for(const n of row){
   if(!active&&n.wedgePhase==null)continue;
   if(!n.wedge||n.slot)return false;
   if(!active&&n.wedgePhase==='start')active=n.wedge;
   else if(active===n.wedge&&n.wedgePhase==='stop')active=null;
   else if(active!==n.wedge||n.wedgePhase!=='continue')return false;
 }
 return !active;
}
// A MusicXML stop occurs at the boundary after the last covered note.
// Numeric offsets need timeline alignment and must not be rounded to a note.
export function readHairpins(){
 let shape,number,group=[];
 return {
   direction(x){
     for(const tag of x.querySelectorAll('wedge')){
       const type=tag.getAttribute('type'),id=tag.getAttribute('number')??'1';
       if(Number(x.querySelector('offset')?.textContent??0)!==0)conflict();
       if(type==='continue'&&shape&&id===number)continue;
       if(type==='stop'){
         if(!shape||!group.length||id!==number)conflict();
         setHairpin(group,shape);shape=null;group=[];
       }else{
         if(shape||!['crescendo','diminuendo'].includes(type))conflict();
         shape=type;number=id;
       }
     }
   },
   append(n){n.wedge='';if(shape)group.push(n)},
   finish(){if(shape)conflict()}
 };
}

// Pre-compute the portion of a dynamic change belonging to each written
// event once per playback. The route clock supplies its actual entry level.
export function hairpinSteps(measures,time){
 const steps=new Map();
 for(const voice of [1,2,3,4]){
   let group=[],sum=0;
   for(const m of measures)for(const n of voice===1?m.events:m.layers?.[voice]??[]){
     if(!n.wedge)continue;
     group.push(n);sum+=time(n);
     if(!n.wedgePhase||n.wedgePhase==='stop'){
       const ratio=n.wedge==='crescendo'?1.5:1/1.5;
       for(const item of group)steps.set(item,ratio**(time(item)/sum));
       group=[];sum=0;
     }
   }
 }
 return steps;
}
export const exitLevel=(initial,ratio)=>ratio?Math.max(.02,Math.min(.35,initial*ratio)):initial;
