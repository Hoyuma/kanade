import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {Library} from '../cloud/worker.mjs';
import {layout,system} from '../app/system.mjs';
import {printedBars} from '../app/multirest.mjs';
import {mappedBoxes,assignBoxes,bindScan,scanPlan} from '../app/reader.mjs';
import {instruments} from '../app/orchestra.mjs';
import {createScore,record,annotation} from '../app/document.mjs';
import {study,tone} from '../app/score.mjs';
import {attachSource} from '../app/transfer.mjs';
import {region} from '../app/alignment.mjs';

test('Late source binding only adds page geometry, including multi-measure rests',async()=>{
 const score=createScore({bars:study(),title:'Synthetic',part:'Flute',genre:'Test',concert:'Test',bass:false});
 score.notes.push(...annotation(score,{at:1,j:0,u:.2,v:2,x:.2,y:20,text:'test',bpm:80,color:0,layer:'edit'}));
 const before=record(score);
 const bound=await attachSource(score,new File(['%PDF-test'],'fixture.pdf'));
 const r=region({x:.1,y:.2,w:.3,h:.1,page:1},'scan');
 const boxes=mappedBoxes([r,r,{...r,x:.5}],[2,0,1],3);
 assert.throws(()=>mappedBoxes([r],[3],2));
 assignBoxes(bound,0,boxes,true);
 assignBoxes(bound,0,[{...r,x:.4}],true);
 assert.equal(bound.measures[0].regions[0].x,.1);
 assert.equal(bound.measures[1].regions[0].x,.1);
 assert.equal(bound.measures[2].regions[0].x,.5);
 assert.deepEqual(before.measures.map(m=>m.events),bound.measures.map(m=>m.events));
 assert.deepEqual(before.notes,bound.notes);
 assert.equal(record(bound).musicxml,before.musicxml);
});
test('Instrument menu has unique names and valid envelopes',()=>{
 assert.ok(instruments.length>=90);
 assert.equal(new Set(instruments.map(t=>t.name)).size,instruments.length);
 for(const t of instruments){
   assert.ok(t.attack>0&&t.partials.every(Number.isFinite));
   if(t.decay)assert.ok(t.decay>t.attack);
 }
});
function fixture(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 const sql={exec:(q,...args)=>{const r=db.prepare(q).all(...args);r.toArray=()=>r;return r}};
 const storage={sql,transactionSync:fn=>{
   db.exec('BEGIN');
   try{fn();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
 }};
 const objects=new Set(['library/v/0-a','library/edits/e/b','library/jobs/c','library/spare/0-a']);
 const lib=new Library({id:'library',storage},{ORIGINALS:{delete:async keys=>keys.forEach(k=>objects.delete(k))}});
 sql.exec("INSERT INTO uploads VALUES ('v','s',?,1,1)",JSON.stringify({chunks:['a']}));
 sql.exec("INSERT INTO uploads VALUES ('spare','other',?,1,1)",JSON.stringify({chunks:['a']}));
 sql.exec("INSERT INTO parts VALUES ('v',0)");
 sql.exec("INSERT INTO edits VALUES('e','s','v','hash','{}','b',0,1,1)");
 sql.exec('CREATE TABLE jobs (id TEXT PRIMARY KEY,version TEXT,digest TEXT)');
 sql.exec("INSERT INTO jobs VALUES ('j','v','c')");
 const send=(path,data)=>lib.fetch(new Request('https://example.org/api/'+path,{method:'POST',body:JSON.stringify(data),headers:{'x-device':'test'}}));
 return {objects,lib,send,sql};
}
test('Whole-song cloud removal checks the observed heads, purges only this song and blocks stale uploads',async t=>{
 const {objects,lib,send,sql}=fixture(t);
 const state=await (await send('inventory/s')).json();
 assert.deepEqual(state,{versions:['v'],heads:['e']});
 assert.equal((await send('erase/s',{versions:['v'],heads:[]})).status,409);
 lib.writers++;
 assert.equal((await send('erase/s',state)).status,409);
 lib.writers--;
 const deleted=await (await send('erase/s',state)).json();
 assert.equal(deleted.song,'s');
 assert.deepEqual(await (await send('erase/s',state)).json(),deleted);
 assert.deepEqual([...objects],['library/spare/0-a']);
 for(const table of ['jobs','parts','edits','purge'])assert.equal(sql.exec('SELECT * FROM '+table).length,0);
 assert.deepEqual([...sql.exec('SELECT song FROM uploads')].map(x=>x.song),['other']);
 const m={title:'Example',part:'Test',song:'s',version:'v',hash:'a'.repeat(64),kind:'pdf',size:2,chunks:['a'.repeat(64)]};
 const body=JSON.stringify(m);
 const res=await lib.fetch(new Request('https://example.org/api/begin/v',{method:'POST',body,headers:{'x-device':'test','content-length':String(body.length)}}));
 assert.equal(res.status,410);
});
test('Deletion resumes from the cleanup queue if object storage was offline',async t=>{
 const {objects,lib,send}=fixture(t);
 const state=await (await send('inventory/s')).json();
 const remove=lib.bucket.delete;
 lib.bucket.delete=async()=>{throw Error('offline')};
 assert.equal((await send('erase/s',state)).status,503);
 assert.equal((await (await send('erased')).json())[0].pending,1);
 lib.bucket.delete=remove;
 assert.equal((await (await send('erased')).json())[0].pending,0);
 assert.equal(objects.size,1);
});

test('Scan repairs earlier drift by page without replacing manual frames or changing time',()=>{
 const c=createScore({bars:Array.from({length:10},()=>[tone(30,8,true)]),bass:false,title:'A',part:'T',genre:'G',concert:'C'});
 c.sourceId='paper';
 const r=region({page:2,x:.1,y:.1,w:.2,h:.13},'scan');
 const hand={...r,origin:'manual',manual:true};
 c.measures[9].regions=[hand];
 c.measures[3].regions=[{...r,manual:true}];
 const layout=c.measures.map(()=>({}));
 layout[4]={restSpan:4,breakBefore:'page'};
 layout[8]={breakBefore:'system'};
 const rows=[r,{...r,y:.45,staffTop:.5},{...r,y:.45,staffTop:.5,x:.3}];
 const plan=scanPlan(rows,layout,2,3);
 assert.deepEqual(plan.lines,[[4],[1,1]]);
 assert.equal(plan.first,4);
 const counts=plan.lines.flat();
 bindScan(c,4,mappedBoxes(rows,counts,6),true,{replace:true,page:2,layout,counts});
 assert.deepEqual(c.measures[3].regions,[]);
 assert.equal(c.measures[9].regions[0],hand);
 const {musicxml}=record(c);
 assert.equal(musicxml.match(/<measure /g).length,10);
 assert.match(musicxml,/<multiple-rest>4<\/multiple-rest>/);
 assert.deepEqual(printedBars(c).ids,[0,1,2,3,4,8,9]);
 assert.equal(printedBars(c,true).ids.length,10);
 c.measures[7].events[0].r=false;
 assert.throws(()=>record(c),/長休符/);
});
test('Mobile status returns only the newest state per version',async t=>{
 const {sql,send}=fixture(t);
 for(const [k,v] of [['state',"'waiting'"],['spec',"'{\"op\":\"batch\",\"context\":\"private\"}'"],['attempt','1'],['info',"'{}'"]])sql.exec('ALTER TABLE jobs ADD COLUMN '+k+' TEXT DEFAULT '+v);
 sql.exec("INSERT INTO jobs(id,version,digest,state) VALUES ('next','v','private','done')");
 // Counts and the kind of request, never its text.
 assert.deepEqual(await (await send('jobsummary')).json(),[{version:'v',state:'done',id:'next',op:'batch',count:2}]);
});

test('A folded rest never conceals repeat ends, endings or dynamics',()=>{
 const c=createScore({bars:Array.from({length:4},()=>[tone(30,8,true)]),bass:false,title:'A',part:'T',genre:'G',concert:'C'});
 c.measures[0].restSpan=3;
 assert.deepEqual(printedBars(c).ids,[0,3]);
 for(const [at,key,value] of [[0,'repeatEnd',2],[1,'repeatEnd',2],
   [1,'endingStart','1'],[2,'endingStop','1'],[1,'endDynamics',['p']]]){
   c.measures[at][key]=value;
   assert.deepEqual(printedBars(c).ids,[0,1,2,3]);
   delete c.measures[at][key];
 }
 c.measures[2].candidates.push({page:1});
 assert.deepEqual(printedBars(c).ids,[0,1,2,3]);
 c.measures[2].candidates=[];
 c.measures[1].review={decision:'held'};
 assert.deepEqual(printedBars(c).ids,[0,1,2,3]);
 delete c.measures[1].review;
 c.measures[2].repeatEnd=2;
 const printed=printedBars(c);
 assert.deepEqual(printed.ids,[0,3]);
 const svg=system(c,layout(c,printed.ids,2,{printed}),0,0);
 assert.equal(svg.match(/<circle /g)?.length,2);
 c.measures[0].events[0].dyn='p';
 assert.deepEqual(printedBars(c).ids,[0,1,2,3]);
});
