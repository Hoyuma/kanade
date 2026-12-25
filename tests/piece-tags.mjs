// 結に渡す曲の情報と、曲のデータと食い違う候補を落とすこと。合成の曲だけを使い、結は動かさない。
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {factsOf,fits} from '../tools/piece-tags.mjs';
import {aiWrites,blankAbout,userWrites} from '../app/about.mjs';
import {parse} from '../engine/notation.mjs';
const piece=(key,meter)=>parse('title 合成\nkey '+key+'\nmeter 1 '+meter+'\ntempo 1 58\nsection 1-2 前奏\npart vln1\npart vc\npart tp\n@vln1 1 {p} c5:'+(meter==='3/4'?'2.':'1')+'\n@vc 1 {p} c3:'+(meter==='3/4'?'2.':'1'));
test('曲のデータで分かることは正しく渡し、メモは渡さない。食い違う候補は落とす',()=>{
 const p=piece('Cm','3/4'),q=piece('C','4/4'),f=factsOf(p,userWrites(blankAbout(),{event:'春の会',memo:'秘密のメモ'}));assert.equal(f.調,'C（短調）');assert.equal(f.拍子,'3/4');assert.equal(f.パートの数,2);assert.equal(f.初めの強さ,'弱い');assert.equal(f.演奏会,'春の会');assert.ok(!JSON.stringify(f).includes('秘密'));assert.match(factsOf(q).調,/長調/);
 for(const [t,a,b] of [['短調',true,false],['長調の曲',false,true],['3拍子',true,false],['３拍子',true,false],['4拍子',false,true],['静かな曲',true,true]])assert.deepEqual([fits(t,p),fits(t,q)],[a,b],t);
});
test('結の答えは、形の合うものだけを取る。今あるタグに無い名前は、新しい名前の所からだけ1つ',()=>{
 const run=t=>JSON.parse(execFileSync('python',['-X','utf8','-c','import sys,json;sys.path.insert(0,"tools");from piece_tags import read;print(json.dumps(read(sys.argv[1],["静か","合唱"])))',t],{encoding:'utf8'}));
 assert.deepEqual(run('```json\n{"tags":[{"name":"静か","why":"弱い"},{"name":"無い名前"},"合唱",{"name":"静か"},5],"new":[{"name":"祈り"},{"name":"二つ目"}]}\n```').map(t=>t.name),['静か','合唱','祈り']);for(const bad of ['','わかりません','{"tags":','[]'])assert.equal(run(bad),null);assert.deepEqual(run('{"tags":"x","new":{}}'),[]);assert.deepEqual(run('{"tags":[],"new":["'+'長'.repeat(31)+'"]}'),[]);
});
