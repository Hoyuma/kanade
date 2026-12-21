import test from 'node:test';
import assert from 'node:assert/strict';
import {study,xml,resize,tone} from '../app/score.mjs';
import {check,spans,addTriplet,changeMeter,sum,setSlur,advance,groups} from '../app/model.mjs';
import {pos,trace} from '../app/ink.mjs';
import {layout,system,locate} from '../app/system.mjs';
import {createScore,annotation} from '../app/document.mjs';
import {portable,unpack,attachSource} from '../app/transfer.mjs';
import {board,palette,strip} from '../app/ui.mjs';
const fixture=()=>({title:'test',part:'vn',genre:'test',concert:'sample',bass:false,bars:study(),meters:Array(8).fill('4/4'),clefs:Array(8).fill(false),boxes:{},notes:[]});
test('systems share one uninterrupted staff',()=>{
 const c=fixture(),g=layout(c,[0,1,2,3],4);
 assert.deepEqual(g.bars.map(b=>b.clef),[true,false,false,false]);
 for(let i=1;i<4;i++)assert.equal(g.bars[i].x,g.bars[i-1].x+g.bars[i-1].w);
 const row2=layout(c,[4,5,6,7],4);
 assert.equal(row2.bars[0].clef,true);assert.equal(row2.bars.some(b=>b.meter),false);
 assert.equal(system(c,g,0,0).match(/class="hit"/g).length,16)
});
test('only changes repeat clef and time',()=>{
 const c=fixture();c.clefs.fill(true,2);c.meters.fill('3/4',2);
 const g=layout(c,[0,1,2,3],4);
 for(const k of ['clef','meter'])assert.deepEqual(g.bars.map(b=>b[k]),[true,false,true,false])
});
test('same note relative position after a wrap introduces a clef',()=>{
 const c=fixture(),g=layout(c,[0,1,2,3],4),after=layout(c,[2,3],2);
 const p=g.notes[8],q=locate(g,p.x,p.y);
 assert.equal(q.at,2);assert.equal(q.j,0);
 assert.ok(Math.abs(pos(after,q)[0]-after.notes[0].x)<1e-6);assert.equal(pos(after,q)[1],after.notes[0].y);
 assert.equal(trace(layout(c,[4],1),[q]),'')
});
test('systems and partial last page',()=>{
 assert.deepEqual(groups(4,9,3,2),[[4,5,6],[7,8]]);
 for(const [unit,step] of [['bar',1],['row',3],['page',6]]){
 assert.equal(advance(0,9,unit,3,2,1),step);assert.equal(advance(step,9,unit,3,2,-1),0)
 }
});
test('triplets keep time and export 3:2',()=>{
 const c=fixture();addTriplet(c.bars[0],0);assert.ok(check(c.bars));assert.equal(sum(c.bars[0]),8);
 const s=xml(c);assert.equal(s.match(/<actual-notes>3/g).length,3);assert.ok(s.includes('<duration>4</duration>'));
 assert.throws(()=>resize(c.bars[0],1,4));c.bars[0][2].tri=0;assert.equal(check(c.bars),false)
});
test('mixed ties and slurs across bar lines',()=>{
 const c=fixture();c.bars[0][3].tie=true;
 setSlur(c.bars,c.bars[0][1],c.bars[1][2]);
 assert.equal(spans(c.bars).length,2);
 assert.match(xml(c),/<tied type="stop"/);assert.match(xml(c),/<slur type="start"/);
 c.bars[1][0].a=1;assert.equal(check(c.bars),false)
});
test('reject an incomplete slur',()=>{
 const c=fixture();c.bars[2][1].slur='start';assert.equal(check(c.bars),false)
});
test('compact measures can only discard rests',()=>{
 const c=fixture();assert.throws(()=>changeMeter(c,0,'3/4'));
 c.bars[0][3].r=true;changeMeter(c,0,'3/4');assert.ok(check(c.bars,c.meters));assert.match(xml(c),/<beats>3/);
 changeMeter(c,0,'4/4');assert.ok(c.bars[0].at(-1).r)
});
test('16th division fills exactly with rests',()=>{
 const b=[tone(30,8)];resize(b,0,.5);assert.equal(sum(b),8);assert.ok(check([b]))
});
test('ornaments, bow direction, finger and grace preserve separate data',()=>{
 const c=fixture();Object.assign(c.bars[0][0],{grace:1,bow:'up-bow',art:'turn',finger:'2',wedge:'diminuendo'});
 for(const s of ['<grace','<up-bow','<turn','<fingering>2','<wedge type="diminuendo"'])assert.ok(xml(c).includes(s));
});
test('no notation menus or per-measure cards',()=>{
 const c=fixture(),u={cols:4,rows:2};
 assert.doesNotMatch(strip(c,u,0,0)+palette(c,u,0,0),/<select/);
 assert.equal(board(c,u,0,0,0,'edit',false).list.length,2);
});
test('portable file excludes original by default and clones notes',async()=>{
 const c=await attachSource(createScore(fixture()),new File(['content'],'secret-name'));c.notes=annotation(c,{at:1,j:0,bpm:90,points:[{at:1,x:.6,y:-20}]});
 const packet=await portable(c);assert.ok(!(await packet.text()).includes('secret-name'));
 const {x,file}=await unpack(packet);assert.ok(x.id);assert.deepEqual(x.notes,c.notes);assert.equal(file,undefined)
});
test('optional original is a single separate file',async()=>{
 const f=new File(['content'],'synthetic.png',{type:'image/png'});
 const c=await attachSource(createScore(fixture()),f),packet=await portable(c,f);
 const {file}=await unpack(packet);assert.equal(await file.text(),'content');
 await assert.rejects(unpack(packet.slice(0,-1)))
});
test('reject malformed import',async()=>{
 const c=createScore(fixture()),packet=await portable(c);
 await assert.rejects(unpack(new Blob([(await packet.text()).replace('mf','<>')])));
 c.bars[0][0].dyn='<img>';await assert.rejects(portable(c));
});
