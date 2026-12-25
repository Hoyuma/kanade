// From sound to writing. A piece holds what sounds; this file decides how a
// player reads it: transposition, clefs, staves, spelling, note values, slurs
// and dynamics. The screen, the printed page and MusicXML all read it here.
import {instruments} from './library.mjs';
import {articulations,barOf,dynamicsOf,evenValues,keyAt,layersOf,meterAt,onTick,printedValues,Q,shortest} from './notation.mjs';

// ---- What each instrument reads -------------------------------------------------
// [clef, pitch, short name, order of its family in a score]
const reads={
 pic:['g','C-8','Picc.'],fl:['g','C','Fl.'],ob:['g','C','Ob.'],ecl:['g','Eb-8','E♭ Cl.'],cl:['g','Bb','Cl.'],acl:['g','Eb','A.Cl.'],bcl:['g','Bb8','B.Cl.'],cbcl:['g','Bb15','Cb.Cl.'],bn:['f','C','Bsn.'],
 ssax:['g','Bb','S.Sax.'],asax:['g','Eb','A.Sax.'],tsax:['g','Bb8','T.Sax.'],bsax:['g','Eb8','B.Sax.'],
 hn:['g','F','Hn.'],tp:['g','Bb','Tpt.'],tb:['f','C','Tbn.'],euph:['f','C','Euph.'],tu:['f','C','Tuba'],
 cb:['f','C8','D.B.'],vln1:['g','C','Vln. I'],vln2:['g','C','Vln. II'],vla:['c','C','Vla.'],vc:['f','C','Vc.'],vnsolo:['g','C','Solo Vln.'],
 timp:['f','C','Timp.'],glock:['g','C-15','Glock.'],bells:['g','C','T.B.'],vib:['g','C','Vib.'],perc:['perc','C','Perc.'],harp:['gf','C','Hp.'],piano:['gf','C','Pno.'],
 choir:['gf','C','Cho.'],pad:['gf','C','Pad'],pulse:['f','C8','Pulse'],boom:['f','C8','Boom'],braam:['f','C8','Braam'],riser:['g','C','Riser'],
 ebass:['f','C8','E.B.'],eslap:['f','C8','E.B.'],agtr:['g','C8','A.Gtr.'],egc:['g','C8','Gtr.(cl.)'],egd:['g','C8','Gtr.(dr.)'],egl:['g','C8','Gtr.(ld.)'],epiano:['gf','C','E.P.'],organ:['gf','C','Org.'],clav:['gf','C','Clav.'],
 sbass:['f','C8','S.Bass'],sub:['f','C8','Sub'],b808:['f','C8','808'],reese:['f','C8','Reese'],wobble:['f','C8','Wob.'],growl:['f','C8','Growl'],acid:['f','C','Acid']
};
// How far above the sound the part is written: [semitones, steps on the staff].
const near={C:[0,0],Bb:[2,1],A:[3,2],F:[7,4],G:[5,3],Eb:[9,5],D:[10,6],Db:[11,6],Ab:[4,2],E:[8,5]};
const words={C:'実音',Bb:'B♭管',A:'A管',F:'F管',G:'G管',Eb:'E♭管',D:'D管',Db:'D♭管',Ab:'A♭管',E:'E管'};
export function pitchOption(id){
 const m=/^(C|Bb|A|F|G|Eb|D|Db|Ab|E)(-?8|-?15)?$/.exec(id??'');if(!m)return null;
 const [s,d]=near[m[1]],o={'8':1,'15':2,'-8':-1,'-15':-2}[m[2]]??0,shift=o*12;
 const name=m[1]==='C'&&!m[2]?'実音のまま':m[1]==='C'?({1:'1オクターブ高く書く',2:'2オクターブ高く書く','-1':'1オクターブ低く書く','-2':'2オクターブ低く書く'})[o]:words[m[1]]+(o?'（'+({1:'さらに1オクターブ高く書く',2:'さらに2オクターブ高く書く','-1':'実音より低く書く','-2':'さらに低く書く'})[o]+'）':'');
 return {id,letter:m[1],semi:s+shift,steps:d+o*7,name};
}
export const pitchChoices=['C','Bb','Bb8','Bb15','Bb-8','Eb','Eb8','Eb-8','F','F-8','A','G','D-8','C8','C-8','C15','C-15'].map(pitchOption);
export const clefChoices={g:'ト音記号',f:'ヘ音記号',c:'アルト記号',t:'テノール記号',gf:'大譜表（2段）'};
/** What a part reads: its own setting if it has one, else what is usual. */
export function readingOf(part){
 const def=instruments[part.inst],[clef,pitch,abbr]=reads[part.inst]??[def.strokes?'perc':def.keys?'gf':(def.range[0]+def.range[1])/2<54?'f':'g',(def.range[0]+def.range[1])/2<40?'C8':'C',null];
 return {clef:def.strokes?'perc':part.clef??clef,pitch:pitchOption(def.strokes?'C':part.pitch??pitch)??pitchOption('C'),own:!!(part.clef||part.pitch),usual:{clef,pitch},abbr:part.abbr||shortName(part,abbr)};
}
const roman={I:1,II:2,III:3,IV:4};
export function numberOf(name){const m=/第\s*(\d+)|(\d+)(?:st|nd|rd|th)?\s*$|\s(I{1,3}|IV)$|^(\d)(?:st|nd|rd|th)/.exec(name);return m?+(m[1]??m[2]??roman[m[3]]??m[4]):0}
function shortName(part,abbr){
 const n=numberOf(part.name);if(!abbr){const t=part.name.replace(/[（(].*$/,'')||part.name;return t.length>8?t.slice(0,7)+'.':t}
 if(/^Vln/.test(abbr))return abbr;return abbr+(n?' '+n:'');
}
export const isPercussion=part=>!!instruments[part.inst].strokes;
/** Semitones and steps between sound and page. "concert" keeps octave habits, as a score in C does. */
export function shiftOf(part,mode){
 const p=readingOf(part).pitch;if(mode==='written'||p.letter==='C')return {semi:p.semi,steps:p.steps};
 return {semi:0,steps:0};
}

// ---- Keys and spelling ----------------------------------------------------------
// A name is a place on the line of fifths: … Bb -2, F -1, C 0, G 1 … F# 6 …
const letterAt=p=>'FCGDAEB'[((p+1)%7+7)%7],alterAt=p=>Math.floor((p+1)/7),natural={C:0,D:2,E:4,F:5,G:7,A:9,B:11},order='CDEFGAB';
export const nameAt=p=>letterAt(p)+(['♭♭','♭','','♯','𝄪'][alterAt(p)+2]??'');
/** The fifths of a written key, turned over when it has too many signs. */
export function writtenKey(fifths,semi){
 let k=fifths+((semi*7)%12+12)%12;while(k>6)k-=12;while(k<-6)k+=12;
 // Six sharps or six flats: stay on the side the piece is on.
 return k===6&&fifths<0?-6:k===-6&&fifths>=0?6:k;
}
/** One way of writing a key signature per part and bar. */
export const keyFor=(piece,bar,semi)=>writtenKey(keyAt(piece,bar).fifths,semi);
const spellings=new WeakMap();
// Every sounding note gets one name for the whole band, so a chord is spelled the
// same in all parts. In-key notes are fixed. The others follow the chord they
// sound in, and their own line: up a semitone is a sharp, down is a flat.
export function spelling(piece){
 let out=spellings.get(piece);if(out)return out;out=new Map();spellings.set(piece,out);
 const pitched=piece.parts.filter(p=>!isPercussion(p)),all=pitched.flatMap(p=>p.notes).sort((a,b)=>a.at-b.at);
 let from=0;const near=(t,key)=>{while(from<all.length&&all[from].at<t-8*Q)from++;const s=new Set();for(let i=from;i<all.length&&all[i].at<=t;i++)if(all[i].at+all[i].dur>t){const p=place(all[i].midi,key.fifths);if(p[1]===undefined)s.add(p[0])}return s};
 const place=(midi,f)=>{const pc=(midi*7%12+12)%12;let p=pc;while(p<f-1)p+=12;while(p>f+10)p-=12;return p<=f+5?[p]:[p,p-12]};
 const next=new Map();for(const p of pitched)for(const lane of layersOf(p)){const times=[...Map.groupBy(lane,n=>n.at).values()];times.forEach((g,i)=>g.forEach(n=>next.set(n,times[i+1])))}
 const cache=new Map();
 for(const n of all){
   const key=keyAt(piece,barOf(piece,n.at)),f=key.fifths,[up,down]=place(n.midi,f);
   if(down===undefined){out.set(n,up);continue}
   if(!cache.has(n.at))cache.set(n.at,near(n.at,key));const around=cache.get(n.at),cost=p=>[...around].reduce((s,q)=>s+Math.abs(p-q),0)/Math.max(1,around.size);
   const rel=up-f; // 6 #4, 7 #1, 8 #5, 9 #2, 10 #6
   let bias=cost(up)-cost(down)+({6:-4,7:-2,8:key.minor?-5:-.5,9:3,10:4})[rel];
   // B#, E#, C♭ and F♭ are rare on a stand unless the key asks for them.
   if(up===11||up===12)bias+=key.minor&&rel===8?0:7;if(down===-7||down===-8)bias-=7;
   const go=next.get(n);if(go?.some(q=>q.midi===n.midi+1))bias-=5;else if(go?.some(q=>q.midi===n.midi-1)&&rel!==6)bias+=5;
   out.set(n,bias<=0?up:down);
 }
 return out;
}
const simple=(p,key,minor)=>{const rel=p-key;if(alterAt(p)>1&&!(rel===8&&minor))return p-12;if(alterAt(p)<-1)return p+12;return p};
/** A note on the page. step counts white keys from C0; acc is -2 … 2. */
export function pageNote(piece,n,shift,key){
 if(n.stroke)return {step:strokeLine[n.stroke]??35,acc:0,letter:''};
 let at=spelling(piece).get(n);
 if(at===undefined){at=(n.midi*7%12+12)%12;while(at>keyAt(piece,barOf(piece,n.at)).fifths+7)at-=12}
 const midi=n.midi+shift.semi,want=((midi*7%12)+12)%12;let p=at+keyShift(piece,n,shift,key);
 while(((p%12)+12)%12!==want)p++; // cannot happen; keeps the sound right if it does
 p=simple(p,key,keyAt(piece,barOf(piece,n.at)).minor);const letter=letterAt(p),acc=alterAt(p),octave=Math.round((midi-acc-natural[letter])/12)-1;
 return {step:octave*7+order.indexOf(letter),acc,letter};
}
const keyShift=(piece,n,shift,key)=>key-keyAt(piece,barOf(piece,n.at)).fifths;
export const inKey=(fifths,letter)=>fifths>0?+('FCGDAEB'.indexOf(letter)<fifths):-('BEADGCF'.indexOf(letter)<-fifths);
export const midiAt=(step,acc)=>12*(Math.floor(step/7)+1)+[0,2,4,5,7,9,11][(step%7+7)%7]+acc;

// ---- Staves and clefs -------------------------------------------------------------
export const clefBase={g:30,f:18,c:24,t:22,perc:30}; // the step on the lowest line
export const strokeLine={bd:31,bdroll:31,crash:40,swell:40,sus:39,gong:29,sd:35,tom:37,tomstick:37,anvil:36,tri:41,tree:42,kick:31,snare:35,clap:36,rim:35,cross:35,hat:39,open:39,ride:38,bellr:38,splash:41,low:33,mid:36,high:37,shaker:40,cow:38,tamb:40,impact:29,down:30,zap:37,siren:38,laser:39,crackle:34};
export const crossHead=new Set(['crash','swell','sus','tri','tree','gong','hat','open','ride','bellr','splash','tamb','shaker','cross']);
/** The staves of a part, each with the notes it carries. */
export function stavesOf(part,mode='written'){
 const r=readingOf(part),shift=shiftOf(part,mode);
 // A score in C puts a low part that reads treble only by transposing in its real place.
 const clef=mode==='concert'&&r.pitch.letter!=='C'&&r.clef==='g'&&middle(part)<56?'f':r.clef;
 if(clef!=='gf')return [{part,clef,notes:part.notes,shift}];
 // Two hands written as two voices stay two hands; otherwise middle C divides.
 const two=part.notes.some(n=>(n.layer??1)===2),mean=k=>{const l=part.notes.filter(n=>(n.layer??1)===k);return l.reduce((s,n)=>s+n.midi,0)/(l.length||1)},hands=two&&mean(2)<mean(1)&&mean(2)<62;
 const high=n=>hands?(n.layer??1)%2===1:n.midi+shift.semi>=60;
 // A part that never uses one of its hands needs one staff only.
 const up=part.notes.filter(high),down=part.notes.filter(n=>!high(n));if(part.clef!=='gf'&&part.inst!=='piano'&&(!up.length||!down.length))return [{part,clef:up.length||!down.length?'g':'f',notes:part.notes,shift}];
 return [{part,clef:'g',hand:1,notes:part.notes.filter(high),shift},{part,clef:'f',hand:2,notes:part.notes.filter(n=>!high(n)),shift}];
}
const middle=p=>p.notes.length?p.notes.reduce((s,n)=>s+n.midi,0)/p.notes.length:(instruments[p.inst].range[0]+instruments[p.inst].range[1])/2;
const mayRead={bn:'ft',tb:'ft',euph:'ft',vc:'ftg',vla:'cg',hn:'gf'};
/** The clef of every bar: change only when it saves many ledger lines. */
export function clefsOf(piece,staff){
 const {part}=staff,fixed=part.clef&&staff.clef!=='gf'&&!staff.hand,choice=staff.clef==='perc'||fixed?[staff.clef]:staff.hand?['g','f']:[...(mayRead[part.inst]&&mayRead[part.inst].includes(staff.clef)?mayRead[part.inst]:staff.clef)];
 const out=Array(piece.bars+2).fill(staff.clef);if(choice.length<2)return out;
 const cost=Array.from({length:piece.bars+2},()=>choice.map(()=>0));
 for(const n of staff.notes){const s=Math.round((n.midi+staff.shift.semi)*7/12)-7,b=barOf(piece,n.at),w=.5+Math.min(4,n.dur/Q);choice.forEach((c,k)=>{const over=Math.max(clefBase[c]-1-s,s-clefBase[c]-9,0);cost[b][k]+=(over>3?(over-3)*1.4+over:over)*w*.5+(c===staff.clef?0:.7*w)})}
 let best=choice.map((c,k)=>({v:cost[1][k]+(c===staff.clef?0:3),path:[k]}));
 for(let b=2;b<=piece.bars;b++)best=choice.map((_,k)=>{let v=Infinity,from=0;best.forEach((q,j)=>{const x=q.v+(j===k?0:16);if(x<v){v=x;from=j}});return {v:v+cost[b][k],back:best[from],k}});
 let at=best.reduce((a,b)=>b.v<a.v?b:a);const seq=[];while(at.back){seq.push(at.k);at=at.back}seq.push(at.path[0]);seq.reverse().forEach((k,i)=>out[i+1]=choice[k]);out[0]=out[1];return out;
}

// ---- Note values as a player expects them -----------------------------------------
/** Beats of a bar: where a beat starts, and the points a syncopation must not hide. */
export function meterPlan(meter,size){
 const [n,d]=meter.split('/').map(Number),unit=4*Q/d,beats=[0],strong=[];
 if(d>=8&&n%3===0){for(let t=unit*3;t<size;t+=unit*3)beats.push(t);return {compound:n>3,beats:n===3?[0]:beats,strong,unit,beat:unit*3}}
 if(d>=8&&n>4){let left=n,t=0;for(const g of n===7?[2,2,3]:[]){t+=g*unit;left-=g;if(left>0)beats.push(t)}while(left>0){const g=left===4||left===2?2:3;t+=g*unit;left-=g;if(left>0)beats.push(t)}return {odd:true,beats,strong:beats.slice(1),unit,beat:unit*2}}
 const beat=d===2?2*Q:d>=8?2*unit:unit;for(let t=beat;t<size;t+=beat)beats.push(t);
 if(n===4||n===8)strong.push(size/2);else if(n>4)strong.push((n===7?4:3)*unit);else if(d===2&&n===3)strong.push(size/3,size*2/3);
 return {beats,strong,unit,beat};
}
const plain=[];for(const v of printedValues)for(const dots of [0,1,2,3,4])plain.push([4*Q/v*(2-2**-dots),v,dots]);plain.push([8*Q,.5,0],[12*Q,.5,1]);plain.sort((a,b)=>b[0]-a[0]);
const single=(t,two=false)=>plain.find(p=>p[0]===t&&(two||p[2]<2));
// The grid of everything without a tuplet: a whole note in 16384 parts, as a 1024th with
// four dots needs.
const grid=Q/4096;
function chop(len){const out=[];let left=len;while(left>0){const p=plain.find(p=>p[0]<=left&&p[2]<2);if(!p)return evenValues(len);out.push(p);left-=p[0]}return out}
// Cut one plain span so that the beats stay visible. at is counted from the bar line.
function divide(at,len,plan,rest,size,out){
 const z=at+len,push=(a,l)=>{for(const p of chop(l)??unwritable()){out.push({at:a,ticks:p[0],value:p[1],dots:p[2]});a+=p[0]}};
 if(!len)return;if(rest&&at===0&&len===size){out.push({at,ticks:len,value:1,dots:0,whole:true});return}
 const {beats,strong,beat,compound,odd}=plan,start=beats.findLast(b=>b<=at),end=beats.find(b=>b>start)??size,cut=t=>{
   // A cut that leaves less than a 1024th on one side is not made.
   if(!chop(t-at)||!chop(z-t))return push(at,len);divide(at,t-at,plan,rest,size,out);divide(t,z-t,plan,rest,size,out)};
 if(z<=end){ // inside one beat
   if(compound||beats.length===1&&plan.unit<Q){const u=plan.unit,o=(at-start)%u;if(o&&z>at-o+u)return cut(at-o+u);if(o===0&&rest&&len===2*u&&at!==start)return cut(at+u)}
   else{const half=beat/2,m=start+half;if(at>start&&at<m&&z>m&&!(at===start+half/2&&(len===half||!rest&&z===end)))return cut(m)}
   const p=single(len,!rest);if(p){if(rest&&!compound&&p[2]&&at===start&&len!==beat*.75&&len!==beat)return push(at,len);out.push({at,ticks:len,value:p[1],dots:p[2]});return}
   for(let g=beat/2;g>=Q/256;g/=2){const t=start+(Math.floor((at-start)/g)+1)*g;if(t<z)return cut(t)}
   return push(at,len);
 }
 const inner=strong.find(s=>s>at&&s<z);
 if(at===start){
   const p=single(len,false);
   if(rest){if(inner!==undefined)return cut(inner);if(!compound&&!odd&&p&&!p[2]&&(size===4*beat?(at%(2*beat))===0:at===0&&size===2*beat))return out.push({at,ticks:len,value:p[1],dots:p[2]});if(compound&&len===2*beat&&at%(2*beat)===0&&p)return out.push({at,ticks:len,value:p[1],dots:p[2]});return cut(end)}
   const free=inner===undefined||at===0&&(size===4*beat||len===size)||size===4*beat&&!compound&&(len===2*beat||len===3*beat)&&at===beat;
   if(p&&free&&(!compound||len%beat===0)&&!(odd&&len!==size))return out.push({at,ticks:len,value:p[1],dots:p[2]});
   if(inner!==undefined)return cut(inner);
   const whole=beats.findLast(b=>b<z&&b>at);return cut(whole);
 }
 // Off the beat: only the common syncopations keep one head across a beat.
 if(!rest&&!compound&&!odd&&at===start+beat/2&&inner===undefined){if(len===beat||len===beat*1.5)return out.push({at,ticks:len,value:single(len)[1],dots:single(len)[2]});}
 if(!rest&&!compound&&!odd&&at===start+beat/2&&len===beat&&strong.length&&size!==4*beat)return out.push({at,ticks:len,value:single(len)[1],dots:0});
 return cut(end);
}
const unwritable=()=>{throw Error('unwritable')};
const ratios={3:2,5:4,6:4,7:4,9:8};
function tupletSpans(edges,size,plan){
 // edges: every point where something starts or stops. The smallest square that
 // explains the points off the grid becomes the bracket.
 const off=edges.filter(t=>t%grid),spans=[];if(!off.length)return spans;const has=new Set(edges);
 const sizes=[...new Set([Q,Q/2,...(plan.compound?[1.5*Q,3*Q]:[]),2*Q,4*Q,Q/4])].filter(s=>s<=size);
 // Values below the 64ths of a tuplet, or a group that starts off its own beat: the
 // smallest bracket between two moments that are played, if all in it can be written.
 const fine=t=>{const a=Math.floor(t/Q)*Q;return edges.some((e,i)=>i&&e>a&&edges[i-1]<a+Q&&e-edges[i-1]<Q/28)},small=[...new Set([...sizes,Q/8,Q/16,Q/32,Q/64,Q/128])].sort((a,b)=>a-b),firm=edges.filter(t=>t%grid===0);
 const holds=(a,s,loose)=>{ // which tuplet a bracket from a would be, if everything in it can be written
   if(a<0||a+s>size||spans.some(x=>x.at<a+s&&x.at+x.size>a))return 0;const f=fits(a,s,4096);if(!f)return 0;
   // A bracket may open inside a rest or a held note, but what is left outside must have a value.
   // What it is cut from must end on the grid too, or belong to the bracket next to it.
   for(const p of [a,a+s])if(!has.has(p)){const o=p===a?edges.findLast(e=>e<p):edges.find(e=>e>p);if(o%grid===0?!chop(Math.abs(p-o)):!loose&&!spans.some(x=>o>=x.at&&o<=x.at+x.size))return 0}
   const up=s%(1.5*Q)===0&&s%Q?({3:3,5:6,7:6,9:6})[f.n]:ratios[f.n],inside=[a,...edges.filter(e=>e>a&&e<a+s),a+s];return inside.every((e,i)=>!i||chop((e-inside[i-1])*f.n/up))?f.n:0};
 const closest=t=>{
   const ways=[s=>firm.filter(a=>a<t&&a+s>t&&has.has(a+s)).reverse(),s=>[Math.floor(t/s)*s],s=>{const g=Math.min(s,Q/16),out=[];for(let a=Math.floor(t/g)*g;a>t-s;a-=g)out.push(a);return out},s=>{const out=[];for(let a=Math.floor(t*64/Q)*Q/64;a>t-s;a-=Q/64)out.push(a);return out},s=>{const out=[];if(s<=Q/4)for(let a=Math.floor(t*256/Q)*Q/256;a>t-s;a-=Q/256)out.push(a);return out}];
   for(const loose of [false,true])for(const way of ways)for(const s of small)for(const a of way(s)){const n=holds(a,s,loose);if(n)return {at:a,size:s,n}}return null};
 const fits=(a,s,most=8)=>{for(const n of [3,5,7,9])for(let j=1;j<=most;j*=2){const u=s/n/j;if(onTick(u)&&edges.every(t=>t<=a||t>=a+s||(t-a)%u===0))return {n,j}}return null};
 for(const t of off){
   if(spans.some(s=>t>s.at&&t<s.at+s.size))continue;
   let hit=fine(t)?closest(t):null;
   if(!hit)for(const pass of [0,1]){for(const s of sizes){const a=Math.floor(t/s)*s,z=a+s;if(z>size||spans.some(x=>x.at<z&&x.at+x.size>a))continue;if(!pass&&(!has.has(a)||!has.has(z)))continue;const f=fits(a,s);if(!f)continue;
       // A half that has nothing odd in it stays plain.
       const m=a+s/2,odd=(p,q)=>edges.some(t=>t>p&&t<q&&t%grid);if(has.has(m)&&s>Q/4&&(!odd(a,m)||!odd(m,z))&&fits(t<m?a:m,s/2))continue;
       hit={at:a,size:s,n:f.n};break}
     if(hit)break}
   hit??=closest(t);if(!hit)return null;spans.push(hit);
 }
 for(const s of spans){
   const compound=s.size%(1.5*Q)===0&&s.size<6*Q&&s.size!==3*Q||plan.compound&&s.size===3*Q,inside=edges.filter(t=>t>=s.at&&t<=s.at+s.size),steps=inside.slice(1).map((t,i)=>t-inside[i]);
   if(s.n===3&&steps.length>=5&&Math.max(...steps)<=s.size/6)s.n=6;
   s.normal=compound?({3:3,5:6,7:6,9:6})[s.n]??3:ratios[s.n];s.unit=s.size/s.normal;
 }
 return spans.sort((a,b)=>a.at-b.at);
}
/** One voice in one bar as written values. Notes and rests, tuplets marked. */
export function values(piece,lane,bar){
 const a=piece.starts[bar],size=piece.starts[bar+1]-a,here=lane.filter(n=>n.at<a+size&&n.at+n.dur>a),plan=meterPlan(meterAt(piece,bar).meter,size);
 const edges=[...new Set([0,size,...here.flatMap(n=>[Math.max(0,n.at-a),Math.min(size,n.at+n.dur-a)])])].sort((x,y)=>x-y),events=edges.slice(0,-1).map((t,i)=>({at:t,len:edges[i+1]-t,notes:here.filter(n=>n.at-a<=t&&n.at+n.dur-a>t)}));
 const spans=tupletSpans(edges,size,plan),out=[],wrong=()=>Error(((id=>piece.parts.find(p=>p.id===id)?.name)(here[0]?.id?.split('.')[0])??'')+' 第'+bar+'小節に、譜面で書けない長さがあります。音の始まりか長さを、'+shortest+'分音符までの音価か 3・5・7・9連符にそろえてください');if(!spans)throw wrong();
 try{for(const e of events){
   const made=[];let t=e.at;const z=e.at+e.len;
   while(t<z){
     const s=spans.find(s=>s.at<=t&&s.at+s.size>t);
     if(!s){const stop=Math.min(z,spans.find(s=>s.at>t)?.at??size);divide(t,stop-t,plan,!e.notes.length,size,made);t=stop;continue}
     const stop=Math.min(z,s.at+s.size),L=(stop-t)*s.n/s.normal,o=(t-s.at)*s.n/s.normal,inner=[];
     // Inside a bracket the written lengths are plain again.
     const p=single(L);if(p&&(!o||o%L===0||L%s.unit===0||p[2]))inner.push({at:t,ticks:stop-t,value:p[1],dots:p[2]});else{let u=t;for(const p of chop(L)??[]){const w=p[0]*s.normal/s.n;inner.push({at:u,ticks:w,value:p[1],dots:p[2]});u+=w}if(!inner.length)unwritable()}
     for(const i of inner)i.tuplet=s;made.push(...inner);t=stop;
   }
   for(const [i,m] of made.entries())out.push({...m,at:m.at+a,notes:e.notes,first:!!e.notes.length&&!i&&e.notes[0].at===e.at+a,tied:!!e.notes.length&&m.at+a+m.ticks<e.notes[0].at+e.notes[0].dur,rest:!e.notes.length});
 }}catch(e){throw e.message==='unwritable'?wrong():e}
 return out;
}
/** Which values share a beam: lists of indices into `values`. */
export function beamGroups(piece,list,bar){
 const a=piece.starts[bar],size=piece.starts[bar+1]-a,m=meterAt(piece,bar).meter,plan=meterPlan(m,size),out=[];let now=null;
 const beatOf=t=>plan.beats.findLastIndex(b=>b<=t-a);
 // Eighths alone may share a wider beam: half a bar of 4/4, a whole bar of 3/4 or 3/8.
 const wide=t=>{const i=beatOf(t);if(plan.compound||plan.odd||plan.beat!==Q)return i;const g=m==='4/4'?2:m==='3/4'?3:1,k=Math.floor(i/g)*g,from=a+k*Q,to=from+g*Q,in_=list.filter(s=>s.at>=from&&s.at<to);return in_.every(s=>s.value===8&&!s.dots&&!s.tuplet&&!s.rest)&&in_.length===2*g?'w'+k:i};
 list.forEach((s,i)=>{
   const key=s.tuplet?'t'+s.tuplet.at+'/'+(s.tuplet.size>Q?beatOf(s.at):0):wide(s.at);
   if(s.value<8||s.rest){now=null;return}
   if(now&&now.key===key&&now.end===s.at){now.list.push(i);now.end=s.at+s.ticks}else out.push(now={key,end:s.at+s.ticks,list:[i]});
 });
 return out.filter(g=>g.list.length>1).map(g=>g.list);
}

// ---- Marks ------------------------------------------------------------------------
const names=[['fff',.945],['ff',.82],['f',.675],['mf',.53],['mp',.39],['p',.25],['pp',.13],['ppp',-1]],exact={ppp:.08,pp:.18,p:.32,mp:.46,mf:.6,f:.75,ff:.89,fff:1};
export const loudName=v=>names.find(([,x])=>v>=x)[0];
/** Signs and hairpins for a loudness curve: few, and only where the player plays. */
export function dynamicMarks(piece,part){
 const d=part.dynamics,level=dynamicsOf(part),notes=[...part.notes].sort((a,b)=>a.at-b.at),out=[];if(!notes.length)return out;
 const points=[];for(const x of d){if(x.ramp){if(points.length&&points.at(-1).at===x.at)points.at(-1).ramp=true;else points.push({at:x.at,level:level(x.at),ramp:true})}else if(points.at(-1)?.at===x.at)points[points.length-1]={at:x.at,level:x.level};else points.push({at:x.at,level:x.level})}
 if(!points.length||points[0].at>notes[0].at)points.unshift({at:notes[0].at,level:level(notes[0].at)});
 // A ramp says where it goes, whatever small steps the curve was drawn in.
 const named=p=>Math.abs(exact[loudName(p.level)]-p.level)<.004,runs=[];
 for(let i=0;i<points.length;i++){
   const p=points[i];if(!p.ramp||!points[i+1]){runs.push({at:p.at,level:p.level});continue}
   let j=i+1;const way=Math.sign(points[j].level-p.level);
   while(points[j].ramp&&points[j+1]&&Math.sign(points[j+1].level-points[j].level)===way&&!(named(points[j])&&points[j].at-p.at>=2*Q))j++;
   runs.push({at:p.at,level:p.level,to:points[j],way:Math.abs(points[j].level-p.level)<.06?0:way});i=j-1;
 }
 const sounding=(a,z)=>notes.some(n=>n.at<z&&n.at+n.dur>a),onset=t=>notes.find(n=>n.at>=t)?.at;
 let shown=null;const ends=notes.map(n=>n.at+n.dur).sort((a,b)=>a-b);
 for(const [i,r] of runs.entries()){
   const until=runs[i+1]?.at??piece.end;let at=r.at;
   if(!sounding(at,at+1)){const t=onset(at);if(t===undefined||t>=until)continue;at=t}
   const name=loudName(at===r.at?r.level:level(at)),before=ends.findLast(e=>e<=at)??0,rested=!sounding(at-1,at)&&piece.starts[barOf(piece,at)]-before>=(piece.starts[2]-piece.starts[1])*3.5;
   if(name!==shown||rested)out.push({at,sign:name});shown=name;
   if(r.way&&r.to.at-at>=Q*.75&&sounding(at,r.to.at)){const last=ends.findLast(e=>e<=r.to.at),stop=sounding(r.to.at-1,r.to.at)?r.to.at:Math.max(at+Q,last??r.to.at);out.push({at,to:Math.min(stop,r.to.at),way:r.way});shown=runs[i+1]?.at===r.to.at?shown:loudName(r.to.level)}
 }
 // After a long silence the player is reminded where they are.
 for(const [i,n] of notes.entries()){const prev=i?Math.max(...notes.slice(Math.max(0,i-12),i).map(m=>m.at+m.dur)):0;if(i&&n.at-prev>=(piece.starts[2]-piece.starts[1])*4&&!out.some(m=>m.sign&&m.at===n.at))out.push({at:n.at,sign:loudName(level(n.at))})}
 for(const n of notes)if(n.swell&&n.dur>=Q&&!out.some(m=>m.way&&m.at<n.at+n.dur&&m.to>n.at)){if(n.swell===2)out.push({at:n.at,to:n.at+n.dur/2,way:1,small:true},{at:n.at+n.dur/2,to:n.at+n.dur,way:-1,small:true});else out.push({at:n.at,to:n.at+n.dur,way:n.swell,small:true})}
 const seen=new Set();return out.filter(m=>{const k=m.at+(m.sign?'s':'w');if(seen.has(k))return false;seen.add(k);return true}).sort((a,b)=>a.at-b.at);
}
/** Slurs as [first onset, last onset]. Written ones win; else legato is joined. */
export function slursOf(piece,lane,how='auto'){
 if(how==='none')return [];
 const chords=[...Map.groupBy(lane,n=>n.at).values()].map(g=>({at:g[0].at,end:g[0].at+g[0].dur,n:g[0],top:Math.max(...g.map(n=>n.midi)),size:g.length})).sort((a,b)=>a.at-b.at),out=[];
 const marked=chords.some(c=>c.n.slur),run=(list)=>{if(list.length>1)out.push([list[0].at,list.at(-1).at])};
 if(marked||how==='marked'){let now=[];for(const [i,c] of chords.entries()){now.push(c);if(!c.n.slur||chords[i+1]?.at!==c.end){run(now);now=[]}}return out}
 let now=[];
 for(const [i,c] of chords.entries()){
   const prev=chords[i-1],bar=barOf(piece,c.at),first=now[0]&&barOf(piece,now[0].at);
   // One slur is one breath or bow: it ends at a rest, a repeated note or a bar line after two bars.
   const goes=prev&&c.n.art==='leg'&&prev.end===c.at&&prev.top!==c.top&&!c.n.accent&&!c.n.short&&(prev.n.art==='leg'||now.length===1)&&!(bar-first>=2&&c.at===piece.starts[bar]);
   if(!goes){run(now);now=[]}now.push(c);
 }
 run(now);return out;
}
const spoken={w2:'1/2',w4:'1/4',w8:'1/8',w8t:'1/8T',w16:'1/16',pizz:'pizz.',mute:'con sord.',harmon:'Harmon mute',nv:'non vib.',bow:'arco'},ends={pizz:'arco',mute:'senza sord.',harmon:'senza sord.',nv:'vib.',bow:'mallets'},electronic=new Set(['w2','w4','w8','w8t','w16','yoi','wah','eh','open','square','tri','pad','gate','pump','bright','slow','rock','bend','pop']);
const isBass=p=>['ebass','eslap'].includes(p.inst);
/** A dead note on a bass is a cross. */
export const crossed=(part,n)=>n.stroke?crossHead.has(n.stroke):n.art==='mute'&&isBass(part);
/** Words above the staff where the way of playing changes. */
export function playingWords(part){
 const out=[];let now=null;const guitar=instruments[part.inst].family==='エレキ・ギター',brass=instruments[part.inst].family==='金管';
 for(const n of [...part.notes].sort((a,b)=>a.at-b.at)){
   if(guitar&&['pop','bend','mute'].includes(n.art)){
     // On the electric strings these belong to single notes, and need no way back.
     const bass=isBass(part);if(n.art==='mute'&&bass)continue;if(n.art==='mute'&&now==='pm')continue;out.push({at:n.at,text:{pop:'P',bend:'bend',mute:'P.M.'}[n.art]});now=n.art==='mute'?'pm':now;continue}
   if(now==='pm'){now=null;out.push({at:n.at,text:'ord.'});continue}
   const k=spoken[n.art]||electronic.has(n.art)?n.art:null;if(k===now||out.at(-1)?.at===n.at)continue;
   const w=k?spoken[k]??articulations[k]:ends[now]??'通常の音';out.push({at:n.at,text:brass&&k==='mute'?'with mute':brass&&!k&&['mute','harmon'].includes(now)?'open':w});now=k;
 }
 return out;
}
/** Rehearsal marks come from the sections of the piece. */
export function rehearsal(piece,how='letters'){
 if(how==='none')return [];
 let k=0;return piece.sections.filter(s=>s.from<=piece.bars).sort((a,b)=>a.from-b.from).map(s=>{
   if(how==='names')return {bar:s.from,text:s.name};if(how==='bars')return {bar:s.from,text:String(s.from)};
   if(/^[A-Z]{1,2}\d?$/.test(s.name)){k=Math.max(k,s.name.length===1?s.name.charCodeAt(0)-64:k);return {bar:s.from,text:s.name}}
   if(s.from===1)return null;const n=k++;return {bar:s.from,text:n<26?String.fromCharCode(65+n):String.fromCharCode(64+Math.floor(n/26))+String.fromCharCode(65+n%26)}}).filter(Boolean);
}
/** Tempo as it is printed: a number or words, and rit./accel. with where it ends. */
export function tempoMarks(piece){
 const out=[];let now=null;for(const t of [...piece.tempos].sort((p,q)=>p.bar-q.bar)){if(t.bar>piece.bars)continue;if(t.from!==now||t.text)out.push({bar:t.bar,bpm:t.from!==now?t.from:null,text:t.text});now=t.from;if(t.ramp&&t.to!==t.from){out.push({bar:t.bar,end:t.end,way:t.to<t.from?'rit.':'accel.'});now=null;const n=t.end+1;if(n<=piece.bars&&!piece.tempos.some(q=>q.bar===n))out.push({bar:n,bpm:t.to})}}return out;
 }
/** Bars where a line of rests must not be joined. */
export const markedBars=piece=>new Set([...piece.sections.map(s=>s.from),...piece.meters.map(m=>m.bar),...piece.keys.map(k=>k.bar),...piece.tempos.flatMap(t=>t.ramp?[t.bar,t.end+1]:[t.bar])]);
export const barsWithNotes=(piece,notes)=>{const full=new Set();for(const n of notes)for(let b=barOf(piece,n.at);b<=piece.bars&&piece.starts[b]<n.at+n.dur;b++)full.add(b);return full};
