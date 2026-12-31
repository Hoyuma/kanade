// 書き込みがどの小節のものかを決める計算。画面には触れない。
// map: from the score view. place({part,staff,bar}) → {x,w,y,sp,end} or null, find(x,y).
// A mark keeps {part,staff,bar} and points [u,v]: u in widths of its bar, v in staff spaces.
// span: a long line runs through that many bars more; there u counts the bars it passes, so
// that it follows them when the rows break elsewhere. Without span the mark stays in one piece.
const fine=n=>Math.round(n*1000)/1000;
export const wide=m=>Number.isInteger(m.span)&&m.span>0;
const mid=l=>[...l].sort((a,b)=>a-b)[l.length>>1];
/** Whose bar a finished line is. px: its points on the page. last: the line before it, when
 *  both are strokes of one word: {part,staff,bar,box}. → the place and points of the mark. */
export function anchor(map,px,last=null){
 const xs=px.map(p=>p[0]),a=Math.min(...xs),z=Math.max(...xs),votes=new Map(),step=Math.max(1,Math.floor(px.length/60));
 // The staff that most of the line is nearest to, not only its first point.
 for(let i=0;i<px.length;i+=step){const f=map.find(...px[i]);if(!f)continue;const k=f.part+'/'+f.staff+'/'+f.row,v=votes.get(k)??{n:0,y:0,f};v.n++;v.y+=px[i][1];votes.set(k,v)}
 const best=[...votes.values()].sort((p,q)=>q.n-p.n)[0];if(!best)return null;
 const y=mid(px.filter(p=>{const f=map.find(...p);return f&&f.part===best.f.part&&f.staff===best.f.staff&&f.row===best.f.row}).map(p=>p[1])),at=x=>map.find(x,y);
 const from=at(a),to=at(z),c=map.place(from),long=to.bar>from.bar&&z-a>Math.max(c.w*.8,c.sp*12);
 if(long){
   const span=to.bar-from.bar,points=px.map(([x,yy])=>{const f=at(x),q=map.place(f);return [fine(f.bar-from.bar+(x-q.x)/q.w),fine((yy-q.y)/q.sp)]});
   return {part:from.part,staff:from.staff,bar:from.bar,span,points};
 }
 const own=last&&map.place(last),home=own&&own.y===c.y&&z-Math.min(a,last.box[0])<Math.max(own.w,c.sp*14)?last:at(mid(xs)),q=map.place(home);
 return {part:home.part,staff:home.staff,bar:home.bar,points:px.map(([x,yy])=>[fine((x-q.x)/q.w),fine((yy-q.y)/q.sp)])};
}
/** The line as it lies on this page: one list of points for every row it runs through. */
export function pathsOf(map,m){
 const c=map.place(m);
 if(!wide(m)){
   if(!c)return [];const out=m.points.map(([u,v])=>[c.x+u*c.w,c.y+v*c.sp]),most=Math.floor(Math.max(...m.points.map(p=>p[0])));
   // A line of an older version knows only its first bar. Where it would leave the row, it goes on in the next one.
   if(most<1||!(Math.max(...out.map(p=>p[0]))>c.end+20))return [out];return runs(map,m,most);
 }
 return runs(map,m,m.span);
}
function runs(map,m,span){
 const out=[],bar=u=>Math.max(0,Math.min(span,Math.floor(u))),seen=new Map(),place=k=>{if(!seen.has(k))seen.set(k,map.place({...m,bar:m.bar+k}));return seen.get(k)};
 let row=null,last=null;
 const put=(k,u,v)=>{const c=place(k);if(!c){row=null;return}if(row==null||c.y!==row){out.push([]);row=c.y}out.at(-1).push([c.x+(u-k)*c.w,c.y+v*c.sp])};
 for(const [u,v] of m.points){
   const k=bar(u);
   if(last&&k!==last.k){const d=Math.sign(k-last.k);for(let i=last.k;i!==k;i+=d){const edge=d>0?i+1:i,y=last.v+(v-last.v)*((edge-last.u)/(u-last.u||1));put(i,edge,y);put(i+d,edge,y)}}
   put(k,u,v);last={k,u,v};
 }
 return out.filter(l=>l.length>1);
}
/** Gives marks another bar. Those that lie in the row of that bar stay where they are to the
 *  eye; the others go to the same place in it. The first of them leads, the others keep their
 *  distance to it. */
export function moveTo(map,marks,to,bars=Infinity){
 const t=map.place(to);if(!t||!marks.length)return [];
 const uOf=m=>m.kind==='text'?m.u:Math.min(...m.points.map(p=>p[0])),lead=[...marks].sort((a,b)=>a.bar-b.bar||uOf(a)-uOf(b))[0],home={part:to.part,staff:to.staff??0,bar:to.bar};
 return marks.map(m=>{
   if(wide(m)){const bar=Math.min(bars,Math.max(1,to.bar+m.bar-lead.bar)),span=Math.min(m.span,bars-bar),next={...m,...home,bar};if(span>0)next.span=span;else delete next.span;return next}
   const c=map.place(m),stay=c&&c.y===t.y,off=m.bar-lead.bar,near=Math.abs(off)<=2?off:0,x=u=>fine(stay?(c.x+u*c.w-t.x)/t.w:u+near);
   return m.kind==='text'?{...m,...home,u:x(m.u)}:{...m,...home,points:m.points.map(([u,v])=>[x(u),v])};
 });
}
