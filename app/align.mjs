// Find where the notes of a measure are printed. Each event looks for its own
// shape at its own height, and all of them have to appear in the order of the
// music. Nothing moves unless the whole measure is seen clearly enough.
import {time} from './model.mjs';
import {printed} from './rhythm.mjs';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
/** Ink of a page as 0/1, from any grey image {width,height,data}. */
export function inkOf({width:w,height:h,data}){
 const step=data.length===w*h?1:4,grey=k=>step===1?data[k]:(data[4*k]*3+data[4*k+1]*6+data[4*k+2])/10,hist=new Float64Array(256);
 for(let k=0;k<w*h;k+=3)hist[Math.floor(grey(k))]++;
 // Otsu: the level that separates paper and ink best on this page.
 let total=0,all=0;for(let v=0;v<256;v++){total+=hist[v];all+=v*hist[v]}
 let n=0,s=0,best=-1,level=128;
 for(let v=0;v<255;v++){
   n+=hist[v];s+=v*hist[v];if(!n||n===total)continue;
   const d=s/n-(all-s)/(total-n),q=n*(total-n)*d*d;if(q>best){best=q;level=v}
 }
 level=clamp(level,90,205);
 const ink=new Uint8Array(w*h);for(let k=0;k<ink.length;k++)ink[k]=grey(k)<=level?1:0;
 return {w,h,ink};
}
/** The staff inside a frame, followed line by line because a scan is never quite level. */
export function staffIn(page,r){
 const {w,h,ink}=page,x0=clamp(Math.round(r.x*w),0,w-1),x1=clamp(Math.round((r.x+r.w)*w),x0+1,w),space0=r.staffSpace*h,top0=r.staffTop*h;
 const row=(y,a,b)=>{y=Math.round(y);if(y<0||y>=h)return 0;let n=0;for(let x=a;x<b;x++)n+=ink[y*w+x];return n/(b-a)};
 // The middle first: over the whole width a tilted line is no line any more.
 const wide=x1-x0>space0*22,m0=wide?x0+Math.round((x1-x0)*.3):x0,m1=!wide?x1:Math.max(m0+1,x0+Math.round((x1-x0)*.7));
 let best={score:-1};
 for(let ds=-.06;ds<=.0601;ds+=.02)for(let dy=-1.2;dy<=1.2001;dy+=.05){
   const space=space0*(1+ds),top=top0+dy*space0;let s=0,low=1;
   for(let k=0;k<5;k++){const v=Math.max(row(top+k*space,m0,m1),row(top+k*space-1,m0,m1)*.98,row(top+k*space+1,m0,m1)*.98);s+=v;low=Math.min(low,v)}
   // A sixth line would mean the pattern sits one line too high or low.
   s+=low-.3*(row(top-space,m0,m1)+row(top+5*space,m0,m1))-.15*Math.abs(dy);
   if(s>best.score)best={score:s,space,top,low};
 }
 // Each end is measured on its own. The tilt between them moves the heights.
 const third=Math.round((x1-x0)/3),fit=(a,b)=>{let m={s:-1,d:0};for(let d=-.6;d<=.6001;d+=.05){let s=-.1*Math.abs(d);for(let k=0;k<5;k++){const y=best.top+(k+d)*best.space;s+=Math.max(row(y,a,b),row(y-1,a,b),row(y+1,a,b))}if(s>m.s)m={s,d}}return m.d*best.space};
 const l=fit(x0,x0+third),q=fit(x1-third,x1),slope=Math.abs(q-l)>best.space*.7?0:(q-l)/Math.max(1,x1-x0-third);
 return {...best,x0,x1,slope,topAt:x=>best.top+(slope?l+slope*(x-x0-third/2):0)};
}
// Shapes are sampled once per staff size. dx and dy are in staff spaces.
function shapes(space){
 const disc=[],core=[[],[]],side=[],around=[],rim=Array.from({length:16},()=>[]),R=Math.ceil(space*2.7),post=[[],[]],free=[[],[]],stem=[[],[]],corner=[[],[]];
 for(let y=-R;y<=R;y++)for(let x=-R;x<=R;x++){
   const u=x/space,v=y/space,a=.34,p=u*Math.cos(a)-v*Math.sin(a),q=u*Math.sin(a)+v*Math.cos(a),e=Math.hypot(p/.66,q/.46),o=[x,y];
   if(e<=.86)disc.push(o);
   if(e>.55&&e<=1.12)rim[Math.floor((Math.atan2(q/.46,p/.66)/(2*Math.PI)+1)*16)%16].push(o);
   // Above and below the middle: a ledger line may run through an open head.
   if(Math.hypot(p/.66,q/.46)<=.55&&Math.abs(v)>=.11&&Math.abs(v)<=.3&&Math.abs(u)<.3)core[v<0?0:1].push(o);
   if(Math.abs(v)>=.17&&Math.abs(v)<=.34&&Math.abs(u)>.86&&Math.abs(u)<=1.2)side.push(o);
   if(e>1.3&&e<=1.75&&Math.abs(v)>.42&&Math.abs(u)<.45)around.push(o);
   // Accidentals rise on the left or fall on the right. Stems never do.
   if(u>=-.72&&u<=-.22&&v<=-.72&&v>=-1.6)post[0].push(o);
   if(u<=.72&&u>=.22&&v>=.72&&v<=1.6)post[1].push(o);
   if(Math.abs(u)>=.75&&Math.abs(u)<=1.15&&Math.abs(v)>=.36&&Math.abs(v)<=.8)corner[v<0?0:1].push(o);
   if(u>=.3&&u<=.8&&v<=0&&v>=-2.6)stem[0].push(o);
   if(u<=-.3&&u>=-.8&&v>=0&&v<=2.6)stem[1].push(o);
   if(Math.abs(u)<.4&&Math.abs(v)>.75&&Math.abs(v)<=1.3)free[v<0?0:1].push(o);
 }
 return {disc,rim,core,side,around,post,free,stem,corner,space};
}
const mean=(page,cx,cy,list)=>{const {w,h,ink}=page;let n=0;for(const [x,y] of list){const a=cx+x,b=cy+y;if(a>=0&&a<w&&b>=0&&b<h)n+=ink[b*w+a]}return n/list.length};
/** The longest upright run of ink inside a patch, as a share of its height. */
function upright({w,h,ink},cx,cy,list){
 let best=0;const runs=new Map();
 for(const [x,y] of list){const a=cx+x,b=cy+y,on=a>=0&&a<w&&b>=0&&b<h&&ink[b*w+a];const t=on?(runs.get(x)??0)+1:0;runs.set(x,t);if(t>best)best=t}
 return best;
}
/** How much a note head is seen here, from 0 to about 1. */
export function headAt(page,bare,kit,x,y,{open=false,whole=false,alone=true}={}){
 let s;const side=mean(page,x,y,kit.side);
 if(open){
   let round=0;for(const part of kit.rim)round+=mean(page,x,y,part)>.16?1/16:0;
   s=round-1.5*Math.max(0,Math.min(mean(bare,x,y,kit.core[0]),mean(bare,x,y,kit.core[1]))-.12)-1.1*Math.max(0,mean(bare,x,y,kit.side)-.42);
   if(round<.8)s-=.3;
   // The bars of a tremolo run past where a head would end.
   s-=2*Math.max(0,Math.max(mean(bare,x,y,kit.corner[0]),mean(bare,x,y,kit.corner[1]))-.45);
 }else s=mean(page,x,y,kit.disc)-.55*Math.max(0,side-.12)-.25*Math.max(0,mean(page,x,y,kit.around)-.55);
 if(s>.3&&alone){
   const tall=kit.space*.62;
   for(const patch of kit.post)if(upright(bare,x,y,patch)>tall)s-=open?.45:.3;
   if(whole&&(mean(bare,x,y,kit.free[0])>.5||mean(bare,x,y,kit.free[1])>.5))s-=.15;
 }
 return s;
}
/** The page without the lines of this staff: short runs of ink on a line go. */
export function withoutStaff(page,staff){
 const {w,h,ink}=page,out={w,h,ink:ink.slice()},{space,topAt,x0,x1}=staff,limit=Math.max(2,Math.round(space*.32));
 for(let x=Math.max(0,x0-Math.round(space*2));x<Math.min(w,x1+Math.round(space*2));x++)for(let k=0;k<5;k++){
   const y=Math.round(topAt(x)+k*space);
   for(let s=-Math.ceil(space*.15);s<=Math.ceil(space*.15);s++){
     const at=y+s;if(at<0||at>=h||!ink[at*w+x])continue;
     let a=at,b=at;while(a>0&&ink[(a-1)*w+x])a--;while(b<h-1&&ink[(b+1)*w+x])b++;
     if(b-a+1<=limit)for(let q=a;q<=b;q++)out.ink[q*w+x]=0;
     break;
   }
 }
 return out;
}
// Rests are drawn as strokes: points that must be ink and points that must not.
// Coordinates are staff spaces from the middle of the staff.
const trace=(...points)=>points.slice(1).flatMap(([x,y],k)=>{const [a,b]=points[k],n=Math.max(1,Math.round(Math.hypot(x-a,y-b)/.17));return Array.from({length:n},(_,i)=>[a+(x-a)*i/n,b+(y-b)*i/n])}).concat([points.at(-1)]);
const restShapes={
 4:{ink:trace([-.22,-1.35],[.28,-.7],[-.16,-.2],[.34,.55]).concat(trace([.3,.5],[-.22,.55],[-.1,1.2])),none:[[-.85,-1],[-.85,0],[-.85,.8],[.95,-1],[.95,-.2],[.95,.6],[.95,1.2],[0,-2],[0,-2.4],[0,2.1],[0,2.5],[-.55,-.6]]},
 8:{ink:trace([.4,-.62],[.2,0],[0,.62],[-.08,.95]).concat([[-.34,-.55],[-.25,-.5],[-.38,-.62],[-.05,-.4],[.15,-.45]]),none:[[-.5,.3],[-.5,.8],[.6,.3],[.6,.8],[0,-1.3],[-.4,-1.3],[.4,-1.4],[0,1.7],[-.95,-.5],[.95,-.5],[-.3,.35],[.45,1.4]]},
 16:{ink:trace([.55,-.62],[.3,.2],[.05,1],[-.15,1.9]).concat([[-.2,-.55],[0,-.42],[.3,-.45],[-.45,.45],[-.2,.58],[.05,.55]]),none:[[-.6,1.3],[.7,.6],[.6,1.3],[0,-1.3],[.5,-1.4],[-.9,-.4],[1.1,-.5],[0,2.6],[-1,.5]]}
};
function restAt(bare,space,top,x,d,dy=0){
 const {w,h,ink}=bare,mid=top+(2+dy)*space;
 if(d>=4){
   const half=Math.round(space*.5),cell=(a,b,r=half,cx=x)=>{let n=0,t=0;for(let y=Math.max(0,Math.round(top+(a+dy)*space));y<Math.min(h,Math.round(top+(b+dy)*space));y++)for(let q=cx-r;q<=cx+r;q++){t++;if(q>=0&&q<w)n+=ink[y*w+q]}return t?n/t:0};
   const [a,b]=d>=8?[1.1,1.45]:[1.58,1.93],wing=Math.round(space*.18),out=Math.round(space*1.15);
   return cell(a,b)-1.2*Math.max(0,cell(a+.75,a+2)-.03)-1.2*Math.max(0,cell(a-1.4,a-.4)-.03)-.8*Math.max(cell(a,b,wing,x-out),cell(a,b,wing,x+out));
 }
 const kit=restShapes[d>=2?4:d>=1?8:16],r=Math.max(1,Math.round(space*.13));
 const near=(px,py)=>{const cx=Math.round(x+px*space),cy=Math.round(mid+py*space);for(let b=-r;b<=r;b++)for(let a=-r;a<=r;a++){const X=cx+a,Y=cy+b;if(X>=0&&X<w&&Y>=0&&Y<h&&ink[Y*w+X])return 1}return 0};
 const at=(px,py)=>{const X=Math.round(x+px*space),Y=Math.round(mid+py*space);return X>=0&&X<w&&Y>=0&&Y<h?ink[Y*w+X]:0};
 let s=0;for(const [px,py] of kit.ink)s+=near(px,py);
 let z=0;for(const [px,py] of kit.none)z+=at(px,py);
 let v=s/kit.ink.length-1.6*z/kit.none.length;
 // Rests are slanted. Sharps, stems and bar lines run straight.
 if(v>.3){
   let run=0;const y0=Math.max(0,Math.round(mid-2.2*space)),y1=Math.min(h,Math.round(mid+2.4*space));
   for(let q=Math.max(0,Math.round(x-.6*space));q<=Math.min(w-1,x+.6*space);q++){let n=0;for(let y=y0;y<y1;y++){n=ink[y*w+q]?n+1:0;if(n>run)run=n}}
   v-=.7*clamp(run/space-(d>=2?1.55:1.35),0,1);
 }
 return v;
}
const level=(n,base)=>4-(n.p-base)/2;
// Only the notes are judged. Rests are a weak hint for the order.
function trust(events,scores){
 const notes=scores.filter((_,i)=>!events[i].r),low=Math.min(...notes),mid=notes.reduce((a,b)=>a+b,0)/notes.length;
 return {sure:Math.min(low+.15,mid)};
}
// Black heads that no note of the music stands on. A measure with some of them
// was read with too few notes, so its positions cannot be trusted either.
function others(page,bare,kit,{space,topAt},X,count,taken,base){
 const hits=[];
 for(let k=Math.ceil(space*.4/(X(1)-X(0)));k<count-Math.ceil(space*.4/(X(1)-X(0)));k++){
   const x=X(k),top=topAt(x);
   for(let v=-3;v<=7;v+=.5){
     const s=headAt(page,bare,kit,x,Math.round(top+v*space));
     if(s<=.88)continue;
     // A real note has a stem. Letters, slurs and dots do not.
     const stem=kit.stem.some(patch=>upright(page,x,Math.round(top+v*space),patch)>space*1.5);
     if(stem)hits.push({x,v,s});
   }
 }
 hits.sort((a,b)=>b.s-a.s);const kept=[];
 for(const a of hits)if(!kept.some(b=>Math.abs(a.x-b.x)<space*.9))kept.push(a);
 return kept.filter(a=>!taken.some(t=>Math.abs(t.x-a.x)<space*1.15)).length;
}
/** Print positions for one measure: {u:[...],scores,sure,why}. u is null when unsure. */
export function alignMeasure(page,r,events,{base=30,loose=false}={}){
 if(events.every(n=>n.r))return {u:null,sure:0,why:'音符がありません',rest:true};
 const staff=staffIn(page,r),{space,topAt,x0,x1}=staff,W=x1-x0,no=why=>({u:null,sure:0,why,staff});
 if(staff.low<.45||space<5)return no('五線を見つけられません');
 if(events.length*space*1.2>W)return no('枠が狭すぎます');
 const kit=shapes(space),bare=withoutStaff(page,staff),step=Math.max(1,Math.round(space/9)),count=Math.floor((W-1)/step)+1,X=k=>x0+k*step;
 const seen=events.map(n=>{
   const out=new Float32Array(count),d=printed(n.d)??n.d;
   for(let k=0;k<count;k++){
     const x=X(k),top=topAt(x);
     if(n.r){let one=-9;for(const [dy,cost] of d>=4?[[0,0]]:[[0,0],[-.25,.03],[.25,.03],[-.5,.06],[.5,.06]])one=Math.max(one,restAt(bare,space,top,x,d,dy)-cost);out[k]=.4*clamp(one,0,1);continue}
     let s=0;const all=[n,...n.chord??[]];
     for(const t of all){
       const y=top+level(t,base)*space;let one=-1;
       for(const [dy,cost] of loose?[[0,0],[-.18,.02],[.18,.02],[-.5,.15],[.5,.15],[-1,.3],[1,.3]]:[[0,0],[-.18,.02],[.18,.02],[-.5,.22],[.5,.22]])one=Math.max(one,headAt(page,bare,kit,x,Math.round(y+dy*space),{open:d>=4,whole:d>=8,alone:!n.chord?.length})-cost);
       if(loose)one=Math.max(one,headAt(page,bare,kit,x,Math.round(y),{open:d<4,alone:!n.chord?.length})-.3);
       s+=one;
     }
     out[k]=s/all.length;
   }
   return out;
 });
 // Spacing is only a hint: longer notes usually have more room behind them.
 const room=events.map(n=>Math.pow(Math.max(.25,time(n)),.55)),total=room.reduce((a,b)=>a+b,0),scale=W*.86/total,least=Math.max(1,Math.round(space*1.2/step));
 const N=events.length,cost=[],from=[];
 for(let i=0;i<N;i++){
   const c=new Float64Array(count).fill(-1e9),f=new Int32Array(count).fill(-1);
   for(let k=0;k<count;k++){
     const s=seen[i][k];
     if(!i){c[k]=s-.12*Math.max(0,(k*step)/W-.45)-(k*step<space*.5?.15:0);continue}
     const want=room[i-1]*scale;
     for(let q=0;q<=k-least;q++){
       const g=(k-q)*step,l=Math.log(g/want),v=cost[i-1][q]-.13*l*l;
       if(v>c[k]){c[k]=v;f[k]=q}
     }
     c[k]+=s;
   }
   cost.push(c);from.push(f);
 }
 let k=0,best=-1e9;const last=cost[N-1];
 for(let q=0;q<count;q++){const left=(count-1-q)*step,l=left<space*.3?-1.2:Math.min(0,Math.log(left/(room[N-1]*scale))),v=last[q]-.08*l*l;if(v>best){best=v;k=q}}
 const at=new Array(N);for(let i=N-1;i>=0;i--){at[i]=k;k=from[i][k]}
 if(at.some(v=>v==null||v<0))return no('並びを決められません');
 const scores=at.map((q,i)=>seen[i][q]);
 const extra=others(page,bare,kit,staff,X,count,at.map((q,i)=>({x:X(q),n:events[i]})),base);
 return {u:at.map((q,i)=>events[i].r?null:(q*step+.5)/W),scores,...trust(events,scores),extra,staff,...(loose?{tones:at.map((q,i)=>events[i].r?null:reread(page,bare,kit,staff,X(q),events[i],base))}:{})};
}
// What the print shows at the place found for a note, compared with what the
// music says: one or two steps higher or lower, open instead of black.
function reread(page,bare,kit,{space,topAt},x,n,base){
 const open=(printed(n.d)??n.d)>=4,tones=[n,...n.chord??[]],out=[],j=Math.max(1,Math.round(space*.12));
 const see=(v,o)=>{let best=-9;for(const dx of [-j,0,j])for(const dy of [-.14,0,.14])best=Math.max(best,headAt(page,bare,kit,x+dx,Math.round(topAt(x)+(v+dy)*space),{open:o,alone:tones.length===1}));return best};
 for(const [k,t] of tones.entries()){
   const v=level(t,base),own=see(v,open),other=see(v,!open);let step=0,top=own;
   for(const d of [-2,-1,1,2]){if(tones.some(q=>q!==t&&Math.abs(level(q,base)-(v-d/2))<.1))continue;const s=see(v-d/2,open);if(s>top){top=s;step=d}}
   out.push({k,own,other,step,top});
 }
 return out;
}
/** Judge a measure of a result against the print, without moving anything. */
export function judgeBar(page,m,base){
 const r=(m.regions.length?m.regions:m.candidates)[0],z=alignMeasure(page,r,m.events,{base,loose:true});
 if(!z.u)return {state:z.rest?'rest':'unseen',tones:[]};
 return {state:'read',sure:z.sure,extra:z.extra,u:z.u,tones:z.tones};
}
/** Below this a measure stays as it is. Set on scans that were compared by eye. */
export const enough=.7;
/** Look at one measure of a score. state: 'fit', or why it is left alone. */
export function alignBar(page,m,base){
 const r=(m.regions.length?m.regions:m.candidates)[0],layered=Object.keys(m.layers??{}).length>0,z=alignMeasure(page,r,m.events,{base});
 if(z.rest)return {state:'rest'};
 if(!z.u)return {state:'unseen'};
 if(z.sure<(layered?.85:enough))return {state:'unseen'};
 if(!layered&&z.extra)return {state:'more',extra:z.extra};
 return {state:'fit',u:z.u,sure:z.sure};
}
/** Whether a measure has one frame of its own to look at. */
export function alignable(c,i){
 const m=c.measures[i],frames=m.regions.length?m.regions:m.candidates;
 if(m.sampleIndex!=null||!frames.length)return 'frame';
 if(frames.length>1)return 'broken';
 if(c.measures.some((q,k)=>k<=i&&k+(q.restSpan??0)>i)||m.pattern||m.events.every(n=>n.r))return 'rest';
 return '';
}
/** Take the positions over. Rests lose theirs and stand between the notes. */
export function place(c,found){
 for(const [id,u] of found){
   const m=c.measures.find(m=>m.id===id);
   if(m?.events.length!==u.length)throw Error('調べた後に小節が変わりました。もう一度調べてください');
   m.events.forEach((n,j)=>{if(u[j]==null||n.r)delete n.u;else n.u=u[j]});
 }
}
