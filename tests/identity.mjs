import test from 'node:test';
import assert from 'node:assert/strict';
import {study,xml,resize} from '../app/score.mjs';
import {region,splitStroke,pageStroke,onPage,fromPage,notePoint} from '../app/alignment.mjs';
import {createScore,insertMeasure,playOrder,validate,migrate,resolveMark,finishEdit,hydrate,record,readRecord,annotation} from '../app/document.mjs';
import {applyProposal,matchMissingIds} from '../app/proposal.mjs';
import {loadLibrary} from '../app/storage.mjs';
import {unpack,portable,attachSource,annotatedSvg} from '../app/transfer.mjs';
import {pos,drawMarks} from '../app/ink.mjs';
import {layout,locate} from '../app/system.mjs';
import {board} from '../app/ui.mjs';

const box={page:1,x:.1,y:.2,w:.4,h:.14};
const original=()=>new File(['synthetic'],'original.png',{type:'image/png'});
const old=()=>({id:'old-piece',title:'test',part:'vn',genre:'test',concert:'A',bass:false,
  bars:study(),boxes:{1:{...box}},notes:[
    {at:1,j:1,bpm:64,text:'a & b',layer:'edit',x:.3,musicX:.385,y:-30},
    {at:0,j:0,bpm:70,layer:'source',color:3,thick:true,points:[{at:0,x:.9,y:-40},{at:1,x:.1,y:0}]}
  ]});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
function legacyPacket(c,file) {
  const json=new TextEncoder().encode(JSON.stringify({schema:1,score:{...c,file:file?{name:file.name,size:file.size,type:file.type}:null}}));
  return new Blob([String(json.length).padStart(10,'0'),json,...(file?[file]:[])]);
}

test('T10 only extended notation needs a newer reader; future versions never downgrade',async()=>{
 const c=await migrate(old(),original());
 const v2=structuredClone(record(c));
 assert.equal(v2.schemaVersion,2);
 c.measures[0].signs={segno:'A'};
 const v3=structuredClone(record(c));
 assert.equal(v3.schemaVersion,3);
 assert.equal(readRecord(v3).measures[0].signs.segno,'A');
 assert.equal(v3.schemaVersion,3);
 assert.deepEqual(await migrate(v3),c);
 assert.throws(()=>readRecord({...v3,schemaVersion:4}),/更新/);
 const {x}=await unpack(await portable(c));
 assert.equal(record(x).schemaVersion,3);
 assert.equal(record(readRecord(v2)).schemaVersion,2);
});
test('legacy migration is deterministic, immutable and idempotent',async()=>{
  const x=old(),c=await migrate(x,original());
  assert.deepEqual(x,old());
  assert.equal(c.id,x.id);
  assert.deepEqual(c,await migrate(x,original()));
  assert.deepEqual(c,await migrate(c));
  assert.equal(c.notes.length,3);
  assert.equal(c.notes[0].u,.385);
  assert.equal(c.notes[0].v,1);
  assert.ok(c.measures[1].regions[0].manual);
  assert.deepEqual(readRecord(JSON.parse(JSON.stringify(record(c)))),c);
  const bad=old();bad.boxes[1].page=0;
  await assert.rejects(migrate(bad));
  assert.equal(bad.boxes[1].page,0);
  await assert.rejects(migrate({...x,schemaVersion:90}));
});

test('insertion before bar two keeps note, printed number, region, text and stroke identities',async()=>{
  const c=await migrate(old(),original()),bar=c.measures[1],memo=c.notes[0];
  const before=structuredClone(c);
  insertMeasure(c,1,study(false,true,1)[0]);
  assert.equal(c.measures[2],bar);
  assert.equal(bar.number,'2');
  assert.equal(bar.events[1].id,memo.noteId);
  assert.deepEqual(resolveMark(c,memo),{at:2,j:1});
  assert.equal(c.notes[2].measureId,bar.id);
  assert.equal(bar.regions[0].x,box.x);
  assert.match(xml(c),new RegExp('<measure number="2" id="'+bar.id+'">'));
  assert.ok(xml(c).includes('<note id="'+memo.noteId+'">'));
  assert.equal(hydrate(before).bars[1][1].id,memo.noteId);
  assert.deepEqual(readRecord(record(c)).measures[2],bar);
  assert.doesNotMatch(JSON.stringify(record(c)),/data:image|canvas|"boxes"|"at"|"musicX"/);
});

