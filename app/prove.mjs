// Compare a result of 結 with the print, to ask the player less. A measure is
// proved only when everything that can be seen agrees at once: the number of
// notes, their heights, open or black heads, beams or flags, dots, accidentals,
// the shape of the rests and the length of the bar. Anything less changes nothing.
import {judgeBar,inkOf} from './align.mjs';
import {baseLine} from './clefs.mjs';
import {printed,dots} from './rhythm.mjs';
import {meterLength,sum,keyAlter} from './model.mjs';
import {region} from './alignment.mjs';

const near=(a,b)=>Math.abs(a-b)<1e-6;
const size=m=>m.pickup?m.pickup/6:meterLength(m.meter);
const exact=m=>{try{return near(sum(m.events),size(m))}catch{return false}};
const base=n=>printed(n.d)??n.d;
const heights=q=>!q.extra&&q.sure>.6&&q.tones.every(t=>!t||!t.more&&t.every(o=>o.own>.5&&o.own-o.top>-.02&&o.own-o.other>.05&&o.own-o.next>.05));
const lengths=(q,events)=>events.every((n,j)=>n.r||(base(n)>=4||q.tones[j].written.beams===(base(n)>=2?0:Math.round(Math.log2(2/base(n)))))&&q.tones[j].written.dots===(dots(n.d)??0));
const rests=(q,events)=>events.every((n,j)=>!n.r||!dots(n.d)&&q.scores[j]>=(base(n)>=2?.2:.34));
/** The accidentals that have to be printed for these pitches. */
function expected(m){
 const now=new Map(),names={'-1':'flat',0:'natural',1:'sharp'};
 return m.events.map(n=>n.r?null:[n,...n.chord??[]].map((t,k)=>{
   const was=now.has(t.p)?now.get(t.p):keyAlter(m.fifths??0,t.p);now.set(t.p,t.a);
   return was!==t.a||!k&&n.courtesy?names[t.a]??'?':'';
 }));
}
const signs=(q,m)=>{const want=expected(m);return want.every((list,j)=>!list||list.every((s,k)=>{const o=q.tones[j].signs[k];return (o.n?o.sign:'')===s}))};
const words={8:'全音符',4:'2分音符',2:'4分音符',1:'8分音符',.5:'16分音符',.25:'32分音符'};
const spoken=d=>(dots(d)===1?'付点':dots(d)===2?'複付点':'')+words[base({d})];
/** {proved} or {hint} for one measure of the result, or neither. */
export function prove(page,m){
 if(m.layers||m.restSpan||m.pattern||m.free||m.events.every(n=>n.r)||m.events.some(n=>n.graces||n.grace||n.pair))return {};
 const q=judgeBar(page,m,baseLine(m));
 if(q.state!=='read'||!heights(q)||!rests(q,m.events))return {};
 if(exact(m)&&lengths(q,m.events))return {proved:signs(q,m)};
 // The lengths as printed, if they are all readable and fill the bar.
 if(m.events.some(n=>n.tri||n.ratio))return {};
 const read=m.events.map((n,j)=>{
   if(n.r)return n.d;
   const w=q.tones[j].written,b=base(n)>=4?base(n):w.beams==null?null:2/2**w.beams;
   return b==null||!words[b]?null:b*(2-2**-w.dots);
 });
 if(read.includes(null)||!near(read.reduce((a,b)=>a+b,0),size(m)))return {};
 const wrong=read.flatMap((d,j)=>d!==m.events[j].d?[(j+1)+'番目が'+spoken(d)]:[]);
 return wrong.length&&wrong.length<=4?{hint:'原譜では、'+wrong.join('、')+'に見えます'}:{};
}
const values={breve:16,whole:8,half:4,quarter:2,eighth:1,'16th':.5,'32nd':.25};
/**
 * The measures of a result, one by one, or null where one cannot be compared.
 * Read here rather than with the editor's reader: a single measure that the
 * editor cannot hold must not keep the others from being compared.
 */
