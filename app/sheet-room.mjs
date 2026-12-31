// 紙面を画面にぴったり納める。行数と行間の計算と、上に重なる操作の分だけ送れるようにすること。
/** How many rows of this height fit. squeeze: what each may give up of the space around it. */
export const rowsIn=(room,row,squeeze=0)=>Math.max(1,Math.floor((room+.5)/Math.max(1,row-squeeze)));
/** What each row takes in addition, so that the last one ends where the screen ends. A page
 *  that is much too short stays short: rows far apart are hard to follow. Never more than
 *  squeeze is taken away; a page that is longer than that is read by scrolling. */
export function gapOf(room,row,rows,{squeeze=0,most=.6}={}){
 const gap=Math.floor((room-row*rows)/rows*100)/100;return gap< -squeeze?0:Math.min(gap,row*most);
}
/** Bars that lie over the view. What they hide can be reached by scrolling, and the music
 *  stays where it is when they come and go. top, bottom: elements. on(): whether they lie over it. */
export function clearOf(view,{top=[],bottom=[],on}){
 let lead=0,tail=0;view.classList.add('clears');
 const box=el=>{const r=el.getBoundingClientRect();return r.height?r:null};
 function now(){
   const r=box(view);if(!r)return;const over=on(),
     a=over?Math.round(Math.max(0,...top.map(el=>(box(el)?.bottom??r.top)-r.top))):0,b=over?Math.round(Math.max(0,...bottom.map(el=>r.bottom-(box(el)?.top??r.bottom)))):0;
   if(a===lead&&b===tail)return;const y=view.scrollTop+a-lead;lead=a;tail=b;view.style.setProperty('--lead',a+'px');view.style.setProperty('--tail',b+'px');view.scrollTop=y;
 }
 const seen=new ResizeObserver(now);for(const el of [...top,...bottom,view])seen.observe(el);
 return {now,close(){seen.disconnect()}};
}
/** The part of the view that nothing lies over. */
export const openHeight=view=>view.clientHeight-(parseFloat(view.style.getPropertyValue('--lead'))||0)-(parseFloat(view.style.getPropertyValue('--tail'))||0);
/** The tools at the edge take their place beside the music, where there is width for it. */
export const besideOf=el=>innerWidth>=600&&el?.offsetWidth||0;
