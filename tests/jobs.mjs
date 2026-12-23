import {test} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,rm,readFile,readdir} from 'node:fs/promises';
import {vault} from '../tools/vault.mjs';
import {history} from '../tools/history.mjs';
import {queue} from '../tools/jobs.mjs';
import {createScore,digest,uid,hydrate,validate} from '../app/document.mjs';
import {study,xml} from '../app/score.mjs';
import {edition,combineInk} from '../app/edition.mjs';
import {pageNote} from '../app/page-ink.mjs';
import {requestSpec,jobBase,resultData,reviewCoverage,retarget,checkScore,checkHead,progress} from '../app/jobs.mjs';
import {prepareReview,recordReview,outstanding,decide,pitchChoices,adoptedPitch} from '../app/rehearsal.mjs';
import {plans,position,selectPlan,csv} from '../app/practice.mjs';
import {region} from '../app/alignment.mjs';
import {login,logout,cloud,signedIn} from '../app/sync.mjs';
import {listen,listening,receiveJobs,retryRemote} from '../app/job-client.mjs';

async function fixture(){
 const c=createScore({title:'Synthetic',concert:'D',genre:'test',part:'vn',bass:false,bars:study()});
 const raw=Buffer.from('%PDF-1.4\n% synthetic\n%%EOF');
 const m={song:c.id,version:uid('s'),hash:await digest(new Blob([raw])),title:c.title,part:c.part,size:raw.length,kind:'pdf'};
 c.sourceId=m.version;c.sourceHash=m.hash;c.file={name:'synthetic.pdf',size:m.size};
 const e=edition(m,c),id=uid('job');
 const spec=requestSpec({id,version:m.version,song:m.song,hash:m.hash,revision:e.id,base:await jobBase(c),
   op:'batch',targets:[{index:1,measure:c.measures[1].id,kinds:['音高'],text:'1音目はファ♯'}],context:'',pages:''});
 return {raw,m,c,e,id,spec};
}
function pitchResult(c){
 const p={bars:structuredClone(c.bars),measureIds:c.measures.map(m=>m.id),meters:c.meters,clefs:c.clefs};
 p.bars[1][0].a=1;
 return p;
}
test('Compare a requested hand-entered pitch in place and guard the confirmation',async()=>{
 const {c,spec}=await fixture();
 c.bars[1][0].manual=true;
 spec.base=await jobBase(c);
 const p=pitchResult(c),row={spec,state:'done'};
 const [choice]=await pitchChoices(c,row,p);
 assert.match(choice.label,/現在 .* → 結 .*♯/);
 assert.equal(choice.changed,false);
 const edited=choice.apply();
 assert.equal(edited.bars[1][0].a,1);
 assert.equal(c.bars[1][0].a,0);
 assert.equal(edited.bars[1][0].manual,true);
 c.bars[1][0].finger='2';
 assert.throws(()=>choice.apply(),/比較中/);
});
test('Use only the requested pitch delta, preserving later manual edits and ink',async()=>{
 const {c,e,spec}=await fixture(),row={spec,state:'done'};
 const original=structuredClone(e),p=pitchResult(c);
 c.bars[1][0].p++;c.bars[1][0].manual=true;
 c.bars[1][1].finger='2';c.bars[0][2].p++;
 const [choice]=await pitchChoices(c,row,p,async()=>original);
 assert.equal(choice.changed,true);
 const edited=choice.apply();
 assert.deepEqual(edited.bars[1][0],{...c.bars[1][0],p:p.bars[1][0].p,a:1});
 assert.deepEqual(edited.bars[1].slice(1),c.bars[1].slice(1));
 assert.deepEqual(edited.bars[0],c.bars[0]);
 assert.deepEqual(edited.notes,c.notes);
 await assert.rejects(pitchChoices(c,row,p,async()=>({...original,id:uid('e')})),/依頼時/);
 c.bars[1][0].id=uid('n');
 await assert.rejects(pitchChoices(c,row,p,async()=>original),/対象の音符/);
});
test('Direct pitch overwrite rejects unrelated results, changed rhythm and ambiguous notes',async()=>{
 const {c,spec}=await fixture(),row={spec,state:'done'},p=pitchResult(c);
 for(const modify of [
   q=>q.measureIds[1]=uid('m'),q=>q.bars[1][0].id=uid('n'),
   q=>q.bars[1][0].d=1,q=>q.bars[1][1].p++,q=>q.bars[1][0].r=true
 ]){
   const other=structuredClone(p);modify(other);
   await assert.rejects(pitchChoices(c,row,other));
 }
 await assert.rejects(pitchChoices(c,{...row,state:'cancelled'},p));
 spec.targets[0].kinds=['リズム'];
 assert.deepEqual(await pitchChoices(c,row,p),[]);
});
test('Reopen the same queued or held correction after sync, including a subsequent manual edit',async()=>{
 for(const decision of ['new','held']){
   const {c,spec,e}=await fixture(),row={spec,state:'done'};
   const p=pitchResult(c);
   const current=await prepareReview(c,row,{...p,numbers:c.measures.map(m=>m.number),attributes:c.measures.map(()=>({}))},{});
   const m=current.measures[1];
   m.review.decision=decision;
   if(decision==='held'){m.events[0].p++;m.events[0].manual=true}
   const [choice]=await pitchChoices(current,row,p,async()=>e);
   assert.ok(choice.pending);
   const next=choice.apply().measures[1];
   assert.equal(m.review.decision,decision);
   assert.equal(next.review.decision,'accepted');
   assert.deepEqual(next.review.changes[0].from,[m.events[0].p,m.events[0].a]);
   assert.equal(next.events[0].p,p.bars[1][0].p);
   assert.equal(next.events[0].a,1);
   assert.deepEqual(next.events.slice(1),m.events.slice(1));
   m.events[0].p=p.bars[1][0].p;m.events[0].a=1;
   const [same]=await pitchChoices(current,row,p,async()=>e);
   assert.ok(same.identical);
   assert.deepEqual(same.apply().bars,current.bars);
   m.review.job=uid('job');
   await assert.rejects(pitchChoices(current,row,p,async()=>e),/別の確認候補/);
 }
});
test('Reopening an adopted job distinguishes the exact receipt from a matching pitch',async()=>{
 const {c,e,spec}=await fixture(),row={state:'done',spec},p=pitchResult(c);
 const [choice]=await pitchChoices(c,row,p);
 const next=choice.apply();
 assert.equal(adoptedPitch(c,row),false);
 assert.equal(adoptedPitch(next,row),true);
 assert.equal(adoptedPitch(next,{...row,spec:{...spec,id:uid('job')}}),false);
 assert.equal(adoptedPitch(next,{...row,state:'removed'}),false);
 const copy=hydrate(structuredClone(next));
 assert.equal(adoptedPitch(copy,row),true);
 copy.bars[1][0].a=0;
 assert.equal(adoptedPitch(copy,row),false);
 delete next.measures[1].review;
 assert.equal(adoptedPitch(next,row),false);
 const [matched]=await pitchChoices(next,row,p,async()=>e);
 assert.ok(matched.matched&&!matched.accepted&&!matched.apply);
});
async function spool(t,run){
 const home=await mkdtemp(join(tmpdir(),'kanade-jobs-'));
 const store=vault(home),revisions=history(home,store);
 const q=await queue(store,home,revisions,run);
 t.after(async()=>{q.close();revisions.close();await rm(home,{recursive:true,force:true})});
 return {home,store,revisions,dispatch:(op,data)=>q.dispatch('/vault/job'+op,data)};
}
const pause=()=>new Promise(r=>setTimeout(r,15));
async function until(action){
 for(let i=0;i<200;i++){if(await action())return;await pause()}
 assert.fail('Timed out waiting for queue');
}
test('K07: stored ranges follow measure IDs and never silently include inserted bars',async()=>{
 const {c}=await fixture();
 const prefs=plans(),params={bpm:76,target:120,step:4,lead:true,tick:true,loop:false};
 const plan=selectPlan(c,prefs,2,3,params);
 plan.completed++;
 assert.equal(selectPlan(c,prefs,2,3,{...params,bpm:80}),plan);
 const saved=plans(structuredClone(prefs));
 assert.equal(saved.active,plan.id);assert.equal(saved.plans.length,1);
 assert.equal(saved.plans[0].completed,1);
 c.measures.unshift({id:uid('m')});c.title='=2+2';
 assert.deepEqual(position(c,saved.plans[0]),{first:3,last:4,label:'3〜4'});
 assert.ok(csv(c,saved).includes('"\'=2+2","vn","3","4","80","120","4","1"'));
 c.measures.splice(3,0,{id:uid('m')});
 assert.equal(position(c,saved.plans[0]),undefined);
 assert.throws(()=>selectPlan(c,prefs,3,2,params));
 plan.bpm=Number.NaN;
 assert.deepEqual(plans(prefs),{active:null,plans:[]});
});
test('H5: refresh once after 26h, retry a transient failure, never revive a logged-out or revoked session',async t=>{
 const fetch=globalThis.fetch,storage=globalThis.localStorage;
 globalThis.localStorage={getItem:key=>{assert.equal(key,'kanade-device');return 'fixture'}};
 t.after(()=>{logout();globalThis.fetch=fetch;globalThis.localStorage=storage});
 t.mock.timers.enable({apis:['Date'],now:Date.now()});
 let requests=0,mode='offline',release;
 globalThis.fetch=async(url,init)=>{
   if(url==='/api/config')return Response.json({apiKey:'test'});
   if(url.startsWith('https://identitytoolkit.googleapis.com/'))return Response.json({idToken:'first',expiresIn:'3600',refreshToken:'only-memory'});
   if(url.startsWith('https://securetoken.googleapis.com/')){
     requests++;
     assert.equal(init.body.get('grant_type'),'refresh_token');
     assert.equal(init.body.get('refresh_token'),mode==='delay'?'rotated':'only-memory');
     if(mode==='offline')throw Error('network');
     if(mode==='revoked')return Response.json({error:{message:'TOKEN_EXPIRED'}},{status:400});
     if(mode==='delay')await new Promise(r=>release=r);
     return Response.json({refresh_token:'rotated',id_token:'renewed',expires_in:'3600'});
   }
   assert.equal(init.headers.Authorization,'Bearer renewed');
   if(mode==='denied')return Response.json({code:'DEVICE_REVOKED'},{status:403});
   return new Response(null,{status:200});
 };
 const advance=()=>t.mock.timers.tick(26*60*60*1000);
 await login('test','test');advance();
 await assert.rejects(cloud('list'),/network/);assert.ok(signedIn());
 mode='ok';await Promise.all([cloud('list'),cloud('joblist')]);assert.equal(requests,2);
 advance();mode='delay';
 const pending=cloud('joblist');logout();release();
 await assert.rejects(pending);assert.equal(signedIn(),false);
 await login('test','test');advance();mode='revoked';
 await assert.rejects(cloud('list'));assert.equal(signedIn(),false);
 await login('test','test');advance();mode='denied';
 await assert.rejects(cloud('list'));assert.equal(signedIn(),false);
});
test('N6: service outages and permission failures keep the session, a 401 retries exactly once',async t=>{
 const fetch=globalThis.fetch,storage=globalThis.localStorage;
 globalThis.localStorage={getItem:()=>'fixture'};
 t.after(()=>{logout();globalThis.fetch=fetch;globalThis.localStorage=storage});
 let status=401,updates=0,sends=0;
 globalThis.fetch=async(url,init)=>{
   if(url==='/api/config')return Response.json({apiKey:'test'});
   if(url.startsWith('https://identitytoolkit.googleapis.com/'))return Response.json({idToken:'first',expiresIn:'3600',refreshToken:'memory'});
   if(url.startsWith('https://securetoken.googleapis.com/')){
     updates++;
     return Response.json({refresh_token:'memory',id_token:'renewed'+updates,expires_in:'3600'});
   }
   sends++;
   assert.equal(init.body,'same payload');
   return new Response(null,{status:status===401&&init.headers.Authorization==='Bearer renewed1'?200:status});
 };
 await login('test','test');
 await cloud('jobsubmit','same payload');
 assert.equal(sends,2);assert.equal(updates,1);
 for(status of [403,503,409,425]){
   await assert.rejects(cloud('jobsubmit','same payload'),e=>e.status===status&&!e.revoked);
   assert.ok(signedIn());
 }
 assert.equal(updates,1);
 await login('test','test');status=401;
 await assert.rejects(cloud('jobsubmit','same payload'),e=>e.status===401);
 assert.equal(updates,2);assert.equal(sends,8);assert.ok(signedIn());
});
test('H6/M6: reject stale indices, retain targets by ID, permit only compatible heads',async()=>{
 const {spec,c,e}=await fixture();
 const head={...e,head:true,id:uid('e')};
 c.notes.push(pageNote(c,1,{x:.3,y:.4},{text:'mark',color:1,bpm:60,layer:'source'}));
 assert.equal(await checkHead(spec,[head],async()=>({score:c})),head);
 await assert.rejects(checkHead(spec,[head,{...head,version:uid('s')}],async()=>head));
 const target=c.measures.splice(1,1)[0];
 await assert.rejects(checkScore(spec,c));
 assert.throws(()=>retarget(c,spec.targets),/小節/);
 c.measures.push(target);
 assert.equal(retarget(c,spec.targets)[0].index,c.measures.length-1);
 await assert.rejects(checkHead(spec,[head],async()=>({score:c})));
});
test('H6/M8: rejected PC request reports failure once, then retry through the authoritative cloud attempt',async t=>{
 const {m,spec,e}=await fixture();
 const saved={...m,saved:true};
 const row={...e,head:true,saved:true,checksum:await digest(new Blob([JSON.stringify(e)]))};
 const original={location:globalThis.location,localStorage:globalThis.localStorage,fetch:globalThis.fetch};
 t.after(()=>{logout();Object.assign(globalThis,original)});
 globalThis.location={origin:'http://127.0.0.1:5178'};
 globalThis.localStorage={getItem:()=>'fixture'};
 let state='waiting',attempt=1,blocked=true,notice='';
 const paths=[];
 globalThis.fetch=async(url,options)=>{
   paths.push(url);
   if(url.startsWith('https://identitytoolkit.googleapis.com/'))return Response.json({idToken:'fixture'});
   const json=Response.json.bind(Response);
   if(url==='/api/config')return json({apiKey:'fixture'});
   if(url==='/api/joblist')return json(state==='failed'?[]:[{spec,attempt,state}]);
   if(url==='/api/joblist/'+m.version)return json([{spec,attempt,state}]);
   if(url==='/api/list')return json([saved]);
   if(url==='/api/editions/'+m.version)return json([row]);
   if(url==='/vault/list')return json({versions:[m]});
   if(url==='/vault/history')return json(JSON.parse(options.body).id?e:[row]);
   if(url==='/api/jobclaim/'+spec.id){state='running';return json({state})}
   if(url==='/vault/jobsubmit')return new Response(null,{status:409});
   if(url==='/api/jobfail/'+spec.id){
     assert.ok(JSON.parse(options.body).reason);state='failed';return json({state});
   }
   if(url==='/api/jobretry/'+spec.id){state='waiting';attempt++;return json({state,attempt})}
   throw Error('Unexpected path '+url);
 };
 const db={transaction:()=>{
   const tx={objectStore:()=>({get:()=>({result:blocked?{allowed:false}:undefined})})};
   queueMicrotask(()=>tx.oncomplete());return tx;
 }};
 await login('fixture','test');
 listen(true,message=>notice=message,db);
 await until(()=>notice.includes('1 件は受信許可待ち'));
 assert.ok(!paths.some(path=>path.startsWith('/api/editions/')||path.startsWith('/vault/')));
 blocked=false;
 await receiveJobs(db);
 assert.equal(state,'failed');
 await receiveJobs(db);
 assert.equal(paths.filter(path=>path==='/vault/jobsubmit').length,1);
 assert.ok(!paths.some(path=>path.startsWith('/api/get/')||path==='/vault/save'));
 const retry=await retryRemote({spec,attempt,state});
 assert.equal(retry.attempt,2);
 await assert.rejects(retryRemote({spec,attempt:1,state:'failed'}));
 logout();assert.equal(listening(),false);
});
test('H10: reject generated PC metadata, redact paths in progress and reports',async()=>{
 const {c}=await fixture();
 const path='C:\\Users\\Synthetic\\AppData\\Local\\Temp\\book.png';
 const clean=xml(c);
 const capability='<encoding><supports type="yes" element="print" attribute="new-system" value="yes" /></encoding>';
 assert.ok(resultData({xml:clean.replace('<part-list>',capability+'<part-list>')}).xml.includes(capability));
 for(const tag of ['source','miscellaneous','encoding']){
   assert.throws(()=>resultData({xml:clean.replace('<part-list>', '<identification><'+tag+'>x</'+tag+'></identification><part-list>')}));
 }
 assert.throws(()=>resultData({xml:clean.replace('<part-list>',path+'<part-list>')}));
 assert.ok(!progress({reason:path}).reason.includes('Synthetic'));
 assert.ok(!resultData({xml:clean,report:[path]}).report[0].includes('Synthetic'));
});
test('M21: re-recognize a matching page while retaining a manually corrected measure with regenerated IDs',async()=>{
 const {spec,c}=await fixture();
 const m=c.measures[0],box={page:1,x:.05,y:.05,w:.19,h:.2};
 m.events[0].manual=true;m.regions=[region(box)];
 const proposal={bars:structuredClone(c.bars),measureIds:c.measures.map(()=>uid('m')),numbers:c.measures.map(m=>m.number),
   meters:c.meters,clefs:c.clefs,bass:c.bass,attributes:c.measures.map(()=>({}))};
 for(const bar of proposal.bars)for(const n of bar)n.id=uid('n');
 proposal.bars[0][0].p++;proposal.bars[1][0].p++;
 const row={state:'done',spec:{...spec,op:'transcribe',base:await jobBase(c),targets:[]}};
 const result=await prepareReview(c,row,proposal,{boxes:{0:box},holds:[]});
 const incoming={boxes:{0:box},holds:[0],report:['第1小節　要確認']};
 const reviewed=await prepareReview(c,row,proposal,incoming);
 const coverage=reviewCoverage(incoming,proposal.bars.length);
 const receipt={id:spec.id,hash:spec.hash,attempt:1,remote:false,resultHash:spec.hash,editionHash:spec.base};
 assert.throws(()=>recordReview(reviewed,row.spec,receipt,coverage,false));
 recordReview(reviewed,row.spec,receipt,coverage,true);
 const restored=validate(hydrate(JSON.parse(JSON.stringify(reviewed))));
 assert.deepEqual(restored.measures[0].events,m.events);
 assert.deepEqual(outstanding(restored,restored.measures[0]),['要確認']);
 assert.throws(()=>reviewCoverage({...incoming,holds:[999]},proposal.bars.length));
 assert.deepEqual(result.measures[0],m);assert.equal(result.bars[1][0].p,c.bars[1][0].p+1);
 await assert.rejects(prepareReview(c,row,proposal,{boxes:{0:{...box,page:2}},holds:[]}));
 await assert.rejects(prepareReview(c,row,proposal,{boxes:{0:box,1:box},holds:[]}));
});
test('S10: job requires verified PC source + edition, replays exactly once and saves a standard file',async t=>{
 const {raw,m,c,e,id,spec}=await fixture();
 let runs=0;
 const {home,store,revisions,dispatch}=await spool(t,async(task,bytes,update)=>{
   assert.equal(task.xml,xml(c));assert.deepEqual(bytes,raw);runs++;
   update({stage:'processing'});return {xml:task.xml,report:['ok'],temporaryImage:'must not persist'};
 });
 const submit=()=>dispatch('submit',{id,spec,remote:true});
 await assert.rejects(submit());
 await store.save(m,raw);
 await assert.rejects(submit());
 assert.equal(runs,0);
 await revisions.save(e);
 await Promise.all([submit(),submit()]);
 await until(async()=> (await submit()).state==='done');
 assert.equal(runs,1);
 await assert.rejects(dispatch('submit',{id,spec:{...spec,context:'changed'},remote:true}));
 await assert.rejects(dispatch('result',{id}));
 assert.equal((await dispatch('result',{id,remote:true})).xml,xml(c));
 const dir=join(home,'Yui',id+'-1');
 assert.deepEqual((await readdir(dir)).sort(),['report.json','result.musicxml']);
 assert.equal(await readFile(join(dir,'result.musicxml'),'utf8'),xml(c));
 assert.doesNotMatch(await readFile(join(dir,'report.json'),'utf8'),/temporaryImage/);
});
test('S10: failed attempts retain progress and cancellation wins over a delayed result',async t=>{
 const {raw,m,c,e,id,spec}=await fixture();
 let finish,runs=0;
 const {store,revisions,dispatch}=await spool(t,async(task,bytes,update)=>{
   if(!runs++){update({stage:'working',count:1,total:3});throw Error('interrupted')}
   return new Promise(r=>{finish=r});
 });
 await store.save(m,raw);await revisions.save(e,true);
 const submit=()=>dispatch('submit',{id,spec});
 await submit();
 await until(async()=> (await submit()).state==='failed');
 assert.equal((await submit()).count,1);
 await dispatch('retry',{id});
 await until(()=>finish);
 const body={id,attempt:2};
 await dispatch('cancel',body);
 finish({xml:xml(c)});
 await pause();await pause();
 await assert.rejects(dispatch('result',body));
 assert.equal((await dispatch('list',{version:m.version}))[0].state,'cancelled');
});
test('M7/M8: two queue handles share a claim, interrupted and unstarted jobs recover differently',async t=>{
 const {DatabaseSync}=await import('node:sqlite');
 const {raw,m,e,id,spec}=await fixture();
 let calls=0;
 const run=async(task,bytes,update)=>{
   calls++;
   update({count:3,total:2}); // Ignore a malformed progress event.
   if(calls===1)return new Promise(()=>{}); // Uncooperative adapter.
   return {xml:task.xml};
 };
 const {home,store,revisions,dispatch}=await spool(t,run);
 await store.save(m,raw);await revisions.save(e);
 const list=()=>dispatch('list',{version:m.version});
 await dispatch('submit',{id,spec});
 await until(()=>calls===1);
 const other=await queue(store,home,revisions,run);
 const pending=uid('job');
 try{
   await other.dispatch('/vault/jobsubmit',{id:pending,spec:{...spec,id:pending}});
   await pause();
   const rows=await list();
   assert.equal(calls,1);
   assert.equal(rows.find(r=>r.spec.id===id).state,'running');
   assert.equal(rows.find(r=>r.spec.id===pending).state,'waiting');
   await dispatch('cancel',{id});
   await until(async()=> (await list()).some(r=>r.spec.id===pending&&r.state==='done'));
 }finally{other.close()}
 assert.equal(calls,2);
 const db=new DatabaseSync(join(home,'Yui','queue.sqlite'));
 const interrupted=uid('job'),queued=uid('job');
 for(const [task,state] of [[interrupted,'running'],[queued,'waiting']]){
   db.prepare("INSERT INTO tasks VALUES(?,?,?,1,1,?,'{}',NULL)").run(task,m.version,JSON.stringify({...spec,id:task}),state);
 }
 db.close();
 const reboot=await queue(store,home,revisions,run);
 try{
   await until(async()=> (await list()).some(r=>r.spec.id===queued&&r.state==='done'));
   const failed=(await list()).find(r=>r.spec.id===interrupted);
   assert.equal(failed.state,'failed');assert.match(failed.reason,/中断/);
   assert.equal(calls,3);
   await dispatch('submit',{id:interrupted,remote:true,attempt:2,spec:failed.spec});
   await until(async()=> (await list()).some(r=>r.spec.id===interrupted&&r.state==='done'));
   assert.equal(calls,4);
 }finally{reboot.close()}
});
test('N3: re-recognition preserves decisions and accepted pitches or refuses an unmapped measure',async()=>{
 for(const decision of ['accepted','kept']){
   const {spec,c}=await fixture();
   const proposal={bars:structuredClone(c.bars),measureIds:c.measures.map(m=>m.id),numbers:c.measures.map(m=>m.number),
     meters:c.meters,clefs:c.clefs,bass:c.bass,attributes:c.measures.map(()=>({}))};
   proposal.bars[1][0].p++;
   const reviewed=await prepareReview(c,{spec,state:'done'},proposal,{});
   decide(reviewed,1,decision);
   if(decision==='accepted')assert.equal(reviewed.bars[1][0].manual,true);
   const row={spec:{...spec,op:'transcribe',targets:[],base:await jobBase(reviewed)},state:'done'};
   proposal.bars[1][0].p+=2;
   const data={boxes:{},holds:[1]};
   const next=await prepareReview(reviewed,row,proposal,data);
   assert.deepEqual(next.measures[1],reviewed.measures[1]);
   const receipt={id:spec.id,attempt:2,hash:spec.hash,remote:true,resultHash:spec.hash,editionHash:spec.base};
   recordReview(next,row.spec,receipt,reviewCoverage(data,next.measures.length),true);
   assert.deepEqual(outstanding(next,next.measures[1]),['旧形式で理由が未保存']);
   assert.equal(next.measures[1].review.decision,decision);
   proposal.measureIds[1]=uid('m');
   await assert.rejects(prepareReview(reviewed,row,proposal,data),/確認履歴/);
 }
});
test('T09 pitch-only review rejects changed notation and remains idempotent after adoption',async()=>{
 const {c,spec}=await fixture(),row={spec,state:'done'};
 const p={bars:structuredClone(c.bars),measureIds:c.measures.map(m=>m.id),numbers:c.measures.map(m=>m.number),
   meters:c.meters,clefs:c.clefs,attributes:c.measures.map(()=>({}))};
 p.bars[1][0].p++;
 for(const change of [{metric:'qd'},{ratio:[14,16]},{beam:'begin'},{cue:true}]){
   const altered=structuredClone(p);
   Object.assign(altered.bars[1][0],change);
   await assert.rejects(prepareReview(c,row,altered,{}));
   await assert.rejects(pitchChoices(c,row,altered,()=>null));
 }
 const next=await prepareReview(c,row,p,{});
 decide(next,1,'accepted');
 assert.equal(adoptedPitch(next,row),true);
 const snapshot=structuredClone(next);
 assert.throws(()=>decide(next,1,'accepted'));
 assert.deepEqual(structuredClone(next),snapshot);
});
test('S10/S11: review validates the edited range, source version, protected pitches and decision undo snapshots',async()=>{
 const {c,spec,m}=await fixture();
 const row={spec,state:'done'};
 const proposal={bars:structuredClone(c.bars),measureIds:c.measures.map(m=>m.id),numbers:c.measures.map(m=>m.number),
   meters:c.meters,clefs:c.clefs,attributes:c.measures.map(()=>({}))};
 proposal.bars[1][0].p++;
 const before=structuredClone(c);
 const reviewed=await prepareReview(c,row,proposal,{});
 assert.deepEqual(reviewed.bars,c.bars);
 const stale=hydrate(structuredClone(reviewed));stale.sourceId=uid('s');
 assert.throws(()=>decide(stale,1,'accepted'));
 const invalid=hydrate(structuredClone(reviewed));invalid.measures[1].review.changes[0].to=[57,0];
 assert.throws(()=>validate(invalid));
 decide(reviewed,1,'held');decide(reviewed,1,'accepted');
 assert.equal(reviewed.bars[1][0].p,c.bars[1][0].p+1);
 assert.deepEqual(hydrate(before).bars,c.bars);
 await assert.rejects(prepareReview(c,{...row,state:'cancelled'},proposal,{}));
 await assert.rejects(prepareReview(hydrate({...c,sourceId:uid('s')}),row,proposal,{}));
 proposal.bars[0][0].p++;
 await assert.rejects(prepareReview(c,row,proposal,{}));
 proposal.bars[0][0].p--;
 c.bars[1][0].manual=true;
 await assert.rejects(prepareReview(c,row,proposal,{}));
 spec.base=await jobBase(c);
 const manual=await prepareReview(c,row,proposal,{});
 assert.deepEqual(manual.bars,c.bars);
 assert.throws(()=>decide(manual,1,'accepted'),/確認が必要/);
 decide(manual,1,'held');
 const kept=hydrate(structuredClone(manual));
 decide(kept,1,'kept');
 assert.deepEqual(kept.bars,c.bars);
 const changed=hydrate(structuredClone(manual));
 changed.bars[1][0].finger='2';
 assert.throws(()=>decide(changed,1,'accepted',{confirmManual:true}),/音符が変わり/);
 const staleManual=hydrate(structuredClone(manual));
 staleManual.bars[1][0].p++;
 assert.throws(()=>decide(staleManual,1,'accepted',{confirmManual:true}),/音符が変わり/);
 const untrusted=hydrate(structuredClone(manual));
 delete untrusted.measures[1].review.changes[0].manualBefore;
 assert.throws(()=>decide(untrusted,1,'accepted',{confirmManual:true}));
 const restored=hydrate(JSON.parse(JSON.stringify(edition(m,manual).score)));
 decide(restored,1,'accepted',{confirmManual:true});
 assert.deepEqual(restored.bars[1][0],{...c.bars[1][0],p:c.bars[1][0].p+1});
 assert.deepEqual(manual.bars,c.bars);
 await assert.rejects(prepareReview(c,{...row,spec:{...spec,targets:[{...spec.targets[0],kinds:['音価']}]}},proposal,{}));
 proposal.bars[1][1].p++;
 await assert.rejects(prepareReview(c,row,proposal,{}));
 assert.throws(()=>resultData({xml:xml(c),boxes:{0:{page:1,x:.9,y:0,w:.2,h:.1}}}));
});
test('S11: keep the old source and late marks when a compact edition is proposed',async t=>{
 const {store,revisions}=await spool(t);
 const {m,raw,c,e}=await fixture();
 await store.save(m,raw);await revisions.save(e);
 const compact=Buffer.from('%PDF-1.4\n%%EOF');
 const hash=await digest(new Blob([compact]));
 const candidate={...m,version:uid('s'),hash,size:compact.length};
 const other=hydrate({...structuredClone(c),sourceId:candidate.version,sourceHash:hash,file:{name:c.file.name,size:compact.length}});
 const next=edition(candidate,other);
 await store.save(candidate,compact);await revisions.save(next);
 c.notes.push(pageNote(c,1,{x:.75,y:.2},{text:'A',layer:'source',color:2,bpm:76}));
 const late=edition(m,c,[e.id]);
 await revisions.save(late);
 assert.equal(combineInk(e,next,late),undefined);
 assert.deepEqual(await store.read(m),raw);assert.deepEqual(await store.read(candidate),compact);
 assert.equal((await revisions.get(late.id)).score.notes[0].sourceId,m.version);
 assert.deepEqual((await revisions.get(next.id)).score.notes,[]);
});
test('Cloud S10: queued beyond 24h, no claim before PC verification, no result after cancellation', async t=>{
 const {DatabaseSync}=await import('node:sqlite');
 const {jobs}=await import('../cloud/jobs.mjs');
 const {m,spec,id,e}=await fixture();
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec('CREATE TABLE uploads(version,metadata,saved,accepted); CREATE TABLE edits(id,song,version,hash,deleted,head,saved,checksum)');
 db.prepare('INSERT INTO uploads VALUES(?,?,0,1)').run(m.version,JSON.stringify(m));
 const objects=new Map();
 async function publish(source){
   const blob=new Blob([JSON.stringify(source)]);
   const sum=await digest(blob);
   objects.set('test/edits/'+source.id+'/'+sum,blob);
   db.exec('UPDATE edits SET head=0');
   db.prepare('INSERT INTO edits VALUES(?,?,?,?,0,1,0,?)').run(source.id,m.song,m.version,m.hash,sum);
 }
 await publish(e);
 const sql={exec(q,...args){
   const rows=db.prepare(q).all(...args);
   rows.toArray=()=>rows;
   return rows;
 }};
 let cancel;
 const bucket={get:async key=>objects.get(key),delete:async key=>objects.delete(key),put:async(key,bytes)=>{
   objects.set(key,new Blob([bytes]));if(cancel)await cancel();
 }};
 function request(op,data,pc=true,version=id){
   const body=JSON.stringify(data);
   return jobs({req:new Request('https://example.invalid/',{method:'POST',body,headers:{'content-length':String(Buffer.byteLength(body))}}),
     pc,device:pc?'pc':'phone',denied:()=>false,op:'job'+op,version,sql,bucket,prefix:'test/'});
 }
 const attempt={attempt:1};
 t.mock.timers.enable({apis:['Date'],now:Date.now()});
 db.exec('UPDATE uploads SET accepted=0');
 assert.equal((await request('submit',spec,false)).status,425);
 db.exec('UPDATE uploads SET accepted=1');
 assert.equal((await request('submit',{...spec,targets:[{...spec.targets[0],index:0}]},false)).status,409);
 assert.equal((await request('submit',{...spec,base:'0'.repeat(64)},false)).status,409);
 assert.equal((await request('submit',spec,false)).status,200);
 assert.equal((await request('submit',{...spec,context:'other'},false)).status,409);
 t.mock.timers.tick(26*60*60*1000);
 assert.deepEqual((await (await request('list',{},true,null)).json()).map(r=>r.spec),[spec]);
 assert.equal((await request('claim',attempt)).status,409);
 db.exec('UPDATE uploads SET saved=1');
 assert.equal((await request('claim',attempt)).status,409);
 db.exec('UPDATE edits SET saved=1');
 const note=pageNote(e.score,1,{x:.5,y:.3},{text:'late mark',color:1,bpm:72,layer:'source'});
 await publish({...e,id:uid('e'),parents:[e.id],score:{...e.score,notes:[note]}});
 assert.equal((await request('claim',attempt,false)).status,403);
 assert.equal((await request('claim',attempt)).status,200);
 assert.equal((await request('fail',{...attempt,reason:'interrupted'})).status,200);
 assert.equal((await request('retry',attempt,false)).status,200);
 assert.equal((await request('claim',attempt)).status,409);
 assert.equal((await request('claim',{attempt:2})).status,200);
 cancel=()=>request('cancel',{attempt:2},false);
 assert.equal((await request('done',{attempt:2,result:{xml:e.score.musicxml}})).status,409);
 assert.equal((await request('result',{},false)).status,409);
 const results=()=>[...objects.keys()].filter(key=>key.startsWith('test/jobs/'));
 assert.deepEqual(results(),[]);
 cancel=null;
 const another=uid('job');
 assert.equal((await request('submit',{...spec,id:another},false,another)).status,200);
 assert.equal((await (await request('claim',attempt,true,another)).json()).readerVersion,2);
 cancel=async()=>{throw Error('temporary storage failure')};
 assert.equal((await request('done',{...attempt,result:{xml:e.score.musicxml}},true,another)).status,503);
 assert.deepEqual(results(),[]);
 cancel=null;
 const result={xml:e.score.musicxml,holds:[0,1,2],assessment:{version:2,revision:'r1',mapped:true,uncertainFrom:null,
   intervals:[[0,2,'checked'],[2,1,'failed']],findings:[[0,0],[1,1]],reasons:['休符','比較失敗']}};
 assert.equal((await request('done',{...attempt,result},true,another)).status,200);
 assert.equal(results().length,1);
 assert.equal((await request('result',{},false,another)).status,426);
 assert.equal((await request('result',{attempt:2,readerVersion:2},false,another)).status,409);
 assert.deepEqual((await (await request('result',{...attempt,readerVersion:2},false,another)).json()).assessment,result.assessment);
 const submitDraft=uid('job'),command=(op,data)=>request(op,data,false,submitDraft);
 const draft={format:1,position:0,history:[[0,0,'step',1]]};
 const meta={attempt:1,base:spec.base,reader:1,resultHash:await digest(new Blob([JSON.stringify(resultData(result))]))};
 assert.equal((await request('draftput',{...meta,draft},false,another)).status,409);
 assert.equal((await command('submit',{...spec,id:submitDraft,op:'transcribe',targets:[]})).status,200);
 assert.equal((await request('claim',attempt,true,submitDraft)).status,200);
 assert.equal((await request('done',{...attempt,result},true,submitDraft)).status,200);
 const upload=()=>command('draftput',{...meta,draft});
 const {rev}=await (await upload()).json();
 assert.equal(rev,await digest(new Blob([JSON.stringify(draft)])));
 for(let k=1;k<64;k++){
   draft.position=k;
   assert.equal((await upload()).status,200);
 }
 draft.position=64;
 assert.equal((await upload()).status,413);
 draft.position=0;
 assert.equal((await upload()).status,200);
 assert.equal((await (await command('draftlist',meta)).json()).length,64);
 assert.deepEqual((await (await command('draftget',{...meta,rev})).json()).draft,draft);
 db.exec("UPDATE edits SET head=1");
 assert.equal((await command('draftget',{...meta,rev})).status,409);
 assert.equal((await upload()).status,409);
 assert.equal((await command('discard',attempt)).status,200);
 assert.equal(db.prepare('SELECT * FROM job_drafts').all().length,0);
 assert.equal((await command('draftlist',meta)).status,409);
 assert.equal((await request('discard',attempt,false,another)).status,200);
 assert.deepEqual(results(),[]);
 assert.equal((await request('result',{},false,another)).status,409);
});

