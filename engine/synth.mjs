// Sounds with no recording: voices, pads and the low hits of film scores.
import {biquad,filter,random} from './dsp.mjs';
import {patchVoice} from './patch.mjs';
const saw=(phase,inc)=>{let v=2*phase-1;if(phase<inc){const t=phase/inc;v-=t+t-t*t-1}else if(phase>1-inc){const t=(phase-1)/inc;v-=t*t+t+t+1}return v};
export function synth(kind,v,rate){
 if(kind==='patch')return patchVoice(v.patch,v,rate);
 const {midi,dur,curve,release,seed}=v;
 const hz=440*2**((midi-69)/12),rnd=random(seed),tail=kind==='boom'?3.5:kind==='braam'?1.6:release,n=Math.ceil((dur+tail)*rate),L=new Float32Array(n),R=new Float32Array(n);
 const level=t=>{const x=Math.min(1,Math.max(0,t/dur))*(curve.length-1),i=Math.min(curve.length-2,x|0);return curve[i]+(curve[i+1]-curve[i])*(x-i)};
 const env=(t,a,r)=>Math.min(1,t/a)*(t>dur?Math.exp(-(t-dur)/r*4):1);
 if(kind==='choir'){
   // Twelve singers. Each has its own vibrato, tuning and entry; the vowel
   // opens from "oo" to "ah" as they sing louder.
   for(let v=0;v<12;v++){
     const side=v%2?R:L,other=v%2?L:R,det=2**((rnd()-.5)*22/1200),rateV=4.7+rnd()*1.1,ph=rnd()*6.28,late=rnd()*.06;let p=rnd(),drift=0;
     for(let i=0;i<n;i++){
       const t=i/rate-late;if(t<0)continue;
       if(i%256===0)drift+=(rnd()-.5)*.0009-drift*.02;
       const inc=hz*det*(1+drift+Math.sin(rateV*6.283*t+ph)*.0065*Math.min(1,t/.7))/rate;p+=inc;if(p>=1)p--;
       const s=saw(p,inc)*env(t,.28,release);side[i]+=s*.8;other[i]+=s*.35;
     }
   }
   const shape=x=>{
     const breath=random(seed+9),src=x.map((v,i)=>v+(breath()-.5)*.5*env(i/rate,.3,release)),low=hz<220;
     const open=level(dur*.5),vowel=[[low?460+open*220:520+open*300,.9,7],[low?900+open*220:1000+open*260,.62,8],[low?2500:2850,.26,10],[3400,.2,11],[4600,.07,9]],out=new Float32Array(x.length);
     for(const [f,g,q] of vowel){const b=filter(Float32Array.from(src),biquad('band',f,rate,q*.55));for(let i=0;i<out.length;i++)out[i]+=b[i]*g}
     const body=filter(Float32Array.from(src),biquad('low',hz*1.6,rate,.6));for(let i=0;i<out.length;i++)out[i]+=body[i]*.16;
     return out;
   };
   L.set(shape(L));R.set(shape(R));
 }else if(kind==='pad'){
   for(let v=0;v<8;v++){const det=2**((v-3.5)*4.2/1200),side=v%2?R:L,o=v%2?L:R;let p=rnd();const inc=hz*(v>5?2:1)*det/rate;for(let i=0;i<n;i++){p+=inc;if(p>=1)p--;const s=saw(p,inc)*env(i/rate,1.1,release*2)*(v>5?.3:1);side[i]+=s;o[i]+=s*.25}}
   for(const x of [L,R]){filter(x,biquad('low',500+level(0)*2200,rate,.6));filter(x,biquad('low',3500,rate))}
 }else if(kind==='pulse'){
   let p=0,p2=.3,s1=0,s2=0,s3=0;const inc=hz/rate;
   for(let i=0;i<n;i++){const t=i/rate;p+=inc;p2+=inc*1.004;if(p>=1)p--;if(p2>=1)p2--;
     const c=1-Math.exp(-2*Math.PI*Math.min(9000,hz*1.5+level(t)*4200*Math.exp(-t*9))/rate),v=(saw(p,inc)+saw(p2,inc))*.6*Math.min(1,t/.003)*Math.exp(-t*3.2)*(t>dur?Math.exp(-(t-dur)*28):1);
     s1+=c*(v-s1);s2+=c*(s1-s2);s3+=c*(s2-s3);L[i]=s3;R[i]=s3}
 }else if(kind==='braam'){
   for(let v=0;v<14;v++){const m=[.5,1,1,1,1.5,2,1][v%7],det=2**((rnd()-.5)*24/1200),inc=hz*m*det/rate,side=v%2?R:L,o=v%2?L:R;let p=rnd();
     for(let i=0;i<n;i++){const t=i/rate;p+=inc*(1-.012*Math.exp(-t*9));if(p>=1)p--;const s=saw(p,inc)*env(t,.035,1.1);side[i]+=s;o[i]+=s*.4}}
   for(const x of [L,R]){let a=0,b=0;for(let i=0;i<n;i++){const t=i/rate,c=1-Math.exp(-2*Math.PI*(220+3600*level(Math.min(t,dur))*Math.exp(-t*1.5)*Math.min(1,t/.07))/rate);const d=Math.tanh(x[i]*.55);a+=c*(d-a);b+=c*(a-b);x[i]=Math.tanh(b*2.2)}}
 }else if(kind==='boom'){
   let p=0;const noise=random(seed);let lp=0;
   for(let i=0;i<n;i++){const t=i/rate;p+=hz*(1+1.6*Math.exp(-t*16))/rate;lp+=.02*((noise()-.5)-lp);L[i]=R[i]=Math.tanh((Math.sin(6.28318*p)*1.5*Math.exp(-t*1.5)+lp*5*Math.exp(-t*22))*Math.min(1,t/.002))}
 }else if(kind==='riser'){
   for(const x of [L,R]){const noise=random(seed+(x===R?5:0));let lo=0,bd=0,p=0;for(let i=0;i<n;i++){const t=i/rate,r=Math.min(1,t/dur),f=2*Math.sin(Math.PI*Math.min(.16,(250*2**(r*4.6))/rate)),v=noise()-.5;lo+=f*bd;const h=v-lo-.35*bd;bd+=f*h;p+=hz*2**(r*2)/rate;x[i]=(bd*.8+Math.sin(6.283*p)*.1*r)*(.04+r*r*r)*(t>dur?Math.exp(-(t-dur)*14):1)}}
 }
 // Every synth leaves at the same level, so the catalogue's balance holds.
 let s=0,m=0;const to=Math.min(n,Math.round(rate*Math.min(dur,3)));for(let i=0;i<to;i++){s+=L[i]*L[i]+R[i]*R[i];m+=2}
 const g=.1/Math.sqrt(s/m||1);for(let i=0;i<n;i++){L[i]*=g;R[i]*=g}
 return [L,R];
}
