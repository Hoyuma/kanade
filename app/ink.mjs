import {inRow} from './alignment.mjs';
import {locate} from './system.mjs';
import {esc} from './score.mjs';
import {inkDown,strokeAs,trail} from './pen.mjs';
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
 if(!inkDown(e)||activeInk.has(pane))return false;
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
/** Words and signs are placed when the pen or the finger is let go. A click alone would
 *  not do: a pen that slips a little makes none. fn gets what a click would have given. */
let placed=-1e9;
export function onPlace(svg,fn){
 let t=null;
 svg.addEventListener('pointerdown',e=>{t=inkDown(e)&&strokeAs(e)!=='erase'?{id:e.pointerId,x:e.clientX,y:e.clientY,at:e.timeStamp}:null});
 svg.addEventListener('pointercancel',()=>{t=null});
 svg.addEventListener('pointerup',e=>{const d=t;t=null;if(d?.id!==e.pointerId||Math.hypot(e.clientX-d.x,e.clientY-d.y)>24||e.timeStamp-d.at>1500)return;placed=performance.now();e.stopPropagation();fn(e)});
}
/** The click that follows such a press has been answered already. */
export const answered=()=>performance.now()-placed<700;
/** Rubbing out: every mark under the pen goes when it is lifted, as one step. marks() are the drawn ones. */
export function rubber(svg,ui,done){
 svg.addEventListener('pointerdown',e=>{
   if(!inkDown(e)||strokeAs(e)!=='erase'&&!(ui.mode==='erase'&&!(e.pointerType==='touch'&&ui.stylus)))return;
   const pane=svg.closest('.folio');if(activeInk.has(pane))return;e.stopImmediatePropagation();captureInk(svg,e);const hit=new Set();
   const near=q=>{for(const el of pane.querySelectorAll('.marks [data-mark]')){
     if(hit.has(el.dataset.mark))continue;const r=el.getBoundingClientRect();if(q.clientX<r.left-8||q.clientX>r.right+8||q.clientY<r.top-8||q.clientY>r.bottom+8)continue;
     const m=el.localName==='path'&&el.getScreenCTM()?.inverse();
     if(!m||[[0,0],[-7,0],[7,0],[0,-7],[0,7],[-5,-5],[5,5],[-5,5],[5,-5]].some(([x,y])=>el.isPointInStroke(new DOMPoint(q.clientX+x,q.clientY+y).matrixTransform(m)))){hit.add(el.dataset.mark);for(const s of pane.querySelectorAll('.marks [data-mark="'+el.dataset.mark+'"]'))s.style.opacity=.2}}};
   const move=q=>{if(q.pointerId===e.pointerId)for(const p of trail(q))near(p)};
   const end=q=>{if(q.pointerId!==e.pointerId)return;svg.removeEventListener('pointermove',move);svg.removeEventListener('pointerup',end);svg.removeEventListener('pointercancel',end);if(hit.size)done([...hit].map(Number))};
   svg.addEventListener('pointermove',move);svg.addEventListener('pointerup',end);svg.addEventListener('pointercancel',end);near(e);
 });
}
/** Rows may lie far apart or into each other. A press belongs to the staff it is nearest to,
 *  also in the white between two of them. on(): whether something is being written. */
export function nearestRow(folio,on){
 const lineOf=svg=>+(/^M[\d.]+ ([\d.]+)h/.exec(svg.querySelector('path')?.getAttribute('d')??'')?.[1]??99),hand=e=>{
   if(!e.isTrusted||!on()||folio.classList.contains('inking')||e.target.closest('button,a,input,.text-box'))return;
   let best=null,far=Infinity;for(const svg of folio.querySelectorAll('svg.system:not(.overlay)')){const r=svg.getBoundingClientRect();if(!r.height||e.clientX<r.left||e.clientX>r.right)continue;const k=r.height/svg.viewBox.baseVal.height,b=r.top+lineOf(svg)*k,a=b-40*k,d=Math.max(a-e.clientY,e.clientY-b,0);if(d<far){far=d;best=svg}}
   if(!best||best===e.target.closest('svg'))return;e.stopImmediatePropagation();e.preventDefault();
   const {pointerId,pointerType,isPrimary,clientX,clientY,screenX,screenY,button,buttons,pressure,ctrlKey,shiftKey,altKey,metaKey}=e;best.dispatchEvent(new PointerEvent(e.type,{bubbles:true,cancelable:true,composed:true,view:window,pointerId,pointerType,isPrimary,clientX,clientY,screenX,screenY,button,buttons,pressure,ctrlKey,shiftKey,altKey,metaKey}));
 };
 folio.addEventListener('pointerdown',hand,true);folio.addEventListener('pointerup',hand,true);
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
 let [x,y]=pt;x=Math.max(3,Math.min(g.w-35,x));y=ui?.stand?Math.max(-40,Math.min(g.h+40,y)):Math.max(14,Math.min(g.h-4,y));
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
 if(ui.rubOut&&ui.layout!=='page')rubber(svg,ui,ui.rubOut);
 if(mode==='pen'&&ui.layout!=='page'){
 let draft,id,stroke,as;
 svg.onpointerdown=e=>{
 if(id!=null||strokeAs(e)==='erase'||!allowPen(svg,ui,e))return;
 as=strokeAs(e);
 const p=point(e);if(!p)return;
 captureInk(svg,e);id=e.pointerId;draft=[p];
 stroke=document.createElementNS(svg.namespaceURI,'path');
 for(const [k,v] of Object.entries({fill:'none',...strokeStyle(as?{...ui,tool:as}:ui),'stroke-linecap':'round','stroke-linejoin':'round',d:trace(g,draft)}))stroke.setAttribute(k,v);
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
 svg.onpointerup=e=>{if(e.pointerId!==id)return;const end=point(e);if(end)draft.push(end);id=null;commit({at:draft[0].at,j:draft[0].j,layer,points:draft,color:ui.color,thick:ui.thick,...as?{tool:as}:{}})};
 }
 const press=e=>{
 const m=e.target.closest('[data-mark]'),p=point(e);
 if(m&&mode!=='pen'){e.stopPropagation();note(p,layer,+m.dataset.mark);return}
 if(mode==='select'&&layer==='edit'&&e.target.closest('[data-do]'))return;
 e.stopPropagation();
 if(!p||mode==='pen'||mode==='erase')return;
 if(mode==='text'||mode==='stamp')note(p,layer);
 else input(p,layer)
 };
 const places=['text','stamp'].includes(mode)&&ui.layout!=='page';if(places)onPlace(svg,press);
 svg.onclick=e=>{if(answered()){e.stopPropagation();return}press(e)};
}
