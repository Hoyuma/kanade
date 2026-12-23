import {pressures,validExpression,barlines} from './expression.mjs';
import {validInline} from './inline.mjs';
import {validTechniques} from './techniques.mjs';
import {validSlides,slides} from './slides.mjs';
import {validOctaves} from './octaves.mjs';
import {midi,validTab} from './tab.mjs';
import {validDrums} from './drums.mjs';
import {validFans} from './beaming.mjs';
import {slurs,slurPoints,writeSlurs,hasSlur} from './connections.mjs';
import {itinerary,validCount,validEnding,validSigns} from './route.mjs';
export const meters={'32/4':64,'11/8':11,'13/8':13,'3+2+3/8':8,'8/4':16,'16/4':32,'2/4':4,'3/4':6,'4/4':8,'5/4':10,'6/4':12,
 '3/8':3,'4/8':4,'5/8':5,'6/8':6,'7/8':7,'9/8':9,'12/8':12,'2/2':8,'3/2':12};
// Length is measured in eighth notes. The palette is only a list of presets.
export function meterLength(m){
 if(typeof m!=='string'||!/^([1-9]\d?)(?:\+[1-9]\d?){0,7}\/(1|2|4|8|16|32)$/.test(m))return 0;
 const [beats,unit]=m.split('/');
 const length=beats.split('+').reduce((sum,x)=>sum+Number(x),0)*8/Number(unit);
 return length<=64?length:0;
}
export function clickPositions(m){
 if(!meterLength(m))throw Error('拍子を確認してください');
 const [beats,unit]=m.split('/');
 if(beats.includes('+')){
   let k=0;return beats.split('+').map(group=>{const start=k;k+=Number(group)*4/Number(unit);return start});
 }
 const out=[];
 for(let k=0;k<meterLength(m)/2;k+=metronomeStep(m))out.push(k);
 return out;
}
export const metronomeStep=m=>['6/8','9/8','12/8'].includes(m)?1.5:4/Number(m.split('/')[1]);
export const expandRepeats=order=>itinerary(order).map(v=>v.measure);
import {nestedValid,legacyGrouping,kinds,dots,printed,length,total,fraction,splitGroup} from './rhythm.mjs';
export {kinds};
export const dotted=d=>dots(d)>0;
export const baseDuration=d=>printed(d)??d;
export const marksOf=n=>[n.art,...(n.extraArts??[])].filter(Boolean);
export const fullRest=(n,bar,meter)=>n.r&&!n.tri&&bar.length===1&&n.d===meterLength(meter);
// A formerly final short bar can move inside the piece after an append.
export const implicitBar=(m,i,count)=>!!m?.pickup&&
  (i>0&&i<count-1||(m.implicit??(i<count-1)));
