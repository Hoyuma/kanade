import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {study,xml,resize,matchesXml} from '../app/score.mjs';
import {ticks,keyAlter,expandRepeats,changeMeter,metronomeStep,restFill,addTriplet} from '../app/model.mjs';
import {hydrate,createScore,record,readRecord,validate,annotation,finishEdit} from '../app/document.mjs';
import {insertEmpty,copyRange,pasteRange} from '../app/bar-ops.mjs';
import {joinBars,joinPlan,splitBar,removeBars} from '../app/bar-repair.mjs';
import {add,fraction,compareReturn,matchingLane} from '../app/exchange.mjs';
import {muse,nativeNavigation,positionOrder} from '../tools/muse.mjs';

const make=()=>createScore({title:'Synthetic',concert:'A',part:'Violin',genre:'sample',bars:study(false,false,2),bass:false});
const strip=c=>({bars:structuredClone(c.bars).map(bar=>bar.map(({id,...n})=>n)),numbers:c.measures.map(m=>m.number),meters:c.meters,clefs:c.clefs,measureIds:[]});
test('exact rational onset including compound tuplets and integral ticks',()=>{
 assert.deepEqual(add(fraction(2,6),fraction(7,14)),[5,6]);
 assert.deepEqual(add(fraction(1,3),fraction(-1,3)),[0,1]);
 assert.throws(()=>fraction(1,0));
 assert.equal(ticks({d:.5,tri:1}),2);
 assert.equal(keyAlter(2,31),1);
 assert.equal(keyAlter(-1,34),-1);
});
test('key, transposition and pickup survive storage and MusicXML',()=>{
 const c=make(),m=c.measures[0];
 m.events=m.events.slice(0,1);Object.assign(m,{pickup:12,fifths:2,chromatic:-2});
 const s=record(c);
 assert.match(s.musicxml,/implicit="yes"/);
 assert.match(s.musicxml,/<fifths>2/);
 assert.match(s.musicxml,/<chromatic>-2/);
 assert.match(s.musicxml,/<chromatic>0/);
 assert.deepEqual(readRecord(s).measures,c.measures);
 m.pickup=13;assert.throws(()=>validate(c));m.pickup=12;
 m.chromatic='bad';assert.throws(()=>xml(c));
});
test('small values, repeat boundaries and rehearsal marks survive exact MusicXML export',()=>{
 const c=make();
 changeMeter(c,0,'12/8');
 resize(c.bars[0],0,.125);
 Object.assign(c.bars[0][0],{a:-2,courtesy:true,tremolo:2});
 Object.assign(c.measures[0],{repeatStart:true,rehearsal:'B & C'});
 c.measures[1].repeatEnd=3;
 const text=xml(c);
 for(const tag of ['<beats>12','<beat-type>8','<divisions>48','<duration>3','<type>64th','flat-flat','tremolo','B &amp; C','direction="forward"','times="3"'])assert.ok(text.includes(tag));
 assert.equal(metronomeStep('12/8'),1.5);
 assert.deepEqual(expandRepeats(c.measures),[...c.measures,...c.measures,...c.measures]);
 c.measures[1].repeatStart=true;assert.throws(()=>expandRepeats(c.measures));
});
test('old and current XML renderings verify exactly after explicit accidentals and diatonic steps',()=>{
 const c=make();
 c.measures[0].chromatic=-2;
 const text=xml(c);
 assert.match(text,/<diatonic>-1<\/diatonic><chromatic>-2/);
 assert.match(text,/<accidental>sharp<\/accidental>/);
 const legacy=text.replace(/<diatonic>[^<]+<\/diatonic>|<accidental>[^<]+<\/accidental>/g,'');
 assert.ok(matchesXml(c,legacy));
 assert.ok(matchesXml(c,text));
 assert.equal(matchesXml(c,legacy.replace('Violin','Flute')),false);
});
test('numbered short final bars keep a printable label and become implicit after an append',()=>{
 const c=make(),tail=c.measures.at(-1);
 tail.pickup=36;tail.events.pop();tail.implicit=false;
 const old=xml(c,false,true);
 assert.match(old,/implicit="yes"/);
 assert.ok(matchesXml(c,old));
 assert.doesNotMatch(xml(c),/implicit="yes"/);
 insertEmpty(c,c.measures.length);
 assert.match(xml(c),/implicit="yes"/);
});
test('only a leading implicit pickup accepts the second Studio export label 0',()=>{
 const c=make(),m=c.measures[0];
 m.events.length=1;m.pickup=12;
 const p=strip(c);p.attributes=[{pickup:12},{}];
 for(const number of ['1','X1','0']){
   p.numbers[0]=number;
   assert.deepEqual(compareReturn(c,p).blocked,[]);
 }
 m.implicit=false;assert.match(compareReturn(c,p).blocked.join(),/番号/);
 delete m.implicit;
 p.numbers=['1','0'];
 assert.match(compareReturn(c,p).blocked.join(),/番号/);
 const full=make(),q=strip(full);q.numbers[0]='0';
 assert.match(compareReturn(full,q).blocked.join(),/番号/);
});
test('ties do not create a second sharp and previous immutable XML still verifies',()=>{
 const c=make(),start=c.bars[0].at(-1),end=c.bars[1][0];
 Object.assign(start,{p:31,a:1,tie:true});Object.assign(end,{p:31,a:1});
 const text=xml(c);
 const note=text.split('<note id="'+end.id+'">')[1].split('</note>')[0];
 assert.match(note,/<tie type="stop"/);
 assert.doesNotMatch(note,/<accidental>/);
 const previous=xml(c,false,false,true);
 assert.notEqual(previous,text);
 assert.ok(matchesXml(c,previous));
});
test('a melody shifted by two whole bars is blocked even when each has just one note',()=>{
 const c=createScore({title:'Synthetic',concert:'A',part:'Violin',genre:'sample',bars:study(false,false,4),bass:false});
 for(const m of c.measures){m.events.length=1;m.events[0].d=8}
 const p=strip(c);
 p.bars[0]=p.bars[2];p.bars[1]=p.bars[3];
 assert.match(compareReturn(c,p).blocked.join(),/2 小節離れた/);
});
import {clickPositions,meterLength} from '../app/model.mjs';
test('T11 additive meter click positions and all-voice resize are atomic',()=>{
 assert.equal(meterLength('3+3+2/16'),4);
 assert.deepEqual(clickPositions('3+2+2/8'),[0,1.5,2.5]);
 assert.deepEqual(restFill(7,30,'3+2+2/8').map(n=>n.d),[3,2,2]);
 for(const bad of ['0/4','3+/8','12/3','5+0/8','99/4','3/8/4','3/8<'])assert.equal(meterLength(bad),0);
 const c=make(),m=c.measures[0];
 m.layers={2:structuredClone(c.bars[1]).map(n=>({...n,id:'n-'+crypto.randomUUID()}))};
 m.events[3].r=true;
 const before=structuredClone(c);
 assert.throws(()=>changeMeter(c,0,'3+2+2/8'),/休符/);
 assert.deepEqual(structuredClone(c),before);
 changeMeter(c,0,'3+2+2+2/8');
 finishEdit(c,before);
 const restored=readRecord(structuredClone(record(c)));
 assert.equal(restored.measures[0].layers[2].at(-1).d,1);
 assert.equal(restored.meters[0],'3+2+2+2/8');
});
import {setClef,sameClef} from '../app/clefs.mjs';
test('T04/A06 split and join preserve octave and C clefs, reject a mid-bar change',()=>{
 for(const code of ['C3','C4','G1','F-1']){
   const c=make();setClef(c.measures[0],code);c.measures[0].barline='light-heavy';
   splitBar(c,0,2,{fill:false});
   const copy=readRecord(structuredClone(record(c)));
   assert.ok(sameClef(copy.measures[0],copy.measures[1]));
   assert.equal(copy.measures[0].barline,undefined);
   assert.equal(copy.measures[1].barline,'light-heavy');
   setClef(copy.measures[1],code==='C3'?'C4':code==='C4'?'C3':code[0]);
   assert.throws(()=>joinBars(copy,0,1,joinPlan(copy,0,1).presets.all),/途中/);
   joinBars(c,0,1,joinPlan(c,0,1).presets.all);validate(c);
   assert.equal(c.measures[0].barline,'light-heavy');
 }
});
test('insert, delete, split and join keep IDs, and a copy never replaces marked notes',()=>{
 const c=make(),ids=c.bars.flat().map(n=>n.id);
 insertEmpty(c,0);removeBars(c,0,0);
 splitBar(c,0,1,{fill:false});validate(c);
 assert.equal(c.measures[0].pickup,12);
 joinBars(c,0,1,joinPlan(c,0,1).presets.all);validate(c);
 assert.deepEqual(c.bars.flat().map(n=>n.id),ids);
 c.notes=annotation(c,{at:1,j:0,bpm:88,text:'弓'});
 const clip=copyRange(c,1,2);
 assert.throws(()=>pasteRange(c,1,clip));
 assert.throws(()=>pasteRange(make(),0,clip));
 const before=structuredClone(c);
 pasteRange(c,0,clip);finishEdit(c,before);
 assert.notEqual(c.measures[0].events[0].id,c.measures[1].events[0].id);
});
test('single pitch needs confirmation for a region and cannot displace a memo, review or manual edit',()=>{
 const c=make(),p=strip(c);
 const m=c.measures[1],n=m.events[0];
 c.notes.push(...annotation(c,{at:1,j:0,bpm:88,text:'弓'}));
 p.bars[1][0].p++;
 assert.match(compareReturn(c,p).blocked.join(),/書き込み/);
 c.notes=[];
 for(const k of ['regions','candidates']){
   const before=m[k];
   m[k]=[{}];
   const one=compareReturn(c,p);
   assert.match(one.warnings.join(),/枠/);
   assert.deepEqual(one.blocked,[]);
   assert.equal(one.next[1][k],m[k]);
   p.bars[1][2].p++;
   assert.match(compareReturn(c,p).blocked.join(),/枠/);
   p.bars[1][2].p--;
   m[k]=before;
 }
 m.review={};assert.match(compareReturn(c,p).blocked.join(),/校正履歴/);delete m.review;
 const result=compareReturn(c,p);
 assert.deepEqual(result.blocked,[]);
 assert.equal(result.differences.length,1);
 assert.equal(result.next[1].events[0].id,n.id);
 assert.equal(result.next[1].regions,m.regions);
 assert.notEqual(result.next[1].events[0].p,n.p);
 n.manual=true;assert.ok(compareReturn(c,p).blocked.length);
});
test('single whole note corrections are reviewable unless they suggest a shifted measure',()=>{
 const c=make();
 for(const m of c.measures){m.events.length=1;m.events[0].d=8}
 const p=strip(c);
 p.bars[0][0].p++;
 const one=compareReturn(c,p);
 assert.deepEqual(one.blocked,[]);
 assert.match(one.warnings.join(),/1 音/);
 p.bars[0]=p.bars[1];
 assert.match(compareReturn(c,p).blocked.join(),/隣の小節/);
});
test('exporter reordering leaves the original chord, markers, end dynamics and anchor intact',()=>{
 const c=make(),m=c.measures[0],root=m.events[0];
 Object.assign(root,{art:'staccato',extraArts:['accent'],manual:true,chord:[{p:26,a:-1},{p:26,a:0}]});
 m.endDynamics=['ff'];
 c.notes.push(...annotation(c,{at:0,j:0,bpm:76,text:'弓'}));
 const p=strip(c),n=p.bars[0][0];
 Object.assign(n,{art:'accent',extraArts:['staccato'],chord:[{p:n.p,a:n.a},{p:26,a:-1}],p:26,a:0});
 const result=compareReturn(c,p);
 assert.deepEqual(result.blocked,[]);
 assert.deepEqual(result.differences,[]);
 assert.equal(result.next[0].events[0],root);
 assert.deepEqual(result.next[0].endDynamics,['ff']);
 assert.equal(root.id,c.notes[0].noteId);
 n.chord[1].a=0;
 assert.match(compareReturn(c,p).blocked.join(),/和音/);
});
test('twelve eighths advance by dotted quarters and subdivide to the next beat',()=>{
 assert.deepEqual(restFill(12,30,'12/8').map(n=>n.d),[3,3,3,3]);
 const bar=[{...restFill(1)[0],d:12}];
 resize(bar,0,2,'12/8');
 assert.deepEqual(bar.map(n=>n.d),[2,1,3,3,3]);
});
test('shifted bars, lost voice, partial numbers and regular second staff renumbering',()=>{
 const c=make(),p=strip(c);
 p.bars[0]=structuredClone(p.bars[1]);
 assert.match(compareReturn(c,p).blocked.join(),/過半数.*隣の小節/);
 splitBar(c,0,1,{fill:false});
 const split=strip(c);
 split.attributes=c.measures.map(({pickup})=>({pickup}));
 split.numbers=['X1','X2',c.measures[2].number];
 assert.deepEqual(compareReturn(c,split).blocked,[]);
 split.numbers[0]='X3';
 assert.ok(compareReturn(c,split).blocked.length);
 const lane=JSON.stringify([0,'2','5']),index={lanes:new Map([[lane,{}]])};
 const one=JSON.stringify([0,'2','1']),two=JSON.stringify([0,'2','2']);
 assert.equal(matchingLane(index,one,{lanes:new Map([[one,{}]])}),lane);
 assert.equal(matchingLane(index,two,{lanes:new Map([[one,{}],[two,{}]])}),null);
 assert.equal(matchingLane(index,two),null);
 assert.equal(matchingLane(index,JSON.stringify([0,'1','1'])),null);
});
test('dotted values, tuplets, whole measure rests and first/second endings',()=>{
 const c=make();
 assert.deepEqual(restFill(2.25).map(n=>n.d),[2,.25]);
 assert.deepEqual(restFill(1.5).map(n=>n.d),[1.5]);
 resize(c.bars[0],0,1.5);
 addTriplet(c.bars[0],0);
 finishEdit(c,{measures:[],notes:[]});
 const text=xml(c);
 assert.equal(text.match(/<type>16th<\/type><dot\/>/g).length,3);
 for(const [meter,d] of [['12/8',12],['9/8',9],['5/4',10],['3/2',12],['7/8',7]]){
   assert.match(xml({bars:[[{...restFill(1)[0],d}]],meters:[meter]}),/<rest measure="yes"\/>/);
 }
 const bars=[{repeatStart:true},{endingStart:'1',endingStop:'1',repeatEnd:2},{endingStart:'2',endingStop:'2'},{}];
 assert.deepEqual(expandRepeats(bars),[bars[0],bars[1],bars[0],bars[2],bars[3]]);
 assert.throws(()=>expandRepeats(bars.slice(0,2)),/番括弧/);
});
test('repeated measure numbers, shifted onsets and unrelated IDs block return',()=>{
 const c=make(),p=strip(c);
 p.numbers[1]=p.numbers[0];assert.ok(compareReturn(c,p).blocked.length);
 p.numbers[1]='2';p.bars[0][0].d=1;p.bars[0][1].d=3;assert.ok(compareReturn(c,p).blocked.length);
 p.measureIds=['other'];assert.match(compareReturn(c,p).blocked[0],/ID/);
});
test('MusicXML PC editions are immutable and paths and entity declarations are rejected',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'kanade-editions-'));
 t.after(()=>rm(dir,{force:true,recursive:true}));
 const c=make(),data={mode:'save',xml:xml(c),song:c.id};
 const item=await muse(dir,data),next=await muse(dir,data);
 assert.notEqual(next.edition,item.edition);
 assert.equal(item.hash,next.hash);
 assert.equal((await muse(dir,{song:c.id,mode:'status'})).length,2);
 for(const extra of [{song:'../name'},{mode:'read',edition:'../'},{xml:'<!ENTITY>'+data.xml}]){
   await assert.rejects(muse(dir,{...data,...extra}));
 }
});

