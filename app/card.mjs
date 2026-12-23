// Where the question about a measure stands. By itself it looks for a place that
// hides no music. Once it has been moved it stays where it was put, on this device.
const key='kanade-card',edge=8,step=24;
let home=null,last='',drag=null,again=()=>{};
try{const v=JSON.parse(localStorage.getItem(key));if(v&&[v.x,v.y].every(n=>Number.isFinite(n)&&n>=0))home={x:v.x,y:v.y,right:!!v.right,bottom:!!v.bottom}}catch{}
function remember(){try{if(home)localStorage.setItem(key,JSON.stringify(home));else localStorage.removeItem(key)}catch{}}

/** The room for the card: the pane of the score, above the line with the selection. */
function room(card){
 const pane=card.parentElement,area=pane.getBoundingClientRect(),folio=pane.querySelector('.folio').getBoundingClientRect();
 return {x:area.left,y:area.top,w:area.width,h:folio.bottom-area.top};
}
const within=(v,size,all)=>Math.max(edge,Math.min(v,all-size-edge));
/** Measured from the nearer sides, so that it keeps its distance when the window changes. */
export function anchor(left,top,w,h,r){
 const right=left+w/2>r.w/2,bottom=top+h/2>r.h/2;
 return {x:right?r.w-w-left:left,y:bottom?r.h-h-top:top,right,bottom};
}
export function spot(p,w,h,r){
 return [within(p.right?r.w-w-p.x:p.x,w,r.w),within(p.bottom?r.h-h-p.y:p.y,h,r.h)];
}
const overlap=(a,b)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
/** Never over the measure it asks about, and over as little other music as possible. */
export function choose(mark,lines,w,h,r,before=''){
 const most=Math.max(mark.right,...lines.map(l=>l.right)),least=Math.min(mark.left,...lines.map(l=>l.left));
 const places=[['below',mark.left,mark.bottom+7],['above',mark.left,mark.top-h-7],['right',most+12,mark.top],['left',least-w-12,mark.top],
   ['next',mark.right+8,mark.top],['before',mark.left-w-8,mark.top],['under',mark.left,r.h],['corner',r.w,r.h],['top',r.w,0]];
 let best;
 for(const [k,[name,x,y]] of places.entries()){
   const left=within(x,w,r.w),top=within(y,h,r.h),box={left,top,right:left+w,bottom:top+h};
   const gap=Math.hypot(Math.max(0,box.left-mark.right,mark.left-box.right),Math.max(0,box.top-mark.bottom,mark.top-box.bottom));
   // Staying on the same side while the score is scrolled counts for something.
   const cost=(lines.reduce((s,l)=>s+overlap(box,l),0)+40*gap+k*500)*(name===before?.6:1)+overlap(box,mark)*1000;
   if(!best||cost<best.cost)best={name,left,top,cost};
 }
 return best;
}
/** Put the card in its place. mark is the measure it asks about, if it is in view. */
export function placeCard(card,mark){
 const r=room(card);
 card.style.maxHeight=Math.max(120,r.h-2*edge)+'px';
 const w=card.offsetWidth,h=card.offsetHeight;
 card.classList.toggle('placed',!!home);
 let left,top;
 if(home)[left,top]=spot(home,w,h,r);
 else if(!mark){left=within(r.w,w,r.w);top=edge}
 else{
   const own=b=>({left:b.left-r.x,top:b.top-r.y,right:b.right-r.x,bottom:b.bottom-r.y});
   const lines=[...card.parentElement.querySelectorAll('.folio .line,.folio .original-page')].map(el=>own(el.getBoundingClientRect())).filter(b=>b.bottom>0&&b.top<r.h);
   ({left,top,name:last}=choose(own(mark.getBoundingClientRect()),lines,w,h,r,last));
 }
 card.style.left=left+'px';card.style.top=top+'px';
}
const live=()=>document.querySelector('.issue-card.anchored');
function move(card,left,top){
 const r=room(card),w=card.offsetWidth,h=card.offsetHeight;
 home=anchor(within(left,w,r.w),within(top,h,r.h),w,h,r);
 placeCard(card);
}
/** Moving by the head of the card, by keys on its handle, and back to its own place. */
export function bindCard(card,place){
 again=place;
 const head=card.querySelector('.issue-head'),grip=card.querySelector('[data-move]');
 const back=()=>{home=null;last='';remember();place();grip.focus({preventScroll:true})};
 head.addEventListener('pointerdown',e=>{
   if(e.button||!e.isPrimary||e.target.closest('button:not([data-move])'))return;
   const b=card.getBoundingClientRect();
   drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:e.clientX-b.left,dy:e.clientY-b.top,from:home,on:false};
 });
 head.addEventListener('dblclick',e=>{if(!e.target.closest('button:not([data-move])'))back()});
 card.querySelector('[data-home]').onclick=back;
 grip.addEventListener('keydown',e=>{
   const by=({ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]})[e.key];
   if(e.key!=='Home'&&!by)return;
   // The same keys move the selected note elsewhere.
   e.preventDefault();e.stopPropagation();
   if(!by)return back();
   const n=e.shiftKey?step*4:step;
   move(card,card.offsetLeft+by[0]*n,card.offsetTop+by[1]*n);remember();
 });
}
// The score can be drawn anew while the card is held, so the window listens.
if(typeof window!=='undefined'){
 addEventListener('pointermove',e=>{
   if(drag?.id!==e.pointerId)return;
   const card=live();
   if(!card){drag=null;return}
   if(!drag.on&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return;
   drag.on=true;card.classList.add('held');
   const r=room(card);
   move(card,e.clientX-drag.dx-r.x,e.clientY-drag.dy-r.y);
 });
 const end=e=>{
   if(drag?.id!==e.pointerId)return;
   const {on,from}=drag;drag=null;
   live()?.classList.remove('held');
   if(!on)return;
   if(e.type==='pointercancel'){home=from;if(live())again()}
   remember();
 };
 addEventListener('pointerup',end);addEventListener('pointercancel',end);
}
