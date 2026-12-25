// 見つけた段と小節線を、もう分かっている小節の並びに、順番を守って当てはめる。
// The music is known; only the places on the paper are asked for. Numbers and
// reasons: docs/PRINT.md. Nothing here is certain by itself, so every bar gets
// a margin: how much worse the best other place would have been.
import {Q} from './engine-notation.mjs';
const K=4,SKIP=5,MISS=6,JUMP=14,NOPRINT=14,WEAK=4,CAP=3,TEMP=.6,PIN=12,SURE=5,no=-1e9;
const median=l=>{const s=[...l].sort((a,b)=>a-b),n=s.length;return n?n%2?s[n>>1]:(s[n/2-1]+s[n/2])/2:0},peak=l=>{let k=0;for(let i=1;i<l.length;i++)if(l[i]>l[k])k=i;return k};
/** A line of any length as K points, from the first to the last. */
const shape=(h,out,o)=>{let m=0;for(let i=0;i<K;i++){const t=i*(h.length-1)/(K-1),j=Math.min(h.length-1,t|0),v=h[j]+((h[j+1]??h[j])-h[j])*(t-j);out[o+i]=v;m+=v/K}for(let i=0;i<K;i++)out[o+i]-=m};
function clean(sy,p){
 const out=[];for(const c of sy.cand)for(const k of ['dl','dr'])c[k]=c[k]>.4&&c.thick>=.98?1:0;
 for(const c of sy.cand){
   const d=(c.x-sy.x0)/p;if(d<3.2||d<11&&c.thick>.62||d<18&&c.dr>.5&&!out.length){if(c.dr>.5)sy.rs=true;continue}
   if(c.side>.2)c.s*=.6;if(c.s<.45)continue;const last=out.at(-1);
   // A bar line with a new time beside it, or a double one, is one line.
   if(last&&c.x-last.x<3.4*p){if(c.s>last.s+.2)out[out.length-1]=c;const now=out.at(-1);for(const k of ['dl','dr'])now[k]=Math.max(now[k],last[k],c[k]);continue}
   out.push(c);
 }
 return out;
}
/** What each part, or a few parts together on one staff, should show bar by bar. */
function expected(piece,small){
 const B=piece.bars,st=piece.starts,parts=piece.parts,n=B+2,units=[],feat=notes=>{
   const f={c:new Float32Array(n),k:new Float32Array(n*K),has:new Uint8Array(n),act:new Uint8Array(n)},by=new Map();
   for(const x of notes){let b=1;while(b<B&&st[b+1]<=x.at)b+=16;while(b>1&&(b>B||st[b]>x.at))b--;if(!by.has(b))by.set(b,[]);by.get(b).push(x);for(let e=b;e<=B&&st[e]<x.at+x.dur;e++)f.act[e]=1}
   for(const [b,l] of by){const t=new Map();for(const x of l)if(x.dur<2*Q)t.set(x.at,Math.max(t.get(x.at)??-1,x.midi*7/12));f.c[b]=t.size;if(t.size>1){shape([...t].sort((a,z)=>a[0]-z[0]).map(v=>v[1]),f.k,b*K);f.has[b]=1}}
   return f};
 const add=ix=>units.push({ix,perc:ix.every(i=>parts[i].notes[0]?.stroke),...feat(ix.flatMap(i=>parts[i].notes))});
 parts.forEach((p,i)=>{add([i]);for(const m of [2,3,4])if(i+m<=parts.length&&parts.slice(i,i+m).every(q=>q.inst===p.inst))add(Array.from({length:m},(_,j)=>i+j))});
 // A condensed score puts whole families on one staff.
 if(small)for(const g of ['fl ob ecl cl','fl ob ecl cl asax','cl','asax tsax hn euph','asax tsax hn euph cl','tp','tp hn','tp hn tb','hn tb','bn bcl bsax euph tu cb tb','tu cb bsax','tu cb bsax bn bcl','tp hn tb euph tu','pic fl ob ecl cl tp','tb euph tu','cl asax hn']){const s=new Set(g.split(' ')),ix=parts.flatMap((p,i)=>s.has(p.inst)?[i]:[]);if(ix.length)add(ix)}
 return {units,all:feat(parts.flatMap(p=>p.notes))};
}
/** The same signs, read from the paper between two lines. */
function observe(sy,p,edges){
 const N=sy.y.length,n=edges.length,o={N,n,c:new Float32Array(N*n),k:new Float32Array(N*n*K),has:new Uint8Array(N*n),ink:new Float32Array(N*n),tot:new Float32Array(n)},xs=[];
 for(let s=0;s<N;s++){
   const sh=sy.slant*(sy.y[s][1]-sy.y0),h=[...sy.heads[s]].sort((a,b)=>a[0]-b[0]),x=h.map(v=>v[0]-sh),cs=[0];for(const v of sy.ink[s])cs.push(cs.at(-1)+v);const top=cs.length-1,own=[...x];
   edges.forEach(([a,b],e)=>{
     const i=s*n+e,q=[];x.forEach((v,j)=>{if(v>a+.5*p&&v<b-.3*p)q.push(j)});
     if(q.length){const g=[h[q[0]][1]];for(let j=1;j<q.length;j++)if(h[q[j]][0]-h[q[j-1]][0]>.8*p)g.push(h[q[j]][1]);else g[g.length-1]=Math.max(g.at(-1),h[q[j]][1]);o.c[i]=g.length;if(g.length>1){shape(g,o.k,i*K);o.has[i]=1}}
     const ia=Math.floor((a+sh+.6*p)/8),ib=Math.floor((b+sh-.5*p)/8);o.ink[i]=(cs[Math.min(top,Math.max(ia,Math.min(ib,top)))]-cs[Math.max(0,Math.min(ia,top))])/p/p;
     // One lonely blob in the middle is the rest of a silent bar.
     if(o.c[i]===1&&o.ink[i]<2.8&&h[q[0]][1]>.1&&h[q[0]][1]<2.4&&(h[q[0]][0]-a)/(b-a)>.25&&(h[q[0]][0]-a)/(b-a)<.75){o.c[i]=0;for(const j of q)own[j]=-1}
   });
   for(const v of own)xs.push(v);
 }
 xs.sort((a,b)=>a-b);edges.forEach(([a,b],e)=>{let last=null,k=0;for(const v of xs)if(v>a+.5*p&&v<b-.3*p){if(last==null||v-last>.45*p)k++;last=v}o.tot[e]=k});
 return o;
}
/** How well a stretch of one staff agrees with one bar of one unit. */
function agree(o,i,E,b){
 const c=o.c[i],e=E.c[b],d=(c-e)/(.7+.22*Math.max(c,e));let v=-.5*d*d;
 if(o.has[i]&&E.has[b]){let r=0,a=0;for(let q=0;q<K;q++){const x=o.k[i*K+q],y=E.k[b*K+q];r+=Math.abs(x-y);a+=Math.abs(x)+Math.abs(y)}v+=Math.min(1.3,Math.max(-1.5,.5+.35*.5*a/K-.75*r/K))}
 if(E.act[b]){if(o.ink[i]<.9)v-=1.2}else if(o.ink[i]>2.2)v-=1.5;
 return v<-CAP?-CAP:v;
}
const together=(o,e,all,b)=>{const m=Math.max(o.tot[e],all.c[b]),d=(o.tot[e]-all.c[b])/(1+.2*m);return Math.max(-.5*d*d,-4)};
/** A file often goes on with the players' own sheets. Those are not the score. */
function scoreOnly(pages){
 const tall=pages.map(g=>Math.max(0,...g.systems.map(s=>s.y.length))),most=Math.max(0,...tall);if(most<6)return pages;
 const last=tall.findLastIndex(n=>n>3),first=tall.findIndex(n=>n>3);return pages.map((g,i)=>i>last&&tall.length-1-last>1||i<first&&first>3?{...g,systems:[]}:g);
}
/** The systems of all pages in reading order, with their bar lines made plain. */
function systemsOf(pages){
 pages=scoreOnly(pages);const most=Math.max(0,...pages.flatMap(g=>g.systems.map(s=>s.y.length))),out=[];
 pages.forEach((pg,page)=>{
   if(pg.systems.length>8||!pg.systems.length)return;const p=pg.p,T=.8*p,big=Math.max(...pg.systems.map(s=>s.y.length)),L=pg.systems.map(s=>({...s,cand:s.cand.map(c=>({...c}))}));
   const bx=s=>s.cand.filter(c=>c.s>.8&&c.side<.2&&c.x>s.x0+11*p).map(c=>c.x),near=(a,b)=>a.filter(x=>b.some(y=>Math.abs(x-y)<T)).length/a.length;
   // Blocks with the same bar lines are one system, with whatever lies between.
   for(let k=0;k<L.length;k++)for(let j=L.length-1;j>k;j--){
     const a=bx(L[k]),b=bx(L[j]),g=L.slice(k,j+1);if(Math.min(L[k].y.length,L[j].y.length)<2||g.reduce((s,v)=>s+v.y.length,0)>1.15*most||a.length<4||b.length<4||near(a,b)<.8||near(b,a)<.8||!g.slice(1,-1).every(s=>s.y.length<4||near(a,bx(s))>.6))continue;
     const top=g.reduce((m,s)=>s.y.length>m.y.length?s:m),others=[L[k],L[j]].filter(s=>s!==top),xs=others.flatMap(s=>s.cand.map(c=>c.x)),one={...top};for(const f of ['y','heads','ink'])one[f]=g.flatMap(s=>s[f]);one.cand=top.cand.filter(c=>c.s>.95||!others.length||!xs.length||xs.some(x=>Math.abs(c.x-x)<T));L.splice(k,j-k+1,one);break;
   }
   for(const sy of L){if(sy.y.length<2&&!(big>=5&&L.length>1&&sy.x1-sy.x0>60*p)||!sy.cand.length)continue;out.push(Object.assign(sy,{page,p}))}
 });
 // Where bar lines run on between the staves, one that stops there is a row of
 // stems. Known before near lines become one, or a stem could swallow a bar line.
 const gm=median(out.flatMap(s=>s.cand.filter(c=>c.s>.9&&c.side<.2&&c.x>s.x0+11*s.p).map(c=>c.g)));
 for(const s of out){if(gm>.6)for(const c of s.cand)c.s*=.5+.5*Math.min(1,c.g/gm);s.cand=clean(s,s.p)}return out.filter(s=>s.cand.length);
}
/** piece: settled. pages: what detect() found, in order. pins: the systems somebody
 *  has settled, as {page,top,bar}: the system begins with this bar, whatever else.
 *  runs: each time it is played, [first bar, edges of the bars across the page], as
 *  somebody has seen them. */
