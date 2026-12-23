// The relay for finished sounds and for requests written on a phone, with a
// real SQLite and a bucket that can fail. Synthetic bytes only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {setupSounds,sounds,soundTimes,tidySounds} from '../cloud/sounds.mjs';
import {noteBody,pack,parcel,soundLimits as limits,unpack,chunkSize} from '../app/sound-parcel.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex'),day=86400000;
function relay(){
 const db=new DatabaseSync(':memory:'),objects=new Map();let clock=1e12,alarm=null,broken=false;soundTimes.now=()=>clock;
 const sql={exec(q,...a){const s=db.prepare(q),rows=/^\s*SELECT/i.test(q)?s.all(...a):(s.run(...a),[]);return {toArray:()=>rows,[Symbol.iterator]:()=>rows[Symbol.iterator]()}}};
 const lib={sql,prefix:'u/',bucket:{async put(k,v){objects.set(k,Buffer.from(v))},async get(k){return objects.has(k)?{body:objects.get(k)}:null},async delete(l){if(broken)throw Error();for(const k of l)objects.delete(k)}},
   storage:{transactionSync(f){db.exec('BEGIN');try{f();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}},async getAlarm(){return alarm},async setAlarm(t){alarm=t},async deleteAlarm(){alarm=null}}};
 setupSounds(sql);let phones=['A','B'];
 const call=async(who,op,id,body,num)=>{const data=body==null?'':Buffer.isBuffer(body)?body:typeof body==='string'?body:JSON.stringify(body);
   const req=new Request('https://x/',{method:'POST',body:data,headers:{'content-length':String(Buffer.byteLength(data))}}),r=await sounds(lib,{req,pc:who==='PC',device:who,denied:()=>false,op,id,num,mobiles:phones});return {status:r.status,json:r.status===200?await r.clone().json().catch(()=>null):null,bytes:Buffer.from(await r.arrayBuffer())}};
 const file=(id,piece,version,size,fill=1)=>{const data=Buffer.alloc(size,fill),chunks=[];for(let i=0;i<size;i+=chunkSize)chunks.push(hash(data.subarray(i,i+chunkSize)));return {data,m:{id,piece,version,title:'合成の曲',seconds:60,size,hash:hash(data),chunks}}};
 const send=async f=>{const b=await call('PC','begin',f.m.id,f.m);if(b.json?.full)return b.json;for(let i=0;i<f.m.chunks.length;i++)if(!b.json.received.includes(i))assert.equal((await call('PC','part',f.m.id,f.data.subarray(i*chunkSize,(i+1)*chunkSize),i)).status,200);return (await call('PC','finish',f.m.id)).json};
 return {lib,call,file,send,objects,pass:t=>clock+=t,phones:l=>phones=l,fail:x=>broken=x,alarm:()=>alarm};
}
const P='p-00000001',Q='p-00000002';
test('a sound resumes, reaches every phone, and then leaves the cloud',async()=>{
 const r=relay(),f=r.file('s1',P,3,chunkSize+500);
 assert.equal((await r.call('A','begin','s1',f.m)).status,403);
 assert.deepEqual((await r.call('PC','begin','s1',f.m)).json.received,[]);
 assert.equal((await r.call('PC','part','s1',Buffer.alloc(chunkSize,9),0)).status,422,'壊れた断片');
 await r.call('PC','part','s1',f.data.subarray(0,chunkSize),0);
 assert.equal((await r.call('PC','finish','s1')).status,409);assert.equal((await r.call('A','get','s1',null,0)).status,404,'揃うまで渡さない');
 assert.deepEqual((await r.call('PC','begin','s1',f.m)).json.received,[0],'続きから');
 assert.equal((await r.send(f)).state,'ready');assert.equal((await r.send(f)).state,'ready','応答を失って送り直しても同じ');
 assert.equal((await r.call('A','list')).json.used,f.m.size);
 const got=Buffer.concat([(await r.call('A','get','s1',null,0)).bytes,(await r.call('A','get','s1',null,1)).bytes]);assert.equal(hash(got),f.m.hash);
 assert.equal((await r.call('A','got','s1','0'.repeat(64))).status,409);
 await r.call('A','got','s1',f.m.hash);assert.equal(r.objects.size,2,'もう1台が受け取るまで残す');await r.call('A','got','s1',f.m.hash);
 const last=(await r.call('B','got','s1',f.m.hash)).json;assert.equal(last.state,'taken');assert.equal(r.objects.size,0);
 const l=(await r.call('PC','list')).json;assert.equal(l.used,0);assert.deepEqual([l.sounds[0].state,l.sounds[0].got],['taken',2]);
});
test('a removed phone is not waited for, a new version replaces the old, a stopped transfer is cleared',async()=>{
 const r=relay();await r.send(r.file('s1',P,1,1000));await r.call('A','got','s1',r.file('s1',P,1,1000).m.hash);
 r.phones(['A']);assert.equal((await r.call('PC','list')).json.sounds[0].state,'taken');r.phones(['A','B']);
 await r.send(r.file('s2',P,2,2000));let l=(await r.call('PC','list')).json;assert.deepEqual(l.sounds.map(s=>[s.id,s.version]),[['s2',2]]);assert.equal(r.objects.size,1);
 const half=r.file('s3',P,3,chunkSize*2);await r.call('PC','begin','s3',half.m);await r.call('PC','part','s3',half.data.subarray(0,chunkSize),0);
 assert.equal((await r.call('A','get','s2',null,0)).status,200,'新しい版が揃うまで前の版を渡す');
 r.pass(day+1);await tidySounds(r.lib);l=(await r.call('PC','list')).json;assert.deepEqual(l.sounds.map(s=>s.id),['s2']);assert.equal(r.objects.size,1);
});
test('time and room run out in the open: expiry by alarm, limits named, a failed delete is retried',async()=>{
 const r=relay();await r.send(r.file('s1',P,1,1000));assert.ok(r.alarm());
 r.fail(true);r.pass(limits.days*day+1);await tidySounds(r.lib);assert.equal(r.objects.size,1);assert.ok(r.alarm(),'もう一度試す');assert.equal((await r.call('A','list')).json.sounds.length,0);
 r.fail(false);await tidySounds(r.lib);assert.equal(r.objects.size,0);assert.equal(r.alarm(),null);
 const big=(id,n)=>({id,piece:'p-0000001'+n,version:1,title:'大',seconds:1,size:limits.piece,hash:'a'.repeat(64),chunks:Array(limits.piece/chunkSize).fill('b'.repeat(64))});
 for(let i=0;i<5;i++)assert.equal((await r.call('PC','begin','b'+i,big('b'+i,i))).json.state,'open');
 const full=(await r.call('PC','begin','b5',big('b5',5))).json;assert.equal(full.full,true);assert.equal(full.need,limits.piece);assert.equal(full.sounds.length,5,'消してよいものを示す');
 assert.equal((await r.call('PC','begin','b6',big('b6',4))).json.state,'open','同じ曲の置き換えは数えない');
 await r.call('A','drop','b0');assert.equal((await r.call('PC','begin','b5',big('b5',5))).json.state,'open');
 assert.throws(()=>parcel({...big('x',1),size:limits.piece+1}));
});
test('requests from a phone arrive once, survive rewriting and lost answers, and their words leave the cloud',async()=>{
 const r=relay(),n={piece:P,rev:1,text:'もっと静かに',from:5,to:8,section:'頂点',parts:['hn'],heard:3};
 for(let i=0;i<3;i++)assert.equal((await r.call('A','note','n1',n)).json.state,'cloud');
 assert.equal((await r.call('B','note','n1',n)).status,409,'ほかの端末の指示は変えられない');assert.equal((await r.call('A','note','n2',{...n,text:' '})).status,400);
 let q=(await r.call('PC','notes')).json;assert.equal(q.length,1);assert.deepEqual([q[0].text,q[0].from,q[0].parts[0],q[0].heard],['もっと静かに',5,'hn',3]);
 await r.call('A','note','n1',{...n,rev:2,text:'もっと前へ'});assert.equal((await r.call('PC','noted','n1',{rev:1})).json.ok,false,'書き直しが先に届いていた');
 q=(await r.call('PC','notes')).json;assert.equal(q[0].text,'もっと前へ');await r.call('PC','noted','n1',{rev:2});await r.call('PC','noted','n1',{rev:2});
 assert.equal((await r.call('PC','notes')).json.length,0);assert.equal(r.lib.sql.exec('SELECT body FROM sound_notes').toArray()[0].body,null,'言葉は残さない');
 assert.equal((await r.call('A','notes')).json[0].state,'pc');assert.deepEqual((await r.call('B','notes')).json,[]);
 await r.call('PC','reply','n1',{rev:2,reply:'ホルンを前に出しました',version:7});const late=(await r.call('A','note','n1',{...n,rev:3,text:'やっぱり静かに'})).json;
 assert.deepEqual([late.state,late.doneRev,late.version],['done',2,7],'間に合わなかった書き直しは分かる');
 await r.call('A','read','n1');await r.call('A','read','n1');assert.deepEqual((await r.call('A','notes')).json,[]);
 await r.call('A','note','n3',{...n});await r.call('A','note','n3',{piece:P,rev:2,cancel:true});q=(await r.call('PC','notes')).json;assert.equal(q[0].cancel,true);await r.call('PC','noted','n3',{rev:2});await r.call('PC','noted','n3',{rev:2});assert.equal((await r.call('A','notes')).json[0].state,'cancelled');
});
test('the parcel holds the sound and its music, and damaged ones are refused',async()=>{
 const music={title:'合成',parts:[{id:'cl',notes:[{at:0,midi:60}]}]},audio=new Blob([new Uint8Array(5000)]),b=await pack({piece:P,version:4,title:'合成',seconds:2.5,music,audio}),u=await unpack(b);
 assert.deepEqual(u.music,music);assert.deepEqual([u.audio.size,u.version,u.audio.type],[5000,4,'audio/mp4']);await assert.rejects(unpack(b.slice(0,b.size-1)),/形式/);await assert.rejects(unpack(new Blob(['x'])));
 assert.equal(noteBody({piece:P,rev:1,kind:'send',text:'消える'}).text,undefined);assert.throws(()=>noteBody({piece:P,rev:1,text:'a',heard:1,from:4,to:2}));void Q;
});
