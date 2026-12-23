// Repairs of the measure division: split, merge, delete, reframe, long rests.
// Writing on the source follows its place on the page. Nothing written by the
// user is deleted: what no longer has a measure stays on the page itself.
import {region,onPage,fromPage,notePoint,splitStroke} from './alignment.mjs';
import {insertBlank} from './bar-ops.mjs';
import {newMeasure} from './document.mjs';
import {meterLength,ticks,restFill,fullRest} from './model.mjs';
import {restStart} from './multirest.mjs';
import {reviewAudit} from './rehearsal.mjs';
import {valid} from './score.mjs';

const fail=text=>{throw Error(text)};
export const right=['repeatEnd','repeatAfterJump','endingStop','endingType','endDynamics','barline'];
export const carried=['timeSymbol','staffKind','staffLines','tuning','atonal','fifths','chromatic','diatonic','cLine','clefShift'];
const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
export const permille=n=>Math.round(n*1000);

function sound(c,m){
 if(m.sampleIndex!=null)fail('練習見本の小節は変えられません。');
 if(Object.keys(m.layers??{}).length||m.free||m.endClef||m.signs||m.pattern)fail('複数の声部・無拍子・途中の標識がある小節です。小節割りは奏で直してください。');
 if(restStart(c,c.measures.indexOf(m))>=0)fail('長休符の中の小節です。小節数は set_long_rest で直してください。');
}
export const running=c=>{
 const base=Number(c.measures[0].number);
 return [0,1].includes(base)&&c.measures.every((m,k)=>m.number===String(k+base))?base:null;
};
const renumber=(c,base)=>{if(base!=null)c.measures.forEach((m,k)=>m.number=String(k+base))};
// A position learned from the scan is kept only while the order stays credible.
export function ordered(events){
 let last=-1;
 for(const n of events)if(n.u!=null){
   if(!(n.u>last&&n.u<=1)){for(const x of events)delete x.u;return events}
   last=n.u;
 }
 return events;
}
const lengthOf=events=>events.reduce((v,n)=>v+ticks(n),0);
const settled=m=>{delete m.pickup;delete m.implicit;delete m.review;m.candidates=[]};
/** Frames are given in thousandths of the page, as printed on the rulers. */
export function readFrame(x,near){
 const last=near?.regions?.at(-1),page=x.page??last?.page;
 if(!Number.isSafeInteger(page)||page<1)fail('frame には page を指定してください。');
 const same=last?.page===page?last:null,y=x.y!=null?x.y/1000:same?.y,h=x.h!=null?x.h/1000:same?.h;
 if(![x.x,x.w].every(Number.isFinite)||y==null||h==null)fail('frame は {page,x,w,y,h}（ページの1000分率）で指定してください。隣の小節と同じ段なら x と w だけで構いません。');
 const box={page,x:x.x/1000,y,w:x.w/1000,h};
 if(!valid(box))fail('frame がページの外か、小さすぎます。');
 if(x.staffTop!=null&&x.staffBottom!=null)Object.assign(box,{staffTop:x.staffTop/1000,staffSpace:(x.staffBottom-x.staffTop)/4000});
 else if(same&&same.staffTop>=y&&same.staffTop+4*same.staffSpace<=y+h)Object.assign(box,{staffTop:same.staffTop,staffSpace:same.staffSpace});
 const r=region(box);
 if(same?.pageRatio)r.pageRatio=same.pageRatio;
 if(!(r.staffSpace>0&&r.staffTop>=r.y&&r.staffTop+4*r.staffSpace<=r.y+r.h+1e-8))fail('五線の位置（staffTop、staffBottom）が枠に入っていません。');
 return r;
}
export const mine=(c,m)=>c.notes.filter(a=>a.measureId===m.id);
function move(a,map){
 if(a.points)a.points=a.points.map(map);else Object.assign(a,map(a));
}
/** Move writing whose place on the page is known when a frame changes. */
function reframe(c,m,next){
 const old=m.regions;
 m.regions=next.map((r,order)=>({...r,order,manual:true}));
 if(!old.length)return;
 const at=p=>{
   const q=onPage(old,p),hit=fromPage(m.regions,q);
   if(hit)return hit;
   const r=m.regions.find(r=>r.page===q.page)??m.regions[0];
   return {u:clamp((q.x-r.x)/r.w),v:clamp((q.y-r.staffTop)/r.staffSpace,-60,60)};
 };
 for(const a of mine(c,m))move(a,p=>({...p,...at(p)}));
 for(const n of m.events)if(n.u!=null)n.u=at({u:n.u,v:0}).u;
 ordered(m.events);
}

