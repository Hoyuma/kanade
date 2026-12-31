// 作曲した曲への書き込み。位置は紙の座標ではなく「楽器の五線・小節・その中の場所」で
// 持つ。画面の幅や、スコア譜とパート譜を変えても、同じ音のそばに出る。
import {io} from './storage.mjs';
import {esc} from './score.mjs';
import {later,markOf} from './ink-facts.mjs';
import {fingerMoves,inkDown,lastPointer,openPen,strokeAs,trail} from './pen.mjs';
import {openText,typing} from './text-box.mjs';
import {anchor,landing,moveBy,pathsOf,settle} from './ink-place.mjs';
export const inkColors=['#c43d2b','#2456b8','#1f7a5c','#2a2722'],inkTools=[['pen','ペン'],['marker','蛍光'],['text','文字'],['erase','消す'],['pick','所属']];
const fine=n=>Math.round(n*1000)/1000;
// ---- 記録。marks は今ある書き込み、rows は1つごとの [時刻, 端末の印]（消したものも残る）、wait はまだ送っていないもの
export const blankInk=piece=>({piece,marks:[],rows:{},wait:{}});
const inOrder=l=>l.sort((a,b)=>a.at<b.at?-1:a.at>b.at?1:a.id<b.id?-1:1);
/** From before marks were shared: all of them are still to be sent. */
export function inkRecord(r){
 if(r.rows)return r;const out={...r,rows:{},wait:{}};for(const m of r.marks){const at=Math.max(1,Date.parse(m.at)||1);out.rows[m.id]=[at,deviceMark()];out.wait[m.id]=at}return out;
}
function put(r,id,mark,at,who){r.marks=r.marks.filter(m=>m.id!==id);if(mark)inOrder(r.marks=[...r.marks,mark]);r.rows[id]=[at,who]}
/** Done here. mark: null wipes it. */
export function write(r,id,mark,at,who){if(!later([at,who],r.rows[id]))return false;put(r,id,mark,at,who);r.wait[id]=at;return true}
/** Sent, and nothing newer was done here meanwhile. */
export function settled(r,facts){for(const [,id,,at] of facts)if(r.wait[id]===at)delete r.wait[id]}
/** From the cloud. What was done here and is newer stays. */
export function arrive(r,facts){let any=false;for(const [,id,mark,at,who] of facts){if(r.wait[id]!=null&&later(r.rows[id],[at,who]))continue;delete r.wait[id];if(r.rows[id]?.join()===at+','+who)continue;put(r,id,mark&&markOf(mark),at,who);any=true}return any}
let mine;function deviceMark(){if(mine)return mine;try{mine=localStorage.getItem('kanade-tag-by');if(!mine)localStorage.setItem('kanade-tag-by',mine=crypto.randomUUID().slice(0,8))}catch{mine='here'}return mine}
let edited=()=>{};export const onEdit=f=>edited=f;
/** The marks of one piece on this device. */
export async function openInk(db,piece){
 const load=async()=>inkRecord((db&&await io(db,(s,f,t)=>t.get(['piece-ink',piece])))??blankInk(piece));
 let rec=await load(),undo=[],rev=0,last=Promise.resolve();
 // Each change is written into what is stored now, so that marks which came from elsewhere stay.
 function change(id,mark){
   const at=Math.max(Date.now(),(rec.rows[id]?.[0]??0)+1),who=deviceMark();rec=structuredClone(rec);write(rec,id,mark,at,who);rev++;
   return last=last.catch(()=>{}).then(()=>db&&io(db,(s,f,t)=>{const q=t.get(['piece-ink',piece]);q.onsuccess=()=>{const r=inkRecord(q.result??blankInk(piece));write(r,id,mark,at,who);t.put(r,['piece-ink',piece])};return q})).then(()=>edited(piece),async e=>{rec=await load().catch(()=>rec);rev++;throw e});
 }
 const step=(id,back)=>together([[id,back]]),together=l=>{undo.push(l);if(undo.length>60)undo.shift()},find=id=>rec.marks.find(m=>m.id===id)??null;
 return {
   piece,get marks(){return rec.marks},get rev(){return rev},get canUndo(){return undo.length>0},get waiting(){return Object.keys(rec.wait).length},
   add(m){const id='k-'+crypto.randomUUID();step(id,null);return change(id,{...m,id,at:new Date().toISOString()})},
   /** The same mark, changed: other words, another place. */
   put(m){const was=find(m.id);if(!was)return Promise.resolve();step(m.id,was);return change(m.id,m)},
   /** Several at once, taken back as one step. */
   putAll(l){const now=l.filter(m=>find(m.id));if(!now.length)return Promise.resolve();together(now.map(m=>[m.id,find(m.id)]));return Promise.all(now.map(m=>change(m.id,m)))},
   removeAll(ids){const now=ids.filter(find);if(!now.length)return Promise.resolve();together(now.map(id=>[id,find(id)]));return Promise.all(now.map(id=>change(id,null)))},
   remove(id){const was=find(id);if(!was)return Promise.resolve();step(id,was);return change(id,null)},
   /** Only what was done here is taken back. The marks of others stay. */
   undo(){const l=undo.pop();return l?Promise.all(l.map(x=>change(...x))):Promise.resolve()},
   /** What is stored now, after marks came from elsewhere. */
   reload(){return last=last.catch(()=>{}).then(async()=>{rec=await load();rev++})},
   /** Marks whose bar or player is no longer in the piece. They stay until the user removes them. */
   lost:P=>rec.marks.filter(m=>m.bar>P.bars||!P.parts.some(p=>p.id===m.part))
 };
}
const textSize=(m,c)=>Math.max(14,c.sp*2)*({1:.78,3:1.45}[m.size]??1);
/** Draws the marks that belong to what is on this page. map: from the score view. now: what
 *  is being written. Words show the place they will take while they are typed. */
