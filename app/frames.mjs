// Frames of the source and the measures they belong to. The frames are drawn on
// the page and may be wrong on their own, so every step says whether only the
// frame changes or the edited measure with it.
import {region,onPage,fromPage} from './alignment.mjs';
import {insertBlank} from './bar-ops.mjs';
import {splitBar,joinBars,joinPlan,removeBars,cutShare} from './bar-repair.mjs';
import {valid} from './score.mjs';

const fail=text=>{throw Error(text)};
const middle=r=>r.staffTop+2*r.staffSpace;
const same=(a,b)=>['page','x','y','w','h'].every(k=>Math.abs(a[k]-b[k])<1e-9);
const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));

/** Printed units: one entry per measure, or per long rest. */
export function units(c){
 const out=[];
 for(let i=0;i<c.measures.length;){const n=c.measures[i].restSpan??1;out.push({first:i,last:i+n-1});i+=n}
 return out;
}
const rowOf=(rows,r)=>rows.find(t=>t.page===r.page&&Math.abs(t.y-middle(r))<3*Math.max(r.staffSpace,t.space));
/** All frames in reading order. unit is a position in units(c), or null for a
 * frame that the edited score leaves out on purpose. */
export function collect(c){
 const list=[];
 units(c).forEach(({first,last},unit)=>{
   const m=c.measures[first],fixed=m.regions.length>0;
   for(const r of fixed?m.regions:m.candidates)list.push({r,unit,fixed,first,last});
 });
 for(const s of c.skips??[])list.push({r:region(s),unit:null,fixed:true,skip:true});
 const rows=[];
 for(const f of list){
   let row=rowOf(rows,f.r);
   if(!row)rows.push(row={page:f.r.page,y:middle(f.r),space:f.r.staffSpace,frames:[]});
   row.frames.push(f);
 }
 rows.sort((a,b)=>a.page-b.page||a.y-b.y);
 const out=rows.flatMap((row,k)=>row.frames.sort((a,b)=>a.r.x-b.r.x).map(f=>({...f,row:k})));
 out.forEach((f,k)=>f.key=k);
 // Two frames of one measure are right only across the end of a system.
 for(const [k,f] of out.entries())f.clash=f.unit!=null&&out.some((g,j)=>j!==k&&g.unit===f.unit&&!(Math.abs(j-k)===1&&g.row!==f.row));
 return out;
}
export const label=f=>f.skip?'余白':f.first==null?'？':f.last>f.first?(f.first+1)+'–'+(f.last+1):String(f.first+1);

// Write the frames back. Notes keep their music. Marks made on the print stay
// where they are on the page, and are handed to the measure that is there now.
function write(c,list){
 const all=units(c),want=new Map(),skips=[];
 for(const f of list){
   if(f.unit==null){skips.push({page:f.r.page,x:f.r.x,y:f.r.y,w:f.r.w,h:f.r.h,staffTop:f.r.staffTop,staffSpace:f.r.staffSpace});continue}
   if(!all[f.unit])continue;
   if(!want.has(f.unit))want.set(f.unit,[]);
   want.get(f.unit).push(f);
 }
 const printed=c.notes.filter(a=>a.layer==='source'&&a.measureId).flatMap(a=>{
   const m=c.measures.find(m=>m.id===a.measureId);
   if(!m?.regions.length)return [];
   const spot=p=>({...p,...onPage(m.regions,p)});
   return [{a,points:a.points?a.points.map(spot):[spot(a)]}];
 });
 const moved=new Set();
 all.forEach(({first,last},k)=>{
   const mine=want.get(k)??[],fixed=mine.some(f=>f.fixed);
   for(let i=first;i<=last;i++){
     const m=c.measures[i],now=m.regions.length?m.regions:m.candidates;
     if(now.length===mine.length&&(m.regions.length>0)===fixed&&mine.every((f,j)=>same(f.r,now[j])))continue;
     moved.add(m.id);
     const boxes=mine.map((f,order)=>({...f.r,order,...(fixed?{manual:true}:{manual:false})}));
     m.regions=fixed?boxes:[];m.candidates=fixed?[]:boxes;
     for(const n of m.events)delete n.u;
   }
 });
 if(skips.length)c.skips=skips;else delete c.skips;
 for(const {a,points} of printed){
   if(!moved.has(a.measureId)&&!points.some(p=>c.measures.some(m=>moved.has(m.id)&&fromPage(m.regions,p))))continue;
   const at=points[0],to=c.measures.find(m=>fromPage(m.regions,at));
   if(to){
     const place=p=>{const hit=fromPage(to.regions,p);if(hit)return hit;const r=to.regions.find(r=>r.page===p.page)??to.regions[0];return {u:clamp((p.x-r.x)/r.w),v:clamp((p.y-r.staffTop)/r.staffSpace,-60,60)}};
     if(to.id!==a.measureId)delete a.noteId;
     a.measureId=to.id;
     if(a.points)a.points=a.points.map((p,k)=>({...p,...place(points[k])}));else Object.assign(a,place(at));
   }else{
     const flat=p=>({u:clamp(p.x),v:clamp(p.y)});
     if(a.points)a.points=a.points.map((p,k)=>({...p,...flat(points[k])}));else Object.assign(a,flat(at));
     delete a.measureId;delete a.noteId;delete a.needsTarget;Object.assign(a,{page:at.page,sourceId:c.sourceId});
   }
 }
}
const pick=(list,key)=>list[key]??fail('枠を選んでください。');
const box=(r,change)=>{
 const next={...r,...change};
 if(!valid(next))fail('枠が小さすぎるか、ページの外です。');
 return next;
};
/** Push the frames behind position k one measure on, until a measure without a
 * frame takes up the difference. Returns how many frames found no measure. */
