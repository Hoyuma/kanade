// Sheets of music for players and conductors. Takes a piece and the outlines of
// its fonts, and returns pages as plain drawing instructions in points. A PDF, a
// picture and a preview all come from the same instructions.
// Inside a system every length is in staff spaces, and y grows downwards from
// the top line of a staff.
import {instruments} from './library.mjs';
import {Q,barOf,clock,dynamicsOf,layersOf,meterAt} from './notation.mjs';
import {barsWithNotes,beamGroups,clefBase,clefsOf,crossed,dynamicMarks,inKey,isPercussion,keyFor,markedBars,pageNote,playingWords,readingOf,rehearsal,slursOf,stavesOf,strokeLine,tempoMarks,values} from './notate.mjs';
import {strokeNames} from './electro.mjs';
import {textRuns,textWidth} from './font.mjs';
export const papers={A4:[210,297],A3:[297,420],B4:[257,364],B5:[182,257]};
const mm=72/25.4,EPS=1e-6;
const hits={...strokeNames,bd:'大太鼓',bdroll:'大太鼓',crash:'合わせシンバル',swell:'吊りシンバル',sus:'吊りシンバル',gong:'銅鑼',sd:'小太鼓',tom:'トム',tomstick:'トム（棒）',anvil:'金床',tri:'トライアングル',tree:'ウィンドチャイム'};
// SMuFL code points in Bravura.
const M={clef:{g:0xe050,f:0xe062,c:0xe05c,t:0xe05c,perc:0xe069},clefAt:{g:3,f:1,c:2,t:1,perc:2},acc:{'-2':0xe264,'-1':0xe260,0:0xe261,1:0xe262,2:0xe263},rest:{.5:0xe4e2,1:0xe4e3,2:0xe4e4,4:0xe4e5,8:0xe4e6,16:0xe4e7,32:0xe4e8,64:0xe4e9,128:0xe4ea,256:0xe4eb,512:0xe4ec,1024:0xe4ed},flagUp:{8:0xe240,16:0xe242,32:0xe244,64:0xe246,128:0xe248,256:0xe24a,512:0xe24c,1024:0xe24e},flagDown:{8:0xe241,16:0xe243,32:0xe245,64:0xe247,128:0xe249,256:0xe24b,512:0xe24d,1024:0xe24f},loud:{p:0xe520,m:0xe521,f:0xe522},dot:0xe1e7,tremolo:0xe222,open:0xe26a,close:0xe26b,met:{2:0xeca3,4:0xeca5,8:0xeca7},metDot:0xecb7,
 staccato:[0xe4a2,0xe4a3],tenuto:[0xe4a4,0xe4a5],accent:[0xe4a0,0xe4a1],marcato:[0xe4ac,0xe4ad],braceTop:0xe003,braceBottom:0xe004};
const keyRows={1:[38,35,39,36,33,37,34],'-1':[34,37,33,36,32,35,31]},keyDrop={g:0,f:-14,c:-7,t:-9,perc:0};
const keyStep=(clef,sign,k)=>{let s=keyRows[sign][k]+keyDrop[clef];if(clef==='t'&&sign===1){s=[38,35,39,36,33,37,34][k]-9;if(s-22>8)s-=7}return s};
const levels={8:1,16:2,32:3,64:4,128:5,256:6,512:7,1024:8};

/** Where things already are, so that the next thing can stay clear. */
class Sky{
 constructor(w){this.n=Math.ceil(w*4)+8;this.up=new Float32Array(this.n).fill(0);this.down=new Float32Array(this.n).fill(4)}
 span(a,z){return [Math.max(0,Math.min(this.n-1,Math.floor(a*4)+2)),Math.max(0,Math.min(this.n-1,Math.ceil(z*4)+1))]}
 add(a,z,top,bottom){const [i,j]=this.span(a,z);for(let k=i;k<=j;k++){if(top<this.up[k])this.up[k]=top;if(bottom>this.down[k])this.down[k]=bottom}}
 top(a,z){const [i,j]=this.span(a,z);let v=Infinity;for(let k=i;k<=j;k++)v=Math.min(v,this.up[k]);return v}
 bottom(a,z){const [i,j]=this.span(a,z);let v=-Infinity;for(let k=i;k<=j;k++)v=Math.max(v,this.down[k]);return v}
}

