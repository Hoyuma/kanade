import {setClef,writeClef} from './clefs.mjs';
import {meterLength,time,clickPositions} from './model.mjs';
import {add,length} from './rhythm.mjs';

const voices=(m,events=m?.events)=>[events,...Object.values(m?.layers??{})].filter(Boolean);
const row=(m,v)=>v===1?m.events:m.layers?.[v];
export const hasInline=(m,events)=>voices(m,events).some(b=>b.some(n=>n.inline!=null));

// A staff-wide change has exactly one owner, not one copy per voice.
// Group simultaneous starts by reduced quarter-note fractions, even if
// one voice reaches the instant by a different number of tuplets.
export function staffTimes(m,events=m?.events){
 if(!hasInline(m,events))return;
 const grid=new Map(),notes=new Map();
 for(const b of voices(m,events)){
   let at=[0,1];
   for(const n of b){
     const k=String(at);
     if(!grid.has(k))grid.set(k,{at,notes:[]});
     const cell=grid.get(k);
     cell.notes.push(n);
     if(n.inline){
       if(cell.owner)throw Error('同じ時刻の譜表変更が複数の声部で重なっています');
       cell.owner=n;
     }
     notes.set(n,cell);
     at=add(at,length(n));
   }
 }
 const cells=[...grid.values()].sort((a,b)=>a.at[0]*b.at[1]-b.at[0]*a.at[1]);
 let staff=m,key,meter,change;
 for(const cell of cells){
   const a=cell.owner?.inline;
   if(a){
     change=cell.owner;
     if(a.fifths!=null)key=change;
     if(a.meter)meter={at:cell.at,owner:cell.owner};
     staff=changedStaff(staff,a);
   }
   Object.assign(cell,{staff,key,meter,change});
 }
 let next;
 for(let i=cells.length-1;i>=0;i--){
   cells[i].nextChange=next;
   if(cells[i].owner)next=cells[i].at;
 }
 return {cells,notes,final:staff};
}
export function inlineFifths(m,v,j){
 const n=row(m,v)?.[j];
 return staffTimes(m)?.notes.get(n)?.staff?.fifths??m.fifths??0;
}
export function inlineTarget(m,v,j){
 const n=row(m,v)?.[j];
 return staffTimes(m)?.notes.get(n)?.owner??n;
}

