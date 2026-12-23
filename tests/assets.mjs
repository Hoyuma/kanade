// The repository tracks an allowlist. A file that only exists on one computer
// passes every local check and then goes missing from the published app.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readdirSync,readFileSync} from 'node:fs';

test('every shipped app file is tracked by Git',()=>{
 const tracked=new Set(execFileSync('git',['ls-files','-z','app'],{encoding:'utf8'}).split('\0').filter(Boolean).map(f=>f.slice(4)));
 assert.deepEqual(readdirSync('app').filter(f=>!tracked.has(f)),[]);
});
test('every file named by the page and its styles exists',()=>{
 const files=new Set(readdirSync('app')),missing=[];
 const need=(from,name)=>{if(!files.has(name))missing.push(from+' → '+name)};
 for(const m of readFileSync('app/index.html','utf8').matchAll(/(?:href|src)="\.\/([^"]+)"/g))need('index.html',m[1]);
 for(const css of [...files].filter(f=>f.endsWith('.css')))
   for(const m of readFileSync('app/'+css,'utf8').matchAll(/url\(["']?([^"')]+)/g))if(!m[1].startsWith('data:'))need(css,m[1].replace(/^\.\//,''));
 assert.deepEqual(missing,[]);
});
