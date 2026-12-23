// The ears of an AI that cannot hear: what the music does, in numbers it can
// act on. Every remark names the bars and the parts to change.
import {db,fft,loudness} from './dsp.mjs';
import {instruments} from './library.mjs';
import {clock,nameOf} from './notation.mjs';
const bands={sub:[25,60],low:[60,250],lowMid:[250,800],mid:[800,2500],high:[2500,7000],air:[7000,16000]};
const round=(x,d=1)=>Math.round(x*10**d)/10**d;
// Band power per bar from spaced spectra. Fast enough to run on every edit.
export function energy(L,R,rate,piece){
 const sec=clock(piece),n=4096,win=Float64Array.from({length:n},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/n)),out=Object.fromEntries(Object.keys(bands).map(k=>[k,Array(piece.bars).fill(0)]));
 for(let b=0;b<piece.bars;b++){
   const s=Math.round(sec(piece.starts[b+1])*rate),e=Math.min(L.length,Math.round(sec(piece.starts[b+2])*rate)),count=Math.max(1,Math.min(40,Math.floor((e-s)/n)));
   for(let c=0;c<count;c++){
     const at=s+Math.floor((e-s-n)*c/Math.max(1,count-1||1)),re=new Float64Array(n),im=new Float64Array(n);let any=false;
     for(let i=0;i<n;i++){const v=(L[at+i]+R[at+i])/2||0;any||=v!==0;re[i]=v*win[i]}
     if(!any)continue;fft(re,im);
     for(const [k,[lo,hi]] of Object.entries(bands)){let q=0;for(let i=Math.ceil(lo*n/rate);i<hi*n/rate;i++)q+=re[i]*re[i]+im[i]*im[i];out[k][b]+=q/count/n/n*5.3}
   }
 }
 return out;
}
export function listen(piece,{L,R},stems,rate=48000){
 const sec=clock(piece),loud=loudness(L,R,rate);let peak=0,lr=0,ll=0,rr=0;for(let i=0;i<L.length;i++){peak=Math.max(peak,Math.abs(L[i]),Math.abs(R[i]));lr+=L[i]*R[i];ll+=L[i]*L[i];rr+=R[i]*R[i]}
 const all=energy(L,R,rate,piece),parts=piece.parts.map((p,i)=>({id:p.id,name:p.name,e:stems[i].bands??energy(stems[i].L,stems[i].R,rate,piece)}));
 const sections=(piece.sections.length?piece.sections:[{from:1,to:piece.bars,name:'全体'}]).map(s=>{
   const a=Math.round(sec(piece.starts[s.from])*10),b=Math.round(sec(piece.starts[s.to+1])*10),m=loud.momentary.slice(a,b).filter(x=>x>-70),pow=m.reduce((q,x)=>q+10**(x/10),0)/Math.max(1,m.length);
   const sum=k=>all[k].slice(s.from-1,s.to).reduce((x,y)=>x+y,0),total=Object.keys(bands).reduce((x,k)=>x+sum(k),0);
   return {name:s.name,bars:s.from+'-'+s.to,lufs:round(10*Math.log10(pow||1e-9)),balance:Object.fromEntries(Object.keys(bands).map(k=>[k,Math.round(100*sum(k)/total)]))};
 });
 const remarks=[];
 // Buried: a part that is written but stays far under the rest in every band.
 for(const [i,p] of parts.entries()){
   const hidden=[];
   for(let b=0;b<piece.bars;b++){
     if(!piece.parts[i].notes.some(n=>n.at<piece.starts[b+2]&&n.at+n.dur>piece.starts[b+1]))continue;
     const best=Math.max(...Object.keys(bands).map(k=>10*Math.log10((p.e[k][b]+1e-12)/(parts.reduce((s,q)=>s+q.e[k][b],0)+1e-12))));if(best<-14)hidden.push(b+1);
   }
   if(hidden.length>1)remarks.push({kind:'埋もれ',part:p.id,bars:ranges(hidden),hint:p.name+'がどの帯域でも他に隠れています。音域をずらす・重ねる・上げる・他を引く'});
 }
 for(const s of sections){if(s.balance.lowMid>48)remarks.push({kind:'こもり',bars:s.bars,hint:'250〜800Hz に音が集中しています。中低域の和音を開くか削る'});if(s.balance.sub+s.balance.low>78)remarks.push({kind:'低音過多',bars:s.bars,hint:'低域が大半です'})}
 for(const p of piece.parts){
   const def=instruments[p.inst];
   if(['木管','金管'].includes(def.family)){let from=null,end=null;const long=[];for(const n of [...p.notes].sort((a,b)=>a.at-b.at)){const a=sec(n.at),b=sec(n.at+n.dur);if(from==null||a-end>.12){from=a}end=b;if(b-from>(def.family==='金管'?13:16)){long.push(piece.starts.findLastIndex(s=>s<=n.at));from=b}}if(long.length)remarks.push({kind:'息継ぎ',part:p.id,bars:ranges(long),hint:def.name+'が息継ぎなしで吹き続けています。休符を入れるか奏者で分ける'})}
   if(def.family==='弦'){const by=new Map();for(const n of p.notes)by.set(n.at,(by.get(n.at)??0)+1);if([...by.values()].some(c=>c>4))remarks.push({kind:'和音数',part:p.id,hint:'1パートで5音以上の重音があります'})}
 }
 return {seconds:round(L.length/rate),loudness:{integrated:round(loud.integrated),range:round(loud.range),peak:round(db(peak))},stereo:round(lr/Math.sqrt(ll*rr||1),2),sections,
   parts:piece.parts.map((p,i)=>{const l=stems[i].lufs??loudness(stems[i].L,stems[i].R,rate).integrated;return {id:p.id,name:p.name,lufs:round(l),notes:p.notes.length,range:p.notes.length&&!instruments[p.inst].strokes?nameOf(Math.min(...p.notes.map(n=>n.midi)))+'〜'+nameOf(Math.max(...p.notes.map(n=>n.midi))):''}}),remarks};
}
const ranges=a=>{const s=[...new Set(a)].sort((x,y)=>x-y),out=[];for(const b of s){const l=out.at(-1);if(l&&l[1]===b-1)l[1]=b;else out.push([b,b])}return out.map(([x,y])=>x===y?''+x:x+'-'+y).join(',')};
