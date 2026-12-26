// 曲のデータから読める目印。練習番号、自分のパートの出番、小節ごとの強さ。
// プレイヤーと「練習」で共通に使う。曲そのものは変えない。
import {barOf,dynamicsOf} from './engine-notation.mjs';
import {rehearsal} from './engine-notate.mjs';
/** Where one can jump to: the beginning, then every section. sign: the letter as it is
 *  printed. A piece that has letters of its own keeps to them; none is made up beside them. */
export function marksOf(piece){
 const own=piece.sections.some(s=>/^[A-Z]{1,2}\d?$/.test(s.name)),signs=new Map(own?[]:rehearsal(piece).map(m=>[m.bar,m.text])),out=[];
 for(const s of [...piece.sections].sort((a,b)=>a.from-b.from)){
   if(s.from>piece.bars||out.some(m=>m.bar===s.from))continue;const letter=own?/^[A-Z]{1,2}\d?$/.test(s.name)?s.name:'':signs.get(s.from)??'';
   out.push({bar:s.from,sign:letter,name:s.name===letter?'':s.name});
 }
 if(out[0]?.bar!==1)out.unshift({bar:1,sign:'',name:''});out[0].start=true;return out;
}
/** Short, for a row of buttons: 冒頭, A, or the name where there is no letter. */
export const markWord=m=>m.start?m.sign?'冒頭 '+m.sign:'冒頭':m.sign||m.name;
/** In full, for a list. */
export const markText=m=>[m.start?'冒頭':'',m.sign,m.name].filter(Boolean).join('　')+'　'+m.bar+'小節';
export const markAt=(marks,bar)=>marks.findLast(m=>m.bar<=bar)??marks[0];
/** Runs of bars in which this part sounds. A rest of up to `rest` bars does not end one. */
export function runsOf(piece,id,rest=2){
 const p=piece.parts.find(p=>p.id===id),full=new Set(),runs=[];if(!p)return runs;
 for(const n of p.notes)for(let b=barOf(piece,n.at);b<=piece.bars&&piece.starts[b]<n.at+n.dur;b++)full.add(b);
 for(const b of [...full].sort((x,y)=>x-y)){const r=runs.at(-1);if(r&&b-r[1]<=rest+1)r[1]=b;else runs.push([b,b])}
 return runs;
}
/** The same with a few bars before, to come in from. What then touches is one. */
export function entries(runs,lead=2){const out=[];for(const [a,b] of runs){const from=Math.max(1,a-lead),r=out.at(-1);if(r&&from<=r[1]+1)r[1]=b;else out.push([from,b])}return out}
/** How strong each bar is, 0–1, from the written dynamics and how many play. */
export function strength(piece){
 const e=Array(piece.bars+1).fill(0);for(const p of piece.parts){const level=dynamicsOf(p);for(const n of p.notes)e[barOf(piece,n.at)]+=n.dur*level(n.at)**1.6}
 for(let b=1;b<=piece.bars;b++)e[b]/=piece.starts[b+1]-piece.starts[b];const top=Math.max(...e)||1;return e.slice(1).map(v=>Math.sqrt(v/top));
}
/** The part of the listener: as chosen for this piece, else the same instrument as last time. */
export function ownPart(piece,{part,inst}={}){return piece.parts.find(p=>p.id===part&&p.notes.length)??piece.parts.find(p=>p.inst===inst&&p.notes.length)??null}
