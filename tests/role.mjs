import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chooseRole,cloudOrigin,loadRole,roleFile,useOrigin} from '../tools/role.mjs';
import {vault} from '../tools/vault.mjs';
function place(t){const dir=mkdtempSync(join(tmpdir(),'kanade-role-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));return {LOCALAPPDATA:dir,KANADE_COMPOSE:join(dir,'pieces')}}
test('a PC with scores or pieces from before stays the host; an empty one is asked',t=>{
 const empty=place(t);assert.equal(loadRole(empty).role,null);
 const scores=place(t);mkdirSync(join(scores.LOCALAPPDATA,'Kanade','Vault','a'.repeat(64)),{recursive:true});assert.equal(loadRole(scores).role,'host');
 const pieces=place(t);mkdirSync(join(pieces.KANADE_COMPOSE,'p-00000001'),{recursive:true});assert.equal(loadRole(pieces).role,'host');
 assert.equal(loadRole(pieces).mark,loadRole(pieces).mark,'印は変わらない');assert.notEqual(loadRole(pieces).mark,loadRole(scores).mark);
});
test('the mark lies outside the vault, so a copied vault is not a second host',async t=>{
 const env=place(t);loadRole(env);const root=join(env.LOCALAPPDATA,'Kanade','Vault');
 assert.ok(existsSync(roleFile(env)));assert.ok(!roleFile(env).startsWith(root));assert.deepEqual(await vault(root).list(),{versions:[],skipped:[]});
});
test('the choice, name and address are checked, and a damaged record is never replaced',t=>{
 const env=place(t),{mark}=loadRole(env);
 assert.deepEqual(chooseRole({role:'travel',name:' ノート ',origin:'https://kanade.example/'},env),{mark,role:'travel',name:'ノート',origin:'https://kanade.example'});
 for(const x of [{role:'pc'},{name:''},{name:'a'.repeat(41)},{origin:'http://kanade.example'},{origin:'https://me:pw@kanade.example'},{origin:'https://kanade.example/a'}])assert.throws(()=>chooseRole(x,env));
 assert.equal(cloudOrigin(' https://kanade.example '),'https://kanade.example');
 useOrigin(env);assert.equal(env.KANADE_CLOUD,'https://kanade.example');chooseRole({origin:'https://b.example'},env);useOrigin(env);assert.equal(env.KANADE_CLOUD,'https://b.example');
 const set={...env,KANADE_CLOUD:'https://by-hand.example'};delete set.KANADE_CLOUD_TYPED;useOrigin(set);assert.equal(set.KANADE_CLOUD,'https://by-hand.example','Windows の設定が先');
 writeFileSync(roleFile(env),'{broken');assert.throws(()=>loadRole(env));assert.equal(readFileSync(roleFile(env),'utf8'),'{broken');
});