test('deleted note leaves a recoverable memo on the same measure, never on its successor',async()=>{
  const c=await migrate(old()),before=structuredClone(c);
  const bar=c.bars[1];bar[1].r=true;resize(bar,0,4);
  finishEdit(c,before);
  assert.equal(c.notes[0].noteId,undefined);
  assert.equal(c.notes[0].needsTarget,true);
  assert.deepEqual(resolveMark(c,c.notes[0]),{at:1,j:-1});
  assert.deepEqual(resolveMark(hydrate(before),before.notes[0]),{at:1,j:1});
  assert.deepEqual(readRecord(record(c)).notes,c.notes);
});

test('source, XML note and ink use the same position across pages, scales and 1–6 bars per line',async()=>{
  const c=await migrate(old()),m=c.measures[1],a=c.notes[0];
  m.regions.push(region({...box,page:2,w:.3},'manual',1));
  m.events[1].u=.7;
  const p=notePoint(m.events,1,false);
  assert.equal(p.estimated,false);
  Object.assign(a,{u:p.u,v:p.v});
  const page=onPage(m.regions,a);
  assert.equal(page.page,2);
  for(const [w,h] of [[390,844],[1600,900],[900,1600],[3200,1800]]){
    const q=fromPage(m.regions,{page:2,x:page.x*w/w,y:page.y*h/h});
    near(q.u,p.u);near(q.v,p.v);
  }
  for(let cols=1;cols<=6;cols++){
    const {list}=board(c,{cols,rows:2},0,0,0,'both',true);
    for(const {g,layer} of list.filter(({g})=>g.bars.some(b=>b.id===m.id))){
      const note=g.notes.find(n=>n.n.id===a.noteId);
      assert.deepEqual(pos(g,a),[note.x,note.y]);
      assert.equal(locate(g,note.x,note.y).j,1);
      assert.match(drawMarks(c,g,layer,'select'),/a &amp; b/);
    }
    const g=layout(c,[1],cols);
    assert.deepEqual(pos(g,a),[g.notes[1].x,g.notes[1].y]);
  }
});

test('adjacent bars may share a long rest region and keep the mark on the first',async()=>{
  const c=await migrate(old());
  c.measures[2].regions=c.measures[1].regions;
  for(const n of [...c.bars[1],...c.bars[2]])n.r=true;
  const [mark]=annotation(c,{at:2,j:0,bpm:76,text:'rest'});
  assert.equal(mark.measureId,c.measures[1].id);
  assert.equal(validate(c).notes[0].measureId,c.measures[1].id);
  assert.equal(onPage(c.measures[1].regions,{u:.5,v:1}).x,onPage(c.measures[2].regions,{u:.5,v:1}).x);
});

test('stroke boundaries in both directions include skipped measures',()=>{
  const c=createScore(old());
  const points=[{at:0,u:.5,v:-1},{at:2,u:.5,v:3}];
  const parts=splitStroke(c.measures,points);
  assert.deepEqual(parts[1].points,[{u:0,v:0},{u:1,v:2}]);
  assert.deepEqual(splitStroke(c.measures,points.reverse()),parts.reverse().map(p=>({...p,points:p.points.reverse()})));
});

test('legacy packets with and without source migrate without overwriting the original',async()=>{
  for(const file of [undefined,original()]){
    const {x}=await unpack(legacyPacket(old(),file));
    assert.notEqual(x.id,old().id);
    assert.equal(x.notes[0].noteId,x.bars[1][1].id);
    if(!file) await assert.rejects(attachSource(x,original()),/照合/);
    else assert.ok(x.sourceHash);
  }
  const broken=old();broken.bars[0][0].dyn='<img>';
  await assert.rejects(unpack(legacyPacket(broken)));
});

