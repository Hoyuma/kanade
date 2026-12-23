import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readFile,writeFile,readdir,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createScore,record,readRecord,finishEdit} from '../app/document.mjs';
import {tone,study} from '../app/score.mjs';
import {total,levels} from '../app/rhythm.mjs';
import {applyEdits,describeMeasures,readPitch,pitchName,handWork} from '../app/ai-edits.mjs';
import {touched,stack,coverage,baseOf,kindOf,rowsOf,comparedChecks,stageMark,stages} from '../app/ai-edits.mjs';
import {pendingChecks,settleCheck} from '../app/checks.mjs';
import {aiStore,aiApi} from '../tools/ai.mjs';
import {packPage,readPage} from '../tools/ai-picture.mjs';
import {editCodex,readCodex,editClaude,register,setupState} from '../tools/ai-setup.mjs';
import {truth,faulty,drawPage,frameOf} from './ai-fixture.mjs';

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

test('proposals that take a slur off and put it back elsewhere are taken together',()=>{
 const c=createScore({title:'Synthetic',part:'Vn',genre:'',concert:'',bass:false,bars:[[tone(30,2),tone(31,2),tone(32,2),tone(33,2)]]});
 const [a,,b,d]=c.bars[0].map(n=>n.id),slurs=x=>describeMeasures(x,1,1)[0].slurs.map(s=>[s.from,s.to]);
 apply(c,[{op:'slur',from:a,to:b}]);
 const {after,problems}=stack(c,[{id:'p-off',edits:[{op:'slur',from:a,to:b,remove:true}]},{id:'p-on',edits:[{op:'slur',from:a,to:d}]}]);
 assert.equal(problems.size,0);
 const take=(from,next,stepped)=>{const before=structuredClone({measures:from.measures,notes:from.notes,bass:from.bass}),x=readRecord(structuredClone(record(from)));x.measures=structuredClone(next.measures);finishEdit(x,before,true,stepped);return x};
 // One edit by hand may still not move an end of a slur unawares.
 assert.throws(()=>take(c,after,false),/スラーの接続先/);
 assert.deepEqual(slurs(take(c,after,true)),[[a,d]]);
 // The score itself is checked either way.
 const broken=structuredClone({measures:after.measures});broken.measures[0].events.pop();
 assert.throws(()=>take(c,broken,true));
});

