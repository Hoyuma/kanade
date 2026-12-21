// Exercise the real XML DOM used by the editor. No Playwright, MuseScore,
// production server, or copy of the user's browser profile is involved.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {existsSync} from 'node:fs';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const browser=process.env.KANADE_TEST_BROWSER||[
 ...[process.env['ProgramFiles(x86)'],process.env.ProgramFiles].filter(Boolean).flatMap(root=>[
   join(root,'Microsoft','Edge','Application','msedge.exe'),
   join(root,'Google','Chrome','Application','chrome.exe')]),
 '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
 '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
 '/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'
].find(existsSync);
test('MusicXML import → real DOM → storage → guarded export and return',
 {skip:!browser&&'Set KANADE_TEST_BROWSER to a Chromium executable'},async t=>{
 const profile=await mkdtemp(join(tmpdir(),'kanade-xml-'));
 const page='<!doctype html><meta charset=utf-8><body>waiting<script type=module src="/fixture.mjs"></script>';
 const server=createServer(async(req,res)=>{
   const path=req.url;
   if(path==='/'){
     res.setHeader('Content-Type','text/html');
     return res.end(page);
   }
   if(/^\/[a-z-]+\.mjs$/.test(path)){
     const file=path==='/fixture.mjs'?'./browser/musicxml.mjs':'../app'+path;
     try{
       const source=await readFile(new URL(file,import.meta.url));
       res.setHeader('Content-Type','text/javascript');
       return res.end(source);
     }catch{}
   }
   res.writeHead(404).end();
 });
 t.after(async()=>{
   server.close();
   server.closeAllConnections();
   await rm(profile,{recursive:true,force:true,maxRetries:6,retryDelay:200});
 });
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 const {stdout}=await promisify(execFile)(browser,[
   '--headless','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking',
   '--user-data-dir='+profile,'--dump-dom','--virtual-time-budget=6000',
   'http://127.0.0.1:'+server.address().port+'/'
 ],{timeout:30000,windowsHide:true,maxBuffer:1024*1024});
 assert.match(stdout,/<body>MusicXML OK<\/body>/);
});
