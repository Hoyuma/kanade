// 試験だけに使う、合成のクラウド。実際の registry と Library を、この PC の中の SQLite とメモリで動かす。
// 本人確認は省き、トークンをそのまま UID とみなす。node tools/travel_cloud.mjs <ポート> <pc の端末キー> <スマホの端末キー>
// WRANGLER_DIR に取得済みの wrangler があれば、本物の実行環境（workerd）で Worker 全体を動かす。署名も確かめる。
import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {Library} from '../cloud/worker.mjs';
import {registry} from '../cloud/registry.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex'),[port,pc,phone]=process.argv.slice(2);
let down=false;const calls=[];
const serve=(answer,songs)=>http.createServer(async(q,r)=>{
 const parts=[];for await(const c of q)parts.push(c);const body=Buffer.concat(parts),path=new URL(q.url,'http://x').pathname;
 try{
   if(path==='/test/down'){down=body.toString()==='1';return r.end()}
   if(path==='/test/calls')return r.end(JSON.stringify(calls));
   if(path==='/test/songs')return r.end(JSON.stringify(await songs()));
   if(down)return r.destroy();
   if(path==='/api/config')return r.end('{"apiKey":"synthetic"}');
   const res=await answer(q,path,body);r.writeHead(res.status,{'content-type':'application/json'});r.end(Buffer.from(await res.arrayBuffer()));
 }catch(e){console.error(e);if(!r.headersSent)r.writeHead(500);r.end()}
}).listen(+port,'127.0.0.1',()=>console.log('ready'));
if(process.env.WRANGLER_DIR)await real();else simple();
async function real(){
 const {createRequire}=await import('node:module'),{generateKeyPairSync,sign}=await import('node:crypto'),{readFileSync,readdirSync,realpathSync}=await import('node:fs'),{resolve}=await import('node:path');
 const {Miniflare,convertV4MiniflareOptions=o=>o}=createRequire(realpathSync(resolve(process.env.WRANGLER_DIR,'package.json')))('miniflare');
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048}),jwk={...publicKey.export({format:'jwk'}),kid:'synthetic'},b64=d=>Buffer.from(JSON.stringify(d)).toString('base64url');
 const token=uid=>{const now=Math.floor(Date.now()/1000)-5,v=b64({alg:'RS256',kid:'synthetic'})+'.'+b64({iat:now,auth_time:now,exp:now+3600,sub:uid,firebase:{sign_in_provider:'password'},aud:'fixture',iss:'https://securetoken.google.com/fixture'});return v+'.'+sign('RSA-SHA256',Buffer.from(v),privateKey).toString('base64url')};
 const files=['worker.mjs',...readdirSync('cloud').filter(f=>f.endsWith('.mjs')&&f!=='worker.mjs')].map(f=>'cloud/'+f).concat(readdirSync('app').filter(f=>f.endsWith('.mjs')).map(f=>'app/'+f));
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,host:'127.0.0.1',workers:[{name:'kanade',compatibilityDate:'2026-05-01',modules:files.map(path=>({path,type:'ESModule',contents:readFileSync(path,'utf8')})),
   bindings:{FIREBASE_PROJECT_ID:'fixture',FIREBASE_WEB_API_KEY:'synthetic',OWNER_UID:'owner',DEVICES:JSON.stringify({[hash(pc)]:'pc',[hash(phone)]:'mobile'})},
   durableObjects:{LIBRARY:{className:'Library',useSQLite:true}},r2Buckets:['ORIGINALS'],outboundService:async()=>Response.json({keys:[jwk]},{headers:{'cache-control':'max-age=600'}})}]}));
 const url=(await mf.ready).origin,ask=(path,device,uid,body,more={})=>fetch(url+path,{method:'POST',body,headers:{authorization:'Bearer '+token(uid),'x-device':device,...more}});
 serve(async(q,path,body)=>{
   const h=q.headers,uid=(h.authorization||'').replace('Bearer ',''),more=Object.fromEntries(['x-kanade-pc','x-kanade-receiving'].filter(k=>h[k]).map(k=>[k,h[k]])),res=await ask(path,h['x-device']||'',uid,body,more),op=path.split('/')[2];
   if(res.ok)calls.push([h['x-device']===pc?'pc':h['x-device']===phone?'mobile':'travel',op]);return res;
 },async()=>{const get=async p=>(await ask('/api/'+p,phone,'owner','{}')).json(),list=await get('list'),edits=[];for(const u of list)edits.push(...await get('editions/'+u.version));return {uploads:list.map(u=>({version:u.version,saved:+u.saved})),edits:edits.map(e=>({id:e.id,song:e.song,head:+e.head,saved:+e.saved,deleted:+!!e.deleted}))}});
}
function simple(){
globalThis.crypto.DigestStream??=class extends WritableStream{constructor(){const h=createHash('sha256');let done;const end=new Promise(ok=>done=ok);super({write(c){h.update(c)},close(){done(h.digest().buffer)}});this.digest=end}};
const db=new DatabaseSync(':memory:'),objects=new Map();
const sql={exec(q,...a){const s=db.prepare(q),rows=/^\s*SELECT/i.test(q)?s.all(...a):[],rowsWritten=/^\s*(INSERT|UPDATE|DELETE)/i.test(q)?Number(s.run(...a).changes):(rows.length||/^\s*SELECT/i.test(q)||s.run(...a),0);return {rowsRead:rows.length,rowsWritten,toArray:()=>rows,[Symbol.iterator]:()=>rows[Symbol.iterator]()}}};
const storage={sql,transactionSync(f){db.exec('BEGIN');try{f();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}},async getAlarm(){return null},async setAlarm(){},async deleteAlarm(){}};
const bucket={async put(k,v){objects.set(k,Buffer.from(v))},async get(k){const b=objects.get(k);return b?{size:b.length,body:new Response(b).body,arrayBuffer:async()=>Uint8Array.from(b).buffer}:null},async delete(l){for(const k of [l].flat())objects.delete(k)}};
const env={OWNER_UID:'owner',DEVICES:JSON.stringify({[hash(pc)]:'pc',[hash(phone)]:'mobile'}),ORIGINALS:bucket},lib=new Library({id:{toString:()=>'u'},storage},env);
serve(async(q,path,body)=>{
 const id=hash(q.headers['x-device']||''),uid=(q.headers.authorization||'').replace('Bearer ',''),admin=/^\/api\/(who|apply|devices|adduser|setuser|approve|remove|rename|host)$/.exec(path);
 const reply=registry(sql,env,{uid,id,mark:q.headers['x-kanade-pc'],action:admin?admin[1]:'authorize',data:admin?JSON.parse(body.toString()||'{}'):/^\/api\/(sound|piece|about)/.test(path)?{phones:true}:{}});
 if(admin||!reply.ok)return reply;
 const {role,phones=[],travels=[]}=await reply.json();calls.push([role,path.split('/')[2]]);
 return lib.fetch(new Request('http://x'+path,{method:'POST',body,headers:{'content-length':String(body.length),'x-device':id,'x-role':role,'x-phones':phones.join(),'x-travels':travels.join(),...(q.headers['x-kanade-receiving']?{'x-kanade-receiving':'1'}:{})}}));
},()=>({edits:sql.exec('SELECT id,song,head,saved,deleted FROM edits').toArray(),uploads:sql.exec('SELECT version,saved FROM uploads').toArray()}));
}
