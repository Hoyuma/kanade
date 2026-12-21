export const meters={'2/4':4,'3/4':6,'4/4':8,'5/4':10,'6/4':12,
 '3/8':3,'4/8':4,'5/8':5,'6/8':6,'7/8':7,'9/8':9,'12/8':12,'2/2':8,'3/2':12};
export const metronomeStep=m=>['6/8','9/8','12/8'].includes(m)?1.5:4/Number(m.split('/')[1]);
export function expandRepeats(order){
 const result=[];
 let first=0,open=false,ending=-1,second=false;
 const unsupported=()=>{throw Error('番括弧の範囲・番号を確認してください。1 番と 2 番を含む範囲で展開できます。')};
 for(const [i,m] of order.entries()){
   if(m.endingStart===''||m.endingStop==='')unsupported();
   if(m.endingStart){
     if(m.endingStart==='1'&&ending===-1&&!second)ending=i;
     else if(m.endingStart==='2'&&ending===-1&&second&&i===first)ending=i;
     else unsupported();
   }else if(second&&i===first)unsupported();
   if(m.repeatStart){
     if(open)throw Error('入れ子の反復は MuseScore で確認してください');
     first=i;open=true;
   }
   result.push(m);
   if(m.repeatEnd){
     if(![2,3,4].includes(m.repeatEnd))throw Error('反復回数を確認してください');
     if(ending!==-1||m.endingStop){
       if(ending<0||second||m.repeatEnd!==2||m.endingStop!=='1')unsupported();
       result.push(...order.slice(first,ending));
       ending=-1;second=true;
     }else for(let n=1;n<m.repeatEnd;n++)result.push(...order.slice(first,i+1));
     first=i+1;open=false;
   }else if(m.endingStop){
     if(!second||ending<0||m.endingStop!=='2')unsupported();
     first=i+1;ending=-1;second=false;
   }
 }
 if(second||ending!==-1)unsupported();
 return result;
}
export const kinds={'0.125':'64th','0.25':'32nd','0.5':'16th','0.75':'16th',1:'eighth','1.5':'eighth',2:'quarter',3:'quarter',4:'half',6:'half',8:'whole'};
export const dotted=d=>[.75,1.5,3,6].includes(d);
export const baseDuration=d=>dotted(d)?d/1.5:d;
export const marksOf=n=>[n.art,...(n.extraArts??[])].filter(Boolean);
export const fullRest=(n,bar,meter)=>n.r&&!n.tri&&bar.length===1&&n.d===meters[meter];
// A formerly final short bar can move inside the piece after an append.
export const implicitBar=(m,i,count)=>!!m?.pickup&&
  (i>0&&i<count-1||(m.implicit??(i<count-1)));
