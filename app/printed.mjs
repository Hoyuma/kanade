// Read one measure of the print strictly, to compare it with a result of 結.
// Unlike align.mjs, which only needs the place of a note, everything here has to
// be certain: what cannot be read is null, and the caller then says nothing.
import {staffIn,shapes,headAt,upright,restAt} from './align.mjs';
import {printed} from './rhythm.mjs';
import {time} from './model.mjs';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mid=list=>[...list].sort((a,b)=>a-b)[list.length>>1];
export const base=n=>printed(n.d)??n.d;
/** Open one frame: its surroundings, cut out of the page, so that every step is quick. */
export function look(page,r){
 const found=staffIn(page,r);if(found.low<.45||found.space<5)return null;
 const view=cut(page,found),{raw,staff}=view,{ink,bare}=clean(raw,staff);
 return {...view,ink,bare,kit:shapes(staff.space),dots:spots(ink,staff),planes:new Map()};
}
function cut(page,staff){
 const {space,topAt,x0,x1}=staff,tops=[topAt(x0),topAt(x1)],left=Math.max(0,Math.floor(x0-4*space)),right=Math.min(page.w,Math.ceil(x1+3*space)),up=Math.max(0,Math.floor(Math.min(...tops)-8*space)),down=Math.min(page.h,Math.ceil(Math.max(...tops)+12*space));
 const w=right-left,h=down-up,ink=new Uint8Array(w*h);
 for(let y=0;y<h;y++)ink.set(page.ink.subarray((y+up)*page.w+left,(y+up)*page.w+right),y*w);
 return {raw:{w,h,ink:mended(ink,w,h)},staff:{...staff,x0:x0-left,x1:x1-left,topAt:x=>topAt(x+left)-up}};
}
/** Worn print has single white specks inside its ink, and dust around it. */
function mended(ink,w,h){
 const out=ink.slice();
 for(let y=1;y<h-1;y++)for(let x=1,k=y*w+1;x<w-1;x++,k++){
   const n=ink[k-w-1]+ink[k-w]+ink[k-w+1]+ink[k-1]+ink[k+1]+ink[k+w-1]+ink[k+w]+ink[k+w+1];
   if(ink[k]?!n:n===8)out[k]=1-ink[k];
 }
 return out;
}
/** Without the staff and the ledger lines. The print itself says how thick a line is. */
function clean({w,h,ink},{space,topAt,x0,x1}){
 const out={w,h,ink:ink.slice()},reach=Math.ceil(space*.17),runs=[];
 const run=(x,y)=>{
   for(let q=0;q<=reach;q++)for(const at of q?[y-q,y+q]:[y]){
     if(at<0||at>=h||!ink[at*w+x])continue;
     let a=at,b=at;while(a>0&&ink[(a-1)*w+x])a--;while(b<h-1&&ink[(b+1)*w+x])b++;
     return [a,b];
   }
 };
 for(let x=Math.max(0,Math.round(x0));x<Math.min(w,x1);x+=2)for(let k=0;k<5;k++){const r=run(x,Math.round(topAt(x)+k*space));if(r)runs.push(r[1]-r[0]+1)}
 const line=runs.length?mid(runs):2,limit=Math.min(space*.36,line+Math.max(1,space*.07));
 for(let x=0;x<w;x++)for(let k=0;k<5;k++){
   const r=run(x,Math.round(topAt(x)+k*space));
   if(r&&r[1]-r[0]+1<=limit)for(let y=r[0];y<=r[1];y++)out.ink[y*w+x]=0;
 }
 const bare={w,h,ink:out.ink.slice()};
 // Ledger lines are short, and often thicker than the staff. Beams are longer.
 const most=Math.max(limit,space*.37),gap=Math.max(1,Math.round(space*.12));
 for(let k=-7;k<=11;k++){
   if(k>=0&&k<=4)continue;
   let from=-1,last=-9,list=[];
   const flush=()=>{if(last-from<space*3.4&&last-from>space*.8)for(const [x,r] of list)if(r[1]-r[0]+1<=most)for(let y=r[0];y<=r[1];y++)out.ink[y*w+x]=0;list=[]};
   for(let x=0;x<w;x++){const r=run(x,Math.round(topAt(x)+k*space));if(!r)continue;if(x-last>gap){flush();from=x}last=x;list.push([x,r])}
   flush();
 }
 return {ink:out,bare};
}
/** Small round spots: possible dots of length. */
function spots({w,h,ink},{space}){
 const seen=new Uint8Array(w*h),out=[],stack=[],most=space*space*.45;
 for(let s=0;s<w*h;s++){
   if(!ink[s]||seen[s])continue;
   let n=0,l=w,r=0,t=h,b=0;stack.push(s);seen[s]=1;
   while(stack.length){
     const p=stack.pop(),x=p%w,y=(p-x)/w;n++;if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y;
     for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Y=y+dy,q=Y*w+X;if(X>=0&&X<w&&Y>=0&&Y<h&&ink[q]&&!seen[q]){seen[q]=1;stack.push(q)}}
   }
   const W=(r-l+1)/space,H=(b-t+1)/space;
   if(n<=most&&Math.min(W,H)>=.17&&Math.max(W,H)<=.75&&Math.max(W,H)<=2*Math.min(W,H)&&n>=.6*(r-l+1)*(b-t+1))out.push({x:(l+r)/2,y:(t+b)/2,size:(W+H)/2});
 }
 return out;
}
const above=(n,at)=>4-(n.p-at)/2;
/** Everything that starts together stands in one column. */
function columnsOf(voices,at){
 const map=new Map();
 for(const [v,events] of voices.entries())for(const n of events){
   const key=Math.round(n.t*960);if(!map.has(key))map.set(key,{t:n.t,parts:[]});
   map.get(key).parts.push({n,voice:v,r:!!n.r,tones:n.r?[]:[n,...n.chord??[]].map(t=>({t,v:above(t,at),open:base(n)>=4,whole:base(n)>=8,voice:v}))});
 }
 return [...map.values()].sort((a,b)=>a.t-b.t).map(c=>({...c,tones:c.parts.flatMap(p=>p.tones)}));
}
/** How a black head really stands: the ink above and below its middle, in columns
 * without a stem. Heads that touch are taken together. null when it does not fit. */