export function drawInk(box,map,marks,now=null,picked=[]){
 let svg=box.querySelector('svg.pink');if(!svg){if(getComputedStyle(box).position==='static')box.style.position='relative';box.insertAdjacentHTML('beforeend','<svg class="pink" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible"></svg>');svg=box.querySelector('svg.pink')}
 svg.innerHTML=[...marks.filter(m=>m.id==null||m.id!==now?.id),...now?[now]:[]].map(m=>{
   const line=m.kind!=='text',runs=line?pathsOf(map,m):null,c=line&&runs.length?map.place(m)??{sp:map.sp}:map.place(m);if(!c||line&&!runs.length)return '';const X=u=>c.x+u*c.w,Y=v=>c.y+v*c.sp,color=inkColors[m.color]??inkColors[0];
   if(m.kind==='text')return '<text data-mark="'+m.id+'"'+(m===now?' data-now':'')+' x="'+X(m.u)+'" y="'+Y(m.v)+'" fill="'+color+'" font-size="'+textSize(m,c)+'" font-weight="600" stroke="#fffefb" stroke-width="3" paint-order="stroke">'+esc(m.text||'ここに書く')+'</text>';
   return '<path data-mark="'+m.id+'" d="'+runs.map(l=>'M'+l.map(p=>p.map(n=>n.toFixed(1)).join(' ')).join('L')).join('')+'" fill="none" stroke="'+color+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+(m.kind==='marker'?c.sp*1.7:Math.max(2,c.sp*.3))+'"'+(m.kind==='marker'?' stroke-opacity=".3"':'')+'/>';
 }).join('');
 // Words that would run off the paper start further left. Their place stays as it was put.
 const wide=box.clientWidth;for(const t of svg.querySelectorAll('text')){const over=+t.getAttribute('x')+t.getComputedTextLength()-wide+4;if(over>0)t.setAttribute('x',Math.max(2,+t.getAttribute('x')-over))}
 if(picked.length)showPicked(svg,map,marks.filter(m=>picked.includes(m.id)));
 const t=svg.querySelector('[data-now]');if(t){const r=t.getBBox();t.insertAdjacentHTML('beforebegin','<rect class="tnow" x="'+(r.x-5)+'" y="'+(r.y-3)+'" width="'+(r.width+10)+'" height="'+(r.height+6)+'" rx="5"/>');t.classList.toggle('empty',!now.text)}
 return svg;
}
/** What is chosen, and the bars it belongs to. */
function showPicked(svg,map,marks){
 const homes=new Map();for(const m of marks)for(let b=m.bar;b<=m.bar+(m.span??0);b++){const c=map.place({...m,bar:b});if(c)homes.set(c.x+'/'+c.y,c)}
 let s=[...homes.values()].map(c=>'<rect class="phome" x="'+c.x+'" y="'+(c.y-c.sp)+'" width="'+c.w+'" height="'+c.sp*6+'" rx="4"/>').join('');
 for(const m of marks){const el=svg.querySelector('[data-mark="'+m.id+'"]');if(!el)continue;const r=el.getBBox();s+='<rect class="pbox" x="'+(r.x-6)+'" y="'+(r.y-6)+'" width="'+(r.width+12)+'" height="'+(r.height+12)+'" rx="6"/>'}
 svg.insertAdjacentHTML('afterbegin',s);
}
/** Listens to the pen, the finger or the mouse while a tool is chosen. on: {tool,color,add,
 *  remove,text,draft}. A pen may rub out with its other end or its button, whatever is chosen. */
