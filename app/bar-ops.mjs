import {figureWindow} from './simile.mjs';
import {slides} from './slides.mjs';
import {lineIn,lineOut} from './octaves.mjs';
import {insertMeasure} from './document.mjs';
import {meterLength,ticks,restFill,spans} from './model.mjs';

// Blank measures, copying and pasting. Joining, splitting and removing measures
// are in bar-repair.mjs. Called inside the same transaction as note edits.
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
 // Silence will follow the note before it, so a tie loses its end.
 for(const row of i?[neighbor.events,...Object.values(neighbor.layers??{})]:[])for(const n of [row.at(-1),...row.at(-1)?.chord??[]])if(n)delete n.tie;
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