function centred({w,h,ink},{space,topAt},x,v,all){
 let good=0,seen=0;const off=[];
 for(let d=-.3;d<=.301;d+=.1){
   const X=Math.round(x+d*space),y=Math.round(topAt(X)+v*space);seen++;
   if(X<0||X>=w||y<space||y>=h-space||!ink[y*w+X])continue;
   // One white speck inside the head does not end it.
   const on=Y=>ink[Y*w+X]||Math.abs(Y-y)<space*.35&&ink[(Y-1)*w+X]&&ink[(Y+1)*w+X];
   let a=y,b=y;while(a>1&&on(a-1))a--;while(b<h-2&&on(b+1))b++;
   const top=(a-topAt(X))/space,end=(b+1-topAt(X))/space,inside=[...new Set(all.filter(q=>q>top-.1&&q<end+.1))].sort((p,q)=>p-q);
   if(!inside.length||inside.some((q,k)=>k&&q-inside[k-1]>1.05))continue;
   const rest=end-top-(inside.at(-1)-inside[0]);
   if(rest<.5||rest>1.45)continue;
   off.push((top+end)/2-(inside[0]+inside.at(-1))/2);good++;
 }
 return good>=seen*.6?mid(off):null;
}
/** The ledger lines beside a head outside the staff: where the last one before it
 * runs. undefined when none can be read, null when there are too many. */
function ledger({w,h,ink},{space,topAt},x,v){
 const up=v<2,n=Math.floor((up?-v:v-4)+.01);if(n<1)return;
 const dir=up?-1:1,found=[];let more=0;
 for(const side of [-1,1])for(const d of [.8,.87,.95,1.05,1.2,1.35]){
   const X=Math.round(x+side*d*space),edge=topAt(X)+(up?0:4)*space,rows=[];if(X<0||X>=w)continue;
   let from=-1;
   const stop=(Math.abs(up?v:v-4)+.5)*space;
   for(let q=Math.round(space*.5);q<=stop||from>=0;q++){
     const Y=Math.round(edge+dir*q),on=Y>=0&&Y<h&&ink[Y*w+X];
     if(on&&from<0)from=q;
     if(!on&&from>=0){if(q-from<=space*.5)rows.push((from+q-1)/2/space);else rows.push(NaN);from=-1}
   }
   if(rows.length===n&&rows.every((q,k)=>Math.abs(q-k-1)<.47))found.push([side,rows.at(-1)]);
   if(rows.length>n&&rows.every(Number.isFinite))more++;
 }
 const ends=found.map(q=>q[1]);
 return new Set(found.map(q=>q[0])).size>1&&Math.max(...ends)-Math.min(...ends)<.25?up?-mid(ends):4+mid(ends):more>1?null:undefined;
}
/** Whether two heads near each other are really two: a gap, or ink enough for both. */
function apart({w,h,ink},{space,topAt},x,v,other){
 const X=Math.round(x),y=Math.round(topAt(X)+v*space),z=Math.round(topAt(X)+other*space);
 if(X<0||X>=w||y<0||y>=h||!ink[y*w+X])return true;
 let a=y,b=y;while(a>0&&ink[(a-1)*w+X])a--;while(b<h-1&&ink[(b+1)*w+X])b++;
 return (b-a+1)/space>(z>=a-space*.3&&z<=b+space*.3?1.65:.6);
}
/** The white inside an open head around this height: how evenly it lies, and its size. */
function hole({w,h,ink},{space,topAt},x,v){
 const off=[],size=[];let seen=0;
 for(let d=-.16;d<=.161;d+=.08){
   const X=Math.round(x+d*space),y=topAt(X)+v*space;seen++;if(X<0||X>=w)continue;
   const walk=dir=>{let s=.02*space;while(s<space&&!ink[clamp(Math.round(y+dir*s),0,h-1)*w+X])s++;return s/space};
   const a=walk(-1),b=walk(1);if(a>.6||b>.6||a+b<.24)continue;
   off.push((b-a)/2);size.push(a+b);
 }
 return off.length>=seen*.6?{off:mid(off),size:mid(size)}:null;
}
/** The place of an open head against its height. A line through the middle cuts the
 * white in two halves, and neither of them may pass for a head of its own. */
