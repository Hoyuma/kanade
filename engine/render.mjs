// Takes → one stereo stem per part → hall → master. Stems are independent, so
// they run on separate threads and only an edited part is made again.
import {instruments} from './library.mjs';
import {amp,biquad,convolve,db,filter,loudness,random} from './dsp.mjs';
import {synth} from './synth.mjs';
import {perform} from './perform.mjs';
import {clock} from './notation.mjs';
export const RATE=48000;
// A concert hall built from geometry: the first echoes depend on the chair,
// the tail is shared and loses its highs first.
export function early(seat,rate=RATE){
 const n=Math.round(rate*.11),L=new Float32Array(n),R=new Float32Array(n),x=seat[0]*7,y=4+seat[1]*11,ear=.09,W=12,D=30,H=15;
 const put=(sx,sy,sz,g)=>{for(const [out,e] of [[L,-ear],[R,ear]]){const d=Math.hypot(sx-e,sy,sz),i=Math.round((d-Math.hypot(x,y))/343*rate);const side=.5+.5*Math.max(-1,Math.min(1,(e<0?-1:1)*sx/d*1.3));if(i>8&&i<n-4)for(let k=-3;k<=3;k++)out[i+k]+=g*Math.hypot(x,y)/d*(.35+.65*side)*[.08,.2,.42,.6,.42,.2,.08][k+3]}};
 put(2*W-x,y,0,.5);put(-2*W-x,y,0,.5);put(x,y,2*H,.42);put(x,2*D-y,0,.4);put(x,-(y+16),0,.36);put(2*W-x,y,2*H,.3);put(-2*W-x,y,2*H,.3);put(2*W-x,2*D-y,0,.28);put(-2*W-x,2*D-y,0,.28);
 return [L,R];
}
export function hall(seconds=2.3,rate=RATE,seed=7){
 const n=Math.round(rate*seconds*1.25),make=s=>{
   const out=new Float32Array(n),pre=Math.round(rate*.021);
   for(const [lo,hi,mul,g] of [[40,250,1.18,1],[250,1000,1.05,.9],[1000,3500,.86,.62],[3500,9000,.5,.34]]){
     const r=random(s*97+lo),x=new Float32Array(n);for(let i=pre;i<n;i++)x[i]=(r()+r()-1);
     filter(filter(x,biquad('high',lo,rate)),biquad('low',hi,rate));
     const k=6.91/(seconds*mul*rate);for(let i=pre;i<n;i++)out[i]+=x[i]*g*Math.exp(-k*(i-pre))*(1-Math.exp(-(i-pre)/rate/.028));
   }
   let e=0;for(const v of out)e+=v*v;const g=1/Math.sqrt(e);for(let i=0;i<n;i++)out[i]*=g;return out;
 };
 return [make(seed),make(seed+1)];
}
function play(v,data,L,R,rate){
 const {take}=v,from=take.offset/2,frames=take.frames,step=take.rate/rate*v.ratio,first=Math.round(v.start*rate),total=Math.ceil((v.hold+v.release)*rate);
 const loop=take.loop&&v.move?take.loop:null,span=loop?loop[1]-loop[0]:0,cross=loop?Math.min(take.rate*.2,span*.35,loop[0]-2):0;
 const r=random(v.seed),wob=r()*6.28,wrate=.35+r()*.4,pl=Math.SQRT1_2*Math.sqrt(1-v.spread)*1.0,pr=Math.SQRT1_2*Math.sqrt(1+v.spread);
 let pos=v.skip*take.rate,gain=0,target=0,inc=step,lpL=0,lpR=0,c=1;
 const s16=1/32768,read=(q,ch)=>{const i=q|0,f=q-i,k=from+i*2+ch,a=i>0?data[k-2]:data[k],b=data[k],d=i+1<frames?data[k+2]:0,e=i+2<frames?data[k+4]:0;return (b+f*(.5*(d-a)+f*(a-2.5*b+2*d-.5*e+f*(.5*(e-a)+1.5*(b-d)))))*s16};
 for(let i=0;i<total;i++){
   const at=first+i;if(at>=L.length)break;
   if((i&63)===0){
     const t=i/rate,x=Math.min(1,Math.max(0,(v.start+t-v.curveFrom)/v.curveDur))*(v.curve.length-1),k=Math.min(v.curve.length-2,x|0),lev=v.curve[k]+(v.curve[k+1]-v.curve[k])*(x-k);
     target=amp(v.gain-v.range*(1-lev));
     if(v.fade){const u=Math.min(1,Math.max(0,(lev-v.fade[1])/(v.fade[2]-v.fade[1]))),w=u*u*(3-2*u);target*=v.fade[0]?Math.cos(w*Math.PI/2):Math.sin(w*Math.PI/2)}
     if(v.move)target*=1+.05*Math.sin(wob+t*wrate*6.28);
     inc=step*(1+(v.glide?Math.exp(-t/.032)*(2**(v.glide/12)-1):0)+(v.move?.0011*Math.sin(wob*2+t*wrate*4.1):0)+(v.vib>0&&v.move?.009*v.vib*Math.min(1,t/.5)*Math.sin(wob+t*34):0));
     c=1-Math.exp(-2*Math.PI*Math.min(21000,2600*2**(lev*4.6))/rate);
     if(i===0)gain=target;
   }
   gain+=(target-gain)*.012;
   let a,b;
   if(loop&&pos>=loop[1])pos-=span;
   if(pos>=frames-3)break;
   a=read(pos,0);b=read(pos,1);
   if(loop&&pos>loop[1]-cross){const w=(pos-loop[1]+cross)/cross,q=pos-span,m=1-w,norm=1/Math.sqrt(w*w+m*m+1.2*w*m);a=(a*m+read(q,0)*w)*norm;b=(b*m+read(q,1)*w)*norm}
   pos+=inc;
   let e=gain;const t=i/rate;
   if(t<v.fadeIn)e*=Math.sin(Math.PI/2*t/v.fadeIn);
   if(t>v.hold){const z=(t-v.hold)/v.release;e*=(1-z)*(1-z)}
   lpL+=c*(a-lpL);lpR+=c*(b-lpR);
   L[at]+=lpL*e*pl*1.414;R[at]+=lpR*e*pr*1.414;
 }
}
export function stem(piece,part,index,load,seconds,options={}){
 const n=Math.ceil(seconds*RATE),L=new Float32Array(n),R=new Float32Array(n),def=instruments[part.inst],mix=piece.mix[part.id]??{},voices=perform(piece,part,index,options);
 for(const v of voices){
   if(v.synth){
     const [a,b]=synth(v.synth,v,RATE),at=Math.max(0,Math.round(v.when*RATE));
     for(let i=0;i<a.length&&at+i<n;i++){const x=Math.min(1,i/RATE/v.dur)*(v.curve.length-1),k=Math.min(v.curve.length-2,x|0),g=(i&63)?stem.g:stem.g=amp(v.gain-v.range*(1-(v.curve[k]+(v.curve[k+1]-v.curve[k])*(x-k))));L[at+i]+=a[i]*g;R[at+i]+=b[i]*g}
   }else play(v,load(v.file),L,R,RATE);
 }
 // The amplifier hears the whole part at once: that is what makes a chord growl.
 if(def.amp)amplify(L,R,def.amp);
 // Part effects, in the order of a console strip.
 const both=(...f)=>{for(const x of [L,R])filter(x,biquad(...f))};
 if(!mix.cut&&!def.patch&&!def.strokes&&!['cb','tu','timp','perc','boom','braam','pulse','piano','harp'].includes(part.inst))both('high',Math.max(30,440*2**((def.range[0]-69-5)/12)),RATE);
 if(mix.cut)both('high',mix.cut,RATE);
 if(mix.low)both('lowshelf',mix.lowHz??220,RATE,.7,mix.low);
 if(mix.mid)both('peak',mix.midHz??1200,RATE,mix.midQ??.9,mix.mid);
 if(mix.high)both('highshelf',mix.highHz??5000,RATE,.7,mix.high);
 if(mix.comp)compress(L,R,{threshold:mix.comp,ratio:mix.ratio??2.5});
 if(mix.lp)both('low',mix.lp,RATE,.8);
 if(mix.crush){const q=2**(12-9*mix.crush),every=1+Math.floor(mix.crush*12);for(const x of [L,R])for(let i=0,h=0;i<n;i++){if(i%every===0)h=Math.round(x[i]*q)/q;x[i]=h}}
 if(mix.drive){const d=1+mix.drive;for(const x of [L,R])for(let i=0;i<n;i++)x[i]=Math.tanh(x[i]*d*2)/2/Math.sqrt(d)}
 if(mix.echo){const d=Math.round((mix.echoTime??.375)*RATE),fb=mix.echoBack??.35,g=mix.echo;for(let i=d;i<n;i++){const a=L[i-d],b=R[i-d];L[i]+=b*fb*g*2;R[i]+=a*fb*g*2}}
 if(mix.chorus){const wetL=new Float32Array(L),wetR=new Float32Array(R),at=(x,p)=>{const i=p|0,f=p-i;return i>=0?x[i]+(x[i+1]-x[i])*f:0};for(let i=0;i<n;i++){const t=i/RATE,a=.012+.0035*Math.sin(t*4.1),b=.015+.0035*Math.sin(t*3.3+2);L[i]=wetL[i]*(1-.4*mix.chorus)+at(wetR,i-a*RATE)*.7*mix.chorus;R[i]=wetR[i]*(1-.4*mix.chorus)+at(wetL,i-b*RATE)*.7*mix.chorus}}
 if(mix.duck)duck(piece,L,R,mix.duck,mix.duckTime??.28);
 // Seat: farther chairs are darker, quieter and reach the ears later.
 const seat=[Math.max(-1,Math.min(1,mix.pan??def.seat[0])),mix.depth??def.seat[1]],g=amp((mix.gain??0)-seat[1]*2.5),width=mix.width??(def.patch||def.strokes?.95:def.own?.75:.45);
 const gl=Math.cos((seat[0]*.8+1)*Math.PI/4)*1.414,gr=Math.sin((seat[0]*.8+1)*Math.PI/4)*1.414;
 for(let i=0;i<n;i++){const m=(L[i]+R[i])/2,s=(L[i]-R[i])/2*width;L[i]=(m+s)*g*gl;R[i]=(m-s)*g*gr}
 if(seat[1]>.3)both('low',17000-seat[1]*7000,RATE);
 const wet=mix.wet??def.wet??1,[eL,eR]=convolve(L,R,...early(seat));
 const send=(.2+.34*seat[1])*wet;
 for(let i=0;i<n;i++){L[i]+=eL[i]*.55*wet;R[i]+=eR[i]*.55*wet}
 return {L,R,send,voices:voices.length};
}
/** Every kick in the piece, in seconds: what a ducked part makes room for. */
export const kicks=piece=>{const sec=clock(piece);return [...new Set(piece.parts.flatMap(p=>p.notes.filter(n=>n.stroke==='kick').map(n=>n.at)))].sort((a,b)=>a-b).map(sec)};
function duck(piece,L,R,amount,time){
 const at=kicks(piece);let k=-1;
 for(let i=0;i<L.length;i++){const t=i/RATE;while(k+1<at.length&&at[k+1]<=t+.004)k++;if(k<0)continue;const x=(t-at[k]+.004)/time;if(x>=1)continue;const dip=x<.03?x/.03:1-((x-.03)/.97)**1.6,g=1-amount*dip;L[i]*=g;R[i]*=g}
}
const amps={clean:{pre:1.2,hp:90,tone:[2200,2.5],lp:6500,asym:0},drive:{pre:38,hp:130,tone:[1700,3.5],lp:4700,asym:.12},lead:{pre:26,hp:160,tone:[1400,4],lp:5200,asym:.08},bass:{pre:2.4,hp:32,tone:[900,2.5],lp:4200,asym:.05}};
/** Preamp, soft clipping, then a loudspeaker that has no highs. */
function amplify(L,R,kind){
 const a=amps[kind],rms=x=>{let s=0,c=0;for(let i=0;i<x.length;i+=7)if(x[i]){s+=x[i]*x[i];c++}return Math.sqrt(s/Math.max(1,c))},before=Math.max(rms(L),1e-6);
 for(const x of [L,R]){filter(x,biquad('high',a.hp,RATE));let dc=0;for(let i=0;i<x.length;i++){let v=Math.tanh(x[i]*a.pre*2.2+a.asym)-Math.tanh(a.asym);if(a.pre>10)v=Math.tanh(v*2.2);dc+=.0006*(v-dc);x[i]=v-dc}filter(x,biquad('peak',a.tone[0],RATE,.8,a.tone[1]));filter(x,biquad('peak',420,RATE,.9,a.pre>10?-3:0));filter(x,biquad('low',a.lp,RATE,.8));filter(x,biquad('low',a.lp*1.15,RATE,.6))}
 const g=before/Math.max(rms(L),1e-6)*(a.pre>10?1.1:1);for(const x of [L,R])for(let i=0;i<x.length;i++)x[i]*=g;
}
export function compress(L,R,{threshold=-20,ratio=2,attack=.02,release=.18,knee=6}){
 const a=Math.exp(-1/(attack*RATE)),r=Math.exp(-1/(release*RATE));let env=0;
 for(let i=0;i<L.length;i++){
   const x=Math.max(Math.abs(L[i]),Math.abs(R[i]));env=x>env?a*env+(1-a)*x:r*env+(1-r)*x;
   const o=db(env)-threshold,red=o<-knee/2?0:o<knee/2?(o+knee/2)**2/2/knee*(1-1/ratio):o*(1-1/ratio);
   if(red){const g=amp(-red);L[i]*=g;R[i]*=g}
 }
}
export function limit(L,R,ceiling=.89){
 const look=Math.round(RATE*.004),n=L.length,need=new Float32Array(n).fill(1);
 for(let i=0;i<n;i++){let p=Math.max(Math.abs(L[i]),Math.abs(R[i]));if(i+1<n)p=Math.max(p,Math.abs(L[i]+L[i+1])/1.9,Math.abs(R[i]+R[i+1])/1.9);if(p>ceiling)need[i]=ceiling/p}
 const rel=1-Math.exp(-1/(RATE*.12));let g=1;const gain=new Float32Array(n),dq=[];let head=0;
 for(let i=n-1;i>=0;i--){ // Minimum over the look-ahead window.
   while(dq.length>head&&need[dq.at(-1)]>=need[i])dq.pop();dq.push(i);if(dq[head]>i+look)head++;gain[i]=need[dq[head]];
 }
 for(let i=0;i<n;i++){g=gain[i]<g?g+(gain[i]-g)*.03:g+(gain[i]-g)*rel;const h=Math.min(g,need[i]);L[i]*=h;R[i]*=h}
}
// Stems are added one at a time, so a long piece never sits in memory twice.
export function mixer(n){
 const L=new Float32Array(n),R=new Float32Array(n),wL=new Float32Array(n),wR=new Float32Array(n);
 return {L,R,wL,wR,add(s){for(let i=0,m=Math.min(n,s.L.length);i<m;i++){L[i]+=s.L[i];R[i]+=s.R[i];wL[i]+=s.L[i]*s.send;wR[i]+=s.R[i]*s.send}}};
}
export function master(stems,piece){const m=mixer(Math.max(...stems.map(s=>s.L.length)));stems.forEach(s=>m.add(s));return finish(m,piece)}
/** given: the gains of another mix of the same piece, so that parts of it keep
 *  the loudness they have there. The gains that were used come back. */