test('T07 native instructions retain implicit Fine and Coda targets and reject ambiguous text',()=>{
 const native=labels=>'<museScore version="4.70">'+labels.map(text=>'<Measure><voice>'+
   (text?'<StaffText><eid>e</eid><text>'+text+'</text></StaffText>':'')+'</voice></Measure>').join('')+'</museScore>';
 const fine=[{},{signs:{fine:'yes'}},{signs:{dacapo:'yes'}}];
 const score=native(['','Fine','D.C.']);
 const converted=nativeNavigation(score,fine);
 assert.ok(converted.includes('<jumpTo>start</jumpTo><playUntil>fine</playUntil>'));
 assert.ok(converted.includes('<markerType>fine</markerType>'));
 assert.equal(nativeNavigation(converted,fine),undefined);
 assert.equal(nativeNavigation(score.replace('Fine','Fine extra'),fine),undefined);
 assert.equal(nativeNavigation(score.replace('</StaffText>','</StaffText><StaffText><eid>x</eid><text>Fine</text></StaffText>'),fine),undefined);
 const coda=[{signs:{segno:'1'}},{signs:{tocoda:'1'}},{signs:{dalsegno:'1'}},{signs:{coda:'1'}}];
 const jumped=nativeNavigation(native(['<sym>segno</sym>','To Coda','D.S.','<sym>coda</sym>']),coda);
 assert.ok(jumped.includes('<playUntil>tocoda</playUntil><continueAt>codab</continueAt>'));
 assert.ok(jumped.includes('<markerType>codab</markerType>'));
});
test('T07 Studio renaming a linked pair cannot mask changes to Fine, D.C. or an unmatched reference',()=>{
 const c=make();
 c.measures[0].signs={fine:'yes'};c.measures[1].signs={dacapo:'yes'};
 const q=strip(c);
 q.attributes=[{signs:{fine:'yes'}},{signs:{dacapo:'yes'},jumpMode:'fine'}];
 assert.deepEqual(compareReturn(c,q).blocked,[]);
 q.attributes[0].signs.fine='256';
 assert.ok(compareReturn(c,q).blocked.length);
 q.attributes[0].signs.fine='yes';q.attributes[1].signs.dacapo='no';
 assert.ok(compareReturn(c,q).blocked.length);
 c.measures[0].signs={segno:'1'};c.measures[1].signs={dalsegno:'1'};
 q.attributes=[{signs:{segno:'segno'}},{signs:{dalsegno:'segno'}}];
 assert.deepEqual(compareReturn(c,q).blocked,[]);
 q.attributes[1].signs.dalsegno='other';
 assert.ok(compareReturn(c,q).blocked.length);
});
test('T12 keep automatic Studio stems in the layout while protecting explicit directions',()=>{
 const c=make(),q=strip(c);
 q.bars[0][0].stem='up';
 assert.equal(compareReturn(c,q).differences.length,0);
 c.bars[0][0].stem='down';c.bars[0][0].manual=true;
 assert.ok(compareReturn(c,q).blocked.length);
});