/** Cut one measure in two at the share k of its width. Voices, frames, writing
 * and findings follow. The notes of both halves are given and not checked here. */
export function cutAt(c,i,{hit=0,x0,k},first,second,id){
 const m=c.measures[i],parts=m.regions,cut=parts[hit],w=cut?x0-cut.x:0,base=running(c);
 const tail=newMeasure(second,'',m.meter,m.clef,id('m'));
 for(const key of carried)if(m[key]!=null)tail[key]=structuredClone(m[key]);
 for(const key of right)if(m[key]!=null){tail[key]=m[key];delete m[key]}
 const inside=new Set(first.map(n=>n.id)),after=new Set(second.map(n=>n.id));
 const place=n=>n.u==null?null:n.u<k?[0,n.u/k]:[1,(n.u-k)/(1-k)];
 for(const [side,list] of [[0,first],[1,second]])for(const n of list){const p=place(n);if(p?.[0]===side)n.u=p[1];else delete n.u}
 m.events=ordered(first);tail.events=ordered(second);
 const pair=[m,tail],marks=mine(c,m);
 if(cut)m.regions=[...parts.slice(0,hit),{...cut,w}].map((r,order)=>({...r,order,manual:true}));
 if(cut)tail.regions=[{...cut,x:x0,w:cut.w-w},...parts.slice(hit+1)].map((r,order)=>({...r,order,manual:true}));
 c.notes=c.notes.flatMap(a=>{
   if(!marks.includes(a))return a;
   const at=p=>p.u<k?{...p,at:0,u:clamp(p.u/k)}:{...p,at:1,u:clamp((p.u-k)/(1-k))};
   if(a.points)return splitStroke(pair,a.points.map(at)).map((s,j)=>({...a,id:j?id('a'):a.id,measureId:s.measureId,points:s.points}));
   const {at:side,...p}=at(a),target=a.noteId&&(inside.has(a.noteId)?0:after.has(a.noteId)?1:null);
   return {...p,measureId:pair[target??side].id,...(target!=null&&target!==side?{u:target?0:1}:{})};
 });
 settled(m);settled(tail);
 const audit=reviewAudit(c);
 for(const g of audit?.groups??[])if(g.ids.includes(m.id)&&g.ids.length<512)g.ids.push(tail.id);
 m.routeEdited=tail.routeEdited=true;
 c.measures.splice(i+1,0,tail);
 if(base==null)tail.number=m.number+'b';
 renumber(c,base);
}
/** Put the next measure into this one with the given notes. */
export function joinAt(c,i,events){
 const a=c.measures[i],b=c.measures[i+1],base=running(c);
 const wa=a.regions.reduce((s,r)=>s+r.w,0),wb=b.regions.reduce((s,r)=>s+r.w,0),k=wa&&wb?wa/(wa+wb):wa||!wb?1:0;
 const from=new Set(b.events.map(n=>n.id));
 for(const n of events)if(n.u!=null)n.u=from.has(n.id)?k+n.u*(1-k):n.u*k;
 for(const n of c.notes)if(n.measureId===a.id)move(n,p=>({...p,u:clamp(p.u*k)}));
   else if(n.measureId===b.id){move(n,p=>({...p,u:clamp(k+p.u*(1-k))}));n.measureId=a.id}
 const last=a.regions.at(-1),next=b.regions[0];
 if(last&&next&&last.page===next.page&&Math.abs(last.staffTop-next.staffTop)<2*last.staffSpace&&next.x>last.x){
   const y=Math.min(last.y,next.y),end=Math.max(last.y+last.h,next.y+next.h);
   a.regions=[...a.regions.slice(0,-1),{...last,y,h:end-y,w:next.x+next.w-last.x},...b.regions.slice(1)];
 }else a.regions=[...a.regions,...b.regions];
 a.regions=a.regions.map((r,order)=>({...r,order,manual:true}));
 a.events=ordered(events);
 for(const key of right)if(b[key]!=null)a[key]=b[key];
 settled(a);a.routeEdited=true;
 c.measures.splice(i+1,1);renumber(c,base);
}