export function finish({L,R,wL,wR},piece,given=null){
 const n=L.length,m=piece.master;
 for(const x of [wL,wR])filter(x,biquad('high',90,RATE));
 const [hL,hR]=convolve(wL,wR,...hall(m.hall??2.3)),wet=(m.wet??1)*.8;
 for(let i=0;i<n;i++){L[i]+=hL[i]*wet;R[i]+=hR[i]*wet}
 for(const x of [L,R]){filter(x,biquad('high',24,RATE));if(m.low)filter(x,biquad('lowshelf',140,RATE,.7,m.low));if(m.mid)filter(x,biquad('peak',m.midHz??350,RATE,.8,m.mid));if(m.high)filter(x,biquad('highshelf',6000,RATE,.7,m.high))}
 const target=m.target??-16,loud=given?0:loudness(L,R,RATE).integrated;if(!(loud>-70))return {L,R};const used=given?[...given]:[];let g=used[0]??=amp(target-loud);
 for(let i=0;i<n;i++){L[i]*=g;R[i]*=g}
 compress(L,R,{threshold:-14,ratio:1.6,attack:.03,release:.25});
 g=used[1]??=amp(target-loudness(L,R,RATE).integrated);for(let i=0;i<n;i++){L[i]*=g;R[i]*=g}
 if(m.drive){const d=1+m.drive*.6,t=Math.tanh(d);for(const x of [L,R])for(let i=0;i<n;i++)x[i]=Math.tanh(x[i]*d)/t;const h=used[2]??=amp(target-loudness(L,R,RATE).integrated);for(const x of [L,R])for(let i=0;i<n;i++)x[i]*=h}
 limit(L,R,amp(m.ceiling??-1.2));
 return {L,R,gain:used};
}
