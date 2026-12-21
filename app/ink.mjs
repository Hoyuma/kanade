import {inRow} from './alignment.mjs';
import {locate} from './system.mjs';
import {esc} from './score.mjs';
export const colors=['#be3f37','#185ca1','#17694e','#303238'];
const xy=(svg,e)=>{
 const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
 return {x:p.x,y:p.y}
};
export const pos=(g,p)=>{
 const b=g.bars.find(b=>p.measureId?b.id===p.measureId:b.i===p.at);
 if(!b)return null;
 if(p.measureId)return inRow(b,g.line,p);
 const x=Number.isFinite(p.musicX)&&p.musicX>=0?b.left+p.musicX*b.width:b.x+p.x*b.w;
 return [x,p.y+g.line]
};
export function trace(g,points){
 let d='',move=true;
 for(const p of points){
 const pt=pos(g,p);
 if(!pt){move=true;continue}
 const [x,y]=pt;
 d+=(move?'M':'L')+x.toFixed(2)+' '+y.toFixed(2);
 if(move)d+='l.01 0';
 move=false
 }
 return d
}
export function drawMarks(c,g,layer,mode){
 let s='';
 for(const [i,n] of c.notes.entries()){
 if(!g.bars.some(b=>b.id===n.measureId))continue;
 if(n.points){
 const d=trace(g,n.points.map(p=>({...p,measureId:n.measureId})));
 if(d)s+='<path data-mark="'+i+'" d="'+d+'" fill="none" stroke="'+colors[n.color||0]+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+(n.thick?4:2.15)+'"/>'+(mode==='erase'?'<path data-mark="'+i+'" d="'+d+'" fill="none" stroke="transparent" stroke-width="16"/>':'')
 }else{
 const pt=pos(g,n);
 if(!pt)continue;
 let [x,y]=pt;x=Math.max(3,Math.min(g.w-35,x));y=Math.max(14,Math.min(g.h-4,y));
 const len=Math.max(2,Math.floor((g.w-x)/13)),txt=Array.from(n.text);
 s+='<text data-mark="'+i+'" x="'+x+'" y="'+y+'" font-size="13" font-family="system-ui,sans-serif" fill="'+colors[n.color||0]+'" text-anchor="start" stroke="#fff" stroke-width="3" paint-order="stroke">'+esc(txt.slice(0,len).join('')+(txt.length>len?'…':''))+'<title>'+esc(n.text)+'</title></text>'
 }
 }
 return s
}
export function wire(svg,g,layer,c,ui,commit,note,input){
 const mode=ui.mode,target=svg.querySelector('.marks');
 target.innerHTML=drawMarks(c,g,layer,mode);
 const point=e=>{const p=xy(svg,e),q=locate(g,p.x,p.y);return q};
 svg.classList.toggle('draw',mode==='pen');
 if(mode==='pen'){
 let draft,id,stroke;
 svg.onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0||id!=null)return;
 const p=point(e);if(!p)return;
 e.preventDefault();id=e.pointerId;svg.setPointerCapture(id);draft=[p];
 stroke=document.createElementNS(svg.namespaceURI,'path');
 for(const [k,v] of Object.entries({fill:'none',stroke:colors[ui.color],'stroke-linecap':'round','stroke-linejoin':'round','stroke-width':ui.thick?4:2.15,d:trace(g,draft)}))stroke.setAttribute(k,v);
 target.append(stroke)
 };
 svg.onpointermove=e=>{
 if(id!==e.pointerId)return;
 const p=point(e);if(!p)return;
 const last=draft.at(-1);
 if(last.at===p.at&&Math.abs(p.x-last.x)<.001&&Math.abs(p.y-last.y)<.25)return;
 draft.push(p);stroke.setAttribute('d',trace(g,draft));
 };
 svg.onpointercancel=e=>{if(id===e.pointerId){id=null;stroke?.remove()}};
 svg.onpointerup=e=>{if(e.pointerId!==id)return;const end=point(e);if(end)draft.push(end);id=null;commit({at:draft[0].at,j:draft[0].j,layer,points:draft,color:ui.color,thick:ui.thick})};
 }
 svg.onclick=e=>{
 const m=e.target.closest('[data-mark]'),p=point(e);
 if(m&&mode!=='pen'){e.stopPropagation();note(p,layer,+m.dataset.mark);return}
 if(mode==='select'&&layer==='edit'&&e.target.closest('[data-do]'))return;
 e.stopPropagation();
 if(!p||mode==='pen'||mode==='erase')return;
 if(mode==='text')note(p,layer);
 else input(p,layer)
 }
}