function push(list,k,unit,count){
 let last=unit,lost=0;
 for(const f of list.slice(k)){
   if(f.unit==null)continue;
   if(f.unit>last)break;
   const next=f.unit+1;
   if(next>=count){f.unit=undefined;lost++;continue}
   last=f.unit=next;
 }
 return lost;
}
const linked=list=>list.filter(f=>f.unit!==undefined);
/** Cut a frame at the page position x.
 * music: also split the edited measure before note `note`. Otherwise the new
 * frame takes the next measure and the frames behind it move on by one. */
export function splitFrame(c,key,x,{music=false,note,lead}={}){
 const list=collect(c),f=pick(list,key);
 if(!(x>f.r.x+.009&&x<f.r.x+f.r.w-.009))fail('分ける位置が枠の端に近すぎます。');
 const left={...f,r:box(f.r,{w:x-f.r.x}),fixed:true},right={...f,r:box(f.r,{x,w:f.r.x+f.r.w-x}),fixed:true};
 if(f.skip){list.splice(key,1,left,right);write(c,list);return {lost:0}}
 if(music){
   if(f.last>f.first)fail('長休符の枠です。「枠だけ」を選ぶか、長休符の小節数を直してください。');
   const m=c.measures[f.first];
   const k=note??Math.max(0,m.events.findIndex((n,j)=>j&&cutShare(m,j)>=(x-f.r.x)/f.r.w));
   splitBar(c,f.first,k||m.events.length,{lead,regions:false,share:(x-f.r.x)/f.r.w});
   // A part of this measure on the next system belongs to the new half.
   for(const [j,g] of list.entries())if(g!==f&&(g.unit>f.unit||g.unit===f.unit&&j>key))g.unit++;
   list.splice(key,1,left,{...right,unit:f.unit+1});
   write(c,list);return {lost:0,at:f.first+1};
 }
 list.splice(key,1,left,right);
 const count=units(c).length;
 right.unit=f.unit+1;
 let lost=0;
 if(right.unit>=count){right.unit=undefined;lost=1}
 else lost=push(list,key+2,right.unit,count);
 if(lost)insertBlank(c,c.measures.length,lost);
 // The added measures at the end take the frames that ran over.
 let free=count;
 for(const g of list)if(g.unit===undefined)g.unit=free++;
 write(c,linked(list));
 return {lost};
}
/** Whether frames can be joined: neighbours in one system. */
export function joinable(list,keys){
 const all=[...keys].sort((a,b)=>a-b);
 return all.length>1&&all.every((k,i)=>list[k]&&(!i||k===all[i-1]+1&&list[k].row===list[all[0]].row));
}
/** Join neighbouring frames. music: also join their edited measures, keeping the
 * notes in keep. Otherwise the frames behind move back, on this page or all. */