test('I01/I02/I03/I07: preserve full assessment, exact legacy bytes and reject invalid references',async()=>{
 const old={xml:'<score-partwise/>',boxes:{},holds:[0],report:[],skipped:[]};
 assert.equal(JSON.stringify(resultData(old)),JSON.stringify(old));
 const assessment={version:2,revision:'r0',mapped:true,uncertainFrom:null,
   intervals:[[0,2,'checked'],[2,1,'failed'],[3,1,'pending']],
   reasons:['休み','照合失敗','全体'],findings:[...Array.from({length:42},()=>[0,0]),[1,1],[null,2]]};
 const value={...old,holds:[0,1,2],assessment};
 assert.deepEqual(resultData(JSON.parse(JSON.stringify(resultData(value)))),value);
 for(const patch of [{version:3},{findings:[[3,0]]},{findings:[[1,8]]},{intervals:[[1,1,'checked']]},{uncertainFrom:3}]){
   assert.throws(()=>resultData({...value,assessment:{...assessment,...patch}}));
 }
});

test('I04: unknown coverage and missing legacy reasons survive adoption without changing earlier decisions',()=>{
 const old={holds:Array.from({length:83},(_,i)=>i),report:Array.from({length:26},(_,i)=>'第'+(i+1)+'小節 確認'),boxes:{}};
 const coverage=reviewCoverage(old,85);
 assert.equal(coverage.local.size,83);
 assert.equal([...coverage.local.values()].filter(set=>set.has('旧形式で理由が未保存')).length,57);
 assert.match(coverage.global.join(' '),/不明/);
 const data={assessment:{intervals:[[0,2,'checked'],[2,1,'failed'],[3,1,'pending']],mapped:true,
   uncertainFrom:1,findings:[[null,0],[0,1],[0,2]],reasons:['全体','理由1','理由2']}};
 const a=reviewCoverage(data,4);
 assert.equal(a.first,2);
 assert.deepEqual([...a.local.get(1)],['理由1','理由2']);
 assert.ok(a.global.includes('全体'));
 assert.equal(a.local.size,4);
 assert.throws(()=>reviewCoverage(data,3));
});

