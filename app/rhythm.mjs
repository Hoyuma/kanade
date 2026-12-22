// Exact quarter-note time. Printed ratios deliberately do not pass through reduce().
export const outgoingTie=n=>!!(n?.tie||n?.chord?.some(t=>t.tie));
export function fraction(a,b=1){
 if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||b<=0)throw Error('音価の精度を確認してください');
 let m=Math.abs(a),n=b;
 while(n)[m,n]=[n,m%n];
 return [a/m,b/m];
}
export const add=([a,b],[c,d])=>fraction(a*d+b*c,b*d);
export const units=['long','breve','whole','half','quarter','eighth','16th','32nd','64th','128th','256th','512th','1024th'];
export const base=units.map((_,i)=>32/2**i);
export function beamLevels(note){
 const d=printed(note?.d);
 return !note?.r&&d&&d<=1?1+Math.log2(1/d):0;
}
export function beamAt(events,i,level){
 const current=events[i];
 if(!current?.beam||current.beam==='none'||level>beamLevels(current))return '';
 const left=current.beam!=='begin'&&level<=beamLevels(events[i-1]);
 const right=current.beam!=='end'&&level<=beamLevels(events[i+1]);
 if(left&&right)return 'continue';
 if(right)return 'begin';
 if(left)return 'end';
 return current.beam==='end'||current.beam!=='begin'&&beamLevels(events[i-1])>beamLevels(events[i+1])?'backward hook':'forward hook';
}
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
 if(![actual,normal].every(x=>Number.isInteger(x)&&x>=1&&x<=512)||actual<2||n.tri||n.innerRatio||outgoingTie(n)||n.slur||n.pair||outgoingTie(bar[index-1])||!kinds[n.d/normal])
   throw Error('比率と分割する音価、接続線を確認してください');
 const outer=n.ratio;
 if(outer&&(!bar.slice(0,index+1).some(e=>e.groupStart)||!bar.slice(index).some(e=>e.groupStop)||
     outer[0]*actual>4096||outer[1]*normal>4096))throw Error('外側の連符の比率を確認してください');
 const group=Array.from({length:actual},(_,i)=>{
   const copy={...n,d:n.d/normal,ratio:outer?[actual*outer[0],normal*outer[1]]:[actual,normal]};
   if(outer){
     copy.innerRatio=[actual,normal];
     if(!i)copy.innerStart=true;
     if(i)delete copy.groupStart;
     if(i<actual-1)delete copy.groupStop;
     if(i===actual-1)copy.innerStop=true;
   }else if(!i)copy.groupStart=true;
   if(i){
     delete copy.id;delete copy.u;delete copy.tempo;delete copy.metric;delete copy.unit;delete copy.dottedBeat;delete copy.lyric;delete copy.words;delete copy.extraDynamics;copy.dyn='';
     if(copy.chord)copy.chord=copy.chord.map(({p,a})=>({p,a}));
   }
   if(!outer&&i===actual-1)copy.groupStop=true;
   return copy;
 });
 bar.splice(index,1,...group);
}
export function outerRatio(n){
 return n.innerRatio?n.ratio.map((x,i)=>x/n.innerRatio[i]):n.ratio;
}
export function nestedValid(bar){
 let active=null,inner=null;
 for(const n of bar){
   if(n.groupStart){if(active||!n.ratio)return false;active=outerRatio(n)}
   if(n.innerStart){if(inner||!active||!n.innerRatio)return false;inner=n.innerRatio}
   if(n.innerRatio!=null){
     if(!inner||!Array.isArray(n.innerRatio)||n.innerRatio.length!==2||
        !n.innerRatio.every((x,i)=>Number.isSafeInteger(x)&&x>0&&x===inner[i]&&n.ratio[i]===x*active[i]&&Number.isSafeInteger(active[i])))return false;
   }else if(inner)return false;
   if(n.innerStop){if(!inner)return false;inner=null}
   if(n.groupStop){if(inner)return false;active=null}
 }
 return !inner;
}
export function collapseGroup(bar,index){
 const inner=!!bar[index]?.innerRatio;
 const start=inner?'innerStart':'groupStart',stop=inner?'innerStop':'groupStop';
 let a=index,z=index;
 while(a>0&&!bar[a][start])a--;
 while(z<bar.length-1&&!bar[z][stop])z++;
 const first=bar[a],last=bar[z],group=bar.slice(a,z+1),ratio=inner?first.innerRatio:first.ratio;
 if(!first[start]||!last[stop]||!ratio||group.length!==ratio[0]||!kinds[first.d*ratio[1]]||
    group.some(e=>outgoingTie(e)||e.slur||e.pair||e.d!==first.d||!inner&&e.innerRatio||String(e.ratio)!==String(first.ratio))||
    outgoingTie(bar[a-1]))throw Error('同じ音価の連符を内側から解除してください');
 const value={...first,d:first.d*ratio[1]};
 if(inner){
   value.ratio=outerRatio(first);delete value.innerRatio;delete value.innerStart;delete value.innerStop;
   if(last.groupStop)value.groupStop=true;
 }else{delete value.ratio;delete value.groupStart;delete value.groupStop}
 return {a,z,value};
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
 const starts=new Map();
 for(const [i,item] of all.entries()){
   if(removed.has(all[i+1])||item===n&&extra.length){
     delete item.tie;
     for(const tone of item.chord??[])delete tone.tie;
   }
   if(item.glide&&(removed.has(all[i+1])||item===n&&extra.length))delete item.glide;
   const id=item.slurNumber??1;
   if(item.slur==='start')starts.set(id,item);
   if(item.slur==='stop'){
     const start=starts.get(id);starts.delete(id);
     if(start&&(removed.has(start)||removed.has(item))){
       delete item.slur;delete item.slurNumber;delete start.slur;delete start.slurNumber;
     }
   }
 }
 bar.splice(j+1,k-j-1,...extra);n.d=d;
}
