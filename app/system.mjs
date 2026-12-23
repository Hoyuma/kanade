import {arrange,sign,signBox,noteSigns,drawSigns} from './stacking.mjs';
import {slides} from './slides.mjs';
import {lineIn,lineOut} from './octaves.mjs';
import {changedStaff,staffTimes} from './inline.mjs';
import {baseLine,sameClef} from './clefs.mjs';
import {pitchSign} from './score.mjs';
import {crossHead,drumNames} from './drums.mjs';
import {add,length} from './rhythm.mjs';
import {notePoint,spaced,timeAxis,inRow,storedU} from './alignment.mjs';
import {labels} from './route.mjs';
import {patternNumber} from './simile.mjs';
import {dots,beamAt,beamLevels} from './rhythm.mjs';
import {metricBeams} from './beaming.mjs';
import paths from './glyphs.mjs';
import {name,esc} from './score.mjs';
import {time,sum,spans,keyAlter,baseDuration,fullRest} from './model.mjs';
const glyph=(k,x,y,s)=>'<path transform="translate('+x+' '+y+') scale('+s+' -'+s+')" d="'+paths[k]+'"/>';
const path=(d,size=1)=>'<path d="'+d+'" stroke="currentColor" stroke-width="'+size+'" fill="none"/>';
const text=(x,y,size,label,extra='')=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" '+extra+'>'+esc(label)+'</text>';
const dot=(x,y,r)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'"/>';
const head=(x,y,open=false)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="5.8" ry="3.85" transform="rotate(-20 '+x+' '+y+')" stroke="currentColor" stroke-width="1.65" fill="'+(open?'#fffefb':'currentColor')+'"/>';
const flags=d=>d<=1?1+Math.log2(1/d):0;
const stemHeight=d=>33+Math.max(0,flags(d)-2)*6;
const meterSize=m=>Math.max(23,m.split('/')[0].length*13+4);
// Simultaneous starts share one column. Deep tuplets must not divide the
// width of a single printed note into hundreds of subpixel positions.
function columns(rows,force){
 const percussion=rows.some(row=>row.some(n=>n.drum!=null));
 if(!force&&!percussion&&!rows.some(row=>row.some(n=>n.graces))&&(!rows.some(row=>row.some(n=>n.ratio))||rows.some(row=>row.some(n=>n.u!=null))))return;
 const times=new Map(),notes=new Map(),hits=new Map();
 for(const [voice,row] of rows.entries()){
   let pos=[0,1];
   for(const n of row){
     const key=pos.join('/');
     if(n.drum!=null){
       if(!hits.has(key))hits.set(key,[]);
       for(const t of [n,...n.chord??[]])hits.get(key).push({t,voice});
     }
     times.set(key,pos[0]/pos[1]);notes.set(n,key);pos=add(pos,length(n));
   }
 }
 const sorted=[...times].sort((a,b)=>a[1]-b[1]);
 const xs=new Map(sorted.map(([key],i)=>[key,(i+.5)/sorted.length]));
 const drums=new Map();
 let depth=0;
 for(const [key,stack] of hits){
   depth=Math.max(depth,stack.length);
   stack.forEach(({t,voice},i)=>drums.set(t,{offset:(i-(stack.length-1)/2)*16,row:i,voice,u:xs.get(key)}));
 }
 return {count:xs.size,x:n=>xs.get(notes.get(n)),drums,depth};
}
export function layout(c,ids,cols,options={}){
 const bars=[],notes=[],baseIndex=options.baseIndex??c.bars.slice(0,ids[0]).reduce((s,b)=>s+b.length,0);
 const changes=new Map(),ends=new Map(),timelines=new Map();
 for(const i of new Set(ids.flatMap(i=>i?[i-1,i]:[i]))){
   let staff=c.measures?.[i],width=0;
   const timeline=staffTimes(staff,c.bars[i]);
   if(!timeline)continue;
   timelines.set(i,timeline);
   for(const {owner,notes} of timeline.cells){
     let space=0,cancel=0;
     if(owner){
       const {clef,fifths,meter}=owner.inline;
       cancel=fifths===0?staff?.fifths??0:0;
       space=(clef?36:0)+(meter?meterSize(meter):0)+13*Math.abs(fifths||cancel)+12;
       staff=changedStaff(staff,owner.inline);width+=space;
     }
     if(width)for(const n of notes)changes.set(n,{staff,width,space:n===owner?space:0,cancel});
   }
   if(width)ends.set(i,{staff,width});
 }
 const pad=(options.margin??0)*10;
 const linked=ids.map(i=>c.measures?.[i]).filter(m=>m?.tuning||m?.staffKind==='TAB');
 const extraAbove=Math.max(0,...linked.map(m=>m.staffKind==='TAB'?(m.tuning?.length??6)-6:0))*10;
 const extraBelow=Math.max(0,...linked.map(m=>m.staffKind==='TAB'?0:m.tuning.length));
 const line=99+pad+extraAbove;
 let drumRows=0;
 let x=3,offset=baseIndex;
 ids.forEach((i,idx)=>{
 const f=c.clefs[i],head=!idx&&options.prefix!==false;
 const preceding=ends.get(i-1)?.staff??c.measures?.[i-1];
 const priorStaff=preceding?.endClef?changedStaff(preceding,{clef:preceding.endClef}):preceding;
 const clef=head||(!!i&&(f!==(priorStaff?.clef??c.clefs[i-1])||!sameClef(c.measures?.[i],priorStaff)));
 const meter=c.measures?.[i]?.timeSymbol!==priorStaff?.timeSymbol||!!c.measures?.[i]?.free||!!priorStaff?.free||(head&&options.prefixTime!==false&&(!i||options.prefix))||(!!i&&c.meters[i]!== (priorStaff?.meter??c.meters[i-1]));
 const fifths=c.measures?.[i]?.fifths??0,prior=priorStaff?.fifths??0;
 const signature=clef||(i&&prior!==fifths)?fifths:0;
 const cancel=i&&prior!==fifths&&prior!==0&&fifths===0?prior:0;
 const prefix=(clef?36:0)+(c.measures?.[i]?.free?76:meter?meterSize(c.meters[i]):0)+(signature||cancel?Math.abs(signature||cancel)*13+5:0)+(c.measures?.[i]?.repeatStart?15:0),b=c.bars[i],base=baseLine(c.measures?.[i],f);
 const rows=[b,...[2,3,4].map(k=>c.measures?.[i]?.layers?.[k]??[])];
 const anchored=spaced(b).some(n=>n.u!=null);
 const timeline=timelines.get(i),multiple=timeline&&rows.slice(1).some(row=>row.length);
 const positions=options.sourceWidths?.has(i)||anchored&&ends.has(i)&&!multiple?null:columns(rows,multiple||!anchored&&rows.slice(1).some(row=>row.length));
 const events=positions?rows.flat():b;
 const drumWidth=positions?.depth?Math.max(88,positions.depth*16+10):0;
 if(drumWidth)drumRows=Math.max(drumRows,positions.depth);
 const natural=Math.max(182,(positions?.count??b.length)*Math.max(drumWidth,events.some(n=>n.grace)?58:events.some(n=>n.a)?38:30,...events.map(n=>Math.max(24+5*(dots(n.d)||0),n.chord?28+11*Math.min(3,[n,...n.chord].filter(t=>t.a).length):0,n.graces?44+n.graces.length*44:0)))+16);
 const regions=c.measures?.[i]?.regions;
 const measured=regions?.length&&regions.every(r=>r.pageRatio)?regions.reduce((w,r)=>w+10*r.w*r.pageRatio/r.staffSpace,0):0;
 // The bitmap and its overlay share the same staff-space units. Natural
 // spacing limits apply only to engraving, never to a scanned measure.
 const sourceWidth=options.sourceWidths?.get(i);
 const format=c.measures?.[i]?.format;
 if(sourceWidth==null)x+=format?.horizontal??0;
 const extra=sourceWidth?0:ends.get(i)?.width??0;
 const width=sourceWidth??extra+Math.max(100,(measured?Math.max(natural,Math.min(460,measured)):natural)*(format?.scale??100)/100);
 const left=x+prefix,step=width/(positions?.count??b.length);
 const bar={positions,free:c.measures?.[i]?.free,signatureMeter:c.meters[i],restSpan:options.printed?.folds.get(i),x,left,i,id:c.measures?.[i].id,w:width+prefix+(c.measures?.[i]?.endClef?42:0),width,clef,f,meter,step,base,signature,cancel,natural};
 if(timeline){
   bar.timeline=timeline;bar.changes=changes;
   if(positions&&multiple){
     const u=positions.x;
     positions.x=n=>((width-extra)*u(n)+(changes.get(n)?.width??0))/width;
   }
 }
 if(options.sourceParts?.has(i))bar.parts=options.sourceParts.get(i);
 bars.push(bar);
 b.forEach((n,j)=>{
 const change=changes.get(n),noteBase=change?baseLine(change.staff):base;
 const point=positions?{u:positions.x(n),v:n.r?2:4-(n.p-noteBase)/2,estimated:true}:notePoint(b,j,f,noteBase),level=8-2*point.v;
 if(!positions&&!anchored&&Object.keys(c.measures?.[i]?.layers??{}).length)point.u=timeAxis(b)(sum(b.slice(0,j)));
 if(extra&&!anchored&&!multiple)point.u=((width-extra)*(j+.5)/b.length+(change?.width??0))/width;
 const [nx,ny]=inRow(bar,line,point);
 notes.push({change,noteBase,x:nx+(positions?.drums.get(n)?.offset??0),y:ny,level,n,i,j,step,k:offset+j,bar,whole:fullRest(n,b,c.meters[i]),estimated:point.estimated});
 });
 const row=notes.slice(-b.length);
 row.forEach((p,j)=>{
 p.hitStart=j?(p.x+row[j-1].x)/2:left;
 p.hitEnd=j<row.length-1?(p.x+row[j+1].x)/2:left+width;
 });
 const next=ids[idx+1]??i+1;
 for(let m=i;m<next;m++)offset+=c.measures?.[m]?.events?.length??c.bars[m].length;
 x+=bar.w;
 });
 const g={line,bars,notes,end:x,w:x+4+Math.max(0,cols-ids.length)*182};
 // Measure the finished engraving, then open exactly the room it needs.
 const {top,bottom}=arrange(c,g,laneList(c,g,true),drawing(g));
 const header=ids.some(i=>{const m=c.measures?.[i];return m&&(m.endingStart||m.endingStop!=null||m.signs||m.pattern||m.format?.caption)})||openEnding(c,ids[0])?42:25;
 const shift=Math.max(0,header+pad-top);
 g.line+=shift;for(const p of notes)p.y+=shift;
 const below=bottom+shift;
 g.tabTop=Math.max(g.line+72+pad,below+12);
 // TAB-only measures have no pitched stems. Give each affected voice
 // its own compact rhythm staff below the fret numbers.
 g.fanRows={};
 let rowY=Math.max(g.line+53+pad,below+8);
 if(linked.some(m=>m.staffKind==='TAB'))for(const voice of [1,2,3,4]){
   let depth=0;
   for(const m of linked)if(m.staffKind==='TAB'){
     for(const n of (voice===1?m.events:m.layers?.[voice])??[])if(n.fan)depth=Math.max(depth,2,beamLevels(n));
   }
   if(depth){g.fanRows[voice]=rowY;rowY+=10+depth*5}
 }
 g.labelTop=extraBelow?Math.max(rowY,g.tabTop+20+extraBelow*12):rowY;
 g.h=g.labelTop+(drumRows?drumRows*14+3:0);
 return g;
}
function openEnding(c,first){
 for(let i=first-1;i>=0;i--){
   const m=c.measures?.[i];
   if(m?.endingStop)return;
   if(m?.endingStart)return m.endingStart;
 }
}
const voiceColors=['','currentColor','#007d70','#bd5a22','#8353aa'];
// One list per voice with stems, beams and accidentals already decided.
function laneList(c,g,every){
 const lanes=[{voice:1,points:g.notes,events:c.bars.flat()}];
 for(const p of g.notes)delete p.beam;
 if(every)for(const voice of [2,3,4]){
   const rows=g.bars.map(b=>c.measures?.[b.i]?.layers?.[voice]);
   if(!rows.some(Boolean))continue;
   const points=[];
   for(const [q,bar] of g.bars.entries()){
     const events=rows[q]??[],m=c.measures[bar.i],axis=bar.positions?null:timeAxis(c.bars[bar.i]);
     let offset=0;
     for(const [j,n] of events.entries()){
       const change=bar.changes?.get(n),level=n.r?4:n.p-(change?baseLine(change.staff):bar.base);
       const x=bar.left+bar.width*(bar.positions?.x(n)??axis(offset))+(bar.positions?.drums.get(n)?.offset??0);
       points.push({bar,n,level,x,y:g.line-level*5,i:bar.i,k:j,j,change,step:bar.width/events.length,whole:fullRest(n,events,m.meter)});
       offset+=time(n);
     }
   }
   const lanesAll=c.measures.map(m=>m.layers?.[voice]??[]);
   lanes.push({voice,points,events:lanesAll.flat(),rows:lanesAll});
 }
 for(const lane of lanes){
   lane.links=spans(lane.rows??c.bars);
   const perBar=new Map();
   for(const p of lane.points){if(!perBar.has(p.i))perBar.set(p.i,[]);perBar.get(p.i).push(p)}
   lane.beams=new Map();
   for(const [i,points] of perBar){
     const m=c.measures?.[i],bar=points[0].bar;
     const found=beams(points);
     lane.beams.set(i,m?.staffKind==='TAB'?'':found.s);
     let prev,key;
     for(const p of points){
       const current=bar.timeline?.notes.get(p.n)?.key;
       if(!prev||current!==key){key=current;prev=keySigns(key?.inline.fifths??m?.fifths??0)}
       const strings=drawFrets(p,m,g,false);
       p.tab=strings&&m.staffKind==='TAB'?m.tuning?.length??6:0;
       p.beam=p.tab?undefined:found.groups.get(p.k);
       if(!p.n.r&&!p.tab)p.signs=noteSigns(p.n,p.level,p.accidentals??prev,bar.positions?.drums.has(p.n));
       stem(p,g.line);
     }
   }
 }
 return lanes;
}
const extent=p=>{const ps=[p.n,...p.n.chord??[]].map(t=>t.p-p.n.p);return [Math.min(...ps),Math.max(...ps)]};
function stem(p,line,beam=p.beam){
 const {n,x,y,level}=p,[lo,hi]=extent(p);
 p.sgn=beam?.sgn??(n.stem?n.stem==='up'?1:-1:level+(lo+hi)/2<4?1:-1);
 p.tx=x+5.25*p.sgn;
 const tip=(p.sgn>0?y-hi*5:y-lo*5)-stemHeight(baseDuration(n.d))*p.sgn;
 // A stem on ledger lines reaches the middle line.
 p.ty=beam?.ty??(p.sgn>0?Math.min(tip,line-20):Math.max(tip,line-20));
 p.stemDirection=p.sgn;
}
// Octave lines, trill extensions and gradual tempo changes above the notes.
const drawing=g=>({lines:lane=>[...trillLines(g,lane),...octaveLines(g,lane),...(lane.voice===1?curveLines(g,lane):[])],hairpins:lane=>hairpinLines(g,lane)});
export function locate(g,x,y){
 const b=g.bars.find(b=>x>=b.x&&x<=b.x+b.w);
 if(!b||x>b.left+b.width+1e-8)return null;
 const selected=g.notes.find(n=>n.i===b.i&&x<=n.hitEnd);
 return {at:b.i,x:(x-b.x)/b.w,musicX:storedU(b,x),y:y-g.line,j:selected?.j??0,
 p:Math.max(7,Math.min(56,(selected?.noteBase??b.base)+Math.round((g.line-y)/5)))}
}
export function ensembleNote(pos,line,prev,active,beam){
 pos.signs=pos.n.r?[]:noteSigns(pos.n,pos.level,prev);
 stem(pos,line,beam);pos.beam={...beam};
 const lane={voice:1,points:[pos],events:[],links:[]};
 arrange({}, {line,bars:[pos.bar]},[lane]);
 return note(pos,line,active)+lane.extra;
}
function note(pos,line,active,accent='#4a3cc0'){
 const {n,x,y,level:l,step,sgn,tx,ty,beam,tab}=pos;
 let s=active?'<rect x="'+(x-step*.46)+'" y="'+(line-54)+'" width="'+step*.92+'" height="68" rx="4" fill="'+accent+'1f"/>':'';
 s+='<g class="'+(tab?'tab-expression':'event')+'"'+(active?' color="'+accent+'"':'')+'>';
 if(n.slot)return s+text(x,line-17,13,'未入力','text-anchor="middle"')+'</g>';
 const d=pos.whole?8:baseDuration(n.d);
 if(n.r){
 if(d>=16)s+='<rect x="'+(x-3)+'" y="'+(line-30)+'" width="6" height="'+(d===32?20:10)+'"/>';
 else if(d<=1){
   const count=flags(d),top=line-25-(count-1)*3;
   s+=path('M'+(x+5)+' '+top+'l'+(-5-count*2)+' '+(14+(count-1)*6),1.6);
   for(let k=0;k<count;k++){
     const u=x+4-k*2,v=top+1+k*6;
     s+='<g class="rest-flag">'+dot(u-6,v,2.7)+path('M'+(u-6)+' '+(v+2)+'q5 1 7 -3',1.5)+'</g>';
   }
 }else s+=d<4?glyph('rest',x-6,line,.04):'<rect x="'+(x-6)+'" y="'+(line-(d===8?30:24))+'" width="12" height="4"/>';
 }else{
 if(!tab){
 if(n.parenthesized)s+=text(x-11,y+5,16,'(')+text(x+7,y+5,16,')');
 if(n.arpeggio)s+=text(x-27,y,20,'≀');
 if(n.drum!=null)s+='<title>'+esc(drumNames[n.drum])+'</title>';
 s+=drawSigns(pos.signs??[],x,line);
 for(let a=10;a<=l;a+=2)s+=path('M'+(x-10)+' '+(line-a*5)+'h20');
 for(let a=-2;a>=l;a-=2)s+=path('M'+(x-10)+' '+(line-a*5)+'h20');
 if(n.graces){
   let before=n.graces.filter(g=>!g.after).length,after=0;
   for(const g of n.graces){
     const gx=g.after?x+22+22*after++:x-22*before--,gy=y-5*(g.p-n.p);
     s+='<g data-grace="'+(g.after?'after':'before')+'" transform="translate('+gx+' '+gy+') scale(.64)">';
     const lines=g.p-n.p+l;
     for(let j=10;j<=lines;j+=2)s+=path('M-9 '+((lines-j)*5/.64)+'h18');
     for(let j=-2;j>=lines;j-=2)s+=path('M-9 '+((lines-j)*5/.64)+'h18');
     s+=text(-10,5,16,pitchSign(g.a))+head(0,0)+path('M5 0v-30'+(g.long?'':'M-3 -8l17 -16'),1.8);
     for(let i=0;i<({eighth:1,'16th':2,'32nd':3})[g.type];i++)s+=path('M5 '+(-30+7*i)+'q14 7 7 18',1.8);
     s+='</g>';
   }
 }
 if(n.grace){
 const gx=n.afterGrace?x+15:x-(n.a?26:16),gy=y-5*n.grace;
 s+='<g transform="translate('+gx+' '+gy+') scale(.63)">'+head(0,0)+path('M5 0v-30q14 7 7 18'+(n.longGrace?'':'M-3 -8l17 -16')+(n.graceType==='16th'||n.graceType==='32nd'?'M5 -23q14 7 7 18':'')+(n.graceType==='32nd'?'M5 -16q14 7 7 18':''),1.8)+'</g>';
 }
 if(n.mirror)s+='<g transform="translate('+(10.5*sgn)+' 0)">';
 if(n.head==='diamond')s+=path('M'+(x-6)+' '+y+'l6 -5 6 5-6 5Z',1.5);
 else if(n.head==='cross'||!n.head&&crossHead(n.drum))s+=path('M'+(x-5)+' '+(y-5)+'l10 10m0 -10l-10 10',2);
 else if(n.head==='slash')s+=path('M'+(x-5)+' '+(y+6)+'l10 -12',3);
 else s+=head(x,y,n.d>=4);
 if(n.mirror)s+='</g>';
 if(d>=16)s+=path('M'+(x-8)+' '+(y-6)+'v12m16 -12v'+(d===32?32:12),2);
 for(const t of n.chord??[]){
   const drums=pos.bar.positions?.drums;
   const level=l+t.p-n.p,cy=line-level*5,cx=drums?.has(t)?x+drums.get(t).offset-drums.get(n).offset:Math.abs(t.p-n.p)<=1?x+10*sgn:x;
   if(t.drum!=null)s+='<title>'+esc(drumNames[t.drum])+'</title>';
   for(let a=10;a<=level;a+=2)s+=path('M'+(cx-10)+' '+(line-a*5)+'h20');
   for(let a=-2;a>=level;a-=2)s+=path('M'+(cx-10)+' '+(line-a*5)+'h20');
   if(t.cue||n.cue)s+='<g data-cue="member" transform="translate('+cx+' '+cy+') scale(.68) translate('+(-cx)+' '+(-cy)+')"><title>キュー</title>';
   s+=crossHead(t.drum)?path('M'+(cx-5)+' '+(cy-5)+'l10 10m0 -10l-10 10',2):head(cx,cy,n.d>=4);
   if(t.cue||n.cue)s+='</g>';
   if(n.d<8)s+=path('M'+tx+' '+cy+'V'+ty,1.3);
 }
 if(n.d<8)s+=path('M'+tx+' '+y+'V'+ty,1.3);
 if(d<=1&&!beam){
   const count=flags(d),name='flag'+Math.min(4,count)+(sgn>0?'Up':'Down');
   s+=sign(name,tx-.6,ty,1,'class="flag" data-flags="'+count+'"');
   for(let k=4;k<count;k++)s+=sign('flag1'+(sgn>0?'Up':'Down'),tx-.6,ty-(k-3)*7*sgn);
 }
 if(!n.pair)for(let k=0;k<n.tremolo;k++)s+=path('M'+(tx-6)+' '+(y-(12+5*k)*sgn)+'l12 -4',2.5);
 if(n.roll)s+='<g class="buzz-roll">'+path('M'+(tx-6)+' '+(y-16*sgn-4)+'h12l-12 8h12',2.3)+'</g>';
 }
 }
 if(n.bracket)s+=path('M'+(x-10)+' '+(y-15)+'h-5v30h5',1.6);
 if(!pos.whole)for(let z=0;z<dots(n.d);z++)s+='<g class="augmentation">'+dot(x+11+5*z,tab?line+8:(n.r?line-20:y)-(l%2?0:4),1.75)+'</g>';
 return s+(pos.marks??'')+'</g>';
}
function fanPaths(fan,depth,left,right,ty,sgn,tab=false){
 let s='<g data-fan="'+fan+'"><title>'+(fan==='accel'?'加速':'減速')+'連桁</title>';
 for(let level=0;level<depth;level++){
   const y=ty+sgn*level*(tab?5:7);
   s+=path('M'+left+' '+(fan==='rit'?y:ty)+'L'+right+' '+(fan==='rit'?ty:y),tab?3:4.6);
 }
 return s+'</g>';
}
function tabFans(points,ty){
 if(ty==null)return '';
 let s='';
 for(let i=0;i<points.length;i++){
   const p=points[i];
   if(!p.n.fan)continue;
   const depth=Math.max(2,beamLevels(p.n));
   let end=i+1;
   while(points[end]?.i===p.i&&points[end].n.beam==='continue')end++;
   if(points[end]?.i!==p.i||points[end].n.beam!=='end')continue;
   s+=fanPaths(p.n.fan,depth,p.x,points[end].x,ty,1,true);
   for(;i<=end;i++)s+=path('M'+points[i].x+' '+ty+'v'+(5+depth*5),1.3);
   i--;
 }
 return s;
}
function beams(notes){
 const groups=new Map();let s='';
 // Project automatic beams without changing manually edited events.
 const projected=[];
 for(let i=0;i<notes.length;){
   let end=i+1;
   while(end<notes.length&&notes[end].i===notes[i].i)end++;
   const points=notes.slice(i,end);
   const plan=points[0].bar.free?[]:metricBeams(points.map(p=>p.n),notes[i].bar.signatureMeter??'4/4',undefined,true,points[0].bar.timeline);
   points.forEach((p,j)=>projected.push(plan[j]&&!p.n.beam?{...p,source:p,n:{...p.n,beam:plan[j]}}:p));
   i=end;
 }
 notes=projected;
 for(let q=0;q<notes.length;q++){
 const t=notes[q],other=notes[q+1];
 if(t.n.pair==='start'&&other?.n.pair==='stop'&&other.i===t.i){
   const explicit=t.n.stem??other.n.stem;
   const sgn=explicit?explicit==='up'?1:-1:t.level+other.level<8?1:-1,tip=p=>p.y-5*extent(p)[sgn>0?1:0];
   const y=(sgn>0?Math.min:Math.max)(tip(t),tip(other))-sgn*31;
   const left=t.x+sgn*5.25+2,right=other.x+sgn*5.25-2;
   s+='<g class="between-tremolo">';
   for(let mark=0;mark<t.n.tremolo;mark++)s+=path('M'+left+' '+(y+sgn*(3+mark*5))+'H'+right,3.2);
   s+='</g>';
   const pair={sgn,ty:y,first:t.source??t,last:other.source??other,pair:true};
   for(const p of [t,other])groups.set(p.k,pair);
   q++;continue;
 }
 if(t.n.beam!=='begin')continue;
 let end=q+1;while(notes[end]?.i===t.i&&notes[end].n.beam==='continue')end++;
 if(notes[end]?.i!==t.i||notes[end].n.beam!=='end')continue;
 end++;
 const group=notes.slice(q,end);
 if(group.some(p=>!beamLevels(p.n)||p.n.pair))continue;
 const stems=new Set(group.map(p=>p.n.stem).filter(Boolean));
 if(stems.size>1)continue;
 const sgn=stems.size?stems.has('up')?1:-1:group.reduce((v,e)=>{const [lo,hi]=extent(e);return v+e.level+(lo+hi)/2},0)/group.length<4?1:-1;
 const events=group.map(p=>p.n);
 const fan=t.n.fan;
 const depth=Math.max(fan?2:1,...events.map(beamLevels));
 const middle=t.y+t.level*5-20;
 const ty=(sgn===1?Math.min:Math.max)(...group.map(p=>p.y-5*extent(p)[sgn>0?1:0]-stemHeight(2**(1-depth))*sgn),middle);
 const shared={sgn,ty,first:t.source??t,last:group.at(-1).source??group.at(-1)};
 group.forEach(p=>groups.set(p.k,shared));
 if(fan){
   const left=t.x+sgn*5.25,right=group.at(-1).x+sgn*5.25;
   s+=fanPaths(fan,depth,left,right,ty,sgn);
   q+=group.length-1;continue;
 }
 for(let level=1;level<=depth;level++){
   const y=ty+sgn*(level-1)*6;
   let from;
   for(const [i,p] of group.entries()){
     const kind=beamAt(events,i,level);
     const x=p.x+sgn*5.25;
     if(kind==='begin')from=x;
     else if(kind==='end')s+=path('M'+from+' '+y+'H'+x,4.6);
     else if(kind.endsWith('hook')){
       const dir=kind==='forward hook'?1:-1;
       const length=Math.min(12,Math.abs(group[i+dir].x-p.x)*.45);
       s+=path('M'+x+' '+y+'h'+(dir*length),4.6);
     }
   }
 }
 q+=group.length-1
 }
 return {groups,s}
}
export function prefixGlyphs(c,b,line){
 const {i,x,clef,f,meter,signature,cancel}=b;
 let s=clef?glyph(f?'F':'G',x+1,line,.04):'',dx=x+(clef?36:0);
 const m=c.measures?.[i];
 if(clef&&m?.staffKind==='percussion')s=path('M'+(x+10)+' '+(line-31)+'v22m9 0v-22',5);
 if(clef&&m?.staffKind==='TAB')s=['T','A','B'].map((l,j)=>text(x+13,line-37+j*16,15,l,'font-weight="bold"')).join('');
 if(clef&&m?.cLine){
   const y=line-(m.cLine-1)*10;
   s=path('M'+(x+5)+' '+(y-21)+'v42',4)+path('M'+(x+10)+' '+(y-21)+'v42',1.4)+
     path('M'+(x+12)+' '+y+'l5 -6q11 8 11 -5q0 -14 -12 -7M'+(x+12)+' '+y+'l5 6q11 -8 11 5q0 14 -12 7',3);
 }
 if(clef&&m?.clefShift)s+=text(x+12,line+(m.clefShift>0?-52:19),12,Math.abs(m.clefShift)===1?'8':'15');
 const key=signature||cancel,sharp=key>0;
 const steps=sharp?[0,3,-1,2,5,1,4]:[4,1,5,2,6,3,7];
 for(const n of steps.slice(0,Math.abs(key))){
   const name=cancel?'natural':sharp?'sharp':'flat';
   s+=sign(name,dx+(13-signBox(name)[2])/2,line-40+5*(n+(m?.cLine===3?1:m?.cLine===4?-1:f?2:0)));
   dx+=13;
 }
 if(key)dx+=5;
 if(m?.free)s+=text(dx+36,line-18,15,"無拍子",'font-weight="bold"');
 else if(meter&&m?.timeSymbol){
   s+=text(dx+12,line-9,33,'C','font-family="serif" font-weight="bold"');
   if(m.timeSymbol==='cut')s+=path('M'+(dx+12)+' '+(line-39)+'v38',2);
 }
 else if(meter)for(const [k,n] of c.meters[i].split('/').entries())s+=text(dx+meterSize(c.meters[i])/2,line-21.5+k*20,26,n,'font-weight="bold"');
 return s;
}
function barGlyph(x,top,style){
 const stroke=(offset,size=1.2)=>path('M'+(x-offset)+' '+top+'v40',size);
 switch(style){
 case 'light-light':return stroke(4)+stroke(0);
 case 'heavy-light':return stroke(5,3)+stroke(0);
 case 'light-heavy':return stroke(5)+stroke(0,3);
 case 'heavy-heavy':return stroke(6,3)+stroke(0,3);
 case 'heavy':return stroke(0,3);
 case 'short':return path('M'+x+' '+(top+10)+'v20',1.2);
 case 'dotted':return Array.from({length:9},(_,k)=>dot(x,top+5*k,1.1)).join('');
 case 'dashed':return Array.from({length:5},(_,k)=>path('M'+x+' '+(top+9*k)+'v4',1.2)).join('');
 default:return stroke(0);
 }
}
// Anchor the two ends separately. Opposite ends can be different
// chord members; a wrap may leave either or both outside this system.
function memberSlur(c,g,voice,color,all,link,points){
 const [a,b,,from,id,to]=link;
 const member=(n,k)=>k?n.chord[k-1]:n;
 const above=(n,k)=>member(n,k).p-n.p;
 const side=above(all[a],from)+above(all[b],to)>0?-1:1;
 const coord=(p,k)=>{
   const {n,x,y,level,bar,stemDirection:dir=1}=p,t=member(n,k),m=c.measures?.[p.i];
   if(m?.staffKind==='TAB'&&t.string){
     const count=m.tuning?.length??6;
     return [x,g.line-(count===1?20:10*(count-t.string))];
   }
   const drums=bar.positions?.drums;
   if(!k)return [x+(n.mirror?dir*10.5:0),y];
   const dx=drums?.has(t)?drums.get(t).offset-drums.get(n).offset:Math.abs(n.p-t.p)<=1?dir*10:0;
   return [x+dx,g.line-5*(level+t.p-n.p)];
 };
 const p=points[0],q=points.at(-1),start=p.n===all[a],end=q.n===all[b];
 let edge=side*g.line+(side===1?7:47);
 for(const point of points)for(let k=0;k<=(point.n.chord?.length??0);k++)
   edge=Math.max(edge,side*coord(point,k)[1]);
 const ridge=side*(edge+10+1.75*id);
 const [x,y]=start?coord(p,from):[g.bars[0].left-5,ridge];
 const [z,w]=end?coord(q,to):[g.end-1,ridge];
 const gap=Math.min(7,Math.max(0,(z-x)/4)),left=start?x+gap:x,right=end?z-gap:z;
 const height=ridge+side*6;
 const curve='M'+left+' '+(y+(start?side*3:0))+'C'+(left+(right-left)*.22)+' '+height+' '+
   (right-(right-left)*.22)+' '+height+' '+right+' '+(w+(end?side*3:0));
 return '<g color="'+color+'" data-link="'+voice+'-slur" data-members="'+from+'-'+to+'" data-slur="'+id+
   '" data-open="'+start+'" data-close="'+end+'">'+path(curve,1.7)+'</g>';
}
// A tie bends away from the stem; in a chord the outer halves part.
function tie(n,member,p,q,left,right){
 const t=member==null?n:n.chord[member],point=p??q,all=[n,...n.chord??[]].map(x=>x.p).sort((a,b)=>a-b);
 const up=all.length>1?all.indexOf(t.p)>=all.length/2:point.sgn<0&&n.d<8;
 const dir=up?-1:1,anchor=e=>e.y-(t.p-e.n.p)*5;
 const x=p?p.x+(all.length>1?7:3):left,z=q?q.x-(all.length>1?7:3):right,y=anchor(point)+dir*(all.length>1?3.5:8),h=Math.min(9,4+(z-x)*.05)*dir;
 return '<path d="M'+x+' '+y+'q'+(z-x)/2+' '+h*1.5+' '+(z-x)+' 0q'+(x-z)/2+' '+(h*1.5+dir*3.4)+' '+(x-z)+' 0"/>';
}
function drawFrets(point,m,g,active){
 const {n,x}=point;
 if(n.r||(!m?.tuning&&m?.staffKind!=='TAB'))return '';
 const only=m.staffKind==='TAB',count=m.tuning?.length??6;
 return [n,...n.chord??[]].map(t=>{
   if(!t.string||t.string>count||t.fret==null)return '';
   const y=only?g.line-(count===1?20:(count-t.string)*10):g.tabTop+(t.string-1)*12;
   return text(x,y+4,t.cue||n.cue?9:12,t.cue||n.cue?'('+t.fret+')':t.fret,'data-string="'+t.string+'" stroke="white" stroke-width="3" paint-order="stroke"'+
     (active?' fill="#4a3cc0" font-weight="bold"':''));
 }).join('');
}
const keySigns=fifths=>{
 const result=new Map();
 if(fifths)for(let p=7;p<=56;p++)result.set(p,keyAlter(fifths,p));
 return result;
};
function writtenChange(p,line){
 if(!p.n.inline||!p.change)return '';
 const {staff,space,cancel}=p.change,a=p.n.inline;
 return '<g data-inline="'+p.j+'">'+prefixGlyphs({measures:[staff],meters:[staff.meter]},
   {i:0,x:p.x-space-13,clef:!!a.clef,f:staff.clef,meter:!!a.meter,signature:a.fifths??0,cancel},line)+'</g>';
}
// Split a line around a staff prefix, an end clef or a system/page break.
// Render both edges independently, including for a one-bar ensemble view.
function drawSlideLines(c,g,voice,points){
 if(!points.length)return '';
 const lane=i=>voice===1?c.bars[i]:c.measures?.[i]?.layers?.[voice];
 const color=['','currentColor','#007d70','#bd5a22','#8353aa'][voice];
 const fret=p=>{
   const m=c.measures?.[p.i],count=m?.tuning?.length??6;
   if(p.n.string&&p.n.fret!=null){
     if(m?.staffKind==='TAB')return g.line-(count===1?20:(count-p.n.string)*10);
     if(m?.tuning)return g.tabTop+(p.n.string-1)*12;
   }
 };
 let out='';
 function segment(from,to,a,b){
   const direction=Math.sign((to.p-from.p)*3+to.a-from.a)||1;
   const x=a?a.x+7:Math.max(b.bar.left,b.x-32),z=b?b.x-7:Math.min(a.bar.left+a.bar.width-1,a.x+32);
   const edge=a&&b?'both':a?'start':'stop';
   function stroke(y,t){
     if(y==null&&t==null)return;
     if(y==null)y=t+direction*7;
     else if(t==null)t=y-direction*7;
     else if(y===t){y+=direction*3;t-=direction*3}
     const mid=(z+x)/2,span=Math.max(2,(z-x)/2);
     out+='<g data-slide="'+voice+'" data-kind="'+(from.glide?'glissando':'slide')+'" data-edge="'+edge+'" color="'+color+'">'+
       path('M'+(mid-span)+' '+y+'L'+(mid+span)+' '+t,1.5)+'</g>';
   }
   const fa=a&&fret(a),fb=b&&fret(b);
   const y=(p,f)=>p&&(f==null||c.measures?.[p.i]?.staffKind!=='TAB')?p.y:undefined;
   stroke(y(a,fa),y(b,fb));stroke(fa,fb);
 }
 let prior;
 for(const point of points){
   if(point.j===0&&point.i>0&&prior?.i!==point.i-1){
     const from=lane(point.i-1)?.at(-1);
     if(slides(from))segment(from,point.n,null,point);
   }
   if(slides(prior?.n)&&(prior.i===point.i||prior.i+1===point.i)){
     if(prior.i!==point.i&&(point.bar.left>point.bar.x||c.measures?.[prior.i]?.endClef||c.measures?.[prior.i]?.repeatEnd)){
       segment(prior.n,point.n,prior,null);segment(prior.n,point.n,null,point);
     }else segment(prior.n,point.n,prior,point);
   }
   prior=point;
 }
 if(slides(prior?.n)){
   const to=lane(prior.i+1)?.[0];
   if(to)segment(prior.n,to,prior,null);
 }
 return out;
}
function octaveLines(g,{voice,points}){
 const list=[];
 for(let i=0;i<points.length;i++){
   const a=points[i],shift=a.n.octave;
   if(!shift)continue;
   const above=shift>0,opening=!lineIn(a.n);
   while(i+1<points.length&&lineOut(points[i].n))i++;
   const b=points[i],closed=!lineOut(b.n);
   const x=opening?Math.max(a.bar.left,a.x-10):a.bar.left;
   const z=closed?Math.min(b.bar.left+b.bar.width-1,b.x+b.step*.6,points[i+1]?points[i+1].x-12:Infinity):g.end-2;
   const label=({'-2':'15mb','-1':'8vb',1:'8va',2:'15ma'})[shift];
   const width=Math.max(0,Math.min(z-x-6,label.length*8)),start=x+width+2;
   list.push({x,z,below:!above,draw:y=>'<g data-octave="'+voice+'" data-shift="'+shift+'" data-opening="'+opening+'" data-closed="'+closed+'">'+
     text(x+width/2,y+4,14,label,'font-weight="bold" font-style="italic" textLength="'+width+'" lengthAdjust="spacingAndGlyphs"')+
     '<path d="M'+start+' '+y+'H'+Math.max(start,z)+'" stroke="currentColor" stroke-dasharray="5 3"/>'+
     (closed?path('M'+z+' '+y+'v'+(above?6:-6),1.25):'')+'</g>'});
 }
 return list;
}
function trillLines(g,{voice,points}){
 const list=[];
 for(let i=0;i<points.length;i++){
   const a=points[i];
   if(!a.n.trillPhase)continue;
   const opening=['single','start'].includes(a.n.trillPhase);
   while(i+1<points.length&&!['single','stop'].includes(points[i].n.trillPhase))i++;
   const b=points[i],closed=['single','stop'].includes(b.n.trillPhase);
   const mark=a.n.trillAlter==null?'':a.n.trillAlter===0?'♮':pitchSign(a.n.trillAlter);
   const x=opening?a.x-8:g.bars[0].left;
   const z=closed?Math.min(b.bar.left+b.bar.width-1,b.x+b.step*.55,points[i+1]?points[i+1].x-10:Infinity):g.end-2;
   const label=opening?'tr'+mark:'',width=Math.max(0,Math.min(z-x-8,16+mark.length*8)),begin=opening?x+width:x;
   const waves=Math.max(1,Math.round((z-begin)/12)),d=Math.max(0,z-begin)/(4*waves);
   list.push({x,z,height:11,draw:y=>'<g data-trill="'+voice+'" data-opening="'+opening+'" data-closed="'+closed+'">'+
     (opening?text(x+width/2,y+5,16,label,'font-style="italic" font-weight="bold" textLength="'+width+'" lengthAdjust="spacingAndGlyphs"'):'')+
     path('M'+begin+' '+y+('q'+d+' -6 '+2*d+' 0t'+2*d+' 0').repeat(waves),1.6)+'</g>'});
 }
 return list;
}
function hairpinLines(g,{points}){
 const list=[];
 for(let i=0;i<points.length;i++){
   const first=points[i];
   if(!first.n.wedgePhase)continue;
   while(i+1<points.length&&points[i].n.wedgePhase!=='stop')i++;
   const last=points[i],rise=first.n.wedge==='crescendo';
   const start=first.n.wedgePhase==='start',stop=last.n.wedgePhase==='stop';
   list.push({first,last,next:points[i+1],x:start?null:g.bars[0].left,z:stop?null:g.end-2,
     left:start?(rise?0:5):2.5,right:stop?(rise?5:0):2.5});
 }
 return list;
}
function curveLines(g,{points}){
 const list=[];
 for(let i=0;i<points.length;i++){
   const a=points[i];
   if(!a.n.curvePhase)continue;
   while(i+1<points.length&&points[i].n.curvePhase!=='stop')i++;
   const b=points[i],start=a.n.curvePhase==='start',stop=b.n.curvePhase==='stop';
   const x=start?a.x-6:g.bars[0].left,z=stop?Math.min(b.bar.x+b.bar.w,b.x+b.step*.75):g.end;
   const label=a.n.curve+'.',width=label.length*7.4;
   list.push({x,z,height:12,draw:y=>'<g data-curve="'+a.n.curve+'">'+(start?text(x,y,15,label,'text-anchor="start" font-style="italic"'):'')+
     '<path d="M'+(start?Math.min(x+width,z):x)+' '+y+'H'+z+'" stroke="currentColor" stroke-dasharray="5 3"/>'+
     (stop?path('M'+z+' '+y+'v6',1.1):'')+'</g>'});
 }
 return list;
}
export function system(c,g,at,j,source=false){
 const {w,h,bars,notes,line,end}=g,top=line-40;
 let ending=openEnding(c,bars[0].i);
 let s='<svg class="system" viewBox="0 0 '+w+' '+h+'" font-family="Times New Roman,Georgia,serif" fill="currentColor" text-anchor="middle" aria-label="第'+esc(c.measures?.[bars[0].i]?.number??bars[0].i+1)+'小節からの'+(source&&!g.print?'原譜':'編集譜')+'">';
 for(const b of bars){
 const {i,x,w,clef,f,meter}=b;
 const m=c.measures?.[i];
 const lines=m?.staffKind==='TAB'?m.tuning?.length??6:m?.staffLines??5;
 if(lines===1)s+='<g data-staff-lines="1">'+path('M'+x+' '+(line-20)+'h'+w,.85)+'</g>';
 else for(let k=0;k<lines;k++)s+=path('M'+x+' '+(line-k*10)+'h'+w,.85);
 for(const [t,{row,voice,u}] of b.positions?.drums??[]){
   const label=(voice+1)+'声 '+drumNames[t.drum];
   s+=text(b.left+u*b.width,g.labelTop+12+row*14,11,label,'data-drum="'+t.drum+'"'+
     (label.length*11>b.step-4?' textLength="'+(b.step-4)+'" lengthAdjust="spacingAndGlyphs"':''));
 }
 if(m?.tuning&&m.staffKind!=='TAB'){
   const span=(m.tuning.length-1)*12;
   s+='<g data-tab-lines="'+m.tuning.length+'">'+path('M'+x+' '+g.tabTop+'v'+span+'M'+(x+w)+' '+g.tabTop+'v'+span);
   for(let k=0;k<m.tuning.length;k++)s+=path('M'+x+' '+(g.tabTop+k*12)+'h'+w,.85);
   if(clef)s+=text(x+14,g.tabTop+span/2+4,11,'TAB','stroke="white" stroke-width="3" paint-order="stroke" font-weight="bold"');
   s+='</g>';
 }
 const boundary=c.measures?.[i+(b.restSpan||1)-1];
 const style=boundary?.barline??(i+(b.restSpan||1)===c.bars.length?'light-heavy':'regular');
 s+='<g class="barline">'+barGlyph(x+w,top,style)+'</g>';
 s+=prefixGlyphs(c,b,line);
 if(m?.endClef){
   const next=changedStaff({},{clef:m.endClef});
   s+='<g data-end-clef="'+m.endClef+'">'+prefixGlyphs({measures:[next]},{
     i:0,x:x+w-41,clef:true,f:next.clef,signature:0,cancel:0},line)+'</g>';
 }
 if(m?.format?.section)s+=path('M'+(x+2)+' '+top+'v40m4 -40v40',1.8);
 if(m?.format?.caption)s+=text(x+w/2,16,13,m.format.caption,'font-weight="bold"');
 if(m?.rehearsal){
   const label=m.rehearsal.slice(0,10),size=17,span=Math.max(20,label.length*10.5+8),at=x+36;
   s+='<g data-rehearsal=""><rect x="'+at+'" y="2" width="'+span+'" height="20" fill="none" stroke="currentColor" stroke-width="1.3"/>'+text(at+span/2,18,size,label,'font-weight="bold"')+'</g>';
 }
 if(m?.endingStart)ending=m.endingStart;
 if(ending){
   const left=m?.endingStart?b.left+1:x;
   const closed=boundary?.endingStop&&(boundary.endingType??(boundary.repeatEnd?'stop':'discontinue'))==='stop';
   s+='<g class="volta">'+path('M'+left+(m?.endingStart?' 31V21':' 21')+'H'+(x+w)+(closed?'v10':''))+
     (m?.endingStart?text(left+6,35,12,ending+'.','text-anchor="start"'):'')+'</g>';
   if(boundary?.endingStop)ending=null;
 }
 if(m?.endDynamics?.length)s+=text(x+w-8,line+43,16,m.endDynamics.join(' '),'text-anchor="end" font-style="italic" font-weight="bold"');
 if(m?.repeatStart)s+=path('M'+(b.left-12)+' '+top+'v40',3)+dot(b.left-6,top+15,2)+dot(b.left-6,top+25,2);
 // A backward repeat on the last real bar belongs at the right edge of the H.
 const last=b.restSpan?c.measures[i+b.restSpan-1]:m;
 if(m?.pattern){
   const number=patternNumber(c.measures,i);
   const caption='𝄎 '+m.pattern+'小節'+(number?' ('+number+')':'');
   s+=text(x+w/2,m.signs||m.endingStart?line+62:33,12,caption);
 }
 if(m?.signs){
   const qualifier={fine:' al Fine',coda:' al Coda',plain:' (最後まで)'}[m.jumpMode]??'';
   const label=Object.entries(m.signs).map(([k,id])=>labels[k]+(['dacapo','dalsegno'].includes(k)?qualifier:'')+
     (['segno','tocoda','coda','dalsegno'].includes(k)&&id!=='1'?' ['+id+']':'')).join(' ');
   s+=text(x+w-6,36,12,label,'text-anchor="end"'+(label.length*7>w-32?' textLength="'+(w-32)+'" lengthAdjust="spacingAndGlyphs"':''));
 }
 if(last?.repeatEnd>2)s+=text(x+w-6,16,14,'× '+last.repeatEnd,'text-anchor="end" font-weight="bold"');
 if(last?.repeatEnd)s+=path('M'+(x+w)+' '+top+'v40',3)+dot(x+w-7,top+15,2)+dot(x+w-7,top+25,2);
 if(g.print)s+=text(x+14,17,12,m?.number??i+1,'font-family="sans-serif"');
 if(!source)s+='<g class="bar-number" data-do="select:'+i+':0"><rect x="'+x+'" y="1" width="28" height="22" rx="5" fill="'+(i===at?'#ebe8fb':'transparent')+'"/>'+text(x+14,17,12,m?.number??i+1,'font-family="Yu Gothic UI,system-ui,sans-serif" fill="'+(i===at?'#4a3cc0':'#a39d92')+'"'+(i===at?' font-weight="700"':''))+'</g>';
 }
 // Static export and Yui's edited copy suppress controls (at=-1) but
 // must include the other voices. The reference preview remains separate.
 const lanes=laneList(c,g,!source||at<0),layerPoints=new Map();
 arrange(c,g,lanes,drawing(g));
 for(const lane of lanes.slice(1)){
   const {voice,points}=lane,color=voiceColors[voice];
   for(const bar of bars){
     const row=points.filter(p=>p.bar===bar);
     if(!row.length)continue;
     const m=c.measures[bar.i],chosen=g.focus?.voice===voice&&bar.i===at?g.focus.index:-1;
     s+='<g color="'+color+'" data-voice="'+voice+'">'+(m.staffKind==='TAB'?tabFans(row,g.fanRows[voice]):lane.beams.get(bar.i));
     for(const p of row){
       s+=writtenChange(p,line);
       if(g.print&&p.n.slot)continue;
       s+=note(p,line,p.k===chosen,color)+drawFrets(p,m,g,false);
       layerPoints.set(p.n,p);
     }
     s+='</g>';
   }
   if(lane.extra)s+='<g color="'+color+'" data-voice="'+voice+'">'+lane.extra+'</g>';
   for(const link of lane.links){
     const [from,to,kind,member]=link,all=lane.events;
     if(kind==='slur'&&member==null)continue;
     const a=layerPoints.get(all[from]),b=layerPoints.get(all[to]);
     const between=kind==='slur'?all.slice(from,to+1).map(e=>layerPoints.get(e)).filter(Boolean):[];
     if(!a&&!b&&!between.length)continue;
     s+=kind==='slur'?memberSlur(c,g,voice,color,all,link,between):
       '<g color="'+color+'" data-link="'+voice+'-tie">'+tie(all[from],member,a,b,bars[0].left-5,end-1)+'</g>';
   }
 }
 const wrapped=layerPoints.size||g.solo;
 if(wrapped)s+='<g class="first-voice">';
 s+=[...lanes[0].beams.values()].join('')+(g.fanRows?.[1]!=null?tabFans(notes.filter(p=>c.measures[p.i]?.staffKind==='TAB'),g.fanRows[1]):'');
 for(const p of notes){
 s+=writtenChange(p,line);
 if(p.bar.restSpan){
   if(!p.j){
     const {width,left,restSpan}=p.bar,mid=left+width/2,len=width*.68;
     s+='<g data-rest-count="'+restSpan+'">'+path('M'+(mid-len/2)+' '+(line-20)+'h'+len,6)+
       path('M'+(mid-len/2)+' '+(line-30)+'v20m'+len+' -20v20',1.8)+text(mid,line-45,19,restSpan,'font-weight="bold"')+'</g>';
   }
   continue;
 }
 const m=c.measures?.[p.i],active=!source&&!g.focus&&at===p.i&&j===p.j;
 if(g.print&&p.n.slot)continue;
 s+=note(p,line,active)+drawFrets(p,m,g,active);
 }
 s+=lanes[0].extra;
 if(wrapped)s+='</g>';
 for(const {voice,points} of lanes)if(voice===1||layerPoints.size)s+=drawSlideLines(c,g,voice,points);
 for(const link of lanes[0].links){
   const [a,b,type,member]=link,all=lanes[0].events;
   if(b<notes[0].k||a>notes.at(-1).k)continue;
   if(type==='slur'){
     const points=notes.filter(n=>n.k>=a&&n.k<=b);
     if(member!=null&&points.length)s+=memberSlur(c,g,1,'currentColor',all,link,points);
     continue;
   }
   s+='<g data-link="1-tie">'+tie(all[a],member,notes.find(n=>n.k===a),notes.find(n=>n.k===b),bars[0].left-5,end-1)+'</g>';
 }
 // Fixing another voice makes its own entries selectable in the score.
 if(!source&&g.focus)for(const {i,left,width} of bars){
   const events=(c.measures[i].layers?.[g.focus.voice]??[]).map((e,k)=>({e,k,x:layerPoints.get(e)?.x})).filter(p=>p.x!=null);
   for(const [k,p] of events.entries()){
     // Split the space halfway between neighbours so close entries stay apart.
     const from=k?(events[k-1].x+p.x)/2:left,to=k+1<events.length?(p.x+events[k+1].x)/2:left+width;
     s+='<rect class="hit lane-hit" data-do="laneAt:'+i+':'+p.k+'" role="button" tabindex="0" aria-label="'+(i+1)+'小節目 声部'+g.focus.voice+' '+(p.k+1)+'番目 '+name(p.e)+'" x="'+from+'" y="23" width="'+Math.max(1,to-from)+'" height="'+(h-23)+'" fill="transparent"/>';
   }
 }
 if(!source)for(const p of notes)if(!g.focus||!c.measures[p.i].layers?.[g.focus.voice]?.length)s+='<rect class="hit" data-do="select:'+p.i+':'+p.j+'" role="button" tabindex="0" aria-label="'+(p.i+1)+'小節目 '+(p.j+1)+'音目 '+name(p.n)+'" x="'+p.hitStart+'" y="23" width="'+(p.hitEnd-p.hitStart)+'" height="'+(h-23)+'" fill="transparent"/>';
 return s+'<g class="marks"></g></svg>'
}
