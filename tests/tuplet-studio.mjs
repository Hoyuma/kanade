import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {splitGroup,levels,length,add,total,nestedValid} from '../app/rhythm.mjs';
import {tone,xml,changeLength} from '../app/score.mjs';
import {createScore,newMeasure,record} from '../app/document.mjs';
import {studioTuplets,nestedXML,nestedMeasures} from '../app/tuplet-studio.mjs';
import {playbackCopy} from '../app/studio-copy.mjs';
import {muse} from '../tools/muse.mjs';

function group(first=[5,4],inner=[3,2],depth=2){
 const row=[tone(28,8)];
 splitGroup(row,0,...first);
 for(let i=1;i<depth;i++)splitGroup(row,i,...inner);
 return row;
}
const score=bars=>createScore({title:'T02',part:'Piano',genre:'',bass:false,concert:'',bars});
function performed(events){
 let at=[0,1],prior=new Map();
 const attacks=[];
 for(const n of events){
   const d=length(n),next=new Map();
   if(!n.r)for(const member of [n,...n.chord??[]]){
     const key=member.p+':'+member.a;
     const note=prior.get(key);
     if(note)note.d=add(note.d,d);
     else attacks.push({key,at,d});
     if(member.tie)next.set(key,note??attacks.at(-1));
   }
   prior=next;at=add(at,d);
 }
 return {at,attacks};
}

test('T02 preserve independent voices, parts and adjacent tuplet groups on the Studio path',()=>{
 const note=(v,kind,staff=1)=>'<note><voice>'+v+'</voice><staff>'+staff+'</staff><notations>'+
   '<slur type="start"/><slur type="start" number="2"/>'+
   '<tuplet bracket="yes" type=\''+kind+'\'><tuplet-actual><tuplet-number>3</tuplet-number></tuplet-actual></tuplet></notations></note>';
 const a=note(1,'start'),b=note(1,'stop');
 assert.ok(!nestedXML(a+b+a+b));
 const back='<backup><duration>4</duration></backup>';
 assert.ok(!nestedXML(a+note(2,'start')+back+note(1,'start',2)+b+note(1,'stop',2)+note(2,'stop')));
 assert.ok(!nestedXML(a+note(1,'stop',2)+a+b));
 assert.ok(nestedXML(a+note(1,'start',2)+note(1,'stop',2)+b));
 assert.ok(nestedXML('<measure>'+a+back+note(2,'start')+note(2,'stop')+'</measure>'+
     '<measure>'+note(1,'start',2)+note(1,'stop',2)+b+'</measure>'));
 const first='<note><voice>1</voice><duration>4</duration></note>'+back;
 assert.ok(nestedXML('<measure>'+first+note(2,'start')+back+note(3,'start')+note(3,'stop')+'</measure>'+
     '<measure>'+first+note(2,'start',2)+note(2,'stop',2)+note(2,'stop')+'</measure>'));
 assert.ok(nestedXML(a+back+note('&#49;','start','01')+b+b));
 assert.ok(nestedXML(a.replace('start\'','st&#97;rt\'')+a+b+b));
 assert.ok(nestedXML(a.replace('type=\'start\'','aux=" type=\'stop\'" type="start"')+a+b+b));
 assert.ok(!nestedXML('<part>'+a+'</part><part>'+a+b+'</part>'));
 assert.ok(!nestedXML(a+'<!-- '+a+' -->'+b));
 assert.ok(nestedXML(a+note(2,'start')+a+b+note(2,'stop')+b));
 assert.ok(nestedXML(a.replace('</notations>','<tuplet number="2" type="start"/></notations>')+b));
 assert.ok(nestedXML('<part><!-- not a note -->'+a+a+b+b+'</part>'));
 const regular=[tone(28,4),tone(28,4)];
 splitGroup(regular,0,3,2);
 splitGroup(regular,3,5,4);
 assert.equal(studioTuplets(regular),regular);
 assert.ok(!nestedXML(xml(score([regular]))));
});

test('T02 detached 15:8 copy preserves mixed notes, rest, tied chord and the other voice',async t=>{
 const a=group(),b=group();
 for(const n of a)n.chord=[{p:33,a:1}];
 a[1].chord[0].tie=true;
 changeLength([b],0,1,.5);
 const c=score([a,b]);
 for(const m of c.measures)m.layers={2:newMeasure([tone(18,8)],1,'4/4',false).events};
 const before=structuredClone(record(c)),render=playbackCopy(c);
 assert.ok(nestedMeasures(c.measures)&&nestedXML(before.musicxml));
 assert.ok(!nestedXML(render.xml));
 assert.deepEqual(render.playback,[1,2]);
 const compact=studioTuplets(a);
 assert.deepEqual(compact.map(n=>n.d),[3,1,1,1,3,3,3]);
 assert.ok(compact.every(n=>String(n.ratio)==='15,8'&&levels(n).length===1));
 for(const row of [a,b])assert.deepEqual(performed(studioTuplets(row)),performed(row));
 assert.deepEqual(structuredClone(record(c)),before);
 // The local save path must still preserve the complete written score.
 const dir=await mkdtemp(join(tmpdir(),'kanade-tuplet-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const spec={song:'test',xml:before.musicxml};
 await assert.rejects(muse(dir,{...spec,mode:'make'}),/入れ子連符/);
 assert.deepEqual(await muse(dir,{mode:'status',song:'test'}),[]);
 const saved=await muse(dir,{...spec,mode:'save'});
 assert.equal(saved.mscz,false);
});

test('T02 three to eight levels and 14:16 keep exact rational starts, ties and rests',()=>{
 for(const row of [group([2,2],[2,2],8),group([5,4],[3,2],3),group([5,4],[3,2],4),group([14,16])]){
   const original=structuredClone(row);
   const flat=studioTuplets(row);
   assert.deepEqual(total(flat),[4,1]);
   assert.ok(nestedValid(flat)&&flat.every(n=>!n.innerRatio));
   assert.deepEqual(performed(flat),performed(row));
   assert.ok(!nestedXML(playbackCopy(score([row])).xml));
   assert.deepEqual(row,original);
 }
 const row=group([5,4],[3,2],4);
 row[0].chord=[{p:33,a:0,tie:true},{p:35,a:1}];
 row[1].chord=[{p:33,a:0}];
 row[3].r=true;
 assert.deepEqual(performed(studioTuplets(row)),performed(row));
});
test('T02 99 distinct nesting and ratio combinations have identical sounding durations',()=>{
 for(const outer of [[2,2],[3,2],[4,4],[5,4],[6,4],[7,4],[8,4],[9,8],[11,8],[13,8],[14,16]])
   for(const inner of [[3,2],[4,4],[5,4]])for(const depth of [2,3,4]){
     const original=group(outer,inner,depth);
     for(const [i,n] of original.entries())n.p+=i%7;
     const flat=studioTuplets(original);
     assert.deepEqual(performed(flat),performed(original));
     assert.ok(nestedValid(flat)&&flat.every(n=>!n.innerRatio));
   }
});
test('T02 no split that could multiply an ornament, beam, cadence or tempo',()=>{
 for(const mark of [{tempo:100},{ornament:'trill'},{art:'fermata'},{beam:'begin'},{pair:'start'}]){
   const row=group([5,4],[3,2],4);
   Object.assign(row[0],mark);
   const before=structuredClone(row);
   assert.throws(()=>studioTuplets(row),/入れ子連符/);
   assert.deepEqual(row,before);
 }
});
