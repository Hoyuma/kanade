import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inkOf,alignMeasure,alignBar,alignable,place,enough} from '../app/align.mjs';
import {createScore,finishEdit,validate} from '../app/document.mjs';
import {region,notePoint} from '../app/alignment.mjs';
import {prove} from '../app/prove.mjs';
import {answer,resultData,reviewCoverage} from '../app/jobs.mjs';

const n=(p,d,x={})=>({p,d,r:false,a:0,art:'',dyn:'',finger:'',...x}),z=d=>n(30,d,{r:true});
// A page drawn by hand: one staff, heads, stems and accidentals.
function paper({w=700,h=300,space=12,top=120,tilt=0}={}){
 const data=new Uint8ClampedArray(w*h).fill(245),dot=(x,y)=>{x=Math.round(x);y=Math.round(y+tilt*x);if(x>=0&&x<w&&y>=0&&y<h)data[y*w+x]=20},yOf=p=>top+(4-(p-30)/2)*space;
 for(let k=0;k<5;k++)for(let x=20;x<680;x++){dot(x,top+k*space);dot(x,top+k*space+1)}
 const line=(x,a,b,t=2)=>{for(let y=a;y<=b;y+=.5)for(let q=0;q<t;q++)dot(x+q,y)};
 line(20,top,top+4*space);line(678,top,top+4*space);
 return {page:()=>inkOf({width:w,height:h,data}),r:region({page:1,x:20/w,y:40/h,w:660/w,h:220/h,staffTop:top/h,staffSpace:space/h}),at:x=>(x-20)/660,
   head(x,p,open=false,stem=true){
     const y=yOf(p);
     for(let b=-10;b<=10;b+=.5)for(let a=-12;a<=12;a+=.5){const c=.34,u=(a*Math.cos(c)-b*Math.sin(c))/(.64*space),v=(a*Math.sin(c)+b*Math.cos(c))/(.45*space),e=Math.hypot(u,v);if(e<=1&&(!open||e>.68))dot(x+a,y+b)}
     if(stem)(stem===true?p<34:stem==='up')?line(x+.55*space,y-3.3*space,y):line(x-.62*space,y,y+3.3*space);
     for(let q=30-2;q>=p;q-=2)for(let a=-11;a<=11;a++){dot(x+a,yOf(q));dot(x+a,yOf(q)+1)}
   },
   // A flag: from the end of the stem, always to the right and back to the head.
   flag(x,p,up=true){const X=up?x+.55*space:x-.62*space,y=yOf(p)+(up?-3.3:3.3)*space,s=up?1:-1;for(let q=0;q<=1;q+=.01)for(let t=0;t<6-3*q;t+=.5)dot(X+q*.95*space,y+s*(q*1.5*space+t))},
   // The rest of an eighth, v staff spaces under the top line.
   rest(x,v=2){const y=top+v*space;for(let b=-4;b<=4;b++)for(let a=-4;a<=4;a++)if(Math.hypot(a,b)<=3)dot(x-.33*space+a,y-.6*space+b);for(let q=0;q<=1;q+=.02)for(let t=0;t<2;t+=.5){dot(x+(.4-.5*q)*space+t,y+(-.65+1.6*q)*space);dot(x+(-.3+.7*q)*space,y+(-.45-.1*q)*space+t)}},
   block(x,v,up){for(let a=-.6*space;a<=.6*space;a++)for(let b=0;b<=.45*space;b++)dot(x+a,top+v*space+(up?-b:b))},
   // Worn print: specks of white everywhere, a rough staff, and dust.
   worn(share=.05){let r=7;const next=()=>(r=r*16807%2147483647)/2147483647;for(let k=0;k<data.length;k++)if(data[k]<128?next()<share:next()<.0008)data[k]=data[k]<128?245:20;return this},
   beam(a,b,p,rows=1){const y=yOf(p)-3.3*space;for(let r=0;r<rows;r++)for(let x=a+.55*space;x<=b+.55*space+1;x+=.5)for(let q=0;q<6;q++)dot(x,y+r*9+q)},
   dot(x,p){const y=yOf(p)-(p%2?0:.5*space);for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++)dot(x+a+1.25*space,y+b)},
   natural(x,p){const y=yOf(p);line(x-3,y-17,y+7);line(x+3,y-7,y+17);for(let a=-3;a<=4;a++)for(let q=0;q<3;q++){dot(x+a,y-6-a/3+q);dot(x+a,y+6-a/3+q)}}};
}
const close=(a,b,t=.006)=>assert.ok(Math.abs(a-b)<t,a+' ≠ '+b);