export function paper(piece,options,fonts){
 const o={what:'score',size:null,wide:false,pitch:'written',staff:null,marks:'letters',numbers:'system',cues:false,cueRest:8,slurs:'auto',hide:true,start:'right',...options},music=fonts.music,isPart=o.what==='part',said=[];
 const chosen=piece.parts.filter(p=>isPart?p.id===o.part:!o.parts||o.parts.includes(p.id));if(!chosen.length)throw Error('書き出すパートがありません');
 const size=papers[o.size??(isPart?'A4':chosen.length>22?'A3':'A4')];if(!size)throw Error('用紙は '+Object.keys(papers).join(' ')+' です');
 const PW=(o.wide?size[1]:size[0])*mm,PH=(o.wide?size[0]:size[1])*mm,margin=(isPart?12:size[0]>250?13:11)*mm;
 const box=u=>{const g=music.gid(u);return music.box(g).map(v=>v/250)},wide=u=>music.advance(music.gid(u))/250,tw=(t,s,style='regular')=>textWidth(fonts[style],t,s);
 // ---- What is on each staff in each bar -----------------------------------------
 const marks=new Map(rehearsal(piece,o.marks).map(m=>[m.bar,m.text])),sec=clock(piece),mode=o.pitch==='concert'?'concert':'written';
 const staves=chosen.flatMap(part=>stavesOf(part,mode).map((s,i,all)=>({...s,i,all:all.length,part})));
 const cueAt=new Map();
 for(const st of staves){
   st.perc=st.clef==='perc';st.clefs=clefsOf(piece,st);st.lanes=layersOf({id:st.part.id,notes:st.notes});st.full=barsWithNotes(piece,st.notes);st.keys=[];for(let b=1;b<=piece.bars;b++)st.keys[b]=st.perc?0:keyFor(piece,b,st.shift.semi);
   st.bars=[];st.last=new Map();
 }
 const partFull=new Map(chosen.map(p=>[p.id,barsWithNotes(piece,p.notes)]));
 if(isPart&&o.cues)findCues();
 function element(st,v,k,scale=1,shift=st.shift,b){
   const base=clefBase[st.clefs[b]],e={...v,voice:k,scale,dx:0,base};
   if(v.rest)return e;
   e.heads=v.notes.map(n=>{const p=pageNote(piece,n,shift,st.keys[b]);return {...p,step:p.step+(st.octave??0),n,y:4-(p.step+(st.octave??0)-base)/2,cross:crossed(st.part,n)}}).sort((a,b)=>a.step-b.step);
   if(st.perc)e.heads=e.heads.filter((h,i)=>!i||h.step!==e.heads[i-1].step||h.cross!==e.heads[i-1].cross);
   e.trem=v.notes.some(n=>['trem','roll'].includes(n.art)||['bdroll','swell'].includes(n.stroke));
   return e;
 }
 function build(st,b){
   const cue=cueAt.get(b),bar={voices:[],prev:b>1?st.bars[b-1]:null},active=st.lanes.map((lane,k)=>({lane,k})).filter(({lane})=>lane.some(n=>n.at<piece.starts[b+1]&&n.at+n.dur>piece.starts[b]));
   // On a drum set the higher line has its stems up, whichever was written first.
   if(st.perc&&active.length>1){const high=({lane})=>{const l=lane.filter(n=>n.at<piece.starts[b+1]&&n.at+n.dur>piece.starts[b]);return l.reduce((s,n)=>s+(strokeLine[n.stroke]??35),0)/l.length};active.sort((p,q)=>high(q)-high(p))}
   const make=(lane,k,scale,shift,up,oct=0)=>{
     st.octave=oct;const list=values(piece,lane,b).map(v=>element(st,v,k,scale,shift,b));st.octave=0;const beams=beamGroups(piece,list,b);
     const lean=l=>{const ys=l.flatMap(e=>e.rest?[]:e.heads.map(h=>h.y));const hi=2-Math.min(...ys),lo=Math.max(...ys)-2;return lo>hi+EPS};
     for(const e of list)if(!e.rest)e.up=up??lean([e]);
     for(const g of beams){const l=g.map(i=>list[i]),dir=up??lean(l);for(const e of l){e.up=dir;e.group=l}}
     return {k,list,scale,lane};
   };
   if(cue){bar.voices.push(make(cue.lane,0,.7,cue.shift,true,cue.octave));bar.cue=cue;bar.restDown=true}
   else for(const [i,{lane,k}] of active.entries())bar.voices.push(make(lane,k,1,st.shift,active.length>1?i%2===0:null));
   bar.multi=bar.voices.length>1;
   // Heads that touch their neighbour stand on the other side of the stem.
   const at=new Map();
   for(const [vi,v] of bar.voices.entries())for(const e of v.list){
     if(e.rest)continue;const w=headBox(e)[2]*e.scale;e.w=w;let last=null;const heads=e.up||e.value<=1?e.heads:[...e.heads].reverse();
     for(const h of heads){h.dx=last&&Math.abs(h.step-last.step)<=1&&!last.dx?(e.up||e.value<=1?w-.12:-w+.12):0;last=h}
     if(!at.has(e.at))at.set(e.at,[]);const there=at.get(e.at);
     if(there.length){const p=there[0],lo=p.heads[0].step,hi=e.heads.at(-1).step,same=lo===hi&&(p.value>=4)===(e.value>=4)&&p.dots===e.dots;if(!(hi<lo-1)&&!same)e.dx=(w+.12)*(vi>1?1.6:1)}
     there.push(e);
   }
   // Accidentals last to the end of the bar, for every voice on the staff.
   if(!st.perc){
     const state=new Map(),key=st.keys[b],before=bar.prev?.state,oldKey=st.keys[b-1];
     for(const t of [...at.keys()].sort((x,y)=>x-y)){
       const need=[];
       for(const e of at.get(t))for(const h of e.heads){
         if(e.scale<1&&!e.first&&e.notes[0].at<piece.starts[b]){state.set(h.step,h.acc);continue}
         const usual=inKey(key,h.letter),now=state.get(h.step)??usual;
         if(!e.first){if(e.at>piece.starts[b]||h.acc===usual){state.set(h.step,h.acc)}continue}
         if(h.acc!==now){need.push({h,e});state.set(h.step,h.acc)}
         else if(!state.has(h.step)&&before?.has(h.step)&&before.get(h.step)!==h.acc&&key===oldKey){need.push({h,e,careful:true});state.set(h.step,h.acc)}
       }
       if(!need.length)continue;
       const left=Math.min(...at.get(t).flatMap(e=>e.heads.map(h=>e.dx+h.dx)));need.sort((p,q)=>q.h.step-p.h.step);
       const order=[];for(let i=0,j=need.length-1;i<=j;i++,j--){order.push(need[i]);if(i<j)order.push(need[j])}
       const cols=[];
       for(const q of order){const bx=box(M.acc[q.h.acc]),k=q.e.scale,top=q.h.y-bx[3]*k,bottom=q.h.y-bx[1]*k,w=(bx[2]+(q.careful?1:0))*k;let c=0;while(cols[c]?.some(r=>top<r.bottom-.1&&bottom>r.top+.1))c++;(cols[c]??=[]).push({top,bottom,w,q})}
       let x=left-.22;for(const c of cols){const w=Math.max(...c.map(r=>r.w));for(const r of c)r.q.e.accs=[...r.q.e.accs??[],{h:r.q.h,x:x-r.w,careful:r.q.careful}];x-=w+.12}
       for(const e of at.get(t))e.accLeft=x;
     }
     bar.state=new Map([...state].filter(([s,a])=>a!==inKey(key,'CDEFGAB'[(s%7+7)%7])));
   }
   // How much room each moment needs on this staff.
   bar.room=new Map();const see=(t,l,r)=>{const q=bar.room.get(t);if(q){q[0]=Math.max(q[0],l);q[1]=Math.max(q[1],r)}else bar.room.set(t,[l,r])};
   for(const v of bar.voices)for(const e of v.list){
     if(e.rest){if(e.whole)continue;const bx=box(M.rest[e.value]);see(e.at,0,(bx[2]+e.dots*.55)*e.scale);continue}
     const right=e.dx+Math.max(...e.heads.map(h=>h.dx+e.w))+(e.dots?.25+e.dots*.55:0),flag=!e.group&&e.up&&e.value>=8?e.dx+e.w+.85*e.scale:0;see(e.at,-Math.min(e.accLeft??0,0,...e.heads.map(h=>h.dx+e.dx)),Math.max(right,flag));
   }
   return bar;
 }
 function headBox(e,h){return box(headCode(e,h??e.heads[0]))}
 function headCode(e,h){return h.cross?(e.value<=2?0xe0a7:0xe0a9):e.value<1?0xe0a0:e.value===1?0xe0a2:e.value===2?0xe0a3:0xe0a4}
 for(const st of staves)for(let b=1;b<=piece.bars;b++)st.bars[b]=build(st,b);

 // A few notes of a neighbour before an entry that follows a long rest.
 function findCues(){
   const me=chosen[0],full=partFull.get(me.id),st=staves[0];if(!full.size||staves.length>1||st.perc)return;let rest=0;
   for(let b=1;b<=piece.bars;b++){
     if(!full.has(b)){rest++;continue}
     if(rest>=o.cueRest){
       const from=Math.max(1,b-2),a=piece.starts[from],z=piece.starts[b];let best=null;
       for(const p of piece.parts){
         if(p.id===me.id||isPercussion(p)||instruments[p.inst].synth)continue;const lane=layersOf(p)[0]??[],near=lane.filter(n=>n.at>=a&&n.at<z);if(near.length<2||near.length>40)continue;
         const both=[from,b-1].every(k=>near.some(n=>n.at<piece.starts[k+1]&&n.at+n.dur>piece.starts[k])),top=[...Map.groupBy(near,n=>n.at).values()].map(g=>g.reduce((x,y)=>y.midi>x.midi?y:x));if(top.length<2||top.length>20)continue;const mean=top.reduce((s,n)=>s+n.midi,0)/top.length,move=new Set(top.map(n=>n.midi)).size;
         const mark=dynamicsOf(p)(a)*6+(both?3:0)+Math.min(move,6)*.6+(mean>58?1:0)-(p.inst===me.inst?4:0)-Math.abs(top.length-7)*.12-near.length/top.length*.8;if(!best||mark>best.mark)best={mark,part:p,mean,lane:top.map(n=>({...n,midi:n.midi,cue:n}))};
       }
       if(best){const semi=st.shift.semi,want=st.clef==='f'?50:st.clef==='g'?71:60;let octave=0;while(best.mean+semi+octave*12>want+9)octave--;while(best.mean+semi+octave*12<want-9)octave++;
         const lane=best.lane.map((n,i)=>({...n,dur:Math.min(n.dur,(best.lane[i+1]?.at??z)-n.at,z-n.at),midi:n.midi}));for(let k=from;k<b;k++)cueAt.set(k,{part:best.part,lane,shift:st.shift,octave:octave*7,first:k===from})}
     }
     rest=0;
   }
 }
 // ---- Bars, and rests that stand for many -------------------------------------------
 const cells=[],stops=markedBars(piece),keyTurns=b=>b>1&&staves.some(s=>s.keys[b]!==s.keys[b-1]),timeTurns=b=>b>1&&meterAt(piece,b).bar===b&&meterAt(piece,b).meter!==meterAt(piece,b-1).meter;
 for(let b=1;b<=piece.bars;b++){const quiet=isPart&&!partFull.get(chosen[0].id).has(b)&&!cueAt.has(b),c=cells.at(-1);if(quiet&&c?.quiet&&!stops.has(b)&&!marks.has(b))c.to=b;else cells.push({from:b,to:b,quiet})}
 for(const c of cells){
   const b=c.from;c.many=c.to>c.from;
   c.keyW=keyTurns(b)?Math.max(...staves.map(s=>keyWidth(s.keys[b],s.keys[b-1])))+.8:0;c.timeW=timeTurns(b)?timeWidth(b)+.9:0;c.clefW=staves.some(s=>s.clefs[c.to+1]!==s.clefs[c.to]&&c.to<piece.bars)?2.5:0;
   if(c.many||!staves.some(s=>s.bars[b].room.size)){c.cols=[piece.starts[b]];const n=c.to-c.from+1;c.lead=.8;c.need=[c.many?6.5:isPart?5:3.6];c.like=[c.many?8+Math.log2(n)*1.6:isPart?7.5:5.5];continue}
   const times=[...new Set(staves.flatMap(s=>[...s.bars[b].room.keys()]))].sort((x,y)=>x-y),end=piece.starts[b+1],index=new Map(times.map((t,i)=>[t,i])),pull=isPart?3.7:3.15;
   c.cols=times;c.lead=1;c.like=times.map((t,i)=>pull*(((times[i+1]??end)-t)/Q)**.52);c.need=times.map(()=>.9);
   // Each staff only needs its own signs apart, over as many moments as lie between.
   for(const s of staves){const mine=[...s.bars[b].room].sort((x,y)=>x[0]-y[0]);if(!mine.length)continue;c.lead=Math.max(c.lead,index.get(mine[0][0])===0?.55+mine[0][1][0]:0);
     mine.forEach(([t,[,r]],i)=>{const n=mine[i+1],from=index.get(t),to=n?index.get(n[0]):times.length,want=r+(n?n[1][0]+.38:.75);let have=0;for(let k=from;k<to;k++)have+=c.need[k];if(have<want){const each=(want-have)/(to-from);for(let k=from;k<to;k++)c.need[k]+=each}})}
 }
 function keyWidth(k,old=0){return k?Math.abs(k)*(k>0?1.02:.92):Math.abs(old)*.8}
 function timeWidth(b){return Math.max(...meterAt(piece,b).meter.split('/').map(t=>t.length))*1.75}
 // ---- One system ---------------------------------------------------------------------
 const clefW=3.1,prefix=i=>{const b=cells[i].from;return .7+clefW+Math.max(...staves.map(s=>keyWidth(s.keys[b])))+(staves.some(s=>s.keys[b])?.7:0)+(b===1||timeTurns(b)?timeWidth(b)+.7:0)},tail=j=>j<cells.length?((cells[j].keyW?cells[j].keyW+.2:0)+(cells[j].timeW?cells[j].timeW:0)):0;
 function widths(i,j){let fixed=prefix(i)+tail(j),need=0,like=0;for(let k=i;k<j;k++){const c=cells[k];fixed+=c.lead+c.clefW+(k>i?c.keyW+c.timeW:0);for(const [q,n] of c.need.entries()){need+=n;like+=Math.max(n,c.like[q])}}return {fixed,need,like}}
 function spread(i,j,W){
   const {fixed}=widths(i,j),room=W-fixed,sum=s=>{let v=0;for(let k=i;k<j;k++)for(const [q,n] of cells[k].need.entries())v+=Math.max(n,cells[k].like[q]*s);return v};
   let lo=0,hi=12;for(let n=0;n<22;n++){const m=(lo+hi)/2;if(sum(m)>room)hi=m;else lo=m}
   let s=lo,end=W;if(j===cells.length&&s>1.7){s=1.35;end=fixed+sum(s)}
   // Ends of bars, and the place of every moment inside them.
   let x=prefix(i);const out=[];for(let k=i;k<j;k++){const c=cells[k],from=x;if(k>i)x+=c.keyW+c.timeW;const head=x;x+=c.lead;const at=c.cols.map((t,q)=>{const here=x;x+=Math.max(c.need[q],c.like[q]*s);return here});x+=c.clefW;out.push({c,from:k===i?prefix(i)-.4:from,head,at,end:x})}
   return {cells:out,W:end,s};
 }
 const nameOf=st=>st.part.name,inTone=p=>mode==='written'&&!/^C/.test(readingOf(p).pitch.id)?'in '+({Bb:'B♭',Eb:'E♭',Db:'D♭',Ab:'A♭'}[readingOf(p).pitch.letter]??readingOf(p).pitch.letter):'';
 function system(i,j,W,first){
   const lay=spread(i,j,W),a=piece.starts[cells[i].from],z=piece.starts[cells[j-1].to+1],b0=cells[i].from;
   const seen=isPart||!o.hide||first?staves:staves.filter(s=>lay.cells.some(({c})=>{const f=partFull.get(s.part.id);for(let b=c.from;b<=c.to;b++)if(f.has(b))return true;return false})),shown=seen.length?seen:staves.slice(0,1);
   const X=(t,edge)=>{const k=lay.cells.findIndex(({c})=>t<piece.starts[c.to+1]);if(k<0)return lay.cells.at(-1).end-lay.cells.at(-1).c.clefW;const L=lay.cells[k],{cols}=L.c;if(edge&&t===piece.starts[L.c.from])return k?L.from:L.at[0];const n=cols.findLastIndex(q=>q<=t);if(n<0)return L.at[0];const p=cols[n],q=cols[n+1]??piece.starts[L.c.to+1],x1=L.at[n],x2=L.at[n+1]??L.end-L.c.clefW;return x1+(x2-x1)*(t-p)/(q-p)};
   const lines=shown.map((st,r)=>drawStaff(st,lay,X,a,z,i,j,r===0));
   // Room between staves: at least a habit, more where something hangs into it.
   const gaps=lines.slice(1).map((l,k)=>{const up=lines[k].sky,dn=l.sky,p=shown[k],q=shown[k+1];let v=0;for(let n=0;n<up.n;n++)v=Math.max(v,up.down[n]-4-dn.up[n]);const base=p.part===q.part?5.2:instruments[p.part.inst].family!==instruments[q.part.inst].family?5.2:4.1;return 4+Math.max(base,v+.75)});
   const above=-Math.min(0,...lines[0].sky.up),below=Math.max(4,...lines.at(-1).sky.down)-4;
   return {i,j,lay,shown,lines,gaps,above,below,height:above+gaps.reduce((s,g)=>s+g,0)+4+below,W:lay.W,b0,first};
 }
 function drawStaff(st,lay,X,a,z,i,j,topmost){
   const out=[],sky=new Sky(lay.W+4),b0=cells[i].from,put=(u,x,y,k=1)=>out.push({k:'g',u,x,y,s:k}),line=(x1,y1,x2,y2,w)=>out.push({k:'l',x1,y1,x2,y2,w}),rect=(x,y,w,h)=>out.push({k:'r',x,y,w,h}),path=ops=>out.push({k:'p',ops}),text=(t,x,y,s,style='regular',anchor=0)=>out.push({k:'t',t,x,y,s,style,anchor});
   const mark=(u,x,y,k=1)=>{const [l,b,r,t]=box(u);sky.add(x+l*k,x+r*k,y-t*k,y-b*k);put(u,x,y,k)};
   for(let k=0;k<5;k++)line(0,k,lay.W,k,.13);
   const clef=(c,x,k=1)=>mark(M.clef[c],x,M.clefAt[c],k),key=(k,c,x,old=0)=>{const n=k||old,sign=Math.sign(n);for(let q=0;q<Math.abs(n);q++){const y=4-(keyStep(c,sign,q)-clefBase[c])/2;put(M.acc[k?sign:0],x+q*(k?sign>0?1.02:.92:.8),y)}},
     time=(b,x)=>{const t=meterAt(piece,b).meter.split('/'),w=timeWidth(b);t.forEach((n,k)=>{const ww=[...n].reduce((s,d)=>s+wide(0xe080+ +d),0);let q=x+(w-ww)/2;for(const d of n){put(0xe080+ +d,q,1+2*k);q+=wide(0xe080+ +d)}})};
   clef(st.clefs[b0],.7);const kw=Math.max(...staves.map(s=>keyWidth(s.keys[b0])));if(!st.perc)key(st.keys[b0],st.clefs[b0],.7+clefW);if(b0===1||timeTurns(b0))time(b0,.7+clefW+kw+(kw?.7:0));
   const placed=[]; // chords with their place, for ties, slurs and signs
   for(const [n,L] of lay.cells.entries()){
     const {c}=L,b=c.from,bar=st.bars[b],inner=L.end-c.clefW;
     if(n&&c.keyW&&!st.perc)key(st.keys[b],st.clefs[b],L.from+.7,st.keys[b-1]);if(n&&c.timeW)time(b,L.from+.55+c.keyW);
     if(c.to<piece.bars&&st.clefs[c.to+1]!==st.clefs[c.to])clef(st.clefs[c.to+1],L.end-2.3,.72);
     if(c.many){const x1=L.head+.9,x2=inner-.9;rect(x1,1.55,x2-x1,.9);line(x1,1,x1,3,.18);line(x2,1,x2,3,.18);const t=String(c.to-c.from+1),w=[...t].reduce((s,d)=>s+wide(0xe080+ +d),0);let q=(x1+x2)/2-w/2;for(const d of t){mark(0xe080+ +d,q,-1.5);q+=wide(0xe080+ +d)}
       const r=c.from+'–'+c.to;text(r,(x1+x2)/2,5.9,1.55,'regular',.5);sky.add((x1+x2)/2-tw(r,1.55)/2,(x1+x2)/2+tw(r,1.55)/2,4.7,6);continue}
     if(!bar.voices.length||bar.restDown){const u=M.rest[1],w=box(u)[2],y=bar.restDown?4:1;mark(u,(L.head+inner)/2-w/2,y);if(!bar.voices.length)continue}
     if(bar.cue?.first){const t=readingOf(bar.cue.part).abbr;bar.cue.label={t,x:L.at[0]}}
     const xs=new Map(c.cols.map((t,k)=>[t,L.at[k]]));
     for(const [vi,v] of bar.voices.entries())for(const e of v.list){
       const x=(xs.get(e.at)??X(e.at))+(e.dx??0);e.x=x;
       if(e.rest){rest(e,vi,bar,L,x,inner);continue}
       chord(e,x);placed.push(e);e.vi=vi;e.multi=bar.multi;
     }
     for(const v of bar.voices){for(const g of new Set(v.list.map(e=>e.group).filter(Boolean)))beam(g);for(const g of Map.groupBy(v.list.filter(e=>e.tuplet),e=>e.tuplet).values())g[0].tuplets=g}
   }
   function rest(e,vi,bar,L,x,inner){
     const k=e.scale,u=M.rest[e.value];let y=e.value===1?1:2;
     if(bar.multi){
       const others=bar.voices.filter((_,q)=>q!==vi).flatMap(v=>v.list),same=others.find(q=>q.rest&&q.at===e.at&&q.ticks===e.ticks);if(same){if(vi)return}
       else{const near=others.filter(q=>!q.rest&&q.at<e.at+e.ticks&&q.at+q.ticks>e.at).flatMap(q=>q.heads.map(h=>h.y));y=vi%2===0?Math.min(y-2,...near.map(q=>Math.ceil(q)-2)):Math.max(y+2,...near.map(q=>Math.floor(q)+2+(e.value===1?-1:0)))}
     }
     const w=box(u)[2]*k;if(e.whole)x=(L.head+inner)/2-w/2;e.x=x;e.y=y;mark(u,x,y,k);for(let d=0;d<e.dots;d++)put(M.dot,x+w+.3+d*.55,y-.5);
     if((y<0||y>4)&&e.value<=2)line(x-.3,y,x+w+.3,y,.16);
   }
   function chord(e,x){
     const k=e.scale,ys=e.heads.map(h=>h.y),lo=Math.max(...ys),hi=Math.min(...ys),left=Math.min(...e.heads.map(h=>h.dx)),right=Math.max(...e.heads.map(h=>h.dx+e.w));e.lo=lo;e.hi=hi;
     for(const h of e.heads){put(headCode(e,h),x+h.dx,h.y,k);sky.add(x+h.dx,x+h.dx+e.w,h.y-.5*k,h.y+.5*k)}
     for(let y=5;y<=lo+EPS;y++)line(x+left-.35*k,y,x+right+.35*k,y,.16);for(let y=-1;y>=hi-EPS;y--)line(x+left-.35*k,y,x+right+.35*k,y,.16);
     for(const q of e.accs??[]){const w=box(M.acc[q.h.acc])[2]*k;if(q.careful){put(M.open,x-e.dx+q.x,q.h.y,k);mark(M.acc[q.h.acc],x-e.dx+q.x+.48*k,q.h.y,k);put(M.close,x-e.dx+q.x+.52*k+w,q.h.y,k)}else mark(M.acc[q.h.acc],x-e.dx+q.x,q.h.y,k)}
     if(e.dots){const used=new Set();for(const h of [...e.heads].reverse()){let y=Number.isInteger(h.y)?h.y+(e.multi&&!e.up||e.voice%2===1&&!e.up?.5:-.5):h.y;if(used.has(y))y+=1;if(used.has(y))continue;used.add(y);for(let d=0;d<e.dots;d++)put(M.dot,x+right+.28+d*.55,y,k)}}
     if(e.value<2&&e.value<=1){if(e.trem)mark(M.tremolo,x+e.w/2,hi-1.9);return}
     const len={2:3.5,4:3.5,8:3.5,16:3.6,32:4.3,64:5,128:5.7,256:6.4,512:7.1,1024:7.8}[e.value]*k;e.sx=e.up?x+e.w-.07:x+.07;e.from=e.up?lo-.17*k:hi+.17*k;
     if(e.group)return;
     let tip=e.up?hi-len:lo+len;if(k===1&&(e.up?tip>2:tip<2))tip=2;e.tip=tip;stem(e);
     if(e.value>=8)mark((e.up?M.flagUp:M.flagDown)[e.value],e.sx-(e.up?.06:.06),tip,k);
   }
   function stem(e){line(e.sx,e.from,e.sx,e.tip,.13*(e.scale<1?.85:1));sky.add(e.sx-.1,e.sx+.1,Math.min(e.from,e.tip),Math.max(e.from,e.tip));if(e.trem)put(M.tremolo,e.sx,e.up?(e.hi+e.tip)/2-.3:(e.lo+e.tip)/2+.3)}
   function beam(g){
     const up=g[0].up,k=g[0].scale,dir=up?-1:1,first=g[0],last=g.at(-1),near=e=>up?e.hi:e.lo,dx=last.sx-first.sx;
     let rise=near(last)-near(first);const ends=[near(first),near(last)],inside=g.slice(1,-1).map(near),bow=inside.some(y=>up?y<=Math.min(...ends)-EPS:y>=Math.max(...ends)+EPS)||g.length>3&&inside.some(y=>y===near(first))&&inside.some(y=>y===near(last))&&rise===0;
     rise=bow?0:Math.sign(rise)*Math.min(Math.abs(rise)*.5,1.1,dx*.14);const slope=rise/dx,most=Math.max(...g.map(e=>levels[e.value]));
     let y0=up?Infinity:-Infinity;for(const e of g){const need=near(e)+dir*k*([3.2,3.3,4,4.7,5.45,6.2,6.95,7.7][Math.max(levels[e.value],1)-1])-slope*(e.sx-first.sx);y0=up?Math.min(y0,need):Math.max(y0,need)}
     if(k===1){const worst=g.map(e=>y0+slope*(e.sx-first.sx));if(up){const m=Math.max(...worst);if(m>2)y0-=m-2}else{const m=Math.min(...worst);if(m<2)y0+=2-m}}
     const at=x=>y0+slope*(x-first.sx),bar=(x1,x2,n)=>{const d=-dir*n*.75*k,t=.5*k*-dir;path([['M',x1,at(x1)+d],['L',x2,at(x2)+d],['L',x2,at(x2)+d+t],['L',x1,at(x1)+d+t]])};
     for(const e of g){e.tip=at(e.sx);stem(e)}
     bar(first.sx-.065,last.sx+.065,0);
     for(let n=1;n<most;n++)for(let q=0;q<g.length;q++){if(levels[g[q].value]<=n)continue;let r=q;while(g[r+1]&&levels[g[r+1].value]>n)r++;if(r>q)bar(g[q].sx-.065,g[r].sx+.065,n);else{const s=1.05*k;if(q&&(!g[q+1]||levels[g[q-1].value]>=levels[g[q+1].value]||(g[q].at+g[q].ticks)%(Q/2)===0))bar(g[q].sx-s,g[q].sx,n);else bar(g[q].sx,g[q].sx+s,n)}q=r}
     for(let x=first.sx;x<=last.sx+.2;x+=.25){const y=at(Math.min(x,last.sx));sky.add(x,x,up?y-.05:y-.5,up?y+.5:y+.05)}
   }
   // ---- Curves and signs, nearest first ----------------------------------------------
   const arc=(x1,y1,x2,y2,h,s,thick)=>{const d=x2-x1,c=Math.min(d*.3,4),y3=y1+(y2-y1)*c/d,y4=y2-(y2-y1)*c/d;path([['M',x1,y1],['C',x1+c,y3+s*(h+thick/2),x2-c,y4+s*(h+thick/2),x2,y2],['C',x2-c,y4+s*(h-thick/2),x1+c,y3+s*(h-thick/2),x1,y1]])};
   for(const e of placed){
     const later=e.tied&&placed.find(q=>q.voice===e.voice&&q.at===e.at+e.ticks&&q.notes[0]===e.notes[0]&&q.scale===e.scale),start=e.at===a&&!e.first&&e.notes[0].at<a;
     const many=e.heads.length,side=(h,q)=>e.multi?e.up?-1:1:many===1?e.up||e.value<=1&&h.y>2?1:-1:q<many/2-.01||many%2&&q===(many-1)/2&&e.up?1:-1;
     e.heads.forEach((h,q)=>{const s=side(h,q),y=h.y+s*(many>1&&!(q===0&&s>0)&&!(q===many-1&&s<0)?.15:.62),draw=(x1,x2)=>{const w=Math.max(.8,x2-x1);arc(x1,y,x1+w,y,Math.min(1.1,.35+w*.09),s,.2);sky.add(x1+w*.25,x1+w*.75,Math.min(y,y+s*Math.min(.9,.3+w*.07)),Math.max(y,y+s*Math.min(.9,.3+w*.07)))},edge=many>1||Math.abs(y-h.y)<.3?.12:-.35;
       if(e.tied)draw(e.x+h.dx+e.w+edge,later?later.x+Math.min(...later.heads.map(p=>p.dx),(later.accLeft??0)>-.1?0:0)-edge:lay.W-.2);if(start)draw(Math.max(e.x-3,prefix(i)-1.1),e.x-edge)});
   }
   for(const e of placed)if(e.first&&e.scale===1){
     const n=e.notes[0],s=e.up?1:-1,mid=e.x+e.w/2-(e.dx?0:0);let y=e.up?e.lo:e.hi;const list=[];
     if(n.short||['spic','stac'].includes(n.art)&&n.dur<=Q)list.push('staccato');if(n.tenuto)list.push('tenuto');if(n.accent===1)list.push('accent');
     const other=e.multi;for(const kind of list){
       const side=other?-s:s,u=M[kind][side>0?1:0],[l,b,r,t]=box(u),h=t-b;let at;
       if(other)at=side<0?sky.top(mid-.6,mid+.6)-.3-h:sky.bottom(mid-.6,mid+.6)+.3;
       else{at=side<0?y-.5-.42-h:y+.5+.42;if(kind!=='accent'){let c=at+h/2;if(c>-.4&&c<4.4){c=side>0?Math.floor(c)+.5:Math.ceil(c)-.5;if(Math.abs(c-y)<.95)c+=side;at=c-h/2}}
         else if(side>0?at<4.2:at+h>-.2)at=side>0?4.35:-.35-h}
       put(u,mid-(l+r)/2,at+t);sky.add(mid+l-(l+r)/2,mid+r-(l+r)/2,at,at+h);y=side<0?at+.35:at+h-.35;
     }
     if(n.accent===2){const [l,b,r,t]=box(M.marcato[0]),at=Math.min(-.3,sky.top(mid-.5,mid+.5)-.3);mark(M.marcato[0],mid-(l+r)/2,at+b)}
   }
   for(const g of new Set(placed.map(e=>e.tuplets).filter(Boolean))){tuplet(g)}
   for(const L of lay.cells)for(const v of st.bars[L.c.from]?.voices??[])if(!L.c.many)for(const g of Map.groupBy(v.list.filter(e=>e.tuplet),e=>e.tuplet).values())if(g[0].rest)tuplet(g);
   function tuplet(g){
     const notes=g.filter(e=>!e.rest);if(!notes.length)return;const k=g[0].scale,up=notes.filter(e=>e.up).length*2>=notes.length,t=String(g[0].tuplet.n),one=notes.length===g.length&&g.every(e=>e.group&&e.group===g[0].group&&e.group.length===g.length),w=[...t].reduce((s,d)=>s+wide(0xe880+ +d),0)*k;
     const x1=g[0].x-.1,x2=g.at(-1).x+(g.at(-1).w??1)+.1,mid=one?(g[0].sx+g.at(-1).sx)/2:(x1+x2)/2;let y;
     if(one){y=up?sky.top(mid-w/2,mid+w/2)-.35:sky.bottom(mid-w/2,mid+w/2)+.35+1.45*k}
     else{y=up?Math.min(-.6,sky.top(x1,x2)-.55):Math.max(4.6,sky.bottom(x1,x2)+.55)+.72;const m=y-.72;for(const [p,q] of [[x1,mid-w/2-.35],[mid+w/2+.35,x2]])if(q>p)line(p,m,q,m,.13);const f=up?.7:-.7;line(x1,m,x1,m+f,.13);line(x2,m,x2,m+f,.13);sky.add(x1,x2,Math.min(m,m+f),Math.max(m,m+f))}
     let q=mid-w/2;for(const d of t){mark(0xe880+ +d,q,y,k);q+=wide(0xe880+ +d)*k}
   }
   for(const [k,list] of (st.slurs??=st.lanes.map(l=>slursOf(piece,l,o.slurs))).entries())for(const [p,q] of list){
     if(q<a||p>=z)continue;const inside=placed.filter(e=>e.voice===k&&e.scale===1&&e.at>=p&&e.at<=q);if(!inside.length)continue;
     const A=p>=a?inside.find(e=>e.at===p):null,Z=q<z?inside.findLast(e=>e.at===q&&e.first)??inside.at(-1):null,s=inside[0].multi?inside[0].up?-1:1:inside.every(e=>e.up)?1:-1;
     const foot=e=>{const x=e.x+e.w/2;return s<0?Math.min(sky.top(x-.35,x+.35),e.hi-.5)-.35:Math.max(sky.bottom(x-.35,x+.35),e.lo+.5)+.35};
     let x1=A?A.x+A.w/2:prefix(i)-1,x2=Z?Z.x+Z.w/2:lay.W-.2,y1=A?foot(A):null,y2=Z?foot(Z):null;y1??=y2??(s<0?-1.5:5.5);y2??=y1;if(x2-x1<1){x2=x1+1}
     // Tilt gently, then rise until everything under the curve is clear.
     const tilt=Math.min(3,(x2-x1)*.3);if(Math.abs(y2-y1)>tilt){if(s<0){if(y1<y2)y2=y1+tilt;else y1=y2+tilt}else if(y1>y2)y2=y1-tilt;else y1=y2-tilt}
     let h=Math.min(2.6,.7+(x2-x1)*.055);const c=Math.min((x2-x1)*.3,4)/(x2-x1),bez=(t,p0,p1,p2,p3)=>{const u=1-t;return u*u*u*p0+3*u*u*t*p1+3*u*t*t*p2+t*t*t*p3},worst=h=>{let v=0;for(let t=.06;t<.95;t+=.04){const x=x1+(x2-x1)*bez(t,0,c,1-c,1),y=y1+(y2-y1)*bez(t,0,c,1-c,1)+s*h*3*t*(1-t),edge=s<0?sky.top(x-.1,x+.1):sky.bottom(x-.1,x+.1);v=Math.max(v,((s<0?y-edge:edge-y)+.3)/(3*t*(1-t)))}return v};
     const more=worst(h);if(more>0)h+=more;const cap=Math.max(3.2,(x2-x1)*.24);if(h>cap){const lift=(h-cap)*.75;h=cap;y1+=s*lift;y2+=s*lift}
     arc(x1,y1,x2,y2,h,s,.26);for(let t=0;t<=1;t+=.02){const x=x1+(x2-x1)*bez(t,0,c,1-c,1),y=y1+(y2-y1)*bez(t,0,c,1-c,1)+s*h*3*t*(1-t);sky.add(x,x,y-.1,y+.1)}
   }
   for(const L of lay.cells){const q=st.bars[L.c.from]?.cue?.label;if(q&&!L.c.many){const w=tw(q.t,1.5,'italic'),y=Math.min(-.7,sky.top(q.x,q.x+w)-.4);text(q.t,q.x,y,1.5,'italic');sky.add(q.x,q.x+w,y-1.2,y+.2)}}
   if(st.i===0){ // between the staves for two hands, below the staff for one
     const all=(st.marks??=dynamicMarks(piece,st.part)),here=all.filter(m=>m.sign?m.at>=a&&m.at<z:m.at<z&&m.to>a).map(m=>{
       if(m.sign){const w=[...m.sign].reduce((s,c)=>s+wide(M.loud[c]),0),e=placed.find(e=>e.at===m.at),x=X(m.at)+(e?.w??1.2)/2-w/2;const bs=[...m.sign].map(c=>box(M.loud[c]));return {m,x1:x,x2:x+w,up:Math.max(...bs.map(b=>b[3]))-.35,dn:.35-Math.min(...bs.map(b=>b[1]))}}
       const s=all.find(q=>q.sign&&q.at===m.at),end=all.find(q=>q.sign&&q.at===m.to),x1=m.at<a?prefix(i)-.6:X(m.at)+(s?[...s.sign].reduce((w,c)=>w+wide(M.loud[c]),0)/2+1:.2),raw=m.to>=z?lay.W-.5:X(m.to,true)-(end?[...end.sign].length*.75+.1:.35),bar=m.to<z&&piece.starts[barOf(piece,m.to)]===m.to?X(m.to,true)-.4:Infinity;const at=t=>.62*(m.way>0?t-m.at:m.to-t)/(m.to-m.at);return {m,x1,x2:Math.min(raw,bar),up:.75,dn:.75,open:[at(Math.max(a,m.at)),at(Math.min(z,m.to))]}}).filter(d=>d.m.sign||d.x2-d.x1>=1.3);
     // Signs that belong together share a line.
     const rows=[];for(const d of here.sort((p,q)=>p.x1-q.x1)){d.y=Math.max(5.3,sky.bottom(d.x1,d.x2)+.35+d.up);const l=rows.at(-1),p=l?.list.at(-1);if(p&&d.m.sign&&p.m.sign&&d.x1<p.x2+.25){const s=Math.min(3,p.x2+.25-d.x1);d.x1+=s;d.x2+=s}if(l&&d.x1-l.x2<6){l.list.push(d);l.x2=Math.max(l.x2,d.x2);l.y=Math.max(l.y,d.y)}else rows.push({list:[d],x2:d.x2,y:d.y})}
     for(const l of rows)for(const d of l.list){const y=l.y;if(d.m.sign){let x=d.x1;for(const c of d.m.sign){put(M.loud[c],x,y+.35);x+=wide(M.loud[c])}}else{const [o1,o2]=d.open;line(d.x1,y-o1,d.x2,y-o2,.13);line(d.x1,y+o1,d.x2,y+o2,.13)}sky.add(d.x1,d.x2,y-d.up,y+d.dn)}
   }
   if(st.i===0){
     for(const w of (st.words??=[...playingWords(st.part),...st.perc?strokeWords(st.part):[]]))if(w.at>=a&&w.at<z){const x=X(w.at),s=1.65,ww=tw(w.text,s,'italic'),y=Math.min(-.9,sky.top(x,x+ww)-.45);text(w.text,x,y,s,'italic');sky.add(x,x+ww,y-1.3,y+.3)}
   }
   if(topmost)heading(sky,lay,X,text,put,line,rect);
   if(j<cells.length){let x=lay.cells.at(-1).end+.5;const b=cells[j].from;if(cells[j].keyW&&!st.perc)key(st.keys[b],st.clefs[b],x,st.keys[b-1]);if(cells[j].timeW)time(b,x+cells[j].keyW)}
   return {out,sky};
 }
 function strokeWords(part){const seen=new Set(),out=[];for(const n of [...part.notes].sort((p,q)=>p.at-q.at)){const t=hits[n.stroke]??n.stroke;if(seen.has(t))continue;seen.add(t);const l=out.at(-1);if(l?.at===n.at)l.text+='・'+t;else out.push({at:n.at,text:t})}return isPart?out:[]}
 // Bar numbers, tempo and rehearsal marks stand over the top staff.
 const tempos=tempoMarks(piece);
 function heading(sky,lay,X,text,put,line,rect){
   const b0=lay.cells[0].c.from,big=2.7;
   for(const [n,L] of lay.cells.entries()){const b=L.c.from;if(b===1||n&&o.numbers!=='all')continue;const t=String(b),x=n?L.from+.15:0,y=Math.min(-1,sky.top(x,x+tw(t,1.7))-.4);text(t,x,y,1.7);sky.add(x,x+tw(t,1.7),y-1.25,y)}
   for(const [n,L] of lay.cells.entries()){
     const b=L.c.from,mark=marks.get(b),list=tempos.filter(t=>t.bar>=b&&t.bar<=L.c.to&&t.bar===b),word=list.filter(t=>!t.way),ramp=list.find(t=>t.way);let x=n?L.from:0;const parts=[];
     if(mark){const w=tw(mark,big,'bold'),box0=x;parts.push({x,w:w+1.1,draw:y=>{const p=x0=>{line(x0,y-2.5,x0+w+1.1,y-2.5,.18);line(x0,y+.55,x0+w+1.1,y+.55,.18);line(x0,y-2.5,x0,y+.55,.18);line(x0+w+1.1,y-2.5,x0+w+1.1,y+.55,.18)};p(box0);text(mark,box0+.55,y,big,'bold')}});x+=w+2}else if(n)x=L.at[0]-.4;else x=L.at[0]-(b===1?2.5:.4);
     if(mark&&!n)x=Math.max(x,Math.min(L.at[0]-.4,x+6));
     for(const t of word){
       const m=meterAt(piece,b).meter,[num,den]=m.split('/').map(Number),dotted=den===8&&num%3===0,half=den===2,bpm=t.bpm==null?null:dotted?t.bpm*2/3:half?t.bpm/2:t.bpm,x0=x;let w=0;const words=t.text?t.text+(bpm==null?'':'　'):'';if(words)w+=tw(words,2.15,'bold');const nx=x0+w;if(bpm!=null)w+=1.35+(dotted?.55:0)+.4+tw('= '+round(bpm),2,'regular');
       parts.push({x:x0,w,draw:y=>{if(words)text(words,x0,y,2.15,'bold');if(bpm!=null){put(M.met[half?2:4],nx,y-.1,.62);if(dotted)put(M.dot,nx+1.05,y-.35,.8);text('= '+round(bpm),nx+1.35+(dotted?.55:0)+.35,y,2)}}});x+=w+1.6;
     }
     if(ramp)parts.push(rampAt(ramp,x));
     if(!parts.length)continue;const l=parts[0].x,r=Math.max(...parts.map(p=>p.x+p.w)),y=Math.min(-1.6,sky.top(l,r)-.95);for(const p of parts)p.draw(y);for(const p of parts)sky.add(p.x-.1,p.x+p.w+.4,y-(p.way?1.6:2.6),y+.6);
   }
   for(const t of tempos.filter(t=>t.way&&t.bar<b0&&t.end>=b0)){const p=rampAt(t,lay.cells[0].at[0],true),y=Math.min(-1.6,sky.top(p.x,p.x+p.w)-.95);p.draw(y);sky.add(p.x,p.x+p.w,y-1.6,y+.4)}
   function rampAt(t,x,again){const w=again?'('+t.way+')':t.way,ww=tw(w,2,'italic'),k=lay.cells.findLast(({c})=>c.from<=t.end),stop=Math.max(x+ww+.5,k.end-.6);return {x,w:stop-x,way:true,draw:y=>{text(w,x,y,2,'italic');for(let q=x+ww+.8;q<stop;q+=1.9)line(q,y-.35,Math.min(stop,q+1.05),y-.35,.13)}}}
 }
 const round=v=>String(Math.round(v*10)/10);
 // ---- Which bars go on which line and page ----------------------------------------
 // Seconds in which the player is not playing around the start of a bar.
 const quietTimes=()=>cells.map((c,i)=>{if(!isPart||!i)return 0;const t=piece.starts[c.from],n=chosen[0].notes,before=n.reduce((m,q)=>q.at<t?Math.max(m,Math.min(t,q.at+q.dur)):m,0),after=n.reduce((m,q)=>q.at>=t?Math.min(m,q.at):q.at+q.dur>t?t:m,piece.end);return sec(t)-sec(before)+.6*(sec(after)-sec(t))}),calm=quietTimes();
 const turnCost=i=>{const s=calm[i];return s>=4?0:s>=2.5?(4-s)*1.5:s>=1?2.25+(2.5-s)*5:9.75+(1-s)*14};
 const kept=new Map();
 function plan(sp,limit){
   const unit=sp*mm,W=(PW-2*margin)/unit,indent=indents(unit),top=(PH-2*margin)/unit,cache=kept.get(sp)??new Map(),lead=isPart?2.6:4.2;
   kept.set(sp,cache);const sys=(i,j)=>{const k=i*4096+j;if(!cache.has(k))cache.set(k,system(i,j,W-(i?indent[1]:indent[0]),!i));return cache.get(k)};
   const fill=(i,j)=>{const w=widths(i,j),room=W-(i?indent[1]:indent[0])-w.fixed;if(w.need>room*1.0001)return j-i===1?{r:1,tight:true}:null;return {r:room/w.like}};
   const lineCost=(i,j)=>{const f=fill(i,j);if(!f)return null;if(f.tight)return 400;const {r}=f,last=j===cells.length;let c=r<1?((1-r)*9)**2:last?(r>3?(r-3)*4:0):((r-1)*4.2)**2;if(!isPart&&j-i===1&&!last)c+=2;if(marks.has(cells[i].from))c-=.6;if(cells[j-1].many&&j-i===1)c+=3;return c};
   const cap=p=>top-(p?headLater(unit):headFirst(unit)),keep=2,turn=(p,i)=>limit===2?p>0:o.start==='none'?false:o.start==='left'?p%2===1:p%2===0;
   // best[i]: cheapest ways to have placed every bar before i, by page kind and height used.
   const best=Array.from({length:cells.length+1},()=>new Map());best[0].set('0:0',{cost:0,p:0,h:0,back:null});let tall=0;
   const offer=(j,s)=>{const kind=limit===2?s.p:s.p>2?1+(s.p-1)%2:s.p,k=kind+':'+Math.round(s.h/keep),b=best[j].get(k);if(!b||s.cost<b.cost)best[j].set(k,s)};
   for(let i=0;i<cells.length;i++){
     const from=[...best[i].values()].sort((x,y)=>x.cost-y.cost).slice(0,60);if(!from.length)continue;
     // A wide score has many staves to draw: only its best few line ends are tried.
     let near=null;if(!isPart){const list=[];for(let j=i+1;j<=cells.length;j++){const c=lineCost(i,j);if(c==null)break;list.push([c,j])}const last=list.at(-1)?.[1]===cells.length;list.sort((x,y)=>x[0]-y[0]);near=new Set(list.slice(0,3).map(x=>x[1]));if(last)near.add(cells.length)}
     for(let j=i+1;j<=cells.length;j++){
       const c=lineCost(i,j);if(c==null)break;if(near&&!near.has(j))continue;const f=fill(i,j);if(!near&&f.r>1.9&&j<cells.length&&(fill(i,j+1)?.r??0)>.95)continue;if(!near&&f.r<.74&&j-i>1&&best[j].size)break;const s=sys(i,j);tall=Math.max(tall,s.height);
       for(const b of from){
         const used=b.h?b.h+lead:0,room=cap(b.p);
         if(used+s.height<=room||!b.h)offer(j,{cost:b.cost+c+(used+s.height>room?300+(used+s.height-room)*20:0),p:b.p,h:used+s.height,back:b,i,j});
         if(b.h&&!(limit===2&&b.p>=1)){const left=Math.max(0,1-b.h/room);offer(j,{cost:b.cost+c+left*left*9+(isPart?3:.8)+(turn(b.p,i)?turnCost(i):0)+(s.height>cap(b.p+1)?300+(s.height-cap(b.p+1))*20:0),p:b.p+1,h:s.height,back:b,i,j,page:true})}
       }
     }
   }
   const ends=[...best[cells.length].values()].map(s=>{const f=s.h/cap(s.p);return {...s,cost:s.cost+(s.p&&f<.36?(.36-f)*60:0)+(s.p?0:0)}}).sort((x,y)=>x.cost-y.cost);if(!ends.length)return null;
   const list=[];for(let s=ends[0];s.back;s=s.back)list.unshift(s);
   const pages=[];for(const s of list){if(!pages.length||s.page)pages.push([]);pages.at(-1).push(sys(s.i,s.j))}
   return {cost:ends[0].cost,pages,sp,unit,indent,W,cap,lead,tall,over:ends[0].cost>=300};
 }
 function indents(unit){
   if(isPart)return staves.length>1?[2.2,2.2]:[0,0];const s=nameSize(unit),full=Math.max(...staves.map(st=>Math.max(tw(nameOf(st),s),tw(inTone(st.part),s*.8)))),short=Math.max(...staves.map(st=>tw(readingOf(st.part).abbr,s*.95)));return [Math.min(full,30)+3.4,Math.min(short,16)+3.4];
 }
 function nameSize(unit){return Math.max(2,6.6/unit)}
 const headFirst=unit=>(isPart?(piece.by?25:22):(piece.by?24:20))*mm/unit,headLater=unit=>(isPart?8:7)*mm/unit;
 let made=null;const least=isPart?6:3;
 if(isPart){
   const want=o.staff?[o.staff]:[7,7.3,6.7,6.4,6.1];let best=null;
   for(const s of want){if(best&&!best.over&&best.cost<(best.pages.length>1?3:7))break;for(const lim of o.start==='none'?[0]:[2,0]){const p=plan(s/4,lim);if(!p||p.over&&best&&!best.over)continue;p.cost+=Math.abs(s-7)*(s<7?5:3);if(lim===2&&p.pages.length>2)continue;if(!best||p.cost<best.cost)best=p}}
   for(let s=(want.at(-1))-.4;best.over&&s>=4;s-=.4){const p=plan(s/4,0);if(p&&!p.over)best=p}
   made=best;
 }else{
   let s=o.staff??(staves.length<=6?6.2:staves.length<=14?5.4:4.9);
   // The first system holds every staff: it tells how large the staves can be.
   {const w=widths(0,1),t=system(0,Math.min(cells.length,Math.max(1,Math.round(((PW-2*margin)/(s/4*mm)-20-w.fixed)/w.like))),(PW-2*margin)/(s/4*mm)-20,true).height,room=(PH-2*margin-headFirst(1))/mm;s=Math.max(2.2,Math.min(s,room/t*4*.99))}
   for(let n=0;n<9;n++){made=plan(s/4,0);if(!made.over)break;const need=Math.max(...made.pages.flat().map(q=>q.height));s=Math.max(1.8,Math.min(s*.96,made.cap(1)/need*s*.985));if(n&&s<=1.8)break}
 }
 const staff=Math.round(made.sp*40)/10;
 if(o.staff&&staff<o.staff-.05)said.push('五線の高さを '+o.staff+' mm から '+staff+' mm に下げました。この用紙に全部の段が入らないためです。');
 if(!isPart&&staff<3.7)said.push('五線の高さが '+staff+' mm で、譜面台では読みにくい大きさです。'+(o.wide?'縦向きにすると大きくなります。':size===papers.A3?'パートを選んで分けると大きくなります。':size===papers.B4?'A3 にすると大きくなります。':'A3 か B4 なら大きくなります。'));
 if(made.over)said.push('1ページに入りきらない段があります。');
 // ---- Pages --------------------------------------------------------------------------
 const pages=[],unit=made.unit;
 made.pages.forEach((list,p)=>{
   const items=[],head=p?headLater(unit):headFirst(unit),room=made.cap(p),last=p===made.pages.length-1,used=list.reduce((s,q)=>s+q.height,0)+(list.length-1)*made.lead;let free=Math.max(0,room-used);
   // Spare height goes between systems first, then between staves.
   const inside=list.reduce((s,q)=>s+q.gaps.length,0),between=list.length-1,sysMax=isPart?(last?2.5:6.5):last?4:8,gapMax=isPart?0:last?1.2:list.length===1?3.4:1.8;
   const addGap=inside?Math.min(gapMax,free*(between?.6:1)/inside):0;free-=addGap*inside;const addSys=between?Math.min(sysMax,free/between):0;
   furniture(items,p,made.pages.length);let y=margin/unit+head;
   for(const s of list){place(items,s,y,addGap);y+=s.height+s.gaps.length*addGap+made.lead+addSys}
   if(!isPart&&list.length>1&&list.some(s=>s.shown.length<staves.length)){let q=margin/unit+head;list.forEach((s,k)=>{q+=s.height+s.gaps.length*addGap;if(k<list.length-1){const m=(q+(made.lead+addSys)/2)*unit,x=margin;for(const d of [0,1.6])items.push({k:'l',x1:x,y1:m+3+d*2,x2:x+13,y2:m-3+d*2,w:1.5})}q+=made.lead+addSys})}
   pages.push({w:PW,h:PH,items,systems:list.length,bars:[list[0].b0,cells[list.at(-1).j-1].to],fill:used/room});
 });
 function furniture(items,p,n){
   const put=(t,x,y,s,style='regular',anchor=0)=>items.push({k:'t',t,x,y,s,style,anchor}),name=isPart?chosen[0].name:'',L=margin,R=PW-margin,fit=(t,s,style,room)=>Math.min(s,s*room/Math.max(1,tw(t,s,style)));
   if(p){const y=margin+9;put(String(p+1),p%2?L:R,y,10,'regular',p%2?0:1);put(piece.title+(isPart?'　'+name:''),PW/2,y,9,'regular',.5);return}
   const y=margin+(isPart?6.5:7)*mm;put(piece.title,PW/2,y,fit(piece.title,isPart?20:22,'bold',(R-L)*.66),'bold',.5);
   if(isPart){const t=inTone(chosen[0]);put(name,L,margin+4.5*mm,fit(name,13,'bold',(R-L)*.3),'bold');if(t)put(t,L,margin+9.3*mm,10)}else put(mode==='concert'?'総譜（実音）':'総譜（移調譜）',L,margin+4*mm,10);
   if(piece.by)put(piece.by,R,margin+(isPart?13:14)*mm,fit(piece.by,10,'regular',(R-L)*.4),'regular',1);
 }
 function place(items,s,y,addGap){
   const x0=margin/unit+(s.first?made.indent[0]:made.indent[1]),tops=[];let at=y+s.above;s.lines.forEach((l,k)=>{tops.push(at);at+=(s.gaps[k]??0)+addGap});
   const U=v=>v*unit,abs=(q,ox,oy)=>{if(q.k==='g')items.push({k:'g',u:q.u,x:U(q.x+ox),y:U(q.y+oy),s:q.s*4*unit});else if(q.k==='l')items.push({k:'l',x1:U(q.x1+ox),y1:U(q.y1+oy),x2:U(q.x2+ox),y2:U(q.y2+oy),w:U(q.w)});else if(q.k==='r')items.push({k:'r',x:U(q.x+ox),y:U(q.y+oy),w:U(q.w),h:U(q.h)});else if(q.k==='t')items.push({...q,x:U(q.x+ox),y:U(q.y+oy),s:U(q.s)});else items.push({k:'p',ops:q.ops.map(([c,...v])=>[c,...v.map((n,i)=>U(n+(i%2?oy:ox)))])})};
   s.lines.forEach((l,k)=>{for(const q of l.out)abs(q,x0,tops[k])});
   const line=(x,a,b,w)=>abs({k:'l',x1:x,y1:a,x2:x,y2:b,w},x0,0),rect=(x,a,w,h)=>abs({k:'r',x,y:a,w,h},x0,0),runs=[];
   s.shown.forEach((st,k)=>{const f=instruments[st.part.inst].family,l=runs.at(-1);if(l&&l.f===f)l.b=k;else runs.push({f,a:k,b:k})});const thin=.17;
   if(s.lines.length>1)line(0,tops[0],tops.at(-1)+4,thin);
   for(const [n,L] of s.lay.cells.entries()){const x=L.end,end=L.c.to===piece.bars,next=cells[s.i+n+1],two=next&&(marks.has(next.from)||next.keyW>0);for(const r of runs){const a=tops[r.a],b=tops[r.b]+4;if(end){line(x-1,a,b,thin);rect(x-.55,a,.55,b-a)}else{line(x-(n===s.lay.cells.length-1&&!(s.j<cells.length&&(cells[s.j].keyW||cells[s.j].timeW))?thin/2:0),a,b,thin);if(two)line(x-.5,a,b,thin)}}}
   if(!isPart)for(const r of runs)if(r.b>r.a){const a=tops[r.a]-.25,b=tops[r.b]+4.25;rect(-1.15,a,.5,b-a);abs({k:'g',u:M.braceTop,x:-1.15,y:a,s:1},x0,0);abs({k:'g',u:M.braceBottom,x:-1.15,y:b,s:1},x0,0)}
   for(let k=0;k<s.shown.length;k++){const st=s.shown[k];if(st.all>1&&st.i===0&&s.shown[k+1]?.part===st.part)brace(tops[k],tops[k+1]+4,isPart?-.35:runs.find(r=>r.a<=k&&r.b>=k).b>runs.find(r=>r.a<=k&&r.b>=k).a?-1.5:-.35)}
   if(!isPart){
     const same=[];s.shown.forEach((st,k)=>{const root=st.part.inst.replace(/^vln[12]$/,'vln'),l=same.at(-1);if(l&&l.root===root&&st.all===1)l.b=k;else same.push({root,a:k,b:k})});
     for(const g of same)if(g.b>g.a){const a=tops[g.a],b=tops[g.b]+4;line(-1.75,a,b,.15);for(const y of [a,b])abs({k:'l',x1:-1.75,y1:y,x2:-1.15,y2:y,w:.15},x0,0)}
     const size=nameSize(unit);s.shown.forEach((st,k)=>{if(st.i)return;const mid=(tops[k]+tops[k+(st.all>1&&s.shown[k+1]?.part===st.part?1:0)]+4)/2,full=s.first,t=full?nameOf(st):readingOf(st.part).abbr,limit=full?30:16,z=Math.min(size*(full?1:.95),size*limit/Math.max(1,tw(t,size))),tone=full?inTone(st.part):'',x=-2.6;abs({k:'t',t,x,y:mid+(tone?-.15:z*.35),s:z,style:'regular',anchor:1},x0,0);if(tone)abs({k:'t',t:tone,x,y:mid+z*.8+.1,s:z*.8,style:'regular',anchor:1},x0,0)});
   }
   function brace(a,b,x){const m=(a+b)/2,h=(b-a)/2,w=1.15,t=.42;abs({k:'p',ops:[['M',x,a],['C',x-w*1.05,a+h*.32,x-w*.05,a+h*.68,x-w,m],['C',x-w*.05,b-h*.68,x-w*1.05,b-h*.32,x,b],['C',x-w*1.05-t,b-h*.36,x-w*.05-t*.9,b-h*.66,x-w,m],['C',x-w*.05-t*.9,a+h*.66,x-w*1.05-t,a+h*.36,x,a]]},x0,0)}
 }
 // What the reader of the settings should know: where pages turn, and how they fit.
 const turns=isPart?made.pages.slice(0,-1).map((l,p)=>({after:p+1,bar:cells[l.at(-1).j-1].to,seconds:Math.round(calm[l.at(-1).j]*10)/10,turn:made.pages.length>2&&(o.start==='left'?p%2===1:o.start!=='none'&&p%2===0)})):[];
 for(const t of turns)if(t.turn&&t.seconds<1.5)said.push(t.after+'ページ目の終わり（第'+t.bar+'小節）に、めくれる休みがありません。用紙か五線の大きさを変えるか、2枚を並べてください。');
 return {pages,staff,size:o.size??(size===papers.A3?'A3':'A4'),wide:!!o.wide,turns,notes:said,title:piece.title+(isPart?'　'+chosen[0].name:'　総譜'),cues:[...cueAt].filter(([,c])=>c.first).map(([b,c])=>({bar:b,from:c.part.name}))};
}
/** The same instructions with every glyph as an outline or an advance, for writers. */
export function glyphsOf(item,fonts){
 if(item.k==='g'){const g=fonts.music.gid(item.u);return [{font:fonts.music,size:item.s,x:item.x,y:item.y,glyphs:[[g,item.u]]}]}
 const runs=textRuns(fonts[item.style],item.t),w=runs.reduce((s,r)=>s+r.width,0)*item.s;let x=item.x-w*item.anchor;return runs.map(r=>{const q={font:r.font,size:item.s,x,y:item.y,glyphs:r.glyphs};x+=r.width*item.s;return q});
}