function hollow(raw,ink,staff,x,v,others=[],wide=false){
 if(wide)for(const d of [0,-.12,.12,-.24,.24]){const q=hollow(raw,ink,staff,x+d*staff.space,v,others);if(q!=null||d===.24)return q}
 const at=q=>Math.abs(q-Math.round(q))<.1?hole(ink,staff,x,q):hole(raw,staff,x,q),own=at(v);
 if(!own||[-.5,.5].some(d=>{if(others.some(q=>Math.abs(q-v-d)<.1))return false;const o=at(v+d);return o&&Math.abs(o.off)<=.13&&o.size>=own.size}))return null;
 return own.off;
}
/** The stem of a group of heads in one direction, followed from its outer head. */
function stemOf({w,h,ink},{space,topAt},x,v,dir,open){
 const on=(X,Y)=>X>=0&&X<w&&Y>=0&&Y<h&&ink[Y*w+X];let best={len:0,dir};
 for(let d=.25;d<=(open?1.35:1.12);d+=1/space){
   const X=Math.round(x+dir*d*space),y=Math.round(topAt(X)+v*space);let gap=0,end=y,met=false;
   for(let q=0;q<9*space;q++){const Y=y-dir*q;if(on(X,Y)||on(X-1,Y)||on(X+1,Y)){end=Y;gap=0;met=true}else if(++gap>(met?Math.max(1,space*.14):space*.5))break}
   const len=Math.abs(end-y)/space;if(len>best.len+.04)best={len,X,end,dir};
 }
 return best;
}
/** Beams or flags at the end of a stem. null when the places looked at disagree. */
function beamsAt({w,h,ink},{space,topAt},stem,one=false){
 const on=(X,Y)=>X>=0&&X<w&&Y>=0&&Y<h&&ink[Y*w+X];
 const side=s=>{
   const seen=[];
   for(const off of [.3,.4,.5,.6,.7]){
     const X=Math.round(stem.X+s*off*space),from=stem.end-stem.dir*Math.round(space*.35),stop=Math.min(Math.max(0,stem.len-1.1)*space+space*.35,space*3.4);let n=0,thick=0;
     // Beams and flags grow out of the stem. A slur or a number only passes by.
     const joined=(a,b)=>{
       for(let x=X-s;(x-stem.X)*s>=space*.14;x-=s){
         let l=Math.min(a,b)-1,r=Math.max(a,b)+1;while(l<=r&&!on(x,l))l++;while(r>=l&&!on(x,r))r--;
         if(l>r)return false;a=l;b=r;
       }
       return true;
     };
     // What is left of a rough staff line is thin and lies on its line.
     const add=q=>{
       const t=thick/space,v=(from+stem.dir*(q-1-thick/2)-topAt(X))/space,line=v>-.2&&v<4.2&&Math.abs(v-Math.round(v))<.14;
       if(t>=(line?.33:.2)&&joined(from+stem.dir*(q-thick),from+stem.dir*(q-1)))n+=t<=1.12?1:t<1.24?NaN:Math.round((t+.25)/.75);
       thick=0;
     };
     let q=0;for(;q<=stop;q++){if(on(X,from+stem.dir*q))thick++;else add(q)}
     add(q);seen.push(n);
   }
   for(const n of seen)if(seen.filter(m=>m===n).length>=3)return n;
   return null;
 };
 const right=side(1),left=side(-1);
 return right==null||left==null||one&&left?null:Math.max(right,left);
}
/** Upright strokes between two places, with their full length. */
function strokesIn({w,h,ink},{space,topAt},from,to){
 const out=[],on=(X,Y)=>X>=0&&X<w&&Y>=0&&Y<h&&ink[Y*w+X];
 for(let X=Math.round(from);X<=to;X++){
   let run=0,s=0,best=null;const top=topAt(X);
   for(let Y=0;Y<=h;Y++){if(on(X,Y)){if(!run)s=Y;run++}else{if(run>space*1.15)(best??=[]).push([s,Y]);run=0}}
   for(const [a,b] of best??[]){
     const c={X,a:(a-top)/space,b:(b-top)/space},last=out.findLast(q=>X-q.end<=Math.max(1,space*.14)&&Math.min(q.b,c.b)-Math.max(q.a,c.a)>.6);
     if(!last)out.push({...c,end:X,from:X});else{last.end=X;if(c.b-c.a>last.b-last.a)Object.assign(last,c)}
   }
 }
 return out;
}
/** The accidentals in front of a column: [{sign,v}], or null when something there is unknown. */
function signsAt(ink,staff,x,heads){
 const {space,topAt}=staff,out=[],near=heads.filter(o=>Math.abs(o.x-x)<space*1.4);
 const found=strokesIn(ink,staff,x-4*space,x-.78*space).filter(s=>{
   const len=s.b-s.a;
   // Bar lines are longer than any accidental, and a sign reaches across its height.
   if(len>3.15||!near.some(o=>s.a<o.v-.1&&s.b>o.v+.1||len>1.6&&s.a<o.v+.5&&s.b>o.v-.5))return false;
   // So does a stem, but it starts at its head and leads away, and a head is round.
   return !heads.some(o=>{const dx=(s.X-o.x)/space,far=Math.abs(dx),down=s.a>o.v-.7&&s.a<o.v+1.3?s.b-o.v:0,up=s.b<o.v+.7&&s.b>o.v-1.3?o.v-s.a:0;
     return far<(o.open?1.15:.85)&&s.a>o.v-.95&&s.b<o.v+.95||far<1&&Math.max(down,up)>1.6||far>.4&&far<.9&&(dx<0?down:up)>1.2});
 }).sort((a,b)=>b.X-a.X),list=[];
 // Signs of one chord stand side by side. What is further left belongs to the note before.
 for(const s of found){if((list.length?(list[0].from-s.end)/space>1.2:(x-s.X)/space>2.4))break;list.unshift(s)}
 while(list.length){
   const a=list.shift(),at=list.findIndex(b=>(b.X-a.X)/space>=.2&&(b.X-a.X)/space<=.85&&Math.min(a.b,b.b)-Math.max(a.a,b.a)>.7),b=list[at];
   if(b){
     const top=b.a-a.a,end=b.b-a.b,lean=(top+end)/2,long=Math.min(a.b-a.a,b.b-b.a);list.splice(at,1);
     if(Math.abs(lean)<=.36&&Math.abs(top-end)<.6&&long>1.7)out.push({sign:'sharp',v:(a.a+b.a+a.b+b.b)/4,x:a.X});
     else if(top>.3&&end>.3&&lean>.42)out.push({sign:'natural',v:(a.a+b.a+a.b+b.b)/4,x:a.X});
     else return null;
     continue;
   }
   // Too short for a sign, and nothing beside it: a rest of something else.
   if(a.b-a.a<1.45&&!list.some(q=>Math.abs(q.X-a.X)<space*.85)&&!out.some(q=>Math.abs(q.x-a.X)<space*.85))continue;
   // A flat: one stroke, and a belly to the right of its foot.
   let belly=0,all=0;const {w,h,ink:p}=ink,top=topAt(a.X);
   for(let X=a.end+Math.round(space*.12);X<=a.end+space*.75;X++){let on=0;for(let y=Math.round(top+(a.b-1.25)*space);y<top+(a.b+.1)*space;y++)if(X>=0&&X<w&&y>=0&&y<h&&p[y*w+X])on++;all++;if(on>space*.12)belly++}
   if(a.b-a.a>1.6&&a.b-a.a<3.2&&belly>all*.55)out.push({sign:'flat',v:(a.a+1.76+a.b-.62)/2,x:a.X});
   else return null;
 }
 return out;
}
/** Heads with a stem anywhere in the frame. */
function headsIn(view){
 if(view.heads)return view.heads;
 const {raw,ink,kit,staff}=view,{space,topAt,x0,x1}=staff,step=Math.max(1,Math.round(space/7)),hits=[];
 for(let x=Math.round(x0+space*.4);x<x1-space*.4;x+=step){
   const top=topAt(x);
   for(let v=-4;v<=8;v+=.5){
     let open=false,s=headAt(ink,ink,kit,x,Math.round(top+v*space));
     if(s<=.8){
       s=headAt(raw,ink,kit,x,Math.round(top+v*space),{open:true});if(s<=.72)continue;
       const off=hollow(raw,ink,staff,x,v);if(off==null||Math.abs(off)>.12)continue;open=true;
     }else{const off=centred(ink,staff,x,v,[v]);if(off==null||Math.abs(off)>.2)continue}
     if(kit.stem.some(patch=>upright(ink,x,Math.round(top+v*space),patch)>space*1.5))hits.push({x,v,s,open});
   }
 }
 hits.sort((a,b)=>b.s-a.s);const kept=[];
 for(const a of hits)if(!kept.some(b=>Math.abs(a.x-b.x)<space*.9&&Math.abs(a.v-b.v)<.9))kept.push(a);
 return view.heads=kept;
}
const steps=[[0,0],[-.18,.02],[.18,.02],[-.5,.15],[.5,.15]];
/** The best place of every column, in the order of the music. */
function arrange(view,cols,many){
 const {raw,ink,kit,staff,planes:plane}=view,{space,topAt,x0,x1}=staff,W=x1-x0,step=Math.max(1,Math.round(space/9)),count=Math.floor((W-1)/step)+1,X=k=>x0+k*step,side=Math.round(1.15*space/step);
 if(cols.length*space*1.2>W)return null;
 const tone=o=>{
   const key=o.v+'/'+o.open+o.whole+(o.alone?1:0);if(plane.has(key))return plane.get(key);
   const out=new Float32Array(count);
   for(let k=0;k<count;k++){
     const x=X(k),top=topAt(x);let one=-1;
     for(const [dy,cost] of steps)one=Math.max(one,(o.open?headAt(raw,ink,kit,x,Math.round(top+(o.v+dy)*space),{open:true,whole:o.whole,alone:o.alone}):headAt(ink,ink,kit,x,Math.round(top+(o.v+dy)*space),{alone:o.alone}))-cost);
     out[k]=one;
   }
   plane.set(key,out);return out;
 };
 const seen=cols.map(c=>{
   const out=new Float32Array(count),alone=c.tones.length===1,maps=c.tones.map(o=>tone({...o,alone})),rests=c.parts.filter(p=>p.r);
   for(let k=0;k<count;k++){
     let s=0;for(const m of maps){let one=m[k];if(many&&c.tones.length>1){if(k>=side)one=Math.max(one,m[k-side]-.12);if(k+side<count)one=Math.max(one,m[k+side]-.12)}s+=one}
     // A rest beside notes hardly helps to find the place.
     if(!maps.length){let r=0;for(const p of rests)r=Math.max(r,restNear(ink,staff,X(k),p.n,many).s);out[k]=.4*clamp(r,0,1)}
     else out[k]=s/maps.length;
   }
   return out;
 });
 const N=cols.length,end=Math.max(...cols.flatMap(c=>c.parts.map(p=>c.t+time(p.n)))),span=cols.map((c,i)=>Math.max(.25,(cols[i+1]?.t??end)-c.t)),room=span.map(d=>Math.pow(d,.55)),scale=W*.86/room.reduce((a,b)=>a+b,0),least=Math.max(1,Math.round(space*1.2/step)),cost=[],from=[];
 for(let i=0;i<N;i++){
   const c=new Float64Array(count).fill(-1e9),f=new Int32Array(count).fill(-1);
   for(let k=0;k<count;k++){
     const s=seen[i][k];
     if(!i){c[k]=s-.12*Math.max(0,k*step/W-.45)-(k*step<space*.5?.15:0);continue}
     const want=room[i-1]*scale;
     for(let q=0;q<=k-least;q++){const l=Math.log((k-q)*step/want),v=cost[i-1][q]-.13*l*l;if(v>c[k]){c[k]=v;f[k]=q}}
     c[k]+=s;
   }
   cost.push(c);from.push(f);
 }
 let k=0,best=-1e9;
 for(let q=0;q<count;q++){const left=(count-1-q)*step,l=left<space*.3?-1.2:Math.min(0,Math.log(left/(room[N-1]*scale))),v=cost[N-1][q]-.08*l*l;if(v>best){best=v;k=q}}
 const at=new Array(N);for(let i=N-1;i>=0;i--){at[i]=k;k=from[i][k]}
 return at.some(v=>v==null||v<0)?null:at.map(X);
}
/** Whether a half or whole rest is drawn here: a block on or under a line. */
function block({w,h,ink},{space,topAt},x,line,whole){
 const fits=X=>{
   if(X<0||X>=w)return false;
   const y=Math.round(topAt(X)+line*space);let a=y,b=y,q=0;
   while(!(ink[a*w+X])&&q<=space*.16){q++;a=y+(q%2?1:-1)*Math.ceil(q/2)}
   if(!ink[a*w+X])return false;b=a;
   while(a>0&&ink[(a-1)*w+X])a--;while(b<h-1&&ink[(b+1)*w+X])b++;
   const up=(y-a)/space,down=(b-y)/space;return whole?up<.24&&down>.26&&down<.78:down<.24&&up>.26&&up<.78;
 };
 const X=Math.round(x);if(!fits(X))return null;
 const most=space*2,skip=Math.max(1,space*.1);let l=X,r=X;
 for(let q=X-1,g=0;q>X-most&&g<=skip;q--)if(fits(q)){l=q;g=0}else g++;
 for(let q=X+1,g=0;q<X+most&&g<=skip;q++)if(fits(q)){r=q;g=0}else g++;
 const wide=(r-l+1)/space;return wide>=.8&&wide<=2.9?{x:(l+r)/2,wide}:null;
}
// The heights that a rest reaches, from the middle of the staff.
const reach={4:[[-2.3,-1.3],[.9,1.9]],8:[[-1.35,-.4],[.5,1.6]],16:[[-1.35,-.4],[1.4,2.6]]};
/** How well a rest fits its place. In two voices it may stand higher or lower. */
function restNear(ink,{space,topAt},x,n,many){
 const d=base(n),list=many?[0,-.5,.5,-1,1,-1.5,1.5,-2,2,-2.5,2.5,-3,3]:[0,-.25,.25,-.5,.5];let best={s:-9,dy:0};
 for(const dy of list){if(d>=4&&dy%1)continue;const s=restAt(ink,space,topAt(x),Math.round(x),d,dy)-Math.abs(dy)*(many?.02:.12);if(s>best.s)best={s,dy}}
 return best;
}
/** A rest of exactly this length: its outline, and more like it than like the others. */
function restHere(raw,ink,staff,x,n,many){
 const {space,topAt}=staff,d=base(n),{w,h}=ink;let best={s:-9,dy:0,x};
 if(d>=4){
   for(const dy of many?[0,-1,1,-2,2,-3,3]:[0])for(let q=-.9;q<=.91;q+=.3){const b=block(raw,staff,x+q*space,(d>=8?1:2)+dy,d>=8);if(b)return {s:1,dy,x:b.x,fits:true}}
   return best;
 }
 for(let q=-.6;q<=.601;q+=.1){const r=restNear(ink,staff,x+q*space,n,many);if(r.s>best.s)best={...r,x:x+q*space}}
 if(!reach[d>=2?4:d>=1?8:16]||d<.5||best.s<(d>=2?.15:.25))return best;
 // The connected ink around the place.
 if(!many)best.dy=0;
 const X=best.x,top=topAt(X)+(2+best.dy)*space,half=Math.round(space*.8),list=[];
 for(let y=Math.max(0,Math.round(top-2.6*space));y<Math.min(h,top+2.9*space);y++){for(let a=Math.max(0,Math.round(X-half));a<=Math.min(w-1,X+half);a++)if(ink.ink[y*w+a]){list.push(y);break}}
 let run=[],most=[];for(const q of list){if(run.length&&q-run.at(-1)>space*.25)run=[];run.push(q);if(run.length>most.length)most=run}
 if(!most.length)return best;
 const a=(most[0]-top)/space,b=(most.at(-1)-top)/space,[t,e]=reach[d>=2?4:d>=1?8:16];
 // The outline tells most rests apart. Only one that ends between two needs more.
 const others=(d<2&&b>=1.4?[1,.5]:[]).filter(o=>o!==(d>=1?1:.5)).map(o=>restNear(ink,staff,X,{d:o},many).s);
 return {...best,a,b,fits:a>=t[0]&&a<=t[1]&&b>=e[0]&&b<=e[1]&&best.s>Math.max(-1,...others)+.05};
}
/** One bar of rest: its sign near the middle, and no note anywhere. */
export function silent(view){
 const {raw,ink,staff}=view,{space,topAt,x0,x1}=staff;let rest=null;
 for(let x=x0+space*.6;x<x1-space*.6;x+=space*.2){
   const b=block(raw,staff,x,1,true);if(!b||rest&&Math.abs(b.x-rest.x)<space*.5)continue;
   if(rest)return false;rest=b;
 }
 if(!rest||rest.x<x0+(x1-x0)*.25)return false;
 // A clef or a metre may stand in front, but nothing under, over or behind it.
 let other=0;
 for(let x=Math.round(rest.x-space*2.4);x<x1-space*.8;x++)for(let y=Math.round(topAt(x)-space*.3);y<=topAt(x)+4.3*space;y++)if(x>=0&&ink.ink[y*ink.w+x]&&(Math.abs(x-rest.x)>space*(rest.wide/2+.2)||y>topAt(x)+space*1.95))other++;
 return other<space*space*.12&&!headsIn(view).length;
}
/**
 * Read the measure where this music expects it. voices: lists of events with
 * their start t. Resolves to null when the notes cannot even be placed.
 */