export const bars={
 split_measure(c,x,{measure,build,id}){
   const i=measure(x.measure),m=c.measures[i],base=running(c);
   sound(c,m);
   if(c.measures.length>=512)fail('512小節までです。');
   if(!m.regions.length)fail('枠のない小節です。insert_measures と replace_measure で直してください。');
   const x0=x.at/1000,parts=m.regions,total=parts.reduce((s,r)=>s+r.w,0);
   let before=0;
   const hit=parts.findIndex(r=>{if((x.page==null||x.page===r.page)&&x0>r.x&&x0<r.x+r.w)return true;before+=r.w;return false});
   if(hit<0)fail('at（ページ幅の1000分率）は小節の枠の内側で指定してください。');
   const cut=parts[hit],w=x0-cut.x,k=(before+w)/total;
   if(Math.min(w,cut.w-w)<.01)fail('分ける位置が枠の端に近すぎます。');
   const known=new Map(m.events.map(n=>[n.id,n])),old=m.events;
   let first,second;
   if(x.first||x.second){
     if(!x.first||!x.second)fail('first と second の両方に音を書いてください。');
     first=build(x.first,known);second=build(x.second,known);
   }else{
     if(old.length===1&&fullRest(old[0],old,m.meter)){first=old;second=restFill(meterLength(m.meter),30,m.meter)}
     else{
       const size=meterLength(m.meter)*6,at=old.findIndex((n,j)=>notePoint(old,j,m.clef).u>=k);
       first=at<0?old:old.slice(0,at);second=at<0?[]:old.slice(at);
       if(lengthOf(first)!==size||lengthOf(second)!==size)fail('分けた音の長さが拍子と合いません。first と second に、それぞれの小節の音を書いてください。');
     }
   }
   cutAt(c,i,{hit,x0,k},first,second,id);
 },
 merge_measures(c,x,{measure,build}){
   const i=measure(x.measure),a=c.measures[i],b=c.measures[i+1],base=running(c);
   if(!b)fail('次の小節がありません。');
   sound(c,a);sound(c,b);
   if(a.repeatEnd||a.endingStop!=null||a.endDynamics?.length||a.barline||b.repeatStart||b.endingStart!=null||b.rehearsal)fail('間に反復線・複縦線・練習番号があります。別の小節として書かれていないか確かめてください。');
   const known=new Map([...a.events,...b.events].map(n=>[n.id,n]));
   const events=x.notes?build(x.notes,known):a.events.concat(b.events);
   if(lengthOf(events)!==meterLength(a.meter)*6)fail('合わせた音の長さが拍子と合いません。notes に、結合した小節の音を書いてください。');
   joinAt(c,i,events);
 },
 delete_measure(c,x,{measure}){
   const i=measure(x.measure),m=c.measures[i],base=running(c);
   if(c.measures.length===1)fail('最後の小節は残してください。');
   sound(c,m);
   if(m.repeatStart||m.repeatEnd||m.endingStart!=null||m.endingStop!=null||m.rehearsal)fail('反復記号か練習番号のある小節です。先に正しい小節へ移してください。');
   const near=c.measures[i-1]??c.measures[i+1];
   for(const a of mine(c,m)){
     delete a.noteId;
     if(m.regions.length&&c.sourceId){
       // The mark was made at this place of the scan. Keep it there.
       const page=onPage(m.regions,a.points?.[0]??a).page,at=p=>{const q=onPage(m.regions,p);return {u:clamp(q.x),v:clamp(q.y)}};
       move(a,p=>({...p,...at(p)}));
       delete a.measureId;delete a.needsTarget;Object.assign(a,{page,sourceId:c.sourceId,layer:'source'});
     }else{a.measureId=near.id;a.needsTarget=true}
   }
   c.measures.splice(i,1);
   if(!i)for(const key of ['xmlLink','returnHash','returnLane','returnIds','recognition','detachedAudit'])if(m[key]!=null)c.measures[0][key]=m[key];
   near.routeEdited=true;renumber(c,base);
 },
 set_frame(c,x,{measure}){
   const i=measure(x.measure),m=c.measures[i],head=restStart(c,i);
   if(m.sampleIndex!=null)fail('練習見本の小節は変えられません。');
   if(!c.sourceId)fail('原譜のない曲です。');
   const r=readFrame(x.frame??{},m.regions.length?m:c.measures[i-1]);
   // Measures of one long rest share the frame.
   const list=head<0?[m]:c.measures.slice(head,head+c.measures[head].restSpan);
   for(const t of list){reframe(c,t,[r]);t.candidates=[]}
 },
 insert_measures(c,x,{measure,build,id}){
   const count=x.count??x.frames?.length??x.notes?.length??1,i=x.after==null?0:measure(x.after)+1;
   if(x.frames&&x.frames.length!==count||x.notes&&x.notes.length!==count)fail('frames と notes は count と同じ数だけ書いてください。');
   if(x.frames&&!c.sourceId)fail('原譜のない曲です。');
   if(restStart(c,i-1)>=0&&(x.frames||x.notes)&&i<restStart(c,i-1)+c.measures[restStart(c,i-1)].restSpan)fail('長休符の途中には音のある小節を入れられません。');
   insertBlank(c,i,count);
   for(let k=0;k<count;k++){
     const m=c.measures[i+k];
     m.id=id('m');for(const n of m.events)n.id=id('n');
     if(x.frames)m.regions=[{...readFrame(x.frames[k],c.measures[i+k-1]?.regions.length?c.measures[i+k-1]:c.measures[i+count]),manual:true}];
     if(x.notes)m.events=build(x.notes[k],new Map());
   }
 },
 set_long_rest(c,x,{measure,id}){
   const at=measure(x.measure),head=restStart(c,at),i=head<0?at:head,m=c.measures[i],old=head<0?1:m.restSpan,count=x.count,base=running(c);
   if(!Number.isInteger(count)||count<1||count>512)fail('count は1〜512です。');
   const group=c.measures.slice(i,i+old);
   if(!group.every(b=>b.events.every(n=>n.r)&&!b.layers))fail('音符のある小節は長休符にできません。先に音を確かめてください。');
   delete m.restSpan;
   if(count<old){
     for(const b of group.slice(count)){
       if(b.repeatEnd||b.repeatStart||b.rehearsal||b.endingStart!=null||b.endingStop!=null)fail('除く小節に反復記号か練習番号があります。');
       for(const a of mine(c,b)){a.measureId=m.id;delete a.noteId;if(!a.points)a.needsTarget=true}
     }
     c.measures.splice(i+count,old-count);
   }else if(count>old){
     if(c.measures.length+count-old>512)fail('512小節を超えます。');
     const last=group.at(-1),extra=Array.from({length:count-old},()=>{
       const b=newMeasure(restFill(meterLength(last.meter),30,last.meter).map(n=>({...n,id:id('n')})),'',last.meter,last.clef,id('m'));
       for(const key of carried)if(last[key]!=null)b[key]=structuredClone(last[key]);
       b.regions=structuredClone(last.regions);return b;
     });
     for(const key of right)if(last[key]!=null){extra.at(-1)[key]=last[key];delete last[key]}
     c.measures.splice(i+old,0,...extra);
     if(base==null)extra.forEach((b,k)=>b.number=last.number+'+'+(k+1));
   }
   if(count>1)m.restSpan=count;
   m.routeEdited=true;renumber(c,base);
 }
};