export function mergeFrames(c,keys,{music=false,keep,scope='page'}={}){
 const list=collect(c),all=[...keys].sort((a,b)=>a-b);
 if(!joinable(list,all))fail('同じ段で隣り合う枠を選んでください。');
 const parts=all.map(k=>list[k]),head=parts.find(f=>f.unit!=null)??parts[0],a=parts[0].r,z=parts.at(-1).r;
 const y=Math.min(...parts.map(f=>f.r.y)),end=Math.max(...parts.map(f=>f.r.y+f.r.h));
 const joined={...head,r:box({...head.r},{x:a.x,w:z.x+z.w-a.x,y,h:end-y}),fixed:true,skip:head.unit==null};
 const used=[...new Set(parts.filter(f=>f.unit!=null).map(f=>f.unit))];
 list.splice(all[0],all.length,joined);
 if(music&&used.length>1){
   if(used.at(-1)-used[0]!==used.length-1)fail('対応する小節が続いていません。先に対応を直してください。');
   const all=units(c),first=all[used[0]].first,last=all[used.at(-1)].last;
   joinBars(c,first,last,keep??joinPlan(c,first,last).presets[joinPlan(c,first,last).guess]);
   for(const f of list)if(f!==joined&&f.unit>used.at(-1))f.unit-=used.length-1;
 }else if(used.length>1)pull(list,all[0]+1,used.at(-1),used.length-1,scope);
 write(c,list);
 return joined.unit;
}
// The frames behind a removed one step back while they follow without a gap.
function pull(list,k,prior,by,scope){
 const page=list[k-1].r.page;let last=prior;
 for(const f of list.slice(k)){
   if(f.unit==null)continue;
   if(f.unit>last+1||scope==='page'&&f.r.page!==page)break;
   last=f.unit;f.unit-=by;
 }
}
/** Leave a frame out of the edited score.
 * how: 'only' this frame, 'shift' the frames behind back by one, or 'music'
 * to remove the edited measure as well. */
export function skipFrame(c,key,how='only',scope='page'){
 const list=collect(c),f=pick(list,key);
 if(f.skip)return;
 const unit=f.unit,shared=list.some(g=>g!==f&&g.unit===unit);
 f.unit=null;f.skip=true;
 if(how==='music'&&!shared){
   const u=units(c)[unit];
   // The frame is no part of the measure any more, so its marks stay on the page.
   write(c,list);
   removeBars(c,u.first,u.last);
   return;
 }
 if(how==='shift'&&!shared)pull(list,key+1,unit,1,scope);
 write(c,list);
}
export function deleteFrame(c,key){
 const list=collect(c);pick(list,key);list.splice(key,1);write(c,list);
}
/** Say which measure a frame shows. follow renumbers the frames behind it on
 * the same page one after another. */
export function linkFrame(c,key,measure,follow=false){
 const list=collect(c),f=pick(list,key),all=units(c),unit=all.findIndex(u=>u.first<=measure&&measure<=u.last);
 if(unit<0)fail('その番号の小節はありません。');
 f.unit=unit;f.fixed=true;f.skip=false;
 let next=unit+1,over=0;
 if(follow)for(const g of list.slice(key+1)){
   if(g.r.page!==f.r.page)break;
   if(g.unit==null)continue;
   if(next>=all.length){over++;g.unit=undefined;continue}
   g.unit=next++;g.fixed=true;
 }
 write(c,linked(list));
 return over;
}
/** Change the outline of a frame. A side shared with a neighbour moves along. */
export function shapeFrame(c,key,next,neighbours=true){
 const list=collect(c),f=pick(list,key),old=f.r,r=box({...region(next),...(next.pageRatio?{pageRatio:next.pageRatio}:{})},{});
 if(neighbours)for(const g of list){
   if(g===f||g.row!==f.row||g.r.page!==old.page)continue;
   if(Math.abs(g.r.x-(old.x+old.w))<.004&&r.x+r.w<g.r.x+g.r.w-.012)g.r=box(g.r,{x:r.x+r.w,w:g.r.x+g.r.w-r.x-r.w});
   else if(Math.abs(g.r.x+g.r.w-old.x)<.004&&r.x>g.r.x+.012)g.r=box(g.r,{w:r.x-g.r.x});
 }
 // Keep the measured staff when it still lies inside the new outline.
 if(old.staffTop>=r.y&&old.staffTop+4*old.staffSpace<=r.y+r.h)Object.assign(r,{staffTop:old.staffTop,staffSpace:old.staffSpace});
 f.r=r;f.fixed=true;
 write(c,list);
}
/** Add a frame. to: a measure position, 'blank' for a new empty measure in
 * order, or null for a part of the page that is left out. */
