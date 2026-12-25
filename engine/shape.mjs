// Edits that shape a performance. Everything transform does, and more; and the
// remedies of the audit, each applied to the very place it named.
import {instruments} from './library.mjs';
import {inspect,looks} from './inspect.mjs';
import {phrasesOf,settings} from './express.mjs';
import {Q,barOf,clock,diatonic,dynamicsOf,keyAt,levels,parse,placeAt,settle,tick} from './notation.mjs';
import {choose,operations,transform} from './piece.mjs';
const fail=m=>{throw Error(m)},clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export const shapes={
 direct:'演奏の指示を行で足す。text に play・lead・phrase・flow・bus・sound の行',
 curve:'強弱の曲線に重ねる。points [[小節,値]…]（なめらかに結ぶ）、how は add（既定、-50〜50）multiply（0〜3）replace clamp（[小節,下,上]）',
 repeat:'伸ばす音を同じ音の連打にする。value 音価の拍数（0.25 は16分）、grow:true で強めていく',
 gliss:'選んだ各音へ、前の音から滑り込む。steps:true で調の音階、false で半音。value 1音の拍数（0.125）',
 voicing:'和音の置き方。how は open（上から2番目を1オクターブ下げる）close（詰める）up down（転回）',
 cut:'場所 at（5.5 など）で、選んだパートの音を切りそろえる。衝撃音の前の空白に。gap 空ける拍数',
 breath:'吹き続ける所に息継ぎを作る。短くするのは、フレーズの切れ目か長い音の終わりだけ',
 fix:'inspect の指摘を id で直す'
};
/** What an operation takes, for the reply to a call that was not right. */
export const spec=op=>shapes[op]??operations[op]??null;
/** Monotone cubic through the points: it never overshoots them (Fritsch–Carlson). */
export function smoothCurve(points){
 const p=[...points].sort((a,b)=>a[0]-b[0]),n=p.length;if(n===1)return()=>p[0][1];const d=[],m=[];for(let i=0;i<n-1;i++)d.push((p[i+1][1]-p[i][1])/Math.max(1e-9,p[i+1][0]-p[i][0]));
 m[0]=d[0];m[n-1]=d[n-2];for(let i=1;i<n-1;i++)m[i]=d[i-1]*d[i]<=0?0:(d[i-1]+d[i])/2;
 for(let i=0;i<n-1;i++)if(!d[i])m[i]=m[i+1]=0;else{const a=m[i]/d[i],b=m[i+1]/d[i],s=a*a+b*b;if(s>9){const t=3/Math.sqrt(s);m[i]=t*a*d[i];m[i+1]=t*b*d[i]}}
 return x=>{if(x<=p[0][0])return p[0][1];if(x>=p[n-1][0])return p[n-1][1];const i=p.findLastIndex(q=>q[0]<=x),h=p[i+1][0]-p[i][0],t=(x-p[i][0])/h;return (1+2*t)*(1-t)**2*p[i][1]+t*(1-t)**2*h*m[i]+t*t*(3-2*t)*p[i+1][1]+t*t*(t-1)*h*m[i+1]};
}
const inRange=(part,m)=>{const [lo,hi]=instruments[part.inst].range;return m>=lo&&m<=hi};
/** Returns the next piece, how many notes or marks changed and, for a fix, what it did. */
export function shape(source,{op,select={},sound,...x}){
 if(op==='fix'){
   const f=inspect(source,{sound}).find(f=>f.id===x.id);if(!f)fail('その指摘は今の版にありません。inspect で読み直してください');if(!f.fix)fail('この指摘に決まった直し方はありません。'+(f.note??'write か shape で直してください'));
   const k=f.fix,did=JSON.stringify(k);if(k.text)return {piece:parse(k.text,source),changed:1,did:k.text};if(k.breath)return {...shape(source,{op:'breath',select:{parts:[k.breath]}}),did:'息継ぎ '+k.breath+' '+k.bars};
   if(k.mix){const p=structuredClone(source),m=p.mix[k.mix]??={};if(k.gain)m.gain=clamp((m.gain??0)+k.gain,-60,24);if(k.width!=null)m.width=k.width;return {piece:settle(p),changed:1,did:'mix '+k.mix+' '+Object.entries(m).map(e=>e.join('=')).join(' ')}}
   if(k.master){const p=structuredClone(source);p.master[k.master]=k.value;return {piece:settle(p),changed:1,did}}
   const {args,...rest}=k;return {...shape(source,{...rest,...args}),did};
 }
 if(Object.hasOwn(operations,op))return transform(source,{op,select,...x});if(!Object.hasOwn(shapes,op))fail('op は '+[...Object.keys(shapes),...Object.keys(operations)].join(' ')+' のどれかです');
 if(op==='direct'){if(typeof x.text!=='string'||!x.text.trim())fail(shapes.direct);const bad=x.text.split(/\r?\n/).map(l=>l.trim()).find(l=>l&&!/^(sound|play|lead|phrase|flow|bus|drop (play|lead|phrase|flow|bus))\b/.test(l));if(bad)fail('direct に書けるのは sound・play・lead・phrase・flow・bus と、その drop です　'+bad);return {piece:parse(x.text,source),changed:x.text.trim().split('\n').length}}
 const piece=structuredClone(source),from=select.from??1,to=select.to??piece.bars,a=piece.starts[from],z=piece.starts[to+1];let changed=0;
 if(op==='curve'){
   const how=x.how??'add';if(!['add','multiply','replace','clamp'].includes(how)||!Array.isArray(x.points)||!x.points.length)fail(shapes.curve);
   const at=b=>typeof b==='number'&&b>=from&&b<=to+1?Math.min(z,b>=piece.bars+1?piece.end:placeAt(piece,b)):fail('points の小節は '+from+'〜'+(to+1)+' です'),num=(v,lo,hi)=>typeof v==='string'&&levels[v]!=null?levels[v]*100:Number.isFinite(v)&&v>=lo&&v<=hi?v:fail('値は '+lo+'〜'+hi+' です');
   const lim={add:[-50,50],multiply:[0,3],replace:[0,100],clamp:[0,100]}[how],f=smoothCurve(x.points.map(p=>[at(p[0]),num(p[1],...lim)])),g=how==='clamp'?smoothCurve(x.points.map(p=>[at(p[0]),num(p[2]??100,...lim)])):null;
   for(const {part} of choose(piece,select).filter(c=>select.parts||c.part.notes.some(n=>n.at<z&&n.at+n.dur>a))){
     const level=dynamicsOf(part),old=l=>Math.round(clamp(l,.02,1)*100)/100,value=t=>{const l=level(t)*100,v=f(t);return old((how==='add'?l+v:how==='multiply'?l*v:how==='replace'?v:clamp(l,v,g(t)))/100)};
     // Marks every beat, thinned to those a straight line would miss.
     const marks=[];for(let t=a;t<z;t+=Q/2)marks.push([t,value(t)]);marks.push([z-1,value(z-1)]);const keep=[marks[0]];for(let i=1;i<marks.length;i++){const s=keep.at(-1);let k=i;while(k+1<marks.length&&marks.slice(marks.indexOf(s)+1,k+1).every(m=>Math.abs(m[1]-(s[1]+(marks[k+1][1]-s[1])*(m[0]-s[0])/(marks[k+1][0]-s[0])))<.012))k++;keep.push(marks[k]);i=k}
     const end=level(z),later=part.notes.some(n=>n.at>=z),rest=part.dynamics.filter(d=>d.at<a||d.at>=z);if(later&&!rest.some(d=>d.at===z&&!d.ramp))rest.push({at:z,level:old(end)});
     const last=keep.at(-1);last[0]=Math.max(keep.at(-2)?.[0]??a,Math.floor((last[0])/(Q/4))*(Q/4));const uniq=keep.filter((m,i)=>!i||m[0]>keep[i-1][0]);
     part.dynamics=[...rest,...uniq.flatMap((m,i)=>i<uniq.length-1&&uniq[i+1][1]!==m[1]?[{at:m[0],level:m[1]},{at:m[0],ramp:true}]:[{at:m[0],level:m[1]}])].sort((p,q)=>p.at-q.at||(p.ramp?1:0)-(q.ramp?1:0));changed+=uniq.length;
   }
 }else if(op==='repeat'){
   const v=tick((x.value??.25)*Q);if(!(v>=Q/256&&v<=Q))fail('value は 0.00390625（1024分）〜1 拍です');for(const {part,notes} of choose(piece,select)){const gone=new Set(notes);part.notes=[...part.notes.filter(n=>!gone.has(n)),...notes.flatMap(n=>{const k=Math.max(1,Math.floor(n.dur/v));if(k<2)return [n];changed++;return Array.from({length:k},(_,i)=>({...n,at:n.at+i*v,dur:i===k-1?n.dur-i*v:v,...(i?{accent:undefined}:{}),...(x.grow?{play:{...n.play,vel:Math.round(clamp(40+55*i/(k-1),1,100))}}:{})})).map(m=>{if(m.accent===undefined)delete m.accent;return m})})]}
 }else if(op==='gliss'){
   const v=tick((x.value??.125)*Q);if(!(v>=Q/256&&v<=Q))fail('value は 0.00390625（1024分）〜1 拍です');for(const {part,notes} of choose(piece,select)){const all=[...part.notes].sort((p,q)=>p.at-q.at);for(const n of notes){const o=all.filter(m=>m.at<n.at).at(-1);if(!o||Math.abs(o.midi-n.midi)<2)continue;const up=Math.sign(n.midi-o.midi),run=[];let m=o.midi;while(run.length<40){m=x.steps===false?m+up:diatonic(m,up,keyAt(piece,barOf(piece,n.at)));if(up>0?m>=n.midi:m<=n.midi)break;run.push(m)}
     const room=Math.min(run.length,Math.floor((n.at-o.at-Math.min(v,Q/16))/v));if(room<1)continue;const use=run.slice(-room);o.dur=Math.min(o.dur,n.at-room*v-o.at);use.forEach((k,i)=>part.notes.push({at:n.at-(room-i)*v,dur:v,midi:k,art:n.art,...(n.layer?{layer:n.layer}:{}),slur:true}));changed++}}
 }else if(op==='voicing'){
   if(!['open','close','up','down'].includes(x.how))fail(shapes.voicing);for(const {part,notes} of choose(piece,select))for(const g of Map.groupBy(notes,n=>n.at).values()){if(g.length<3)continue;const s=g.sort((p,q)=>p.midi-q.midi),move=(n,d)=>{if(inRange(part,n.midi+d)&&!g.some(m=>m!==n&&m.midi===n.midi+d)){n.midi+=d;changed++}};
     if(x.how==='open')move(s.at(-2),-12);else if(x.how==='up')move(s[0],12);else if(x.how==='down')move(s.at(-1),-12);else for(const n of s.slice(1))while(n.midi-s[0].midi>12&&inRange(part,n.midi-12)&&!g.some(m=>m!==n&&m.midi===n.midi-12)){n.midi-=12;changed++}}
 }else if(op==='cut'){
   const at=placeAt(piece,Number.isFinite(x.at)?x.at:fail(shapes.cut)),end=at-Math.round((x.gap??0)*Q);for(const {part} of choose(piece,{parts:select.parts}))for(const n of part.notes)if(n.at<end&&n.at+n.dur>end){n.dur=end-n.at;changed++}
 }else if(op==='breath'){
   const sec=clock(piece);for(const {part} of choose(piece,{parts:select.parts})){const def=instruments[part.inst];if(!['木管','金管'].includes(def.family))continue;const limit=def.family==='金管'?13:17,line=[...part.notes].sort((p,q)=>p.at-q.at),ends=new Set(phrasesOf(piece,part).map(p=>p.end));let start=0;
     for(let i=0;i<line.length;i++){const n=line[i],o=line[i-1];if(o&&sec(n.at)-sec(o.at+o.dur)>.12)start=i;
       if(sec(n.at+n.dur)-sec(line[start].at)>limit&&i>start){
         // Breathe after the best of the notes so far: a phrase end, then the longest.
         let best=start,w=-1;for(let k=start;k<i;k++){const s=(ends.has(line[k].at+line[k].dur)?2:0)+line[k].dur/Q*.4+(k-start)/(i-start)*1.5+(piece.starts.includes(line[k].at+line[k].dur)?.4:0);if(line[k].dur>=Q/2&&s>w){w=s;best=k}}
         const at=line[best].at+line[best].dur;for(const m of part.notes)if(m.at+m.dur===at&&m.dur>=Q/2){let cut=Q/4;while(sec(at)-sec(at-cut)<.14&&cut*2<m.dur)cut*=2;m.dur-=cut;delete m.slur;changed++}start=best+1}}}
 }
 if(!changed)fail('変わる音がありませんでした');return {piece:settle(piece),changed};
}
/** The same notes with no one playing them: the baseline to compare with. */
export function plain(piece){
 const p=structuredClone(piece);p.sound=2;p.play=[{from:1,to:p.bars,phrase:0,rubato:0,final:0,tension:0,contrast:0,meter:0,lead:0,spread:0,gap:0,tune:0,vibrato:0,vary:0}];delete p.flows;for(const q of p.parts){p.mix[q.id]={...p.mix[q.id],human:0};for(const n of q.notes)delete n.play}return p;
}
void looks;void settings;
