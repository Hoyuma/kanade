// What a computer taken along may do in the cloud, with a real SQLite and a
// bucket in memory. Synthetic data only.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {Library} from '../cloud/worker.mjs';
import {createScore,digest,uid} from '../app/document.mjs';
import {study} from '../app/score.mjs';
import {edition} from '../app/edition.mjs';
import {jobBase,requestSpec} from '../app/jobs.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
globalThis.crypto.DigestStream??=class extends WritableStream{constructor(){const h=createHash('sha256');let done;const end=new Promise(ok=>done=ok);super({write(c){h.update(c)},close(){done(h.digest().buffer)}});this.digest=end}};
export function cloud(){
 const db=new DatabaseSync(':memory:'),objects=new Map();
 const sql={exec(q,...a){const s=db.prepare(q),rows=/^\s*SELECT/i.test(q)?s.all(...a):(s.run(...a),[]);return {toArray:()=>rows,[Symbol.iterator]:()=>rows[Symbol.iterator]()}}};
 const storage={sql,transactionSync(f){db.exec('BEGIN');try{f();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}},async getAlarm(){return null},async setAlarm(){},async deleteAlarm(){}};
 const bucket={async put(k,v){objects.set(k,Buffer.from(v))},async get(k){const b=objects.get(k);return b?{size:b.length,body:new Response(b).body,arrayBuffer:async()=>Uint8Array.from(b).buffer}:null},async delete(l){for(const k of [l].flat())objects.delete(k)}};
 const lib=new Library({id:{toString:()=>'u'},storage},{ORIGINALS:bucket});
 return (device,role)=>async(path,body='')=>{const data=typeof body==='string'||Buffer.isBuffer(body)?body:JSON.stringify(body);
   return lib.fetch(new Request('https://x/api/'+path,{method:'POST',body:data,headers:{'content-length':String(Buffer.byteLength(data)),'x-device':device,'x-role':role,'x-phones':''}}))};
}
test('a travel PC hands in scores and requests; only the host vouches for them and runs Yui',async()=>{
 const as=cloud(),away=as('e','travel'),home=as('b','pc');
 const c=createScore({title:'Synthetic',concert:'D',genre:'test',part:'vn',bass:false,bars:study()}),raw=Buffer.from('%PDF-1.4\n% synthetic\n%%EOF');
 const m={song:c.id,version:uid('s'),hash:await digest(new Blob([raw])),title:c.title,part:c.part,size:raw.length,kind:'pdf'};
 c.sourceId=m.version;c.sourceHash=m.hash;c.file={name:'synthetic.pdf',size:m.size};
 assert.equal((await away('begin/'+m.version,{...m,chunks:[hash(raw)]})).status,200);
 assert.equal((await away('part/'+m.version+'/0',raw)).status,200);
 assert.equal((await (await away('finish/'+m.version)).json()).saved,false);
 const e=edition(m,c),row=await (await away('publish/'+m.version,e)).json();assert.equal(row.saved,false);
 assert.equal((await away('ack/'+m.version,m.hash)).status,403,'持ち出し用は原本の保存を確認できない');
 assert.equal((await away('confirm/'+e.id,row.checksum)).status,403,'編集の保存も確認できない');
 const id=uid('job'),spec=requestSpec({id,version:m.version,song:m.song,hash:m.hash,revision:e.id,base:await jobBase(c),op:'batch',targets:[{index:1,measure:c.measures[1].id,kinds:['音高'],text:'1音目はファ♯'}],context:'',pages:''});
 assert.equal((await away('jobsubmit/'+id,spec)).status,200);
 assert.equal((await away('joblist')).status,403,'依頼を受け取る側にはならない');
 assert.equal((await away('jobclaim/'+id,{attempt:1})).status,403);
 assert.equal((await away('jobshare/'+id,{attempt:1})).status,403);
 assert.equal((await home('jobclaim/'+id,{attempt:1})).status,409,'ホストに保存してから始める');
 assert.equal((await home('ack/'+m.version,m.hash)).status,200);assert.equal((await home('confirm/'+e.id,row.checksum)).status,200);
 assert.equal((await home('jobclaim/'+id,{attempt:1})).status,200);
 assert.equal((await (await away('jobsummary')).json())[0].state,'running');
 assert.equal((await (await away('shelf')).json())[0].saved,true,'ホストに届いたことが見える');
 assert.equal((await away('soundbegin/s1',{})).status,403);assert.equal((await away('revoke/'+'a'.repeat(64))).status,404);
});
