// Optional local integration test using an already installed Miniflare.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {readFileSync,realpathSync} from 'node:fs';
import {createHash,generateKeyPairSync,sign,randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {chunkSize} from '../app/asset.mjs';
import {upload,retrieve} from '../app/sync.mjs';

const {Miniflare,convertV4MiniflareOptions=options=>options}=createRequire(realpathSync(resolve(process.env.WRANGLER_DIR||'node_modules/wrangler','package.json')))('miniflare');
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...publicKey.export({format:'jwk'}),kid:'synthetic'};
const b64=data=>Buffer.from(JSON.stringify(data)).toString('base64url');
const now=Math.floor(Date.now()/1000);
function issue(extra={}){
 const body={iat:now,auth_time:now,exp:now+3600,sub:'fixture',aud:'fixture',iss:'https://securetoken.google.com/fixture',...extra};
 const value=b64({alg:'RS256',kid:jwk.kid})+'.'+b64(body);
 return value+'.'+sign('RSA-SHA256',Buffer.from(value),privateKey).toString('base64url');
}
const token=issue(),hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const [a,b,pc,other]=Array.from({length:4},()=>randomBytes(32).toString('hex'));
const mf=new Miniflare(convertV4MiniflareOptions({cf:false,
 host:'127.0.0.1',workers:[{name:'kanade',compatibilityDate:'2026-05-01',
 modules:['cloud/worker.mjs','cloud/auth.mjs','app/asset.mjs'].map(path=>({path,type:'ESModule',contents:readFileSync(path,'utf8')})),
 bindings:{FIREBASE_PROJECT_ID:'fixture',FIREBASE_WEB_API_KEY:'fixture',OWNER_UID:'fixture',
   DEVICES:JSON.stringify({[hash(a)]:'mobile',[hash(b)]:'mobile',[hash(pc)]:'pc'})},
 durableObjects:{LIBRARY:{className:'Library',useSQLite:true}},r2Buckets:['ORIGINALS'],
 outboundService:async req=>{
   assert.equal(req.url,'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
   return Response.json({keys:[jwk]},{headers:{'cache-control':'max-age=600'}});
 }
}]}));
try{
 const url=(await mf.ready).origin;
 const api=(device=a,jwt=token)=>async(path,body)=>fetch(url+'/api/'+path,{method:'POST',body,headers:{'x-device':device,authorization:'Bearer '+jwt}});
 const send=api(),list=async()=> (await send('list')).json();
 const data=Buffer.concat([Buffer.from('%PDF-1.7\n'),Buffer.alloc(chunkSize),Buffer.from('%%EOF')]);
 const meta={song:'synthetic',version:'v1',title:'Synthetic',part:'vn',kind:'pdf',size:data.length,hash:hash(data)};
 const file=new Blob([data]);
 for(const jwt of [issue({sub:'other'}),issue({exp:now}),issue({aud:'other'}),token.slice(0,-8)+'abcdefgh']){
   assert.equal((await api(a,jwt)('list')).status,403);
 }
 assert.equal((await api(other)('list')).status,403);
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
 assert.equal((await api(b)('ack/v1',meta.hash)).status,403);
 assert.equal((await api(pc)('ack/v1','0'.repeat(64))).status,409);
 assert.equal((await api(pc)('ack/v1',meta.hash)).status,200);
 assert.equal((await list())[0].saved,true);
 assert.equal((await api(pc)('revoke/'+hash(b))).status,200);
 assert.equal((await api(b)('get/v1/0')).status,403);
 assert.equal((await api(b)('list')).status,403);
 const chunks=[hash(data.subarray(0,chunkSize)),hash(data.subarray(chunkSize))];
 assert.equal((await send('begin/v1',JSON.stringify({...meta,title:'changed',chunks}))).status,409);
 const bad={...meta,version:'bad',hash:'0'.repeat(64),chunks};
 assert.equal((await send('begin/bad',JSON.stringify(bad))).status,200);
 for(let i=0;i<2;i++)assert.equal((await send('part/bad/'+i,data.subarray(i*chunkSize,(i+1)*chunkSize))).status,200);
 assert.equal((await send('finish/bad')).status,422);
 assert.equal((await list()).length,1);
 console.log('Worker, SQLite DO, R2: auth, resume, lost response, integrity, PC ack, revocation OK');
 if(process.argv.includes('--browser')){
   const child=spawn('python',['tools/test_k02.py'],{stdio:'inherit',env:{...process.env,PYTHONUTF8:'1',KANADE_CLOUD:url,TEST_MOBILE:a,TEST_PC:pc,TEST_JWT:token}});
   assert.equal(await new Promise((ok,fail)=>{child.on('exit',ok);child.on('error',fail)}),0);
 }
}finally{await mf.dispose()}
