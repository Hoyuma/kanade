// クラウドの読み取り行数を、本物の実行環境（workerd）で測る。合成の記録だけを使う。
// WRANGLER_DIR=<取得済みの wrangler> node tools/measure_cloud.mjs [別の作業コピーの場所]
// 1回ごとの行数を測り、何もせず開いたままの1時間に当てはめる。前の版と比べるときは、その作業コピーを渡す。
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,readdirSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
const {Miniflare,convertV4MiniflareOptions=o=>o}=createRequire(realpathSync(resolve(process.env.WRANGLER_DIR||'node_modules/wrangler','package.json')))('miniflare');
const hash=b=>createHash('sha256').update(b).digest('hex'),pc=hash('pc'),phone=hash('phone');
// A door of its own into the object: it counts every row, and fills the tables.
const door=`
const counting=sql=>{let l=[];return {exec(...a){const c=sql.exec(...a);l.push(c);return c},get databaseSize(){return sql.databaseSize},all(){let r=0,w=0;for(const c of l){r+=c.rowsRead;w+=c.rowsWritten}l=[];return [r,w]}}};`;
async function measure(root){
 const cloud=join(root,'cloud'),files=['worker.mjs',...readdirSync(cloud).filter(f=>f.endsWith('.mjs')&&f!=='worker.mjs')].map(f=>'cloud/'+f).concat(readdirSync(join(root,'app')).filter(f=>f.endsWith('.mjs')).map(f=>'app/'+f));
 const source=f=>{let s=readFileSync(join(root,f),'utf8').replaceAll('\r\n','\n');if(f!=='cloud/worker.mjs')return s;
   s=s.replace('export class Library {\n constructor(ctx,env){','export class Library {\n constructor(ctx,env){this.count=counting(ctx.storage.sql);ctx={id:ctx.id,storage:new Proxy(ctx.storage,{get:(t,k)=>k==="sql"?this.count:typeof t[k]==="function"?t[k].bind(t):t[k]})};');
   return s.replace(' async fetch(req){\n','async fetch(req){const at=new URL(req.url).pathname;if(at==="/seed"){for(const [q,l] of await req.json())for(const a of l)this.count.exec(q,...a);this.count.all();return new Response("ok")}if(at==="/count")return Response.json(this.count.all());\n')+door};
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,host:'127.0.0.1',workers:[{name:'kanade',compatibilityDate:'2026-05-01',modules:files.map(path=>({path,type:'ESModule',contents:source(path)})),
   bindings:{FIREBASE_PROJECT_ID:'fixture',FIREBASE_WEB_API_KEY:'x',OWNER_UID:'owner',DEVICES:JSON.stringify({[pc]:'pc',[phone]:'mobile'})},durableObjects:{LIBRARY:{className:'Library',useSQLite:true}},r2Buckets:['ORIGINALS']}]}));
 try{
   const space=await mf.getDurableObjectNamespace('LIBRARY'),stub=space.get(space.idFromName('fixture/owner')),call=(path,body='{}',role='pc',extra={})=>stub.fetch('http://x'+path,{method:'POST',body,headers:{'content-length':String(Buffer.byteLength(body)),'x-device':role==='pc'?pc:phone,'x-role':role,'x-phones':phone,'x-travels':'',...extra}});
   const who=role=>call('/internal',JSON.stringify({uid:'owner',id:role==='pc'?pc:phone,action:'authorize',data:{phones:true}}),role);
   const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)),piece=i=>'p-'+String(i).padStart(8,'0'),now=Date.now();
   for(const op of ['joblist','sound/notes','sound/list','tags','ink','about'])await call('/api/'+op.replace('/',''),'{"since":0,"facts":[]}');
   const seeded=await call('/seed',JSON.stringify([
     ["INSERT INTO jobs VALUES (?,?,?,'done',1,NULL,'{}',NULL)",many(400,i=>['job'+i,'v'+i%60,'{"op":"proof","id":"job'+i+'"}'])],['INSERT INTO job_times VALUES (?,?)',many(400,i=>['job'+i,now-i*1e6])],
     ["INSERT INTO sound_notes VALUES (?,?,?,1,NULL,'done','{}',?)",many(150,i=>['n'+i,phone,piece(i%60),now-i*1e6])],
     ["INSERT INTO sounds VALUES (?,?,?,0,'taken',?,?)",many(60,i=>['s'+i,piece(i),JSON.stringify({id:'s'+i,piece:piece(i),version:1,title:'合成',seconds:60,size:1,hash:'0',chunks:[]}),now-i*1e6,now+1e9])],['INSERT INTO sound_got VALUES (?,?)',many(60,i=>['s'+i,phone])],
     ["INSERT INTO piece_heads VALUES (?,'x','',1,NULL)",many(60,i=>[piece(i)])],
     ["INSERT INTO about_rows(piece,sum,seq,body) VALUES (?,?,?,'{}')",many(60,i=>[piece(i),'x',i+1])]
   ]));
   if(!seeded.ok)throw Error('記録を用意できません '+await seeded.text());
   const cost=async(path,body,role,extra)=>{const run=async()=>{await call('/count');const r=await call(path,body,role,extra);await r.arrayBuffer();const n=await (await call('/count')).json();return [r.status,...n]};await run();return run()};
   const life={'x-kanade-receiving':'1'},gate=async role=>{await call('/count');await (await who(role)).arrayBuffer();await call('/count');await (await who(role)).arrayBuffer();return (await (await call('/count')).json())[0]},doors={pc:await gate('pc'),mobile:await gate('mobile')};
   const of={joblist:await cost('/api/joblist','{}','pc',life),notes:await cost('/api/soundnotes'),sounds:await cost('/api/soundlist'),summary:await cost('/api/jobsummary'),pieces:await cost('/api/piecestate'),asks:await cost('/api/tagask','{"host":true}'),tags:await cost('/api/tags','{"since":0,"facts":[]}'),ink:await cost('/api/ink','{"since":0,"facts":[]}'),about:await cost('/api/about','{"list":true,"drop":[]}'),
     phoneNotes:await cost('/api/soundnotes','{}','mobile'),phoneSounds:await cost('/api/soundlist','{}','mobile'),phoneAsk:await cost('/api/tagask','{}','mobile'),phoneAbout:await cost('/api/about','{"since":60}','mobile'),news:await cost('/api/news','{}','pc',life),phoneNews:await cost('/api/news','{}','mobile')};
   return {of,doors,paced:of.news[0]===200};
 }finally{await mf.dispose()}
}
// How often each question was asked in an hour with nothing to do: 奏 open on the shelf of the host PC, and a phone looking at the shelf.
const hour={pc:{joblist:450,sounds:450,notes:180,summary:180,pieces:180,asks:180,tags:60,ink:60,about:65},phone:{phoneNotes:120,phoneSounds:240,phoneAsk:60,tags:60,ink:60,phoneAbout:60}};
const paced={pc:{news:52,joblist:2,sounds:2,notes:2,summary:2,pieces:2,asks:2,tags:2,ink:2,about:2},phone:{phoneNews:36,phoneNotes:2,phoneSounds:4,phoneAsk:2,tags:2,ink:2,phoneAbout:2}};
const total=(m,plan,role)=>Object.entries(plan).reduce((s,[op,n])=>{const [,r,w]=m.of[op];return {calls:s.calls+n,reads:s.reads+n*(r+m.doors[role]),writes:s.writes+n*w}},{calls:0,reads:0,writes:0});
const places=[...process.argv.slice(2).map(p=>['前の版',resolve(p)]),['この版',resolve('.')]];
const all=await Promise.all(places.map(async([name,root])=>[name,await measure(root)]));
for(const [name,m] of all){
 console.log('\n'+name+'　1回あたりの読み取り行数（端末の確認 '+m.doors.pc+' 行を含まない）');console.log('  '+Object.entries(m.of).filter(([,v])=>v[0]===200).map(([k,[,r,w]])=>k+' '+r+(w?'（書き '+w+'）':'')).join('　'));
 const plan=m.paced?paced:hour,a=total(m,plan.pc,'pc'),b=total(m,plan.phone,'mobile'),show=x=>x.calls+' 回　読み取り '+x.reads.toLocaleString()+' 行　書き込み '+x.writes.toLocaleString()+' 行';
 console.log('  何もしない1時間　PC　'+show(a));console.log('  何もしない1時間　スマホ　'+show(b));console.log('  PC を24時間開いたまま　読み取り '+(a.reads*24).toLocaleString()+' 行（無料枠 5,000,000 行の '+(a.reads*24/5e4).toFixed(1)+'%）');
}