test('I07: PC queue retains the assessment and refuses an older reader or altered reasons',async t=>{
 const {raw,m,c,e,id,spec}=await fixture();
 const assessment={version:2,revision:'r0',mapped:true,uncertainFrom:null,
   intervals:c.measures.map((_,i)=>[i,1,'checked']),reasons:['確認'],findings:[[1,0]]};
 const {home,store,revisions,dispatch}=await spool(t,async()=>({xml:xml(c),holds:[1],assessment}));
 await store.save(m,raw);await revisions.save(e);
 const submit=()=>dispatch('submit',{id,spec:{...spec,op:'transcribe',targets:[]}});
 await submit();await until(async()=> (await submit()).state==='done');
 await assert.rejects(dispatch('result',{id}));
 const load=()=>dispatch('result',{id,readerVersion:2});
 assert.deepEqual((await load()).assessment,assessment);
 const path=join(home,'Yui',id+'-1','report.json');
 const {writeFile}=await import('node:fs/promises');
 const saved=JSON.parse(await readFile(path,'utf8'));
 saved.assessment.reasons[0]='改変';
 await writeFile(path,JSON.stringify(saved));
 await assert.rejects(load());
});
import {confirmedOnly,withoutReceipt,resumeInfo,retainedReason} from '../app/partial-review.mjs';
import {finishEdit} from '../app/document.mjs';
test('T09 reject orphan jumps and remove obsolete signs on full adoption',async()=>{
 const {c,spec}=await fixture();
 c.measures[0].signs={segno:'A'};c.measures[1].signs={dalsegno:'A'};c.measures[1].jumpMode='plain';
 const proposal={bars:structuredClone(c.bars),measureIds:c.measures.map(m=>m.id),numbers:c.measures.map(m=>m.number),
   meters:c.meters,clefs:c.clefs,bass:c.bass,attributes:c.measures.map(()=>({}))};
 const row={state:'done',spec:{...spec,op:'transcribe',base:await jobBase(c),targets:[]}};
 const result=await prepareReview(c,row,proposal,{boxes:{},holds:[]});
 assert.ok(!result.measures.some(m=>m.signs||m.jumpMode));
 proposal.attributes[1].signs={dalsegno:'A'};
 await assert.rejects(prepareReview(c,row,proposal,{boxes:{},holds:[]}),/Segno/);
 assert.equal(c.measures[0].signs.segno,'A');
});
test('T09 preserve manual attributes and match regenerated IDs only by unique verified source regions',async()=>{
 const {c,spec}=await fixture();
 const boxes=c.measures.map((m,i)=>({page:1,x:i*.12,y:.1,w:.11,h:.15}));
 c.measures.forEach((m,i)=>m.candidates=[region(boxes[i],'yui')]);
 const before=structuredClone(c);
 c.measures[5].rehearsal='A';c.measures[5].fifths=3;
 finishEdit(c,before);
 assert.ok(c.measures[5].routeEdited);
 const make=()=>({bars:structuredClone(c.bars).map(bar=>bar.map(n=>({...n,id:uid('n'),p:n.p+1}))),
   measureIds:c.measures.map(()=>uid('m')),numbers:c.measures.map(m=>m.number),
   meters:c.meters,clefs:c.clefs,bass:c.bass,attributes:c.measures.map(()=>({}))});
 const row={state:'done',spec:{...spec,op:'transcribe',base:await jobBase(c),targets:[]}};
 const candidate=await prepareReview(c,row,make(),{boxes,holds:[2,3]});
 const coverage={global:[],local:new Map([[2,['?']],[3,['?']]])};
 const result=confirmedOnly(c,candidate,coverage);
 assert.deepEqual(result.adopted,[1,2,5,7,8]);
 assert.equal(result.next.measures[5].rehearsal,'A');
 assert.equal(result.next.measures[5].fifths,3);

 for(const m of c.measures){m.regions=m.candidates;m.candidates=[]}
 const same={...row,spec:{...row.spec,base:await jobBase(c)}};
 const corrected=confirmedOnly(c,await prepareReview(c,same,make(),{boxes,holds:[2,3]}),coverage);
 assert.deepEqual(corrected.adopted,[1,2,5,7,8]);
 assert.deepEqual(corrected.next.measures.map((m,i)=>m.events[0].p-c.measures[i].events[0].p),[1,1,0,0,1,0,1,1]);
 assert.deepEqual(corrected.next.measures.map(m=>m.regions),c.measures.map(m=>m.regions));
 for(const m of c.measures){m.candidates=m.regions;m.regions=[]}
 boxes[1]=boxes[0];
 const ambiguous=await prepareReview(c,row,make(),{boxes,holds:[]});
 assert.equal(confirmedOnly(c,ambiguous,coverage),null);
});

