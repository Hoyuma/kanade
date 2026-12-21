import {test} from 'node:test';
import assert from 'node:assert/strict';
import {legacyCloud,diagnostics} from '../tools/desktop-settings.mjs';
test('read only a literal HTTPS origin from K02, never a command',()=>{
 assert.equal(legacyCloud('@echo off\r\nset "KANADE_CLOUD=https://example.org/"\r\nstart node'),'https://example.org');
 for(const value of ['https://example.org/a','http://example.org','https://example.org & echo','%URL%','https://me@example.org']){
   assert.equal(legacyCloud('set "KANADE_CLOUD='+value+'"'),'');
 }
});
test('desktop diagnosis exposes neither credentials nor local paths',()=>{
 const result=diagnostics({KANADE_CLOUD:'https://admin:secret@example.org/private',KANADE_PYTHON:'private'});
 assert.equal(result.origin,'https://example.org');
 assert.doesNotMatch(JSON.stringify(result),/admin|secret|private/);
});
