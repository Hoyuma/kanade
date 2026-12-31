// 紙面を画面にぴったり納める。行数と行間の計算と、上に重なる操作の分だけ送れるようにすること。
/** How many rows of this height fit. squeeze: what each may give up of the space around it. */
export const rowsIn=(room,row,squeeze=0)=>Math.max(1,Math.floor((room+.5)/Math.max(1,row-squeeze)));
/** How high a row is meant to be. s: 1 is what the notes ask for. squeeze: what any row can give
 *  up, so that a little closer is never more than usual; give: the most, before things meet. */
export const wantOf=(row,s,{squeeze=0,give=0}={})=>s<1?Math.max(Math.min(row*s,row-squeeze),row-Math.max(0,give)):row*s;
/** What each row takes in addition, so that the last one ends where the screen ends. A page
 *  that is much too short stays short: rows far apart are hard to follow. Never more than
 *  squeeze is taken away; a page that is longer than that is read by scrolling. */
export function gapOf(room,row,rows,{squeeze=0,most=.6}={}){
 const gap=Math.floor((room-row*rows)/rows*100)/100;return gap< -squeeze?0:Math.min(gap,row*most);
}
/** Moving rows together. slack: from slackOf. Every row gives up to q, but never more than it
 *  has free; the staves of a score give their part first. → {inside, rows, sum} */
export function snugOf(slack,a,b,q){
 const free=[];for(let k=a;k<b;k++)free.push(k===b-1?slack.ends[k]:slack.pairs[k]);
 const all=slack.inside.reduce((x,y)=>x+y,0),most=Math.max(...free),f=Math.min(1,q/Math.max(1,all+most)),inner=all*f,rows=free.map(v=>Math.min(v,Math.max(0,q-inner)));
 return {inside:slack.inside.map(v=>v*f),rows,sum:inner*rows.length+rows.reduce((x,y)=>x+y,0),q};
}
/** The same with just as much as is needed, or with all there is. */
export function snugBy(slack,a,b,need){
 let lo=0,hi=slack.inside.reduce((x,y)=>x+y,0)+Math.max(...slack.pairs.slice(a,b),...slack.ends.slice(a,b));if(snugOf(slack,a,b,hi).sum<=need)return snugOf(slack,a,b,hi);
 for(let i=0;i<24;i++){const q=(lo+hi)/2;if(snugOf(slack,a,b,q).sum<need)lo=q;else hi=q}
 return snugOf(slack,a,b,hi);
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
