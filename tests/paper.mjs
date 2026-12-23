import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';
import {Q,format,layersOf} from '../engine/notation.mjs';
import {accept,transform} from '../engine/piece.mjs';
import {beamGroups,keyFor,pageNote,pitchOption,readingOf,slursOf,stavesOf,values,writtenKey} from '../engine/notate.mjs';
import {musicxml} from '../engine/musicxml.mjs';
import {pieceFrom} from '../tools/pieces.mjs';
import {pagePng,paperFonts,pdfOf,sheets} from '../tools/paper.mjs';
import {band} from './band.mjs';
const sample=name=>pieceFrom(readFileSync(new URL('../engine/pieces/'+name+'.txt',import.meta.url),'utf8')),names=['dawn-fleet','neon-rain','afternoon-highway'],march=pieceFrom(band());
const browser=process.env.KANADE_TEST_BROWSER||[...[process.env['ProgramFiles(x86)'],process.env.ProgramFiles].filter(Boolean).flatMap(r=>[join(r,'Microsoft','Edge','Application','msedge.exe'),join(r,'Google','Chrome','Application','chrome.exe')]),'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);

test('MusicXML read back by the app sounds exactly like the piece',{skip:!browser&&'Set KANADE_TEST_BROWSER to a Chromium executable'},async t=>{
 const pieces=[...names.map(n=>[n,sample(n)]),['march',march]],scores=[...pieces.map(([name,p])=>({name,xml:musicxml(p)})),{name:'march concert',xml:musicxml(march,{pitch:'concert'})}],results=[];let done;
 const profile=await mkdtemp(join(tmpdir(),'kanade-paper-')),server=createServer(async(q,res)=>{
   if(q.url==='/result'){let s='';for await(const c of q)s+=c;const r=JSON.parse(s);if(r==='done')done=true;else if(r.error)done=Error(r.error);else results.push(r);return res.end()}
   if(q.url==='/scores')return res.end(JSON.stringify(scores));
   if(q.url==='/'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><script type=module>try{await import("/fixture.mjs")}catch(e){await fetch("/result",{method:"POST",body:JSON.stringify({error:e.stack})})}</script>')}
   if(/^\/[a-z-]+\.mjs$/.test(q.url))try{const b=await readFile(new URL(q.url==='/fixture.mjs'?'./browser/paper.mjs':'../app'+q.url,import.meta.url));res.setHeader('Content-Type','text/javascript');return res.end(b)}catch{}
   res.writeHead(404).end();
 });server.listen(0,'127.0.0.1');await once(server,'listening');
 const child=spawn(browser,['--headless','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--user-data-dir='+profile,'--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','http://127.0.0.1:'+server.address().port+'/'],{windowsHide:true,stdio:'ignore'});
 t.after(async()=>{
   // Edge may hand over to another process: close the one that owns this profile.
   try{const [port,path]=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).trim().split(/\r?\n/),w=new WebSocket('ws://127.0.0.1:'+port+path);await once(w,'open',{signal:AbortSignal.timeout(3000)});w.send('{"id":1,"method":"Browser.close"}');await once(w,'close',{signal:AbortSignal.timeout(3000)})}catch{}
   if(child.exitCode===null)child.kill();server.close();server.closeAllConnections();await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:150}).catch(()=>{})});
 const end=Date.now()+90000;while(!done){if(Date.now()>end)assert.fail('ブラウザーから返事がありません');await delay(50)}if(done instanceof Error)throw done;
 const line=n=>[n[0],Math.round(n[1]*Q),Math.round(n[2]*Q),n[3]].join();
 for(const r of results){
   const p=pieces.find(([n])=>r.name.startsWith(n))[1],want=p.parts.flatMap((q,i)=>q.notes.map(n=>[i,n.at/Q,n.dur/Q,n.stroke??n.midi])).map(line).sort(),got=r.notes.map(line).sort();
   assert.deepEqual(r.wrong,[],r.name);assert.equal(got.length,want.length,r.name+' の音の数');assert.deepEqual(got,want,r.name);assert.ok(r.bars.every(b=>b===p.bars),r.name);
   if(process.env.KANADE_SHOW)console.log(r.name,want.length,r.lanes,r.readable.slice(0,5),r.readable.length);
 }
 assert.equal(results.length,scores.length);
});
