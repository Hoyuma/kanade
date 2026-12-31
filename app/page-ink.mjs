import {onPage,pageStroke,region,notePoint,fragments} from './alignment.mjs';
import {colors,shown,allowPen,captureInk,onPlace,answered,rubber,strokeStyle,penAttributes} from './ink.mjs';
import {strokeAs} from './pen.mjs';
import {sampleBox} from './paper.mjs';
import {uid} from './document.mjs';
import {esc} from './score.mjs';

const areas=m=>m.regions.length?m.regions:m.sampleIndex!=null?[region(sampleBox(m.sampleIndex),'sample')]:[];
const coord=n=>Number((n*1000).toFixed(3));
const path=parts=>parts.map(segment=>segment.map(({x,y},k)=>(k?'L':'M')+coord(x)+' '+coord(y)).join('')+'l.01 0').join('');

export function pageMarks(c,page,ui,ratio=1){
 const byId=new Map(c.measures.map(m=>[m.id,areas(m)]));
 let html='';
 for(const [i,a] of c.notes.entries()){
   if(!shown(a,ui))continue;
   const regions=byId.get(a.measureId);
   if(a.page!=null&&(page!==a.page||a.sourceId!==c.sourceId))continue;
   if(!regions?.length&&!a.page)continue;
   const hue=colors[a.color],attr=' data-mark="'+i+'"';
   if(a.points){
     const parts=a.page?[a.points.map(({u,v})=>({x:u,y:v}))]:pageStroke(regions,a.points).filter(p=>p[0].page===page);
     if(!parts.length)continue;
     const d=path(parts);
     html+='<path'+attr+' d="'+d+'" fill="none" '+penAttributes(a)+' stroke-linecap="round" stroke-linejoin="round"/>';
     if(ui.mode==='erase')html+='<path'+attr+' d="'+d+'" fill="none" stroke="transparent" stroke-width="18"/>';
   }else{
     const p=a.page?{x:a.u,y:a.v,page}:onPage(regions,a);
     if(p?.page!==page)continue;
     const lines=a.text.split(/\r?\n/).flatMap(s=>s.match(/.{1,40}/gu)??['']);
     const size=Math.min(19,920/(1.25*ratio*lines.length));
     const width=Math.max(...lines.map(line=>Array.from(line).length))*size;
     const x=Math.max(0,Math.min(997-width,coord(p.x)));
     const y=Math.max(size*ratio,Math.min(990-size*ratio*1.25*(lines.length-1),coord(p.y)));
     const spans=lines.map((line,row)=>'<tspan x="0" y="'+row*size*1.25+'">'+esc(line)+'</tspan>').join('');
     html+='<text'+attr+' transform="translate('+x+' '+y+') scale(1 '+ratio+')" font-family="system-ui,sans-serif" font-size="'+size+'" fill="'+hue+'" stroke="white" stroke-width="4" paint-order="stroke">'+spans+'</text>';
   }
 }
 return html;
}

const pageBoxes=(c,page)=>c.measures.flatMap((m,at)=>fragments(areas(m))
  .filter(part=>part.region.page===page).map(part=>({...part,at,id:m.id,
    center:part.region.staffTop+2*part.region.staffSpace})));