test('Heads are found at their printed place, black, open and in chords',()=>{
 const s=paper();s.head(120,33);s.head(230,36);s.head(300,31,true);s.head(520,30);s.head(520,34,false,false);
 const f=alignMeasure(s.page(),s.r,[n(33,1),n(36,1),n(31,4),n(30,2,{chord:[{p:34,a:0}]})]);
 assert.ok(f.sure>enough,JSON.stringify(f.scores));[120,230,300,520].forEach((x,j)=>close(f.u[j],s.at(x)));
});
test('Order and spacing decide between equal notes, rests get no place of their own',()=>{
 const s=paper();for(const x of [100,180,420,500])s.head(x,32);
 const f=alignMeasure(s.page(),s.r,[n(32,1),n(32,1),z(4),n(32,1),n(32,1)]);
 assert.deepEqual(f.u.map(v=>v==null),[false,false,true,false,false]);[100,180,420,500].forEach((x,k)=>close(f.u[[0,1,3,4][k]],s.at(x)));
});
test('A sign in front of a note is not taken for the note',()=>{
 const s=paper();s.natural(150,33);s.head(190,33,true);s.natural(400,31);s.head(440,31,true);
 const f=alignMeasure(s.page(),s.r,[n(33,4),n(31,4)]);
 assert.ok(f.sure>enough);close(f.u[0],s.at(190));close(f.u[1],s.at(440));
});
test('A staff that is not level still gives the right heights',()=>{
 const s=paper({tilt:.012});for(const [x,p] of [[90,31],[250,34],[420,29],[620,35]])s.head(x,p);
 const f=alignMeasure(s.page(),s.r,[n(31,2),n(34,2),n(29,2),n(35,2)]);
 assert.ok(f.sure>enough,JSON.stringify(f.scores));[90,250,420,620].forEach((x,j)=>close(f.u[j],s.at(x)));
});
test('Nothing moves when the music does not match the print',()=>{
 const s=paper();for(const x of [100,220,340,460])s.head(x,33);
 const m=events=>({events,regions:[s.r],candidates:[]}),page=s.page();
 assert.equal(alignBar(page,m([n(33,2),n(33,2),n(33,2),n(33,2)]),30).state,'fit');
 assert.deepEqual(alignBar(page,m([n(33,2),n(33,2),n(33,4)]),30).state==='fit',false);
 assert.equal(alignBar(page,m([n(40,2),n(27,2),n(40,4)]),30).state,'unseen');
 assert.equal(alignBar(page,m([z(8)]),30).state,'rest');
 assert.equal(alignBar(paper().page(),m([n(33,8)]),30).state,'unseen');
});
test('Taking the positions over keeps the music, and stale results are refused',()=>{
 const c=createScore({title:'S',part:'p',genre:'g',concert:'c',bass:false,bars:[[n(33,2),z(2),n(34,4)],[z(8)]]});
 c.sourceId='s-1';c.measures[0].regions=[region({page:1,x:.1,y:.1,w:.3,h:.1},'manual')];validate(c);
 assert.deepEqual([alignable(c,0),alignable(c,1)],['','frame']);
 const music=()=>JSON.stringify(c.bars.map(b=>b.map(({u,...n})=>n))),was=music(),before=structuredClone({measures:c.measures,notes:c.notes,bass:c.bass});
 place(c,new Map([[c.measures[0].id,[.2,null,.7]]]));finishEdit(c,before,false);
 assert.equal(music(),was);const at=c.bars[0].map((_,j)=>notePoint(c.bars[0],j,false).u);
 assert.deepEqual([at[0],at[2]],[.2,.7]);assert.ok(at[1]>.2&&at[1]<.7);
 assert.throws(()=>place(c,new Map([[c.measures[0].id,[.2]]])),/もう一度/);
});

