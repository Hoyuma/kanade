// 原譜の1ページから、向き・傾き・段・小節線の候補・黒玉を見つける。原本は変えない。
// Works on grey pixels alone: no page, no network. The numbers here were settled
// on real prints (docs/PRINT.md); every length is measured in `p`, the distance
// between two staff lines, so the size of the picture does not matter.
const median=l=>{const s=[...l].sort((a,b)=>a-b),n=s.length;return n?n%2?s[n>>1]:(s[n/2-1]+s[n/2])/2:0};
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
/** The mean of a window of (2ry+1)×(2rx+1), smaller at the edges. */
function box(a,W,H,ry,rx){
 let src=a;const out=new Float32Array(W*H);
 if(ry){const sum=new Float64Array(W);for(let y=0;y<Math.min(H,ry);y++)for(let x=0,o=y*W;x<W;x++)sum[x]+=src[o+x];
   for(let y=0;y<H;y++){const o=y*W,add=(y+ry)*W,drop=(y-ry-1)*W,n=1/(Math.min(H-1,y+ry)-Math.max(0,y-ry)+1);if(y+ry<H)for(let x=0;x<W;x++)sum[x]+=src[add+x];if(drop>=0)for(let x=0;x<W;x++)sum[x]-=src[drop+x];for(let x=0;x<W;x++)out[o+x]=sum[x]*n}
   src=out}
 if(rx){const row=new Float64Array(W+1);for(let y=0;y<H;y++){const o=y*W;for(let x=0;x<W;x++)row[x+1]=row[x]+src[o+x];for(let x=0;x<W;x++){const l=Math.max(0,x-rx),r=Math.min(W,x+rx+1);out[o+x]=(row[r]-row[l])/(r-l)}}}
 else if(!ry)out.set(a);
 return out;
}
/** Ink or paper, against the paper around it. */
function inked(g,W,H,th){
 const w=W>>2,h=H>>2,q=new Float32Array(w*h);for(let y=0;y<h*4;y++)for(let x=0,o=y*W,t=(y>>2)*w;x<w*4;x++)q[t+(x>>2)]+=g[o+x]/16;
 const m=box(q,w,h,10,10),b=new Uint8Array(W*H);
 for(let y=0;y<H;y++){const t=Math.min(h-1,y>>2)*w,o=y*W;for(let x=0;x<W;x++)b[o+x]=g[o+x]<Math.max(Math.max(m[t+Math.min(w-1,x>>2)],120)*th,70)?1:0}
 return b;
}
/** The most common "black + white" down the page: the distance of staff lines. */
function pitch(b,W,H){
 const h=new Float64Array(200),step=(at,n,stride)=>{
   const s=[],e=[];let was=b[at];for(let i=1;i<n;i++){const v=b[at+i*stride];if(v!==was){(v?s:e).push(i-1);was=v}}
   if(s.length+e.length<6||!s.length||!e.length)return;
   while(e.length&&e[0]<=s[0])e.shift();const k=Math.min(s.length,e.length),per=[],ok=[];
   for(let i=0;i<k-1;i++){per.push(s[i+1]-s[i]);ok.push(e[i]-s[i]<.4*per[i]&&per[i]<200&&per[i]>5)}
   for(let i=0;i<per.length-1;i++)if(ok[i]&&ok[i+1]&&Math.abs(per[i]-per[i+1])<=1.5)h[per[i]]++;
 };
 for(let x=Math.floor(W/20);x<W-Math.floor(W/20);x+=7)step(x,H,W);
 const sum=h.reduce((a,v)=>a+v,0);if(sum<200)return [0,0];
 let p=0,top=-1;for(let i=0;i<200;i++){const v=.5*(h[i-1]??0)+h[i]+.5*(h[i+1]??0);if(v>top){top=v;p=i}}
 let a=0,n=0;for(let i=p-1;i<=p+1;i++){a+=(h[i]??0)*i;n+=h[i]??0}return [a/Math.max(1,n),sum];
}
const turned=(a,W,H,rot)=>{
 if(!rot)return [a,W,H];const out=new a.constructor(W*H);
 if(rot===180){for(let i=0,n=W*H;i<n;i++)out[n-1-i]=a[i];return [out,W,H]}
 // Counter-clockwise, as a mathematician turns.
 for(let y=0;y<H;y++)for(let x=0;x<W;x++)out[rot===90?(W-1-x)*H+y:x*H+H-1-y]=a[y*W+x];return [out,H,W];
};
/** Turned a little about the middle, so that the staff lines lie level. */
function levelled(g,W,H,s){
 if(Math.abs(s)<=.0004)return g;const t=Math.atan(s),c=Math.cos(t),n=Math.sin(t),out=new Uint8Array(W*H).fill(255),cx=W/2,cy=H/2;
 const cubic=(a,b,c,d,t)=>b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)));
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   const dx=x+.5-cx,dy=y+.5-cy,u=c*dx-n*dy+cx-.5,v=n*dx+c*dy+cy-.5,i=Math.floor(u),j=Math.floor(v);if(i<0||j<0||i>=W-1||j>=H-1)continue;
   const fx=u-i,fy=v-j,x0=Math.max(0,i-1),x3=Math.min(W-1,i+2),row=k=>{const o=clamp(k,0,H-1)*W;return cubic(g[o+x0],g[o+i],g[o+i+1],g[o+x3],fx)};
   out[y*W+x]=clamp(Math.round(cubic(row(j-1),row(j),row(j+1),row(j+2),fy)),0,255);
 }
 return out;
}
/** How dark each row is, in K upright strips of the page. */
function strips(b,W,H,K){
 const e=Array.from({length:K+1},(_,i)=>Math.floor(W*.03+(W*.94)*i/K)),r=[];
 for(let k=0;k<K;k++){const a=new Float64Array(H),n=e[k+1]-e[k];for(let y=0;y<H;y++){let s=0;for(let x=e[k],o=y*W;x<e[k+1];x++)s+=b[o+x];a[y]=s/n}r.push(a)}
 return {e,r};
}
function skew(b,W,H,p){
 const {e,r}=strips(b,W,H,24),win=Math.floor(p*3),flat=r.map(a=>{const m=box(a,H,1,0,win);return a.map((v,i)=>v-m[i])}),dev=flat.map(a=>{const m=a.reduce((s,v)=>s+v,0)/H;return Math.sqrt(a.reduce((s,v)=>s+(v-m)**2,0)/H)}),R=Math.floor(p*1.5),l=[];
 for(const g of [4,8])for(let i=0;i<24-g;i++){
   if(dev[i]<.02||dev[i+g]<.02)continue;const a=flat[i],c=flat[i+g];let best=-Infinity,k=0;
   for(let d=-R;d<=R;d++){let s=0;for(let y=R;y<H-R;y++)s+=a[y]*c[y+d];if(s>best){best=s;k=d}}
   l.push([k/(e[i+g]-e[i]),best]);
 }
 if(!l.length)return 0;l.sort((a,b)=>a[0]-b[0]);const half=l.reduce((s,v)=>s+v[1],0)/2;let s=0;for(const [v,w] of l){s+=w;if(s>=half)return v}return l.at(-1)[0];
}
const lerp=(xs,ys,x)=>{const n=xs.length;if(x<=xs[0])return ys[0];if(x>=xs[n-1])return ys[n-1];let i=1;while(xs[i]<x)i++;return ys[i-1]+(ys[i]-ys[i-1])*(x-xs[i-1])/(xs[i]-xs[i-1])};
/** Every staff: the course of its middle line, and where it begins and ends. */
function staves(b,W,H,p){
 const K=30,{e,r}=strips(b,W,H,K),near=r.map(a=>a.map((v,i)=>Math.max(v,a[i-1]??0,a[i+1]??0))),c=[],at=(a,y)=>{y=clamp(y,0,H-1.001);const i=y|0,f=y-i;return a[i]*(1-f)+a[i+1]*f};
 for(let k=0;k<K;k++){const o=new Float64Array(H);for(let y=0;y<H;y++){
   let lo=9,lo2=9,s=0;for(let q=-2;q<=2;q++){const v=at(near[k],y+q*p);s+=v;if(v<lo){lo2=lo;lo=v}else if(v<lo2)lo2=v}
   const m=(at(r[k],y-1.5*p)+at(r[k],y-.5*p)+at(r[k],y+.5*p)+at(r[k],y+1.5*p))/4,z=(at(r[k],y-3*p)+at(r[k],y+3*p))/2;o[y]=.5*lo2+.5*s/5-.45*m-.35*z}c.push(o)}
 const reach=Math.floor(p*.35),d=c.map(a=>{const o=new Float64Array(H);for(let y=0;y<H;y++){let v=-9;for(let q=Math.max(0,y-reach);q<=Math.min(H-1,y+reach);q++)if(a[q]>v)v=a[q];o[y]=v}return o}),t=new Float64Array(H),row=new Float64Array(K);
 for(let y=0;y<H;y++){for(let k=0;k<K;k++)row[k]=d[k][y];row.sort();let s=0;for(let k=8;k<K;k++)s+=row[k];t[y]=s/(K-8)}
 const u=t.slice(),edge=Math.floor(2*p),wide=Math.floor(5.2*p),found=[];u.fill(0,0,edge);u.fill(0,H-edge);
 for(;;){
   let k=0;for(let y=1;y<H;y++)if(u[y]>u[k])k=y;if(!(u[k]>=.33))break;
   let best=-1,to=k;for(let y=Math.max(0,Math.ceil(k-p*.5));y<=Math.min(H-1,k+p*.5);y++){let s=0;for(const a of c)s+=Math.max(0,a[y]);if(s>best){best=s;to=y}}
   found.push(to);u.fill(0,Math.max(0,to-wide),to+wide+1);u[k]=0;
 }
 found.sort((a,b)=>a-b);const mid=Array.from({length:K},(_,i)=>(e[i]+e[i+1])/2),out=[];
 for(const k of found){
   const R=Math.floor(p*.6),good=[],ys=[];c.forEach((a,i)=>{let v=-9,o=0;for(let q=-R;q<=R;q++){const w=a[clamp(k+q,0,H-1)];if(w>v){v=w;o=q}}if(v>.35){good.push(mid[i]);ys.push(k+o)}});if(good.length<6)continue;
   let yy=mid.map(x=>lerp(good,ys,x));yy=yy.map((v,i)=>.25*(yy[i-1]??v)+.5*v+.25*(yy[i+1]??v));
   const path=new Float64Array(W);for(let x=0,i=1;x<W;x++){while(i<K-1&&mid[i]<x)i++;path[x]=x<=mid[0]?yy[0]:x>=mid[K-1]?yy[K-1]:yy[i-1]+(yy[i]-yy[i-1])*(x-mid[i-1])/(mid[i]-mid[i-1])}
   const n=Math.floor(p*2),cs=new Int32Array(W+1);for(let x=0;x<W;x++){let l=0;for(let q=-2;q<=2;q++){const y=clamp(Math.round(path[x]+q*p),1,H-2)*W+x;l+=b[y]|b[y-W]|b[y+W]}
     // Solid black, as the shadow at the edge of a scan, is no staff: there is paper between lines.
     let full=0;if(x<W*.05||x>W*.95)for(const q of [-1.5,-.5,.5,1.5])full+=b[clamp(Math.round(path[x]+q*p),0,H-1)*W+x];cs[x+1]=cs[x]+(l>=4&&full<4?1:0)}
   const g=[];for(let x=0;x+n<=W;x++)if((cs[x+n]-cs[x])/n>.75)g.push(x);if(g.length<p*8)continue;out.push({path,x0:g[0],x1:g.at(-1)+n});
 }
 return out;
}
/** g: grey, one byte a dot. up: 0 or 1 when the other pages have settled which way is up. */
export function detect(g,w,h,up){
 const o={w,h,p:0,rot:0,skew:0,systems:[]};let b,p,n,p2,n2,th;
 // A page with thin or pale lines is looked at again with a gentler limit.
 for(th of [.78,.86,.91,.95]){b=inked(g,w,h,th);[p,n]=pitch(b,w,h);const [side,sw,sh]=turned(b,w,h,90);[p2,n2]=pitch(side,sw,sh);if(Math.max(n,n2)>=800&&(n>=n2?p:p2)>5&&(n>=n2?p:p2)<45)break}
 let rot=0;if(n2>n*1.3){rot=90;p=p2;n=n2}o.rot=rot;if(!p||n<800)return o;o.p=p;
 let G,W,H,s,ss,bd;[b,W,H]=turned(b,w,h,rot);s=skew(b,W,H,p);
 const look=()=>{[G,W,H]=turned(g,w,h,rot);b=inked(levelled(G,W,H,s),W,H,th);ss=staves(b,W,H,p);bd=new Uint8Array(W*H);for(let i=0;i<W*H;i++)bd[i]=b[i]|(i%W?b[i-1]:0)|(i%W<W-1?b[i+1]:0)},col=(x,a,z)=>{let s=0;a=Math.max(0,a);z=Math.min(H,z);for(let y=a;y<z;y++)s+=bd[y*W+x];return z>a?s/(z-a):0};
 look();if(!ss.length)return o;
 // Which way is up: clefs, and the line that joins the staves, stand at the left.
 const ink=(st,a,z)=>{const l=[];for(let x=Math.max(0,a);x<Math.min(W,z);x++){let s=0,c=0;for(let y=Math.max(0,Math.trunc(st.path[x]-1.6*p));y<Math.min(H,Math.trunc(st.path[x]+1.6*p));y++){s+=b[y*W+x];c++}l.push(c?s/c:0)}return l.length?l.reduce((a,v)=>a+v,0)/l.length:0};
 const le=median(ss.map(q=>ink(q,Math.trunc(q.x0+.6*p),Math.trunc(q.x0+3*p)))),ri=median(ss.map(q=>ink(q,Math.trunc(q.x1-3*p),Math.trunc(q.x1-.6*p))));
 const edge=(a,c,side)=>{const k=side<0?'x0':'x1',u=a[k],v=c[k],lo=side<0?Math.min(u,v)-1.5*p:Math.min(u,v)-1.2*p,hi=side<0?Math.max(u,v)+1.2*p:Math.max(u,v)+1.5*p,ya=Math.trunc(a.path[clamp(u,0,W-1)]+2*p),yb=Math.trunc(c.path[clamp(v,0,W-1)]-2*p);if(yb<=ya)return 0;let m=0;for(let x=Math.trunc(Math.max(0,lo));x<Math.trunc(Math.min(W,hi));x++)m=Math.max(m,col(x,ya,yb));return m};
 const pairs=()=>ss.slice(1).map((c,i)=>[ss[i],c]),L=pairs().filter(([a,c])=>edge(a,c,-1)>.9).length,R=pairs().filter(([a,c])=>edge(a,c,1)>.9).length;
 o.up=(L-R)/Math.max(1,ss.length-1)*2+Math.log(Math.max(le,.01)/Math.max(ri,.01));
 if(up==null?o.up<0:(rot>=180?1:0)!==up){rot=(rot+180)%360;look()}
 Object.assign(o,{rot,skew:s,W,H});if(!ss.length)return o;
 const wide=median(ss.map(q=>q.x1-q.x0));ss=ss.filter(q=>q.x1-q.x0>.35*wide);
 // Staves joined by the line at the left are one system.
 const groups=[[ss[0]]];for(const [a,c] of pairs()){if(edge(a,c,-1)>(ss.length>20?.55:.85))groups.at(-1).push(c);else groups.push([c])}
 // The picture without its staff lines, and the heads that are left.
 const nb=b.slice(),lim=Math.max(2,Math.round(p*.32)),hh=Math.max(1,Math.floor(p*.18)),m=lim+hh,order=[0];for(let d=1;d<=hh;d++)order.push(-d,d);
 for(const q of ss)for(let k=-2;k<=2;k++)for(let x=0;x<W;x++){
   const y=Math.round(q.path[x]+k*p),on=d=>b[clamp(y+d,0,H-1)*W+x];let c0=null;for(const d of order)if(on(d)){c0=d;break}if(c0==null)continue;
   let a=c0,z=c0;for(let i=0;i<=lim&&a>-m&&on(a-1);i++)a--;for(let i=0;i<=lim&&z<m&&on(z+1);i++)z++;if(z-a+1<=lim)for(let d=a;d<=z;d++)nb[clamp(y+d,0,H-1)*W+x]=0;
 }
 const fr=box(nb,W,H,Math.max(1,Math.round(p*.3)),Math.max(1,Math.round(p*.38))),sd=box(nb,W,H,Math.max(1,Math.round(p*.12)),Math.max(1,Math.round(p*1.15))),hd=new Float32Array(W*H),thick=new Uint8Array(W*H);
 for(let i=0;i<W*H;i++){hd[i]=fr[i]>.86?fr[i]-.35*Math.max(0,sd[i]-.8):0;thick[i]=fr[i]>.78?1:0}
 // Heavy ink that goes on sideways is a beam, not a head.
 {const run=box(thick,W,H,0,Math.max(2,Math.round(p*.62))),out=Math.round(p*.75);for(let y=0;y<H;y++){let last=-1e9;const t=y*W;for(let x=0;x<W;x++){if(run[t+x]>.985)last=x;if(x-last<=out)hd[t+x]=0}last=1e9;for(let x=W-1;x>=0;x--){if(run[t+x]>.985)last=x;if(last-x<=out)hd[t+x]=0}}}
 const mean=(a,ya,yb,xa,xb)=>{ya=Math.max(0,ya);yb=Math.min(H,yb);xa=Math.max(0,xa);xb=Math.min(W,xb);if(yb<=ya||xb<=xa)return 0;let s=0;for(let y=ya;y<yb;y++)for(let x=xa;x<xb;x++)s+=a[y*W+x];return s/(yb-ya)/(xb-xa)};
 for(const sy of groups){
   const n=sy.length,x0=Math.trunc(median(sy.map(q=>q.x0))),x1=Math.trunc(median(sy.map(q=>q.x1))),r=Math.max(1,Math.floor(p*.2)),yc=sy.map(q=>q.path[(x0+x1)>>1]),y0=yc.reduce((a,v)=>a+v,0)/n;
   const spread=a=>{const o=new Float64Array(W);for(let x=0;x<W;x++)if(a[x])for(let d=-r;d<=r;d++)if(x+d>=0&&x+d<W)o[x+d]=1;return o},slide=(a,d)=>{d=Math.round(d);const o=new Float64Array(W);for(let x=0;x<W;x++)o[x]=a[x+d]??0;return o};
   const run=(top,k)=>{const f=new Float64Array(W);for(let x=0;x<W;x++){const a=Math.round(top(x));let s=0;for(let d=0;d<k;d++)s+=bd[clamp(a+d,0,H-1)*W+x];f[x]=s/k}return f};
   const tall=Math.round(4*p)+1,full=sy.map(q=>run(x=>q.path[x]-2*p,tall));let fs=full.map(f=>spread(f.map(v=>v>.93?1:0)));
   // Bar lines of a scan lean: the slant at which they stand upright together.
   let slant=0;if(n>5){let best=-1;const a=Math.max(0,Math.trunc(x0+1.5*p)),z=Math.min(W,x1+Math.trunc(p));for(let i=0;i<41;i++){const t=-.03+.06*i/40,d=yc.map(y=>Math.round(t*(y-y0)));let s=0;for(let x=a;x<z;x++){let v=0;for(let j=0;j<n;j++)v+=fs[j][x+d[j]]??0;s+=(v/n)**6}s-=Math.abs(t)*2;if(s>best){best=s;slant=t}}}
   fs=fs.map((f,i)=>slide(f,slant*(yc[i]-y0)));const gaps=[];
   for(let j=0;j<n-1;j++){const k=Math.trunc(median(sy[j].path.map((v,x)=>Math.trunc(sy[j+1].path[x]-2*p)-Math.trunc(v+2*p))));if(k<2)continue;const top=sy[j].path;gaps.push(slide(spread(run(x=>Math.trunc(top[x]+2*p),k).map(v=>v>.93?1:0)),slant*((yc[j]+yc[j+1])/2-y0)))}
   const avg=l=>{const o=new Float64Array(W);for(const a of l)for(let x=0;x<W;x++)o[x]+=a[x]/l.length;return o},line=avg(fs),gp=avg(gaps),u=line.map((v,x)=>v+.3*gp[x]),cand=[];
   u.fill(0,0,Math.max(0,Math.trunc(x0+1.5*p)));u.fill(0,Math.min(W,Math.trunc(x1+1.5*p)));
   for(;;){
     let k=0;for(let x=1;x<W;x++)if(u[x]>u[k])k=x;if(line[k]<.45||u[k]<=0)break;
     let z=k;while(z+1<W&&u[z+1]>=u[k]-1e-9)z++;const c=(k+z)>>1,far=Math.floor(1.6*p);let ca=c,cb=c,any=false;for(let x=Math.max(0,c-far);x<Math.min(W,c+far);x++)if(line[x]>=.6*line[c]){if(!any)ca=x;cb=x;any=true}
     const width=(cb-ca+1)/p,heavy=full.reduce((s,f)=>{let v=0;for(let x=ca;x<=cb;x++)v+=f[x];return s+v/(cb-ca+1)},0)/n*width,d1=Math.max(1,Math.floor(.3*p)),d2=Math.max(2,Math.floor(.8*p));
     // The digits of a time signature have ink on both sides; a bar line has not.
     let sl=0,sr=0;sy.forEach((q,i)=>{const xx=Math.round(slant*(yc[i]-y0)),Y=q.path[clamp(c+xx,0,W-1)],a=Math.trunc(Y-1.8*p),z=Math.trunc(Y+1.8*p);sl+=mean(nb,a,z,ca+xx-d2,Math.max(1,ca+xx-d1))/n;sr+=mean(nb,a,z,cb+xx+d1,cb+xx+d2)/n});
     // Repeat dots: ink in the two spaces beside the middle line, and only there.
     const r1=Math.max(1,Math.round(.18*p)),dots=(sg,from)=>{let best=0;for(let i=0;i<13;i++){const dx=.25+.1*i;let v=0;sy.forEach((q,j)=>{const xx=Math.round(from+sg*dx*p+slant*(yc[j]-y0)),Y=q.path[clamp(xx,0,W-1)],f=k=>mean(nb,Math.round(Y+k*p)-r1,Math.round(Y+k*p)+r1+1,xx-r1,xx+r1+1),wd=sg<0?mean(nb,Math.trunc(Y-.7*p),Math.trunc(Y+.7*p),xx-Math.trunc(p),Math.max(1,xx-Math.trunc(.6*p))):mean(nb,Math.trunc(Y-.7*p),Math.trunc(Y+.7*p),xx+Math.trunc(.6*p),xx+Math.trunc(p));if(Math.min(f(-.5),f(.5))-Math.max(f(-1.5),f(1.5))-.5*wd>.35)v++});best=Math.max(best,v/n)}return best};
     cand.push({dl:dots(-1,ca),dr:dots(1,cb),side:Math.min(sl,sr),x:c,s:line[c],g:gp[c],thick:heavy});const off=Math.floor(1.3*p);u.fill(0,Math.max(0,c-off),c+off+1);u[k]=0;
   }
   cand.sort((a,b)=>a.x-b.x);const heads=[],ink=[];
   sy.forEach((q,i)=>{
     const above=sy[i-1]?.path,below=sy[i+1]?.path,pts=[],dy=Math.floor(.7*p),dx=Math.floor(p),taken=new Set(),got=[];
     for(let x=Math.max(0,x0);x<x1;x++){const v=q.path[x],hi=above?Math.max(v-6.5*p,(v+above[x])/2):v-6.5*p,lo=below?Math.min(v+6.5*p,(v+below[x])/2):v+6.5*p;for(let y=Math.max(0,Math.ceil(hi));y<=Math.min(H-1,lo);y++)if(hd[y*W+x]>0)pts.push(y*W+x)}
     pts.sort((a,b)=>hd[b]-hd[a]||a-b);
     for(const t of pts){if(taken.has(t))continue;const y=t/W|0,x=t%W;for(let j=y-dy;j<=y+dy;j++)for(let k=x-dx;k<=x+dx;k++)if(k>=0&&k<W)taken.add(j*W+k);got.push([x,Math.round((q.path[x]-y)/p*20)/10])}
     heads.push(got);
     const line=new Array(Math.ceil(W/8)).fill(0),deep=Math.floor(6.4*p);for(let x=0;x<W;x++){const a=Math.round(q.path[x]-3.2*p);for(let d=0;d<deep;d++)line[x>>3]+=nb[clamp(a+d,0,H-1)*W+x]}ink.push(line);
   });
   o.systems.push({x0,x1,slant,y0,y:sy.map(q=>[x0,(x0+x1)>>1,x1].map(x=>Math.round(q.path[clamp(x,0,W-1)]*10)/10)),cand,heads,ink});
 }
 return o;
}
/** What the pages say together about which way is up; the pages to look at again. */
export function wrongWay(pages){
 const l=pages.filter(o=>o.up!=null),want=l.reduce((s,o)=>s+clamp(o.up,-1.5,1.5),0)>=0?0:1;
 return {want,again:pages.flatMap((o,i)=>o.up!=null&&(o.rot>=180?1:0)!==want&&Math.abs(o.up)<1.5?[i]:[])};
}
