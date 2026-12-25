// 試験だけに使う、合成のクラウド。実際の registry と Library を、この PC の中の SQLite とメモリで動かす。
// 本人確認は省き、トークンをそのまま UID とみなす。node tools/travel_cloud.mjs <ポート> [印の登録 pc の端末キー]
import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {Library} from '../cloud/worker.mjs';
import {registry} from '../cloud/registry.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex'),[port,pc,phone]=process.argv.slice(2);
globalThis.crypto.DigestStream??=class extends WritableStream{constructor(){const h=createHash('sha256');let done;const end=new Promise(ok=>done=ok);super({write(c){h.update(c)},close(){done(h.digest().buffer)}});this.digest=end}};
const db=new DatabaseSync(':memory:'),objects=new Map();
const sql={exec(q,...a){const s=db.prepare(q),rows=/^\s*SELECT/i.test(q)?s.all(...a):(s.run(...a),[]);return {toArray:()=>rows,[Symbol.iterator]:()=>rows[Symbol.iterator]()}}};
const storage={sql,transactionSync(f){db.exec('BEGIN');try{f();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}},async getAlarm(){return null},async setAlarm(){},async deleteAlarm(){}};
const bucket={async put(k,v){objects.set(k,Buffer.from(v))},async get(k){const b=objects.get(k);return b?{size:b.length,body:new Response(b).body,arrayBuffer:async()=>Uint8Array.from(b).buffer}:null},async delete(l){for(const k of [l].flat())objects.delete(k)}};
const env={OWNER_UID:'owner',DEVICES:JSON.stringify({[hash(pc)]:'pc',[hash(phone)]:'mobile'}),ORIGINALS:bucket},lib=new Library({id:{toString:()=>'u'},storage},env);
let down=false;const calls=[];
http.createServer(async(q,r)=>{
 const parts=[];for await(const c of q)parts.push(c);const body=Buffer.concat(parts),path=new URL(q.url,'http://x').pathname;
 const send=async res=>{r.writeHead(res.status,{'content-type':'application/json'});r.end(Buffer.from(await res.arrayBuffer()))};
 if(path==='/test/down'){down=body.toString()==='1';return r.end()}
 if(path==='/test/calls')return r.end(JSON.stringify(calls));
 if(path==='/test/songs')return r.end(JSON.stringify({edits:sql.exec('SELECT id,song,head,saved,deleted FROM edits').toArray(),uploads:sql.exec('SELECT version,saved FROM uploads').toArray()}));
 if(down)return r.destroy();
 if(path==='/api/config')return r.end('{"apiKey":"synthetic"}');
 const id=hash(q.headers['x-device']||''),uid=(q.headers.authorization||'').replace('Bearer ',''),admin=/^\/api\/(who|apply|devices|adduser|setuser|approve|remove|rename|host)$/.exec(path);
 const reply=registry(sql,env,{uid,id,mark:q.headers['x-kanade-pc'],action:admin?admin[1]:'authorize',data:admin?JSON.parse(body.toString()||'{}'):/^\/api\/(sound|piece)/.test(path)?{phones:true}:{}});
 if(admin||!reply.ok)return send(reply);
 const {role,phones=[],travels=[]}=await reply.json();calls.push([role,path.split('/')[2]]);
 try{send(await lib.fetch(new Request('http://x'+path,{method:'POST',body,headers:{'content-length':String(body.length),'x-device':id,'x-role':role,'x-phones':phones.join(),'x-travels':travels.join(),...(q.headers['x-kanade-receiving']?{'x-kanade-receiving':'1'}:{})}})))}catch(e){console.error(e);r.writeHead(500).end()}
}).listen(+port,'127.0.0.1',()=>console.log('ready'));