export function fit(piece,pages,pins=[]){
 const sys=systemsOf(pages),S=sys.length,B=piece.bars,empty={systems:[],bars:Array.from({length:B},(_,i)=>({bar:i+1}))};if(!S||!piece.parts.some(p=>p.notes.length))return empty;
 // Which system is meant: the page, and about how high on it. A first bar holds the
 // system; bars whose places were seen hold these places.
 const held=new Map(),firsts=[];for(const v of pins){
   let k=-1,far=.03;sys.forEach((s,i)=>{const d=Math.abs(Math.max(0,(Math.min(...s.y.map(y=>y[1]))-4*s.p)/pages[s.page].H)-v.top);if(s.page===v.page&&d<far){far=d;k=i}});if(k<0||v.bar<1||v.bar>B)continue;
   const W=pages[sys[k].page].W;if(!v.runs){firsts.push([v.bar,k]);held.set(v.bar,{s:k})}else for(const [bar,cuts] of v.runs){firsts.push([bar,k]);for(let i=0;i<cuts.length-1&&bar+i<=B;i++)held.set(bar+i,{s:k,x0:cuts[i]*W,x1:cuts[i+1]*W})}}
 const inPlace=(x,h)=>x.s===h.s&&(h.x0==null?x.head==null||x.head<50:Math.abs(x.x0-h.x0)<1.2*sys[h.s].p&&Math.abs(x.x1-h.x1)<1.2*sys[h.s].p);
 const {units,all}=expected(piece,median(sys.map(s=>s.y.length))<=6),U=units.length,w=units.map(u=>u.perc?.35:1),lead=s=>s.x0+3.5*s.p,score=(o,i,u,b)=>(agree(o,i,units[u],b)+.8)*w[u]-.8;
 // Each system alone first: which bar it might begin with, and which staff is whose.
 const first=sys.map(sy=>{
   const xs=sy.cand.map(c=>c.x),strong=sy.cand.filter(c=>c.s>.8).map(c=>c.x),ed=[lead(sy),...strong.length?strong:xs],o=observe(sy,sy.p,ed.slice(1).map((x,i)=>[ed[i],x])),{N,n}=o,sc=new Float32Array(N*U*(B+2)).fill(no);
   for(let s=0;s<N;s++)for(let u=0;u<U;u++){const at=(s*U+u)*(B+2);for(let b=1;b<=B;b++){const m=Math.min(n,B+1-b);let v=-(n-m)*2;for(let e=0;e<m;e++)v+=score(o,s*n+e,u,b+e);sc[at+b]=v}}
   let top=[no,no],b0=1,own=null;const row=new Float32Array(U),pick=(s,b)=>{for(let u=0;u<U;u++)row[u]=sc[(s*U+u)*(B+2)+b];return peak(row)};
   for(let b=1;b<=B;b++){const a=Array.from({length:N},(_,s)=>pick(s,b));let z=-.35*(N-new Set(a).size);a.forEach((u,s)=>z+=sc[(s*U+u)*(B+2)+b]);for(let e=0;e<n&&b+e<=B;e++)z+=together(o,e,all,b+e);if(z>top[0]){top=[z,top[0]];b0=b;own=a}else if(z>top[1])top[1]=z}
   const gain=new Float32Array(N*U);for(let s=0;s<N;s++){let m=no;for(let u=0;u<U;u++)m=Math.max(m,sc[(s*U+u)*(B+2)+b0]);for(let u=0;u<U;u++)gain[s*U+u]=sc[(s*U+u)*(B+2)+b0]-m}
   return {o,b0,margin:top[0]-top[1],own,gain,
     as:a=>{let best=no;for(let b=1;b<=B;b++){const m=Math.min(n,B+1-b);let v=-(n-m)*2*N;for(let s=0;s<N;s++)for(let e=0;e<m;e++)v+=score(o,s*n+e,a[s],b+e);if(v>best)best=v}return best/N}};
 });
 // Systems with as many staves share what they know, the certain ones most.
 let who=sys.map((sy,i)=>{
   const N=sy.y.length,seen=new Map(),as=a=>{const k=a.join();if(!seen.has(k))seen.set(k,first[i].as(a));return seen.get(k)},z=[];
   sys.forEach((t,j)=>{if(j!==i&&t.y.length===N&&first[j].margin>=2)z.push([as(first[j].own),j])});z.push([as(first[i].own)-.35,i]);
   const top=Math.max(...z.map(v=>v[0])),acc=new Float64Array(N*U);for(const [v,j] of z){const f=Math.exp((v-top)*8)*Math.min(Math.max(first[j].margin,.3),20)/20;first[j].gain.forEach((g,q)=>acc[q]+=f*g)}
   return Array.from({length:N},(_,s)=>peak(acc.subarray(s*U,s*U+U)));
 });
 // States: in system s, the stretch from line i to line j is one bar.
 const X=[],off=[],obs=sys.map((sy,s)=>{
   const p=sy.p,xs=[lead(sy),...sy.cand.map(c=>c.x)],sc=[1,...sy.cand.map(c=>c.s)],th=[0,...sy.cand.map(c=>c.thick)],hard=SKIP+8*Math.min(1,Math.max(0,sy.y.length-3)/7),edges=[];off.push(X.length);
   for(let i=0;i<xs.length;i++)for(let j=i+1;j<Math.min(xs.length,i+7);j++){
     let sk=0;for(let q=i+1;q<j;q++)sk+=th[q]>.8&&Math.min(xs[q]-xs[i],xs[j]-xs[q])<9*p?1.2:hard*Math.max(0,(sc[q]-.55)/.45)**2+.15;if(sk>26||xs[j]-xs[i]<2*p)continue;
     edges.push([xs[i],xs[j]]);X.push({s,i,j,x0:xs[i],x1:xs[j],cost:sk+WEAK*Math.max(0,(.9-sc[j])/.45),head:i===0?0:i===1?xs[1]-xs[0]<9*p?1.2:MISS+3:99});
   }
   return observe(sy,p,edges);
 }),n=X.length;if(!n)return empty;off.push(n);
 const emission=()=>{const em=new Float64Array(n*(B+2));sys.forEach((sy,s)=>{const o=obs[s],a=who[s],f=Math.min(1,14/a.length);for(let e=0;e<o.n;e++)for(let b=1;b<=B;b++){let v=0;for(let i=0;i<a.length;i++)v+=agree(o,i*o.n+e,units[a[i]],b)*w[a[i]];const q=off[s]+e;em[q*(B+2)+b]=(v*f+together(o,e,all,b))*TEMP-X[q].cost}});
   for(const [b,h] of held)if(X.some(x=>inPlace(x,h)))for(let q=0;q<n;q++)if(!inPlace(X[q],h))em[q*(B+2)+b]=-1e7;
   // First means first: what comes before it stands before that system, unless a repeat near there leads back.
   for(const [b,s] of firsts){const m=count[s];if(Re.some(r=>pe[r]>cum[s]&&pe[r]<=cum[s]+2*m))continue;for(let c=Math.max(1,b-m);c<b;c++)if(held.get(c)?.s!==s)for(let q=0;q<n;q++)if(X[q].s===s)em[q*(B+2)+c]=-1e7}
   return em};
 function relearn(path){
   const by=new Map();for(const [b,q] of path)if(q>=0){const s=X[q].s;if(!by.has(s))by.set(s,[]);by.get(s).push([b,q-off[s]])}
   const acc=new Map();for(const [s,l] of by){const o=obs[s],a=new Float64Array(o.N*U);for(let i=0;i<o.N;i++)for(let u=0;u<U;u++)for(const [b,e] of l)a[i*U+u]+=score(o,i*o.n+e,u,b);acc.set(s,a)}
   return sys.map((sy,s)=>{const N=sy.y.length,g=[...acc.keys()].filter(t=>sys[t].y.length===N);if(g.length<3)return who[s];
     // Only systems whose staves already look alike teach each other.
     let z=g.filter(t=>who[t].filter((u,i)=>u===who[s][i]).length>.5*N);if(z.length<3)z=g.length>.6*S?g:[];if(z.length<3)return who[s];
     const sum=new Float64Array(N*U);for(const t of z)acc.get(t).forEach((v,i)=>sum[i]+=v);return Array.from({length:N},(_,i)=>peak(sum.subarray(i*U,i*U+U)))});
 }
 // From one bar to the next: along the system, on to the next, or by the signs of a repeat.
 const into=new Map(),end=sys.map((_,s)=>Math.max(...X.slice(off[s],off[s+1]).map(x=>x.j),0));X.forEach((x,q)=>{const k=x.s+','+x.j;if(!into.has(k))into.set(k,[]);into.get(k).push(q)});
 const lines=s=>[lead(sys[s]),...sys[s].cand.map(c=>c.x)],pred=X.map(x=>{
   const l=(into.get(x.s+','+x.i)??[]).map(r=>[r,0]),cs=sys[x.s].cand,xx=lines(x.s),tt=[9,...cs.map(c=>c.thick)];
   if(x.i>1&&xx[x.i]-xx[x.i-1]<8.5*sys[x.s].p&&Math.max(tt[x.i-1],tt[x.i])>.8)for(const r of into.get(x.s+','+(x.i-1))??[])l.push([r,1]);
   if(x.head<50&&x.s>0)for(let j=1;j<=end[x.s-1];j++){const left=sys[x.s-1].cand.slice(j),pen=left.reduce((a,c)=>a+Math.max(SKIP,MISS+3)*Math.max(0,(c.s-.55)/.45)**2,0)+(left.length?3:0);for(const r of into.get(x.s-1+','+j)??[])l.push([r,pen+x.head])}
   return l;
 }),succ=X.map(()=>[]);pred.forEach((l,q)=>{for(const [r,v] of l)succ[r].push([q,v])});
 const line=(q,j)=>sys[X[q].s].cand[j-1],lastOf=s=>sys[s].cand.at(-1),all_=X.map((_,q)=>q);
 const Re=all_.filter(q=>line(q,X[q].j).dl>.5),isRe=X.map((x,q)=>line(q,x.j).dl>.5);
 const Rs=all_.filter(q=>{const x=X[q],s=sys[x.s];return x.i>0&&line(q,x.i).dr>.5||x.i>1&&line(q,x.i-1).dr>.5&&line(q,x.i).x-line(q,x.i-1).x<8.5*s.p||x.i===1&&s.rs&&x.head<2||x.i===0&&(s.rs||x.s===0||lastOf(x.s-1).dr>.5)});
 const Ra=all_.filter(q=>X[q].i>0?line(q,X[q].i).dl>.5:X[q].s>0&&lastOf(X[q].s-1).dl>.5);
 const count=sys.map(s=>s.cand.filter(c=>c.s>.8).length),cum=[0];for(const v of count)cum.push(cum.at(-1)+v);
 const pos=X.map(x=>cum[x.s]+x.i*count[x.s]/Math.max(1,end[x.s])),pe=X.map(x=>cum[x.s]+x.j*count[x.s]/Math.max(1,end[x.s])),byEnd=all_.toSorted((a,b)=>pe[a]-pe[b]),byStart=all_.toSorted((a,b)=>pos[a]-pos[b]);
 const count2=(l,v,at)=>{let a=0,b=l.length;while(a<b){const m=(a+b)>>1;if(at[l[m]]<=v)a=m+1;else b=m}return a},below=(l,v,at)=>{let a=0,b=l.length;while(a<b){const m=(a+b)>>1;if(at[l[m]]<v)a=m+1;else b=m}return a};
 const kEnd=X.map((_,q)=>count2(byEnd,pos[q],pe)),kStart=X.map((_,q)=>below(byStart,pe[q],pos));
 // Back to the nearest beginning of a repeat; the second time a first ending may be left out.
 const back=Re.map(r=>{const d=Rs.map(q=>pos[q]-pe[r]),m=Math.max(no,...d.filter(v=>v<-.4));return Rs.flatMap((q,i)=>Math.abs(d[i]-m)<1.1?[[q,1.5]]:[])}),over=Ra.map(q=>all_.filter(r=>pos[q]-pe[r]>.4&&pos[q]-pe[r]<9));
 // Three ways to be somewhere: the first time, the second time of a repeat, and
 // going over it again after a D.C. or D.S. That one is only tried from one place
 // `P` at a time, and leads on only to what follows `P`: freer, it would become a
 // cheap way around any trouble.
 const start=X.map((x,q)=>x.s===0&&x.head<50?x.head:8+MISS*pos[q]),fin=pe.map(v=>-MISS*(cum.at(-1)-v)),Y=3*n,done=q=>q<2*n?fin[q%n]:Math.max(fin[q%n],-JUMP/2);
 // The best so far along the lines: [value,state] of those that end before a place, or after it.
 const ahead=(A,m)=>{const o=new Int32Array(n);let k=0;for(let i=0;i<n;i++){if(A[byEnd[i]]+m*pe[byEnd[i]]>=A[byEnd[k]]+m*pe[byEnd[k]])k=i;o[i]=byEnd[k]}return q=>{const r=kEnd[q]>0?o[kEnd[q]-1]:-1;return r<0?[no,-1]:[A[r]-m*(pos[q]-pe[r]),r]}};
 const behind=A=>{const o=new Int32Array(n);let k=n-1;for(let i=n-1;i>=0;i--){if(A[byEnd[i]]>=A[byEnd[k]])k=i;o[i]=byEnd[k]}return q=>kEnd[q]<n?[A[o[kEnd[q]]],o[kEnd[q]]]:[no,-1]};
 function forward(A,P){
   const A1=A.subarray(n,2*n),A2=A.subarray(2*n),v=new Float64Array(Y).fill(no),g=new Int32Array(Y).fill(-1),to=(q,x,h)=>{if(x>v[q]){v[q]=x;g[q]=h}};
   for(let q=0;q<n;q++)for(const [r,c] of pred[q]){
     // A second time ends at the repeat sign and goes on as a first.
     if(isRe[r]){to(q,A[r]-6-c,r);to(q,A1[r]-c,r+n)}else{to(q,A[r]-c,r);to(q+n,A1[r]-c,r+n)}to(q+2*n,A2[r]-c,r+2*n)}
   Ra.forEach((q,i)=>{for(const r of over[i]){to(q,A1[r]-2,r+n);to(q+2*n,A2[r]-2,r+2*n)}});Re.forEach((r,i)=>{for(const [q,c] of back[i])to(q+n,A[r]-c,r)});
   const best=A.slice(0,n);for(let q=0;q<n;q++)if(A1[q]>best[q])best[q]=A1[q];const far=ahead(best,MISS),again=behind(best),of=r=>A1[r]>A[r]?r+n:r;let leave=[no,-1],coda=-1;if(P!=null)for(let r=0;r<n;r++){if(Math.abs(pe[r]-P)<.3&&best[r]>leave[0])leave=[best[r],r];if(coda<0||A2[r]>A2[coda])coda=r}
   for(let q=0;q<n;q++){let [x,r]=far(q);if(r>=0)to(q,x-JUMP,of(r));if(P==null){[x,r]=again(q);if(r>=0)to(q,x-JUMP,of(r));continue}if(pos[q]>P-.3)to(q,A2[coda]-JUMP-MISS*Math.max(0,pos[q]-P),coda+2*n);if(leave[1]>=0&&pos[q]<P-3)to(q+2*n,leave[0]-JUMP,of(leave[1]))}return [v,g];
 }
 function backward(A,P){
   const v=new Float64Array(Y).fill(no),up=(q,x)=>{if(x>v[q])v[q]=x},far=new Float64Array(n+1).fill(no),again=new Float64Array(n+1).fill(no);let coda=no,leave=no;if(P!=null)for(let t=0;t<n;t++){if(pos[t]>P-.3)coda=Math.max(coda,A[t]-MISS*Math.max(0,pos[t]-P));if(pos[t]<P-3)leave=Math.max(leave,A[t+2*n])}
   for(let i=n-1;i>=0;i--){const t=byStart[i];far[i]=Math.max(far[i+1],A[t]-MISS*pos[t])}for(let i=0;i<n;i++)again[i+1]=Math.max(again[i],A[byStart[i]]);
   for(let q=0;q<n;q++){for(const [t,c] of succ[q]){up(q,A[t]-c-(isRe[q]?6:0));up(q+n,(isRe[q]?A[t]:A[t+n])-c);up(q+2*n,A[t+2*n]-c)}
     const k=kStart[q],f=Math.max(far[k]+MISS*pe[q],P==null?again[k]:Math.abs(pe[q]-P)<.3?leave:no)-JUMP;up(q,f);up(q+n,f);up(q+2*n,coda-JUMP)}
   Ra.forEach((q,i)=>{for(const r of over[i]){up(r+n,A[q]-2);up(r+2*n,A[q+2*n]-2)}});Re.forEach((r,i)=>{for(const [q,c] of back[i])up(r,A[q+n]-c)});return v;
 }
 function solve(em,P){
   const blank=()=>new Float64Array(Y).fill(no),F=[null,blank()],G=[null,blank()],bk=[null,null],at=(q,b)=>em[(q%n)*(B+2)+b];for(let q=0;q<n;q++)F[1][q]=at(q,1)-start[q];
   for(let b=2;b<=B;b++){const A=F[b-1].map((v,q)=>Math.max(v,G[b-1][q])),[v,g]=forward(A,P);for(let q=0;q<Y;q++){if(q<n&&b<=open&&-NOPRINT*(b-1)-start[q]>v[q]){v[q]=-NOPRINT*(b-1)-start[q];g[q]=-1}v[q]+=at(q,b)}F.push(v);G.push(held.has(b)?new Float64Array(Y).fill(no):A.map(x=>x-NOPRINT));bk.push(g)}
   const R=[];R[B]=new Float64Array(Y);for(let q=0;q<Y;q++)R[B][q]=done(q);for(let b=B-1;b>0;b--)R[b]=backward(R[b+1].map((v,q)=>v+at(q,b+1)),P).map((v,q)=>held.has(b+1)?v:Math.max(v,R[b+1][q]-NOPRINT));
   let total=no,q=0;for(let i=0;i<Y;i++){const v=Math.max(F[B][i],G[B][i])+done(i);if(v>total){total=v;q=i}}
   const path=[];for(let b=B;b>=1;b--){if(q<0||G[b][q]>F[b][q]){path.push([b,-1]);continue}path.push([b,q]);q=b>1?bk[b][q]:-1}return {total,path:path.reverse(),F,R,em};
 }
 const open=Math.min(B,...held.keys()); // before the first settled bar, bars may be missing from the paper
 const learn=(P,most)=>{let r;for(let it=0;it<most;it++){r=solve(emission(),P);if(it<most-1){const next=relearn(r.path.map(([b,q])=>[b,q<0?-1:q%n]));if(next.every((a,s)=>a.every((u,i)=>u===who[s][i])))break;who=next}}return r};
 let r=learn(null,3);
 // Back without a repeat sign: perhaps a D.C. or D.S. Try every line near there.
 const stuck=r.path.findIndex(([,q],i)=>{const a=r.path[i-1]?.[1];return i&&q>=0&&a>=0&&pos[q%n]<pe[a%n]-3&&!(q>=n&&isRe[a%n])});
 if(stuck>0){
   const s0=X[r.path[stuck-1][1]%n].s,places=[...new Set(X.flatMap((x,q)=>Math.abs(x.s-s0)<=1?[pe[q]]:[]))],em=emission(),was=who;let best=null;
   for(const P of places){const t=solve(em,P).total;if(!best||t>best[0])best=[t,P]}
   if(best[0]>r.total+SURE){const t=learn(best[1],3);if(t.total>r.total+SURE)r=t;else who=was}
 }
 const odd=new Set(),used=sys.map(()=>new Set());
 for(const [,q0] of r.path){if(q0<0)continue;const x=X[q0%n];for(let z=x.i;z<x.j;z++)used[x.s].add(z);for(let z=x.i+1;z<x.j;z++){const c=sys[x.s].cand[z-1];if(c.s>.8&&c.thick<.9)odd.add(x.s)}}
 sys.forEach((sy,s)=>{const xx=lines(s);sy.cand.forEach((c,z)=>{if(!used[s].has(z)&&xx[z+1]-xx[z]>(z?9:11)*sy.p&&c.s>.8)odd.add(s)})});
 const bars=r.path.map(([b,q0])=>{
   if(q0<0)return {bar:b};const q=q0%n,x=X[q],p=sys[x.s].p,at=(q,b)=>b<1||b>B?-99:r.em[q*(B+2)+b];let other=no;
   for(let t=0;t<n;t++){if(X[t].s===x.s&&Math.abs(X[t].x0-x.x0)<1.2*p&&Math.abs(X[t].x1-x.x1)<1.2*p)continue;for(let l=t;l<Y;l+=n)other=Math.max(other,r.F[b][l]+r.R[b][l])}
   return {bar:b,sys:x.s,x0:x.x0,x1:x.x1,margin:r.total-other,pin:at(q,b)-Math.max(at(q,b-1),at(q,b+1)),pass:q0>=n?2:1};
 });
 // The bars each system could well begin with, the likeliest first.
 const begin=sys.map(()=>new Map());X.forEach((x,q)=>{if(x.head<50)for(let b=1;b<=B;b++)for(let l=q;l<Y;l+=n){const v=r.F[b][l]+r.R[b][l];if(v>(begin[x.s].get(b)??no))begin[x.s].set(b,v)}});
 const seen=new Set(bars.filter(b=>{const h=held.get(b.bar);return h?.x0!=null&&b.sys!=null&&inPlace({s:b.sys,x0:b.x0,x1:b.x1},h)}).map(b=>b.bar));
 // A leap that no sign asks for may be right, but it is not certain.
 r.path.forEach(([,q],i)=>{const a=r.path[i-1]?.[1];if(!i||q<0||a<0)return;const x=X[q%n],y=X[a%n];if(q>=2*n||a>=2*n||pred[q%n].some(v=>v[0]===a%n)||isRe[a%n]||over[Ra.indexOf(q%n)]?.includes(a%n))return;odd.add(x.s).add(y.s)});
 /** For somebody who is to look at a doubtful system: the few staves that tell the bars
  *  apart best, and what should stand there, bar by bar. */
 const clue=(s,list)=>{
   const l=list.filter(b=>b.sys===s),at=l[0]?.bar;if(!at)return null;let z=at;for(const b of l)if(b.bar-z<=3)z=Math.max(z,b.bar);const from=Math.max(1,at-1),to=Math.min(B,z+1,from+15),bs=Array.from({length:to-from+1},(_,i)=>from+i),word=(ns,b)=>{const a=piece.starts[b],e=piece.starts[b+1],on=new Set(ns.filter(x=>x.at>=a&&x.at<e).map(x=>x.at));return on.size?on.size+(ns.some(x=>x.at>=a&&x.at<e&&x.dur>=2*Q)?'長':''):ns.some(x=>x.at<a&&x.at+x.dur>a)?'伸':'休'};
   const rows=who[s].flatMap((u,i)=>{if(units[u].perc)return [];const ns=units[u].ix.flatMap(k=>piece.parts[k].notes),words=bs.map(b=>word(ns,b));return [{y:sys[s].y[i][1],part:units[u].ix.map(k=>piece.parts[k].id).join('+'),words,tells:words.filter((v,k)=>k&&v!==words[k-1]).length+new Set(words).size}]});
   // Two staves that play alike tell no more than one.
   const other=new Set();return {from,rows:rows.sort((a,b)=>b.tells-a.tells).filter(r=>!other.has(r.words.join())&&other.add(r.words.join())).slice(0,3).sort((a,b)=>a.y-b.y).map(({tells,...r})=>r)};
 };
 const told=settled(bars,sys.length,odd,new Set(firsts.map(v=>v[1])),seen);
 return {systems:sys,clues:sys.map((_,s)=>told.some(b=>b.sys===s&&!b.sure)?clue(s,told):null),bars:told,near:begin.map(m=>[...m].sort((a,b)=>b[1]-a[1]).slice(0,4).map(v=>v[0])),
   // One bar to every line that stands out, from the very beginning of the system: a
   // place there that no bar was given to is the likeliest thing to be overlooked.
   even:sys.map(sy=>{const at=lead(sy);return [at,...sy.cand.filter((c,i)=>c.x>at+2*sy.p&&(c.s>.8||i===sy.cand.length-1)).map(c=>c.x)]})};
}
/** Sure or doubtful, system by system. Anything odd casts doubt on its neighbours,
 *  up to the next system whose own notes say where it stands. */
