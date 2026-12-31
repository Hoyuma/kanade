import {setupRemoval,inventory,erase,drain} from './removal.mjs';
import {setup,editions} from './editions.mjs';
import {jobs} from './jobs.mjs';
import {registry} from './registry.mjs';
import {setupSounds,sounds,tidySounds} from './sounds.mjs';
import {pieces,setupPieces} from './pieces.mjs';
import {setupTags,tags} from './tags.mjs';
import {ink,setupInk} from './ink.mjs';
import {abouts,setupAbout} from './about.mjs';
import {setupTagAsks,tagAsks} from './tag-asks.mjs';
import {bump,counter,metered,news,nextDay,setupMeter,spent} from './meter.mjs';
import {identity} from './auth.mjs';
import {asset,chunkSize,hex,manifest} from '../app/asset.mjs';

const headers={'cache-control':'no-store','x-content-type-options':'nosniff'};
const fail=status=>new Response(null,{status,headers});
const json=data=>Response.json(data,{headers});
async function route(request,env){
 if(request.method!=='POST')return fail(405);
 if(new URL(request.url).pathname==='/api/config')return json({apiKey:env.FIREBASE_WEB_API_KEY});
 let device;
 try{device=await identity(request,env)}catch(error){return fail(error.status||401)}
 const {owner,id,uid}=device;
 const path=new URL(request.url).pathname;
 if(!path.startsWith('/api/'))return fail(404);
 const manager=env.LIBRARY.get(env.LIBRARY.idFromName(env.FIREBASE_PROJECT_ID+'/'+env.OWNER_UID));
 const admin=path.match(/^\/api\/(who|apply|devices|adduser|setuser|approve|remove|rename|host)$/);
 let data={};
 if(admin){
   if(Number(request.headers.get('content-length')||0)>2048)return fail(413);
   const raw=await request.text();
   if(raw.length>2048)return fail(413);
   try{data=JSON.parse(raw||'{}')}catch{return fail(400)}
 }
 const decision=await manager.fetch('https://directory.invalid/internal',{
   method:'POST',body:JSON.stringify({uid,id,mark:request.headers.get('x-kanade-pc'),action:admin?admin[1]:'authorize',data:!admin&&/^\/api\/(sound|piece|about)/.test(path)?{phones:true}:data})
 });
 if(admin||!decision.ok)return decision;
 const {role,phones=[],travels=[]}=await decision.json();
 if(path.startsWith('/api/revoke/')&&uid!==env.OWNER_UID)return fail(403);
 const req=new Request(request);
 req.headers.delete('authorization');
 req.headers.set('x-device',id);
 req.headers.delete('x-kanade-pc');
 req.headers.set('x-role',role);
 req.headers.set('x-phones',phones.join());
 req.headers.set('x-travels',travels.join());
 return env.LIBRARY.get(env.LIBRARY.idFromName(owner)).fetch(req);
}
// Every device is told the same when the day's allowance is gone, and until when to be quiet.
export default {async fetch(request,env){
 try{return await route(request,env)}
 catch(e){if(!spent(e))throw e;return Response.json({code:'QUOTA',until:nextDay()},{status:429,headers})}
}};

