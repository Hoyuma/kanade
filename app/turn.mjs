// Page turning by touch, and a continuous page that only keeps nearby images.
export const zooms=[.25,.33,.5,.67,.75,.9,1,1.25,1.5,1.75,2,2.5,3];
export function zoomStep(now,dir){
 if(!dir)return 1;
 const list=dir>0?zooms.filter(z=>z>now+.001):zooms.filter(z=>z<now-.001);
 return (dir>0?list[0]:list.at(-1))??now;
}
// A quick horizontal swipe turns the page. While the enlarged score can still
// move sideways, the same gesture keeps scrolling it.
export function swipe(pane,{active,turn}){
 let from=null;
 const wide=()=>pane.classList.toggle('wide',pane.scrollWidth>pane.clientWidth+1);
 wide();new ResizeObserver(wide).observe(pane.firstElementChild);
 pane.addEventListener('touchstart',e=>{
   from=null;
   if(e.touches.length!==1||!active())return;
   const t=e.touches[0],room=pane.scrollWidth-pane.clientWidth;
   from={x:t.clientX,y:t.clientY,time:e.timeStamp,left:pane.scrollLeft<=1,right:pane.scrollLeft>=room-1};
 },{passive:true});
 pane.addEventListener('touchmove',e=>{if(e.touches.length!==1)from=null},{passive:true});
 pane.addEventListener('touchcancel',()=>{from=null},{passive:true});
 pane.addEventListener('touchend',e=>{
   const start=from;from=null;
   if(!start||e.changedTouches.length!==1)return;
   const t=e.changedTouches[0],dx=t.clientX-start.x,dy=t.clientY-start.y;
   if(Math.abs(dx)<56||Math.abs(dx)<Math.abs(dy)*1.8||e.timeStamp-start.time>700||!(dx<0?start.right:start.left))return;
   if(e.cancelable)e.preventDefault();
   turn(dx<0?1:-1);
 });
}
// Fill images near the viewport and empty the distant ones again. A long score
// would otherwise hold hundreds of decoded crops.
export function nearby(root,elements,enter,leave){
 const shown=new Set();
 const observer=new IntersectionObserver(rows=>{
   for(const {target,isIntersecting} of rows){
     if(isIntersecting&&!shown.has(target)){shown.add(target);enter(target)}
     else if(!isIntersecting&&shown.delete(target))leave(target);
   }
 },{root,rootMargin:'80% 0px'});
 for(const el of elements)observer.observe(el);
 return observer;
}
