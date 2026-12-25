import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {spawnSync} from 'node:child_process';
const text=s=>'title 合成\nsound '+s+'\nkey C\ntempo 1 120\npart slead\npart spad\npart sbass\n@slead 1 {f} c5:4 e5 g5 e5 | c5:1\n@spad 1 {mp} [c4 e4 g4]:1 | [c4 f4 a4]:1\n@sbass 1 {mf} c2:2 g2 | c2:1';
const pcm=b=>new Int16Array(b.buffer.slice(b.byteOffset+44)),rms=x=>Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length);
for(const version of [1,2])test('選んだパートとほか全部を足すと、仕上げの音になる（sound '+version+'）',async t=>{
 const home=await mkdtemp(join(tmpdir(),'kanade-split-'));t.after(()=>rm(home,{recursive:true,force:true}));
 const src=`const {pieceStore,pieceFrom}=await import('./tools/pieces.mjs'),{sound,split,splitFile,soundFile}=await import('./tools/compose-sound.mjs'),s=pieceStore(),m=await s.create(pieceFrom(process.argv[1]),{by:'t',summary:'t'});await sound(s,m.id,1);await split(s,m.id,1,['slead']);let bad='';try{await split(s,m.id,1,['nobody'])}catch(e){bad=e.message}console.log(JSON.stringify([soundFile(s,m.id,1).wav,splitFile(s,m.id,1,['slead'],0),splitFile(s,m.id,1,['slead'],1),bad]))`;
 const r=spawnSync(process.execPath,['--input-type=module','-e',src,text(version)],{encoding:'utf8',env:{...process.env,KANADE_COMPOSE:join(home,'p'),KANADE_SOUNDS:join(home,'s')}});assert.equal(r.status,0,r.stderr);
 const [whole,rest,part,bad]=JSON.parse(r.stdout),w=pcm(await readFile(whole)),a=pcm(await readFile(rest)),b=pcm(await readFile(part)),n=a.length;assert.equal(w.length,n*2);assert.equal(b.length,n);assert.match(bad,/3つまで/);
 const full=Float64Array.from({length:n},(_,i)=>(w[i*2]+w[i*2+1])/2),wrong=Float64Array.from({length:n},(_,i)=>full[i]-a[i]-b[i]);
 assert.ok(rms(b)>100&&rms(a)>100);assert.ok(20*Math.log10(rms(wrong)/rms(full))<-20,'差 '+(20*Math.log10(rms(wrong)/rms(full))).toFixed(1)+'dB');
});