test('only what the AI compared as it stands now leaves the list of checks',()=>{
 const c=faulty(),ids=c.measures.map(m=>m.id),see=m=>Object.fromEntries(Object.keys(stages).map(s=>[s,stageMark(m,s)]));
 c.measures[0].detachedAudit={summary:'x',global:[],groups:[{reason:'原譜との比較は未完了です',ids:ids.slice(0,8)}],seen:[],unverified:true};
 const progress={checked:Object.fromEntries(c.measures.slice(0,7).map(m=>[m.id,see(m)])),unsure:[{id:ids[1],stage:'signs',note:'読めない'}]};
 c.measures[2].request='2拍目はミ♭';delete progress.checked[ids[3]].signs;c.measures[4].events.find(n=>!n.r).p+=1;
 const list=()=>comparedChecks(c,progress,[{base:{[ids[5]]:['','']}}]),{done,left}=list();
 // Undecided, with a memo, one stage missing, changed since, proposal waiting, never seen.
 assert.deepEqual(done.map(p=>p.i),[0,6]);assert.equal(left,6);
 const notes=JSON.stringify(c.measures.map(m=>m.events));
 for(const p of done)settleCheck(c,p.i);
 assert.deepEqual(pendingChecks(c).map(p=>p.i),[1,2,3,4,5,7]);assert.equal(list().done.length,0);
 assert.equal(JSON.stringify(c.measures.map(m=>m.events)),notes);
});
const pitches=c=>c.measures.map(m=>m.events.map(n=>n.r?'r'+n.d:pitchName(n)+n.d).join(' '));
const spell=bar=>bar.map(n=>n.r?{rest:true,value:'quarter'}:{pitch:pitchName(n),value:({1:'eighth',2:'quarter',4:'half',8:'whole'})[n.d]});
const filed=(c,edits,id)=>{const after=stack(c,[{id,edits,base:{}}]);assert.equal(after.problems.size,0,[...after.problems.values()].join());return {id,edits,kind:kindOf(edits),base:baseOf(c,touched(c,after.after)),after:after.after}};
test('split, merge, delete and insert keep writing on its place of the source',()=>{
 const c=faulty(),t=truth(),at=i=>c.measures[i].id;
 const m=c.measures[5],mark=(id,u,extra)=>({id,measureId:m.id,layer:'source',color:0,bpm:80,text:id,u,v:2,...extra});
 c.notes=[mark('a-left',.25,{noteId:m.events[0].id}),mark('a-right',.75),{id:'a-line',measureId:m.id,layer:'source',color:0,bpm:80,points:[{u:.4,v:1},{u:.6,v:1}]},
   {...mark('a-lost',.5),measureId:at(9)}];
 m.events[0].manual=true;
 const page=({id,u,measureId})=>{const r=c.measures.find(m=>m.id===measureId).regions[0];return r.x+u*r.w},before=c.notes.filter(a=>a.u!=null).map(page);
 apply(c,[{op:'split_measure',measure:m.id,at:499,first:spell(t.bars[5]),second:spell(t.bars[6])}]);
 assert.equal(c.measures.length,16);assert.equal(c.measures[6].number,'7');
 assert.deepEqual(pitches(c).slice(5,7),pitches(t).slice(5,7));
 const byId=id=>c.notes.filter(a=>a.id===id)[0];
 assert.equal(byId('a-left').measureId,m.id);assert.equal(byId('a-right').measureId,c.measures[6].id);
 assert.equal(c.notes.filter(a=>a.points).length,2);
 c.notes.filter(a=>a.u!=null).forEach((a,k)=>assert.ok(Math.abs(page(a)-before[k])<1e-6));
 assert.ok(byId('a-left').needsTarget,'the rewritten note no longer exists, its memo stays');
 // Undo the split by merging, then split again without spelling out the notes.
 const whole=c.measures[5].regions[0].x+c.measures[5].regions[0].w;
 assert.ok(Math.abs(c.measures[6].regions[0].x-whole)<1e-9);
 apply(c,[{op:'delete_measure',measure:c.measures[10].id},{op:'set_frame',measure:c.measures[9].id,frame:{x:Math.round(frameOf(2,1).x*1000),w:Math.round(frameOf(2,1).w*1000)}}]);
 const lost=byId('a-lost');
 assert.deepEqual([lost.measureId,lost.page,lost.sourceId],[undefined,1,c.sourceId]);
 apply(c,[{op:'insert_measures',after:c.measures.at(-1).id,frames:[{x:709,w:210}],notes:[spell(t.bars[15])]}]);
 assert.deepEqual(pitches(c).filter((_,i)=>i!==1),pitches(t).filter((_,i)=>i!==1));
 assert.deepEqual(rowsOf(c).map(r=>r.measures.length),[4,4,4,4]);
 readRecord(structuredClone(record(c)));
 const d=faulty();
 assert.throws(()=>apply(d,[{op:'split_measure',measure:d.measures[5].id,at:999}]),/内側/);
 assert.throws(()=>apply(d,[{op:'split_measure',measure:d.measures[5].id,at:500}]),/first と second/);
 apply(d,[{op:'merge_measures',measure:d.measures[8].id,notes:spell(t.bars[9])}]);
 assert.equal(d.measures.length,14);assert.deepEqual(rowsOf(d)[2].measures.length,4);
 assert.ok(Math.abs(d.measures[8].regions[0].w-frameOf(2,1).w)<1e-9);
});
test('long rests grow and shrink with one shared frame',()=>{
 const c=faulty(),rest=c.measures[3];
 apply(c,[{op:'replace_measure',measure:rest.id,notes:[{rest:true,value:'whole'}]},{op:'set_long_rest',measure:rest.id,count:8}]);
 assert.equal(c.measures.length,22);assert.equal(rest.restSpan,8);
 assert.deepEqual(c.measures[10].regions,rest.regions);assert.equal(c.measures[11].number,'12');
 assert.equal(rowsOf(c)[0].measures.length,11);
 apply(c,[{op:'set_long_rest',measure:c.measures[7].id,count:6}]);
 assert.equal(rest.restSpan,6);assert.equal(c.measures.length,20);
 apply(c,[{op:'set_long_rest',measure:rest.id,count:1}]);assert.equal(rest.restSpan,undefined);
 assert.throws(()=>apply(c,[{op:'set_long_rest',measure:c.measures[0].id,count:4}]),/音符/);
});
test('proposals build on one another with the same identities on both sides',()=>{
 const c=faulty(),t=truth(),a=filed(c,[{op:'split_measure',measure:c.measures[5].id,at:499,first:spell(t.bars[5]),second:spell(t.bars[6])}],'11111111-1111-4111-8111-111111111111');
 const made=a.after.measures[6];
 const b=filed(a.after,[{op:'set_note',note:made.events[0].id,rest:true}],'22222222-2222-4222-8222-222222222222');
 const third=filed(b.after,[{op:'set_note',note:b.after.measures[6].events[0].id,pitch:'C5'}],'33333333-3333-4333-8333-333333333333');
 const all=stack(c,[a,b,third]);
 assert.equal(all.problems.size,0);assert.equal(pitchName(all.after.measures[6].events[0]),'C5');
 // Without its foundation a later proposal is refused, never misapplied.
 assert.deepEqual([...stack(c,[b,third]).problems.keys()],[b.id,third.id]);
 // An edit elsewhere does not disturb them, an edit of the measure does.
 const twin=()=>readRecord(structuredClone(record(c))),other=twin();other.measures[0].events[0].p++;assert.equal(stack(other,[a,b]).problems.size,0);
 const same=twin();same.measures[5].events[0].p++;assert.equal(stack(same,[a]).problems.size,1);
 assert.equal(kindOf([{op:'set_measure',key:1}]),'meter');assert.equal(kindOf([{op:'set_note',dynamic:'p'}]),'signs');
});
test('settings of both apps gain one entry and keep the rest',async()=>{
 const server={command:'C:\\Users\\名前\\奏\\node.exe',args:['C:\\Users\\名前\\奏\\tools\\mcp.mjs']};
 const toml='model = "x" # note\r\n\r\n[mcp_servers.other]\r\ncommand = "[mcp_servers.kanade]"\r\n[mcp_servers.kanade]\r\ncommand = "old"\r\n[mcp_servers.kanade.env]\r\nA = "1"\r\n[features]\r\nmemories = true\r\n';
 const next=editCodex(toml,server);
 assert.deepEqual({...readCodex(next)},{...server,off:false});
 assert.equal(next.split('[mcp_servers.kanade]\r\n').length,2);assert.ok(!next.includes('A = "1"')&&next.includes('memories = true')&&next.includes('# note'));
 assert.ok(!/[^\r]\n/.test(next));assert.equal(editCodex(next,server),next);
 assert.throws(()=>editCodex('mcp_servers = {}\n',server),/別の書き方/);
 const json=JSON.parse(editClaude('{"oauthAccount":{"a":1},"mcpServers":{"x":{"command":"y"}}}',server));
 assert.deepEqual(Object.keys(json.mcpServers),['x','kanade']);assert.deepEqual(json.oauthAccount,{a:1});
 const dir=await mkdtemp(join(tmpdir(),'kanade-setup-')),where={claude:join(dir,'.claude.json'),codex:join(dir,'codex','config.toml')};
 try{
   await assert.rejects(register('claude',server,where));await assert.rejects(register('codex',server,where));
   await writeFile(where.claude,'{"numStartups":3}');await mkdir(join(dir,'codex'));await writeFile(where.codex,toml);await writeFile(join(dir,'codex','auth.json'),'secret');
   assert.equal((await setupState(server,where)).codex,'other');
   for(const app of ['claude','codex']){const r=await register(app,server,where);assert.ok(r.changed&&r.backup);assert.equal((await register(app,server,where)).changed,false)}
   const state=await setupState(server,where);assert.deepEqual([state.claude,state.codex],['ready','ready']);
   assert.equal(JSON.parse(await readFile(where.claude,'utf8')).numStartups,3);
   assert.deepEqual((await readdir(join(dir,'codex'))).filter(n=>!n.includes('.bak')).sort(),['auth.json','config.toml']);
   assert.ok(!(await readdir(dir)).some(n=>n.endsWith('.lock')));
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('an AI finds planted division errors with the tools alone, and the user decides',async()=>{
 const home=await mkdtemp(join(tmpdir(),'kanade-ai-')),store=aiStore(home),c=faulty(),t=truth();
 const child=spawn(process.execPath,['tools/mcp.mjs'],{env:{...process.env,KANADE_VAULT:home},stdio:['pipe','pipe','inherit']});
 let data='',id=0;const waiting=new Map();
 child.stdout.on('data',part=>{data+=part;for(let k;(k=data.indexOf('\n'))>=0;data=data.slice(k+1)){const m=JSON.parse(data.slice(0,k));waiting.get(m.id)?.(m)}});
 const ask=(method,params)=>new Promise(ok=>{waiting.set(++id,ok);child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')});
 const raw=async(name,args={})=>(await ask('tools/call',{name,arguments:args})).result;
 const tool=async(name,args)=>{const r=await raw(name,args);assert.ok(!r.isError,JSON.stringify(r));return JSON.parse(r.content[0].text)};
 const app=body=>aiApi('/vault/ai',Buffer.from(JSON.stringify(body)),home);
 try{
   const hello=await ask('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'codex-mcp-client',version:'1'}});
   assert.equal(hello.result.serverInfo.name,'kanade');assert.ok(hello.result.instructions.length<4000);
   const {tools}=(await ask('tools/list')).result;
   for(const t of tools){assert.ok(t.description.length<4000,t.name);assert.ok(JSON.stringify(t.inputSchema).length<5000,t.name)}
   // Nothing is readable, not even a title, until the user opens the score.
   assert.match((await raw('open_score',{title:'合成'})).content[0].text,/起動していない/);
   assert.ok((await raw('read_score',{song:'../x'})).isError);
   const polling=app({action:'poll',seen:[]}),asking=(await new Promise(ok=>setTimeout(ok,60)),raw('open_score',{title:'合成'})),[request]=(await polling).waiting;
   assert.deepEqual([request.query,request.client],['合成','codex-mcp-client']);
   await app({action:'share',song:c.id,record:record(c),pages:true});
   const img=drawPage(t),packed=packPage(img),head=Buffer.from(JSON.stringify({song:c.id,page:1})),size=Buffer.alloc(4);size.writeUInt32BE(head.length);
   assert.ok(Buffer.from(img.gray).equals(readPage(packed).gray));
   await assert.rejects(aiApi('/vault/ai-page',Buffer.concat([size,head,Buffer.alloc(300)]),home));
   await aiApi('/vault/ai-page',Buffer.concat([size,head,packed]),home);
   await app({action:'reply',request:request.id,status:'opened',song:c.id});
   const opened=JSON.parse((await asking).content[0].text),song=opened.song;
   assert.equal(song,c.id);assert.deepEqual(opened.unseenPages,[1]);assert.match(opened.guide,/小節割り/);
   // A stage cannot be ticked off without having looked.
   assert.match((await raw('mark_checked',{song,stage:'bars',rows:['p1r1']})).content[0].text,/see_page/);
   const page=await raw('see_page',{song,page:1}),rows=JSON.parse(page.content[0].text).rows;
   assert.equal(page.content[1].mimeType,'image/png');
   assert.deepEqual(rows.map(r=>r.hints.length>0),[false,true,true,true]);
   assert.match((await raw('mark_checked',{song,stage:'bars',rows:['p1r1']})).content[0].text,/まだ見ていません/);
   for(const row of ['p1r1','p1r2','p1r3','p1r4'])await tool('see_row',{song,row});
   await tool('mark_checked',{song,stage:'bars',rows:['p1r1']});
   assert.match((await raw('mark_checked',{song,stage:'notes',rows:['p1r1']})).content[0].text,/先に全曲の小節割り/);
   // Repair the division, one proposal for each fault, on a growing draft.
   const at=async n=>(await tool('read_score',{song,from:n,to:n})).measures[0];
   assert.ok((await raw('propose_edits',{song,summary:'x',edits:[{op:'split_measure',measure:'m-none',at:500}]})).isError);
   await tool('propose_edits',{song,summary:'6小節目の枠の中央に小節線がある',edits:[{op:'split_measure',measure:(await at(6)).measure,at:499,first:spell(t.bars[5]),second:spell(t.bars[6])}]});
   await tool('propose_edits',{song,summary:'符幹を小節線と誤っている',edits:[{op:'merge_measures',measure:(await at(10)).measure,notes:spell(t.bars[9])}]});
   await tool('propose_edits',{song,summary:'段の最後の小節に枠がない',edits:[{op:'insert_measures',after:(await at(15)).measure,frames:[{x:709,w:210}],notes:[spell(t.bars[15])]}]});
   const second=await at(2),index=c.measures[1].events.findIndex(n=>!n.r);
   const wrong=await tool('propose_edits',{song,summary:'原譜は1段下',edits:[{op:'set_note',note:second.notes[index].id,pitch:pitchName(t.bars[1][index])}]});
   assert.equal(wrong.kind,'音とリズム');
   assert.deepEqual(JSON.parse((await raw('see_page',{song,page:1})).content[0].text).rows.map(r=>r.hints.length),[0,0,0,0]);
   for(const row of ['p1r2','p1r3','p1r4']){await tool('see_row',{song,row});await tool('mark_checked',{song,stage:'bars',rows:[row]})}
   for(const row of ['p1r1','p1r2','p1r3','p1r4'])for(const part of ['left','right'])await tool('see_row',{song,row,part});
   for(const stage of ['meter','notes','signs'])await tool('mark_checked',{song,stage,rows:['p1r1','p1r2','p1r3','p1r4'],unsure:stage==='notes'?[{measure:4,note:'最後の音がかすれている'}]:[]});
   const status=await tool('review_status',{song});
   assert.match(status.next,/全段階を確認済み/);assert.equal(status.unsure[0].measure,4);assert.equal(status.proposals.waiting,4);
   assert.equal((await raw('see_score',{song,from:1,to:12})).content[0].type,'image');
   assert.equal((await raw('see_source',{song,from:1,to:2})).content.length,4);
   assert.match((await raw('close_score',{song})).content[0].text,/消していません/);
   // The user accepts everything in 奏. The score itself was never touched before.
   const state=await app({action:'state',song}),{after,problems}=stack(c,state.proposals);
   assert.equal(problems.size,0);assert.deepEqual(pitches(after),pitches(t));
   assert.equal((await store.read(song)).record.measures.length,15);
   await app({action:'refresh',song,record:record(after),settled:state.proposals.map(p=>({id:p.id,status:'applied'}))});
   assert.equal((await tool('review_status',{song})).stages.notes.done,16);
   // Undone in 奏: the proposals can be opened again, and the changed measures are unseen.
   await app({action:'refresh',song,record:record(c),settled:state.proposals.map(p=>({id:p.id,status:'open'}))});
   assert.equal((await tool('review_status',{song})).proposals.waiting,4);
   const again=await tool('list_proposals',{song});
   await tool('review_status',{song});assert.ok(!(await raw('withdraw_proposal',{song,proposal:again[3].id})).isError);
   assert.equal(coverage((await store.load(song)).draft,await store.progress(song)).notes.done,15);
   await app({action:'decide',song,list:again.slice(0,3).map((p,k)=>({id:p.id,status:'declined',note:k?'':' 1段下ではなくそのまま '}))});
   // What the user wrote reaches the AI: the reason of a refusal and a held measure.
   const noted=structuredClone(record(c));noted.measures[2].request='2拍目はミ♭';
   await app({action:'refresh',song,record:noted,settled:[]});
   const told=await tool('review_status',{song});
   assert.deepEqual(told.userRequests,[{measure:3,request:'2拍目はミ♭'}]);assert.match(told.next,/指示がある第3小節/);
   assert.deepEqual(told.declinedWithReason.map(x=>x.reason),['1段下ではなくそのまま']);
   assert.equal((await tool('read_score',{song,from:3,to:3})).measures[0].userRequest,'2拍目はミ♭');
   assert.match((await raw('close_score',{song})).content[0].text,/消しました/);
   assert.deepEqual(await readdir(join(home,'AI','songs')),[]);
   // A refusal says nothing about what is on the shelf.
   const asked=raw('open_score',{title:'ほかの曲'});
   const [next]=(await app({action:'poll',seen:[]})).waiting;
   await app({action:'reply',request:next.id,status:'declined'});
   assert.match((await asked).content[0].text,/断りました/);
 }finally{child.stdin.end();child.kill();await rm(home,{recursive:true,force:true})}
});