function nearest(boxes,x,y){
 let best;
 for(const box of boxes){
   const r=box.region;
   if(x<r.x||x>r.x+r.w||y<r.y||y>r.y+r.h)continue;
   if(!best||Math.abs(y-box.center)<Math.abs(y-best.center))best=box;
 }
 return best;
}
const unit=n=>Math.max(0,Math.min(1,n));
function relative(box,x,y){
 if(!box)return {u:unit(x),v:unit(y)};
 const {start,end,region:r}=box;
 return {u:unit(start+(end-start)*(x-r.x)/r.w),v:(y-r.staffTop)/r.staffSpace};
}
function project(c,page,{x,y}){
 const box=nearest(pageBoxes(c,page),x,y);
 if(!box)return null;
 const {at}=box,m=c.measures[at],point=relative(box,x,y);
 const distance=k=>Math.abs(notePoint(m.events,k,m.clef).u-point.u);
 const j=m.events.reduce((best,_,k)=>distance(k)<distance(best)?k:best,0);
 return {at,j,...point};
}
export function pageNote(c,page,point,style){
 const p=project(c,page,point);
 return p?{...style,measureId:c.measures[p.at].id,noteId:c.measures[p.at].events[p.j].id,u:p.u,v:p.v,id:uid('a')}:
   {...style,page,sourceId:c.sourceId,u:point.x,v:point.y,id:uid('a')};
}
export function pageLine(c,page,points,style){
 const marks=[],boxes=pageBoxes(c,page);
 let last,mark;
 // Clip every segment at all box edges, including when a fast stroke crosses
 // an entire measure between two pointer events.
 for(let i=1;i<Math.max(2,points.length);i++){
   const a=points[i-1],b=points[i]??a,dx=b.x-a.x,dy=b.y-a.y;
   const cuts=new Set([0,1]);
   const relevant=boxes.filter(({region:r})=>r.x+r.w>=Math.min(a.x,b.x)&&r.x<=Math.max(a.x,b.x)&&
     r.y+r.h>=Math.min(a.y,b.y)&&r.y<=Math.max(a.y,b.y));
   for(const {region:r} of relevant){
     if(dx)for(const x of [r.x,r.x+r.w])cuts.add(unit((x-a.x)/dx));
     if(dy)for(const y of [r.y,r.y+r.h])cuts.add(unit((y-a.y)/dy));
   }
   // In overlapping margins the closest staff changes halfway between
   // centers. Split there even if the pen skipped across in a single event.
   if(dy)for(const [k,box] of relevant.entries())for(let n=0;n<k;n++){
     const other=relevant[n];
     if(box.center===other.center)continue;
     const mid=(box.center+other.center)/2,t=(mid-a.y)/dy,x=a.x+t*dx;
     if(t>0&&t<1&&[box,other].every(({region:r})=>x>=r.x&&x<=r.x+r.w&&mid>=r.y&&mid<=r.y+r.h))cuts.add(t);
   }
   const order=[...cuts].sort((x,y)=>x-y);
   for(let j=1;j<order.length;j++){
     const left=order[j-1],right=order[j],mid=(left+right)/2,x=a.x+mid*dx,y=a.y+mid*dy;
     if(right-left<1e-10)continue;
     const box=nearest(relevant,x,y);
     const coord=t=>relative(box,a.x+t*dx,a.y+t*dy);
     if(!mark||box!==last){
       mark={...style,id:uid('a'),points:[coord(left)],...(box?{measureId:box.id}:{page,sourceId:c.sourceId})};
       marks.push(mark);last=box;
     }
     mark.points.push(coord(right));
   }
 }
 return marks;
}

// Only move page marks that now lie wholly inside confirmed regions.
export function bindPageInk(c,page){
 c.notes=c.notes.flatMap(a=>{
   if(a.page!==page||a.sourceId!==c.sourceId)return a;
   const {u,v,sourceId,page:oldPage,points,id,...style}=a;
   const projected=points?pageLine(c,page,points.map(p=>({x:p.u,y:p.v})),style):[pageNote(c,page,{x:u,y:v},style)];
   if(!projected.length||projected.some(n=>n.page))return a;
   projected[0].id=id;
   return projected;
 });
}

export function wirePage(svg,c,page,ui,bpm,commit,note){
 const mode=ui.mode,style={layer:'source',color:ui.color,thick:ui.thick,bpm,group:ui.group,tool:ui.tool};
 svg.innerHTML=pageMarks(c,page,ui,svg.clientWidth/svg.clientHeight);
 if(ui.stand&&!ui.standInk)return;
 const point=e=>{
   const r=svg.getBoundingClientRect(),unit=n=>Math.max(0,Math.min(1,n));
   return {x:unit((e.clientX-r.left)/r.width),y:unit((e.clientY-r.top)/r.height)};
 };
 if(ui.rubOut)rubber(svg,ui,ui.rubOut);
 if(mode==='pen'){
   svg.classList.add('draw');
   let draft,stroke,id,as;
   svg.onpointerdown=e=>{
     if(id!=null||strokeAs(e)==='erase'||!allowPen(svg,ui,e))return;
     as=strokeAs(e);captureInk(svg,e);id=e.pointerId;
     draft=[point(e)];stroke=document.createElementNS(svg.namespaceURI,'path');
     for(const [key,value] of Object.entries({fill:'none',...strokeStyle(as?{...ui,tool:as}:ui),d:path([draft])}))stroke.setAttribute(key,value);
     svg.append(stroke);
   };
   svg.onpointermove=e=>{
     if(e.pointerId!==id)return;
     draft.push(point(e));stroke.setAttribute('d',path([draft]));
   };
   svg.onpointerup=e=>{
     if(e.pointerId!==id)return;
     draft.push(point(e));id=null;commit(pageLine(c,page,draft,as?{...style,tool:as}:style));
   };
   svg.onlostpointercapture=svg.onpointercancel=e=>{if(e.pointerId===id){id=null;stroke.remove()}};
 }else{const press=e=>{
   const mark=e.target.closest('[data-mark]');
   if(mark)return note(null,'source',+mark.dataset.mark);
   if(mode==='text'||mode==='stamp')note({newMark:pageNote(c,page,point(e),style)},'source');
 };if(['text','stamp'].includes(mode))onPlace(svg,press);svg.onclick=e=>{if(answered()){e.stopPropagation();return}press(e)}}
}
