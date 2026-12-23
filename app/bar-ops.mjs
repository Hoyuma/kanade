import {figureWindow} from './simile.mjs';
import {slides} from './slides.mjs';
import {lineIn,lineOut} from './octaves.mjs';
import {sameClef} from './clefs.mjs';
import {insertMeasure,newMeasure} from './document.mjs';
import {meterLength,ticks,restFill,spans} from './model.mjs';

// Operations are called inside the same transaction as ordinary note edits.
// Never guess new coordinates for annotations when a measured area is split.
function unbound(c,m){
 if(m.endClef||m.free||m.layers||m.signs||m.events.some(n=>n.inline||n.ratio||n.slot))throw Error('声部・連符・標識の対応を確認してください');
 if(m.sampleIndex!=null||m.regions.length||m.candidates.length||m.review||c.notes.some(a=>a.measureId===m.id))
   throw Error('枠・書き込み・見本・校正履歴のある小節は分割・結合・削除できません');
}
function label(c){
 const used=new Set(c.measures.map(m=>m.number));
 let n=c.measures.length+1;
 while(used.has(String(n)))n++;
 return String(n);
}
function moveSource(a,b){
 for(const k of ['xmlLink','returnHash','returnLane','returnIds','recognition','detachedAudit']){
   if(a[k]!=null){b[k]=a[k];delete a[k]}
 }
}
export function insertEmpty(c,i){
 const neighbor=c.measures[Math.max(0,i-1)],number=label(c);
 const m=insertMeasure(c,i,restFill(meterLength(neighbor.meter),30,neighbor.meter));
 m.number=number;
 if(!i)moveSource(neighbor,m);
}
// Insert blank measures. Plain running numbers continue, a long rest grows.
export function insertBlank(c,i,count=1){
 if(!Number.isInteger(count)||count<1||count>64)throw Error('1〜64小節で指定してください');
 if(!Number.isInteger(i)||i<0||i>c.measures.length)throw Error('挿入する位置を確認してください');
 if(c.measures.length+count>512)throw Error('追加すると512小節を超えます');
 const base=Number(c.measures[0].number);
 const running=[0,1].includes(base)&&c.measures.every((m,k)=>m.number===String(k+base));
 const head=c.measures.findIndex((m,k)=>k<i&&k+m.restSpan>i),long=head<0?null:c.measures[head];
 const span=long?.restSpan;
 // Validation runs after each step. A partly grown rest must never be checked.
 if(long)delete long.restSpan;
 for(let k=0;k<count;k++)insertEmpty(c,i+k);
 if(long)long.restSpan=span+count;
 if(running)c.measures.forEach((m,k)=>m.number=String(k+base));
}
export function removeMeasure(c,i){
 if(c.measures.length===1)throw Error('最後の小節は残してください');
 const m=c.measures[i];
 unbound(c,m);
 c.measures.splice(i,1);
 if(!i)moveSource(m,c.measures[0]);
}
export function splitMeasure(c,i,j){
 const m=c.measures[i];
 unbound(c,m);
 if(j<=0||!m.events[j]||m.events[j].tri>1||c.measures.length>=512)throw Error('2 音目以降、連符の途中以外を選んでください（上限 512 小節）');
 const tail=newMeasure(m.events.splice(j),label(c),m.meter,m.clef);
 for(const k of ['timeSymbol','staffKind','staffLines','tuning','atonal','fifths','chromatic','diatonic','cLine','clefShift','routeEdited'])if(m[k]!=null)tail[k]=m[k];
 for(const k of ['repeatEnd','repeatAfterJump','endingStop','endingType','endDynamics','barline'])if(m[k]!=null){tail[k]=m[k];delete m[k]}
 for(const part of [m,tail]){
   part.pickup=part.events.reduce((v,n)=>v+ticks(n),0);
   part.implicit=true;
   for(const n of part.events)delete n.u;
 }
 c.measures.splice(i+1,0,tail);
}
export function joinMeasures(c,i){
 const a=c.measures[i],b=c.measures[i+1];
 if(!b)throw Error('後ろに小節がありません');
 unbound(c,a);unbound(c,b);
 if(a.signs||b.signs||a.repeatEnd||a.endingStop!=null||a.endDynamics?.length||b.repeatStart||b.endingStart!=null||b.rehearsal||a.barline||b.breakBefore||b.format||!!a.atonal!==!!b.atonal||!sameClef(a,b)||a.staffLines!==b.staffLines||JSON.stringify(a.tuning)!==JSON.stringify(b.tuning)||a.meter!==b.meter||a.timeSymbol!==b.timeSymbol||a.diatonic!==b.diatonic||
   (a.chromatic||0)!==(b.chromatic||0)||(a.fifths||0)!==(b.fifths||0))throw Error('途中の記号や拍子・調号の変更を確認してください');
 const total=a.events.concat(b.events).reduce((v,n)=>v+ticks(n),0);
 if(total>meterLength(a.meter)*6)throw Error('合わせた長さが拍子を超えています');
 a.events.push(...b.events);
 if(b.request)a.request=[a.request,b.request].filter(Boolean).join(' ／ ').slice(0,500);
 if(b.routeEdited)a.routeEdited=true;
 for(const n of a.events)delete n.u;
 a.pickup=total<meterLength(a.meter)*6?total:null;
 if(!a.pickup)delete a.implicit;
 for(const k of ['repeatEnd','repeatAfterJump','endingStop','endingType','endDynamics','barline'])if(b[k]!=null)a[k]=b[k];
 c.measures.splice(i+1,1);
}