test('detached backup retains hash, classification, notes and regions, rejects wrong source and corruption',async()=>{
  const c=await migrate(old(),original());
  const packet=await portable(c),{x}=await unpack(packet);
  assert.equal(x.file,null);
  assert.equal(x.localOnly,true);
  assert.equal(x.concert,'A');
  assert.deepEqual(x.measures,c.measures);
  assert.deepEqual(x.notes,c.notes);
  const before=structuredClone(x);
  await assert.rejects(attachSource(x,new File(['different'],'original.png')),/一致/);
  assert.deepEqual(x,before);
  const restored=await attachSource(x,new File(['synthetic'],'renamed.png'));
  assert.equal(restored.sourceId,c.sourceId);
  const full=await portable(c,original());
  await assert.rejects(unpack(new Blob([full.slice(0,-1),'!'])));
  await assert.rejects(unpack(new Blob([packet,'!'])));
  await assert.rejects(unpack(new Blob([(await packet.text()).replace('test','TEST')])));
});

test('dangling IDs, invalid points, broken region order and a missing MusicXML copy are rejected',async()=>{
  const c=await migrate(old());
  for(const corrupt of [
    x=>x.measures[0].id=x.measures[1].id,x=>x.notes[0].noteId=x.measures[0].events[0].id,
    x=>x.notes[0].u=2,x=>x.measures[1].regions[0].order=1,x=>x.musicxml=5,
    x=>x.measures[1].regions[0].staffSpace=0,x=>x.sourceId=null
  ]){
    const x=structuredClone(record(c));corrupt(x);assert.throws(()=>readRecord(x));
  }
});

test('proposal cannot silently move annotations or overwrite manual notes and regions',async()=>{
  const c=await migrate(old()),m=c.measures[1];m.events[0].manual=true;
  const proposal={bars:structuredClone(c.bars),numbers:c.measures.map(m=>m.number),
    measureIds:c.measures.map(m=>m.id),meters:c.meters,clefs:c.clefs,bass:false};
  proposal.bars[1][0].p++;
  applyProposal(c,proposal,null,{1:{...box,x:.4}});
  assert.equal(c.bars[1][0].p,m.events[0].p);
  assert.equal(c.measures[1].regions[0].x,.1);
  assert.equal(c.measures[1].candidates[0].x,.4);
  proposal.measureIds[1]=undefined;
  assert.throws(()=>applyProposal(c,proposal,null),/対応/);
  validate(c);
});

test('standalone MusicXML and SVG separate notation and private marks',async()=>{
  const c=await migrate(old());
  c.notes.push(...annotation(c,{at:1,j:0,bpm:76,text:'<script> & $&'}));
  const svg=annotatedSvg(c);
  assert.match(svg,/&lt;script&gt; &amp; \$&amp;/);
  assert.match(svg,/data-mark="1"/);
  assert.doesNotMatch(svg,/<script>|data:image/);
  assert.doesNotMatch(xml(c),/script|a &amp; b/);
});


test('T09 missing IDs never match a different clef, tempo, expression or voice layer',async()=>{
 const c=await migrate(old());
 const p={bars:study(),numbers:c.measures.map(m=>m.number),measureIds:[],meters:c.meters,clefs:c.clefs,attributes:c.measures.map(()=>({}))};
 p.attributes[0].cLine=3;p.bars[1][0].metric='dq';
 p.bars[2][0].words='arco';p.attributes[3].layers={2:study()[3]};
 p.attributes[4].signs={segno:'1'};
 await matchMissingIds(c,p);
 for(let i=0;i<5;i++)assert.equal(p.measureIds[i],undefined);
 assert.equal(p.measureIds[5],c.measures[5].id);
});
test('missing XML IDs require unique printed numbers, matching onsets and musical content',async()=>{
  const c=await migrate(old());
  const p={bars:study(),numbers:c.measures.map(m=>m.number),measureIds:[],meters:c.meters,clefs:c.clefs};
  p.bars[0][0].p++;
  p.numbers[3]=p.numbers[2];
  await matchMissingIds(c,p);
  assert.equal(p.measureIds[0],undefined);
  assert.equal(p.measureIds[1],c.measures[1].id);
  assert.equal(p.bars[1][1].id,c.notes[0].noteId);
  assert.equal(p.measureIds[2],undefined);
  assert.equal(p.measureIds[3],undefined);
});

