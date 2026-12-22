import {sum} from './model.mjs';
import {midi} from './score.mjs';
export const limitSeconds=120;

// Store a single channel of linear PCM, so the same file is usable outside 奏.
export function wav(samples,rate){
 const head=new ArrayBuffer(44),d=new DataView(head);
 const text=(i,s)=>[...s].forEach((x,j)=>d.setUint8(i+j,x.charCodeAt(0)));
 const word=(i,n)=>d.setUint32(i,n,true),short=(i,n)=>d.setUint16(i,n,true);
 text(0,'RIFF');word(4,samples.byteLength+36);text(8,'WAVEfmt ');word(16,16);
 short(20,1);short(22,1);word(24,rate);word(28,rate*2);short(32,2);short(34,16);
 text(36,'data');word(40,samples.byteLength);
 return new Blob([head,samples],{type:'audio/wav'});
}

// Normalized autocorrelation. Choose the first strong peak to avoid octave drops.
export function frequency(samples,rate){
 const count=Math.floor(samples.length/2);
 let best=0;
 const peaks=[];
 let previous=0,last=0,rising=false;
 for(let lag=1;lag<=Math.min(count,Math.ceil(rate/50));lag++){
   let dot=0,power=0;
   for(let i=0;i<count;i++){
     const x=samples[i],y=samples[i+lag];
     dot+=x*y;power+=x*x+y*y;
   }
   const r=power?2*dot/power:0;
   if(r<last&&rising&&lag-1>=rate/1600){
     best=Math.max(best,last);
     peaks.push({lag:lag-1,r:last,left:previous,right:r});
   }
   rising=r>last;
   previous=last;
   last=r;
 }
 if(best<.8)return;
 const peak=peaks.find(x=>x.r>=best*.96);
 const {lag,left,right,r}=peak;
 return rate/(lag+.5*(left-right)/(left+right-2*r));
}

// Separated attacks only. Silence and ambiguous pitch have no numeric score.
export function analyze(pcm,rate){
 const step=Math.max(1,Math.floor(rate/12000)),sr=rate/step;
 const data=new Float32Array(Math.floor(pcm.length/step));
 for(let i=0;i<data.length;i++){
   let total=0;
   for(let j=0;j<step;j++)total+=pcm[i*step+j];
   data[i]=total/(step*32768);
 }
 const hop=Math.round(.01*sr),levels=[];
 let peak=0;
 for(let k=0;k+hop<=data.length;k+=hop){
   let energy=0;
   for(let j=k;j<k+hop;j++)energy+=data[j]**2;
   const rms=Math.sqrt(energy/hop);
   levels.push(rms);peak=Math.max(peak,rms);
 }
 const threshold=Math.max(.008,peak*.1),attacks=[];
 let quiet=4;
 for(let i=0;i<levels.length&&attacks.length<256;i++){
   if(levels[i]<threshold){quiet++;continue}
   if(quiet>=3){
     const frame=data.subarray((i+2)*hop,(i+9)*hop);
     const hz=frame.length===7*hop?frequency(frame,sr):null;
     const value=hz?69+12*Math.log2(hz/440):null;
     attacks.push({ms:Math.round(i*hop/sr*1000),pitch:hz?Math.round(value):null,
       cents:hz?Math.round((value-Math.round(value))*100):null});
   }
   quiet=0;
 }
 return attacks;
}

// Align the first detected attack to the first written attack. No tracking,
// repeats or automatic scoring. Retain the original timing after later edits.
export function timeline(bars,bpm,attacks,rate=100){
 const unit=30000/bpm*100/rate,points=[];
 let t=0,first;
 for(const m of bars){
   points.push({id:m.id,ms:Math.round(t)});
   const index=m.events.findIndex(n=>!n.r);
   if(!first&&index>=0)first={ms:Math.round(t+sum(m.events.slice(0,index))*unit),pitch:midi(m.events[index])+(m.chromatic??0)+12*(m.events[index].octave??0)};
   t+=sum(m.events)*unit;
 }
 const offset=first&&attacks.length?attacks[0].ms-first.ms:0;
 return {points:points.map(p=>({...p,ms:p.ms+offset})),expected:first?.pitch??null};
}
