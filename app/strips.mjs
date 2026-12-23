// Rows of buttons that are wider than the screen. The page is drawn anew after
// every press, and the row must not move away from under the finger.
export const strips='.keybar,.viewbar,.inktools,.transport,.playerbar,.families,.fix-tabs,.lane-notes,.jobs-tabs,.pref-columns nav,.repair-notes';
const tabs='.families,.fix-tabs,.lane-notes,.jobs-tabs,.pref-columns nav,.repair-notes';
const key=(el,k,all)=>el.className.replace(/\s+on\b/,'')+'/'+all.slice(0,k).filter(o=>o.className===el.className).length;
/** Move a row only as far as it takes to show the chosen one. */
export function reveal(el){
 const on=el.querySelector('.on,[aria-pressed="true"],rect[fill="#4a3cc01f"]');
 if(!on)return;
 const r=el.getBoundingClientRect(),q=on.getBoundingClientRect(),room=Math.min(24,Math.max(0,(r.width-q.width)/2));
 if(q.right>r.right)el.scrollLeft+=q.right-r.right+room;
 else if(q.left<r.left)el.scrollLeft-=r.left-q.left+room;
}
/** Remember the rows inside root. Call the result when it has been drawn again. */
export function keepStrips(root){
 const all=[...root.querySelectorAll(strips)],kept=new Map(all.map((el,k)=>[key(el,k,all),el.scrollLeft]));
 return ()=>{
   const now=[...root.querySelectorAll(strips)];
   for(const [k,el] of now.entries()){
     const x=kept.get(key(el,k,now));if(x)el.scrollLeft=x;
     if(el.matches(tabs))reveal(el);
   }
 };
}
