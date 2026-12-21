import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {latest,checkRelease} from '../tools/updates.mjs';

const payload='synthetic installer';
const sum=createHash('sha256').update(payload).digest('hex');
function release(v){
 const name='Kanade_'+v+'_x64-setup.exe';
 return {tag_name:'v'+v,prerelease:true,assets:['','.sha256'].map(s=>({
   name:name+s,state:'uploaded',size:payload.length,digest:'sha256:'+sum,
   browser_download_url:'https://github.com/Hoyuma/kanade/releases/download/v'+v+'/'+name+s
 }))};
}
test('Windows release selection includes published trials, not drafts, downgrades or third-party links',()=>{
 const fake=release('3.0.0');fake.assets[0].browser_download_url='https://example.org/';
 assert.equal(latest([fake,{...release('4.0.0'),draft:true},release('0.4.10'),release('0.4.9')],'0.4.1').v,'0.4.10');
 assert.equal(latest([release('0.4.1'),release('0.4.0')],'0.4.1'),undefined);
});
test('Windows requires exact version, asset size, SHA256 sidecar and release digest',async()=>{
 const v='0.4.2',row=release(v);
 const fixture=(bytes=payload,checksum=sum)=>async url=>{
   if(url.startsWith('https://api.github.com/'))return Response.json([row]);
   if(url.endsWith('.sha256'))return new Response(checksum+'  '+row.assets[0].name+'\r\n');
   return new Response(bytes);
 };
 const check=(...args)=>checkRelease('0.4.1',v,fixture(...args));
 assert.equal((await check()).data.toString(),payload);
 await assert.rejects(check('X'+payload.slice(1)));
 await assert.rejects(check(payload+'x'));
 await assert.rejects(check(payload,'a'.repeat(64)));
 await assert.rejects(checkRelease('0.4.1','0.4.3',fixture()));
 await assert.rejects(checkRelease('0.4.1',v,async()=>Response.redirect('https://example.org/')));
});