export function measuresOf(xml){
 const doc=new DOMParser().parseFromString(xml,'application/xml'),part=doc.querySelector('score-partwise > part');
 if(!part||doc.querySelector('parsererror'))return [];
 const text=(el,key)=>el.querySelector(':scope > '+key)?.textContent.trim(),many=doc.querySelectorAll('score-partwise > part').length>1;
 let staff={clef:false},fifths=0,meter='',div=1;
 return Array.from(part.querySelectorAll(':scope > measure'),m=>{
   const events=[],voices=new Set();let fine=!many&&!m.querySelector('measure-style > multiple-rest,measure-repeat'),start=null;
   for(const el of m.children){
     if(el.tagName==='attributes'){
       if(events.length&&el.querySelector('clef,key,time'))fine=false;
       const [clef,...more]=el.querySelectorAll('clef'),key=el.querySelector('key'),time=el.querySelector('time');
       if(more.length)fine=false;
       if(text(el,'divisions'))div=+text(el,'divisions');
       if(key)fifths=key.querySelector('fifths')?+text(key,'fifths'):NaN;
       if(time)meter=time.querySelectorAll('beats').length===1?text(time,'beats')+'/'+text(time,'beat-type'):'';
       if(clef){
         const sign=text(clef,'sign'),shift=+(text(clef,'clef-octave-change')??0);
         staff=!'GFC'.includes(sign)?null:{clef:sign==='F',...(sign==='C'?{cLine:+text(clef,'line')}:{}),...(shift?{clefShift:shift}:{})};
         if(sign!=='C'&&(text(clef,'line')??(sign==='F'?'4':'2'))!==(sign==='F'?'4':'2'))staff=null;
       }
     }
     if(el.tagName!=='note')continue;
     start??={staff,fifths,meter};
     voices.add((text(el,'staff')??1)+'/'+(text(el,'voice')??1));
     if(el.querySelector(':scope > grace,:scope > cue,:scope > unpitched')){fine=false;continue}
     const pitch=el.querySelector(':scope > pitch'),tone=pitch&&{p:'CDEFGAB'.indexOf(text(pitch,'step'))+7*text(pitch,'octave'),a:+(text(pitch,'alter')??0)};
     if(el.querySelector(':scope > chord')){
       const top=events.at(-1);if(!tone||!top||top.r)fine=false;else (top.chord??=[]).push(tone);
       continue;
     }
     const dots=el.querySelectorAll(':scope > dot').length,tm=el.querySelector(':scope > time-modification'),ratio=tm&&[+text(tm,'actual-notes'),+text(tm,'normal-notes')];
     const heard=2*text(el,'duration')/div,d=values[text(el,'type')]*(2-2**-dots);
     // What is written and what is played have to say the same.
     if(!(Math.abs(d*(ratio?ratio[1]/ratio[0]:1)-heard)<.02))fine=false;
     events.push({p:30,a:0,...tone,r:!tone,d,...(ratio?{ratio}:{}),...(el.querySelector(':scope > accidental[parentheses="yes"],:scope > accidental[cautionary="yes"]')?{courtesy:true}:{})});
   }
   return fine&&events.length&&voices.size===1&&start.staff&&Number.isFinite(start.fifths)&&meterLength(start.meter)?{...start.staff,fifths:start.fifths,meter:start.meter,events}:null;
 });
}
/** Go through a result. Resolves to {proved:Set,hints:Map} by measure position. */
export async function judgeResult({xml,boxes},reader,{progress=()=>{},alive=()=>true}={}){
 const proved=new Set(),hints=new Map(),list=measuresOf(xml),size=list.length,same=(i,j)=>boxes[i]&&boxes[j]&&JSON.stringify(boxes[i])===JSON.stringify(boxes[j]);
 let page=null,num=0,seen=0;
 for(let i=0;i<size;i++){
   // Measures that share a frame are one long rest or one repeat sign.
   if(list[i]&&boxes[i]&&!same(i,i-1)&&!same(i,i+1)){
     const r=region(boxes[i],'yui');
     if(r.page!==num){
       const src=await reader.load(r.page);if(!alive())return null;
       const cv=document.createElement('canvas');cv.width=src.width;cv.height=src.height;
       const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.drawImage(src,0,0);page=inkOf(ctx.getImageData(0,0,cv.width,cv.height));cv.width=cv.height=1;num=r.page;
     }
     const f=prove(page,{...list[i],regions:[],candidates:[r]});
     if(f.proved)proved.add(i);else if(f.hint)hints.set(i,f.hint);
   }
   if(++seen%8===0){progress(i+1,size);await new Promise(r=>setTimeout(r));if(!alive())return null}
 }
 return {proved,hints};
}