function settled(bars,n,odd,held,seen){
 const whole=new Set([...held].filter(s=>{const l=bars.filter(b=>b.sys===s);return l.length&&l.every(b=>seen.has(b.bar))}));
 const by=Map.groupBy(bars.filter(b=>b.sys!=null),b=>b.sys),ok=new Map([...by].map(([s,l])=>[s,Math.min(...l.map(b=>b.margin))>=SURE])),bad=new Set([...odd].filter(s=>!whole.has(s))),pin=new Map([...by].map(([s,l])=>[s,l.reduce((a,b)=>a+b.pin,0)]));
 bars.forEach((b,i)=>{if(b.sys==null)for(const d of [-1,1])for(let k=i;k>=0&&k<bars.length;k+=d)if(bars[k].sys!=null){bad.add(bars[k].sys);break}});for(let s=0;s<n;s++)if(!by.has(s))bad.add(s);
 for(const s0 of bad){ok.set(s0,false);for(const d of [-1,1])for(let s=s0+d;s>=0&&s<n&&!bad.has(s);s+=d){if(held.has(s)||pin.get(s)>=PIN&&ok.get(s))break;ok.set(s,false)}}
 return bars.map(b=>({...b,sure:seen.has(b.bar)||b.sys!=null&&!!ok.get(b.sys)}));
}