test('T07 two separate D.S. chains keep their own targets and reject crossed links on return',()=>{
 const c=createScore({title:'T07',part:'Violin',genre:'',concert:'',bars:study(false),bass:false});
 const keys=['segno','tocoda','dalsegno','coda'];
 for(const [i,m] of c.measures.entries()){
   m.signs={[keys[i%4]]:i<4?'A':'B'};
   if(i%4===2)m.jumpMode='coda';
 }
 const q=strip(c);
 q.attributes=c.measures.map(({signs,jumpMode},i)=>({
   signs:{[keys[i%4]]:(i%2?'codab':'segno')+(i<4?'1':'2')},jumpMode
 }));
 assert.deepEqual(compareReturn(c,q).blocked,[]);
 for(const i of [0,1,2,3]){
   const a=q.attributes[i],b=q.attributes[i+4];
   [a.signs,b.signs]=[b.signs,a.signs];
   assert.ok(compareReturn(c,q).blocked.length);
   [a.signs,b.signs]=[b.signs,a.signs];
 }
 const words=['<sym>segno</sym>','To Coda','D.S. al Coda','<sym>coda</sym>'];
 const src='<museScore version="4.70">'+[...words,...words].map(text=>
   '<Measure><StaffText><eid>e</eid><text>'+text+'</text></StaffText></Measure>').join('')+'</museScore>';
 const converted=nativeNavigation(src,c.measures);
 for(const n of [1,2])assert.ok(converted.includes('<jumpTo>segno'+n+'</jumpTo><playUntil>tocoda'+n+'</playUntil><continueAt>codab'+n+'</continueAt>'));
 c.measures[4].repeatStart=true;c.measures[5].repeatEnd=2;
 c.measures[5].endingStart=c.measures[5].endingStop='1';
 delete c.measures[6].jumpMode;
 q.attributes=c.measures.map(({signs,jumpMode,repeatStart,repeatEnd,endingStart,endingStop})=>
   ({signs,jumpMode,repeatStart,repeatEnd,endingStart,endingStop}));
 q.attributes[6].jumpMode='coda';
 assert.ok(compareReturn(c,q).blocked.length);
 assert.equal(nativeNavigation(src,c.measures),undefined);
 delete c.measures[4].repeatStart;delete c.measures[5].repeatEnd;
 delete c.measures[5].endingStart;delete c.measures[5].endingStop;
 c.measures[7].signs.coda='A';
 assert.equal(nativeNavigation(src,c.measures),undefined);
});