test('T09 reopen only untouched held measures, reject a different attempt, result or edit',async()=>{
 const {c,spec}=await fixture();
 const boxes=c.measures.map((m,i)=>({page:1,x:i*.12,y:.1,w:.11,h:.15}));
 for(const [i,m] of c.measures.entries())m.regions=[region(boxes[i],'yui')];
 const row={state:'done',attempt:1,spec:{...spec,op:'transcribe',base:await jobBase(c),targets:[]}};
 const make=()=>({bars:structuredClone(c.bars).map(bar=>bar.map(n=>({...n,id:uid('n'),p:n.p+1}))),
   measureIds:c.measures.map(()=>uid('m')),numbers:c.measures.map(m=>m.number),
   meters:c.meters,clefs:c.clefs,bass:c.bass,attributes:c.measures.map(()=>({}))});
 const data={boxes,holds:[]},coverage={summary:'test',global:[],local:new Map()};
 const next=await prepareReview(c,row,make(),data);
 const first=confirmedOnly(c,next,coverage,new Set([0]));
 assert.deepEqual(first.adopted,[1]);
 const x=first.next;
 recordReview(x,row.spec,{id:spec.id,attempt:1,hash:spec.hash,resultHash:spec.hash,editionHash:await withoutReceipt(x),remote:true},
   {...coverage,local:new Map(first.held.map(i=>[i,new Set([retainedReason])]))},true);
 const resume=await resumeInfo(x,row,spec.hash,spec.hash);
 const second=await prepareReview(x,{...row,spec:{...row.spec,base:resume.base}},make(),data);
 assert.equal(confirmedOnly(x,second,coverage,new Set([0]),resume.pending),null);
 const rest=confirmedOnly(x,second,coverage,null,resume.pending);
 assert.deepEqual(rest.adopted,[2,3,4,5,6,7,8]);assert.deepEqual(rest.held,[]);
 assert.deepEqual(rest.next.measures[0],x.measures[0]);
 assert.deepEqual(rest.next.bars.map((b,i)=>b[0].p-c.bars[i][0].p),Array(8).fill(1));
 await assert.rejects(resumeInfo(x,{...row,attempt:2},spec.hash,spec.hash));
 await assert.rejects(resumeInfo(x,row,spec.base,spec.hash));
 x.measures[3].events[0].p++;
 await assert.rejects(resumeInfo(x,row,spec.hash,spec.hash));
});

