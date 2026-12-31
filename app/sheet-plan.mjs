// 紙面の並べ方。送り方、1ページの行数、1行の小節数、行間を、曲と端末ごとに覚える。
// ここは計算だけ。作曲した曲と譜面の曲の、どちらの画面からも使う。
export const hows=['auto','fixed','manual'];
export const mostBars=16,mostRows=12;
const whole=(v,hi,d)=>Number.isInteger(v)&&v>=1&&v<=hi?v:d;
const part=(v,hi,d)=>({how:hows.includes(v?.how)?v.how:'auto',n:whole(v?.n,hi,d),at:Array.isArray(v?.at)?[...new Set(v.at.filter(x=>typeof x==='string'||Number.isInteger(x)&&x>0))].slice(0,2000):[]});
/** Distance from row to row, in percent of what the notes ask for by themselves. */
export const spaces={least:50,most:200,step:5,usual:100};
/** at: where lines (bars) or pages (rows) begin, used when how is manual. */
export const planOf=v=>({bars:part(v?.bars,mostBars,4),rows:part(v?.rows,mostRows,2),space:Number.isInteger(v?.space)&&v.space>=spaces.least&&v.space<=spaces.most?v.space:spaces.usual});
/** The next distance that looks different. look(space) → a text that says what the screen
 *  would show. A press that changes nothing would seem broken, so those are passed over;
 *  null: there is no further one. */
export function nextSpace(now,d,look){
 const here=look(now);
 for(let s=now+d*spaces.step;s>=spaces.least&&s<=spaces.most;s+=d*spaces.step){
   const l=look(s);if(l!==here)return (spaces.usual-now)*d>0&&l===look(spaces.usual)?spaces.usual:s;
 }
 return null;
}
/** What the mark of a page says while pages are cut. over: more than the screen holds. */
export const pageName=(k,rows,over)=>k+'ページ・'+rows+'行'+(over?'（送って読む）':'');
const read=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}},put=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
export const keepPlan=(id,plan)=>put('kanade-sheet:'+id,plan);
export const planKept=id=>{const v=read('kanade-sheet:'+id);return v?planOf(v):null};
/** One way of turning for every song on this device. kind: full, part or score. */
export const flowKept=kind=>{const v=read('kanade-flow:'+kind);return v==='scroll'||v==='page'?v:kind==='part'?'scroll':'page'};
export const keepFlow=(kind,v)=>put('kanade-flow:'+kind,v);
/** cells: [{from,to,need}] in order. room: what fits on a line by itself. → lists of cells.
 *  A page that is chosen by hand begins a line as well. */
export function linesOf(cells,plan,{room=Infinity,auto=Infinity}={}){
 const {bars,rows}=plan,cuts=new Set([...bars.how==='manual'?bars.at:[],...rows.how==='manual'?rows.at:[]]),out=[];let used=0;
 for(const c of cells){
   const row=out.at(-1),full=!row||(bars.how==='fixed'?row.length>=bars.n:bars.how==='auto'&&(row.length>=auto||used+(c.need??0)>room));
   if(full||begins(c,cuts)){out.push([c]);used=c.need??0}else{row.push(c);used+=c.need??0}
 }
 return out;
}
const begins=(c,cuts)=>{for(const x of cuts)if(x>=c.from&&x<=c.to)return true;return false};
/** lines → [[first line, line after the last], …]. fits: rows that the screen has room for,
 *  on the first page, which has the title, and on the others. */
export function pagesOf(lines,plan,fits=[1,1]){
 const {how,n,at}=plan.rows,out=[],cuts=new Set(at),most=()=>how==='fixed'?n:how==='auto'?Math.max(1,Math.min(mostRows,fits[Math.min(1,out.length-1)])):Infinity;
 lines.forEach((l,i)=>{const p=out.at(-1);if(!p||i-p[0]>=most()||how==='manual'&&l.some(c=>begins(c,cuts)))out.push([i,i+1]);else p[1]=i+1});
 return out;
}
/** Choosing by hand starts from what is on the screen now. what: bars or rows. */
export function byHand(plan,what,lines,pages){
 const next=structuredClone(plan);if(next[what].how==='manual')return next;
 next[what]={...next[what],how:'manual',at:what==='bars'?lines.map(l=>l[0].from):pages.map(([a])=>lines[a][0].from)};return next;
}
/** A line or page begins at this bar, or no longer does. The first one stays. */
export function cutAt(plan,what,bar,first=1){
 const next=structuredClone(plan),l=next[what];if(bar===first)return next;
 l.at=l.at.includes(bar)?l.at.filter(b=>b!==bar):[...l.at,bar];return next;
}
