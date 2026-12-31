// MCP から画面なしで起動した奏が、送り終えたときだけ閉じること。
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
process.env.KANADE_QUIET='1';
const {quietApi,sendOff}=await import('../tools/quiet.mjs');
const room=async t=>{const d=await mkdtemp(join(tmpdir(),'kanade-quiet-'));t.after(()=>rm(d,{recursive:true,force:true}));return d};
test('奏 that is open is left alone, and a PC taken along sends nothing',async t=>{
 const home=await room(t);let started=0;const start=()=>started++;
 assert.equal((await sendOff(home,0,{start,file:'x',ask:async()=>({state:'open',quiet:false})})).state,'open');
 await writeFile(join(home,'travel.json'),'{}');assert.equal((await sendOff(home,0,{start,file:'x',ask:async()=>null})).state,'travel');assert.equal(started,0);
});
test('a closed 奏 is started once and watched to its last word',async t=>{
 const home=await room(t);let up=false,started=0;const start=()=>{started++;assert.ok(existsSync(join(home,'quiet-start')));up=true;setTimeout(()=>{writeFile(join(home,'quiet-state.json'),JSON.stringify({state:'done',text:'送り終えました',at:Date.now()}));up=false},300)},ask=async()=>up?{state:'working',quiet:true}:null;
 const r=await sendOff(home,20,{start,file:'x',ask});assert.equal(r.state,'done');assert.equal(started,1);
 assert.equal((await sendOff(home,0,{start,file:null,ask})).state,'closed','前の版の道具からは起動できない');
});
test('the last word ends it, unless the user has opened it meanwhile',async t=>{
 const home=await room(t),out=[],say=x=>out.push(x),state=async()=>JSON.parse(await readFile(join(home,'quiet-state.json'),'utf8')).state;
 assert.deepEqual(quietApi('/vault/quiet',{state:'working',text:'圧縮しています'},home,say),{go:true});assert.equal(await state(),'working');assert.deepEqual(out,[]);
 quietApi('/vault/quiet',{state:'done',text:'済み',sent:[{title:'合成',version:2}]},home,say);await new Promise(ok=>setTimeout(ok,300));assert.deepEqual(out,['quiet-done']);
 quietApi('/vault/quiet',{state:'done'},home,say);quietApi('/vault/show',{},home,say);await new Promise(ok=>setTimeout(ok,300));assert.deepEqual(out,['quiet-done','show'],'利用者が開いたら、終わっても閉じない');
 assert.deepEqual(quietApi('/vault/quiet',{state:'done'},home,say),{go:false});assert.equal(quietApi('/vault/quiet-state',{},home,say).quiet,false);assert.equal(await state(),'taken');
});
