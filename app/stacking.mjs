// Vertical order of everything around the notes. Each sign is placed against
// the outline already occupied at its own width, from the notehead outwards:
// articulation, slur, fingering and bowing, tuplet, fermata, lines, text above;
// articulation, slur, tuplet, dynamics, figures, lyrics below.
import signs from './signs.mjs';
import {esc,pitchSign} from './score.mjs';
import {marksOf} from './model.mjs';
import {beatLabel,playingMarks} from './expression.mjs';
import {techniqueLabel} from './techniques.mjs';
import {levels,defaultStyle} from './rhythm.mjs';

// One staff space is 10 units; the font has 250 units per staff space.
const k=.04;
export const signBox=name=>signs[name].slice(0,4).map(v=>v*k);
export const sign=(name,x,y,size=1,extra='')=>'<path '+extra+' transform="translate('+(+x.toFixed(2))+' '+(+y.toFixed(2))+') scale('+k*size+' '+-k*size+')" d="'+signs[name][4]+'"/>';
const middle=(name,x,y,size=1,extra='')=>{const [a,,b]=signBox(name);return sign(name,x-(a+b)/2*size,y,size,extra)};
const wide=/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/;
export const textWidth=(s,size)=>Array.from(String(s)).reduce((n,c)=>n+(wide.test(c)?1:/[ilj.,'|:; ]/.test(c)?.3:/[mwMW♩]/.test(c)?.8:.53),0)*size;
const text=(x,y,size,label,extra='')=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" '+extra+'>'+esc(label)+'</text>';
const path=(d,size=1)=>'<path d="'+d+'" stroke="currentColor" stroke-width="'+size+'" fill="none"/>';

const advance={p:318,m:425,f:232,r:205,s:185,z:235,n:290};
const dynamicWidth=s=>[...s].reduce((n,c)=>n+advance[c],0)*k;
export function dynamicSign(s,x,y){
 if(![...s].every(c=>advance[c]))return text(x,y,19,s,'text-anchor="middle" font-weight="bold" font-style="italic" data-dyn="'+esc(s)+'"');
 let at=x-dynamicWidth(s)/2,out='';
 for(const c of s){out+=sign(c,at,y);at+=advance[c]*k}
 return '<g data-dyn="'+s+'"><title>'+s+'</title>'+out+'</g>';
}

class Skyline{
 constructor(dir){this.dir=dir;this.rows=[]}
 add(a,b,y){this.rows.push([a,b,y])}
 // The outermost occupied height between a and b, or the given limit.
 at(a,b,limit){
   let y=limit;
   for(const [l,r,v] of this.rows)if(l<b&&r>a&&(this.dir<0?v<y:v>y))y=v;
   return y;
 }
 extreme(limit){return this.at(-Infinity,Infinity,limit)}
}

// Accidentals of one chord. Members closer than a sixth use another column.
export function noteSigns(n,level,prev,drums){
 const list=[];
 for(const t of [n,...n.chord??[]]){
   if(t.drum!=null){prev.set(t.p,t.a);continue}
   const l=level+t.p-n.p;
   if((prev.get(t.p)||0)!==t.a||t===n&&n.courtesy)list.push({a:t.a,l,courtesy:t===n&&!!n.courtesy});
   prev.set(t.p,t.a);
 }
 const second=(n.chord??[]).some(t=>Math.abs(t.p-n.p)<=1)&&!drums;
 const columns=[];
 for(const item of list.sort((a,b)=>b.l-a.l)){
   let c=0;
   while(columns[c]?.some(l=>Math.abs(l-item.l)<6))c++;
   (columns[c]??=[]).push(item.l);
   item.column=c;
 }
 const names={'-2':'doubleFlat','-1':'flat',0:'natural',1:'sharp',2:'doubleSharp'};
 const width=item=>(names[item.a]?signBox(names[item.a])[2]:18)+(item.courtesy?10:0);
 let edge=second?17.5:7.5;
 for(let c=0;c<columns.length;c++){
   const members=list.filter(i=>i.column===c),w=Math.max(...members.map(width));
   for(const i of members){i.name=names[i.a];i.dx=-(edge+width(i));i.w=width(i)}
   edge+=w+2;
 }
 return list;
}
export function drawSigns(list,x,line){
 return list.map(({a,l,name,dx,w,courtesy})=>{
   const y=line-l*5;
   if(!name)return text(x+dx,y+5,14,pitchSign(a),'text-anchor="start"');
   if(!courtesy)return sign(name,x+dx,y);
   return text(x+dx-1,y+6,19,'(','text-anchor="start"')+sign(name,x+dx+5,y)+text(x+dx+w-5,y+6,19,')','text-anchor="start"');
 }).join('');
}

const near={staccato:'staccato',staccatissimo:'staccatissimo',tenuto:'tenuto','detached-legato':'portato',accent:'accent','strong-accent':'marcato',stress:'stress',unstress:'unstress'};
const nearOrder=Object.keys(near);
const outside=new Set(['accent','strong-accent','stress','unstress','staccatissimo']);
const ornaments={trill:'trill',turn:'turn','inverted-turn':'turnInverted',mordent:'mordent','inverted-mordent':'prall'};
const others=['up-bow','down-bow'];

/** Place marks for every lane. Coordinates are absolute for the given line. */
export function arrange(c,g,lanes,{lines,hairpins}={}){
 const {line}=g,topLine=line-40,up=new Skyline(-1),down=new Skyline(1),shared=lanes.filter(l=>l.points.length).length>1;
 const clampX=(x,w)=>Math.max(2,Math.min(x,(g.end??Infinity)-w-2));
 for(const lane of lanes){
   lane.extra='';
   for(const p of lane.points){
     p.marks='';
     const {n,x,y}=p;
     p.high=p.low=y;
     if(n.slot||p.bar.restSpan)continue;
     if(p.tab){up.add(x-9,x+9,line-Math.max(40,(p.tab-1)*10)-6);down.add(x-9,x+9,line+6);continue}
     if(n.r){up.add(x-8,x+8,line-32);down.add(x-8,x+8,line-7);continue}
     for(const t of n.chord??[]){const v=y-5*(t.p-n.p);p.high=Math.min(p.high,v);p.low=Math.max(p.low,v)}
     const span=n.chord?.some(t=>Math.abs(t.p-n.p)<=1)?17:7;
     up.add(x-span,x+span,p.high-6);down.add(x-span,x+span,p.low+6);
     for(const s of p.signs??[]){up.add(x+s.dx,x+s.dx+s.w,line-5*s.l-14);down.add(x+s.dx,x+s.dx+s.w,line-5*s.l+(s.a<0?7:14))}
     if(n.d<8){
       const flagged=!p.beam&&n.d<=1?12:1.5;
       (p.sgn>0?up:down).add(p.tx-1.5,p.tx+flagged,p.ty-p.sgn*(p.beam?2.5:0));
     }
     let before=n.graces?.filter(g=>!g.after).length??0,after=0;
     for(const g of n.graces??[]){
       const gx=g.after?x+22+22*after++:x-22*before--,gy=y-5*(g.p-n.p);
       up.add(gx-8,gx+14,gy-22);down.add(gx-8,gx+8,gy+5);
     }
     if(n.grace){const gy=y-5*n.grace,gx=n.afterGrace?x+15:x-(n.a?26:16);up.add(gx-6,gx+12,gy-21);down.add(gx-6,gx+6,gy+4)}
   }
   for(let i=0;i<lane.points.length;i++){
     const a=lane.points[i];
     if(!a.beam||a.beam.first!==a)continue;
     const z=a.beam.last;
     (a.beam.sgn>0?up:down).add(a.tx,z.tx,a.beam.ty-a.beam.sgn*2.5);
   }
 }
 // 1. Articulations belong to the notehead side, opposite the stem.
 for(const lane of lanes)for(const p of lane.points){
   const {n,x}=p;
   if(n.r||n.slot||p.bar.restSpan)continue;
   const list=marksOf(n).filter(m=>near[m]);
   if(n.short)list.push(n.short==='stroke'?'stroke':'staccatissimo');
   if(!list.length)continue;
   const stemless=n.d>=8,voiceAbove=shared?lane.voice%2===1:null;
   const above=p.tab?true:voiceAbove??(stemless?p.level>=4:p.sgn<0);
   for(const mark of list.sort((a,b)=>nearOrder.indexOf(a)-nearOrder.indexOf(b))){
     const top=n.artSide?n.artSide==='above':above||mark==='strong-accent'&&!shared,sky=top?up:down,dir=top?-1:1;
     const name=mark==='stroke'?null:near[mark]+(top?'Above':'Below');
     const [,b,,t]=name?signBox(name):[0,0,0,9],height=t-b;
     const w=name?(signBox(name)[2]-signBox(name)[0])/2+.5:2;
     const edge=sky.at(x-w,x+w,top?p.high-6:p.low+6);
     let centre=edge+dir*(4+(outside.has(mark)||mark==='stroke'?height/2:1));
     if(outside.has(mark)||mark==='stroke')centre=top?Math.min(centre,topLine-4-height/2):Math.max(centre,line+4+height/2);
     else if(centre>topLine-3&&centre<line+3){
       // Inside the staff a dot or dash sits in the middle of a space.
       const step=(line-centre)/10,slot=top?Math.ceil(step-.5-1e-6)+.5:Math.floor(step-.5+1e-6)+.5;
       centre=line-slot*10;
     }
     p.marks+=name?middle(name,x,top?centre+height/2+(b>0?b:0):centre-height/2,1,'data-art="'+mark+'"'):path('M'+x+' '+(centre-4.5)+'v9',2.2);
     sky.add(x-w,x+w,centre+dir*height/2);
   }
 }
 // 2. Slurs hug the notes on the head side, or lie above for mixed stems.
 for(const lane of lanes){
   const all=lane.events??[],byEvent=new Map(lane.points.map(p=>[p.n,p]));
   for(const [from,to,kind,member,number=1] of lane.links??[]){
     if(kind!=='slur'||member!=null)continue;
     const between=all.slice(from,to+1).map(e=>byEvent.get(e)).filter(Boolean);
     if(!between.length)continue;
     const a=byEvent.get(all[from]),b=byEvent.get(all[to]);
     const sounding=between.filter(p=>!p.n.r);
     const side=all[from].slurSide;
     const below=side?side==='below':shared?lane.voice%2===0:sounding.length>0&&sounding.every(p=>p.sgn>0&&p.n.d<8);
     const sky=below?down:up,dir=below?1:-1;
     const x=a?a.x+(a.beam||a.n.d>=8||below===a.sgn>0?0:3):g.bars[0].left-5,z=b?b.x:g.end-1;
     const limit=below?-Infinity:Infinity;
     const end=(p,edge)=>p?sky.at(p.x-4,p.x+4,limit)+dir*4:edge;
     const crest=sky.at(x,z,limit);
     let y=end(a,crest+dir*4),v=end(b,crest+dir*4);
     const ridge=(below?Math.max(crest,y,v):Math.min(crest,y,v))+dir*Math.min(13,5+(z-x)*.03);
     const control=(ridge-.125*(y+v))/.75,inset=Math.min((z-x)*.25,40);
     const curve=h=>'C'+(x+inset)+' '+(h)+' '+(z-inset)+' '+(h)+' '+z+' '+v;
     lane.extra+='<g data-link="'+lane.voice+'-slur" data-side="'+(below?'below':'above')+'"><path d="M'+x+' '+y+curve(control)+
       'C'+(z-inset)+' '+(control+dir*2.6)+' '+(x+inset)+' '+(control+dir*2.6)+' '+x+' '+y+'Z" stroke="currentColor" stroke-width=".7"/></g>';
     for(let i=0;i<12;i++){
       const t=i/12,s=(i+1)/12,at=q=>[(1-q)**3*x+3*(1-q)**2*q*(x+inset)+3*(1-q)*q*q*(z-inset)+q**3*z,((1-q)**3)*y+3*(1-q)*q*control+q**3*v];
       const [l,m]=at(t),[r,o]=at(s);
       sky.add(l,r,below?Math.max(m,o)+2:Math.min(m,o)-2);
     }
   }
 }
 const above=(p,label,size,extra='',anchor='middle')=>{
   const w=textWidth(label,size),x=anchor==='middle'?p.x-w/2:clampX(p.x-6,w);
   const y=up.at(x-2,x+w+2,topLine-2)-4;
   p.marks+=text(anchor==='middle'?p.x:x,y,size,label,'text-anchor="'+anchor+'" '+extra);
   up.add(x-2,x+w+2,y-size*.78);
   return {x,y,w};
 };
 const over=(p,name,x=p.x,extra='')=>{
   const [a,b,r,t]=signBox(name),w=(r-a)/2+1;
   const y=up.at(x-w,x+w,topLine-1)-4+Math.min(0,b);
   p.marks+=middle(name,x,y,1,extra);up.add(x-w,x+w,y-t);
 };
 const under=(p,name,extra='')=>{
   const [a,b,r,t]=signBox(name),w=(r-a)/2+1,y=down.at(p.x-w,p.x+w,line+1)+4-Math.min(0,b);
   p.marks+='<g '+extra+' transform="translate(0 '+2*y+') scale(1 -1)">'+middle(name,p.x,y)+'</g>';down.add(p.x-w,p.x+w,y+t);
 };
 // 3. Fingering, bowing and ornaments stay attached to one note.
 for(const lane of lanes)for(const p of lane.points){
   const {n}=p;
   if(n.slot||p.bar.restSpan)continue;
   if(n.finger&&!n.subFinger)above(p,n.finger,14);
   const strings=!p.tab&&[n.string?n.string+'弦':'',n.fret!=null?n.fret+'F':''].filter(Boolean).join(' ');
   if(strings)above(p,strings,12);
   if(n.tech)above(p,playingMarks[n.tech],15);
   if(others.includes(n.bow))over(p,n.bow==='up-bow'?'upBow':'downBow',p.x,'data-bow="'+n.bow+'"');
   for(const mark of marksOf(n))if(ornaments[mark])over(p,ornaments[mark],p.x,'data-art="'+mark+'"');
   if(n.vibrato||n.ornament&&!n.trillPhase){
     const label=({trill:'tr',picking:'trem.',prall:'𝆗',up:'↗tr',down:'↘tr'})[n.ornament]??'vib.';
     const w=Math.max(24,p.step*.7),y=up.at(p.x-6,p.x+w,topLine-2)-4;
     p.marks+=n.ornament==='prall'?middle('prall',p.x,y):text(p.x-4,y,14,label,'text-anchor="start" font-style="italic"')+
       path('M'+(p.x+textWidth(label,14))+' '+(y-4)+'q3 -5 6 0t6 0'.repeat(Math.max(1,Math.floor((w-textWidth(label,14))/12))));
     up.add(p.x-6,p.x+w,y-12);
   }
 }
 // 4. Tuplets enclose their notes with every attached sign, inner levels first.
 for(const lane of lanes){
   const groups=[],open=[];
   for(const p of lane.points){
     if(!p.n.ratio&&!p.n.tri)continue;
     for(const [depth,[a,b,start,stop]] of levels(p.n).entries()){
       if(start)open[depth]=p;
       if(!stop||!open[depth])continue;
       groups.push({depth,a,b,first:open[depth],last:p});open[depth]=null;
     }
   }
   for(const {depth,a,b,first,last} of groups.sort((x,y)=>y.depth-x.depth)){
     const inside=lane.points.slice(lane.points.indexOf(first),lane.points.indexOf(last)+1),notes=inside.filter(p=>!p.n.r);
     const [bracket,show,side,width]=first.n.tupletStyles?.[depth]??(first.n.tri?['auto','actual','auto',1]:defaultStyle);
     const label=show==='both'?a+':'+b:show==='actual'?String(a):'';
     const beamed=first.beam&&first.beam===last.beam&&first.beam.first===first&&first.beam.last===last;
     const below=side==='below'||side==='auto'&&(shared?lane.voice%2===0:notes.length>0&&notes.every(p=>p.sgn<0&&!p.tab)&&beamed);
     const sky=below?down:up,dir=below?1:-1,x=first.x-7,z=last.x+7,mid=(x+z)/2;
     lane.extra+='<g data-tuplet="'+lane.voice+'-'+depth+'">';
     const lineShown=bracket==='yes'||bracket==='auto'&&!beamed;
     if(lineShown||label){
       const w=label?textWidth(label,14)/2+3:0,from=lineShown?x:mid-w,to=lineShown?z:mid+w;
       const y=sky.at(from,to,below?line+2:topLine-2)+dir*(lineShown?10:9);
       if(lineShown){
         const gap=Math.min(w,(z-x)/2),hook=-dir*5.5;
         lane.extra+=path('M'+x+' '+(y+hook)+'V'+y+'H'+(mid-gap)+'M'+(mid+gap)+' '+y+'H'+z+'v'+hook,width);
       }
       if(label)lane.extra+=text(mid,y+4.8,14,label,'text-anchor="middle" font-style="italic" font-weight="bold"');
       if(lineShown)sky.add(from,to,y);
       if(label)sky.add(mid-w,mid+w,y+dir*6);
     }
     lane.extra+='</g>';
   }
 }
 // 5. Pauses, then continuous lines, then words with the tempo outermost.
 for(const lane of lanes)for(const p of lane.points){
   const {n}=p;
   if(n.slot||p.bar.restSpan)continue;
   if(marksOf(n).includes('fermata')){
     const name=n.fermataShape==='angled'?'fermataShort':n.fermataShape?'fermataLong':'fermata';
     n.artSide==='below'?under(p,name,'data-art="fermata"'):over(p,name,p.x,'data-art="fermata"');
   }
   for(const mark of marksOf(n))if(mark==='breath-mark'||mark==='caesura')
     over(p,mark==='caesura'?'caesura':'breath',p.x+Math.min(p.step*.42,18),'data-art="'+mark+'"');
 }
 if(lines)for(const lane of lanes)for(const item of lines(lane)){
   const {x,z,below=false,height=9,draw}=item,sky=below?down:up;
   const y=sky.at(x,z,below?line+4:topLine-3)+(below?height+3:-6);
   lane.extra+=draw(y);sky.add(x,z,below?y+5:y-height);
 }
 for(const lane of lanes)for(const p of lane.points){
   const {n}=p;
   if(n.slot||p.bar.restSpan)continue;
   const mark=techniqueLabel(n);
   if(mark)above(p,mark,14,'font-weight="bold"','start');
   if(n.effect)above(p,n.effect,14,'','start');
   if(n.motif)above(p,'𝄎 音型 '+n.motif,13,'','start');
   if(n.beatPattern)above(p,'𝄎 '+n.beatPattern+'拍',13,'','start');
   if(n.soundName)above(p,n.soundName,14,'','start');
   for(const label of [n.curve&&!n.curvePhase&&n.curve+'.',n.staffLine,n.systemLine,n.line&&' ']){
     if(!label)continue;
     const w=Math.max(p.step*.7,textWidth(label,14)+8),x=clampX(p.x-4,w),y=up.at(x,x+w,topLine-2)-7;
     p.marks+=text(x,y,14,label,'text-anchor="start"'+(label===n.systemLine?' font-weight="bold"':''))+
       path('M'+x+' '+(y+3)+'H'+(x+w)+(n.line==='arrow'?'l-5 -3m5 3l-5 3':n.line?'':'v5'));
     up.add(x,x+w,y-12);
   }
   if(n.harmony)above(p,n.harmony,16,'font-weight="bold"');
 }
 for(const lane of lanes)for(const p of lane.points){
   const {n}=p;
   if(n.slot||p.bar.restSpan)continue;
   if(n.systemText)above(p,n.systemText,15,'font-weight="bold"','start');
   const tempo=n.tempo||n.metric,label=[n.cue?'cue':'',tempo?beatLabel(n):'',n.words].filter(Boolean).join(' ');
   if(label)above(p,label,tempo?16:15,tempo?'font-weight="bold"':'font-style="italic"','start');
 }
 // Below the staff: dynamics share one height with the hairpins they join.
 const floor=line+4;
 for(const lane of lanes){
   const dynamics=lane.points.filter(p=>!p.n.slot&&(p.n.dyn||p.n.extraDynamics?.length||p.n.wedge&&!p.n.wedgePhase));
   for(const p of dynamics){
     const {n,x}=p,list=[...n.extraDynamics??[],n.dyn].filter(Boolean),w=list.reduce((s,d)=>s+([...d].every(c=>advance[c])?dynamicWidth(d):textWidth(d,19))+4,0);
     const wedge=n.wedge&&!n.wedgePhase,end=wedge?Math.min(p.bar.x+p.bar.w-3,x+p.step*.9):x;
     const y=down.at(x-w/2-2,Math.max(x+w/2+2,end),floor)+15;
     let at=x-w/2;
     for(const d of list){const s=[...d].every(c=>advance[c])?dynamicWidth(d):textWidth(d,19);p.marks+=dynamicSign(d,at+s/2,y);at+=s+4}
     if(wedge){
       const from=list.length?x+w/2+3:x-7,rise=n.wedge==='crescendo',v=y-4;
       p.marks+=path('M'+(rise?end:from)+' '+(v-4.5)+'L'+(rise?from:end)+' '+v+'L'+(rise?end:from)+' '+(v+4.5),1.25);
     }
     down.add(x-w/2-2,Math.max(x+w/2+2,end),y+6);
     if(list.length)p.dynamic=[x-w/2-3,x+w/2+3,y-4];
   }
 }
 // A hairpin starts after its first dynamic and stops before the next one.
 if(hairpins)for(const lane of lanes)for(const {first,last,next,x:from,z:to,left,right} of hairpins(lane)){
   const x=from==null?first.dynamic?.[1]??first.x-6:from;
   const z=Math.max(x+8,to==null?last.dynamic&&last!==first?last.dynamic[0]:Math.min(last.bar.x+last.bar.w-3,last.x+last.step*.8,(next?.dynamic?.[0]??Infinity)):to);
   const y=Math.max(down.at(x,z,floor)+8,first.dynamic?.[2]??0,last.dynamic?.[2]??0,next?.dynamic?.[2]??0);
   lane.extra+='<g data-hairpin="'+lane.voice+'">'+path('M'+x+' '+(y-left)+'L'+z+' '+(y-right)+'M'+x+' '+(y+left)+'L'+z+' '+(y+right),1.25)+'</g>';
   down.add(x,z,y+6);
 }
 for(const lane of lanes)for(const p of lane.points){
   const {n,x,step}=p;
   if(n.pedal){
     const w=Math.max(30,step*.8),y=down.at(x-8,x+w,floor)+(n.pedal==='line'?6:18);
     p.marks+=n.pedal==='line'?path('M'+(x-7)+' '+y+'v6h'+w+'v-6',1.5):sign('pedal',x-8,y,.7)+sign('pedalUp',x+Math.max(26,step*.55),y,.7);
     down.add(x-8,x+w,y+8);
   }
   if(n.figures)n.figures.split(' ').forEach(v=>{
     const w=textWidth(v,13)/2,y=down.at(x-w,x+w,floor)+13;
     p.marks+=text(x,y,13,v,'text-anchor="middle"');down.add(x-w,x+w,y+2);
   });
 }
 for(const lane of lanes){
   const sung=lane.points.filter(p=>p.n.lyric);
   if(!sung.length)continue;
   const y=Math.max(...sung.map(p=>{const w=textWidth(p.n.lyric,14)/2;return down.at(p.x-w,p.x+w,line+20)}))+15;
   for(const p of sung){
     const w=textWidth(p.n.lyric,14)/2;
     p.marks+=text(p.x,y,14,p.n.lyric,'text-anchor="middle"');down.add(p.x-w,p.x+w,y+4);
   }
 }
 return {top:up.extreme(topLine),bottom:down.extreme(line)};
}
