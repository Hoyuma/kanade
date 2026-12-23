import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createScore,finishEdit,validate} from '../app/document.mjs';
import {sum} from '../app/model.mjs';
import {joinPlan,joinBars,splitBar,removeBars,setRest,splitPoints} from '../app/bar-repair.mjs';
import {region,onPage} from '../app/alignment.mjs';
import {outstanding,reviewAudit} from '../app/rehearsal.mjs';
import {insertBlank,insertEmpty} from '../app/bar-ops.mjs';

const h='a'.repeat(64);
const n=(p,d,x={})=>({p,d,r:false,a:0,art:'',dyn:'',finger:'',...x});
const z=d=>n(30,d,{r:true});
function song(bars,meter='4/4'){
 const c=createScore({title:'S',part:'p',genre:'g',concert:'c',bass:false,bars,meters:bars.map(()=>meter)});
 c.sourceId='s-x';c.sourceHash=h;
 c.measures.forEach((m,i)=>m.regions=[region({page:1,x:.05+i*.1,y:.1,w:.1,h:.1},'manual')]);
 return validate(c);
}
const text=m=>m.events.map(e=>(e.r?'z':e.p)+':'+e.d).join(' ');
function edited(c,change){const before=structuredClone({measures:c.measures,notes:c.notes,bass:c.bass});change();finishEdit(c,before);return c}