export function readBar(view,voices,at){
 const {raw,ink,bare,kit,staff,dots}=view,{space,topAt}=staff,many=voices.length>1,cols=columnsOf(voices,at),places=arrange(view,cols,many);
 if(!places)return null;
 const see=(o,x,v,alone,open=o.open)=>open?headAt(raw,ink,kit,x,Math.round(topAt(x)+v*space),{open:true,whole:o.whole,alone}):headAt(ink,ink,kit,x,Math.round(topAt(x)+v*space),{alone});
 // First every head on its own, then what hangs on it.
 for(const [i,c] of cols.entries()){
   const alone=c.tones.length===1,x=places[i];c.x=x;
   for(const o of c.tones){
     let best={own:-9,x};
     for(const [shift,cost] of many&&!alone?[[0,0],[-1.15,.12],[1.15,.12]]:[[0,0]]){
       const row=[];
       for(let q=-Math.round(space*.5);q<=space*.5;q++){let s=-9;for(const dy of [-.12,0,.12])s=Math.max(s,see(o,Math.round(x+shift*space)+q,o.v+dy,alone));row.push([s-cost,Math.round(x+shift*space)+q])}
       // A head printed wide looks right over a stretch: its middle is the place.
       const top=Math.max(...row.map(q=>q[0])),flat=row.filter(q=>q[0]>=top-.04);
       if(top>best.own)best={own:top,x:Math.round((flat[0][1]+flat.at(-1)[1])/2)};
     }
     o.x=best.x;o.own=best.own;o.other=Math.max(...[-.12,0,.12].map(dy=>see(o,o.x,o.v+dy,alone,!o.open)));
     if(o.open)o.next=Math.max(...[-.5,.5].filter(d=>!c.tones.some(q=>Math.abs(q.v-o.v-d)<.1)).flatMap(d=>[-.12,0,.12].map(dy=>see(o,o.x,o.v+d+dy,alone))));
   }
 }
 const heads=cols.flatMap(c=>c.tones.map(({x,v,open})=>({x,v,open})));
 for(const c of cols)for(const o of c.tones){
   o.off=o.open?hollow(raw,ink,staff,o.x,o.v,c.tones.map(q=>q.v),true):centred(ink,staff,o.x,o.v,c.tones.filter(q=>Math.abs(q.x-o.x)<space*.6).map(q=>q.v));
   // Far from the staff the ledger lines tell the height, also when they were
   // drawn a little too close or too wide.
   const line=o.v<-.9||o.v>4.9?ledger(raw,staff,o.x,o.v):undefined;
   if(line===undefined&&(o.v<-.9||o.v>4.9))o.strict=true;
   if(line!==undefined&&!o.open){
     const near=o.v<2?Math.ceil(o.v-.01):Math.floor(o.v+.01);
     if(line===null)o.far=true;
     else{o.at=line+o.v-near;o.off=centred(ink,staff,o.x,o.at,c.tones.map(q=>q.v+line-near))}
   }
 }
 for(const c of cols){
   for(const p of c.parts){
     if(p.r){
       const z=restHere(raw,ink,staff,c.x,p.n,many);Object.assign(p,{rest:z.fits?1:0,seen:z,x:z.x});
       p.dots=dots.filter(q=>{const v=(q.y-topAt(q.x))/space-z.dy,dx=(q.x-z.x)/space;return dx>.4&&dx<1.9&&Math.abs(v-1.5)<.35}).length;
       continue;
     }
     const vs=p.tones.map(o=>o.v),hi=p.tones.find(o=>o.v===Math.min(...vs)),lo=p.tones.find(o=>o.v===Math.max(...vs)),up=stemOf(ink,staff,hi.x,hi.v,1,hi.open),down=stemOf(ink,staff,lo.x,lo.v,-1,lo.open);
     // Of two voices at one place, the upper one has its stems up.
     const others=c.parts.filter(q=>q!==p&&!q.r),mean=a=>a.tones.reduce((s,o)=>s+o.v,0)/a.tones.length,side=!others.length?0:p.voice<others[0].voice?1:-1;
     p.stem=side>0?up:side<0?down:up.len>=down.len?up:down;
     p.crossed=others.length>0&&(mean(p)-mean(others[0]))*side>.01;
     // Where a stem leaves the staff no ledger line can be, so a flag taken for one
     // is looked for again. It is only on the right. A slur runs on to both sides.
     const tip=p.stem.len?(p.stem.end-topAt(p.stem.X))/space:2,free=tip>4.2&&lo.v<4.7||tip<-.2&&hi.v>-.7;
     p.beams=p.stem.len<2?null:beamsAt(ink,staff,p.stem);
     if(p.beams===0&&free)p.beams=beamsAt(bare,staff,p.stem,true)??0;
     p.both=!others.length&&Math.min(up.len,down.len)>2.3;
     // The stem ends at its last head. Where it goes on, a head is missing.
     p.beyond=0;p.split=false;
     if(p.stem.len>=2&&lo.v-hi.v>1.2){
       const {w}=ink,X=p.stem.X,a=Math.round(topAt(X)+(hi.v+.3)*space),b=Math.round(topAt(X)+(lo.v-.3)*space);let n=0;
       for(let y=a;y<=b;y++)if([-3,-2,-1,0,1,2,3].some(q=>X+q>=0&&X+q<w&&raw.ink[y*w+X+q]))n++;
       p.split=n<(b-a+1)*.75;
     }
     if(p.stem.len>=2&&!others.length){const {w,h}=ink,X=p.stem.X,from=Math.round(topAt(X)+(p.stem.dir>0?lo:hi).v*space);let gap=0;for(let q=0;q<4*space&&gap<=space*.3;q++){const Y=from+p.stem.dir*q;if(Y>=0&&Y<h&&[-1,0,1].some(a=>X+a>=0&&X+a<w&&ink.ink[Y*w+X+a])){p.beyond=q/space;gap=0}else gap++}}
     p.dots=Math.max(...p.tones.map(o=>{
       const line=Math.abs(o.v-Math.round(o.v))<.1,right=Math.max(...p.tones.map(q=>q.x));
       const list=dots.filter(s=>{const v=(s.y-topAt(s.x))/space,dx=(s.x-right)/space;
         return dx>.8&&dx<2.7&&(line?Math.abs(Math.abs(v-o.v)-.5)<.34:Math.abs(v-o.v)<.3)&&
           // A dot right over or under another head belongs to that one.
           !heads.some(q=>q.x>right+space*.9&&Math.abs(q.x-s.x)<space*.55)}).sort((a,b)=>a.x-b.x);
       return list.filter((s,k)=>(s.x-(k?list[k-1].x:right))/space<(k?.95:2.2)).length;
     }));
   }
   c.signs=c.tones.length?signsAt(ink,staff,Math.min(...c.tones.map(o=>o.x)),heads):[];
 }
 // Two heads of a chord have to be two in the print as well.
 for(const c of cols)for(const o of c.tones)o.merged=c.tones.some(q=>q!==o&&q.v!==o.v&&Math.abs(q.x-o.x)<space*.6&&(Math.abs(q.v-o.v)<.9||!o.open&&!q.open&&Math.abs(q.v-o.v)<1.1&&!apart(ink,staff,o.x,o.v,q.v)));
 // The short second beam of a dotted figure looks like a head on the stem.
 const stub=(p,x,v)=>{if(!p.stem||p.stem.len<2)return false;const end=(p.stem.end-topAt(p.stem.X))/space,far=(v-end)*p.stem.dir;return Math.abs(x-p.stem.X)<space*1.3&&far>-.6&&far<1.7};
 // Heads that the music does not have, with a stem or at the place of a chord.
 const parts=cols.flatMap(c=>c.parts),spare=headsIn(view).filter(a=>!cols.some(c=>c.tones.some(o=>Math.abs(o.x-a.x)<space*.75&&Math.min(Math.abs(o.v-a.v),Math.abs((o.at??o.v)-a.v))<.75)||
     // The belly of a flat, and letters below the staff that no ledger line leads to.
     c.signs?.some(s=>(a.open||s.sign==='flat')&&Math.abs(s.x+space*.3-a.x)<space*.8&&Math.abs(s.v-a.v)<1.1))&&
   // The white between a stem and its flag.
   !(a.open&&parts.some(p=>p.beams&&a.x>p.stem.X&&a.x<p.stem.X+space*1.4&&(a.v-(p.stem.end-topAt(p.stem.X))/space)*p.stem.dir>0))&&
   !((a.v<-.9||a.v>4.9)&&ledger(raw,staff,a.x,a.v)==null&&!heads.some(o=>Math.abs(o.x-a.x)<space*.9))&&
   // Clef, key and metre stand before the first note.
   !(!many&&a.x<cols[0].x-space*1.6)&&
   !parts.some(p=>p.r?p.rest&&base(p.n)===2&&a.s<.93&&Math.abs(p.x-a.x)<space*.7:stub(p,a.x,a.v)));
 for(const c of cols){
   if(!c.tones.length)continue;
   for(let v=-4;v<=8;v+=.25){
     if(c.tones.some(o=>Math.min(Math.abs(o.v-v),Math.abs((o.at??o.v)-v))<.8))continue;
     for(const x of new Set(c.tones.map(o=>o.x)))for(const d of [-.2,0,.2]){
       const X=Math.round(x+d*space),y=Math.round(topAt(X)+v*space),black=headAt(ink,ink,kit,X,y,{alone:false}),off=black>.72?centred(ink,staff,X,v,[v,...c.tones.map(o=>o.v)]):null;
       if((v<-.9||v>4.9)&&ledger(raw,staff,X,v)==null)continue;
       if(off!=null&&Math.abs(off)<.17&&!c.parts.some(p=>!p.r&&stub(p,X,v)))spare.push({x:X,v,s:black});
       else if(c.tones.some(o=>o.open)&&headAt(raw,ink,kit,X,y,{open:true,alone:false})>.6){const o=hollow(raw,ink,staff,X,v);if(o!=null&&Math.abs(o)<.14)spare.push({x:X,v,s:1})}
     }
   }
 }
 // Where a voice leaves something out, a rest that is printed must not be missed.
 if(voices.some(list=>list.some((n,j)=>Math.abs(n.t-(j?list[j-1].t+time(list[j-1]):0))>.03))||many&&new Set(voices.map(l=>(l.at(-1).t+time(l.at(-1))).toFixed(1))).size>1)
   for(let x=staff.x0+space*.8;x<staff.x1-space*.8;x+=space*.4)for(const d of [4,2,1,.5]){
     const z=restHere(raw,ink,staff,x,{d},true);if(z.fits&&z.s>.5&&!parts.some(p=>p.r&&Math.abs(p.x-z.x)<space))spare.push({x:z.x,v:2+z.dy,s:z.s,rest:true});
   }
 return {cols,space,spare:spare.filter(a=>a.rest||cols.every(c=>c.tones.every(o=>o.open||Math.abs(o.x-a.x)>space*.75||Math.abs(o.v-a.v)>1.1||apart(ink,staff,a.x,a.v,o.v))))};
}
