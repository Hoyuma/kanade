// 作曲した曲への書き込み。位置は紙の座標ではなく「楽器の五線・小節・その中の場所」で
// 持つ。画面の幅や、スコア譜とパート譜を変えても、同じ音のそばに出る。
import {io} from './storage.mjs';
import {esc} from './score.mjs';
export const inkColors=['#c43d2b','#2456b8','#1f7a5c','#2a2722'],inkTools=[['pen','ペン'],['marker','蛍光'],['text','文字'],['erase','消す']];
const fine=n=>Math.round(n*1000)/1000;
/** The marks of one piece on this device. Every change is kept before it is shown. */
export async function openInk(db,piece){
 let marks=(db&&await io(db,(s,f,t)=>t.get(['piece-ink',piece])))?.marks??[],undo=[],rev=0,last=Promise.resolve();
 const keep=next=>{const was=marks;undo.push(was);if(undo.length>60)undo.shift();marks=next;rev++;return last=last.catch(()=>{}).then(()=>db&&io(db,(s,f,t)=>t.put({piece,marks:next},['piece-ink',piece]))).catch(e=>{if(marks===next){marks=was;undo.pop();rev++}throw e})};
 return {
   get marks(){return marks},get rev(){return rev},get canUndo(){return undo.length>0},
   add:m=>keep([...marks,{...m,id:'k-'+crypto.randomUUID(),at:new Date().toISOString()}]),
   remove:id=>keep(marks.filter(m=>m.id!==id)),
   undo(){if(!undo.length)return;const back=undo.pop(),r=keep(back);undo.pop();return r},
   /** Marks whose bar or player is no longer in the piece. They stay until the user removes them. */
   lost:P=>marks.filter(m=>m.bar>P.bars||!P.parts.some(p=>p.id===m.part))
 };
}
/** Draws the marks that belong to what is on this page. map: from the score view. */
export function drawInk(box,map,marks,now=null){
 let svg=box.querySelector('svg.pink');if(!svg){box.style.position='relative';box.insertAdjacentHTML('beforeend','<svg class="pink" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible"></svg>');svg=box.querySelector('svg.pink')}
 svg.innerHTML=[...marks,...now?[now]:[]].map(m=>{
   const c=map.place(m);if(!c)return '';const X=u=>c.x+u*c.w,Y=v=>c.y+v*c.sp,color=inkColors[m.color]??inkColors[0];
   if(m.kind==='text')return '<text data-mark="'+m.id+'" x="'+X(m.u)+'" y="'+Y(m.v)+'" fill="'+color+'" font-size="'+Math.max(14,c.sp*2)+'" font-weight="600" stroke="#fffefb" stroke-width="3" paint-order="stroke">'+esc(m.text)+'</text>';
   return '<path data-mark="'+m.id+'" d="M'+m.points.map(([u,v])=>X(u).toFixed(1)+' '+Y(v).toFixed(1)).join('L')+'" fill="none" stroke="'+color+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+(m.kind==='marker'?c.sp*1.7:Math.max(2,c.sp*.3))+'"'+(m.kind==='marker'?' stroke-opacity=".3"':'')+'/>';
 }).join('');
 return svg;
}
/** Listens to the finger or the mouse while a tool is chosen. on: {tool,color,add,remove,text,fail} */
export function bindInk(box,map,on){
 let now=null,id=null;const at=e=>{const r=box.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
 const live=()=>drawInk(box,map,on.marks(),now);
 box.addEventListener('pointerdown',e=>{
   const tool=on.tool();if(!tool||!e.isPrimary||e.button)return;const [x,y]=at(e),p=map.find(x,y);if(!p)return;e.preventDefault();e.stopPropagation();
   if(tool==='erase'){const hit=nearest(box,map,on.marks(),x,y);if(hit)on.remove(hit.id);return}
   if(tool==='text')return on.text({kind:'text',part:p.part,staff:p.staff,bar:p.bar,u:fine(p.u),v:fine(p.v),color:on.color()});
   id=e.pointerId;box.setPointerCapture(id);now={kind:tool,part:p.part,staff:p.staff,bar:p.bar,color:on.color(),points:[[fine(p.u),fine(p.v)]]};live();
 },true);
 box.addEventListener('pointermove',e=>{
   if(!now||e.pointerId!==id)return;const c=map.place(now);for(const q of e.getCoalescedEvents?.()??[e]){const [x,y]=at(q),a=now.points.at(-1),u=(x-c.x)/c.w,v=(y-c.y)/c.sp;if(Math.hypot((u-a[0])*c.w,(v-a[1])*c.sp)>1.5&&now.points.length<3000)now.points.push([fine(u),fine(v)])}live();
 });
 const end=keep=>e=>{if(!now||e.pointerId!==id)return;const m=now;now=null;id=null;if(keep&&m.points.length>1)on.add(m);else live()};
 box.addEventListener('pointerup',end(true));box.addEventListener('pointercancel',end(false));
}
function nearest(box,map,marks,x,y){
 let best=null,near=18;for(const m of marks){const c=map.place(m);if(!c)continue;
   if(m.kind==='text'){const r=box.querySelector('[data-mark="'+m.id+'"]')?.getBBox();if(r&&x>r.x-8&&x<r.x+r.width+8&&y>r.y-8&&y<r.y+r.height+8)return m;continue}
   for(let i=1;i<m.points.length;i++){const [a,b]=[m.points[i-1],m.points[i]].map(([u,v])=>[c.x+u*c.w,c.y+v*c.sp]),dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1))),d=Math.hypot(a[0]+t*dx-x,a[1]+t*dy-y);if(d<near){near=d;best=m}}}
 return best;
}
/** The tools, for both screens. attr: the attribute their buttons carry. */
export function inkBar(attr,w,ink,P){
 const b=(op,t,on,label)=>'<button '+attr+'="'+op+'"'+(label?' aria-label="'+label+'"':'')+(on==null?'':' aria-pressed="'+on+'" class="'+(on?'on':'')+'"')+'>'+t+'</button>',lost=ink.lost(P);
 if(w.text)return '<div class="ink-row"><input id="inkText" maxlength="80" aria-label="書き込む文字" placeholder="第'+w.text.bar+'小節に書く言葉">'+b('inkPut','置く')+b('inkDrop','やめる')+'</div>';
 return '<div class="ink-row">'+inkTools.map(([k,t])=>b('inkTool:'+k,t,w.tool===k)).join('')+inkColors.map((c,i)=>b('inkColor:'+i,'<span style="display:block;width:20px;height:20px;border-radius:50%;background:'+c+'"></span>',w.color===i,['赤','青','緑','黒'][i])).join('')+'<button '+attr+'="inkUndo"'+(ink.canUndo?'':' disabled')+'>↶ 取消</button>'+(lost.length?b('inkLost','行き先のない書き込み '+lost.length):'')+'</div>'+
   (w.lost?'<div class="ink-lost"><p>曲が変わり、小節か楽器がなくなった書き込みです。</p>'+lost.map(m=>'<div class="ink-row"><span style="flex:1">'+(m.kind==='text'?esc(m.text):'手書き')+'　<small>第'+m.bar+'小節</small></span>'+b('inkGone:'+m.id,'消す')+'</div>').join('')+'</div>':'');
}
/** What the buttons of the bar do. w: {tool,color,text,lost}. True when it was one of them. */
export async function inkAct(op,v,w,ink,root){
 if(op==='inkTool'){w.tool=w.tool===v?null:v;w.text=null;return true}
 if(op==='inkColor'){w.color=+v;if(!w.tool||w.tool==='erase')w.tool='pen';return true}
 if(op==='inkUndo'){await ink.undo();return true}if(op==='inkLost'){w.lost=!w.lost;return true}if(op==='inkGone'){await ink.remove(v);return true}
 if(op==='inkDrop'){w.text=null;return true}
 if(op==='inkPut'){const text=root.querySelector('#inkText')?.value.trim();const m=w.text;w.text=null;if(text)await ink.add({...m,text});return true}
 return false;
}