export const typeOf=d=>d===.5?'16th':kinds[d];
export const time=n=>n.d*(n.ratio?n.ratio[1]/n.ratio[0]:n.tri?2/3:1);
// One quarter is 12 ticks. Thirty-second and sixty-fourth notes use
// binary-exact fractions of this unit, exported at 48 divisions.
export const ticks=n=>time(n)*6;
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
export const members=n=>n?[n,...n.chord??[]]:[];
export const matchesTone=(a,b)=>a.p===b.p&&a.a===b.a&&a.drum===b.drum;
export function tieOK(a,b,t=a){
 return !!a&&!!b&&!a.r&&!b.r&&a.overtone===b.overtone&&a.partial===b.partial&&(a.octave??0)===(b.octave??0)&&
   [a,b].every(event=>members(event).filter(other=>matchesTone(t,other)).length===1&&
     !event.chord?.some(other=>other.cue&&matchesTone(t,other)));
}
export function addTriplet(b,i){
 const n=b[i];
 if(slides(n))throw Error('先にグリッサンド・スライドを解除してください');
 if(n.curve)throw Error('速度変化の区間を保つため、先に速度変化を解除してください');
 if(n.ratio||n.chord?.length||n.drum!=null||n.moreSlurs||n.wedge||n.trillPhase||marksOf(n).some(t=>['caesura','breath-mark','fermata'].includes(t)))return splitGroup(b,i,3,2);
 if(n.tri||!typeOf(n.d/2)||n.tie||n.chord?.some(t=>t.tie)||n.slur==='stop')throw Error('分割できる音符か休符を選択してください');
 const part={...n,d:n.d/2};
 b.splice(i,1,{...part,tri:1},...[2,3].map(tri=>({p:n.p,a:n.a,r:n.r,art:'',finger:'',dyn:'',d:part.d,tri})));
}
export const compound=m=>['6/8','9/8','12/8'].includes(m);
const restOf=(d,p)=>({p,d,r:true,a:0,art:'',dyn:'',finger:''});
// Rests that follow the beat: at each place the longest one that starts on its
// own grid, so that an eighth in 2/2 is followed by an eighth, a quarter, a half.
function onBeat(d,p,offset){
 const r=[];
 while(d>1e-9){
   const size=[8,4,2,1,.5,.25,.125,.0625,.03125,.015625,.0078125].find(s=>s<=d+1e-9&&Math.abs(offset/s-Math.round(offset/s))<1e-9);
   if(!size)throw Error('連符の途中で分割できません');
   r.push(restOf(size,p));d-=size;offset+=size;
 }
 return r;
}
export function restFill(d,p=30,meter,offset=0){
 const r=[];
 const ticks=d*2048;
 if(Number.isSafeInteger(ticks)&&ticks%16){
   // Minimum cost for each residue, in sixteenths of a 1024th.
   const cost=Array(16).fill(Infinity),paths=[[]];cost[0]=0;
   for(let step=0;step<16;step++)for(let k=0;k<16;k++)for(const size of [24,28,30,31]){
     const next=(k+size)%16;
     if(cost[k]+size<cost[next]){cost[next]=cost[k]+size;paths[next]=[...paths[k],size]}
   }
   const remainder=ticks%16;
   if(cost[remainder]>ticks)throw Error('端数を休符で表せません');
   for(const size of paths[remainder])r.push({p,d:size/2048,r:true,a:0,art:'',dyn:'',finger:''});
   d-=cost[remainder]/2048;offset+=cost[remainder]/2048;
 }
 if(meter?.includes('+')&&meterLength(meter)){
   let stop=0;
   for(const size of meter.split('/')[0].split('+')){
     stop+=Number(size)*8/Number(meter.split('/')[1]);
     if(stop<=offset)continue;
     const len=Math.min(d,stop-offset),from=stop-Number(size)*8/Number(meter.split('/')[1]);
     r.push(...(offset>from?onBeat(len,p,offset-from):restFill(len,p)));d-=len;offset+=len;
     if(!d)return r;
   }
   if(d>0)throw Error('小節末を越えるため、変更できません');
 }
 if(compound(meter)){
   // Fill to the next dotted-quarter boundary first. A whole-bar rest
   // in the source remains a single event until the user shortens it.
   while(d>0){
     const size=Math.min(d,3-offset%3);
     r.push(...(offset%3||size<3?onBeat(size,p,offset%3):restFill(size,p)));d-=size;offset+=size;
   }
   return r;
 }
 // A part of a bar follows the beat. A whole bar stays one rest.
 if(meterLength(meter)&&(offset>0||d<meterLength(meter)))return [...r,...onBeat(d,p,offset)];
 if(d===12&&meter==null)return [...restFill(6,p),...restFill(6,p)];
 for(const len of [8,6,4,3,2,1.5,1,.75,.5,.25,.125,.0625,.03125,.015625,.0078125])while(d>=len){r.push({p,d:len,r:true,a:0,art:'',dyn:'',finger:''});d-=len}
 if(Math.abs(d)>1e-6)throw Error('連符の途中で分割できません');
 return r
}
export function changeMeter(c,i,m){
 if(!meterLength(m))throw Error('未対応の拍子です');
 const old=c.measures?.[i];
 if(old?.free)throw Error("無拍子を解除してから拍子を変更してください");
 if(old?.pickup&&meterLength(m)*6>old.pickup){old.meter=m;return}
 const size=meterLength(m),diff=size-(old?.pickup?old.pickup/6:meterLength(c.meters[i]));
 // Prepare all voices before mutating any, including newly required rest IDs.
 const actions=[c.bars[i],...Object.values(old?.layers??{})].map((b,lane)=>{
   if(fullRest(b[0],b,c.meters[i]))return ()=>{b[0].d=size};
   let keep=b.length,left=-diff;
   while(left>0){
     const n=b[keep-1];
     if(!n?.r||n.inline||n.tri||n.ratio||n.dyn||n.words||n.tempo||n.metric||n.curve||n.art||n.lyric||n.wedge||n.extraDynamics?.length)
       throw Error('小節末尾の休符が足りません。音符は削除しません。');
     left-=n.d;keep--;
   }
   const rests=restFill(-left,30,m,size+left);
   if(lane)for(const n of rests)n.id='n-'+crypto.randomUUID();
   return ()=>b.splice(keep,b.length-keep,...rests);
 });
 for(const apply of actions)apply();
 if(old&&actions.length>1&&diff)old.voicesEdited=true;
 if(old){old.meter=m;delete old.pickup;delete old.implicit}else c.meters[i]=m
}
export function layerBars(measures,voice){
 return measures.map(m=>m.layers?.[voice]??[]);
}
export function checkLayer(measures,voice){
 const rows=layerBars(measures,voice);
 for(let i=0;i<rows.length;){
   if(!rows[i].length){i++;continue}
   let end=i+1;
   while(rows[end]?.length)end++;
   const run=measures.slice(i,end);
   if(!check(rows.slice(i,end),run.map(m=>m.meter),run.map(m=>({pickup:m.pickup,tuning:m.tuning,chromatic:m.chromatic,staffKind:m.staffKind,staffLines:m.staffLines}))))return false;
   i=end;
 }
 return true;
}
export function spans(bars){
 const pairs=[],list=bars.flat();
 const open=new Map();
 list.forEach((n,k)=>{
 if(n.tie){if(!tieOK(n,list[k+1]))throw Error('タイには隣り合う同じ高さの音が必要です');pairs.push([k,k+1,'tie'])}
 for(const [member,t] of (n.chord??[]).entries())if(t.tie){
   if(!tieOK(n,list[k+1],t))
     throw Error('タイの両端に同じ高さの和音構成音が必要です');
   pairs.push([k,k+1,'tie',member]);
 }
 for(const [type,id,member] of slurPoints(n)){
   if(type==='start'){if(open.has(id)||n.r)throw Error('同じ番号のスラーが重なっています');open.set(id,[k,member])}
   else{
     if(!open.has(id)||n.r)throw Error('スラーの端を確認してください');
     const [start,from]=open.get(id);
     pairs.push(from||member?[start,k,'slur',from,id,member]:
       id===1?[start,k,'slur']:[start,k,'slur',undefined,id]);
     open.delete(id);
   }
 }
 });
 if(open.size)throw Error('スラーの終点が必要です');
 return pairs
}
export function setSlur(bars,a,b,from=0,to=0,avoid=new Set()){
 const all=bars.flat(),i=all.indexOf(a),j=all.indexOf(b);
 if(i<0||j<=i||a.r||b.r)throw Error('後ろの音符を終点に選んでください');
 if(!Number.isInteger(from)||!Number.isInteger(to)||!members(a)[from]||!members(b)[to])
   throw Error('スラーの構成音を確認してください');
 const taken=new Set();
 for(const [left,right,kind,start=0,id=1,end=0] of spans(bars)){
   if(kind!=='slur')continue;
   if(left===i&&right===j&&start===from&&end===to)throw Error('同じスラーがすでにあります');
   if(left<j&&i<right)taken.add(id);
 }
 let id=1;while(taken.has(id)||avoid.has(id))id++;
 if(id>16)throw Error('スラーの同時使用は16本までです');
 a=members(a)[from];b=members(b)[to];
 writeSlurs(a,[...slurs(a),['start',id]]);
 writeSlurs(b,[...slurs(b),['stop',id]]);
}
// Removing a self-contained pair is legitimate. A paste/deletion must
// never re-pair a surviving numbered endpoint with another member's ID.
export function checkSlurEdits(measures,before){
 const links=(ms,v)=>{
   const rows=ms.map(m=>v===1?m.events:m.layers?.[v]??[]);
   const result=new Map();
   if(!rows.some(b=>b.some(hasSlur)))return result;
   const all=rows.flat();
   for(const [a,b,type,start=0,id=1,end=0] of spans(rows)){
     if(type!=='slur')continue;
     const x=members(all[a])[start].id,y=members(all[b])[end].id;
     result.set('start:'+id+':'+x,y);
     result.set('stop:'+id+':'+y,x);
   }
   return result;
 };
 for(const v of [1,2,3,4]){
   const old=links(before,v);
   if(!old.size)continue;
   for(const [key,value] of links(measures,v))if(old.has(key)&&old.get(key)!==value)
     throw Error('スラーの接続先が変わります。先に両端を解除してください');
 }
}
export const alterations=[-2,-1.5,-1,-.5,0,.5,1,1.5,2];
export const arts=['','staccato','tenuto','accent','trill','fermata','staccatissimo','strong-accent','turn','mordent','inverted-turn','inverted-mordent','breath-mark','caesura','detached-legato','stress','unstress'];
export const dynamics=['',...Object.keys(pressures)];
function unmetered(b,m){
 const [a,d]=total(b);
 return a>0&&a<=32*d&&m.free===true&&m.pickup==null&&!m.implicit&&!m.restSpan&&!m.pattern&&
  !Object.keys(m.layers??{}).length&&!b.some(n=>n.motif||n.beatPattern||n.slot||n.inline);
}
function exactBar(b,ticks){
 const [a,d]=total(b);
 return a*12===ticks*d;
}
import {validHairpins,validCurves} from './ramps.mjs';
import {validTrills} from './trills.mjs';
export function check(bars,ms=[],attributes=[]){
 try{
 if(!Array.isArray(bars)||!bars.length||bars.length>512)return false;
 for(const [i,b] of bars.entries()){
 const {pickup,fifths=0,chromatic=0}=attributes[i]??{},total=meterLength(ms[i]??'4/4')*6;
 if(!Number.isInteger(fifths)||Math.abs(fifths)>7||!Number.isInteger(chromatic)||Math.abs(chromatic)>48)return false;
 if(pickup!=null&&(!Number.isInteger(pickup*4)||pickup<=0||pickup>=total))return false;
 const endClef=attributes[i]?.endClef;
 if(endClef!=null&&(typeof endClef!=='string'||!/^(C[34]|[FG](?:-?[12])?)$/.test(endClef)||
    i+1===bars.length||attributes[i].staffKind||attributes[i].restSpan||attributes[i].pattern))return false;
 const symbol=attributes[i]?.timeSymbol;
 if(symbol!=null&&(attributes[i]?.free||!(symbol==='common'&&ms[i]==='4/4'||symbol==='cut'&&ms[i]==='2/2')))return false;
 const {rehearsal='',repeatStart=false,repeatEnd=0}=attributes[i]??{};
 const {endingStart,endingStop,endingType,implicit,endDynamics=[],diatonic}=attributes[i]??{};
 if(attributes[i]?.cLine!=null&&(![3,4].includes(attributes[i].cLine)||attributes[i].clef))return false;
 if(!validSlides(bars,i,attributes,midi))return false;
 if(attributes[i]?.clefShift!=null&&![-2,-1,0,1,2].includes(attributes[i].clefShift))return false;
 if(attributes[i]?.repeatAfterJump!=null&&(!repeatEnd||typeof attributes[i].repeatAfterJump!=='boolean'||endingStart!=null||endingStop!=null))return false;
 if(attributes[i]?.jumpMode!=null&&(!['plain','fine','coda'].includes(attributes[i].jumpMode)||!(attributes[i].signs?.dacapo||attributes[i].signs?.dalsegno)))return false;
 if(attributes[i]?.barline!=null&&!barlines.includes(attributes[i].barline))return false;
 if(implicit!=null&&typeof implicit!=='boolean')return false;
 if(endingType!=null&&(!['stop','discontinue'].includes(endingType)||endingStop==null))return false;
 for(const ending of [endingStart,endingStop])if(ending!=null&&(typeof ending!=='string'||ending!==''&&!validEnding(ending)&&!/^\d{1,2}(?:,\d{1,2}){0,9}$/.test(ending)))return false;
 if(!Array.isArray(endDynamics)||endDynamics.length>16||endDynamics.some(d=>!d||!dynamics.includes(d)))return false;
 if(diatonic!=null&&(!Number.isInteger(diatonic)||Math.abs(diatonic)>35))return false;
 if(typeof rehearsal!=='string'||rehearsal.length>80||/[\x00-\x1f]/.test(rehearsal)||typeof repeatStart!=='boolean'||repeatEnd!==0&&!validCount(repeatEnd)||!validSigns(attributes[i]?.signs))return false;
 if(!Array.isArray(b)||!b.length||b.length>4096||!meterLength(ms[i]??'4/4')||!(attributes[i]?.free!=null?unmetered(b,attributes[i]):exactBar(b,pickup??total))||!nestedValid(b)&&!legacyGrouping(b))return false;
 if(!validInline(b,attributes[i])||!validTechniques(b,bars[i+1]?.[0])||!validTab(attributes[i],b)||!validDrums(attributes[i],b))return false;
 if(!validFans(b))return false;
 for(const [k,n] of b.entries()){
 if(!Number.isInteger(n.p)||n.p<7||n.p>56||typeof n.r!=='boolean'||!alterations.includes(n.a)||typeof n.d!=='number'||(!typeOf(n.d)&&!n.slot&&!fullRest(n,b,ms[i]))||!arts.includes(n.art)||!dynamics.includes(n.dyn)||typeof n.finger!=='string'||!/^[0-7]?$/.test(n.finger))return false;
 if(n.extraArts!=null&&(!Array.isArray(n.extraArts)||n.extraArts.length>10||n.extraArts.some(mark=>!mark||!arts.includes(mark))))return false;
 if(n.extraDynamics!=null&&(!Array.isArray(n.extraDynamics)||n.extraDynamics.length>16||n.extraDynamics.some(d=>!d||!dynamics.includes(d))))return false;
 if((n.courtesy!=null&&typeof n.courtesy!=='boolean')||![0,1,2,3,4].includes(n.tremolo??0))return false;
 if(n.roll!=null&&(n.roll!==true||n.r||n.pair||n.tremolo||n.ornament||n.effect==='tremolo'))return false;
 if(n.chord!=null){
   if(n.r||!Array.isArray(n.chord)||n.chord.length>11)return false;
   for(const member of n.chord){
     if(slides(member)||member.octave!=null||member.octavePhase!=null||member.octaveNumber!=null||
        member.fan!=null||member.trillPhase!=null||member.trillNumber!=null||member.trillAlter!=null)return false;
     if(member.cue!=null&&(member.cue!==true||n.cue||member.tie))return false;
     if(member.tie!=null&&typeof member.tie!=='boolean')return false;
     if(!['','start','stop'].includes(member.slur??''))return false;
     if(!Number.isInteger(member.p)||member.p<7||member.p>56||!alterations.includes(member.a))return false;
   }
 }
 if(!['','up-bow','down-bow'].includes(n.bow??'')||!['','start','stop'].includes(n.slur??'')||!['','crescendo','diminuendo'].includes(n.wedge??'')||![-1,0,1].includes(n.grace??0)||n.p+(n.grace||0)<7||n.p+(n.grace||0)>56)return false;
 if(!validExpression(n))return false;
 if(n.slot!=null&&(n.slot!==true||!n.r||b.length!==1))return false;
 if(n.ratio!=null&&(!Array.isArray(n.ratio)||n.ratio.length!==2||n.tri))return false;
 if(n.pair!=null){
   const start=n.pair==='start',other=b[k+(start?1:-1)];
   if(!['start','stop'].includes(n.pair)||other?.pair!==(start?'stop':'start')||n.r||!n.tremolo||n.tremolo!==other.tremolo||other.d!==n.d||
      n.ratio&&(n.ratio[0]%2||String(other.ratio)!==String(n.ratio)))return false;
 }
 if(n.tri&&(![1,2,3].includes(n.tri)||!typeOf(n.d*2)||![1,2,3].every(t=>b[k-n.tri+t]?.tri===t&&b[k-n.tri+t]?.d===n.d)))return false;
 }}
 spans(bars);return validHairpins(bars)&&validCurves(bars)&&validTrills(bars)&&validOctaves(bars)
 }catch{return false}
}
