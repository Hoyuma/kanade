// 原譜のどこに何小節目があるか、の表。曲データとは別に持つ。場所はページの幅・高さに対する割合。
const r5=v=>Math.round(v*1e5)/1e5;
/** The bars of a piece as far as places on paper depend on them. */
export const formOf=piece=>JSON.stringify([piece.bars,piece.meters.map(m=>[m.bar,m.meter])]);
export function mapOf({systems,bars,near,even},pages){
 return {
   // turn: clockwise, as a page is turned to be read. lean: then a little more, to lie level.
   pages:pages.map(g=>({turn:(360-(g.rot??0))%360,lean:r5(-Math.atan(g.skew??0))})),
   systems:systems.map((s,i)=>{const {W,H}=pages[s.page],y=s.y.map(v=>v[1]);return {page:s.page,top:r5(Math.max(0,(Math.min(...y)-4*s.p)/H)),bottom:r5(Math.min(1,(Math.max(...y)+4*s.p)/H)),left:r5(s.x0/W),right:r5(s.x1/W),p:Math.round(s.p/H*1e6)/1e6,near:near?.[i]??[],even:(even?.[i]??[]).map(x=>r5(x/W))}}),
   bars:bars.map(b=>b.sys==null?null:{at:b.sys,a:r5(b.x0/pages[systems[b.sys].page].W),b:r5(b.x1/pages[systems[b.sys].page].W),...(b.sure?{}:{doubt:1})}),
 };
}
const share=v=>Number.isFinite(v)&&v>=0&&v<=1;
/** Only what this file writes may come back from the disk or the page. */
export function checkMap(m){
 const ok=m&&Array.isArray(m.pages)&&m.pages.length<=2000&&m.pages.every(p=>[0,90,180,270].includes(p.turn)&&Math.abs(p.lean)<.2)&&Array.isArray(m.systems)&&m.systems.length<=8000&&m.systems.every(s=>Number.isInteger(s.page)&&m.pages[s.page]&&[s.top,s.bottom,s.left,s.right].every(share)&&(s.near??[]).every(Number.isInteger)&&(s.even??[]).every(share))&&Array.isArray(m.bars)&&m.bars.length<=2000&&m.bars.every(b=>b===null||m.systems[b.at]&&share(b.a)&&share(b.b)&&b.a<b.b);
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
// ---- What somebody has settled -----------------------------------------------------------
// {page,top,bar}: this system begins with this bar. runs: and each time it is played,
// [first bar, edges of its bars], as they were seen. by: 'user', or who proposed it. What the user has
// settled is never replaced by anybody else.
const place=v=>Number.isInteger(v?.page)&&v.page>=0&&v.page<2000&&share(v.top);
export function checkPin(v){
 const n=x=>Number.isInteger(x)&&x>=1&&x<=2000;if(!place(v)||!n(v.bar)||v.runs!=null&&!(Array.isArray(v.runs)&&v.runs.length&&v.runs.length<=20&&v.runs[0][0]===v.bar&&v.runs.every(([b,c])=>n(b)&&Array.isArray(c)&&c.length>1&&c.length<=80&&c.every((x,i)=>share(x)&&(!i||x>c[i-1])))))throw Error('段と小節の指定を確認してください');
 return {page:v.page,top:v.top,bar:v.bar,...(v.runs?{runs:v.runs.map(([b,c])=>[b,c])}:{}),by:String(v.by??'user').slice(0,24),...(v.at?{at:v.at}:{})};
}
export const samePlace=(a,b)=>a.page===b.page&&Math.abs(a.top-b.top)<.03;
export const pinOn=(pins,system)=>pins.find(v=>samePlace(v,system));
/** The bars of a system as they stand now, for `runs`. A new run begins where the bars do
 *  not follow each other on the paper: the second time leaves out a first ending. */
export function runsOn(map,i){const l=[];let last=null;map.bars.forEach((b,k)=>{if(b?.at!==i)return;if(last&&last.k===k-1&&last.b===b.a)l.at(-1)[1].push(b.b);else l.push([k+1,[b.a,b.b]]);last={k,b:b.b}});return l}
/** pins with `v` in the place of what was there. Another's word does not move the user's. */
export function withPin(pins,v){v=checkPin(v);const old=pinOn(pins,v);if(old?.by==='user'&&v.by!=='user')return pins;return [...pins.filter(p=>p!==old),v]}
/** A short word for the content of each bar, to know a bar again after others were added. */
export function marksOf(piece){
 const out=Array.from({length:piece.bars},()=>[]),st=piece.starts;piece.parts.forEach((p,k)=>{let b=1;for(const n of [...p.notes].sort((a,b)=>a.at-b.at)){while(b<piece.bars&&st[b+1]<=n.at)b++;out[b-1].push(k+'.'+Math.round(n.at-st[b])+'.'+(n.stroke??n.midi)+'.'+Math.round(n.dur))}});
 return out.map((l,i)=>{let h=2166136261;for(const c of (st[i+2]-st[i+1])+'|'+l.sort().join())h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0).toString(36)});
}
/** Old bar number → new one. Bars that are the same keep the order; a changed bar goes with its neighbours. */
export function movedBars(old,now){
 let a=0,z=0;while(a<old.length&&a<now.length&&old[a]===now[a])a++;while(z<old.length-a&&z<now.length-a&&old.at(-1-z)===now.at(-1-z))z++;
 const m=old.length-a-z,n=now.length-a-z,T=Array.from({length:m+1},()=>new Uint16Array(n+1));for(let i=m-1;i>=0;i--)for(let j=n-1;j>=0;j--)T[i][j]=old[a+i]===now[a+j]?T[i+1][j+1]+1:Math.max(T[i+1][j],T[i][j+1]);
 const to=new Map();for(let i=0;i<a;i++)to.set(i,i);for(let i=0;i<z;i++)to.set(old.length-1-i,now.length-1-i);for(let i=0,j=0;i<m&&j<n;)if(old[a+i]===now[a+j])to.set(a+i++,a+j++);else if(T[i+1][j]>=T[i][j+1])i++;else j++;
 return bar=>{let i=bar-1;if(to.has(i))return to.get(i)+1;let k=i;while(k>=0&&!to.has(k))k--;const from=k<0?-1:to.get(k),next=[...to.keys()].filter(x=>x>i).sort((x,y)=>x-y)[0],most=next==null?now.length:to.get(next);return Math.max(1,Math.min(Math.max(from+1,most-1)+1,from+(i-k)+1))};
}
export function movedPins(user,marks){if(!user?.pins.length||user.marks.join()===marks.join())return user?.pins??[];const to=movedBars(user.marks,marks);return user.pins.map(v=>{const {runs,...rest}=v,kept=(runs??[]).flatMap(([b,c])=>to(b+c.length-2)-to(b)===c.length-2?[[to(b),c]]:[]),bar=to(v.bar);return {...rest,bar,...(kept.length&&kept[0][0]===bar?{runs:kept}:{})}})}
