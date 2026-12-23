// Repair a wrong measure division by hand: join, split, add and remove whole
// measures. The person decides which notes stay. Gaps are filled with rests, and
// ties or slurs that lost an end are taken off instead of blocking the repair.
import {cutAt,joinAt,mine,bars} from './ai-bars.mjs';
import {uid} from './document.mjs';
import {meterLength,restFill,fullRest,spans,sum,tieOK,time} from './model.mjs';
import {groupAt,levels} from './rhythm.mjs';
import {removeSlur} from './connections.mjs';
import {notePoint} from './alignment.mjs';
import {restStart} from './multirest.mjs';
import {reviewAudit} from './rehearsal.mjs';

const fail=text=>{throw Error(text)};
const voices=[1,2,3,4];
export const row=(m,v)=>v===1?m.events:m.layers?.[v]??[];
const put=(m,v,events)=>{if(v===1)m.events=events;else if(events.length)(m.layers??={})[v]=events;else if(m.layers){delete m.layers[v];if(!Object.keys(m.layers).length)delete m.layers}};
const near=(a,b)=>Math.abs(a-b)<1e-6;
const starts=['segno','coda'];

/** Why the division of this measure cannot be changed here, or an empty text. */
export function locked(c,i){
 const m=c.measures[i];
 if(!m)return '小節がありません。';
 if(m.sampleIndex!=null)return '練習見本の小節は変えられません。';
 if(restStart(c,i)>=0)return '長休符の中の小節です。「長休符の小節数」で直してください。';
 if(m.free||m.endClef||m.pattern)return '無拍子・途中の音部記号・小節反復のある小節です。先に解除してください。';
 return '';
}
// Repairing a measure settles where it is, so a proposed frame is taken along.
const takeFrames=m=>{if(!m.regions.length&&m.candidates.length)m.regions=m.candidates.map((r,order)=>({...r,order,manual:true}))};
const guard=(c,i)=>{const why=locked(c,i);if(why)fail('第 '+(i+1)+' 小節　'+why)};
/** Every member of a tuplet stays or goes together. */
export function group(events,k){
 if(!levels(events[k]).length)return [k,k];
 if(events[k].tri)return [k-events[k].tri+1,k-events[k].tri+3];
 const g=groupAt(events,k,0);
 return g?[g.a,g.z]:[k,k];
}
/** The notes of several measures side by side, with a suggestion of what to keep. */
export function joinPlan(c,first,last){
 const items=[],size=meterLength(c.measures[first].meter);
 for(let i=first;i<=last;i++)for(const v of voices)for(const [k,n] of row(c.measures[i],v).entries())
   if(!n.slot)items.push({n,v,i,k,full:v===1&&!!fullRest(n,row(c.measures[i],v),c.measures[i].meter)});
 const length=keep=>Object.fromEntries(voices.map(v=>[v,items.filter(x=>x.v===v&&keep.has(x.n.id)).reduce((s,x)=>s+time(x.n),0)]).filter(([v,s])=>+v===1||s));
 const over=keep=>Object.values(length(keep)).some(s=>s>size+1e-6);
 const only=f=>new Set(items.filter(f).map(x=>x.n.id));
 const all=only(()=>true),sounding=only(x=>!x.full),notes=only(x=>!x.n.r||levels(x.n).length);
 const presets={all:sounding.size?sounding:all,first:only(x=>x.i===first),last:only(x=>x.i===last)};
 const guess=!over(presets.all)?'all':!over(notes)&&notes.size?'notes':'first';
 if(notes.size&&notes.size<sounding.size)presets.notes=notes;
 return {items,size,length,over,presets,guess};
}
// The findings of a reading follow its measures. None left means none open.
function keepFindings(audit,gone){
 if(!audit)return;
 for(const g of audit.groups)g.ids=g.ids.filter(id=>!gone(id));
 audit.groups=audit.groups.filter(g=>g.ids.length);
 audit.seen=audit.seen.filter(id=>!gone(id));
 audit.unverified=!!(audit.global.length||audit.groups.length);
}
// Slurs are looked up over the whole voice, before any note is taken away.
function dropSlurs(c,gone){
 for(const v of voices){
   const rows=c.measures.map(m=>row(m,v)),all=rows.flat();
   if(!all.some(n=>gone.has(n.id)&&(n.slur||n.chord?.some(t=>t.slur))))continue;
   for(const [a,b,kind,from=0,id=1,to=0] of spans(rows)){
     if(kind!=='slur'||!gone.has(all[a].id)&&!gone.has(all[b].id))continue;
     const x=from?all[a].chord[from-1]:all[a],y=to?all[b].chord[to-1]:all[b];
     removeSlur(x,y,id);
   }
 }
}
function mendTies(c){
 for(const v of voices){
   const all=c.measures.map(m=>row(m,v)).flat();
   all.forEach((n,k)=>{
     if(n.tie&&!tieOK(n,all[k+1]))delete n.tie;
     for(const t of n.chord??[])if(t.tie&&!tieOK(n,all[k+1],t))delete t.tie;
   });
 }
}
const rests=(length,meter,offset=0)=>length>1e-6?restFill(length,30,offset||length<meterLength(meter)-1e-6?meter:undefined,offset).map(n=>({...n,id:uid('n')})):[];
// One rest for an empty measure, whatever its metre.
const empty=meter=>{const d=meterLength(meter);return [{id:uid('n'),p:30,d,r:true,a:0,art:'',dyn:'',finger:''}]};
function filled(events,meter,lead=false){
 if(!events.length)return empty(meter);
 const size=meterLength(meter),used=sum(events);
 if(used>size+1e-6)fail('音の長さが 1 小節の拍数を超えています。残す音を減らしてください。');
 if(near(used,size))return events;
 return lead?[...rests(size-used,meter),...events]:[...events,...rests(size-used,meter,used)];
}
/** Join measures first..last. keep holds the ids of the notes that stay. */
export function joinBars(c,first,last,keep){
 if(!(last>first)||last>=c.measures.length)fail('まとめる小節を2つ以上選んでください。');
 for(let i=first;i<=last;i++)guard(c,i);
 const list=c.measures.slice(first,last+1),head=list[0],meter=head.meter;
 if(list.some(m=>m.meter!==meter))fail('拍子の違う小節が含まれています。先に拍子をそろえてください。');
 const same=k=>JSON.stringify(list.map(m=>m[k]||0))===JSON.stringify(list.map(()=>head[k]||0));
 if(!['fifths','atonal','clef','cLine','clefShift','staffKind'].every(same))fail('途中で調号か音部記号が変わっています。先にそろえてください。');
 // The sound or the fingering of the later notes would change without a word.
 if(!['chromatic','diatonic','staffLines','tuning'].every(same))fail('途中で移調・譜表・調弦の指定が変わっています。先にそろえてください。');
 list.forEach(takeFrames);
 const chosen=new Map(),gone=new Set();
 for(const v of voices){
   const all=list.flatMap(m=>row(m,v).filter(n=>!n.slot)),kept=all.filter(n=>keep.has(n.id));
   for(const m of list)for(const [k,n] of row(m,v).entries()){
     if(!keep.has(n.id)){gone.add(n.id);continue}
     const [a,z]=group(row(m,v),k);
     if(row(m,v).slice(a,z+1).some(t=>!keep.has(t.id)))fail('連符の一部だけは残せません。連符ごと選んでください。');
   }
   chosen.set(v,kept);
 }
 dropSlurs(c,gone);
 const signs=Object.assign({},...list.map(m=>m.signs)),jump=list.findLast(m=>m.jumpMode)?.jumpMode,request=[...new Set(list.map(m=>m.request).filter(Boolean))].join(' ／ ').slice(0,500);
 const start=list.find(m=>m.repeatStart),ending=list.find(m=>m.endingStart!=null)?.endingStart,rehearsal=list.find(m=>m.rehearsal)?.rehearsal;
 const audit=reviewAudit(c),ids=new Set(list.map(m=>m.id));
 const main=filled(chosen.get(1),meter);
 for(const n of main)delete n.beam;
 for(let k=first;k<last;k++)joinAt(c,first,k===last-1?main:c.measures[first].events.concat(c.measures[first+1].events));
 for(const v of [2,3,4])put(head,v,chosen.get(v).length?filled(chosen.get(v),meter):[]);
 if(head.layers)head.voicesEdited=true;
 if(Object.keys(signs).length)head.signs=signs;
 if(jump)head.jumpMode=jump;
 if(request)head.request=request;
 if(start)head.repeatStart=true;
 if(ending!=null)head.endingStart=ending;
 if(rehearsal)head.rehearsal=rehearsal;
 // A finding on any part is still open for the whole.
 for(const g of audit?.groups??[]){
   const open=g.ids.some(id=>ids.has(id)&&!audit.seen.includes(id));
   if(open&&!g.ids.includes(head.id))g.ids.push(head.id);
 }
 keepFindings(audit,id=>ids.has(id)&&id!==head.id);
 mendTies(c);
 return head;
}
/** Where the cut falls in the measure, as a share of its width. */
export function cutShare(m,k){
 const e=m.events;
 if(k<=0)return .5;
 if(k>=e.length)return .5;
 const a=notePoint(e,k-1,m.clef).u,b=notePoint(e,k,m.clef).u;
 return Math.min(.95,Math.max(.05,a+(b-a)*(m.events[k].u!=null?.75:.5)));
}
export const splitPoints=m=>Array.from({length:m.events.length+1},(_,k)=>k).filter(k=>k===m.events.length||group(m.events,k)[0]===k);
/** Split before note k. share moves the cut on the source without moving notes.
 * lead puts the added rests in front of the notes, for each half. Without fill
 * the halves stay short, for a bar that a repeat sign divides. */
