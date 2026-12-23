import {inRow} from './alignment.mjs';
import {locate} from './system.mjs';
import {esc} from './score.mjs';
export const colors=['#be3f37','#185ca1','#17694e','#303238'];
export const inkGroups={self:'自分用',ensemble:'合奏',lesson:'レッスン'};
export const shown=(a,u)=>!u?.solo||(a.group??'self')===u.group;
export function strokeStyle(a){
 const thick=!!a.thick;
 if(a.tool==='pencil')return {stroke:'#45413e','stroke-opacity':.8,'stroke-width':thick?2:1.15};
 if(a.tool==='marker')return {stroke:['#ffab34','#48cdfa','#4ad970','#ffee28'][a.color],'stroke-opacity':.42,'stroke-width':thick?23:13};
 return {stroke:colors[a.color??0],'stroke-width':thick?4:2.15};
}
export const penAttributes=a=>Object.entries(strokeStyle(a)).map(([k,v])=>k+'="'+v+'"').join(' ');

// A pen and a palm can both be primary pointers. Lock the entire folio for
// the stroke, including other systems and the space between them.
const activeInk=new WeakMap();
export function captureInk(svg,e){
 const pane=svg.closest('.folio');
 e.preventDefault();
 svg.setPointerCapture(e.pointerId);
 activeInk.set(pane,e.pointerId);
 pane.classList.add('inking');
 const events=['pointerup','pointercancel','lostpointercapture'];
 const end=ev=>{
   if(ev.pointerId!==e.pointerId)return;
   events.forEach(name=>svg.removeEventListener(name,end));
   activeInk.delete(pane);
   pane.classList.remove('inking');
 };
 events.forEach(name=>svg.addEventListener(name,end));
}

// touch-action is fixed before pointerdown. Scroll manually in pen-only mode
// so a stylus can still draw without native panning cancelling its stroke.
export function allowPen(svg,ui,e){
 const pane=svg.closest('.folio');
 if(!e.isPrimary||e.button!==0||activeInk.has(pane))return false;
 if(e.pointerType==='pen'&&!ui.stylus){
   ui.stylus=true;
   const control=document.querySelector('[data-do="stylus"]');
   control?.classList.add('on');
 }
 if(e.pointerType!=='touch'||!ui.stylus)return true;
 const x=pane.scrollLeft,y=pane.scrollTop;
 svg.setPointerCapture(e.pointerId);
 const scroll=ev=>{
   if(ev.pointerId!==e.pointerId)return;
   if(activeInk.has(pane))return end(ev);
   pane.scrollTo(x+e.clientX-ev.clientX,y+e.clientY-ev.clientY);
 };
 const end=ev=>{
   if(ev.pointerId!==e.pointerId)return;
   svg.removeEventListener('pointermove',scroll);
   svg.removeEventListener('lostpointercapture',end);
 };
 svg.addEventListener('pointermove',scroll);
 svg.addEventListener('lostpointercapture',end);
 return false;
}
const xy=(svg,e)=>{
 const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
 return {x:p.x,y:p.y}
};
export const pos=(g,p)=>{
 const b=g.bars.find(b=>p.measureId?b.id===p.measureId:b.i===p.at);
 if(!b)return null;
 if(p.measureId)return inRow(b,g.line,p);
 const x=Number.isFinite(p.musicX)&&p.musicX>=0?inRow(b,g.line,{u:p.musicX,v:0})[0]:b.x+p.x*b.w;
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
export function drawMarks(c,g,layer,mode,ui){
 let s='';
 for(const [i,n] of c.notes.entries()){
 if(!shown(n,ui)||n.page)continue;
 if(!g.bars.some(b=>b.id===n.measureId))continue;
 if(n.points){
 const d=trace(g,n.points.map(p=>({...p,measureId:n.measureId})));
 if(d)s+='<path data-mark="'+i+'" d="'+d+'" fill="none" '+penAttributes(n)+' stroke-linecap="round" stroke-linejoin="round"/>'+(mode==='erase'?'<path data-mark="'+i+'" d="'+d+'" fill="none" stroke="transparent" stroke-width="16"/>':'')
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
 if(ui.stand&&!ui.standInk){target.innerHTML=drawMarks(c,g,layer,'select',ui);return}
 if(ui.layout!=='page')target.innerHTML=drawMarks(c,g,layer,mode,ui);
 const point=e=>{const p=xy(svg,e),q=locate(g,p.x,p.y);return q};
 svg.classList.toggle('draw',mode==='pen');
 if(mode==='pen'&&ui.layout!=='page'){
 let draft,id,stroke;
 svg.onpointerdown=e=>{
 if(id!=null||!allowPen(svg,ui,e))return;
 const p=point(e);if(!p)return;
 captureInk(svg,e);id=e.pointerId;draft=[p];
 stroke=document.createElementNS(svg.namespaceURI,'path');
 for(const [k,v] of Object.entries({fill:'none',...strokeStyle(ui),'stroke-linecap':'round','stroke-linejoin':'round',d:trace(g,draft)}))stroke.setAttribute(k,v);
 target.append(stroke)
 };
 svg.onpointermove=e=>{
 if(id!==e.pointerId)return;
 const p=point(e);if(!p)return;
 const last=draft.at(-1);
 if(last.at===p.at&&Math.abs(p.x-last.x)<.001&&Math.abs(p.y-last.y)<.25)return;
 draft.push(p);stroke.setAttribute('d',trace(g,draft));
 };
 svg.onlostpointercapture=svg.onpointercancel=e=>{if(id===e.pointerId){id=null;stroke?.remove()}};
 svg.onpointerup=e=>{if(e.pointerId!==id)return;const end=point(e);if(end)draft.push(end);id=null;commit({at:draft[0].at,j:draft[0].j,layer,points:draft,color:ui.color,thick:ui.thick})};
 }
 svg.onclick=e=>{
 const m=e.target.closest('[data-mark]'),p=point(e);
 if(m&&mode!=='pen'){e.stopPropagation();note(p,layer,+m.dataset.mark);return}
 if(mode==='select'&&layer==='edit'&&e.target.closest('[data-do]'))return;
 e.stopPropagation();
 if(!p||mode==='pen'||mode==='erase')return;
 if(mode==='text'||mode==='stamp')note(p,layer);
 else input(p,layer)
 }
}
