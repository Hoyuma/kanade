import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createScore,record,readRecord,finishEdit} from '../app/document.mjs';
import {tone,study} from '../app/score.mjs';
import {total,levels} from '../app/rhythm.mjs';
import {applyEdits,describeMeasures,readPitch,pitchName,handWork} from '../app/claude-edits.mjs';
import {claudeStore,claudeApi} from '../tools/claude.mjs';

const song=()=>createScore({title:'Synthetic',part:'Tb',genre:'',concert:'',bass:false,bars:[[...Array.from({length:14},(_,i)=>tone(30+i,.5)),tone(30,1,true)],...study().slice(0,3)]});
const apply=(c,edits)=>{const before=structuredClone(c);applyEdits(c,edits);finishEdit(c,before);return c};
test('pitch names round-trip and reject anything ambiguous',()=>{
 for(const t of ['C4','F#4','Bb3','C##5','Ebb2'])assert.equal(pitchName(readPitch(t)),t);
 for(const t of ['H4','C9','4C','C#','F4 '.repeat(2)])assert.throws(()=>readPitch(t));
});
test('every operation passes the ordinary validation and keeps identities',()=>{
 const c=song(),[a,b]=c.measures,ids=b.events.map(n=>n.id);
 apply(c,[{op:'fit_tuplet',from:a.events[0].id,to:a.events[14].id}]);
 assert.deepEqual(levels(a.events[0])[0],[14,16,true,false]);
 apply(c,[{op:'replace_measure',measure:b.id,notes:[{id:ids[0],pitch:'F#4',articulations:['staccato','accent']},
   {tuplet:{actual:3,normal:2},notes:[{pitch:'C5',value:'eighth'},{pitch:'D5',value:'eighth'},{rest:true,value:'eighth'}]},{pitch:'G4',chord:['B4'],value:'half',dynamic:'mf'}]}]);
 assert.deepEqual(total(b.events),[4,1]);assert.equal(b.events[0].id,ids[0]);
 assert.deepEqual([b.events[0].p,b.events[0].a,b.events[0].art,b.events[0].extraArts[0]],[31,1,'staccato','accent']);
 assert.deepEqual([b.events[1].beam,b.events[3].beam],[undefined,undefined]);
 apply(c,[{op:'slur',from:ids[0],to:b.events[2].id},{op:'set_measure',measure:b.id,key:-2,rehearsal:'A'},{op:'insert_measures',after:b.id,count:2}]);
 assert.equal(c.measures.length,6);assert.equal(b.fifths,-2);
 const seen=describeMeasures(c,2,2)[0];
 assert.equal(seen.slurs.length,1);assert.equal(seen.notes[1].tuplets[0].actual,3);
 readRecord(structuredClone(record(c)));
});
test('invalid proposals explain themselves and leave no trace',()=>{
 for(const edits of [[],[{op:'eval'}],[{op:'set_note',note:'n-none',pitch:'C4'}]])assert.throws(()=>apply(song(),edits));
 const c=song(),m=c.measures[1];
 assert.throws(()=>apply(c,[{op:'replace_measure',measure:m.id,notes:[{pitch:'C4',value:'half'}]}]));
 const d=song();d.bars[1][0].manual=true;
 const e=readRecord(structuredClone(record(d)));applyEdits(e,[{op:'set_note',note:e.bars[1][0].id,pitch:'A5'}]);
 assert.equal(handWork(d,e),1);
});
test('Claude Code sees only opened scores and proposals wait for the user',async()=>{
 const home=await mkdtemp(join(tmpdir(),'kanade-claude-')),store=claudeStore(home),c=song();
 const child=spawn(process.execPath,['tools/mcp.mjs'],{env:{...process.env,KANADE_VAULT:home},stdio:['pipe','pipe','inherit']});
 let data='',id=0;const waiting=new Map();
 child.stdout.on('data',part=>{data+=part;for(let k;(k=data.indexOf('\n'))>=0;data=data.slice(k+1)){const m=JSON.parse(data.slice(0,k));waiting.get(m.id)?.(m)}});
 const ask=(method,params)=>new Promise(ok=>{waiting.set(++id,ok);child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')});
 const tool=async(name,args)=>(await ask('tools/call',{name,arguments:args})).result;
 try{
   const hello=await ask('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'t',version:'1'}});
   assert.equal(hello.result.serverInfo.name,'kanade');
   assert.equal((await ask('tools/list')).result.tools.length,8);
   assert.match((await tool('list_scores')).content[0].text,/開かれている楽譜はありません/);
   assert.ok((await tool('read_score',{song:'../x'})).isError);
   await claudeApi('/vault/claude',Buffer.from(JSON.stringify({action:'share',song:c.id,record:record(c),page:true})),home);
   const jpeg=Buffer.concat([Buffer.from([0xff,0xd8]),Buffer.alloc(200)]),head=Buffer.from(JSON.stringify({song:c.id,measure:c.measures[0].id})),size=Buffer.alloc(4);size.writeUInt32BE(head.length);
   await claudeApi('/vault/claude-image',Buffer.concat([size,head,jpeg]),home);
   const read=JSON.parse((await tool('read_score',{song:c.id,from:1,to:2})).content[0].text);
   assert.equal(read.measures[0].notes.length,15);
   assert.equal((await tool('see_source',{song:c.id,from:1,to:1})).content[1].type,'image');
   assert.match((await tool('see_score',{song:c.id,from:1,to:2})).content[0].text,/^<svg /);
   const notes=read.measures[0].notes,edits=[{op:'fit_tuplet',from:notes[0].id,to:notes[14].id}];
   assert.ok((await tool('propose_edits',{song:c.id,summary:'x',edits:[{op:'set_note',note:'n-x',pitch:'C4'}]})).isError);
   const sent=JSON.parse((await tool('propose_edits',{song:c.id,summary:'14連符',edits})).content[0].text);
   assert.deepEqual(sent.measures,[1]);
   // Filing a proposal changes nothing until the app applies it.
   assert.equal((await store.load(c.id)).score.bars[0].length,15);
   const state=await claudeApi('/vault/claude',Buffer.from(JSON.stringify({action:'state',song:c.id})),home);
   assert.equal(state.proposals[0].status,'open');
   await store.decide(c.id,sent.proposal,'applied');
   await assert.rejects(store.decide(c.id,sent.proposal,'declined'));
   await store.stop(c.id);
   assert.deepEqual(await store.songs(),[]);
 }finally{child.stdin.end();child.kill();await rm(home,{recursive:true,force:true})}
});
