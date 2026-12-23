import {techniqueLabel} from './techniques.mjs';
import {slides} from './slides.mjs';
import {lineIn,lineOut} from './octaves.mjs';
import {changedStaff,staffTimes} from './inline.mjs';
import {baseLine,sameClef} from './clefs.mjs';
import {pitchSign} from './score.mjs';
import {crossHead,drumNames} from './drums.mjs';
import {levels,defaultStyle,add,length} from './rhythm.mjs';
import {playingMarks,beatLabel} from './expression.mjs';
import {notePoint,inRow,storedU} from './alignment.mjs';
import {labels} from './route.mjs';
import {patternNumber} from './simile.mjs';
import {dots,beamAt,beamLevels} from './rhythm.mjs';
import {metricBeams} from './beaming.mjs';
import paths from './glyphs.mjs';
import {name,esc} from './score.mjs';
import {time,sum,spans,keyAlter,baseDuration,dotted,marksOf,fullRest} from './model.mjs';
const glyph=(k,x,y,s)=>'<path transform="translate('+x+' '+y+') scale('+s+' -'+s+')" d="'+paths[k]+'"/>';
const path=(d,size=1)=>'<path d="'+d+'" stroke="currentColor" stroke-width="'+size+'" fill="none"/>';
const text=(x,y,size,label,extra='')=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" '+extra+'>'+esc(label)+'</text>';
const dot=(x,y,r)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'"/>';
const head=(x,y,open=false)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="5.8" ry="3.85" transform="rotate(-20 '+x+' '+y+')" stroke="currentColor" stroke-width="1.65" fill="'+(open?'#fffefb':'currentColor')+'"/>';
const bow=(k,x,y)=>path(k==='up-bow'?'M'+(x-5)+' '+(y-10)+'l5 11 5 -11':'M'+(x-5)+' '+y+'v-10h10v10',1.65)+(k==='down-bow'?path('M'+(x-5)+' '+(y-9)+'h10',3):'');
const flags=d=>d<=1?1+Math.log2(1/d):0;
const stemHeight=d=>31+Math.max(0,flags(d)-2)*6;
const meterSize=m=>Math.max(23,m.split('/')[0].length*13+4);
// Reserve distinct vertical bands by voice and nesting level. A user may
// place inner and outer brackets on different sides of the same staff.
function tupletBands(c,ids){
 const slots={above:new Set(),below:new Set()};
 for(const i of ids)for(const [voice,row] of Object.entries({1:c.bars[i],...c.measures?.[i]?.layers})){
   for(const n of row){
     if(!n.groupStart&&!n.innerStart&&!n.tupletLayers&&!n.tri)continue;
     levels(n).forEach(([, ,start],depth)=>{
       if(!start)return;
       const side=n.tupletStyles?.[depth]?.[2]==='below'?'below':'above';
       slots[side].add(voice+'-'+depth);
     });
   }
 }
 return {above:[...slots.above].sort(),below:[...slots.below].sort()};
}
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
 let min=0,max=8;
 for(const i of ids)for(const bar of [c.bars[i],...Object.values(c.measures?.[i]?.layers??{})])for(const n of bar){
 if(n.r){
   const rows=[n.words||n.tempo||n.metric,n.motif,n.beatPattern,n.systemText,n.soundName,n.harmony,n.curve,n.fermataShape].filter(Boolean).length+marksOf(n).length;
   max=Math.max(max,8+Math.max(0,rows-1)*4);
   continue;
 }
 const l=n.p-(changes.has(n)?baseLine(changes.get(n).staff):baseLine(c.measures?.[i],c.clefs[i]));
 for(const t of [...n.chord??[],...n.graces??[]]){
   const degree=l+t.p-n.p;
   max=Math.max(max,degree);min=Math.min(min,degree);
 }
 const additions=[techniqueLabel(n),n.systemLine,n.staffLine,n.line,n.curve,n.harmony,n.motif,n.beatPattern,n.systemText,n.soundName,n.effect,n.vibrato||n.ornament,n.short,
   c.measures?.[i]?.staffKind==='TAB'&&(n.tempo||n.metric||n.words||n.cue)].filter(Boolean).length;
 if(additions)max=Math.max(max,Math.max(8,l)+additions*4);
 if(n.figures)min=Math.min(min,-4);
 const extra=Math.ceil((stemHeight(baseDuration(n.d))-31)/5);
 min=Math.min(min,l-extra);
 max=Math.max(max,l+extra+3*marksOf(n).length+(n.bow?2:0)+(n.finger?2:0)+(n.tri?2:0));min=Math.min(min,l)
 }
 const pad=(options.margin??0)*10;
 const bands=tupletBands(c,ids);
 bands.trills=[1,2,3,4].filter(voice=>ids.some(i=>
   (voice===1?c.bars[i]:c.measures?.[i]?.layers?.[voice])?.some(n=>n.trillPhase)));
 const octaveRows=sign=>[1,2,3,4].filter(voice=>ids.some(i=>
   (voice===1?c.bars[i]:c.measures?.[i]?.layers?.[voice])?.some(n=>sign*n.octave>0)));
 bands.upperOctaves=octaveRows(1);
 bands.lowerOctaves=octaveRows(-1);
 const linked=ids.map(i=>c.measures?.[i]).filter(m=>m?.tuning||m?.staffKind==='TAB');
 const extraAbove=Math.max(0,...linked.map(m=>m.staffKind==='TAB'?(m.tuning?.length??6)-6:0))*10;
 const extraBelow=Math.max(0,...linked.map(m=>m.staffKind==='TAB'?0:m.tuning.length));
 const line=99+(max-8)*5+pad+(bands.above.length+bands.trills.length+bands.upperOctaves.length)*20+extraAbove;
 const tabTop=line+72-min*5+pad;
 // TAB-only measures have no pitched stems. Give each affected voice
 // its own compact rhythm staff below the fret numbers.
 const fanRows={};
 let rowY=line+53-min*5+pad;
 if(linked.some(m=>m.staffKind==='TAB'))for(const voice of [1,2,3,4]){
   let depth=0;
   for(const m of linked)if(m.staffKind==='TAB'){
     for(const n of (voice===1?m.events:m.layers?.[voice])??[])if(n.fan)depth=Math.max(depth,2,beamLevels(n));
   }
   if(depth){fanRows[voice]=rowY;rowY+=10+depth*5}
 }
 const labelTop=rowY+bands.below.length*20+(extraBelow?32+extraBelow*12:0);
 let h=labelTop;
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
 const anchored=b.some(n=>n.u!=null);
 const timeline=timelines.get(i),multiple=timeline&&rows.slice(1).some(row=>row.length);
 const positions=options.sourceWidths?.has(i)||anchored&&ends.has(i)&&!multiple?null:columns(rows,multiple);
 const events=positions?rows.flat():b;
 const drumWidth=positions?.depth?Math.max(88,positions.depth*16+10):0;
 if(drumWidth)h=Math.max(h,labelTop+positions.depth*14+3);
 const natural=Math.max(182,(positions?.count??b.length)*Math.max(drumWidth,events.some(n=>n.grace)?58:events.some(n=>n.a)?38:30,...events.map(n=>Math.max(24+5*(dots(n.d)||0),n.graces?44+n.graces.length*44:0)))+16);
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
 if(!positions&&Object.keys(c.measures?.[i]?.layers??{}).length&&point.estimated)point.u=.08+.84*sum(b.slice(0,j))/sum(b);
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
 const octaveTop=h+10;
 h+=bands.lowerOctaves.length*20;
 const rampTop=h+8;
 for(const v of [1,2,3,4])if(ids.some(i=>(v===1?c.bars[i]:c.measures?.[i]?.layers?.[v])?.some(n=>n.wedgePhase)))h+=14;
 return {rampTop,octaveTop,w:x+4+Math.max(0,cols-ids.length)*182,h,line,tabTop,fanRows,labelTop,bands,bars,notes,end:x};
}
export function locate(g,x,y){
 const b=g.bars.find(b=>x>=b.x&&x<=b.x+b.w);
 if(!b||x>b.left+b.width+1e-8)return null;
 const selected=g.notes.find(n=>n.i===b.i&&x<=n.hitEnd);
 return {at:b.i,x:(x-b.x)/b.w,musicX:storedU(b,x),y:y-g.line,j:selected?.j??0,
 p:Math.max(7,Math.min(56,(selected?.noteBase??b.base)+Math.round((g.line-y)/5)))}
}
export {note as ensembleNote};
function note(pos,line,prev,active,beam,tab=0,accent='#4a3cc0'){
 prev=pos.accidentals??prev;
 const {n,x,y,level:l,step}=pos,sgn=beam?.sgn??(n.stem?n.stem==='up'?1:-1:l<4?1:-1),tx=x+5.25*sgn,ty=beam?.ty??y-stemHeight(baseDuration(n.d))*sgn;
 pos.stemDirection=sgn;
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
 else if(!Number.isInteger(n.a))s+=text(x-10,y-9,10,pitchSign(n.a),'text-anchor="end"');
 else if(n.courtesy||Math.abs(n.a)===2)s+=text(x-16,y+5,14,(n.courtesy?'(':'')+['♭♭','♭','♮','♯','×'][n.a+2]+(n.courtesy?')':''));
 else if((prev.get(n.p)||0)!==n.a)s+=glyph(['flat','natural','sharp'][n.a+1],x-19,y+4,n.a===1?.026:.032);
 prev.set(n.p,n.a);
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
   else if((prev.get(t.p)||0)!==t.a)s+=text(cx-17,cy+5,15,pitchSign(t.a));
   prev.set(t.p,t.a);
   for(let a=10;a<=level;a+=2)s+=path('M'+(cx-10)+' '+(line-a*5)+'h20');
   for(let a=-2;a>=level;a-=2)s+=path('M'+(cx-10)+' '+(line-a*5)+'h20');
   if(t.cue||n.cue)s+='<g data-cue="member" transform="translate('+cx+' '+cy+') scale(.68) translate('+(-cx)+' '+(-cy)+')"><title>キュー</title>';
   s+=crossHead(t.drum)?path('M'+(cx-5)+' '+(cy-5)+'l10 10m0 -10l-10 10',2):head(cx,cy,n.d>=4);
   if(t.cue||n.cue)s+='</g>';
   if(n.d<8)s+=path('M'+tx+' '+cy+'V'+ty,1.3);
 }
 if(n.d<8)s+=path('M'+tx+' '+y+'V'+ty,1.3);
 if(d<=1&&!beam)for(let k=0;k<flags(d);k++)s+='<path class="flag" d="M'+tx+' '+(ty+k*sgn*6)+'q14 '+(9*sgn)+' 7 '+(21*sgn)+' q3 '+(-9*sgn)+' -7 '+(-15*sgn)+'Z"/>';
 if(!n.pair)for(let k=0;k<n.tremolo;k++)s+=path('M'+(tx-6)+' '+(y-(12+5*k)*sgn)+'l12 -4',2.5);
 if(n.roll)s+='<g class="buzz-roll">'+path('M'+(tx-6)+' '+(y-16*sgn-4)+'h12l-12 8h12',2.3)+'</g>';
 }
 }
 let t=n.r?line-54:tab?line-Math.max(52,(tab-1)*10+16):Math.min(line-47,y-10,n.d===8?y:ty)-3-(n.tri?14:0);
 for(const art of marksOf(n)){
 if(art==='fermata')s+=path('M'+(x-8)+' '+t+'q8 -15 16 0',1.7)+dot(x,t-2,1.7);
 else if(art==='staccato')s+=dot(x,t-2,2.1);
 else if(art==='mordent')s+=path('M'+(x-9)+' '+t+'l4 -6 5 6 4 -6 5 6',2);
 else s+=text(x,t,17,({'breath-mark':'，',caesura:'//',stress:'∪',unstress:'∩','detached-legato':'–·','inverted-turn':'∾','inverted-mordent':'ϟ',trill:'tr',tenuto:'–',accent:'>',turn:'∽',staccatissimo:'▾','strong-accent':'∧'})[art],'font-weight="bold" font-style="italic"');
 t-=14;
 }
 if(n.short){s+=n.short==='stroke'?path('M'+x+' '+(t-9)+'v9',2.2):text(x,t,16,'▼');t-=12}
 if(n.bracket)s+=path('M'+(x-10)+' '+(y-15)+'h-5v30h5',1.6);
 if(n.pedal){
   const py=line+33;
   s+=n.pedal==='line'?path('M'+(x-7)+' '+py+'v6h'+(step*.8)+'v-6',1.5):text(x-3,py,13,'Ped.')+text(x+step*.55,py,14,'✳');
 }
 if(n.figures)n.figures.split(' ').forEach((v,i)=>s+=text(x,line+19+i*12,12,v));
 for(const label of [n.harmony,n.systemText,n.soundName,n.effect]){
   if(!label)continue;
   s+=text(x,t,13,label,label===n.systemText||label===n.harmony?'font-weight="bold"':'');
   t-=15;
 }
 for(const label of [n.curve&&!n.curvePhase&&n.curve+'.',n.staffLine,n.systemLine,n.line&&' ']){
   if(!label)continue;
   const end=x+step*.7;
   s+=text(x,t,12,label,label===n.systemLine?'font-weight="bold"':'')+path('M'+(x-3)+' '+(t+3)+'H'+end+(n.line==='arrow'?'l-5 -3m5 3l-5 3':n.line?'':'v5'));
   t-=17;
 }
 if(n.vibrato||n.ornament&&!n.trillPhase){
   const label=({trill:'tr',picking:'trem.',prall:'𝆗',up:'↗tr',down:'↘tr'})[n.ornament]??'vib.';
   s+=text(x,t,13,label)+path('M'+(x+11)+' '+(t-5)+'q3 -5 6 0t6 0'.repeat(Math.max(1,Math.floor((step*.7-12)/12))));
   t-=14;
 }
 if(n.motif){s+=text(x,t,12,'𝄎 音型 '+n.motif);t-=15}
 if(n.beatPattern){s+=text(x,t,12,'𝄎 '+n.beatPattern+'拍');t-=15}
 if(n.tech){s+=text(x,t,15,playingMarks[n.tech]);t-=15}
 const special=techniqueLabel(n);
 if(special){s+=text(x,t,12,special,'font-weight="bold"');t-=15}
 if(n.fermataShape){s+=text(x,t,11,n.fermataShape==='angled'?'短':'長');t-=13}
 if(n.words||n.tempo||n.metric||!tab&&(n.string||n.fret!=null)||n.cue){
   s+=text(x,t,12,[n.cue?'cue':'',n.tempo||n.metric?beatLabel(n):'',n.words,!tab&&n.string?n.string+'弦':'',!tab&&n.fret!=null?n.fret+'F':''].filter(Boolean).join(' '));t-=15;
 }
 if(n.lyric)s+=text(x,line+48,12,n.lyric,'text-anchor="middle"');
 if(n.finger&&!n.subFinger){s+=text(x,t,13,n.finger);t-=15}
 if(n.bow)s+=bow(n.bow,x,t);
 if(!pos.whole)for(let z=0;z<dots(n.d);z++)s+='<g class="augmentation">'+dot(x+11+5*z,tab?line+8:(n.r?line-20:y)-(l%2?0:4),1.75)+'</g>';
 const low=tab?line+26:Math.max(line+26,y+19);
 if(n.dyn||n.extraDynamics?.length)s+=text(x,low,19,[...n.extraDynamics??[],n.dyn].join(' '),'font-weight="bold" font-style="italic"');
 if(n.wedge&&!n.wedgePhase){
 const a=x-7,b=Math.min(pos.bar.x+pos.bar.w-3,x+step*.9),up=n.wedge==='crescendo',v=low+12;
 s+=path('M'+(up?b:a)+' '+(v-4)+'L'+(up?a:b)+' '+v+'L'+(up?b:a)+' '+(v+4),1.15)
 }
 return s+'</g>'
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
   points.forEach((p,j)=>projected.push(plan[j]&&!p.n.beam?{...p,n:{...p.n,beam:plan[j]}}:p));
   i=end;
 }
 notes=projected;
 for(let q=0;q<notes.length;q++){
 const t=notes[q],other=notes[q+1];
 if(t.n.pair==='start'&&other?.n.pair==='stop'&&other.i===t.i){
   const explicit=t.n.stem??other.n.stem;
   const sgn=explicit?explicit==='up'?1:-1:t.level+other.level<8?1:-1;
   const y=(sgn>0?Math.min:Math.max)(t.y,other.y)-sgn*31;
   const left=t.x+sgn*5.25+2,right=other.x+sgn*5.25-2;
   s+='<g class="between-tremolo">';
   for(let mark=0;mark<t.n.tremolo;mark++)s+=path('M'+left+' '+(y+sgn*(3+mark*5))+'H'+right,3.2);
   s+='</g>';
   for(const p of [t,other])groups.set(p.k,{sgn,ty:y});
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
 const sgn=stems.size?stems.has('up')?1:-1:group.reduce((v,e)=>v+e.level,0)/group.length<4?1:-1;
 const events=group.map(p=>p.n);
 const fan=t.n.fan;
 const depth=Math.max(fan?2:1,...events.map(beamLevels));
 const ty=(sgn===1?Math.min:Math.max)(...group.map(p=>p.y))-stemHeight(2**(1-depth))*sgn;
 group.forEach(p=>groups.set(p.k,{sgn,ty}));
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
   s+=glyph(cancel?'natural':sharp?'sharp':'flat',dx,line-40+5*(n+(m?.cLine===3?1:m?.cLine===4?-1:f?2:0))+4,sharp&&!cancel?.026:.032);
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
function drawTuplets(points,g,voice,beams){
 const open=[];
 let out='';
 for(const p of points){
   if(!p.n.ratio&&!p.n.tri)continue;
   for(const [depth,[a,b,start,stop]] of levels(p.n).entries()){
     if(start)open[depth]=p;
     if(!stop||!open[depth])continue;
     const first=open[depth];open[depth]=null;
     const [bracket,show,side,width]=first.n.tupletStyles?.[depth]??(first.n.tri?['yes','actual','auto',1]:defaultStyle);
     const label=show==='both'?a+':'+b:show==='actual'?String(a):'';
     const slot=voice+'-'+depth,below=side==='below';
     const y=below?g.octaveTop-22-20*g.bands.below.indexOf(slot):48+20*g.bands.above.indexOf(slot);
     const x=first.x-6,z=p.x+6,mid=(x+z)/2,gap=label?Math.min(label.length*3.5+3,(z-x)/2):0;
     const hook=below?-5:5;
     out+='<g data-tuplet="'+slot+'">';
     const beam=beams.get(first.k);
     if(bracket==='yes'||bracket==='auto'&&(!beam||beam.ty!==beams.get(p.k)?.ty))
       out+=path('M'+x+' '+(y+hook)+'V'+y+'H'+(mid-gap)+'M'+(mid+gap)+' '+y+'H'+z+'v'+hook,width);
     if(label)out+=text(mid,y+4,13,label,'font-style="italic"');
     out+='</g>';
   }
 }
 return out;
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
function drawOctaves(g,voice,points){
 const {bands}=g;
 let s='';
 for(let i=0;i<points.length;i++){
   const a=points[i],shift=a.n.octave;
   if(!shift)continue;
   const above=shift>0,opening=!lineIn(a.n);
   while(i+1<points.length&&lineOut(points[i].n))i++;
   const b=points[i],closed=!lineOut(b.n);
   const y=above?46+20*(bands.above.length+bands.trills.length+bands.upperOctaves.indexOf(voice)):
     g.octaveTop+20*bands.lowerOctaves.indexOf(voice);
   const x=opening?Math.max(a.bar.left,a.x-10):a.bar.left;
   const z=closed?Math.min(b.bar.left+b.bar.width-1,b.x+b.step*.6,points[i+1]?points[i+1].x-12:Infinity):g.end-2;
   const label=({'-2':'15mb','-1':'8vb',1:'8va',2:'15ma'})[shift];
   const width=Math.max(0,Math.min(z-x-6,label.length*8));
   const start=x+width+2;
   s+='<g data-octave="'+voice+'" data-shift="'+shift+'" data-opening="'+opening+'" data-closed="'+closed+'">'+
     text(x+width/2,y+4,13,label,'font-weight="bold" font-style="italic" textLength="'+width+'" lengthAdjust="spacingAndGlyphs"')+
     '<path d="M'+start+' '+y+'H'+Math.max(start,z)+'" stroke="currentColor" stroke-dasharray="5 3"/>'+
     (closed?path('M'+z+' '+y+'v'+(above?6:-6),1.25):'')+'</g>';
 }
 return s;
}
export function system(c,g,at,j,source=false){
 const {w,h,bars,notes,line,end}=g,top=line-40;
 let ending;
 for(let i=bars[0].i-1;i>=0;i--){
   const m=c.measures?.[i];
   if(m?.endingStop)break;
   if(m?.endingStart){ending=m.endingStart;break}
 }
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
 if(m?.rehearsal)s+=text(x+52,17,14,m.rehearsal.slice(0,10),'font-weight="bold"');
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
 const layerPoints=new Map();
 // Static export and Yui's edited copy suppress controls (at=-1) but
 // must include the other voices. The reference preview remains separate.
 const includeLayers=!source||at<0;
 if(includeLayers)for(const bar of bars){
   const m=c.measures?.[bar.i];
   for(const [voice,events] of Object.entries(m?.layers??{})){
     const color=['','','#007d70','#bd5a22','#8353aa'][voice];
     const chosen=g.focus?.voice===Number(voice)&&bar.i===at?g.focus.index:-1;
     s+='<g color="'+color+'" data-voice="'+voice+'">';
     let prev=keySigns(m.fifths),key;
     let offset=0;const points=[];
     for(const [j,n] of events.entries()){
       const change=bar.changes?.get(n),level=n.r?4:n.p-(change?baseLine(change.staff):bar.base);
       const x=bar.left+bar.width*(bar.positions?.x(n)??(.08+.84*offset/sum(events)))+(bar.positions?.drums.get(n)?.offset??0);
       points.push({bar,n,level,x,y:line-level*5,i:bar.i,k:j,j,change,step:bar.width/events.length,whole:fullRest(n,events,m.meter)});
       offset+=time(n);
     }
     const layerBeams=beams(points);s+=(m.staffKind==='TAB'?tabFans(points,g.fanRows[voice]):layerBeams.s)+drawTuplets(points,g,voice,layerBeams.groups);
     for(const p of points){
       const current=bar.timeline?.notes.get(p.n)?.key;
       if(current!==key){key=current;prev=keySigns(key.inline.fifths)}
       s+=writtenChange(p,line);
       const frets=drawFrets(p,m,g,false);
       if(g.print&&p.n.slot)continue;
       s+=note(p,line,prev,p.k===chosen,layerBeams.groups.get(p.k),frets&&m.staffKind==='TAB'?m.tuning?.length??6:0,color);
       s+=frets;
     }
     for(const p of points)layerPoints.set(p.n,p);
     s+='</g>';
   }
 }
 if(includeLayers&&layerPoints.size)for(const voice of [2,3,4]){
   const lanes=c.measures.map(m=>m.layers?.[voice]??[]),all=lanes.flat();
   const color=['','','#007d70','#bd5a22','#8353aa'][voice];
   for(const link of spans(lanes)){
     const [from,to,kind,member,number=1]=link;
     const a=layerPoints.get(all[from]),b=layerPoints.get(all[to]);
     const between=kind==='slur'?all.slice(from,to+1).map(e=>layerPoints.get(e)).filter(Boolean):[];
     if(!a&&!b&&!between.length)continue;
     if(kind==='slur'&&member!=null){s+=memberSlur(c,g,voice,color,all,link,between);continue}
     const x=a?a.x+4:bars[0].left-4,z=b?b.x-4:end-1;
     const pitch=member==null?all[from].p:all[from].chord[member].p;
     const anchor=t=>!t?0:t.y-(kind==='tie'?(pitch-t.n.p)*5:0);
     const y=Math.max(anchor(a),anchor(b),...between.map(p=>p.y))+9;
     s+='<g color="'+color+'" data-link="'+voice+'-'+kind+'">'+
       path('M'+x+' '+y+'q'+(z-x)/2+' '+(kind==='tie'?10:16+(number-1)*5)+' '+(z-x)+' 0',1.5)+'</g>';
   }
 }
 const beam=beams(notes.filter(p=>c.measures?.[p.i]?.staffKind!=='TAB'));
 if(g.fanRows?.[1]!=null)s+=tabFans(notes.filter(p=>c.measures[p.i]?.staffKind==='TAB'),g.fanRows[1]);
 const wrapped=layerPoints.size||g.solo;
 if(wrapped)s+='<g class="first-voice">';
 s+=beam.s+drawTuplets(notes,g,1,beam.groups);let prev,key;
 for(const [k,p] of notes.entries()){
 s+=writtenChange(p,line);
 const current=p.bar.timeline?.notes.get(p.n)?.key;
 if(!p.j||current!==key){
   key=current;prev=keySigns(key?.inline.fifths??c.measures?.[p.i]?.fifths??0);
 }
 if(p.bar.restSpan){
   if(!p.j){
     const {width,left,restSpan}=p.bar,mid=left+width/2,len=width*.68;
     s+='<g data-rest-count="'+restSpan+'">'+path('M'+(mid-len/2)+' '+(line-20)+'h'+len,6)+
       path('M'+(mid-len/2)+' '+(line-30)+'v20m'+len+' -20v20',1.8)+text(mid,line-45,19,restSpan,'font-weight="bold"')+'</g>';
   }
   continue;
 }
 const m=c.measures?.[p.i],active=!source&&!g.focus&&at===p.i&&j===p.j;
 const frets=drawFrets(p,m,g,active),tab=frets&&m.staffKind==='TAB';
 if(g.print&&p.n.slot)continue;
 s+=note(p,line,prev,active,beam.groups.get(p.k),tab?m.tuning?.length??6:0);
 s+=frets;
 }
 if(wrapped)s+='</g>';
 // Keep open edges on continuation systems. Each voice has its own
 // baseline, below the notation and outside the linked TAB.
 let track=0;
 for(const voice of [1,2,3,4]){
   if(voice!==1&&!layerPoints.size)continue;
   const points=voice===1?notes:bars.flatMap(({i})=>(c.measures[i].layers?.[voice]??[]).map(n=>layerPoints.get(n)).filter(Boolean));
   s+=drawSlideLines(c,g,voice,points);
   s+=drawOctaves(g,voice,points);
   const trillRow=g.bands.trills.indexOf(voice);
   if(trillRow>=0){
     const y=46+(g.bands.above.length+trillRow)*20;
     for(let i=0;i<points.length;i++){
       const a=points[i];
       if(!a.n.trillPhase)continue;
       const opening=['single','start'].includes(a.n.trillPhase);
       while(i+1<points.length&&!['single','stop'].includes(points[i].n.trillPhase))i++;
       const b=points[i],closed=['single','stop'].includes(b.n.trillPhase);
       const sign=a.n.trillAlter==null?'':a.n.trillAlter===0?'♮':pitchSign(a.n.trillAlter);
       const x=opening?a.x-8:bars[0].left;
       const z=closed?Math.min(b.bar.left+b.bar.width-1,b.x+b.step*.55,points[i+1]?points[i+1].x-10:Infinity):end-2;
       const label=opening?'tr'+sign:'';
       const width=Math.max(0,Math.min(z-x-8,14+sign.length*7));
       const begin=opening?x+width:x;
       const waves=Math.max(1,Math.round((z-begin)/12));
       const d=Math.max(0,z-begin)/(4*waves);
       s+='<g data-trill="'+voice+'" data-opening="'+opening+'" data-closed="'+closed+'">'+
         (opening?text(x+width/2,y+5,14,label,'font-style="italic" font-weight="bold" textLength="'+width+'" lengthAdjust="spacingAndGlyphs"'):'')+
         path('M'+begin+' '+y+('q'+d+' -6 '+2*d+' 0t'+2*d+' 0').repeat(waves),1.6)+'</g>';
     }
   }
   if(!points.some(p=>p.n.wedgePhase))continue;
   const y=g.rampTop+track++*14;
   for(let i=0;i<points.length;i++){
     const first=points[i];
     if(!first.n.wedgePhase)continue;
     while(i+1<points.length&&points[i].n.wedgePhase!=='stop')i++;
     const last=points[i],up=first.n.wedge==='crescendo';
     const start=first.n.wedgePhase==='start',stop=last.n.wedgePhase==='stop';
     const x=start?first.x-6:bars[0].left,z=stop?Math.min(last.bar.x+last.bar.w-2,last.x+last.step*.8):end-2;
     const l=start?(up?0:5):2.5,r=stop?(up?5:0):2.5;
     s+='<g data-hairpin="'+voice+'">'+path('M'+x+' '+(y-l)+'L'+z+' '+(y-r)+'M'+x+' '+(y+l)+'L'+z+' '+(y+r),1.2)+'</g>';
   }
 }
 for(let i=0;i<notes.length;i++){
   const a=notes[i];
   if(!a.n.curvePhase)continue;
   while(i+1<notes.length&&notes[i].n.curvePhase!=='stop')i++;
   const b=notes[i],start=a.n.curvePhase==='start',stop=b.n.curvePhase==='stop';
   const y=34,x=start?a.x:bars[0].left,z=stop?Math.min(b.bar.x+b.bar.w,b.x+b.step*.75):end;
   s+='<g data-curve="'+a.n.curve+'">'+(start?text(x,y,13,a.n.curve+'.','font-style="italic"'):'')+
     '<path d="M'+(start?Math.min(x+22,z):x)+' '+y+'H'+z+'" stroke="currentColor" stroke-dasharray="5 3"/>'+
     (stop?path('M'+z+' '+y+'v6',1.1):'')+'</g>';
 }
 const eventList=c.bars.flat();
 for(const link of spans(c.bars)){
 const [a,b,type,member,number=1]=link;
 if(b<notes[0].k||a>notes.at(-1).k)continue;
 if(type==='slur'&&member!=null){
   const points=notes.filter(n=>n.k>=a&&n.k<=b);
   if(points.length)s+=memberSlur(c,g,1,'currentColor',eventList,link,points);
   continue;
 }
 const p=notes.find(n=>n.k===a),q=notes.find(n=>n.k===b),x=p?p.x+4:bars[0].left-5,z=q?q.x-4:end-1;
 const pitch=member==null?(type==='tie'?eventList[a].p:null):eventList[a].chord[member].p;
 const anchor=t=>!t?0:t.y-(pitch==null?0:(pitch-t.n.p)*5);
 const y=type==='tie'?Math.max(anchor(p),anchor(q))+8:Math.max(line+7,...notes.filter(n=>n.k>=a&&n.k<=b).map(n=>n.y+12));
 const lift=type==='tie'?8:13+5*(number-1);
 s+='<path data-link="1-'+type+'" d="M'+x+' '+y+'q'+(z-x)/2+' '+lift+' '+(z-x)+' 0q'+(x-z)/2+' '+(lift+3.6)+' '+(x-z)+' 0"/>'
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