test('T07 Fine and To Coda cannot mask a changed return condition',()=>{
 for(const keys of [['segno','tocoda','fine','dalsegno','coda'],['fine','segno',null,'dalsegno',null]]){
   const c=createScore({title:'T07',part:'vn',genre:'',concert:'',bars:study(false,false,5),bass:false});
   keys.forEach((key,i)=>{if(key)c.measures[i].signs={[key]:key==='fine'?'yes':'A'}});
   const q=strip(c);
   q.attributes=c.measures.map(({signs})=>({signs}));
   assert.deepEqual(compareReturn(c,q).blocked,[]);
   q.attributes[3].jumpMode='fine';
   assert.ok(compareReturn(c,q).blocked.length);
 }
});

test('T13 chord member positions follow pitch across reordering, editing and deletion',()=>{
 const c=make(),root=c.bars[0][0],id='n-'+crypto.randomUUID();
 Object.assign(root,{p:30,a:0,string:2,fret:5,chord:[{p:32,a:0,string:1,fret:3,id}]});
 const p=strip(c),n=p.bars[0][0];
 Object.assign(n,{p:32,a:0,string:1,fret:3,chord:[{p:30,a:0,string:2,fret:5}]});
 assert.deepEqual(compareReturn(c,p).differences,[]);
 for(const position of [{string:3,fret:12},{}]){
   delete n.string;delete n.fret;Object.assign(n,position);
   const result=compareReturn(c,p);
   assert.deepEqual(result.blocked,[]);assert.equal(result.differences.length,1);
   const copy=hydrate(structuredClone(c));copy.measures=structuredClone(result.next);
   finishEdit(copy,c);
   const updated=readRecord(record(copy)).measures[0].events[0];
   assert.deepEqual(updated.chord,[{p:32,a:0,id,...position}]);
   assert.deepEqual([updated.p,updated.string,updated.fret],[30,2,5]);
 }
});

