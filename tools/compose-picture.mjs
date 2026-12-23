// Pictures of a piece for an AI: where every part plays, how loud, what clashes.
import {Q,dynamicsOf,nameOf} from '../engine/notation.mjs';
import {instruments} from '../engine/library.mjs';
import {db,fft} from '../engine/dsp.mjs';
import {Sheet,color} from './ai-picture.mjs';
const tone=[color.blue,color.ok,color.check,color.edited,color.alert,color.black];
const frame=(piece,from,to,w,h,left=74)=>{const s=new Sheet(w,h),a=piece.starts[from],z=piece.starts[to+1],x=t=>left+(t-a)/(z-a)*(w-left-8);for(let b=from;b<=to;b++){s.rect(x(piece.starts[b]),18,1,h-18,color.light);if((b-from)%Math.ceil((to-from+1)/20)===0)s.text(x(piece.starts[b])+3,4,b,color.gray)}for(const k of piece.sections)if(k.from>=from&&k.from<=to)s.rect(x(piece.starts[k.from]),0,2,h,color.edited);return {s,x,a,z}};
export function overview(piece,{from=1,to=piece.bars,parts}={}){
 const list=piece.parts.filter(p=>!parts||parts.includes(p.id)),row=34,{s,x,a,z}=frame(piece,from,to,1180,24+list.length*row);
 list.forEach((p,i)=>{const top=24+i*row,here=p.notes.filter(n=>n.at<z&&n.at+n.dur>a),lo=Math.min(...here.map(n=>n.midi)),hi=Math.max(...here.map(n=>n.midi),lo+1),level=dynamicsOf(p);s.text(4,top+10,p.id.slice(0,6),color.black);s.rect(0,top+row-1,1180,1,color.light);
   if(!here.length)return;for(let k=0;k<1100;k+=3){const t=a+(z-a)*k/1100,v=level(t);s.rect(74+k*1098/1100,top+row-2-v*28,3,v*28,color.tint)}
   for(const n of here)s.rect(x(Math.max(a,n.at)),top+row-7-(n.midi-lo)/(hi-lo)*(row-12),Math.max(2,x(Math.min(z,n.at+n.dur))-x(Math.max(a,n.at))-1),3,tone[i%5])});
 return s.png();
}
export function roll(piece,{from=1,to=Math.min(piece.bars,from+7),parts}={}){
 const list=piece.parts.filter(p=>(!parts||parts.includes(p.id))&&!instruments[p.inst].strokes),pick=list.map(p=>p.notes.filter(n=>n.at<piece.starts[to+1]&&n.at+n.dur>piece.starts[from])),all=pick.flat();if(!all.length)throw Error('その範囲に音がありません');
 const lo=Math.min(...all.map(n=>n.midi))-2,hi=Math.max(...all.map(n=>n.midi))+2,k=Math.max(6,Math.min(14,Math.floor(720/(hi-lo+1)))),{s,x,a,z}=frame(piece,from,to,1180,46+(hi-lo+1)*k);
 for(let m=lo;m<=hi;m++){const y=22+(hi-m)*k;if([1,3,6,8,10].includes(m%12))s.rect(74,y,1098,k,color.light-1);if(m%12===0)s.text(8,y-3,nameOf(m).toUpperCase(),color.gray)}
 for(let t=a;t<z;t+=Q)s.rect(x(t),22,1,(hi-lo+1)*k,color.light);
 pick.forEach((ns,i)=>ns.forEach(n=>{const y=22+(hi-n.midi)*k;s.rect(x(Math.max(a,n.at)),y+1,Math.max(3,x(Math.min(z,n.at+n.dur))-x(Math.max(a,n.at))-1),k-2,tone[i%6])}));
 let at=8;list.forEach((p,i)=>{s.rect(at,s.h-16,10,10,tone[i%6]);s.text(at+14,s.h-18,p.id,color.black);at+=22+Sheet.width(p.id)+10});
 return s.png();
}
export function spectrum(piece,{L,R},seconds,rate=48000){
 const w=1100,h=300,s=new Sheet(w+74,h+30),n=4096,win=Float64Array.from({length:n},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/n)),cols=[];let top=-200;
 for(let c=0;c<w/2;c++){const at=Math.floor((L.length-n)*c/(w/2)),re=new Float64Array(n),im=new Float64Array(n);for(let i=0;i<n;i++)re[i]=(L[at+i]+R[at+i])/2*win[i];fft(re,im);const col=[];for(let y=0;y<h/3;y++){const f=40*400**(y/(h/3)),k=Math.max(1,Math.round(f*n/rate)),v=db(Math.hypot(re[k],im[k]));col.push(v);top=Math.max(top,v)}cols.push(col)}
 cols.forEach((col,c)=>col.forEach((v,y)=>s.rect(74+c*2,h-3-y*3,2,3,Math.round(31-Math.max(0,Math.min(31,(v-top+72)/72*31))))));
 for(const [f,t] of [[60,'60'],[250,'250'],[1000,'1K'],[4000,'4K'],[12000,'12K']])s.text(6,h-3-Math.log(f/40)/Math.log(400)*h-6,t,color.gray);
 for(const k of piece.sections){const x=74+seconds(piece.starts[k.from])/(L.length/rate)*w;s.rect(x,0,2,h,color.edited);s.text(x+4,h+6,k.from,color.edited)}
 return s.png();
}
