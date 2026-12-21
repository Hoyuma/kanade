// Exercise the real XML DOM used by the editor. No Playwright, MuseScore,
// production server, or copy of the user's browser profile is involved.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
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

async function stopBrowser(profile,child){
 // Edge can relaunch itself and exit its launcher before the page loads.
 // Address only the instance owning this test's private user-data-dir.
 try{
   const [port,path]=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).trim().split(/\r?\n/);
   assert.match(port,/^\d+$/);
   assert.match(path,/^\/devtools\/browser\/[a-z0-9-]+$/i);
   const socket=new WebSocket('ws://127.0.0.1:'+port+path);
   try{
     await once(socket,'open',{signal:AbortSignal.timeout(3000)});
     socket.send(JSON.stringify({id:1,method:'Browser.close'}));
     await once(socket,'close',{signal:AbortSignal.timeout(3000)});
   }finally{socket.close()}
 }catch(e){if(e.code!=='ENOENT')throw e}
 finally{
   if(child?.pid&&child.exitCode===null&&child.signalCode===null){
     const closed=once(child,'close');
     await Promise.race([closed,delay(1500,null,{ref:false})]);
     if(child.exitCode===null&&child.signalCode===null){child.kill();await closed}
   }
 }
}

test('MusicXML import → real DOM → storage → guarded export and return',
 {skip:!browser&&'Set KANADE_TEST_BROWSER to a Chromium executable'},async t=>{
 const profile=await mkdtemp(join(tmpdir(),'kanade-xml-'));
 let child,launchError,result;
 const page=`<!doctype html><meta charset=utf-8><body>waiting<script type=module>
   try{await import('/fixture.mjs')}catch(error){document.body.textContent=error.message}
   await fetch('/result',{method:'POST',body:document.body.textContent.slice(0,4096)});
 </script>`;
 const server=createServer(async(req,res)=>{
   const path=req.url;
   if(path==='/result'&&req.method==='POST'){
     let text='';
     req.setEncoding('utf8');
     for await(const chunk of req)text=(text+chunk).slice(0,4096);
     result=text;
     return res.end();
   }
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
   try{await stopBrowser(profile,child)}
   finally{
     server.close();
     server.closeAllConnections();
     await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:150});
   }
 });
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 child=spawn(browser,[
   '--headless','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking',
   '--user-data-dir='+profile,'--remote-debugging-address=127.0.0.1','--remote-debugging-port=0',
   'http://127.0.0.1:'+server.address().port+'/'
 ],{windowsHide:true,stdio:'ignore'});
 child.once('error',e=>{launchError=e});
 const deadline=Date.now()+30000;
 while(result===undefined){
   if(launchError)throw launchError;
   if(Date.now()>deadline)assert.fail('No MusicXML test response within 30 s. Check the headless browser and loopback access. Launcher exit: '+child.exitCode);
   await delay(50);
 }
 assert.equal(result,'MusicXML OK',result||'The browser returned an empty MusicXML test result');
});