test('source stroke is clipped at the edge of each page, in either direction',()=>{
  const regions=[region(box),region({...box,x:.3,page:2},'manual',1)];
  const points=[{u:.25,v:1},{u:.75,v:3}];
  const paths=pageStroke(regions,points);
  assert.deepEqual(paths.map(p=>p.map(v=>v.page)),[[1,1],[2,2]]);
  near(paths[0][1].x,.5);near(paths[1][0].x,.3);
  near(paths[0][1].y,regions[0].staffTop+2*regions[0].staffSpace);
  assert.deepEqual(pageStroke(regions,points.reverse()),paths.reverse().map(p=>p.reverse()));
});

test('playback with repeated IDs is independent of score order and printed labels',()=>{
  const c=createScore(old()),[a,b]=c.measures;
  b.number=a.number;
  assert.deepEqual(playOrder(c,[b.id,a.id,b.id]),[b,a,b]);
  assert.equal(c.measures[0],a);
  assert.throws(()=>playOrder(c,['missing']));
});
// Minimal IndexedDB stand-in: enough for loadLibrary's reads and its one write.
function fakeDb(stores) {
  const data=Object.fromEntries(Object.entries(stores).map(([k,v])=>[k,new Map(Object.entries(v))]));
  const request=(value,tx)=>{const r={result:value};tx.pending++;queueMicrotask(()=>{r.onsuccess?.();if(!--tx.pending)tx.oncomplete?.()});return r};
  return {data,transaction(keys){
    const tx={pending:0,objectStore:k=>({
      get:key=>request(data[k].get(key),tx),getKey:key=>request(data[k].has(key)?key:undefined,tx),
      getAll:()=>request([...data[k].values()],tx),getAllKeys:()=>request([...data[k].keys()],tx),
      add:(v,key)=>{if(data[k].has(key))throw Error('exists');data[k].set(key,v);return request(key,tx)},
      put:(v,key)=>{data[k].set(key,v);return request(key,tx)}})};
    queueMicrotask(()=>{if(!tx.pending)tx.oncomplete?.()});
    return tx;
  }};
}

test('one unreadable song never hides the rest of the shelf',async()=>{
  const broken={...old(),id:'lost-file',file:{name:'p.pdf',size:9}};      // its original is missing
  const db=fakeDb({items:{'old-piece':old(),'lost-file':broken},files:{},scores:{},state:{}});
  let skipped=0;
  const first=await loadLibrary(db,n=>skipped=n);
  assert.deepEqual(first.map(x=>x.id),['old-piece']);
  assert.equal(skipped,1);
  assert.equal(db.data.state.get('migrated'),undefined);                    // retried next start
  assert.ok(db.data.items.has('lost-file'));                                // original kept
  // A song edited after the first start is not overwritten by the retry.
  const row=db.data.scores.get('old-piece');row.title='edited';
  const second=await loadLibrary(db,n=>skipped=n);
  assert.equal(second[0].title,'edited');
  // A damaged record and a MusicXML copy written by an older xml() are both tolerated per song.
  db.data.scores.set('bad',{...row,id:'bad',measures:'x'});
  db.data.scores.get('old-piece').musicxml='<older/>';
  skipped=0;
  const third=await loadLibrary(db,n=>skipped=n);
  assert.deepEqual(third.map(x=>x.id),['old-piece']);
  assert.equal(skipped,2);                                                  // lost-file retry + bad
});
