import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {pieceStore,pieceFrom} from '../tools/pieces.mjs';import {phone} from '../tools/compose-phone.mjs';
const {choose}=await import('../app/sound-send.mjs');
test('自動で送るのは、AI が完成の印を付けた版だけ',async()=>{
 const home=await mkdtemp(join(tmpdir(),'kanade-done-')),store=pieceStore(home),P=pieceFrom('title 合成\nkey C\npart slead\n@slead 1 c5:1'),ask=async()=>(await phone(store,'phones')).pieces[0];
 try{
   const {id}=await store.create(P,{by:'Claude',summary:'始め'});assert.equal(await ask(),undefined);
   const edit=async by=>(await store.edit(id,(await store.meta(id)).version,p=>{p.title+='.';return p},{by,summary:'変更'})).version;
   await edit('Claude');assert.equal(await ask(),undefined); // 途中の版
   await store.done(id,2,'Claude');let p=await ask();assert.equal(choose(p),2);assert.equal(choose(p,{auto:false}),null);
   await edit('あなた');p=await ask();assert.equal(p.version,3);assert.equal(choose(p),2); // 後の自分の編集は送らない
   assert.equal(choose(p,{force:id}),3);
   await phone(store,'phoneSet',id,{on:true});await phone(store,'phoneSent',id,{version:2,parcel:'s-1'});assert.equal(choose(await ask()),null); // 2度は送らない
   await store.done(id,3,'Claude');assert.equal(choose(await ask()),3);
   await phone(store,'phoneSet',id,{on:false,want:false});assert.equal(choose((await ask())??{}),null); // 連携をやめた曲
   await assert.rejects(store.done(id,9,'Claude'));
   const mine=await store.create(P,{by:'あなた',summary:'自分の曲'});await store.done(mine.id,1,'Claude');assert.equal(choose((await phone(store,'phones')).pieces.find(x=>x.piece===mine.id)),null); // 自分で作った曲は、連携してから
   await phone(store,'phoneSet',mine.id,{on:true});assert.equal(choose((await phone(store,'phones')).pieces.find(x=>x.piece===mine.id)),1);
 }finally{await rm(home,{recursive:true,force:true})}
});
