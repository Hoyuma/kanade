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
     if(stem)p<34?line(x+.55*space,y-3.3*space,y):line(x-.62*space,y,y+3.3*space);
     for(let q=30-2;q>=p;q-=2)for(let a=-11;a<=11;a++){dot(x+a,yOf(q));dot(x+a,yOf(q)+1)}
   },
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