export const typeOf=d=>d===.5?'16th':kinds[d];
export const time=n=>n.d*(n.tri?2/3:1);
// One quarter is 12 ticks. Thirty-second and sixty-fourth notes use
// binary-exact fractions of this unit, exported at 48 divisions.
export const ticks=n=>n.d*(n.tri?4:6);
export const keyAlter=(fifths,p)=>fifths>0?Number([3,0,4,1,5,2,6].indexOf(p%7)<fifths):
  -Number([6,2,5,1,4,0,3].indexOf(p%7)<-fifths);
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
 if(n.tri||!typeOf(n.d/2)||n.tie||n.slur==='stop')throw Error('分割できる音符か休符を選択してください');
 const part={...n,d:n.d/2};
 b.splice(i,1,{...part,tri:1},...[2,3].map(tri=>({p:n.p,a:n.a,r:n.r,art:'',finger:'',dyn:'',d:part.d,tri})));
}
export const compound=m=>['6/8','9/8','12/8'].includes(m);
export function restFill(d,p=30,meter,offset=0){
 const r=[];
 if(compound(meter)){
   // Fill to the next dotted-quarter boundary first. A whole-bar rest
   // in the source remains a single event until the user shortens it.
   while(d>0){
     const size=Math.min(d,3-offset%3);
     r.push(...restFill(size,p));d-=size;offset+=size;
   }
   return r;
 }
 if(d===12&&meter==null)return [...restFill(6,p),...restFill(6,p)];
 for(const len of [8,6,4,3,2,1.5,1,.75,.5,.25,.125])while(d>=len){r.push({p,d:len,r:true,a:0,art:'',dyn:'',finger:''});d-=len}
 if(Math.abs(d)>1e-6)throw Error('連符の途中で分割できません');
 return r
}
export function changeMeter(c,i,m){
 if(!Object.hasOwn(meters,m))throw Error('未対応の拍子です');
 const old=c.measures?.[i];
 if(old?.pickup&&meters[m]*6>old.pickup){old.meter=m;return}
 const b=c.bars[i],diff=meters[m]-(old?.pickup?old.pickup/6:meters[c.meters[i]]);
 if(fullRest(b[0],b,c.meters[i]))b[0].d=meters[m];
 else if(diff>=0)b.push(...restFill(diff,30,m,meters[m]-diff));
 else {
 let keep=b.length,left=-diff;
 while(left>0&&b[keep-1]?.r&&!b[keep-1].tri)left-=b[--keep].d;
 if(left>0)throw Error('小節末尾の休符が足りません。音符は削除しません。');
 b.splice(keep,b.length-keep,...restFill(-left,30,m,meters[m]+left))
 }
 if(old){old.meter=m;delete old.pickup;delete old.implicit}else c.meters[i]=m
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
export function check(bars,ms=[],attributes=[]){
 try{
 if(!Array.isArray(bars)||!bars.length||bars.length>512)return false;
 for(const [i,b] of bars.entries()){
 const {pickup,fifths=0,chromatic=0}=attributes[i]??{},total=meters[ms[i]??'4/4']*6;
 if(!Number.isInteger(fifths)||Math.abs(fifths)>7||!Number.isInteger(chromatic)||Math.abs(chromatic)>48)return false;
 if(pickup!=null&&(!Number.isInteger(pickup*4)||pickup<=0||pickup>=total))return false;
 const {rehearsal='',repeatStart=false,repeatEnd=0}=attributes[i]??{};
 const {endingStart,endingStop,endingType,implicit,endDynamics=[],diatonic}=attributes[i]??{};
 if(implicit!=null&&typeof implicit!=='boolean')return false;
 if(endingType!=null&&(!['stop','discontinue'].includes(endingType)||endingStop==null))return false;
 for(const ending of [endingStart,endingStop])if(ending!=null&&(typeof ending!=='string'||ending!==''&&!/^\d{1,2}(?:,\d{1,2}){0,9}$/.test(ending)))return false;
 if(!Array.isArray(endDynamics)||endDynamics.length>16||endDynamics.some(d=>!d||!dynamics.includes(d)))return false;
 if(diatonic!=null&&(!Number.isInteger(diatonic)||Math.abs(diatonic)>35))return false;
 if(typeof rehearsal!=='string'||rehearsal.length>80||/[\x00-\x1f]/.test(rehearsal)||typeof repeatStart!=='boolean'||![0,2,3,4].includes(repeatEnd))return false;
 if(!Array.isArray(b)||!b.length||b.length>144||!Object.hasOwn(meters,ms[i]??'4/4')||b.reduce((v,e)=>v+ticks(e),0)!==(pickup??total))return false;
 for(const [k,n] of b.entries()){
 if(!Number.isInteger(n.p)||n.p<7||n.p>56||typeof n.r!=='boolean'||![-2,-1,0,1,2].includes(n.a)||typeof n.d!=='number'||(!typeOf(n.d)&&!fullRest(n,b,ms[i]))||!arts.includes(n.art)||!dynamics.includes(n.dyn)||typeof n.finger!=='string'||!/^[0-7]?$/.test(n.finger))return false;
 if(n.extraArts!=null&&(!Array.isArray(n.extraArts)||n.extraArts.length>10||n.extraArts.some(mark=>!mark||!arts.includes(mark))))return false;
 if(n.extraDynamics!=null&&(!Array.isArray(n.extraDynamics)||n.extraDynamics.length>16||n.extraDynamics.some(d=>!d||!dynamics.includes(d))))return false;
 if((n.courtesy!=null&&typeof n.courtesy!=='boolean')||![0,1,2,3].includes(n.tremolo??0))return false;
 if(n.chord!=null){
   if(n.r||!Array.isArray(n.chord)||n.chord.length>11)return false;
   for(const member of n.chord){
     if(!Number.isInteger(member.p)||member.p<7||member.p>56||![-2,-1,0,1,2].includes(member.a))return false;
   }
 }
 if(!['','up-bow','down-bow'].includes(n.bow??'')||!['','start','stop'].includes(n.slur??'')||!['','crescendo','diminuendo'].includes(n.wedge??'')||![-1,0,1].includes(n.grace??0)||n.p+(n.grace||0)<7||n.p+(n.grace||0)>56)return false;
 if(n.tri&&(![1,2,3].includes(n.tri)||!typeOf(n.d*2)||![1,2,3].every(t=>b[k-n.tri+t]?.tri===t&&b[k-n.tri+t]?.d===n.d)))return false;
 }}
 spans(bars);return true
 }catch{return false}
}
