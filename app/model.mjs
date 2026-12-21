export const meters={'2/4':4,'3/4':6,'4/4':8,'6/8':6};
export const kinds={'0.5':'16th',1:'eighth',2:'quarter',3:'quarter',4:'half',6:'half',8:'whole'};
export const typeOf=d=>d===.5?'16th':kinds[d];
export const time=n=>n.d*(n.tri?2/3:1);
export const sum=b=>b.reduce((s,n)=>s+time(n),0);
export const groups=(start,len,cols,rows)=>Array.from({length:rows},(_,i)=>start+i*cols).filter(i=>i<len).map(i=>Array.from({length:Math.min(cols,len-i)},(_,j)=>i+j));
export const stride=(unit,cols,rows)=>unit==='bar'?1:unit==='row'?cols:cols*rows;
export const advance=(start,len,unit,cols,rows,direction)=>Math.max(0,Math.min(len-1,start+direction*stride(unit,cols,rows)));
export function neighbor(bars,i,j,dir=1){
 if(bars[i]?.[j+dir])return [i,j+dir];
 if(!bars[i+dir])return null;
 return [i+dir,dir===1?0:bars[i-1].length-1];
}
export function tieOK(a,b){return a&&b&&!a.r&&!b.r&&a.p===b.p&&a.a===b.a}
export function addTriplet(b,i){
 const n=b[i];
 if(n.tri||![1,2,4,8].includes(n.d)||n.tie||n.slur==='stop')throw Error('八分・四分・二分・全音符か同じ長さの休符を選択してください');
 const part={...n,d:n.d/2};
 b.splice(i,1,{...part,tri:1},...[2,3].map(tri=>({p:n.p,a:n.a,r:n.r,art:'',finger:'',dyn:'',d:part.d,tri})));
}
export function restFill(d,p=30){
 const r=[];
 for(const len of [8,6,4,3,2,1,.5])while(d>=len){r.push({p,d:len,r:true,a:0,art:'',dyn:'',finger:''});d-=len}
 if(Math.abs(d)>1e-6)throw Error('連符の途中で分割できません');
 return r
}
export function changeMeter(c,i,m){
 if(!Object.hasOwn(meters,m))throw Error('未対応の拍子です');
 const b=c.bars[i],diff=meters[m]-meters[c.meters[i]];
 if(diff>=0)b.push(...restFill(diff));
 else {
 let keep=b.length,left=-diff;
 while(left>0&&b[keep-1]?.r&&!b[keep-1].tri)left-=b[--keep].d;
 if(left>0)throw Error('小節末尾の休符が足りません。音符は削除しません。');
 b.splice(keep,b.length-keep,...restFill(-left))
 }
 if(c.measures)c.measures[i].meter=m;else c.meters[i]=m
}
export function spans(bars){
 const pairs=[],list=bars.flat();
 let begin=-1;
 list.forEach((n,k)=>{
 if(n.tie){if(!tieOK(n,list[k+1]))throw Error('タイには隣り合う同じ高さの音が必要です');pairs.push([k,k+1,'tie'])}
 if(n.slur==='start'){if(begin!==-1||n.r)throw Error('スラーの重なりは未対応です');begin=k}
 if(n.slur==='stop'){if(begin<0||n.r)throw Error('スラーの端を確認してください');pairs.push([begin,k,'slur']);begin=-1}
 });
 if(begin!==-1)throw Error('スラーの終点が必要です');
 return pairs
}
export function setSlur(bars,a,b){
 const all=bars.flat(),i=all.indexOf(a),j=all.indexOf(b);
 if(i<0||j<=i||a.r||b.r||a.slur||b.slur)throw Error('後ろの音符を終点に選んでください');
 a.slur='start';b.slur='stop';spans(bars)
}
export const arts=['','staccato','tenuto','accent','trill','fermata','staccatissimo','strong-accent','turn','mordent'];
export const dynamics=['','ppp','pp','p','mp','mf','f','ff','fff','sfz','fp'];
export function check(bars,ms=[]){
 try{
 if(!Array.isArray(bars)||!bars.length||bars.length>512)return false;
 for(const [i,b] of bars.entries()){
 if(!Array.isArray(b)||!b.length||b.length>24||!Object.hasOwn(meters,ms[i]??'4/4')||Math.abs(sum(b)-meters[ms[i]??'4/4'])>1e-6)return false;
 for(const [k,n] of b.entries()){
 if(!Number.isInteger(n.p)||n.p<7||n.p>56||typeof n.r!=='boolean'||![-1,0,1].includes(n.a)||typeof n.d!=='number'||!typeOf(n.d)||!arts.includes(n.art)||!dynamics.includes(n.dyn)||typeof n.finger!=='string'||!/^[0-7]?$/.test(n.finger))return false;
 if(!['','up-bow','down-bow'].includes(n.bow??'')||!['','start','stop'].includes(n.slur??'')||!['','crescendo','diminuendo'].includes(n.wedge??'')||![-1,0,1].includes(n.grace??0)||n.p+(n.grace||0)<7||n.p+(n.grace||0)>56)return false;
 if(n.tri&&(![1,2,3].includes(n.tri)||![.5,1,2,4].includes(n.d)||![1,2,3].every(t=>b[k-n.tri+t]?.tri===t&&b[k-n.tri+t]?.d===n.d)))return false;
 }}
 spans(bars);return true
 }catch{return false}
}
