// Plain signal processing shared by the PC render, the tests and the app.
export function fft(re,im,inverse=false){
 const n=re.length;
 for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]}}
 for(let len=2;len<=n;len<<=1){
   const half=len>>1,ang=(inverse?2:-2)*Math.PI/len,cos=twiddle(half,ang,0),sin=twiddle(half,ang,1);
   for(let i=0;i<n;i+=len)for(let k=0;k<half;k++){
     const a=i+k,b=a+half,xr=re[b]*cos[k]-im[b]*sin[k],xi=re[b]*sin[k]+im[b]*cos[k];
     re[b]=re[a]-xr;im[b]=im[a]-xi;re[a]+=xr;im[a]+=xi;
   }
 }
 if(inverse)for(let i=0;i<n;i++){re[i]/=n;im[i]/=n}
}
const tables=new Map();
function twiddle(half,ang,which){
 const key=half*Math.sign(ang);let t=tables.get(key);
 if(!t)tables.set(key,t=[Float64Array.from({length:half},(_,k)=>Math.cos(ang*k)),Float64Array.from({length:half},(_,k)=>Math.sin(ang*k))]);
 return t[which];
}
// Two real signals per transform: left in the real part, right in the imaginary.
export function convolve(left,right,irL,irR){
 const size=2**Math.ceil(Math.log2(irL.length*2)),hop=size-irL.length+1,n=left.length+irL.length-1;
 const outL=new Float32Array(n),outR=new Float32Array(n);
 const part=ir=>{const re=new Float64Array(size),im=new Float64Array(size);re.set(ir);fft(re,im);return [re,im]};
 const [lr,li]=part(irL),[rr,ri]=part(irR);
 for(let at=0;at<left.length;at+=hop){
   const re=new Float64Array(size),im=new Float64Array(size);let any=false;
   for(let i=0,m=Math.min(hop,left.length-at);i<m;i++){re[i]=left[at+i];im[i]=right[at+i];any||=re[i]!==0||im[i]!==0}
   if(!any)continue;
   fft(re,im);
   const yr=new Float64Array(size),yi=new Float64Array(size);
   for(let k=0;k<size;k++){
     const j=(size-k)%size,ar=(re[k]+re[j])/2,ai=(im[k]-im[j])/2,br=(im[k]+im[j])/2,bi=(re[j]-re[k])/2;
     const pr=ar*lr[k]-ai*li[k],pi=ar*li[k]+ai*lr[k],qr=br*rr[k]-bi*ri[k],qi=br*ri[k]+bi*rr[k];
     yr[k]=pr-qi;yi[k]=pi+qr;
   }
   fft(yr,yi,true);
   for(let i=0,m=Math.min(size,n-at);i<m;i++){outL[at+i]+=yr[i];outR[at+i]+=yi[i]}
 }
 return [outL,outR];
}
export function biquad(type,hz,rate,q=.707,gain=0){
 const w=2*Math.PI*Math.min(hz,rate*.49)/rate,c=Math.cos(w),s=Math.sin(w),al=s/2/q,A=10**(gain/40),r=2*Math.sqrt(A)*al;
 const [b0,b1,b2,a0,a1,a2]={
   low:[(1-c)/2,1-c,(1-c)/2,1+al,-2*c,1-al],high:[(1+c)/2,-1-c,(1+c)/2,1+al,-2*c,1-al],band:[al,0,-al,1+al,-2*c,1-al],
   peak:[1+al*A,-2*c,1-al*A,1+al/A,-2*c,1-al/A],
   lowshelf:[A*((A+1)-(A-1)*c+r),2*A*((A-1)-(A+1)*c),A*((A+1)-(A-1)*c-r),(A+1)+(A-1)*c+r,-2*((A-1)+(A+1)*c),(A+1)+(A-1)*c-r],
   highshelf:[A*((A+1)+(A-1)*c+r),-2*A*((A-1)+(A+1)*c),A*((A+1)+(A-1)*c-r),(A+1)-(A-1)*c+r,2*((A-1)-(A+1)*c),(A+1)-(A-1)*c-r]
 }[type];
 return [b0/a0,b1/a0,b2/a0,a1/a0,a2/a0];
}
export function filter(x,[b0,b1,b2,a1,a2]){
 let z1=0,z2=0;
 for(let i=0;i<x.length;i++){const v=x[i],y=b0*v+z1;z1=b1*v-a1*y+z2;z2=b2*v-a2*y;x[i]=y}
 return x;
}
export function random(seed){let s=seed>>>0||1;return()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
export const db=x=>20*Math.log10(Math.max(x,1e-9)),amp=x=>10**(x/20);
// ITU-R BS.1770 loudness: K-weighting, 400 ms blocks, absolute and relative gate.
export function loudness(L,R,rate){
 const k=x=>filter(filter(Float32Array.from(x),biquad('highshelf',1500,rate,.707,4)),biquad('high',38,rate,.5));
 const l=k(L),r=k(R),hop=Math.round(rate*.1),n=Math.max(1,Math.floor(L.length/hop)),e=new Float64Array(n);
 for(let b=0;b<n;b++){let s=0;for(let i=b*hop,end=Math.min(L.length,i+hop);i<end;i++)s+=l[i]*l[i]+r[i]*r[i];e[b]=s/hop}
 const lufs=x=>-.691+10*Math.log10(Math.max(x,1e-12)),win=w=>Array.from({length:Math.max(1,n-w+1)},(_,i)=>{let s=0,c=0;for(let j=i;j<Math.min(n,i+w);j++){s+=e[j];c++}return s/c});
 const mean=a=>a.reduce((x,y)=>x+y,0)/Math.max(1,a.length),blocks=win(4).filter(x=>lufs(x)>-70),gate=lufs(mean(blocks))-10;
 const short=win(30).map(lufs),loud=short.filter(x=>x>-70).sort((a,b)=>a-b);
 return {integrated:lufs(mean(blocks.filter(x=>lufs(x)>gate))),range:loud.length?loud[Math.floor(loud.length*.95)]-loud[Math.floor(loud.length*.1)]:0,short,momentary:win(4).map(lufs)};
}
