// 書き込みがどの小節のものになるか。行の折り返しが変わっても、音のそばに残ること。
import test from 'node:test';
import assert from 'node:assert/strict';
import {anchor,landing,moveBy,pathsOf,settle} from '../app/ink-place.mjs';
import {markOf} from '../app/ink-facts.mjs';
/** rows of bar widths → the map that a score view gives. One staff; top: distance from row to row. */
function page(rows,top=150,sp=10){
 const cells=[];let bar=0;rows.forEach((r,k)=>{let x=80;const end=80+r.reduce((a,b)=>a+b,0);for(const w of r){cells.push({bar:++bar,x,w,y:60+k*top,sp,end});x+=w}});
 return {sp,place:m=>cells.find(c=>c.bar===m.bar&&m.part==='v')??null,
   find(x,y){const row=[...new Set(cells.map(c=>c.y))].sort((a,b)=>Math.max(a-y,y-a-40,0)-Math.max(b-y,y-b-40,0))[0],l=cells.filter(c=>c.y===row),c=l.findLast(c=>x>=c.x)??l[0];return {part:'v',staff:0,row,bar:c.bar,u:(x-c.x)/c.w,v:(y-c.y)/sp}}};
}
const line=(x0,y0,x1,y1,n=30)=>Array.from({length:n+1},(_,i)=>[x0+(x1-x0)*i/n,y0+(y1-y0)*i/n]),flat=l=>l.flat(),near=(a,b,by=.6)=>assert.ok(a.length===b.length&&a.every((p,i)=>Math.hypot(p[0]-b[i][0],p[1]-b[i][1])<by),JSON.stringify([a.slice(0,3),b.slice(0,3)]));
const full=m=>markOf({id:'k-1',kind:'pen',color:0,at:'t',...m});
test('a long line looks the same when it is let go, and follows its bars when the rows break elsewhere',()=>{
 const a=page([[100,200,150],[200,250]]),px=line(120,115,500,125),m=full(anchor(a,px));assert.deepEqual([m.bar,m.span],[1,2]);
 const same=flat(pathsOf(a,m));for(const [x,y] of same)assert.ok(Math.abs(y-(115+(x-120)/38))<.6,'同じ紙面では動かない');assert.ok(Math.abs(same[0][0]-120)<.5&&Math.abs(same.at(-1)[0]-500)<.5);
 // 小節3だけが次の行へ
 const b=page([[180,260],[300,100,60]],120),l=pathsOf(b,m);assert.equal(l.length,2);assert.ok(Math.abs(l[0].at(-1)[0]-520)<.5&&Math.abs(l[1][0][0]-80)<.5,'行の終わりで切れ、次の行の頭から続く');
 assert.ok(l[0].every(p=>p[1]<180)&&l[1].every(p=>p[1]>180));
 // 次のページにある小節の分は、そのページで出る
 const c=page([[180,260]]);assert.equal(pathsOf(c,m).length,1);
 // 逆向きに引いた線も同じ
 const back=anchor(a,[...px].reverse());assert.deepEqual([back.bar,back.span],[1,2]);assert.equal(pathsOf(b,back).length,2);
});
test('a small sign over a bar line stays in one piece, and strokes of one word stay together',()=>{
 const a=page([[200,200,200]]),ring=Array.from({length:30},(_,i)=>[290+22*Math.cos(i/4.6),60+22*Math.sin(i/4.6)]),m=anchor(a,ring);assert.equal(m.span,undefined);near(flat(pathsOf(a,m)),ring);
 const first={...anchor(a,line(250,40,262,60)),box:[250,40,262,60]},second=anchor(a,line(284,40,296,60),first);assert.equal(first.bar,1);assert.equal(second.bar,1,'隣の小節に少し入っても、同じ言葉');assert.equal(anchor(a,line(284,40,296,60)).bar,2);
});
test('a mark belongs to the staff it is nearest to, also between rows that are close or far apart',()=>{
 for(const top of [90,150,260]){const a=page([[300,300],[300,300]],top),y=60+40,gap=top-40;assert.equal(anchor(a,line(100,y+gap*.3,130,y+gap*.35)).bar,1);assert.equal(anchor(a,line(100,y+gap*.65,130,y+gap*.7)).bar,3)}
 // 書き始めだけが上の段に寄っていても、大半がある段のもの
 const a=page([[300,300],[300,300]]);assert.equal(anchor(a,line(100,140,160,250)).bar,3);
});
test('lines of older versions stay where they are, and go on in the next row when they would run off',()=>{
 const m={part:'v',staff:0,bar:1,points:line(0,1,2.5,1).map(p=>p)},a=page([[200,100,300]]);near(flat(pathsOf(a,m)),m.points.map(([u,v])=>[80+u*200,60+v*10]));
 assert.equal(pathsOf(page([[200,100],[300]]),m).length,2);
});
const text=(bar,u,v=-1)=>({id:'k-1',kind:'text',part:'v',staff:0,bar,u,v,text:'息'}),to=bar=>({part:'v',staff:0,bar});
test('chosen marks go to their place in the right bar',()=>{
 const a=page([[200,200],[200,200]]),one=(m,b)=>{const [r]=settle(a,[m],to(b),4);return [r.bar,r.u,r.v]};
 assert.deepEqual(one(text(1,1.3),2),[2,.3,-1],'隣の小節から数えていたものは、見えている所のまま');assert.deepEqual(one(text(2,1.4),3),[3,.4,-1],'前の行の続きに出ていたものは、次の行の元の場所へ');
 assert.deepEqual(one(text(2,.4),3),[3,.4,-1]);assert.deepEqual(one(text(1,.5,16),3),[3,.5,-2.5],'下の段まで離れていたものは、五線のすぐ上へ');assert.deepEqual(one(text(3,.5),3),[3,.5,-1]);
 const ring={kind:'pen',part:'v',staff:0,bar:2,points:[[.8,0],[1.05,1]]},[r]=settle(a,[ring],to(3),4);assert.ok(r.points.every(([u])=>u>=0&&u<=1)&&Math.abs(r.points[1][0]-r.points[0][0]-.25)<.002,'形は変えず、小節の中に収める');
 const two=settle(a,[text(2,.1),{kind:'pen',part:'v',staff:0,bar:2,points:[[.2,0],[.4,1]]}],to(4),4);assert.deepEqual(two.map(m=>m.bar),[4,4]);assert.deepEqual([two[0].u,two[1].points],[.1,[[.2,0],[.4,1]]]);
 // 行が変わって離れ離れになった言葉
 const torn=settle(a,[text(2,.9),text(3,.05)],to(3),4);assert.ok(Math.abs(torn[1].u-torn[0].u-.15)<.002&&torn[0].u>=0,JSON.stringify(torn));
 const [long]=settle(a,[{kind:'pen',part:'v',staff:0,bar:1,span:3,points:[[0,0],[3.5,0]]}],to(3),4);assert.deepEqual([long.bar,long.span],[3,1]);
});
test('drawing marks aside keeps their bar, until they are clearly in another one',()=>{
 const a=page([[200,200],[200,200]]),t=text(1,.5),[near]=moveBy(a,[t],120,5);assert.deepEqual([near.bar,near.u,near.v],[1,1.1,-.5]);assert.equal(landing(a,[t],120,5),null);
 assert.deepEqual(landing(a,[t],250,0),to(2));const [far]=moveBy(a,[t],250,0);assert.deepEqual([far.bar,far.u],[2,.75]);const [down]=moveBy(a,[t],0,150);assert.deepEqual([down.bar,down.u,down.v],[3,.5,-1]);
 const l={kind:'pen',part:'v',staff:0,bar:1,span:1,points:[[.1,-1],[.5,-1],[1.5,-1]]},[m]=moveBy(a,[l],20,10);assert.deepEqual([m.bar,m.span],[1,1]);near2(pathsOf(a,m).flat(),pathsOf(a,l).flat().map(([x,y])=>[x+20,y+10]));
 assert.deepEqual(moveBy(page([[200]]),[text(3,.5)],9,9),[],'ほかのページのものは動かさない');
});
function near2(a,b){const ends=l=>[l[0],l.at(-1)];near(ends(a),ends(b))}
test('what is not known is left out, and the length of a line is checked',()=>{
 const m={part:'v',staff:0,bar:1,points:[[0,0],[1,1]]};assert.equal(full({...m,span:3}).span,3);for(const span of [0,-1,1.5,'2',null])assert.equal('span' in full({...m,span}),false);
});
