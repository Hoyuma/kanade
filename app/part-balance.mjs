// 分けたパートの「大きく」。曲とパートで元の大きさが違うので、決まった倍率にはせず、
// そのパートが鳴っている所で、ほか全部と並ぶか少し上になるだけ上げる。
const STEP=.5,FINE=48,db=x=>20*Math.log10(Math.max(x,1e-9)),amp=x=>10**(x/20);
const median=l=>{const s=[...l].sort((a,b)=>a-b);return s.length?s[s.length>>1]:0};
/** What is needed of one track: its loudness every half second, near to how an ear
 *  weighs it, and its peaks in pieces of two milliseconds. */
export function measure(x,rate,y=x){
 const n=Math.ceil(x.length/(rate*STEP)),loud=new Float32Array(n),peaks=new Float32Array(Math.ceil(x.length/FINE)),k=Math.exp(-2*Math.PI*400/rate);let low=0,low2=0;
 for(let i=0;i<x.length;i++){const v=x[i],w=y[i];low=v+(low-v)*k;low2=w+(low2-w)*k;const h=v-low,g=w-low2;loud[i/(rate*STEP)|0]+=(h*h+g*g)/2;const a=Math.max(v<0?-v:v,w<0?-w:w),j=i/FINE|0;if(a>peaks[j])peaks[j]=a}
 for(let i=0;i<n;i++)loud[i]=Math.sqrt(loud[i]/(rate*STEP));return {loud,peaks};
}
/** The gains for every track. stats[0] is everybody else. levels: '' as it is, 'up', 'mute'.
 *  added: what the listener added to the found difference, in decibels, per track.
 *  The whole stays about as loud as before, and never passes full scale. */
export function balance(stats,levels,added=[]){
 const up=levels.map((l,i)=>l==='up'?i:-1).filter(i=>i>=0),gains=levels.map(l=>l==='mute'?0:1);if(!up.length)return gains;
 const n=stats[0].loud.length,power=(i,pick)=>Math.sqrt(stats.reduce((s,t,k)=>s+(pick(k)*t.loud[i])**2,0)),others=k=>levels[k]?0:1;
 for(const k of up){
   const own=stats[k].loud,top=own.reduce((a,b)=>Math.max(a,b),0),gaps=[];
   for(let i=0;i<n;i++){const o=power(i,others);if(own[i]>top*.03&&o>1e-6)gaps.push(db(o)-db(own[i]))}
   // One that already leads is still brought forward, but not over everything.
   gains[k]=amp(gaps.length?Math.max(6,Math.min(24,median(gaps)+2)):0)*amp(added[k]??0);
 }
 const heard=[];for(let i=0;i<n;i++)if(up.some(k=>stats[k].loud[i]>1e-5)){const now=power(i,k=>gains[k]);if(now>1e-6)heard.push(db(power(i,k=>levels[k]==='mute'?0:1))-db(now))}
 let peak=0;for(let i=0;i<stats[0].peaks.length;i++){let p=0;for(let k=0;k<stats.length;k++)p+=stats[k].peaks[i]*gains[k];if(p>peak)peak=p}
 const scale=Math.min(amp(heard.length?median(heard):0),.97/Math.max(peak,1e-6));return gains.map(g=>g*scale);
}
