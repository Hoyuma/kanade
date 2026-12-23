// Compare a result of 結 with the print, to ask the player less. A measure is
// proved only when everything that can be seen agrees at once: the number of
// notes, their heights, open or black heads, beams or flags, dots, accidentals,
// the shape of the rests and the length of the bar. Anything less changes nothing.
import {inkOf} from './align.mjs';
import {look,readBar,silent,base} from './printed.mjs';
import {baseLine} from './clefs.mjs';
import {dots} from './rhythm.mjs';
import {meterLength,keyAlter,time} from './model.mjs';
import {region} from './alignment.mjs';

const near=(a,b)=>Math.abs(a-b)<1e-6;
const size=m=>m.pickup?m.pickup/6:meterLength(m.meter);
const timed=events=>{let t=0;return events.map(n=>{const at=t;t+=time(n);return {t:at,...n}})};
const beamsOf=n=>base(n)>=2?0:Math.round(Math.log2(2/base(n)));
/** One voice has to fill the bar. Another may leave out rests, but never overlap. */
function lengthsFit(voices,all){
 let full=0;
 for(const events of voices){
   let t=0,gap=false;
   for(const n of events){if(n.t<t-.03)return false;if(n.t>t+.03)gap=true;t=n.t+time(n)}
   if(t>all+.03)return false;
   if(!gap&&Math.abs(t-all)<.03)full++;
 }
 return full>0;
}
// Heights: the head itself has to stand there, and look like its kind.
const height=o=>o.own>.5&&!o.far&&o.off!=null&&Math.abs(o.off)<=(o.strict?.13:o.open?.17:.22)&&o.own-o.other>.05&&!o.merged&&(!o.open||o.own-o.next>-.05);
const rest=p=>p.rest===1&&p.dots===(dots(p.n.d)??0);
function length(p){
 const b=base(p.n);
 if(p.crossed||p.both||p.split||p.beyond>.95||p.dots!==(dots(p.n.d)??0))return false;
 if(b>=8)return p.stem.len<2.2;
 // A stroke through the stem of any note is a tremolo, which is left to the player.
 return p.stem.len>=2&&p.beams===beamsOf(p.n);
}
/** The accidentals in front of the notes, against those this music needs. */
function signs(q,m){
 const names={'-1':'flat',0:'natural',1:'sharp'},now=new Map();
 return q.cols.every(c=>{
   if(!c.signs)return false;
   const left=[...c.signs],before=new Map(now);
   for(const o of c.tones)now.set(o.t.p,o.t.a);
   return c.tones.every(o=>{
     const {p,a}=o.t,must=(before.get(p)??keyAlter(m.fifths??0,p))!==a||!!o.t.courtesy,k=left.findIndex(s=>Math.abs(s.v-o.v)<.33);
     // Two voices on one head share its accidental.
     if(k<0)return !must||c.signs.some(s=>s.sign===names[a]&&Math.abs(s.v-o.v)<.33);
     // A printed reminder of the same pitch agrees as well.
     return left.splice(k,1)[0].sign===names[a];
   })&&!left.length;
 });
}
const checks={
 heads:q=>q.cols.every(c=>c.tones.every(height)),
 spare:q=>!q.spare.length,
 rests:q=>q.cols.every(c=>c.parts.every(p=>!p.r||rest(p))),
 lengths:q=>q.cols.every(c=>c.parts.every(p=>p.r||length(p))),
 signs,
};
/** What does not agree, by name. Used to measure where the comparison stops. */
export function differences(page,m,view){
 if(m.layers||m.restSpan||m.pattern||m.free)return ['kind'];
 const voices=m.voices??[timed(m.events)],flat=voices.flat();
 if(flat.some(n=>n.graces||n.grace||n.pair))return ['kind'];
 view??=look(page,(m.regions.length?m.regions:m.candidates)[0]);
 if(!view)return ['unseen'];
 if(flat.every(n=>n.r))return flat.length===1&&(m.whole||base(flat[0])>=8&&near(time(flat[0]),size(m)))?silent(view)?[]:['silent']:['kind'];
 const q=readBar(view,voices,baseLine(m));
 if(!q)return ['unseen'];
 const list=Object.keys(checks).filter(k=>!checks[k](q,m));
 if(!lengthsFit(voices,size(m)))list.push('bar');
 return Object.assign(list,{q});
}
const words={8:'全音符',4:'2分音符',2:'4分音符',1:'8分音符',.5:'16分音符',.25:'32分音符'};
const spoken=d=>(dots(d)===1?'付点':dots(d)===2?'複付点':'')+words[base({d})];
/** {proved} or {hint} for one measure of the result, or neither. */
export function prove(page,m){
 const found=differences(page,m),{q}=found;
 if(!found.length)return {proved:true};
 if(!q||['heads','spare','rests'].some(k=>found.includes(k)))return {};
 if(!found.includes('lengths')&&!found.includes('bar'))return {proved:false};
 // The lengths as printed, if they are all readable and fill the bar.
 if(m.voices||m.events.some(n=>n.tri||n.ratio))return {};
 const read=q.cols.map(({parts:[p]})=>{
   if(p.r)return p.n.d;
   const b=base(p.n)>=4?base(p.n):p.beams==null?null:2/2**p.beams;
   return b==null||!words[b]?null:b*(2-2**-p.dots);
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
   const rows=new Map();let now=0,events=[],whole=false,last=null;let fine=!many&&!m.querySelector('measure-style > multiple-rest,measure-repeat'),start=null;
   for(const el of m.children){
     if(el.tagName==='attributes'){
       if(rows.size&&el.querySelector('clef,key,time'))fine=false;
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
     if(el.tagName==='backup'||el.tagName==='forward'){now+=(el.tagName==='forward'?2:-2)*text(el,'duration')/div;if(now<-.01)fine=false;continue}
     if(el.tagName!=='note')continue;
     start??={staff,fifths,meter};
     const voice=(text(el,'staff')??1)+'/'+(text(el,'voice')??1);if(!rows.has(voice))rows.set(voice,[]);events=rows.get(voice);
     if(el.querySelector(':scope > grace,:scope > cue,:scope > unpitched')){fine=false;continue}
     const pitch=el.querySelector(':scope > pitch'),tone=pitch&&{p:'CDEFGAB'.indexOf(text(pitch,'step'))+7*text(pitch,'octave'),a:+(text(pitch,'alter')??0)};
     if(el.querySelector(':scope > chord')){
       if(!tone||!last||last.r)fine=false;else (last.chord??=[]).push(tone);
       continue;
     }
     const dots=el.querySelectorAll(':scope > dot').length,tm=el.querySelector(':scope > time-modification'),ratio=tm&&[+text(tm,'actual-notes'),+text(tm,'normal-notes')];
     const heard=2*text(el,'duration')/div,full=!tone&&(!text(el,'type')||el.querySelector(':scope > rest[measure="yes"]')),d=full?8:values[text(el,'type')]*(2-2**-dots);
     // What is written and what is played have to say the same.
     if(full){whole=true;if(Math.abs(heard-meterLength(start.meter))>.02)fine=false}
     else if(!(Math.abs(d*(ratio?ratio[1]/ratio[0]:1)-heard)<.02))fine=false;
     // A rest that is not printed is only a gap in its voice.
     const start0=now;now+=heard;
     if(!tone&&el.getAttribute('print-object')==='no')continue;
     events.push(last={t:start0,p:30,a:0,...tone,r:!tone,d,...(ratio?{ratio}:{}),...(el.querySelector(':scope > accidental[parentheses="yes"],:scope > accidental[cautionary="yes"]')?{courtesy:true}:{})});
   }
   const lists=[...rows].sort(([a],[b])=>a.split('/')[1]-b.split('/')[1]).map(([,l])=>l).filter(l=>l.length),one=lists.length===1;
   if(!fine||!start?.staff||!lists.length||lists.length>2||new Set([...rows.keys()].map(k=>k.split('/')[0])).size>1||!Number.isFinite(start.fifths)||!meterLength(start.meter)||whole&&(!one||lists[0].length>1))return null;
   return {...start.staff,fifths:start.fifths,meter:start.meter,events:lists[0],...(one?{}:{voices:lists}),...(whole?{whole}:{})};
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