export function addFrame(c,area,to){
 const list=collect(c),near=list.find(f=>f.r.page===area.page&&middle(f.r)>area.y&&middle(f.r)<area.y+area.h)?.r;
 const r=region(area);
 if(area.pageRatio)r.pageRatio=area.pageRatio;
 if(near&&near.staffTop>=r.y&&near.staffTop+4*near.staffSpace<=r.y+r.h)Object.assign(r,{staffTop:near.staffTop,staffSpace:near.staffSpace});
 const f={r:box(r,{}),fixed:true,skip:to===null,unit:null};
 if(to==='blank'){
   const before=list.findLast(g=>g.unit!=null&&(g.r.page<r.page||g.r.page===r.page&&(middle(g.r)<middle(r)-2*r.staffSpace||Math.abs(middle(g.r)-middle(r))<=2*r.staffSpace&&g.r.x<r.x)));
   const unit=before?before.unit+1:0,at=before?before.last+1:0;
   insertBlank(c,at,1);
   for(const g of list)if(g.unit>=unit)g.unit++;
   f.unit=unit;
 }else if(to!==null){
   f.unit=units(c).findIndex(u=>u.first<=to&&to<=u.last);
   if(f.unit<0)fail('その番号の小節はありません。');
 }
 list.push(f);write(c,list);
 return f.unit;
}
/** Take every frame on the page as it stands. */
export function confirmPage(c,page){
 const list=collect(c);
 for(const f of list)if(f.r.page===page)f.fixed=true;
 write(c,list);
}
/** Bar lines inside a frame, as page positions, from the pixels of the page. */
export function barLines({width:w,height:h,data},r){
 const black=(x,y)=>{const k=(y*w+x)*4;return data[k+3]>127&&data[k]+data[k+1]+data[k+2]<560};
 const x0=Math.max(0,Math.round(r.x*w)),x1=Math.min(w-1,Math.round((r.x+r.w)*w)),top=Math.round(r.staffTop*h),bottom=Math.round((r.staffTop+4*r.staffSpace)*h),space=r.staffSpace*h,found=[];
 for(let x=x0;x<=x1;x++){
   let n=0;for(let y=top;y<=bottom;y++)if(black(x,y))n++;
   if(n<(bottom-top+1)*.9)continue;
   // A stem has a head or a beam beside it, or sticks out of the staff.
   let side=0;const d=Math.max(2,Math.round(space*.45));
   for(let y=top-Math.round(space);y<=bottom+space;y++)if(y>=0&&y<h&&(y<top-space*.2||y>bottom+space*.2||Math.abs((y-top)/space-Math.round((y-top)/space))>.2))for(const s of [-d,d])if(x+s>=0&&x+s<w&&black(x+s,y))side++;
   let beyond=0;for(let y=1;y<=space*.8;y++){if(bottom+y<h&&black(x,Math.round(bottom+y)))beyond++;if(top-y>=0&&black(x,Math.round(top-y)))beyond++}
   const last=found.at(-1);
   const entry={x,side,beyond};
   if(last&&x-last.x<space*.6){if(side+beyond<last.side+last.beyond)found[found.length-1]=entry}else found.push(entry);
 }
 // The lines of the staff do not count, so a head shows at once.
 return found.filter(f=>f.side<=space*.45&&f.beyond<space*.5&&f.x>x0+space&&f.x<x1-space).map(f=>(f.x+.5)/w);
}
