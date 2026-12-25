import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Q,dynamicsOf,format,parse,segments} from '../engine/notation.mjs';
import {accept,check,chord,compare,merge,midi,transform,voice} from '../engine/piece.mjs';
import {editClaude,editCodex,readCodex} from '../tools/ai-setup.mjs';
import {pieceFrom,pieceStore} from '../tools/pieces.mjs';

const start=(body='',head='')=>{const {written,...piece}=pieceFrom('title 試し\nkey Dm\ntempo 1 90\npart vln1\npart vla\npart vc\npart hn\npart piano\npart perc\n'+head+'\n'+body);return piece};
const get=(p,id)=>p.parts.find(q=>q.id===id),notes=p=>p.parts.map(q=>q.notes);
test('a piece written as text reads back to the same notes and dynamics',()=>{
 const sample=parse(readFileSync(new URL('../engine/pieces/dawn-fleet.txt',import.meta.url),'utf8'));
 const p=start('@piano 1 {mf} c5:4 d5 e5:8(3) f5 g5 a5:4 | r:1\n@piano/2 1 [c3 g3]:2 f3:2 | c3:1\n@vc 1 {spic p <} (d3:16! d3 a3 d3)*4 | {ff} d3:2.<> r:4','meter 2 4/4\nmeter 3 3/4');
 for(const a of [sample,p]){const b=pieceFrom(format(a));assert.deepEqual(notes(b),notes(a));for(const [i,q] of a.parts.entries()){const x=dynamicsOf(q),y=dynamicsOf(b.parts[i]);for(let t=0;t<a.end;t+=Q)assert.ok(Math.abs(x(t)-y(t))<.006,q.id)}}
});
test('an edit replaces its bars only, keeps loudness after it and cuts notes held into it',()=>{
 const a=start('@vc 1 {p} d3:1~ | d3:1~ | d3:1 | e3:1 | f3:1'),b=parse('@vc 3 {ff} a3:1',a),v=get(b,'vc');
 assert.deepEqual(v.notes.map(n=>[n.midi,n.at/Q/4,n.dur/Q/4]),[[50,0,2],[57,2,1],[52,3,1],[53,4,1]]);
 assert.equal(dynamicsOf(v)(2*4*Q),.89);assert.equal(dynamicsOf(v)(3*4*Q),.32);
 assert.deepEqual(notes(a),notes(start('@vc 1 {p} d3:1~ | d3:1~ | d3:1 | e3:1 | f3:1')),'元の曲は変わらない');
 const m=parse('meter 2 3/4\n@vc 2 g3:2.',start('@vc 1 d3:1 | e3:1 | f3:4 g3 a3 r'));
 assert.deepEqual(get(m,'vc').notes.map(n=>n.at/Q),[0,4,7,8,9]);
 assert.throws(()=>parse('mix vc loud=3',a),/使えません/);assert.throws(()=>parse('mix vc gain=99',a),/-60〜24/);assert.throws(()=>parse('drop part tuba',a),/ありません/);
});
test('every transform does what it says and refuses to leave the range',()=>{
 const a=start('@vln1 1 {leg mf} d5:4 e5 f5 g5 | a5:1\n@vla 1 {p} [d4 f4 a4]:1 | [d4 g4 bb4]:1'),run=(op,select,args={})=>transform(a,{op,select,...args}).piece,mel=p=>get(p,'vln1').notes.map(n=>n.midi),sel={parts:['vln1'],from:1,to:1};
 assert.deepEqual(mel(run('transpose',sel,{steps:2})),[77,79,81,82,81]);
 assert.deepEqual(mel(run('invert',sel)),[74,72,70,69,81]);
 assert.deepEqual(mel(run('reverse',sel)),[79,77,76,74,81]);
 assert.deepEqual(mel(run('thin',sel,{every:2})),[74,77,81]);
 assert.deepEqual(get(run('stretch',{parts:['vln1'],from:1,to:1},{factor:2}),'vln1').notes.map(n=>[n.midi,n.at/Q]),[[74,0],[76,2],[77,4],[79,6]]);
 assert.deepEqual(get(run('copy',{parts:['vla'],voice:'top'},{part:'hn'}),'hn').notes.map(n=>n.midi),[69,70]);
 assert.equal(get(run('move',{parts:['vla']},{part:'hn'}),'vla').notes.length,0);
 assert.deepEqual(get(run('arpeggiate',{parts:['vla'],from:1,to:1},{value:1,pattern:'updown'}),'vla').notes.slice(0,4).map(n=>n.midi),[62,65,69,65]);
 const d=get(run('dynamics',{from:1,to:2},{points:[[1,'pp'],[2.5,'ff']]}),'vla');assert.ok(Math.abs(dynamicsOf(d)(3*Q)-.535)<.01);
 assert.ok(Math.abs(dynamicsOf(get(run('louder',{parts:['vla'],from:2,to:2},{by:20}),'vla'))(5*Q)-.52)<.01);
 assert.deepEqual(compare(a,run('louder',{from:1,to:2},{by:10})).parts.map(x=>x.part),['vln1','vla'],'鳴らないパートには触れない');
 assert.deepEqual(get(run('play',sel,{vel:90,push:15}),'vln1').notes[0].play,{vel:90,push:15});
 assert.ok(get(run('marks',sel,{add:['accent']}),'vln1').notes[0].accent);assert.equal(get(run('art',sel,{art:'spic'}),'vln1').notes[0].art,'spic');
 assert.equal(run('clear',sel).parts[0].notes.length,1);
 assert.throws(()=>run('transpose',sel,{semitones:36}),/音域/);assert.ok(run('transpose',sel,{semitones:36,fold:true}));
 assert.throws(()=>run('explode',sel),/op は/);assert.throws(()=>run('copy',{parts:['vla']},{part:'perc'}),/打楽器/);
});
test('chords are voiced in order, complete, and close to the previous one',()=>{
 const p=start(),v=parse(voice(p,{chords:'Dm | Bb | Gm7 C7 | F/A',parts:['vc','vla','hn','vln1']}),p),at=(id,k)=>get(v,id).notes[k].midi;
 const bass=get(v,'vc').notes.map(n=>n.midi%12);assert.deepEqual(bass,[2,10,7,0,9]);
 for(let k=0;k<5;k++){const row=['vc','vla','hn','vln1'].map(id=>at(id,k));assert.deepEqual(row,[...row].sort((a,b)=>a-b));if(k)assert.ok(Math.abs(at('vln1',k)-at('vln1',k-1))<=5)}
 assert.deepEqual(new Set(['vc','vla','hn','vln1'].map(id=>at(id,0)%12)),new Set([2,5,9]));
 assert.deepEqual(chord('F#m7b5').tones,[6,9,0,4]);assert.throws(()=>chord('Hm'),/読めません/);
});
test('likely mistakes are named with bar and part; two versions can be compared; MIDI is well formed',()=>{
 const a=start('@vln1 1 e5:1\n@vla 1 f4:1\n@vc 1 e4:1\n@hn 1 '+Array(12).fill('c4:1').join(' | ')),kinds=check(a);
 assert.ok(kinds.some(r=>r.kind==='半音のぶつかり'&&r.bars==='1'));assert.ok(kinds.some(r=>r.kind==='息継ぎ'&&r.part==='hn'));
 const b=parse('@vla 1 g4:1\nmix hn gain=2',a),c=compare(a,b);
 assert.deepEqual(c.parts.map(x=>x.part),['vla','hn']);assert.equal(c.parts[0].bars,'1');
 const m=midi(b);assert.equal(m.toString('latin1',0,4),'MThd');assert.equal(m.readUInt16BE(10),7);
 let at=14,n=0;while(at<m.length){assert.equal(m.toString('latin1',at,at+4),'MTrk');at+=8+m.readUInt32BE(at+4);n++}assert.equal(at,m.length);assert.equal(n,7);
});
test('versions stay, conflicts and locked parts are refused, and the user can unlock',async()=>{
 const home=await mkdtemp(join(tmpdir(),'kanade-compose-')),s=pieceStore(home);
 try{
   const {id}=await s.create(start('@vln1 1 {p} d5:1 | e5:1\n@vc 1 d3:1'),{by:'test',summary:'x'}),write=(base,t,info={})=>s.edit(id,base,p=>parse(t,p),{by:'AI',summary:t,...info});
   await write(1,'@vln1 2 f5:1');
   await assert.rejects(write(1,'@vln1 2 g5:1'),/第2版に進んでいます/);
   await s.lock(id,{part:'vln1',from:1,to:1});
   await assert.rejects(write(2,'@vln1 1 a5:1'),/固定/);await assert.rejects(write(2,'@vln1 1 {ff} d5:1'),/固定/);await assert.rejects(write(2,'drop part vln1'),/固定/);
   assert.equal((await write(2,'@vln1 2 g5:1\n@vc 1 a3:1')).version,3);
   assert.equal((await write(3,'@vln1 1 a5:1',{user:true})).version,4);
   await s.unlock(id,'vln1');assert.equal((await write(4,'@vln1 1 b5:1')).version,5);
   assert.equal(get((await s.load(id,1)).piece,'vln1').notes[1].midi,76);
   const both=await Promise.allSettled([write(5,'@vc 1 c3:1'),write(5,'@vc 1 e3:1')]);assert.deepEqual(both.map(r=>r.status).sort(),['fulfilled','rejected']);
   await assert.rejects(s.load('../x'),/指定/);
 }finally{await rm(home,{recursive:true,force:true})}
});
test('an AI writes, revises, restores and exports with the tools alone',async()=>{
 const home=await mkdtemp(join(tmpdir(),'kanade-compose-')),child=spawn(process.execPath,['tools/compose-mcp.mjs'],{env:{...process.env,KANADE_COMPOSE:home,KANADE_SOUNDS:join(home,'none')},stdio:['pipe','pipe','inherit']});
 let data='',id=0;const waiting=new Map();
 child.stdout.on('data',part=>{data+=part;for(let k;(k=data.indexOf('\n'))>=0;data=data.slice(k+1)){const m=JSON.parse(data.slice(0,k));waiting.get(m.id)?.(m)}});
 const ask=(method,params)=>new Promise(ok=>{waiting.set(++id,ok);child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')}),raw=async(name,args={})=>(await ask('tools/call',{name,arguments:args})).result;
 const tool=async(name,args)=>{const r=await raw(name,args);assert.ok(!r.isError,JSON.stringify(r));return JSON.parse(r.content[0].text)};
 try{
   const hello=await ask('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'codex-mcp-client',version:'1'}});assert.equal(hello.result.serverInfo.name,'kanade-compose');assert.ok(hello.result.instructions.length<4000);
   for(const t of (await ask('tools/list')).result.tools)assert.ok(t.description.length<2000,t.name);
   for(const topic of ['process','text','instruments','orchestration','expression','mix','film'])assert.ok((await raw('guide',{topic})).content[0].text.length>200);
   const p=await tool('start_piece',{title:'小さな曲',ensemble:'弦楽四重奏',text:'key Dm\ntempo 1 80\nsection 1-2 始まり'}),piece=p.piece;
   const bad=await raw('write',{piece,base:1,text:'@vc 1 d3:2 | c1:1',summary:'x'});assert.ok(bad.isError);assert.match(bad.content[0].text,/第1小節[^]*第2小節/);
   const w=await tool('write',{piece,base:1,text:'@vln1 1 {leg p <} d5:2 f5 | {f} a5:1\n@vc 1 {p} d3:1 | a2:1',summary:'骨格'});assert.equal(w.version,2);assert.deepEqual(Object.keys(w.changed).sort(),['vc','vln1']);
   const t=await tool('transform',{piece,base:2,op:'copy',select:{parts:['vln1']},args:{part:'vln2',semitones:-12},summary:'重ねる'});assert.equal(t.notes,3);
   const read=await raw('read',{piece,parts:['vln2']});assert.match(read.content[1].text,/@vln2 1 \{leg p <\} d4:2 f4 \| \{f\} a4:1/);
   assert.equal((await raw('see',{piece,kind:'overview'})).content[0].mimeType,'image/png');assert.equal((await raw('see',{piece,kind:'roll'})).content[0].mimeType,'image/png');
   assert.match((await raw('listen',{piece})).content[0].text,/音源の準備/);
   assert.equal((await tool('versions',{piece,action:'restore',version:1})).version,4);assert.equal((await tool('versions',{piece,action:'restore',version:3})).version,5);
   await raw('versions',{piece,action:'lock',part:'vc'});assert.ok((await raw('write',{piece,base:5,text:'@vc 1 e3:1',summary:'x'})).isError);
   assert.ok((await raw('versions',{piece,action:'unlock',part:'vc'})).isError);
   assert.equal((await readFile((await tool('export',{piece,format:'midi'})).file)).toString('latin1',0,4),'MThd');
   assert.equal((await ask('tools/call',{name:'nope'})).error.code,-32602);
 }finally{child.stdin.end();await new Promise(ok=>child.on('close',ok));await rm(home,{recursive:true,force:true})}
});
test('two writers are joined by part, and the same part is never overwritten',()=>{
 const base=start('@vln1 1 d5:1 | e5:1\n@vc 1 d3:1'),mine=parse('@vln1 2 f5:1\ntempo 2 80',base),theirs=parse('@vc 1 a2:1\nmix vc gain=2\npart cb\n@cb 1 d2:1',base),r=merge(base,mine,theirs);
 assert.deepEqual(r.conflicts,[]);assert.equal(get(r.piece,'vln1').notes[1].midi,77);assert.equal(get(r.piece,'vc').notes[0].midi,45);assert.equal(r.piece.mix.vc.gain,2);assert.equal(r.piece.tempos.length,2);assert.ok(get(r.piece,'cb'));
 assert.deepEqual(merge(base,mine,parse('@vln1 1 g5:1',base)).conflicts,['vln1']);
 assert.deepEqual(merge(base,parse('meter 2 3/4\n@vln1 2 e5:2.',base),theirs).conflicts,['meters']);
 // Undo is the same join, backwards.
 const undone=merge(mine,base,r.piece);assert.equal(get(undone.piece,'vln1').notes[1].midi,76);assert.equal(get(undone.piece,'vc').notes[0].midi,45);
});
test('a piece from the screen is rebuilt field by field or refused',()=>{
 const p=start('@vln1 1 {p <} d5:4! e5 f5 g5 | {f} a5:1'),plain=x=>JSON.parse(JSON.stringify(x)),with_=f=>{const q=plain(p);f(q);return ()=>accept(q)};
 assert.deepEqual(plain(accept(plain(p))),plain(p));
 for(const f of [q=>q.parts[0].notes[0].midi=20,q=>q.parts[0].notes[0].at=.3,q=>q.parts[0].notes[0].art='kazoo',q=>q.parts[0].id='../x',q=>q.mix={vln1:{gain:900}},q=>q.mix={vln1:{constructor:1}},q=>q.parts.push(q.parts[0]),q=>q.title='a\nb',q=>q.meters=[],q=>q.meters[0].meter='4/3',q=>q.bars=1e9])assert.throws(with_(f),/確認|調は/);
 // Eighths of a tick are places, but a gap of half a tick has no written value.
 assert.throws(with_(q=>q.parts[0].notes[0].at=.5),/第1小節.*音符で書けません/);
 const q=plain(p);q.extra='x';q.parts[0].notes[0].evil=1;const clean=accept(q);assert.ok(!('extra' in clean)&&!('evil' in clean.parts[0].notes[0]));
});
test('written values for the staff fill each bar exactly',()=>{
 const p=start('@vln1 1 d5:8(3) e5 f5 g5:4. a5:8 b5:4~ | b5:2.. r:8','meter 3 6/8');
 for(const b of [1,2,3]){const s=segments(p,get(p,'vln1').notes,b);if(b<3)assert.equal(s.reduce((n,x)=>n+x.ticks,0),p.starts[b+1]-p.starts[b]);else assert.equal(s.length,0)}
 const one=segments(p,get(p,'vln1').notes,1);assert.deepEqual(one.map(s=>[s.value,s.dots,s.tuplet]),[[8,0,3],[8,0,3],[8,0,3],[4,1,0],[8,0,0],[4,0,0]]);assert.ok(one.at(-1).tied);assert.equal(segments(p,get(p,'vln1').notes,2)[0].first,false);
});
test('one note without a written length neither closes the score nor gets stored',async()=>{
 const p=start('@vln1 1 d5:1 | e5:1'),q=structuredClone(p);Object.assign(q.parts[0].notes[0],{at:Q*4-Q/24-1,dur:Q/24+1});
 const s=segments(q,q.parts[0].notes,1);assert.equal(s.reduce((n,x)=>n+x.ticks,0),q.starts[2]-q.starts[1]);assert.ok(s.every(x=>x.value>0));
 const home=await mkdtemp(join(tmpdir(),'kanade-odd-')),store=pieceStore(home);
 try{const {id}=await store.create(p,{by:'試験'});await assert.rejects(store.edit(id,1,()=>q,{by:'試験'}),/第1小節.*音符で書けません/);assert.equal((await store.load(id)).meta.version,1)}
 finally{await rm(home,{recursive:true,force:true})}
});
test('the compose server registers beside the correction server',()=>{
 const a={command:'node',args:['mcp.mjs']},b={name:'kanade-compose',command:'node',args:['compose-mcp.mjs']},toml=editCodex(editCodex('',a),b);
 assert.deepEqual(readCodex(toml).args,['mcp.mjs']);assert.deepEqual(readCodex(toml,'kanade-compose').args,['compose-mcp.mjs']);assert.equal(editCodex(editCodex(toml,a),b).match(/mcp_servers/g).length,2);
 assert.deepEqual(Object.keys(JSON.parse(editClaude(editClaude('{}',a),b)).mcpServers),['kanade','kanade-compose']);
});
test('requests from a phone enter the same list once, are never lost while they wait, and are answered through MCP',async t=>{
 const {phone}=await import('../tools/compose-phone.mjs'),home=await mkdtemp(join(tmpdir(),'kanade-phone-'));t.after(()=>rm(home,{recursive:true,force:true}));
 const store=pieceStore(home),{id}=await store.create(start('@vc 1 c3:1'),{by:'x',summary:'作る'}),note=(n,x={})=>phone(store,'phoneNote',id,{note:{id:n,rev:1,text:'もっと静かに',from:1,to:1,heard:1,...x}}),all=async()=>(await store.meta(id)).requests??[];
 assert.equal((await note('a')).state,'open');await note('a');await note('a',{rev:2,text:'もっと前へ',parts:['vc'],section:'頂点'});await note('a');assert.deepEqual((await all()).map(r=>[r.id,r.rev,r.text,r.heard]),[['a',2,'もっと前へ',1]]);
 assert.equal((await phone(store,'phoneNote','p-ffffffff',{note:{id:'z',rev:1,text:'x',heard:1}})).state,'elsewhere');
 await note('b');assert.equal((await note('b',{rev:2,cancel:true})).state,'cancelled');assert.equal((await all()).length,1);
 // 70 answered ones do not push out the one that waits.
 await store.requests(id,l=>[...l,...Array.from({length:70},(_,i)=>({id:'o'+i,text:'済み',done:'x'}))]);assert.ok((await all()).some(r=>r.id==='a')&&(await all()).length===60);
 await store.edit(id,1,p=>{p.title='次';return p},{by:'x',summary:'進める'});
 const c=spawn(process.execPath,['tools/compose-mcp.mjs'],{env:{...process.env,KANADE_COMPOSE:home},stdio:['pipe','pipe','inherit']});t.after(()=>c.kill());let buffer='';const waiting=[];c.stdout.on('data',d=>{buffer+=d;let i;while((i=buffer.indexOf('\n'))>=0){waiting.shift()(JSON.parse(buffer.slice(0,i)));buffer=buffer.slice(i+1)}});
 let n=0;const rpc=(method,params)=>new Promise(ok=>{waiting.push(ok);c.stdin.write(JSON.stringify({jsonrpc:'2.0',id:++n,method,params})+'\n')}),tool=async(name,args)=>(await rpc('tools/call',{name,arguments:args})).result;
 const hello=await rpc('initialize',{clientInfo:{name:'claude-code'}});assert.match(hello.result.instructions,/指示を書いておいた/);
 const listed=JSON.parse((await tool('list_pieces',{})).content[0].text)[0].requests;assert.equal(listed.length,1);assert.deepEqual([listed[0].text,listed[0].section,listed[0].heardVersion,listed[0].currentVersion,listed[0].from_phone],['もっと前へ','頂点',1,2,true]);assert.match(listed[0].caution,/ずれ/);
 await note('a',{rev:3,text:'やっぱり静かに'});const late=await tool('finish_request',{piece:id,request:'a',reply:'前へ出しました'});assert.ok(late.isError);assert.match(late.content[0].text,/やっぱり静かに/);
 assert.ok(!(await tool('finish_request',{piece:id,request:'a',reply:'静かにしました'})).isError);assert.ok((await tool('finish_request',{piece:id,request:'a',reply:'二度目'})).isError);
 await phone(store,'phoneSet',id,{on:true});await phone(store,'phoneSent',id,{version:1,parcel:'s'});let p=(await phone(store,'phones')).pieces[0];assert.deepEqual([p.due,p.answers[0].reply,p.answers[0].version,p.answers[0].rev],[true,'静かにしました',2,3]);
 assert.equal((await note('a',{rev:4,text:'まだ'})).state,'done');await phone(store,'phoneTold',id,{request:'a',rev:3});await phone(store,'phoneSent',id,{version:2,parcel:'s'});p=(await phone(store,'phones')).pieces[0];assert.deepEqual([p.due,p.answers.length],[false,0]);
});