// 4 8 8 2 in 4/4: heads, a beam, an open head.
function printed(){
 const s=paper();s.head(120,31);s.head(260,32);s.head(330,32);s.beam(260,330,32);s.head(480,33,true);
 return s;
}
const music=(events,x={})=>({clef:false,fifths:0,meter:'4/4',events,...x});
const judge=(s,m)=>prove(s.page(),{...m,regions:[],candidates:[s.r]});
test('A measure is proved only when everything printed agrees',()=>{
 const s=printed(),ok=[n(31,2),n(32,1),n(32,1),n(33,4)];
 assert.deepEqual(judge(s,music(ok)),{proved:true});
 for(const [why,events] of Object.entries({
   'wrong height':[n(31,2),n(33,1),n(32,1),n(33,4)],
   'missing note':[n(31,2),n(32,2),n(33,4)],
   'note too many':[n(31,2),n(32,1),n(32,1),n(33,2),n(33,2)],
   'an accidental that is not printed':[n(31,2),n(32,1,{a:1}),n(32,1,{a:1}),n(33,4)],
   'a bar that is not full':[n(31,1),n(32,1),n(32,1),n(33,4)],
   'a black head for an open one':[n(31,4),n(32,1),n(32,1),n(33,2)],
 }))assert.ok(!judge(s,music(events)).proved,why);
 // The same notes under a key signature need natural signs.
 assert.ok(!judge(s,music([n(31,2),n(32,1),n(32,1),n(33,4)],{fifths:7})).proved);
 // Anything the print cannot settle is left to the player.
 assert.deepEqual(judge(s,music(ok,{layers:{2:[]}})),{});
 assert.deepEqual(judge(s,music(ok.map((e,j)=>j?e:{...e,graces:[{p:31}]}))),{});
});
// The answer for the music as printed, and for music that differs in one thing.
function onlyThis(draw,right,wrong,x={}){
 const s=paper();draw(s);const page=s.page(),run=m=>prove(page,{...music(m.voices?.[0]??m.events??m,x),...(m.voices?{voices:m.voices}:{}),regions:[],candidates:[s.r]});
 assert.deepEqual(run(right),{proved:true},'as printed');
 for(const [why,m] of Object.entries(wrong))assert.ok(!run(m).proved,why);
}
const at=(...list)=>{let t=0;return list.map(e=>{const o={t,...e};t=o.t+e.d*(e.ratio?e.ratio[1]/e.ratio[0]:1);return o})};
test('Two voices are read by their own stems, lengths and heights',()=>{
 // Above: quarter, quarter, half. Below: half, quarter, quarter.
 const up=at(n(36,2),n(35,2),n(37,4)),low=at(n(30,4),n(31,2),n(29,2)),two=(a,b)=>({voices:[a,b]}),change=(list,j,x)=>list.map((e,k)=>k===j?{...e,...x}:e);
 const draw=s=>{s.head(100,36,false,'up');s.head(100,30,true,'down');s.head(240,35,false,'up');s.head(380,37,true,'up');s.head(380,31,false,'down');s.head(540,29,false,'down')};
 onlyThis(draw,two(up,low),{
   'the voices are exchanged':two(low,up),
   'a note of the lower voice is missing':two(up,[low[0],low[2]]),
   'a note of the upper voice is missing':two([up[0],up[2]],low),
   'the lower voice is a step off':two(up,change(low,1,{p:32})),
   'the upper voice is a step off':two(change(up,1,{p:34}),low),
   'an open head for a black one':two(up,at(n(30,2),n(30,2),n(31,2),n(29,2))),
   'a note that is not printed':two(up,change(low,2,{chord:[{p:33,a:0}]})),
   'an accidental that is not printed':two(change(up,1,{a:1}),low),
   'a note in the other voice':two(change(up,2,{chord:[{p:31,a:0}]}),[low[0],low[2]]),
   'neither voice fills the bar':two(up.slice(0,2),low.slice(0,2)),
   'one voice only':at(n(36,2),n(35,2),n(37,4)),
 });
});
test('Rests of two voices, and heads set beside each other',()=>{
 // The lower voice rests in its own place. The upper one goes on.
 const up=at(n(37,2),n(36,2)),low=at(z(1),n(31,1),n(30,2)),draw=rest=>s=>{s.head(110,37,false,'up');if(rest)s.rest(110,4);s.head(250,31,false,'down');s.flag(250,31,false);s.head(420,36,false,'up');s.head(420,30,false,'down')};
 const m=(a,b)=>({voices:[a,b]});
 onlyThis(draw(true),m(up,low),{'the rest is left out though it is printed':m(up,low.slice(1)),'a quarter for the eighth':m(up,at(z(2),n(31,2),n(30,2)))},{meter:'2/4'});
 // Printed without its rest: the result may leave it out, but not claim it.
 onlyThis(draw(false),m(up,low.slice(1)),{'a rest that is not printed':m(up,low)},{meter:'2/4'});
 // A second: the heads stand side by side.
 const a=at(n(34,2),n(36,2)),b=at(n(33,2),n(31,2));
 onlyThis(s=>{s.head(150,34,false,'up');s.head(164,33,false,'down');s.head(420,36,false,'up');s.head(420,31,false,'down')},m(a,b),{'one head only':m(a,b.slice(1)),'a unison':m(a,at(n(34,2),n(31,2)))},{meter:'2/4'});
});
test('Beams, flags and dots are read in worn print, and wrong lengths are not',()=>{
 const draw=share=>s=>{
   s.head(90,33);s.dot(90,33);s.head(200,32);s.flag(200,32);
   s.head(320,31);s.head(390,31);s.beam(320,390,31,2);s.head(470,32);s.beam(390,470,31,1);s.head(560,36);s.dot(560,36);s.head(640,35);s.flag(640,35,false);s.worn(share);
 };
 const right=[n(33,3),n(32,1),n(31,.5),n(31,.5),n(32,1),n(36,3),n(35,1)],x={meter:'10/8'},but=(j,d,k,e)=>right.map((o,i)=>i===j?{...o,d}:i===k?{...o,d:e}:o);
 for(const share of [0,.03,.05])onlyThis(draw(share),right,{
   'no dot, and a flag too few':but(0,2,1,2),
   'a dot on the wrong note':but(4,1.5,3,.25),
   'eighths for sixteenths':but(2,1,3,1),
   'a sixteenth too many':but(4,.5,2,1),
   'two dots':but(5,3.5,6,.5),
 },x);
});
test('A missing head is seen on the stem, also where the stem is broken',()=>{
 const x={meter:'2/4'},right=[n(31,2,{chord:[{p:35,a:0}]}),n(33,2)];
 onlyThis(s=>{s.head(180,31,false,'up');s.head(180,35,false,'up');s.head(420,33);s.worn(.03)},right,{
   'the lower head alone':[n(31,2),n(33,2)],'the upper head alone':[n(35,2),n(33,2)],
   'a head between':[n(31,2,{chord:[{p:33,a:0},{p:35,a:0}]}),n(33,2)],'a step off':[n(31,2,{chord:[{p:34,a:0}]}),n(33,2)],
 },x);
});
test('A tremolo is left to the player, a bar of rest is not',()=>{
 const s=paper();s.head(330,33,true);for(let r=0;r<2;r++)for(let a=-8;a<=8;a++)s.block(330+.55*12+a*.4,1.2+r*.8-a*.03,true);
 assert.ok(!judge(s,music([n(33,4)],{meter:'2/4'})).proved);
 const e=paper();e.block(340,1,false);
 assert.deepEqual(judge(e,music([z(8)],{whole:true})),{proved:true});
 const f=paper();f.block(340,1,false);f.head(340,29,false,'down');
 assert.ok(!judge(f,music([z(8)],{whole:true})).proved,'a note under the rest');
 assert.ok(!judge(paper(),music([z(8)],{whole:true})).proved,'nothing printed');
});
test('Readable lengths become a hint, never a change',()=>{
 const events=[n(31,1),n(32,2),n(32,1),n(33,4)],was=structuredClone(events),f=judge(printed(),music(events));
 assert.equal(f.hint,'原譜では、1番目が4分音符、2番目が8分音符に見えます');assert.ok(!f.proved);assert.deepEqual(events,was);
});
test('Only questions about what was compared are answered',()=>{
 const box={page:1,x:.1,y:.1,w:.2,h:.1},data=(...findings)=>{
   const reasons=[...new Set(findings.map(f=>f[1]))];
   return resultData({xml:'<score-partwise/>',report:[],skipped:[],holds:[...new Set(findings.map(f=>f[0]))].sort(),boxes:{0:box,1:box,2:box},assessment:{version:2,revision:'a'.repeat(64),mapped:true,uncertainFrom:null,intervals:[[0,1,'pending'],[1,1,'checked'],[2,1,'checked']],reasons,findings:findings.map(([i,t])=>[i,reasons.indexOf(t)])}});
 };
 const length='音価を推定しました。確認してください',tie='タイの有無が2通りの読み取りで異なります',pitch='2通りの読み取りで音が異なります',key='調号が異なります。原譜で確認してください';
 const run=(...f)=>{const d=data(...f),before=reviewCoverage(d,3).local.size;answer(d,{proved:new Set([0,1]),hints:new Map([[2,'原譜では、手がかり']])});return [before,reviewCoverage(d,3)]};
 let [before,now]=run([0,length],[1,length],[1,tie],[2,length]);
 assert.equal(before,3);assert.deepEqual(now.cleared,[0]);assert.deepEqual([...now.local.keys()].sort(),[1,2]);
 assert.ok(now.local.get(1).has(length)&&now.local.get(1).has(tie));assert.equal([...now.local.get(2)][0],'原譜では、手がかり');assert.match(now.summary,/省略 1 小節/);
 assert.deepEqual(run([0,pitch],[2,length])[1].cleared,[0]);
 assert.deepEqual(run([0,pitch],[2,key])[1].cleared,[]);
});