test('A request the PC ran by itself is shown to the other devices, and never run again',async t=>{
 const {DatabaseSync}=await import('node:sqlite');
 const {jobs}=await import('../cloud/jobs.mjs');
 const {mergeRows}=await import('../app/jobs.mjs');
 const {m,spec,id,e}=await fixture(),db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE uploads(version,metadata,saved,accepted); CREATE TABLE edits(id,song,version,hash,deleted,head,saved,checksum)');
 const sql={exec(q,...args){const rows=db.prepare(q).all(...args);rows.toArray=()=>rows;return rows}},objects=new Map();
 const bucket={get:async key=>objects.get(key),delete:async key=>objects.delete(key),put:async(key,bytes)=>objects.set(key,new Blob([bytes]))};
 const request=(op,data,pc=true,version=id)=>{
   const body=JSON.stringify(data);
   return jobs({req:new Request('https://example.invalid/',{method:'POST',body,headers:{'content-length':String(Buffer.byteLength(body))}}),pc,device:'d',denied:()=>false,op:'job'+op,version,sql,bucket,prefix:'t/'});
 };
 const body={spec,attempt:1,state:'waiting',at:1000};
 // Nothing is taken for a song whose sync was never allowed.
 assert.equal((await request('share',body)).status,425);
 db.prepare('INSERT INTO uploads VALUES(?,?,1,1)').run(m.version,JSON.stringify(m));
 assert.equal((await request('share',body,false)).status,403);
 assert.equal((await request('share',{...body,spec:{...spec,hash:'0'.repeat(64)}})).status,409);
 assert.equal((await request('share',body)).status,200);
 assert.deepEqual(await (await request('list',{},true,null)).json(),[],'a PC must not claim it');
 assert.equal((await request('claim',{attempt:1})).status,409);
 assert.equal((await request('cancel',{attempt:1},false)).status,409);
 const list=async()=>(await request('list',{},false,m.version)).json();
 assert.deepEqual((await list()).map(r=>[r.spec.targets[0].text,r.state,r.shared,r.at]),[[spec.targets[0].text,'waiting',true,1000]]);
 // Finished without its result, then with it.
 assert.equal((await request('share',{...body,state:'done'})).status,200);
 assert.equal((await list())[0].state,'elsewhere');assert.equal((await request('result',{},false)).status,409);
 const result={xml:e.score.musicxml};
 assert.equal((await request('share',{...body,state:'done',result})).status,200);
 assert.equal((await request('share',{...body,state:'done',result})).status,200);
 assert.equal(objects.size,1);
 assert.equal((await (await request('result',{},false)).json()).xml,result.xml);
 // A newer request from the phone comes first, with one line per song.
 const other=uid('job');db.prepare("INSERT INTO jobs VALUES(?,?,?,'waiting',1,NULL,'{}',NULL)").run(other,m.version,JSON.stringify({...spec,id:other}));
 db.prepare('INSERT INTO job_times VALUES(?,?)').run(other,2000);
 assert.deepEqual((await list()).map(r=>r.spec.id),[other,id]);
 assert.deepEqual(await (await request('summary',{},false,null)).json(),[{version:m.version,state:'waiting',id:other,op:'batch',at:2000,count:2}]);
 // Removing the shared copy is final for this attempt.
 assert.equal((await request('discard',{attempt:1},false)).status,200);
 assert.equal(objects.size,0);
 assert.equal((await (await request('share',{...body,state:'done',result})).json()).state,'removed');
 assert.equal(objects.size,0);
 const merged=mergeRows([{spec,state:'done',attempt:1,remote:false}],await list());
 assert.deepEqual(merged.map(r=>[r.spec.id,r.state,!!r.far]),[[other,'waiting',true],[id,'done',false]]);
});

