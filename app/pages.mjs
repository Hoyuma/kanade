// ページ送り。作曲の曲を PC とスマホで見るときに共通で使う。
// ページを送っても音の位置は変えない。鳴っている所へは「再生中の小節へ戻る」で戻る。
// may: whether this touch may turn at all, asked when it begins. A pen that writes makes touches as well.
export function pageTurns(view,{turn,full,middle,may=()=>true}){
 let from=null,turned=-1e9;
 // On the whole screen the edges turn and the middle shows the controls.
 const press=x=>{const r=view.getBoundingClientRect(),u=(x-r.left)/r.width;u<.26?turn(-1):u>.74?turn(1):middle()};
 view.addEventListener('touchstart',e=>{from=e.touches.length===1&&may()?{x:e.touches[0].clientX,y:e.touches[0].clientY,at:e.timeStamp}:null},{passive:true});
 view.addEventListener('touchend',e=>{
   if(!from)return;const t=e.changedTouches[0],dx=t.clientX-from.x,dy=t.clientY-from.y,ms=e.timeStamp-from.at;from=null;
   // A browser makes no click of a press that comes right after a swipe. So a press is taken here.
   if(full()&&Math.hypot(dx,dy)<12&&ms<600&&performance.now()-turned>350){if(e.cancelable)e.preventDefault();return press(t.clientX)}
   if(Math.abs(dx)>45&&Math.abs(dx)>1.5*Math.abs(dy)){turned=performance.now();turn(dx<0?1:-1)}
 });
 view.addEventListener('touchcancel',()=>from=null);
 // A swipe is not a tap.
 view.addEventListener('click',e=>{
   if(performance.now()-turned<350){e.stopPropagation();return}
   if(!full()||!may())return;e.stopPropagation();press(e.clientX);
 },true);
}
