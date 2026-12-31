// ページ送り。作曲の曲を PC とスマホで見るときに共通で使う。
// ページを送っても音の位置は変えない。鳴っている所へは「再生中の小節へ戻る」で戻る。
// may: whether this touch may turn at all, asked when it begins. A pen that writes makes touches as well.
export function pageTurns(view,{turn,full,middle,may=()=>true}){
 let from=null,turned=-1e9;
 view.addEventListener('touchstart',e=>{from=e.touches.length===1&&may()?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null},{passive:true});
 view.addEventListener('touchend',e=>{
   if(!from)return;const t=e.changedTouches[0],dx=t.clientX-from.x,dy=t.clientY-from.y;from=null;
   if(Math.abs(dx)>45&&Math.abs(dx)>1.5*Math.abs(dy)){turned=performance.now();turn(dx<0?1:-1)}
 },{passive:true});
 view.addEventListener('touchcancel',()=>from=null);
 // A swipe is not a tap. On the whole screen the edges turn and the middle shows the controls.
 view.addEventListener('click',e=>{
   if(performance.now()-turned<350){e.stopPropagation();return}
   if(!full()||!may())return;e.stopPropagation();const r=view.getBoundingClientRect(),x=(e.clientX-r.left)/r.width;x<.26?turn(-1):x>.74?turn(1):middle();
 },true);
}