export class Library {
 constructor(ctx,env){
   this.env=env;
   this.bucket=env.ORIGINALS;
   this.prefix=ctx.id.toString()+'/';
   this.storage=ctx.storage;
   this.sql=metered(ctx.storage.sql);setupMeter(ctx.storage.sql);this.usage=counter(ctx.storage.sql);
   setup(this.sql);setupRemoval(this.sql);setupSounds(this.sql);setupPieces(this.sql);setupTags(this.sql);setupInk(this.sql);setupAbout(this.sql);setupTagAsks(this.sql);this.writers=0;
   this.sql.exec('CREATE TABLE IF NOT EXISTS revoked (device TEXT PRIMARY KEY)');
   this.sql.exec(`CREATE TABLE IF NOT EXISTS uploads (
     version TEXT PRIMARY KEY, song TEXT NOT NULL, metadata TEXT NOT NULL,
     accepted INTEGER NOT NULL DEFAULT 0, saved INTEGER NOT NULL DEFAULT 0)`);
   this.sql.exec('CREATE TABLE IF NOT EXISTS parts (version TEXT, idx INTEGER, PRIMARY KEY(version,idx))');
 }
 one(query,...args){return this.sql.exec(query,...args).toArray()[0]}
 async fetch(req){
   const op=new URL(req.url).pathname.split('/')[2];
   // Writes may yield to R2. Never erase while a writer still owns an object.
   const write=['begin','part','finish','ack','publish','confirm'].includes(op)||op?.startsWith('job')&&!['jobhealth','joblist','jobresult','jobsummary'].includes(op);
   if(write)this.writers++;
   try{return await this.route(req)}
   finally{
     if(write)this.writers--;
     // Requests may overlap while one waits for R2. Their rows are then counted with the one that ends first.
     const used=this.sql.take();try{if(used.changed.size)bump(this.sql,used.changed);this.usage.note(op??'authorize',used)}catch(e){if(!spent(e))throw e}this.sql.take();
   }
 }
 // Only sounds that wait for a phone have an end. Scores never expire.
 async alarm(){await tidySounds(this)}
 async route(req){
   if(new URL(req.url).pathname==='/internal'){
     try{return registry(this.sql,this.env,await req.json())}catch{return fail(503)}
   }
   const device=req.headers.get('x-device'),pc=req.headers.get('x-role')==='pc';
   const denied=()=>this.one('SELECT 1 FROM revoked WHERE device=?',device);
   const revoked=()=>Response.json({code:'DEVICE_REVOKED'},{status:403,headers});
   if(denied())return revoked();
   const path=/^\/api\/([a-z]+)(?:\/([\w-]{1,128})(?:\/(\d{1,2}))?)?$/.exec(new URL(req.url).pathname);
   if(!path)return fail(404);
   const [,op,version,num]=path;
   if(op==='news'&&!version)return news(this,{pc,receiving:req.headers.get('x-kanade-receiving')==='1'});
   if(op==='usage'&&!version)return json({rows:this.usage.rows(),size:this.sql.databaseSize??null});
   if(op.startsWith('sound')){
     const reply=await sounds(this,{req,pc,device,denied,op:op.slice(5),id:version,num,mobiles:(req.headers.get('x-phones')||'').split(',').filter(Boolean)});
     return denied()?revoked():reply;
   }
   if(op.startsWith('piece')){
     const reply=await pieces(this,{req,pc,travel:req.headers.get('x-role')==='travel',device,denied,op:op.slice(5),id:version,travels:(req.headers.get('x-travels')||'').split(',').filter(Boolean)});
     return denied()?revoked():reply;
   }
   if(op==='tagask'){const reply=await tagAsks(this,{req,pc,device,kind:req.headers.get('x-role')||'mobile',denied});return denied()?revoked():reply}
   if(op==='about'){const reply=await abouts(this,{req,pc,device,denied,mobiles:(req.headers.get('x-phones')||'').split(',').filter(Boolean)});return denied()?revoked():reply}
   if(op==='ink'){const reply=await ink(this,req,denied);return denied()?revoked():reply}
   if(op==='tags'){const reply=await tags(this,req,denied);return denied()?revoked():reply}
   if(op==='erased'){
     // Retry incomplete R2 cleanup after an interrupted response.
     for(const {song} of this.sql.exec('SELECT DISTINCT song FROM purge LIMIT 3').toArray())
       await drain(this,song).catch(()=>{});
     return json([...this.sql.exec('SELECT song,stamp,EXISTS(SELECT 1 FROM purge p WHERE p.song=erased.song) AS pending FROM erased')]);
   }
   if(op==='inventory'&&version)return json(inventory(this,version));
   if(op==='erase'&&version){
     if(Number(req.headers.get('content-length')||0)>65536)return fail(413);
     const expected=await req.json().catch(()=>null);
     if(denied())return revoked();
     if(this.writers)return fail(409);
     try{
       const result=await erase(this,version,expected);
       return result?json(result):fail(409);
     }catch{return fail(503)}
   }
   if(['shelf','editions','publish','edition','confirm'].includes(op)||op.startsWith('job')){
     const reply=op.startsWith('job')?await jobs({req,pc,device,denied,op,version,sql:this.sql,bucket:this.bucket,prefix:this.prefix}):
       await editions(this,req,pc,denied,op,version);
     return denied()?revoked():reply;
   }
   if(op==='revoke'&&pc&&/^[a-f0-9]{64}$/.test(version)){
     this.sql.exec('INSERT OR IGNORE INTO revoked VALUES (?)',version);
     return json({revoked:version});
   }
   if(op==='list'){
     const rows=this.sql.exec('SELECT metadata,saved FROM uploads WHERE accepted=1 ORDER BY rowid DESC');
     return json([...rows].map(row=>({...asset(JSON.parse(row.metadata)),saved:!!row.saved})));
   }
   const length=Number(req.headers.get('content-length')||0);
   if(op==='begin'){
     if(length<1||length>32768)return fail(413);
     let m;
     try{m=manifest(await req.json())}catch{return fail(400)}
     if(denied())return revoked();
     if(m.version!==version)return fail(409);
     if(this.one('SELECT 1 FROM erased WHERE song=?',m.song))return fail(410);
     if(this.one('SELECT 1 FROM purge WHERE instr(object,?)=1 LIMIT 1',this.prefix+version+'/'))return fail(503);
     const value=JSON.stringify(m);
     this.sql.exec('INSERT OR IGNORE INTO uploads(version,song,metadata) VALUES (?,?,?)',version,m.song,value);
     const row=this.one('SELECT * FROM uploads WHERE version=?',version);
     if(row.metadata!==value)return fail(409);
     const received=this.sql.exec('SELECT idx FROM parts WHERE version=?',version).toArray().map(r=>r.idx);
     return json({received,accepted:!!row.accepted,saved:!!row.saved});
   }
   if(!version)return fail(404);
   const row=this.one('SELECT * FROM uploads WHERE version=?',version);
   if(!row)return fail(404);
   const m=JSON.parse(row.metadata);
   const key=i=>this.prefix+version+'/'+i+'-'+m.chunks[i];
   const size=i=>Math.min(chunkSize,m.size-i*chunkSize);
   const i=Number(num);
   if(op==='part'&&m.chunks[i]){
     if(row.accepted)return fail(409);
     if(length!==size(i))return fail(413);
     const bytes=await req.arrayBuffer();
     if(hex(await crypto.subtle.digest('SHA-256',bytes))!==m.chunks[i])return fail(422);
     if(denied())return revoked();
     await this.bucket.put(key(i),bytes,{sha256:m.chunks[i]});
     this.sql.exec('INSERT OR IGNORE INTO parts VALUES (?,?)',version,i);
     return json({received:i});
   }
   if(op==='finish'&&!row.accepted){
     if(this.one('SELECT count(*) AS n FROM parts WHERE version=?',version).n!==m.chunks.length)return fail(409);
     // Bound memory even for a 96 MiB PDF. R2 parts are immutable by hash.
     const digest=new crypto.DigestStream('SHA-256');
     for(let k=0;k<m.chunks.length;k++){
       const part=await this.bucket.get(key(k));
       if(!part||part.size!==size(k)){
         this.sql.exec('DELETE FROM parts WHERE version=? AND idx=?',version,k);
         return fail(409);
       }
       await part.body.pipeTo(digest,{preventClose:true});
     }
     await digest.close();
     if(hex(await digest.digest)!==m.hash)return fail(422);
     if(denied())return revoked();
     this.sql.exec('UPDATE uploads SET accepted=1 WHERE version=?',version);
   }else if(!row.accepted)return fail(404);
   if(op==='get'&&m.chunks[i]){
     const part=await this.bucket.get(key(i));
     if(denied())return revoked();
     return part?new Response(part.body,{headers}):fail(503);
   }
   if(op==='ack'){
     if(!pc)return fail(403);
     if(length!==64||await req.text()!==m.hash)return fail(409);
     if(denied())return revoked();
     this.sql.exec('UPDATE uploads SET saved=1 WHERE version=?',version);
   }else if(op!=='finish')return fail(404);
   return json({...asset(m),saved:!!this.one('SELECT saved FROM uploads WHERE version=?',version).saved});
 }
}
