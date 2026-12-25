// Two computers and one passage between them. Synthetic pieces only; the cloud
// is the real module with a real SQLite.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,cpSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pieceStore,pieceFrom,isOwn} from '../tools/pieces.mjs';
import {FORMAT,pairing} from '../tools/piece-pair.mjs';
import {parse} from '../engine/notation.mjs';
import {aboutView,aiWrites,putPicture,userWrites} from '../app/about.mjs';
import {attachPdf,readPdf} from '../tools/piece-pdf.mjs';
const text='title 合成\nkey C\npart vln1\npart hn\npart vc\n@vln1 1 {leg mf} c5:4 d5 e5 f5\n@hn 1 {leg mf} c4:1\n@vc 1 {leg mf} c3:1';
const bar=(part,notes)=>p=>parse('@'+part+' 1 {leg mf} '+notes,p),notesOf=(piece,id)=>piece.parts.find(p=>p.id===id).notes.map(n=>n.midi).join();
function two(t){
 const root=mkdtempSync(join(tmpdir(),'kanade-pair-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const home=pieceStore(join(root,'home')),away=pieceStore(join(root,'away'));cpSync(new URL('.',import.meta.url),join(root,'x'),{recursive:true,filter:s=>!s.endsWith('.mjs')});
 for(const s of [home,away])rmSync(s.home,{recursive:true,force:true});cpSync(join(root,'x'),away.home,{recursive:true});cpSync(join(root,'x'),home.home,{recursive:true});writeFileSync(join(away.home,'travel.json'),'{}');
 const H=pairing(home),A=pairing(away);
 /** Host → travelling PC, everything that changed. */
 const down=async()=>{const seen=await A.seen();for(const h of await H.heads())if(seen[h.piece]!==h.sum){const {want}=await A.arrive({head:h.head,sum:h.sum,...(h.head.gone?{}:await H.version(h.piece,h.version))});for(const v of want){const f=await H.version(h.piece,v);if(f.data)await A.older(h.piece,v,f.data)}}};
 /** Travelling PC → host. `lose` drops the answer on its way back. */
 const up=async lose=>{const out=await A.outgoing(),answers=[];for(const o of out){const a=await H.take(o.id,JSON.parse(JSON.stringify(o.body)));answers.push(a.state);if(!lose)await A.answer(o.id,a)}return answers};
 const settle=async()=>{for(let i=0;i<6;i++){await up();await down()}};
 return {home,away,H,A,down,up,settle};
}
const head=async(s,id)=>(await s.load(id)).piece;
test('every version arrives, is worked on without a connection, and comes back once',async t=>{
 const {home,away,up,down,settle}=two(t),{id}=await home.create(pieceFrom(text),{by:'あなた',summary:'作る'});
 await home.edit(id,1,bar('hn','e4:1'),{by:'Claude',summary:'ホルン'});await home.name(id,2,'一区切り');await down();
 const m=await away.meta(id);assert.deepEqual(m.versions.map(v=>[v.version,v.name,!!v.missing]),[[1,undefined,false],[2,'一区切り',false]]);assert.equal(m.version,2);
 assert.equal(notesOf((await away.load(id,1)).piece,'hn'),'60');
 const a=await away.edit(id,2,bar('vln1','g5:1'),{by:'あなた',summary:'外で',user:true});assert.ok(isOwn(a.version));
 await away.edit(id,a.version,bar('vln1','a5:1'),{by:'あなた',summary:'もう一度',user:true});
 assert.deepEqual(await up(true),['done'],'返事が届かなかった');assert.deepEqual(await up(),['done']);await down();
 assert.equal((await home.meta(id)).versions.length,3,'2回送っても版は1つ');assert.equal((await home.meta(id)).versions[2].summary,'外で／もう一度');
 const n=await away.meta(id);assert.equal(n.version,3);assert.equal(notesOf(await head(away,id),'vln1'),'81');
 // An editor still open on the old own number goes on from there.
 const r=await away.save(id,a.version+1,bar('vc','g3:1')((await away.load(id,a.version+1)).piece),{by:'あなた',summary:'続き'});assert.ok(isOwn(r.version));await settle();
 assert.equal(notesOf(await head(home,id),'vc'),'55');assert.equal((await home.meta(id)).version,(await away.meta(id)).version);assert.deepEqual(await up(),[]);
});
test('changes to different parts are joined on both sides',async t=>{
 const {home,away,down,settle}=two(t),{id}=await home.create(pieceFrom(text),{by:'あなた',summary:'作る'});await down();
 await home.edit(id,1,bar('hn','e4:1'),{by:'Claude',summary:'ホルン'});await away.edit(id,1,bar('vc','g3:1'),{by:'あなた',summary:'チェロ',user:true});await settle();
 for(const s of [home,away]){const p=await head(s,id);assert.equal(notesOf(p,'hn'),'64');assert.equal(notesOf(p,'vc'),'55')}
 assert.equal((await home.meta(id)).version,(await away.meta(id)).version);
});
test('the same part changed twice waits for a choice, and both stay',async t=>{
 const {home,away,A,down,up,settle}=two(t),{id}=await home.create(pieceFrom(text),{by:'あなた',summary:'作る'});await down();
 await home.edit(id,1,bar('hn','e4:1'),{by:'Claude',summary:'ホストで'});const own=await away.edit(id,1,p=>bar('vc','g3:1')(bar('hn','g4:1')(p)),{by:'あなた',summary:'外で',user:true});
 assert.deepEqual(await up(),['behind']);await down();
 const c=await A.clash(id);assert.deepEqual(c.ids.map(i=>[i.id,i.part]),[['hn',true]]);assert.equal(c.theirs.by,'Claude');assert.deepEqual(await up(),[],'選ぶまで送らない');
 assert.equal((await head(away,id)).title,'合成');assert.equal((await home.meta(id)).version,2,'ホストは変わらない');
 // Working on is allowed meanwhile.
 await away.edit(id,own.version,bar('vln1','a5:1'),{by:'あなた',summary:'待つ間に',user:true});
 await assert.rejects(A.choose(id,{}));await A.choose(id,{hn:'theirs'});await settle();
 for(const s of [home,away]){const p=await head(s,id);assert.deepEqual([notesOf(p,'hn'),notesOf(p,'vc'),notesOf(p,'vln1')],['64','55','81'])}
 const side=(await home.meta(id)).versions.find(v=>/選ばなかった/.test(v.summary));assert.equal(notesOf((await home.load(id,side.version)).piece,'hn'),'67','選ばなかった方も残る');
 assert.equal(await A.clash(id),null);
});
test('new edits made while an earlier one is on its way are not lost',async t=>{
 const {home,away,H,A,down,settle}=two(t),{id}=await home.create(pieceFrom(text),{by:'あなた',summary:'作る'});await down();
 const a=await away.edit(id,1,bar('hn','g4:1'),{by:'あなた',summary:'一つ目',user:true}),[o]=await A.outgoing();
 await away.edit(id,a.version,bar('vc','g3:1'),{by:'あなた',summary:'二つ目',user:true});await home.edit(id,1,bar('vln1','a5:1'),{by:'Claude',summary:'同時に'});
 const said=await H.take(o.id,o.body);await down();await A.answer(o.id,said);await settle();
 for(const s of [home,away]){const p=await head(s,id);assert.deepEqual([notesOf(p,'hn'),notesOf(p,'vc'),notesOf(p,'vln1')],['67','55','81'])}
});
test('a part locked at the host holds against an AI over there, not against the user',async t=>{
 const {home,away,A,down,up,settle}=two(t),{id}=await home.create(pieceFrom(text),{by:'あなた',summary:'作る'});await down();
 await home.lock(id,{part:'hn'});await away.edit(id,1,bar('hn','g4:1'),{by:'Claude',summary:'AI'});
 assert.deepEqual(await up(),['locked']);await down();const c=await A.clash(id);assert.deepEqual(c.locked,['hn']);assert.equal(notesOf(await head(home,id),'hn'),'60');
 await A.choose(id,{hn:'mine'});await settle();assert.equal(notesOf(await head(home,id),'hn'),'67','利用者が選べば変わる');
 const v=(await away.meta(id)).version;await assert.rejects(away.edit(id,v,bar('hn','a4:1'),{by:'Claude',summary:'AI'}),/固定/,'固定は持ち出し用でも効く');
});
test('requests, names, locks and removal travel; an answer given at the host stays',async t=>{
 const {home,away,down,settle}=two(t),{id}=await home.create(pieceFrom(text),{by:'あなた',summary:'作る'});
 await home.requests(id,l=>[...l,{id:'r1',text:'静かに',at:'2026'}]);await down();assert.equal((await away.meta(id)).requests[0].text,'静かに');
 await away.requests(id,l=>[...l.map(r=>({...r,done:'2026',reply:'外で直した'})),{id:'r2',text:'速く',at:'2026'}]);await away.lock(id,{part:'vc'});await away.name(id,1,'最初');await settle();
 let m=await home.meta(id);assert.deepEqual(m.requests.map(r=>[r.id,r.reply]),[['r1','外で直した'],['r2',undefined]]);assert.deepEqual(m.locks,[{part:'vc'}]);assert.equal(m.versions[0].name,'最初');
 await home.requests(id,l=>l.map(r=>r.id==='r2'?{...r,done:'2026',reply:'ホストで'}:r));await away.requests(id,l=>l.map(r=>r.id==='r2'?{...r,text:'もっと速く'}:r));await settle();
 for(const s of [home,away])assert.equal((await s.meta(id)).requests[1].reply,'ホストで');
 await away.trash(id);await settle();assert.equal((await home.list()).length,0);assert.equal(readdirSync(join(home.home,'trash')).length,1,'ホストでも戻せる');assert.equal((await away.list()).length,0);
});
test('a piece made away reaches the host; one removed there while changed here comes back as its own',async t=>{
 const {home,away,settle}=two(t),{id}=await away.create(pieceFrom(text),{by:'Claude',summary:'外で作る'});const {version}=await away.meta(id);await away.done(id,version,'Claude');await settle();
 const m=await home.meta(id);assert.equal(m.version,1);assert.equal(m.versions[0].by,'Claude');assert.equal(m.done.version,1,'完成の印も届く');assert.equal((await away.meta(id)).version,1);
 await home.trash(id);await away.edit(id,1,bar('hn','g4:1'),{by:'あなた',summary:'直した',user:true});await settle();
 const [p]=await away.list();assert.notEqual(p.piece,id);assert.equal(notesOf(await head(home,p.piece),'hn'),'67');assert.equal((await home.list()).length,1);
});
test('an unreadable or empty folder at the host removes nothing',async t=>{
 const {home,away,down}=two(t);await home.create(pieceFrom(text),{by:'あなた',summary:'作る'});await down();rmSync(home.home,{recursive:true,force:true});await down();assert.equal((await away.list()).length,1);
});
test('a folder copied by hand is recognised; another piece under the same id is kept apart',async t=>{
 const {home,away,settle}=two(t),{id}=await home.create(pieceFrom(text),{by:'あなた',summary:'作る'});await home.edit(id,1,bar('hn','e4:1'),{by:'あなた',summary:'2',user:true});
 cpSync(home.dir(id),away.dir(id),{recursive:true});await settle();assert.equal((await away.list()).length,1);assert.equal((await away.meta(id)).version,2);assert.equal((await home.meta(id)).versions.length,2);
 const b=two(t),x=await b.home.create(pieceFrom(text),{by:'あなた',summary:'作る'});cpSync(b.home.dir(x.id),b.away.dir(x.id),{recursive:true});
 await b.away.edit(x.id,1,bar('hn','g4:1'),{by:'あなた',summary:'別物',user:true});await b.settle();assert.equal((await b.home.list()).length,2,'どちらも残る');assert.equal((await b.away.list()).length,2);
});
test('an older 奏 may look but not save, and the host says when it is the older one',async t=>{
 const {home,away,H,A,down}=two(t),{id}=await home.create(pieceFrom(text),{by:'あなた',summary:'作る'});const [h]=await H.heads();
 await A.arrive({head:{...h.head,format:FORMAT+1},sum:h.sum,...await H.version(id,1)});assert.equal((await away.list())[0].pair.closed,true);await assert.rejects(away.edit(id,1,bar('hn','g4:1'),{by:'あなた',user:true}),/更新/);
 await A.arrive({head:h.head,sum:h.sum,...await H.version(id,1)});await away.edit(id,1,bar('hn','g4:1'),{by:'あなた',user:true,summary:''});const [o]=await A.outgoing(),said=await H.take(o.id,{...o.body,format:FORMAT+1});
 assert.equal(said.state,'old');await A.answer(o.id,said);assert.equal((await away.list())[0].pair.hostOld,true);assert.equal((await away.list())[0].pair.own,1,'失わない');assert.equal((await A.outgoing()).length,0,'すぐには送り直さない');void down;
});
test('what is known of a piece travels beside the music, place by place, and makes no version',async t=>{
 const {home,away,H,A,up,down,settle}=two(t),{id}=await home.create(pieceFrom(text),{by:'あなた',summary:'作る'}),view=async s=>aboutView((await s.meta(id)).about);await home.about(id,a=>userWrites(a,{composer:'架空'}));await down();assert.equal((await view(away)).values.composer,'架空');
 await away.about(id,a=>aiWrites(userWrites(a,{memo:'外で書いた'}),{fields:{band:'弦楽'},tags:['静か'],cover:'<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#123"/></svg>'},'Claude').about);await home.about(id,a=>userWrites(a,{event:'家で書いた'}));
 assert.deepEqual(await up(true),['done'],'返事が届かない');await settle();for(const s of [home,away]){const v=await view(s);assert.deepEqual(v.values,{composer:'架空',memo:'外で書いた',band:'弦楽',event:'家で書いた'});assert.equal(v.use,'ai');assert.deepEqual(v.tags.map(t=>t.name),['静か'])}
 assert.equal((await home.meta(id)).versions.length,1);assert.deepEqual(await up(),[],'いつまでも送らない');const [h]=await H.heads();assert.equal((await A.seen())[id],h.sum);
 // 外で作った曲は、情報も一緒に届く
 const own=await away.create(pieceFrom(text.replace('合成','外の曲')),{by:'あなた',summary:'外で'});await away.about(own.id,a=>userWrites(a,{level:4}));await settle();assert.equal(aboutView((await home.meta(own.id)).about).values.level,4);
});
test('an older 奏 on either side loses nothing that was written, and catches up later',async t=>{
 const {home,away,H,A,settle}=two(t),{id}=await home.create(pieceFrom(text),{by:'あなた',summary:'作る'}),view=async s=>aboutView((await s.meta(id)).about).values;
 // 古いホスト：情報を知らず、渡しても捨てる
 const old=async()=>{for(let i=0;i<4;i++){for(const o of await A.outgoing())await A.answer(o.id,o.body.do==='about'?{state:'done'}:await H.take(o.id,(({about,...b})=>b)(o.body)));const [h]=await H.heads(),{about,aboutKnown,...bare}=h.head;await A.arrive({head:bare,sum:'x'+i+h.sum,...await H.version(id,h.version)})}};
 await old();await away.about(id,a=>userWrites(a,{composer:'外で書いた'}));await away.edit(id,1,bar('hn','e4:1'),{by:'あなた',user:true,summary:''});await old();assert.deepEqual(await view(away),{composer:'外で書いた'});assert.deepEqual(await view(home),{});assert.equal(notesOf(await head(home,id),'hn'),'64','音楽は届く');assert.deepEqual(await A.outgoing(),[],'送り続けない');
 // ホストが新しくなると、書いてあった分も届く
 await settle();assert.deepEqual(await view(home),{composer:'外で書いた'});
 // 古い持ち出し用 PC が知らない項目を受け取っても、曲はそのまま使える
 const [h]=await H.heads();assert.equal(h.head.format,FORMAT);
});
test('the pictures reach the other PC, the PDF itself stays where it was put, and an older 奏 takes nothing away',async t=>{
 const {home,away,H,A,settle}=two(t),{id}=await home.create(pieceFrom(text),{by:'あなた',summary:'作る'}),url='data:image/jpeg;base64,/9j/4AAQ',bytes=Buffer.from('%PDF-1.4 合成'),view=async s=>aboutView((await s.meta(id)).about);
 await attachPdf(home,id,'架空.pdf',bytes,'user');await home.about(id,a=>putPicture(a,'page',url));await settle();assert.equal((await view(away)).use,'pdf');assert.equal((await away.meta(id)).about.page[0],url);assert.deepEqual(await readPdf(home,id),bytes);await assert.rejects(readPdf(away,id),/入れた PC/);
 assert.ok(!JSON.stringify((await H.heads())[0]).includes('%PDF'),'本体は渡らない');await away.about(id,a=>putPicture(a,'own',url));await settle();for(const s of [home,away])assert.equal((await view(s)).use,'own');
 // 0.28 の奏は、知らない項目を捨てて返す
 const [h]=await H.heads(),{own,page,pdf,...rest}=h.head.about;void own;void page;void pdf;await A.arrive({head:{...h.head,about:{...rest,use:null}},sum:'old',...await H.version(id,1)});assert.equal((await view(away)).use,'own');await settle();assert.equal((await view(home)).use,'own');assert.deepEqual(await A.outgoing(),[]);
});
