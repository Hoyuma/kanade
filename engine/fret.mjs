// Where a guitarist puts the hand. Every note gets a string and a fret, chords
// fit under four frets, and the hand moves as little as it can: the cheapest
// path through all fingerings (Sayegh 1989; Radisavljevic & Driessen 2004).
import {tunings} from './band.mjs';
const span=4,last=24;
/** All ways to hold these pitches at once, one string each. */
export function shapesFor(pitches,open){
 const out=[],want=[...pitches].sort((a,b)=>a-b);
 const go=(i,used,held)=>{
   if(i===want.length){const f=held.filter(h=>h.fret>0).map(h=>h.fret),lo=f.length?Math.min(...f):0,hi=f.length?Math.max(...f):0;if(hi-lo<=(lo>11?span+1:span))out.push({held,lo,hi,hand:lo||null});return}
   for(let s=held.length?held.at(-1).string+1:0;s<open.length;s++){const fret=want[i]-open[s];if(fret>=0&&fret<=last)go(i+1,used,[...held,{string:s,fret,midi:want[i]}])}
 };
 if(want.length<=open.length)go(0,0,[]);return out;
}
const still=x=>(x.hi-x.lo)*.5+(x.lo>12?(x.lo-12)*.25:0)+x.held.reduce((s,h,i)=>s+(i&&h.string-x.held[i-1].string>1?.8:0),0)+(x.hand??0)*.12;
/** notes: {at,midi,dur,art} in order. Returns strings and frets, and what no hand can do. */
export function fingering(notes,kind,sec){
 const open=tunings[kind],groups=[...Map.groupBy(notes,n=>n.at).entries()].sort((a,b)=>a[0]-b[0]),wrong=[],place=new Map();let beams=[{cost:0,hand:null,path:null}],when=0;
 for(const [at,g] of groups){
   let list=shapesFor([...new Set(g.map(n=>n.midi))],open).sort((a,b)=>still(a)-still(b)).slice(0,24);
   if(!list.length){wrong.push({at,midi:g.map(n=>n.midi),why:g.length>open.length?'弦の数を超えています':'指が届きません'});
     // Keep what can be held: the outer voices first.
     const want=[...new Set(g.map(n=>n.midi))].sort((a,b)=>a-b);for(let k=want.length-1;k>0&&!list.length;k--){const keep=[want[0],...want.slice(-(k-1)||want.length)].slice(0,k);list=shapesFor(keep,open).slice(0,8)}
     if(!list.length)continue}
   const now=sec(at),gap=Math.max(.03,now-when);when=now;
   const next=list.map(x=>{let best=null;for(const b of beams){const move=x.hand==null||b.hand==null?0:Math.abs(x.hand-b.hand),cost=b.cost+still(x)+move*.35+(move/gap>45?(move/gap-45)*.4:0);if(!best||cost<best.cost)best={cost,from:b,rush:move/gap>70&&move>5}}
     return {cost:best.cost,hand:x.hand??best.from.hand,path:{x,at,up:best.from.path,rush:best.rush}}});
   beams=next.sort((a,b)=>a.cost-b.cost).slice(0,24);
 }
 for(let p=beams[0]?.path;p;p=p.up){place.set(p.at,p.x.held);if(p.rush)wrong.push({at:p.at,why:'手の移動が速すぎます'})}
 return {at:n=>place.get(n.at)?.find(h=>h.midi===n.midi)??null,wrong:wrong.sort((a,b)=>a.at-b.at)};
}