export function splitBar(c,i,k,{share,lead=[false,false],regions=true,fill=true}={}){
 guard(c,i);
 if(c.measures.length>=512)fail('512小節までです。');
 const m=c.measures[i],meter=m.meter;
 if(regions)takeFrames(m);
 if(!splitPoints(m).includes(k))fail('連符の途中では分けられません。');
 const at=sum(m.events.slice(0,k)),halves=new Map();
 for(const v of [2,3,4]){
   const events=row(m,v);if(!events.length)continue;
   let pos=0,j=0;
   while(j<events.length&&pos<at-1e-6)pos+=time(events[j++]);
   if(!near(pos,at)||j<events.length&&group(events,j)[0]!==j)fail('声部'+v+'の音が区切りをまたいでいます。先に声部'+v+'の音を分けてください。');
   halves.set(v,[events.slice(0,j),events.slice(j)]);
 }
 const whole=m.events.length===1&&fullRest(m.events[0],m.events,meter);
 if(!fill&&(!k||k>=m.events.length))fail('短い小節のまま分けるには、前後の両方に音か休符が必要です。');
 const full=(events,first)=>fill?filled(events,meter,lead[first?0:1]):events;
 const left=whole?m.events:full(m.events.slice(0,k),true),right=whole?empty(meter):full(m.events.slice(k),false);
 for(const n of [...left,...right])delete n.beam;
 const signs=m.signs,jump=m.jumpMode;
 const p=Math.min(.98,Math.max(.02,share??cutShare(m,k)));
 if(m.regions.length&&regions){
   const total=m.regions.reduce((s,r)=>s+r.w,0);
   let rest=p*total,hit=0;
   while(hit<m.regions.length-1&&rest>m.regions[hit].w)rest-=m.regions[hit++].w;
   const r=m.regions[hit],w=Math.min(r.w-.01,Math.max(.01,rest));
   if(r.w<.021)fail('枠が狭すぎて分けられません。先に原譜の枠を直してください。');
   cutAt(c,i,{hit,x0:r.x+w,k:p},left,right,uid);
 }else if(m.regions.length){
   // The frame stays with the first half. The caller links the rest.
   const old=m.regions;m.regions=[];cutAt(c,i,{k:p},left,right,uid);m.regions=old;
 }else cutAt(c,i,{k:p},left,right,uid);
 const tail=c.measures[i+1];
 for(const [v,[a,b]] of halves){put(m,v,a.length?full(a,true):[]);put(tail,v,b.length?full(b,false):[])}
 if(!fill)for(const part of [m,tail]){part.pickup=Math.round(sum(part.events)*24)/4;part.implicit=true}
 if(halves.size)m.voicesEdited=tail.voicesEdited=true;
 if(signs){
   delete m.signs;delete m.jumpMode;
   for(const [key,value] of Object.entries(signs)){const to=starts.includes(key)?m:tail;(to.signs??={})[key]=value}
   if(jump)tail.jumpMode=jump;
 }
 mendTies(c);
 return tail;
}
/** Remove measures. Writing on them stays on the page of the source. */
export function removeBars(c,first,last){
 if(last-first+1>=c.measures.length)fail('最後の小節は残してください。');
 for(let i=first;i<=last;i++)guard(c,i);
 const gone=new Set(c.measures.slice(first,last+1).flatMap(m=>voices.flatMap(v=>row(m,v).map(n=>n.id))));
 dropSlurs(c,gone);
 const audit=reviewAudit(c),ids=new Set(c.measures.slice(first,last+1).map(m=>m.id));
 for(let i=last;i>=first;i--){
   const m=c.measures[i];
   if(m.signs)fail('第 '+(i+1)+' 小節に演奏順の記号があります。先に正しい小節へ移してください。');
   bars.delete_measure(c,{measure:i},{measure:()=>i});
 }
 keepFindings(audit,id=>ids.has(id));
 mendTies(c);
}
/** The number of measures of a printed long rest. One turns it into a plain rest. */
export function setRest(c,i,count){
 bars.set_long_rest(c,{measure:i,count},{measure:()=>i,id:uid});
}
export {mine};