test('Join two half-read measures, keep every note and one frame',()=>{
 const c=song([[n(30,4),z(4)],[n(32,2),n(33,2),z(4)],[n(34,8)]]);
 const plan=joinPlan(c,0,1);
 assert.equal(plan.guess,'notes');
 edited(c,()=>joinBars(c,0,1,plan.presets.notes));
 assert.equal(text(c.measures[0]),'30:4 32:2 33:2');
 assert.equal(c.measures.length,2);
 assert.deepEqual(c.measures.map(m=>m.number),['1','2']);
 const [r]=c.measures[0].regions;assert.equal(c.measures[0].regions.length,1);
 assert.ok(Math.abs(r.x-.05)<1e-9&&Math.abs(r.w-.2)<1e-9);
});
test('Joining drops chosen notes, mends ties and slurs, fills with rests',()=>{
 const c=song([[n(30,4,{slur:'start'}),n(31,4,{tie:true})],[n(31,4),n(32,4,{slur:'stop'})],[n(34,8)]]);
 const plan=joinPlan(c,0,1);
 assert.equal(plan.guess,'first');
 const ids=new Set([c.bars[0][1].id]);
 edited(c,()=>joinBars(c,0,1,ids));
 assert.equal(text(c.measures[0]),'31:4 z:4');
 assert.ok(c.bars.flat().every(e=>!e.slur&&!e.tie));
});
test('Refuse too many beats and a torn triplet, and leave the caller to restore',()=>{
 const c=song([[n(30,8)],[n(31,8)]]);
 assert.throws(()=>joinBars(c,0,1,new Set(c.bars.flat().map(e=>e.id))),/拍数を超えて/);
 const t=song([[n(30,1,{tri:1}),n(30,1,{tri:2}),n(30,1,{tri:3}),n(31,2),n(31,4)],[z(8)]]);
 assert.throws(()=>joinBars(t,0,1,new Set([t.bars[0][0].id])),/連符/);
 assert.deepEqual(splitPoints(t.measures[0]),[0,3,4,5]);
});
test('Three measures join in one step and carry layers, signs, notes and findings',()=>{
 const c=song([[n(30,2),z(2),z(4)],[n(31,2),z(2),z(4)],[n(32,2),z(2),z(4)],[z(8)]]);
 c.measures[1].layers={2:[n(28,8,{id:'n-l'})]};c.measures[2].signs={fine:'1'};c.measures[1].request='メモ';
 c.notes=[{id:'a-1',measureId:c.measures[2].id,u:.5,v:0,text:'x',color:0,bpm:76,layer:'edit'}];
 c.measures[0].recognition={id:'j',attempt:1,hash:h,remote:false,resultHash:h,editionHash:h,audit:{source:'s-x',revision:'r',base:h,summary:'',global:[],groups:[{reason:'拍数',ids:[c.measures[2].id]}],unverified:true,seen:[]}};
 validate(c);
 edited(c,()=>joinBars(c,0,2,joinPlan(c,0,2).presets.notes));
 const m=c.measures[0];
 assert.equal(text(m),'30:2 31:2 32:2 z:2');
 assert.equal(sum(m.layers[2]),8);assert.equal(m.signs.fine,'1');assert.equal(m.request,'メモ');
 assert.equal(c.notes[0].measureId,m.id);assert.deepEqual(outstanding(c,m),['拍数']);
});
test('Split fills both halves and cuts the frame, the tail may be empty',()=>{
 const c=song([[n(30,4),n(31,2),n(32,2)],[n(34,8)]]);
 c.measures[0].repeatEnd=2;validate(c);
 edited(c,()=>splitBar(c,0,1,{share:.4}));
 assert.equal(text(c.measures[0]),'30:4 z:4');assert.equal(text(c.measures[1]),'31:2 32:2 z:4');
 assert.ok(!c.measures[0].repeatEnd&&c.measures[1].repeatEnd===2);
 assert.ok(Math.abs(c.measures[1].regions[0].x-.09)<1e-9);
 edited(c,()=>splitBar(c,2,1));
 assert.equal(text(c.measures[2]),'34:8');assert.equal(text(c.measures[3]),'z:8');
 const d=song([[n(30,4),n(31,4)]]);
 edited(d,()=>splitBar(d,0,1,{lead:[true,false]}));
 assert.equal(text(d.measures[0]),'z:4 30:4');
});
test('A join undoes a split, and writing keeps its place on the page',()=>{
 const c=song([[n(30,2),n(31,2),n(32,2),n(33,2)],[z(8)]]);
 c.notes=[{id:'a-1',measureId:c.measures[0].id,u:.8,v:0,text:'x',color:0,bpm:76,layer:'source'}];
 const spot=()=>onPage(c.measures.find(m=>m.id===c.notes[0].measureId).regions,c.notes[0]).x,was=spot(),music=text(c.measures[0]);
 edited(c,()=>splitBar(c,0,2));
 assert.equal(c.notes[0].measureId,c.measures[1].id);assert.ok(Math.abs(spot()-was)<1e-9);
 edited(c,()=>joinBars(c,0,1,joinPlan(c,0,1).presets.notes));
 assert.equal(text(c.measures[0]),music);assert.ok(Math.abs(spot()-was)<1e-9);
});
test('Voices split at the same beat, or explain why not',()=>{
 const c=song([[n(30,4),n(31,4)]]);
 c.measures[0].layers={2:[n(28,8,{id:'n-l'})]};validate(c);
 assert.throws(()=>splitBar(c,0,1),/声部2/);
 c.measures[0].layers={2:[n(28,4,{id:'n-l'}),n(27,4,{id:'n-m'})]};
 edited(c,()=>splitBar(c,0,1));
 assert.deepEqual(c.measures.map(m=>m.layers[2].map(e=>e.p)),[[28,30],[27,30]]);
});
test('Remove measures, and change the length of a long rest',()=>{
 const c=song([[n(30,8,{tie:true})],[n(30,8)],[n(31,8)],[z(8)]]);
 edited(c,()=>removeBars(c,1,2));
 assert.equal(c.measures.length,2);assert.ok(!c.bars[0][0].tie);
 edited(c,()=>setRest(c,1,4));
 assert.equal(c.measures.length,5);assert.equal(c.measures[1].restSpan,4);
 assert.throws(()=>splitBar(c,2,0),/長休符/);
});
test('Metres of any size stay valid through a split and a join',()=>{
 for(const [meter,size] of [['3/4',6],['6/8',6],['5/8',5],['7/8',7],['2/4',4]]){
   const c=song([Array.from({length:size},(_,k)=>n(30+k,1))],meter);
   const music=text(c.measures[0]);
   edited(c,()=>splitBar(c,0,2));
   assert.equal(c.measures.length,2,meter);
   edited(c,()=>joinBars(c,0,1,joinPlan(c,0,1).presets.notes));
   assert.equal(text(c.measures[0]),music,meter);
 }
});
test('A bar that a repeat sign divides can stay in two short parts',()=>{
 const c=song([[n(30,2),n(31,2),n(32,4)],[z(8)]]);
 edited(c,()=>splitBar(c,0,2,{fill:false}));
 assert.deepEqual(c.measures.slice(0,2).map(text),['30:2 31:2','32:4']);assert.equal(c.measures[0].pickup,24);
 edited(c,()=>joinBars(c,0,1,joinPlan(c,0,1).presets.all));
 assert.equal(text(c.measures[0]),'30:2 31:2 32:4');assert.equal(c.measures[0].pickup,undefined);
});
const finding=(c,ids)=>{c.measures[0].recognition={id:'j',attempt:1,hash:h,remote:false,resultHash:h,editionHash:h,audit:{source:'s-x',revision:'r',base:h,summary:'',global:[],groups:[{reason:'拍数',ids}],unverified:true,seen:[]}};return validate(c)};
test('Removing the measure of the last finding leaves a valid record',()=>{
 for(const [first,last] of [[1,1],[0,0],[0,1]]){
   const c=song([[n(30,8)],[n(31,8)],[n(32,8)]]);
   finding(c,[c.measures[last].id]);
   edited(c,()=>removeBars(c,first,last));
   const audit=reviewAudit(c);
   assert.ok(audit,'the record moves on with the first measure');
   assert.deepEqual([audit.groups.length,audit.unverified],[0,false]);
 }
});
test('A bar with a triplet can stay in two short parts',()=>{
 const c=song([[n(30,2),n(31,2),n(32,2),...[1,2,3].map(tri=>n(33,1,{tri}))],[z(8)]]);
 edited(c,()=>splitBar(c,0,2,{fill:false}));
 assert.deepEqual([c.measures[0].pickup,c.measures[1].pickup],[24,24]);
});
test('A blank measure between tied notes takes the tie off in every voice',()=>{
 for(const add of [c=>insertBlank(c,1),c=>insertEmpty(c,1)]){
   const c=song([[n(30,8,{tie:true})],[n(30,8)]]);
   for(const m of c.measures)m.layers={2:[n(22,8,{id:'n-l'+m.id.slice(-6),chord:[{p:24,a:0,id:'n-c'+m.id.slice(-6)}]})]};
   const low=c.measures[0].layers[2][0];low.tie=true;low.chord[0].tie=true;validate(c);
   edited(c,()=>add(c));
   const after=c.measures[0].layers[2][0];
   assert.equal(c.measures.length,3);
   assert.ok(!c.bars[0][0].tie&&!after.tie&&!after.chord[0].tie);
 }
});
test('A join never changes the sound or the staff of the later notes',()=>{
 for(const [key,value] of [['chromatic',-2],['tuning',[64,59,55,50,45,40]],['staffLines',1],['atonal',true]]){
   const c=song([[n(30,4),z(4)],[n(31,4),z(4)]]);c.measures[1][key]=value;
   assert.throws(()=>joinBars(c,0,1,joinPlan(c,0,1).presets.notes),/先にそろえて/,key);
 }
});
