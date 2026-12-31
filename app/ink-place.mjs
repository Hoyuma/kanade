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
const points=m=>m.kind==='text'?[[m.u,m.v]]:m.points;
const boxOf=l=>{const xs=l.map(p=>p[0]),ys=l.map(p=>p[1]);return {x0:Math.min(...xs),x1:Math.max(...xs),y0:Math.min(...ys),y1:Math.max(...ys)}};
/** Where a mark lies on this page, when it is all in one row; else null. */
function spots(map,m){const c=map.place(m);if(!c)return null;if(m.kind==='text')return [[c.x+m.u*c.w,c.y+m.v*c.sp]];const l=pathsOf(map,m);return l.length===1?l[0]:null}
/** The mark with these points of the page, counted from the bar at t. */
function at(m,px,t,home){
 const l=px.map(([x,y])=>[fine((x-t.x)/t.w),fine((y-t.y)/t.sp)]),{span,...rest}=m;return m.kind==='text'?{...rest,...home,u:l[0][0],v:l[0][1]}:{...rest,...home,points:l};
}
const leadOf=marks=>[...marks].sort((a,b)=>a.bar-b.bar||Math.min(...points(a).map(p=>p[0]))-Math.min(...points(b).map(p=>p[0])))[0];
/** Above or below the staff, but not so far off that it would lie in another row. */
const height=v=>v>10?-2.5:v< -6?6.5:v;
/** Gives marks to a bar and puts them where they belong in it. What lies there already stays.
 *  A mark that was counted from a neighbour (bar 4 and a third more) goes back to its place in
 *  the right bar; others go to the same place in the new one. All keep their distance to each other. */
export function settle(map,marks,to,bars=Infinity){
 const t=map.place(to);if(!t||!marks.length)return [];const home={part:to.part,staff:to.staff??0,bar:to.bar},lead=leadOf(marks),long=marks.filter(wide),short=marks.filter(m=>!wide(m)),out=new Map();
 for(const m of long){
   const bar=Math.min(bars,Math.max(1,to.bar+m.bar-lead.bar)),span=Math.min(m.span,bars-bar),b=boxOf(m.points),v=(b.y0+b.y1)/2,dv=height(v)-v,next={...m,...home,bar,points:m.points.map(([u,y])=>[u,fine(y+dv)])};if(span>0)next.span=span;else delete next.span;out.set(m,next);
 }
 if(short.length){
   const first=leadOf(short),c=map.place(first),shown=short.map(m=>spots(map,m)),whole=c&&shown.every((l,i)=>l&&map.place(short[i]).y===c.y);
   // Torn apart by a new row, or on another page: laid side by side again, in widths of the new bar.
   const px=whole?shown:short.map(m=>{const off=m.bar-first.bar,k=Math.abs(off)<=2?off:0;return points(m).map(([u,v])=>[t.x+(k+u)*t.w,t.y+v*t.sp])}),from=whole?c:t,b=boxOf(px.flat()),mid=(b.x0+b.x1)/2,v=((b.y0+b.y1)/2-from.y)/from.sp;
   let dx=0,dy=0;
   if(!(whole&&c.y===t.y&&mid>=t.x-t.sp&&mid<=t.x+t.w+t.sp&&height(v)===v)){
     const u=(b.x0-from.x)/from.w,back=u-(to.bar-first.bar),place=back>=0&&back<1?back:u-Math.floor(u),w=b.x1-b.x0;
     dx=Math.max(t.x,Math.min(t.x+place*t.w,t.x+t.w-w))-b.x0;dy=t.y+height(v)*t.sp-(b.y0+b.y1)/2;
   }
   short.forEach((m,i)=>out.set(m,at(m,px[i].map(([x,y])=>[x+dx,y+dy]),t,home)));
 }
 return marks.map(m=>out.get(m));
}
/** The bar that marks get when they are let go this much further on, or null: they keep theirs.
 *  Moving a little never changes it, not even over a bar line. */
export function landing(map,marks,dx,dy){
 const l=marks.filter(m=>!wide(m)),px=l.map(m=>spots(map,m));if(!l.length||px.some(q=>!q))return null;
 const b=boxOf(px.flat()),x=(b.x0+b.x1)/2+dx,y=(b.y0+b.y1)/2+dy,f=map.find(x,y),own=l.map(m=>map.place(m));if(!f)return null;
 const c=map.place(f),near=own.filter(o=>o.y===c.y);return near.length&&x>=Math.min(...near.map(o=>o.x-o.w/2))&&x<=Math.max(...near.map(o=>o.x+o.w*1.5))?null:{part:f.part,staff:f.staff,bar:f.bar};
}
/** Marks after they were drawn aside. Those of another page stay as they are. */
export function moveBy(map,marks,dx,dy){
 const to=landing(map,marks,dx,dy);
 return marks.flatMap(m=>{
   const px=spots(map,m)?.map(([x,y])=>[x+dx,y+dy]),c=map.place(m);
   if(wide(m)){if(px){const {span,...rest}=m;return [{...rest,...anchor(map,px)}]}const k=c??map.place({...m,bar:m.bar+m.span});return k?[{...m,points:m.points.map(([u,v])=>[fine(u+dx/k.w),fine(v+dy/k.sp)])}]:[]}
   if(px)return [to?at(m,px,map.place(to),to):at(m,px,c,{})];
   return c?[{...m,points:m.points.map(([u,v])=>[fine(u+dx/c.w),fine(v+dy/c.sp)])}]:[];
 });
}
