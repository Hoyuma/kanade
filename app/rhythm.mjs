// Exact quarter-note time. Printed ratios deliberately do not pass through reduce().
export function fraction(a,b=1){
 if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||b<=0)throw Error('音価の精度を確認してください');
 let m=Math.abs(a),n=b;
 while(n)[m,n]=[n,m%n];
 return [a/m,b/m];
}
export const add=([a,b],[c,d])=>fraction(a*d+b*c,b*d);
export const units=['long','breve','whole','half','quarter','eighth','16th','32nd','64th','128th','256th','512th','1024th'];
export const base=units.map((_,i)=>32/2**i);
export const printed=d=>base.find(x=>x<=d&&d<2*x);
export const dots=d=>[0,1,2,3,4].find(n=>printed(d)*(2-2**(-n))===d);
export const kinds=Object.fromEntries(units.flatMap((name,i)=>Array.from({length:5},(_,n)=>[base[i]*(2-2**(-n)),name])));
export function length(n){
 const [actual,normal]=n.ratio??(n.tri?[3,2]:[1,1]);
 if(![actual,normal].every(x=>Number.isInteger(x)&&x>=1&&x<=4096))throw Error('連符の比率を確認してください');
 return fraction(n.d*4096*normal,8192*actual);
}
export const total=bar=>bar.reduce((v,n)=>add(v,length(n)),[0,1]);
export function divisions(bars){
 let div=bars.some(b=>b.some(n=>n.d<.5||n.d===.75))?48:12;
 for(const bar of bars)for(const n of bar){
   const [,den]=length(n);div*=fraction(div,den)[1];
   if(div>16777216)throw Error('分解能の上限を超えました。比率を確認してください');
 }
 return div;
}
export function duration(n,div){
 const [a,b]=length(n);
 const [value,den]=fraction(a*div,b);
 if(den!==1)throw Error('分解能が足りません');
 return value;
}
export function splitGroup(bar,index,actual,normal){
 const n=bar[index];
 if(![actual,normal].every(x=>Number.isInteger(x)&&x>=1&&x<=512)||actual<2||n.tri||n.ratio||n.tie||n.slur||n.pair||bar[index-1]?.tie||!kinds[n.d/normal])
   throw Error('比率と分割する音価、接続線を確認してください');
 const group=Array.from({length:actual},(_,i)=>{
   const copy={...n,d:n.d/normal,ratio:[actual,normal]};
   if(!i)copy.groupStart=true;
   else{
     delete copy.id;delete copy.u;delete copy.extraDynamics;copy.dyn='';
     if(copy.chord)copy.chord=copy.chord.map(({p,a})=>({p,a}));
   }
   if(i===actual-1)copy.groupStop=true;
   return copy;
 });
 bar.splice(index,1,...group);
}
export function undisplaced(bars,at,j,d,rest){
 const bar=bars[at],n=bar[j];
 if(!kinds[d])throw Error('音価が不正です');
 const end=add(total(bar.slice(0,j)),length({...n,d}));
 const whole=total(bar);
 if(end[0]*whole[1]>whole[0]*end[1])throw Error('小節末を越えるため、変更できません');
 if(n.tri||n.ratio||n.pair)throw Error('連符・トレモロの組を先に解除してください');
 let diff=d-n.d,k=j+1;
 while(diff>0&&k<bar.length){
   if(bar[k].tri||bar[k].ratio||bar[k].pair)throw Error('連符・トレモロの途中は変更できません');
   diff-=bar[k++].d;
 }
 const extra=rest(-diff,n.p,2*end[0]/end[1]);
 const removed=new Set(bar.slice(j+1,k)),all=bars.flat();
 let start;
 for(const [i,item] of all.entries()){
   if(item.tie&&(removed.has(all[i+1])||item===n&&extra.length))delete item.tie;
   if(item.slur==='start')start=item;
   if(item.slur==='stop'&&start&&(removed.has(start)||removed.has(item))){delete item.slur;delete start.slur}
 }
 bar.splice(j+1,k-j-1,...extra);n.d=d;
}