export function bindInk(box,map,on){
 let now=null,id=null,rub=null,pan=null,tap=null,lasso=null,px=[],last=null,drag=null;const at=e=>{const r=box.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
 const live=()=>drawInk(box,map,on.marks(),now??on.draft?.(),on.picked?.());
 const wipe=e=>{for(const q of trail(e)){const hit=nearest(box,map,on.marks().filter(m=>!rub.has(m.id)),...at(q));if(hit){rub.add(hit.id);on.remove(hit.id)}}};
 box.addEventListener('pointerdown',e=>{
   const chosen=on.tool();if(!chosen||!inkDown(e))return;tap=chosen==='text'&&strokeAs(e)!=='erase'?{id:e.pointerId,x:e.clientX,y:e.clientY,at:e.timeStamp}:null;
   // What is chosen can be taken and moved, with the finger too.
   if(chosen==='pick'&&!strokeAs(e)&&id==null&&held(...at(e))){e.preventDefault();e.stopPropagation();id=e.pointerId;box.setPointerCapture(id);const [x,y]=at(e);drag={x,y,dx:0,dy:0,on:false};on.hold?.(true);return}
   // The finger moves the page while a pen is in use. The browser must not do it: it would do so for the pen too.
   if(e.pointerType==='touch'&&fingerMoves()){if(id==null&&rub==null){const v=box.closest('[tabindex]');pan={id:e.pointerId,v,x:e.clientX,y:e.clientY,left:v.scrollLeft,top:v.scrollTop};box.setPointerCapture(e.pointerId)}return}
   const as=strokeAs(e),tool=as??chosen;if(tool==='text'||typing())return;const [x,y]=at(e),p=map.find(x,y);if(!p)return;e.preventDefault();e.stopPropagation();pan=null;
   id=e.pointerId;box.setPointerCapture(id);if(tool==='erase'){rub=new Set();return wipe(e)}
   if(tool==='pick'){lasso=[x,y,x,y];return}px=[[x,y]];
   now={kind:tool,part:p.part,staff:p.staff,bar:p.bar,color:on.color(),points:[[fine(p.u),fine(p.v)]]};live();
 },true);
 // Otherwise the browser takes a drag for a fling, and swallows the press that follows it.
 box.addEventListener('touchstart',e=>{if(drag&&e.cancelable)e.preventDefault()},{passive:false});
 box.addEventListener('pointermove',e=>{
   if(pan?.id===e.pointerId){pan.v.scrollTo(pan.left+pan.x-e.clientX,pan.top+pan.y-e.clientY);return}
   if(e.pointerId!==id)return;if(rub)return wipe(e);if(drag){const [x,y]=at(e);drag.dx=x-drag.x;drag.dy=y-drag.y;drag.on||=Math.hypot(drag.dx,drag.dy)>6;if(drag.on)carry();return}if(lasso){[lasso[2],lasso[3]]=at(e);return loop()}if(!now)return;
   const c=map.place(now);for(const q of trail(e)){const [x,y]=at(q),a=now.points.at(-1),u=(x-c.x)/c.w,v=(y-c.y)/c.sp;if(Math.hypot((u-a[0])*c.w,(v-a[1])*c.sp)>1.5&&now.points.length<3000){now.points.push([fine(u),fine(v)]);px.push([x,y])}}live();
 });
 const end=keep=>e=>{if(pan?.id===e.pointerId){pan=null;return}if(e.pointerId!==id)return;id=null;if(rub){rub=null;return}
   if(drag){const d=drag;drag=null;on.hold?.(false);if(!keep)return live();if(d.on)return on.moved(moveBy(map,chosenMarks(),d.dx,d.dy));return choose([d.x,d.y,d.x,d.y])}
   if(lasso){const l=lasso;lasso=null;box.querySelector('.plasso')?.remove();if(keep)choose(l);return}
   const m=now;now=null;if(!m)return;if(!keep||m.points.length<2)return live();
   // Strokes that follow at once and lie close by are one word and stay together.
   const xs=px.map(p=>p[0]),ys=px.map(p=>p[1]),b=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)],sp=map.place(m)?.sp??10,near=last&&e.timeStamp-last.at<1500&&b[0]<last.box[2]+sp*3&&b[2]>last.box[0]-sp*3&&b[1]<last.box[3]+sp*3&&b[3]>last.box[1]-sp*3;
   const home=anchor(map,px,near?last:null);last=home&&!home.span?{...home,at:e.timeStamp,box:near?[Math.min(b[0],last.box[0]),Math.min(b[1],last.box[1]),Math.max(b[2],last.box[2]),Math.max(b[3],last.box[3])]:b}:null;
   on.add({...m,...home??{}});
 };
 const chosenMarks=()=>on.marks().filter(m=>on.picked().includes(m.id)),frames=()=>[...box.querySelectorAll('.pbox')];
 /** Whether this lies on what is chosen. The frame of it is the handle. */
 const held=(x,y)=>frames().some(el=>{const r=el.getBBox(),by=Math.max(6,(44-r.height)/2),bx=Math.max(6,(44-r.width)/2);return x>r.x-bx&&x<r.x+r.width+bx&&y>r.y-by&&y<r.y+r.height+by});
 function carry(){
   const {dx,dy}=drag,l=chosenMarks(),shift='translate('+dx+' '+dy+')';for(const el of [...frames(),...l.map(m=>box.querySelector('[data-mark="'+m.id+'"]'))])el?.setAttribute('transform',shift);
   // The bar it would get, where that is another one.
   const to=landing(map,l,dx,dy),c=to&&map.place(to);let r=box.querySelector('.pnext');if(!c){r?.remove();return}
   if(!r){box.querySelector('svg.pink').insertAdjacentHTML('afterbegin','<rect class="pnext" rx="4"/>');r=box.querySelector('.pnext')}
   for(const [k,v] of [['x',c.x],['y',c.y-c.sp],['width',c.w],['height',c.sp*6]])r.setAttribute(k,v);
 }
 const loop=()=>{const [a,b,c,d]=lasso;let r=box.querySelector('.plasso');if(!r){r=document.createElement('div');r.className='plasso';box.append(r)}r.style.cssText='left:'+Math.min(a,c)+'px;top:'+Math.min(b,d)+'px;width:'+Math.abs(c-a)+'px;height:'+Math.abs(d-b)+'px'};
 /** A frame chooses all that it touches, a press one mark or, with something chosen, its new bar. */
 function choose([a,b,c,d]){
   // The band goes where it hides nothing of this.
   const r=box.getBoundingClientRect();on.pickAt?.((b+d)/2+r.top>innerHeight/2);
   if(Math.hypot(c-a,d-b)<12){const hit=nearest(box,map,on.marks(),c,d),now=on.picked();if(hit)return on.pick(now.includes(hit.id)?now.filter(k=>k!==hit.id):[...now,hit.id]);if(!now.length)return;const to=map.find(c,d);return to&&on.home(map,to)}
   const x0=Math.min(a,c),x1=Math.max(a,c),y0=Math.min(b,d),y1=Math.max(b,d),inside=([x,y])=>x>=x0&&x<=x1&&y>=y0&&y<=y1;
   on.pick(on.marks().filter(m=>{if(m.kind!=='text')return pathsOf(map,m).some(l=>l.some(inside));const r=box.querySelector('[data-mark="'+m.id+'"]')?.getBBox();return r&&r.x<x1&&r.x+r.width>x0&&r.y<y1&&r.y+r.height>y0}).map(m=>m.id));
 }
 box.addEventListener('pointerup',end(true));box.addEventListener('pointercancel',end(false));
 // Words are placed when the finger or the pen is let go: only then may a page open the
 // keyboard. A click would not do, a pen that slips a little makes none.
 box.addEventListener('mousedown',e=>{if(typing()||on.tool()==='text')e.preventDefault()});
 box.addEventListener('click',e=>{if(on.tool()==='text')e.stopPropagation()});
 box.addEventListener('pointercancel',e=>{if(tap?.id===e.pointerId)tap=null});
 box.addEventListener('pointerup',e=>{
   const t=tap;if(t?.id!==e.pointerId)return;tap=null;if(on.tool()!=='text'||Math.hypot(e.clientX-t.x,e.clientY-t.y)>24||e.timeStamp-t.at>1500)return;
   const [x,y]=at(e),p=map.find(x,y);if(!p)return;const place={part:p.part,staff:p.staff,bar:p.bar,u:fine(p.u),v:fine(p.v)},draft=on.draft?.();
   if(draft)return on.text({...draft,...place});
   const old=nearest(box,map,on.marks().filter(m=>m.kind==='text'),x,y);on.text(old?{...old}:{kind:'text',...place,color:on.color(),text:'',...textKept()!==2?{size:textKept()}:{}});
 });
 box.addEventListener('contextmenu',e=>{if(on.tool())e.preventDefault()});
}
const textKept=()=>{try{const n=+localStorage.getItem('kanade-text-size');return [1,2,3].includes(n)?n:2}catch{return 2}};
/** Opens the box for these words, or moves them when it is open. w.text is what is being written. */
export function writeText(root,w,m,{ink,mark,now,fail}){
 const label=m=>'第'+m.bar+'小節'+(m.id?'の言葉を直す':'に書く');w.text=m;const box=typing();
 if(box?.for===w){box.label(label(m));now();return}
 const old=!!m.id,done=()=>{w.text=null;now()};
 const made=openText(root,{id:'inkText',label:label(m),value:m.text,size:m.size??2,old,mark,on:{
   input(t){w.text={...w.text,text:t};now()},size(n){try{localStorage.setItem('kanade-text-size',n)}catch{}const {size,...rest}=w.text;w.text=n===2?rest:{...rest,size:n};now()},
   put(t){const next={...w.text,text:t};w.text=null;(old?ink.put(next):ink.add(next)).then(now,fail)},drop:done,remove(){w.text=null;ink.remove(m.id).then(now,fail)}}});
 made.for=w;now();
}
/** Closes the box without the words. */
export const dropText=w=>{if(!w)return;const box=typing();if(box?.for===w)box.close();w.text=null};
/** What a button of the pen does while the tools are out. True when the tools show something else now. */
export function penTool(act,w,ink){
 if(act==='erase')w.tool=w.tool==='erase'?w.before??'pen':(w.before=w.tool==='marker'?'marker':'pen','erase');
 else if(act==='marker')w.tool=w.tool==='marker'?'pen':'marker';else if(act==='text')w.tool=w.tool==='text'?'pen':'text';
 else if(act==='color'){w.color=(w.color+1)%inkColors.length;if(w.tool==='erase'||!w.tool)w.tool='pen'}else if(act==='undo')return ink.undo().then(()=>true);else return false;
 return true;
}
/** Whether a press may turn the page while a tool is out: only the finger beside a pen. */
export const mayTurn=w=>!w?.held&&(!w?.tool||w.tool!=='text'&&fingerMoves()&&lastPointer()==='touch');
function nearest(box,map,marks,x,y){
 let best=null,near=18;for(const m of marks){if(m.kind==='text'){const r=box.querySelector('[data-mark="'+m.id+'"]')?.getBBox();if(r&&x>r.x-8&&x<r.x+r.width+8&&y>r.y-8&&y<r.y+r.height+8)return m;continue}
   for(const l of pathsOf(map,m))for(let i=1;i<l.length;i++){const [a,b]=[l[i-1],l[i]],dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1))),d=Math.hypot(a[0]+t*dx-x,a[1]+t*dy-y);if(d<near){near=d;best=m}}}
 return best;
}
/** Saving ends at any moment. A button that is being pressed then must not be replaced by its twin. */
export function fresh(el,html){if(el.shows===html&&el.firstChild)return false;el.innerHTML=el.shows=html;return true}
/** The band while marks get another bar. on: {writing, ink(), bars(), map-less: turn(d), now(), fail} */
let pickBar=null;
export function pickBand(w,on){
 if(w?.tool!=='pick'){if(w){w.picked=[];w.settled=w.held=false}pickBar?.remove();pickBar=null;return}
 const ink=on.ink(),marks=ink.marks.filter(m=>w.picked?.includes(m.id)),bars=[...new Set(marks.map(m=>m.bar))].sort((a,b)=>a-b),b=(op,t,off,cls)=>'<button type="button" data-pk="'+op+'"'+(off?' disabled':'')+(cls?' class="'+cls+'"':'')+'>'+t+'</button>';
 if(!pickBar){pickBar=document.createElement('section');pickBar.className='cut-band pick-band';pickBar.setAttribute('role','toolbar');pickBar.setAttribute('aria-label','書き込みの所属');document.body.append(pickBar)}
 pickBar.onclick=e=>{e.stopPropagation();const op=e.target.closest('[data-pk]')?.dataset.pk;if(!op)return;if(op==='move'){w.pickUp=!w.pickUp;return on.now()}if(op==='done'){w.tool=null;return on.now()}if(op==='none'){w.picked=[];w.settled=false;return on.now()}if(op==='undo'){w.settled=false;return ink.undo().then(on.now,on.fail)}if(op==='wipe'){const l=w.picked;w.picked=[];return ink.removeAll(l).then(on.now,on.fail)}on.turn(op==='next'?1:-1)};
 pickBar.classList.toggle('up',!!w.pickUp);
 fresh(pickBar,'<span role="status">'+(marks.length?'<b>'+marks.length+'個</b>を選択中（第'+bars.join('・')+'小節）。'+(w.settled?'位置を整えました。<b>ドラッグ</b>で微調整できます。':'<b>正しい小節を押す</b>と、そこへ整えます。<b>ドラッグ</b>でも動かせます。'):'直したい書き込みを、<b>囲む</b>か<b>押して</b>選びます。')+'</span>'+b('prev','‹ 前')+b('next','次 ›')+b('undo','↶ 取消',!ink.canUndo)+b('move',w.pickUp?'↓ 下へ':'↑ 上へ')+(marks.length?b('wipe','消す')+b('none','選び直す'):'')+b('done','終わる',false,'prime'));
}
/** Gives what is chosen to the bar that was pressed. */
export const giveHome=(w,ink,map,to,P)=>{w.settled=true;return ink.putAll(settle(map,ink.marks.filter(m=>w.picked?.includes(m.id)),to,P.bars))};
/** The tools, for both screens. attr: the attribute their buttons carry. */
export function inkBar(attr,w,ink,P,status=''){
 const b=(op,t,on,label)=>'<button '+attr+'="'+op+'"'+(label?' aria-label="'+label+'"':'')+(on==null?'':' aria-pressed="'+on+'" class="'+(on?'on':'')+'"')+'>'+t+'</button>',lost=ink.lost(P);
 return '<div class="ink-row">'+inkTools.map(([k,t])=>b('inkTool:'+k,t,w.tool===k)).join('')+inkColors.map((c,i)=>b('inkColor:'+i,'<span style="display:block;width:20px;height:20px;border-radius:50%;background:'+c+'"></span>',w.color===i,['赤','青','緑','黒'][i])).join('')+'<button '+attr+'="inkUndo"'+(ink.canUndo?'':' disabled')+'>↶ 取消</button>'+b('inkPen','ペンの設定')+(lost.length?b('inkLost','行き先のない書き込み '+lost.length):'')+'</div>'+(w.tool==='text'?'<small class="ink-hint">書きたい所を押してください。書いてある言葉を押すと、直せます。</small>':'')+(status?'<small class="ink-state" role="status">'+esc(status)+'</small>':'')+
   (w.lost?'<div class="ink-lost"><p>曲が変わり、小節か楽器がなくなった書き込みです。</p>'+lost.map(m=>'<div class="ink-row"><span style="flex:1">'+(m.kind==='text'?esc(m.text):'手書き')+'　<small>第'+m.bar+'小節</small></span>'+b('inkGone:'+m.id,'消す')+'</div>').join('')+'</div>':'');
}
/** What the buttons of the bar do. w: {tool,color,text,lost}. True when it was one of them. */
export async function inkAct(op,v,w,ink,root){
 if(op==='inkTool'){w.tool=w.tool===v?null:v;dropText(w);return true}if(op==='inkPen'){openPen();return true}
 if(op==='inkColor'){w.color=+v;if(w.text){w.text={...w.text,color:+v};return true}if(!w.tool||w.tool==='erase')w.tool='pen';return true}
 if(op==='inkUndo'){await ink.undo();return true}if(op==='inkLost'){w.lost=!w.lost;return true}if(op==='inkGone'){await ink.remove(v);return true}
 return false;
}
