import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createScore,record} from '../app/document.mjs';
import {tone} from '../app/score.mjs';
import {playbackCopy,studioNavigation} from '../app/studio-copy.mjs';
import {nativeNavigation,muse} from '../tools/muse.mjs';
import {setTrill} from '../app/trills.mjs';

const sample=()=>createScore({title:'Test',genre:'',part:'Piano',concert:'',bass:false,
 bars:Array.from({length:4},()=>[tone(28,8)]),attributes:[{},{repeatStart:true},{repeatEnd:2},{}]});
async function scratch(t){
 const dir=await mkdtemp(join(tmpdir(),'kanade-audition-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 return dir;
}
test('T07 send every ordinary and mixed repeat. Native markers must precede the first voice',()=>{
 const c=sample();
 assert.equal(studioNavigation(c.measures)[2].repeatEnd,2);
 c.measures[1].signs={segno:'A'};
 Object.assign(c.measures[3],{signs:{dalsegno:'A'},jumpMode:'plain'});
 const native='<museScore version="4.70">'+['','<sym>segno</sym>','','D.S. (最後まで)'].map(t=>
   '<Measure><voice>'+(t?'<StaffText><eid>id</eid><text>'+t+'</text></StaffText>':'')+
   '<Chord/></voice><voice><Rest/></voice></Measure>').join('')+'</museScore>';
 const bars=studioNavigation(c.measures);
 const out=nativeNavigation(native,bars);
 assert.match(out,/<Marker>.*<\/Marker><voice>/);
 assert.match(out,/<Jump>.*<\/Jump><voice>/);
 assert.equal((out.match(/<Rest\/>/g)??[]).length,4);
 bars[2].endingStart=bars[2].endingStop='1';
 assert.equal(nativeNavigation(native,bars),undefined);
});
test('T07 repeated chord ties connect only physically adjacent visits, original IDs and history are untouched',async t=>{
 const c=sample();
 for(const [i,m] of c.measures.entries()){
   m.layers={2:[{...tone(21,8),id:'secondary-'+i}]};
   const tie=i===0||i===2;
   m.events[0].chord=[{p:31,a:0,id:'chord-'+i,tie}];
   m.layers[2][0].tie=tie;
 }
 c.measures[1].events[0].manual=true;
 const before=structuredClone(record(c));
 const {xml,playback}=playbackCopy(c);
 assert.deepEqual(playback,[1,2,3,2,3,4]);
 assert.match(xml,/【奏・演奏専用】/);
 assert.doesNotMatch(xml,/<repeat|chord-0|secondary-0/);
 assert.equal((xml.match(/<tie type="start"/g)??[]).length,4);
 assert.equal((xml.match(/<tie type="stop"/g)??[]).length,4);
 assert.deepEqual(structuredClone(record(c)),before);
 const dir=await scratch(t);
 await assert.rejects(muse(dir, {song:'test',mode:'make',xml}),/演奏専用/);
 await assert.rejects(muse(dir, {song:'test',mode:'make',xml,playback:[0]}),/演奏専用/);
});
test('T08 independent copy resets known speed, dynamics and playing technique, holds unknown initial speed',()=>{
 const c=sample();
 Object.assign(c.bars[2][0],{words:'pizz.',dyn:'pp',tempo:120});
 assert.throws(()=>playbackCopy(c),/速度/);
 c.bars[0][0].tempo=60;
 const copy=playbackCopy(c).xml.split('<measure number=')[4];
 assert.match(copy,/<words>arco<\/words>/);
 assert.match(copy,/<dynamics><mf\/>/);
 assert.match(copy,/<sound tempo="60"/);
 assert.equal(c.bars[1][0].words,undefined);
 assert.equal(c.bars[1][0].dyn,'');
});
test('T08 protect crossing slurs and check expansion cost before serializing',()=>{
 const c=sample();
 c.bars[0][0].slur='start';c.bars[1][0].slur='stop';
 assert.throws(()=>playbackCopy(c),/接続線/);
 c.measures[2].repeatEnd=10000;
 assert.throws(()=>playbackCopy(c),/512/);
 c.measures[2].repeatEnd=200;
 c.measures[2].events=Array.from({length:32},()=>({...tone(30,.25),chord:[{p:31,a:0}]}));
 assert.throws(()=>playbackCopy(c),/8,192/);
});
test('T08 removing a tie on re-entry cannot change the following trill neighbour',()=>{
 const c=sample();
 c.measures[0].events=[{...tone(31,8),tie:true,a:1}];
 const trill=tone(30);
 c.measures[1].events=[{...tone(31),a:1},trill,tone(28,4)];
 setTrill([trill]);
 assert.throws(()=>playbackCopy(c),/補助音/);
});
test('T08 an audition holds pedal tails reaching a jump, including a tied attack in another voice',()=>{
 const c=sample();
 c.bars[2][0].pedal='line';
 assert.throws(()=>playbackCopy(c),/第3小節.*ペダル/);
 c.measures[2].events=[{...tone(28,2),pedal:'line'},tone(30,6)];
 assert.match(playbackCopy(c).xml,/<pedal type="stop"/);
 c.measures[1].layers={2:[{...tone(21,8),tie:true,pedal:'sign'}]};
 c.measures[2].layers={2:[tone(21,8)]};
 assert.throws(()=>playbackCopy(c),/ペダル/);
});
test('T07 deny a normal Studio edition only on a non-adjacent arrival at an incoming tie',async t=>{
 const c=sample();
 const secondary=p=>({2:[{...tone(21,8),chord:[{p:23,a:0,tie:p}]}]});
 c.measures[1].layers=secondary(true);
 c.measures[2].layers=secondary(false);
 assert.ok(studioNavigation(c.measures).every(m=>!m.tieArrival));
 c.measures[0].layers=secondary(true);
 const navigation=studioNavigation(c.measures);
 assert.deepEqual(navigation.map(m=>!!m.tieArrival),[false,true,false,false]);
 const dir=await scratch(t);
 await assert.rejects(muse(dir,{song:'test',mode:'make',xml:'<score-partwise/>',navigation}),/XML/);
 await assert.rejects(muse(dir,{song:'test',mode:'make',xml:'<score-partwise></score-partwise>',navigation}),/第2小節.*タイ/);
 const fromSource=studioNavigation(sample().measures,{events:[{onset:[0,1],ties:['stop'],i:1}]});
 assert.equal(fromSource[1].tieArrival,true);
});

test('T07 guard skipped glissandi including other voices, original staves and a final Fine',async t=>{
 const c=sample(),dir=await scratch(t);
 c.measures[1].events[0].glide=true;
 assert.ok(studioNavigation(c.measures).every(b=>!b.slideDeparture));
 c.measures[2].layers={2:[{...tone(21,8),delivery:'slide'}]};
 const navigation=studioNavigation(c.measures);
 assert.deepEqual(navigation.map(m=>!!m.slideDeparture),[false,false,true,false]);
 await assert.rejects(muse(dir,{song:'test',mode:'make',xml:'<score-partwise></score-partwise>',navigation}),/第3小節.*滑奏/);
 const source={events:[{onset:[0,1],ties:[],el:{querySelector:s=>s.includes('slide')},i:3}]};
 assert.equal(studioNavigation(sample().measures,source)[2].slideDeparture,true);
 const outside=(i,t,start)=>({p:2,staff:'2',voice:'4',onset:[t,1],i,ties:[],
   el:{querySelector:s=>s.includes('slide')&&s.includes(start?'start':'stop')}});
 const events=[outside(2,3,true),outside(2,3,false),outside(3,1,false)];
 assert.equal(studioNavigation(sample().measures,{events})[2].slideDeparture,true);
 events.splice(1,1,outside(2,4,false));
 assert.ok(!studioNavigation(sample().measures,{events})[2].slideDeparture);
 const f=sample().measures;
 f[1].signs={fine:'yes'};f[1].events[0].glide=true;
 f[3].signs={dacapo:'yes'};f[3].jumpMode='fine';
 assert.equal(studioNavigation(f)[1].slideDeparture,true);
});

test('T04 T12 guard the exact edited Studio copy without rejecting XML archival',async t=>{
 const dir=await scratch(t);
 const {studioRisks}=await import('../app/studio-risks.mjs');
 const mark='<direction><direction-type><octave-shift type="up" size="8"/></direction-type></direction>';
 const note='<note><voice>1</voice><staff>01</staff></note>';
 const other='<note><voice>2</voice></note>';
 const part=body=>'<part><measure>'+body+'</measure></part>';
 const doc=body=>'<score-partwise>'+body+'</score-partwise>';
 const slur='<note><chord/><notations><slur type="start"/></notations></note>';
 const after='<note><grace steal-time-previous="18"/><voice>1</voice></note>';
 const separate=doc(part(note+mark)+part(other+'<!--'+slur+'-->'));
 assert.deepEqual(studioRisks(separate),[]);
 const opaque=doc(part(note+other+mark+after)).replace(/<voice>(\d)<\/voice>/g,'<voice><![CDATA[$1]]></voice>');
 assert.match(studioRisks(opaque).join(''),/CDATA/);
 assert.ok(studioRisks(doc(part(note+other.replace('2','&#50;')+mark))).length);
 assert.deepEqual(studioRisks(doc(part(note+slur)),{playback:true}),[]);
 const cueStaff='<attributes><staff-details><staff-type>cue</staff-type></staff-details></attributes>';
 const cueAfter=after.replace('<voice>','<cue/><voice>');
 for(const xml of [doc(part(cueStaff+note)),doc(part(cueAfter))])
   assert.equal(studioRisks(xml,{playback:true}).length,1);
 for(const data of [mark+note+other,note+slur,after+other,cueStaff+note,cueAfter]){
   const xml=doc(part(note)+part(data));
   const req={song:'test',xml};
   assert.equal(studioRisks(xml).length,1);
   await assert.rejects(muse(dir,{...req,mode:'make'}),/生成を保留/);
   await muse(dir,{...req,mode:'save'});
 }
});
