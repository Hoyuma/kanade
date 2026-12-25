// Optional local integration test using an already installed Miniflare.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {readFileSync,realpathSync,readdirSync} from 'node:fs';
import {createHash,generateKeyPairSync,sign,randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createScore} from '../app/document.mjs';
import {study} from '../app/score.mjs';
import {edition} from '../app/edition.mjs';
import {chunkSize} from '../app/asset.mjs';
import {upload,retrieve} from '../app/sync.mjs';

// No browser test should ever inherit a real backup location.
delete process.env.KANADE_BACKUP;
const {Miniflare,convertV4MiniflareOptions=options=>options}=createRequire(realpathSync(resolve(process.env.WRANGLER_DIR||'node_modules/wrangler','package.json')))('miniflare');
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...publicKey.export({format:'jwk'}),kid:'synthetic'};
const b64=data=>Buffer.from(JSON.stringify(data)).toString('base64url');
const now=Math.floor(Date.now()/1000);
function issue(extra={}){
 const body={iat:now,auth_time:now,exp:now+3600,sub:'fixture',firebase:{sign_in_provider:'password'},aud:'fixture',iss:'https://securetoken.google.com/fixture',...extra};
 const value=b64({alg:'RS256',kid:jwk.kid})+'.'+b64(body);
 return value+'.'+sign('RSA-SHA256',Buffer.from(value),privateKey).toString('base64url');
}
const token=issue(),hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const [a,b,pc,other]=Array.from({length:4},()=>randomBytes(32).toString('hex'));
let keyOutage=true;
const fixture=()=>new Miniflare(convertV4MiniflareOptions({cf:false,
 host:'127.0.0.1',workers:[{name:'kanade',compatibilityDate:'2026-05-01',
 // Keep the entry first. The browser and Worker share the complete score
 // validator, whose transitive imports change as notation is extended.
 modules:['cloud/worker.mjs','cloud/removal.mjs','cloud/registry.mjs','cloud/auth.mjs','cloud/editions.mjs','cloud/jobs.mjs','cloud/sounds.mjs','cloud/pieces.mjs',
   ...readdirSync('app').filter(name=>name.endsWith('.mjs')).map(name=>'app/'+name)].map(path=>({path,type:'ESModule',contents:readFileSync(path,'utf8')})),
 bindings:{FIREBASE_PROJECT_ID:'fixture',FIREBASE_WEB_API_KEY:'fixture',OWNER_UID:'fixture',
   DEVICES:JSON.stringify({[hash(a)]:'mobile',[hash(b)]:'mobile',[hash(pc)]:'pc'})},
 durableObjects:{LIBRARY:{className:'Library',useSQLite:true}},r2Buckets:['ORIGINALS'],
 outboundService:async req=>{
   assert.equal(req.url,'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
   if(keyOutage)return new Response(null,{status:503});
   return Response.json({keys:[jwk]},{headers:{'cache-control':'max-age=600'}});
 }
}]}));
const mf=fixture();
try{
 const url=(await mf.ready).origin;
 const api=(device=a,jwt=token)=>async(path,body)=>fetch(url+'/api/'+path,{method:'POST',body,headers:{'x-device':device,authorization:'Bearer '+jwt}});
 const send=api(),list=async()=> (await send('list')).json();
 const data=Buffer.concat([Buffer.from('%PDF-1.7\n'),Buffer.alloc(chunkSize),Buffer.from('%%EOF')]);
 const meta={song:'synthetic',version:'v1',title:'Synthetic',part:'vn',kind:'pdf',size:data.length,hash:hash(data)};
 const file=new Blob([data]);
 assert.equal((await send('list')).status,503);
 keyOutage=false;
 assert.equal((await api(a,issue({iat:now+300}))('list')).status,503);
 for(const jwt of [issue({sub:'other'}),issue({exp:now}),issue({aud:'other'}),token.slice(0,-8)+'abcdefgh']){
   assert.equal((await api(a,jwt)('list')).status,401);
 }
 assert.equal((await api(other)('list')).status,403);
 const guest=api(other,issue({sub:'guest'})),pair={id:hash(other),uid:'guest',kind:'mobile'};
 assert.equal((await guest('who')).status,200);
 assert.equal((await guest('devices')).status,403);
 assert.equal((await send('adduser',JSON.stringify({uid:'guest'}))).status,200);
 assert.equal((await guest('apply',JSON.stringify({kind:'mobile'}))).status,200);
 assert.equal((await guest('approve',JSON.stringify(pair))).status,403);
 assert.equal((await send('approve',JSON.stringify(pair))).status,200);
 assert.equal((await guest('list')).status,200);
 assert.equal((await guest('joblist')).status,403);
 assert.equal((await guest('adduser',JSON.stringify({uid:'malicious'}))).status,403);
 assert.equal((await api(a,issue({sub:'guest'}))('list')).status,403);
 let partCount=0;
 const interrupt=async(path,body)=>{
   if(path==='part/v1/1')throw Error('disconnected');
   if(path.startsWith('part/'))partCount++;
   const r=await send(path,body);
   assert.equal(r.status,200,path+' '+await r.clone().text());return r;
 };
 await assert.rejects(upload(meta,file,()=>true,interrupt),/disconnected/);
 assert.deepEqual(await list(),[]);
 assert.equal((await send('finish/v1')).status,409);
 assert.equal((await send('publish/v1','{}')).status,425);
 assert.equal((await send('get/v1/0')).status,404);
 assert.equal((await send('part/v1/1',Buffer.alloc(data.length-chunkSize))).status,422);
 await assert.rejects(upload(meta,file,()=>true,async(path,body)=>{
   if(path.startsWith('part/'))partCount++;
   const r=await send(path,body);
   assert.equal(r.status,200,path+' '+await r.clone().text());
   if(path==='finish/v1')throw Error('lost acknowledgement');
   return r;
 }),/lost acknowledgement/);
 const reply=await upload(meta,file,()=>true,send);
 assert.equal(reply.saved,false);
 assert.equal(partCount,2);
 assert.equal((await list()).length,1);
 assert.deepEqual(Buffer.from(await (await retrieve(meta,false,api(b))).arrayBuffer()),data);
 assert.equal((await api(other)('get/v1/0')).status,403);
 const forbidden=await api(b)('ack/v1',meta.hash);
 assert.equal(forbidden.status,403);assert.equal(await forbidden.text(),'');
 assert.equal((await api(pc)('ack/v1','0'.repeat(64))).status,409);
 assert.equal((await api(pc)('ack/v1',meta.hash)).status,200);
 assert.equal((await list())[0].saved,true);
 assert.deepEqual(await (await guest('list')).json(),[]);
 assert.equal((await send('remove',JSON.stringify(pair))).status,200);
 assert.equal((await guest('list')).status,403);
 assert.equal((await api(pc)('revoke/'+hash(b))).status,200);
 assert.equal((await api(b)('get/v1/0')).status,403);
 const revoked=await api(b)('list');
 assert.equal(revoked.status,403);
 assert.deepEqual(await revoked.json(),{code:'DEVICE_REVOKED'});
 const chunks=[hash(data.subarray(0,chunkSize)),hash(data.subarray(chunkSize))];
 assert.equal((await send('begin/v1',JSON.stringify({...meta,title:'changed',chunks}))).status,409);
 const bad={...meta,version:'bad',hash:'0'.repeat(64),chunks};
 assert.equal((await send('begin/bad',JSON.stringify(bad))).status,200);
 for(let i=0;i<2;i++)assert.equal((await send('part/bad/'+i,data.subarray(i*chunkSize,(i+1)*chunkSize))).status,200);
 assert.equal((await send('finish/bad')).status,422);
 assert.equal((await list()).length,1);
 const x=createScore({id:meta.song,bars:study(),title:'Test',part:'vn',genre:'test',concert:'test',bass:false});
 Object.assign(x,{sourceId:meta.version,sourceHash:meta.hash,file:{name:'example.pdf',size:meta.size}});
 const e=edition(meta,x);
 const publish=v=>send('publish/v1',JSON.stringify(v));
 const first=await (await publish(e)).json();
 assert.equal(first.id,e.id);
 assert.equal((await publish({...e,score:{...e.score,concert:'other'}})).status,409);
 assert.equal((await publish({...e,version:'other'})).status,422);
 assert.equal((await publish({...e,parents:['e-'+crypto.randomUUID()]})).status,409);
 assert.equal((await api(b)('edition/'+e.id)).status,403);
 assert.equal((await send('confirm/'+e.id,first.checksum)).status,403);
 assert.equal((await api(pc)('confirm/'+e.id,'f'.repeat(64))).status,409);
 const newer=edition(meta,x,[e.id]);
 await publish(newer);
 await publish(e);
 assert.equal((await api(pc)('confirm/'+e.id,first.checksum)).status,200);
 const changes=await (await send('editions/v1')).json();
 assert.deepEqual(changes.map(r=>[r.id,r.head,r.saved]),[[e.id,false,true],[newer.id,true,false]]);
 console.log('Immutable edits, replay, late confirmation and revoked device OK');
 console.log('Worker, SQLite DO, R2: auth, resume, lost response, integrity, PC ack, revocation OK');
 if(process.argv.includes('--edits')){
   const replacement=fixture();
   try{
   const spare=(await replacement.ready).origin;
   const child=spawn('python',['tools/test_k03.py'],{stdio:'inherit',env:{...process.env,TEST_REBUILD:spare,PYTHONUTF8:'1',KANADE_CLOUD:url,TEST_MOBILE:a,TEST_PC:pc,TEST_JWT:token}});
   assert.equal(await new Promise((ok,fail)=>{child.on('exit',ok);child.on('error',fail)}),0);
   }finally{await replacement.dispose()}
 }
 if(process.argv.includes('--reader')){
   const child=spawn('python',['tools/test_k04_sync.py'],{stdio:'inherit',env:{...process.env,PYTHONUTF8:'1',KANADE_CLOUD:url,TEST_MOBILE:a,TEST_PC:pc,TEST_JWT:token}});
   assert.equal(await new Promise((ok,fail)=>{child.on('exit',ok);child.on('error',fail)}),0);
 }
 if(process.argv.includes('--jobs')){
   const child=spawn('python',['tools/test_k06.py'],{stdio:'inherit',env:{...process.env,PYTHONUTF8:'1',KANADE_CLOUD:url,TEST_MOBILE:a,TEST_PC:pc,TEST_JWT:token}});
   assert.equal(await new Promise((ok,fail)=>{child.on('exit',ok);child.on('error',fail)}),0);
 }
 if(process.argv.includes('--listen')){
   const child=spawn('python',['tools/test_listen.py'],{stdio:'inherit',env:{...process.env,PYTHONUTF8:'1',KANADE_CLOUD:url,TEST_MOBILE:a,TEST_PC:pc,TEST_JWT:token}});
   assert.equal(await new Promise((ok,fail)=>{child.on('exit',ok);child.on('error',fail)}),0);
 }
 if(process.argv.includes('--browser')){
   const child=spawn('python',['tools/test_k02.py'],{stdio:'inherit',env:{...process.env,PYTHONUTF8:'1',KANADE_CLOUD:url,TEST_MOBILE:a,TEST_PC:pc,TEST_JWT:token}});
   assert.equal(await new Promise((ok,fail)=>{child.on('exit',ok);child.on('error',fail)}),0);
 }
}finally{await mf.dispose()}