// A change belongs to the following event. It does not split the physical
// measure, reindex its printed number, or resize the surrounding music.
export function validInline(b,m){
 if(!hasInline(m,b))return true;
 if(m?.free||m?.staffKind||m?.restSpan||m?.pattern)return false;
 const grid=staffTimes(m,b);
 for(const events of voices(m,b)){
   let fan;
   for(const n of events){
     const cell=grid.notes.get(n);
     if(fan&&fan.change!==cell.change)return false;
     if(n.fan)fan=cell;
     if(n.beam==='end'){
       if(fan){
         const [p,q]=add(cell.at,length(n));
         const next=cell.nextChange;
         if(next&&next[0]*q<p*next[1])return false;
       }
       fan=null;
     }
   }
 }
 return voices(m,b).every(events=>events.every((e,i)=>{
   const a=e.inline;
   if(a==null)return true;
   return i>0&&typeof a==='object'&&!Array.isArray(a)&&Object.keys(a).length>0&&
     Object.keys(a).every(k=>k==='clef'?typeof a.clef==='string'&&/^(C[34]|[FG](?:-?[12])?)$/.test(a.clef):
       k==='fifths'?Number.isInteger(a.fifths)&&Math.abs(a.fifths)<=7:
       k==='meter'?meterLength(a.meter)>0:false);
 }));
}
export function changedStaff(before,inline){
 const m={...before};
 if(inline?.clef)setClef(m,inline.clef);
 if(inline?.fifths!=null){m.fifths=inline.fifths;delete m.atonal}
 if(inline?.meter){m.meter=inline.meter;delete m.timeSymbol}
 return m;
}
export function inlineXML(a){
 const [beats,unit]=a.meter?.split('/')??[];
 const m=changedStaff({},a);
 return '<attributes>'+(a.fifths!=null?'<key><fifths>'+a.fifths+'</fifths></key>':'')+
   (beats?'<time><beats>'+beats+'</beats><beat-type>'+unit+'</beat-type></time>':'')+
   (a.clef?writeClef(m,m.clef):'')+'</attributes>';
}
export function readInline(x,old={}){
 const value=k=>x.querySelector(k)?.textContent.trim();
 const unsupported=()=>{throw Error('小節途中の属性変更を原文で確認してください')};
 const a={...old};
 for(const tag of x.children){
   if(tag.getAttribute('print-object')==='no'||tag.hasAttribute('additional')||tag.hasAttribute('after-barline'))unsupported();
   if(tag.tagName==='clef'){
     if(tag.querySelectorAll('sign').length!==1||tag.querySelectorAll('line').length!==1||tag.querySelectorAll('clef-octave-change').length>1)unsupported();
     const sign=value('clef sign'),line=+value('clef line'),shift=Number(value('clef-octave-change')??0);
     if(a.clef||!['G','F','C'].includes(sign)||(sign==='C'?![3,4].includes(line)||shift!==0:line!==(sign==='G'?2:4))||![-2,-1,0,1,2].includes(shift))unsupported();
     a.clef=sign+(sign==='C'?line:shift||'');
   }else if(tag.tagName==='time'){
     if(a.meter||tag.hasAttribute('symbol')||tag.children.length!==2||tag.querySelectorAll('beat-type').length!==1||tag.querySelectorAll('beats').length!==1||tag.querySelector('senza-misura'))unsupported();
     a.meter=value('time beats')+'/'+value('time beat-type');
   }else if(tag.tagName==='key'){
     if(a.fifths!=null||tag.children.length!==1||!/^[-+]?\d+$/.test(value('key fifths'))||tag.querySelector('key-step,mode'))unsupported();
     a.fifths=Number(value('key fifths'));
   }else if(tag.tagName!=='divisions')unsupported();
 }
 return a;
}
export function inlineClicks(m){
 if(m.free)return [];
 const spans=[{at:0,meter:m.meter}];
 for(const {owner,at} of staffTimes(m)?.cells??[])
   if(owner?.inline.meter)spans.push({at:at[0]/at[1],meter:owner.inline.meter});
 const q=m.events.reduce((s,n)=>s+time(n)/2,0);
 const result=[];
 for(const [i,{at,meter}] of spans.entries()){
   const end=spans[i+1]?.at??q,period=meterLength(meter)/2;
   if(!period)throw Error('拍子を確認してください');
   for(let origin=at;origin<end-1e-9;origin+=period)
     for(const t of clickPositions(meter))if(origin+t<end-1e-9)result.push([origin+t,t===0]);
 }
 return result;
}
export function inlineDialog({m,j,v=1,dlg,dialog,edit}){
 if(!j||!row(m,v)?.[j]||m.free||m.staffKind||m.restSpan||m.pattern)throw Error('通常の五線で2音目以降を選択してください');
 const n=inlineTarget(m,v,j),a=n.inline??{};
 dialog('この音から譜表を変更','<form id="inlineChange"><p>小節の長さと音高を保ち、選択した時刻から小節末まで同じ五線の全声部に適用します。次の小節は元の指定に従います。空欄で解除します。</p><div class="fields">'+
  '<label class="field">音部記号<select name="clef"><option value="">変更なし</option>'+
  Object.entries({G:'ト音',F:'ヘ音',C3:'アルト',C4:'テノール','G-1':'ト音 8vb',G1:'ト音 8va','F-1':'ヘ音 8vb',F1:'ヘ音 8va','G-2':'ト音 15mb',G2:'ト音 15ma','F-2':'ヘ音 15mb',F2:'ヘ音 15ma'}).map(([k,label])=>'<option value="'+k+'"'+(a.clef===k?' selected':'')+'>'+label+'</option>').join('')+
  '</select></label><label class="field">調号（♭ は負）<input type="number" name="fifths" min="-7" max="7" value="'+(a.fifths??'')+'"></label>'+
  '<label class="field">拍子<input name="meter" placeholder="例　3/8" value="'+(a.meter??'')+'"></label></div><p role="alert"></p><button class="prime">適用</button></form>');
 const form=dlg.querySelector('#inlineChange');
 form.onsubmit=event=>{
   event.preventDefault();
   const item=Object.fromEntries([...new FormData(form)].filter(([,v])=>v.trim()));
   if(item.fifths!=null)item.fifths=+item.fifths;
   if(item.meter&&!meterLength(item.meter)){form.querySelector('[role=alert]').textContent='拍子を確認してください';return}
   dlg.close();edit(()=>{
     if(n!==inlineTarget(m,v,j))throw Error('対象の譜表変更を選択し直してください');
     if(Object.keys(item).length)n.inline=item;else delete n.inline;
     if(!validInline(m.events,m))throw Error('小節途中の変更と加減速連桁の範囲を確認してください');
   });
 };
}

export function freeTime(m){
 if(m.free){
   const q=m.events.reduce((sum,n)=>sum+time(n),0);
   if(Math.abs(q-meterLength(m.meter))>1e-8)throw Error('音の合計が元の拍子と異なります。音価を調整してください');
   delete m.free;return;
 }
 if(m.restSpan||m.pattern||m.pickup||m.implicit||Object.keys(m.layers??{}).length||
    m.events.some(e=>e.inline||e.motif||e.beatPattern||e.slot))throw Error('通常の単声小節を選択してください');
 if(m.timeSymbol)throw Error('数字の拍子に戻してから無拍子を選択してください');
 m.free=true;
}