const middle=r=>r.staffTop+2*r.staffSpace;
/** Systems of the source in reading order: {id,page,row,measures:[position]}. */
export function rowsOf(c){
 const rows=[];
 for(const [i,m] of c.measures.entries())for(const r of m.regions){
   let row=rows.find(t=>t.page===r.page&&Math.abs(t.y-middle(r))<3*r.staffSpace);
   if(!row)rows.push(row={page:r.page,y:middle(r),space:r.staffSpace,top:r.staffTop,measures:[]});
   if(!row.measures.includes(i))row.measures.push(i);
 }
 rows.sort((a,b)=>a.page-b.page||a.y-b.y);
 const seen=new Map();
 for(const row of rows){
   row.row=(seen.get(row.page)??0)+1;seen.set(row.page,row.row);
   row.id='p'+row.page+'r'+row.row;
   const rs=row.measures.flatMap(i=>c.measures[i].regions.filter(r=>r.page===row.page&&Math.abs(middle(r)-row.y)<3*r.staffSpace));
   row.x=Math.min(...rs.map(r=>r.x));row.end=Math.max(...rs.map(r=>r.x+r.w));
   row.from=Math.min(...rs.map(r=>r.y));row.to=Math.max(...rs.map(r=>r.y+r.h));
   row.measures.sort((a,b)=>a-b);
 }
 return rows;
}
/** Measures as printed: one entry for a long rest that shares its frame. */
export function printedFrames(c,row){
 const out=[];
 for(const i of row.measures)for(const r of c.measures[i].regions){
   if(r.page!==row.page||Math.abs(middle(r)-row.y)>=3*r.staffSpace)continue;
   const same=out.find(o=>Math.abs(o.r.x-r.x)<1e-6&&Math.abs(o.r.w-r.w)<1e-6);
   if(same)same.last=i;else out.push({r,first:i,last:i});
 }
 return out;
}
