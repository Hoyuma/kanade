// 原譜のどこに何小節目があるか、の表。曲データとは別に持つ。場所はページの幅・高さに対する割合。
const r5=v=>Math.round(v*1e5)/1e5;
/** The bars of a piece as far as places on paper depend on them. */
export const formOf=piece=>JSON.stringify([piece.bars,piece.meters.map(m=>[m.bar,m.meter])]);
export function mapOf({systems,bars},pages){
 return {
   // turn: clockwise, as a page is turned to be read. lean: then a little more, to lie level.
   pages:pages.map(g=>({turn:(360-(g.rot??0))%360,lean:r5(-Math.atan(g.skew??0))})),
   systems:systems.map(s=>{const {W,H}=pages[s.page],y=s.y.map(v=>v[1]);return {page:s.page,top:r5(Math.max(0,(Math.min(...y)-4*s.p)/H)),bottom:r5(Math.min(1,(Math.max(...y)+4*s.p)/H)),left:r5(s.x0/W),right:r5(s.x1/W)}}),
   bars:bars.map(b=>b.sys==null?null:{at:b.sys,a:r5(b.x0/pages[systems[b.sys].page].W),b:r5(b.x1/pages[systems[b.sys].page].W),...(b.sure?{}:{doubt:1})}),
 };
}
const share=v=>Number.isFinite(v)&&v>=0&&v<=1;
/** Only what this file writes may come back from the disk or the page. */
export function checkMap(m){
 const ok=m&&Array.isArray(m.pages)&&m.pages.length<=2000&&m.pages.every(p=>[0,90,180,270].includes(p.turn)&&Math.abs(p.lean)<.2)&&Array.isArray(m.systems)&&m.systems.length<=8000&&m.systems.every(s=>Number.isInteger(s.page)&&m.pages[s.page]&&[s.top,s.bottom,s.left,s.right].every(share))&&Array.isArray(m.bars)&&m.bars.length<=2000&&m.bars.every(b=>b===null||m.systems[b.at]&&share(b.a)&&share(b.b)&&b.a<b.b);
 if(!ok)throw Error('原譜の小節の表が壊れています');return m;
}
/** Every place once, with all the bars that are played from it (a repeat has two). */
export function placesOn(map,page){
 const out=new Map();map.bars.forEach((b,i)=>{if(!b||map.systems[b.at].page!==page)return;const k=b.at+'/'+b.a+'/'+b.b;if(!out.has(k))out.set(k,{...map.systems[b.at],...b,bars:[]});out.get(k).bars.push(i+1)});return [...out.values()];
}
/** Where a bar is, or the last one before it that is on the paper. */
export const placeOf=(map,bar)=>{const b=map.bars[bar-1];if(b)return {...b,...map.systems[b.at],exact:true};const i=map.bars.findLastIndex((x,k)=>x&&k<bar-1);return i<0?null:{...map.bars[i],...map.systems[map.bars[i].at],exact:false}};
/** Pressing a place again goes to the next time it is played. */
export const nextOf=(bars,now)=>bars[(bars.indexOf(now)+1)%bars.length];