function wholeSlurs(c,first,end){
 const bars=c.bars,selected=new Set(bars.slice(first,end).flat()),all=bars.flat();
 for(const [left,right,kind] of spans(bars))
   if(kind==='slur'&&selected.has(all[left])!==selected.has(all[right]))
     throw Error('スラーの両端を含む小節を指定してください');
}
export function copyRange(c,first,end){
 if(!Number.isInteger(first)||!Number.isInteger(end)||first<0||end<=first||end>c.measures.length)
   throw Error('小節の範囲を確認してください');
 if(lineIn(c.measures[first].events[0])||lineOut(c.measures[end-1].events.at(-1)))
   throw Error('オクターブ線の始点と終点を含めてコピーしてください');
 if(slides(c.measures[first-1]?.events.at(-1))||slides(c.measures[end-1].events.at(-1)))
   throw Error('滑奏線の始点と終点を含めてコピーしてください');
 wholeSlurs(c,first,end);
 for(let i=first;i<end;i++)for(const [j,n] of c.measures[i].events.entries())if(n.motif){
   const span=figureWindow(c.measures,i,j,1,n.motif);
   if(span.start<first||span.end>=end)throw Error('反復元と反復先を含めてコピーしてください');
 }
 return {song:c.id,events:c.measures.slice(first,end).map(m=>m.events.map(({id,u,manual,...n})=>{
   if(n.chord)n.chord=n.chord.map(({id,u,manual,...tone})=>tone);
   return structuredClone(n);
 }))};
}
export function pasteRange(c,i,clip){
 if(!clip||clip.song!==c.id)throw Error('同じ楽譜の小節をコピーしてください');
 if(i+clip.events.length>c.measures.length)throw Error('残りの小節が足りません');
 wholeSlurs(c,i,i+clip.events.length);
 if(lineIn(clip.events[0]?.[0])||lineOut(clip.events.at(-1)?.at(-1))||
    c.measures.slice(i,i+clip.events.length).some(m=>m.events.some(n=>n.octavePhase)))
   throw Error('オクターブ線を解除してから貼り付けてください');
 if(slides(clip.events.at(-1)?.at(-1))||slides(c.measures[i-1]?.events.at(-1))||
    c.measures.slice(i,i+clip.events.length).some(m=>slides(m.events.at(-1))))
   throw Error('小節をまたぐ滑奏線を解除してから貼り付けてください');
 for(const [k,events] of clip.events.entries()){
   const m=c.measures[i+k];
   if(m.layers&&(events.some(n=>n.inline)||m.events.some(n=>n.inline)))
     throw Error('他の声部に影響する途中の音部・調・拍子変更を確認してください');
   if(m.review||c.notes.some(a=>a.measureId===m.id&&a.noteId))throw Error('音に付いたメモ・校正履歴がある小節は貼り付け先にできません');
   if(m.events.reduce((v,n)=>v+ticks(n),0)!==events.reduce((v,n)=>v+ticks(n),0))throw Error('貼り付け先と小節長が違います');
 }
 for(const [k,events] of clip.events.entries())c.measures[i+k].events=structuredClone(events);
}