test('T13 an inconsistent fret in an external chord must not repitch the tone on adoption',()=>{
 const c=make(),m=c.measures[0];
 m.tuning=[64,59,55,50,45,40];
 m.events=m.events.slice(0,2);
 for(const n of m.events)Object.assign(n,{p:30,d:4,a:0,string:2,fret:5});
 m.events[0].chord=[{p:32,a:0,string:1,fret:3,id:'n-'+crypto.randomUUID()}];
 const p=strip(c);p.attributes=[{tuning:m.tuning},{}];
 const member=p.bars[0][0].chord[0];
 Object.assign(member,{string:3,fret:13});
 assert.match(compareReturn(c,p).blocked.join(),/フレット/);
 member.fret=12;
 const result=compareReturn(c,p);
 assert.deepEqual(result.blocked,[]);
 const copy=hydrate(structuredClone({...c,measures:result.next}));finishEdit(copy,c);
 assert.deepEqual(readRecord(record(copy)).measures[0].events[0].chord,[member]);
});

import {applyProposal} from '../app/proposal.mjs';
test('T14 proposals cannot silently change a pitch through mismatched tuning',()=>{
 const c=make(),m=c.measures[0];
 m.tuning=[64,59,55,50,45,40];
 for(const n of m.events)Object.assign(n,{p:30,a:0,string:1,fret:0});
 const p=strip(c);p.attributes=[{tuning:[62,59,55,50,45,40]},{}];
 for(const n of p.bars[0])n.fret=2;
 assert.throws(()=>applyProposal(c,p,0),/対応/);
 const next=hydrate(structuredClone(c));
 next.measures[0].events[0].fret=2;
 assert.throws(()=>finishEdit(next,c,false));
 assert.equal(next.bars[0][0].a,0);
 assert.equal(c.bars[0][0].fret,0);
});

test('T07 Studio verification includes revisits and refuses missing or ambiguous events',()=>{
 const e=(id,t)=>'<event elid="'+id+'" position="'+t+'"></event>';
 const valid=e(0,0)+e(1,2000)+e(0,4000);
 assert.deepEqual(positionOrder(valid),[0,1,0]);
 for(const raw of ['',valid+e(3,3999),valid+e(1,4000),valid+e('x',5000),e(0,'9007199254740992'),valid+'<event/>'])
   assert.throws(()=>positionOrder(raw),/演奏位置/);
});