test('The PC copies its own requests only for songs that may sync, and only what changed',async t=>{
 const {shareJobs}=await import('../app/job-share.mjs');
 const {transferKey}=await import('../app/storage.mjs'),{draftKey}=await import('../app/editions.mjs');
 const {m,spec,c}=await fixture(),older={...spec,id:uid('job')},foreign={...spec,id:uid('job'),version:'s-private'};
 const saved={location:globalThis.location,localStorage:globalThis.localStorage,fetch:globalThis.fetch};
 t.after(()=>{logout();Object.assign(globalThis,saved)});
 globalThis.location={origin:'http://127.0.0.1:5178'};globalThis.localStorage={getItem:()=>'fixture'};
 let rows=[{spec,state:'done',attempt:1,remote:false,at:3},{spec:older,state:'done',attempt:1,remote:false,at:2},{spec:{...spec,id:uid('job')},state:'done',attempt:1,remote:true},{spec:foreign,state:'done',attempt:1,remote:false}];
 const sent=[],read=[];
 globalThis.fetch=async(url,options)=>{
   if(url.startsWith('https://identitytoolkit.googleapis.com/'))return Response.json({idToken:'fixture'});
   if(url==='/api/config')return Response.json({apiKey:'fixture'});
   if(url==='/vault/jobsummary')return Response.json(rows);
   if(url==='/vault/jobresult'){read.push(JSON.parse(options.body).id);return Response.json({xml:xml(c)})}
   if(url.startsWith('/api/jobshare/')){sent.push(JSON.parse(options.body));return Response.json({})}
   throw Error('Unexpected path '+url);
 };
 const store=new Map(),name=k=>JSON.stringify(k);
 const db={transaction:()=>{const s={get:k=>({result:store.get(name(k))}),put:(v,k)=>{store.set(name(k),v);return {}}},tx={objectStore:()=>s};queueMicrotask(()=>tx.oncomplete());return tx}};
 const version={...m,allowed:true,accepted:true},x={id:c.id},originals={list:()=>[version]};
 await login('fixture','test');
 store.set(name(transferKey(m)),{allowed:true});
 assert.equal(await shareJobs(db,[x],originals),0,'edits are not allowed to sync yet');
 store.set(name(draftKey(m)),{grant:true});
 assert.equal(await shareJobs(db,[x],originals),2);
 // The newest result travels, older ones only as a record. Others stay here.
 assert.deepEqual(sent.map(b=>[b.spec.id,!!b.result,b.at]),[[spec.id,true,3],[older.id,false,2]]);assert.deepEqual(read,[spec.id]);
 assert.equal(await shareJobs(db,[x],originals),0);
 rows=[{spec:{...spec,id:uid('job')},state:'waiting',attempt:1,remote:false},...rows];
 assert.equal(await shareJobs(db,[x],originals),1);assert.equal(sent.at(-1).state,'waiting');
 store.set(name(transferKey(m)),{allowed:false});rows[0].state='running';
 assert.equal(await shareJobs(db,[x],originals),0);
});
