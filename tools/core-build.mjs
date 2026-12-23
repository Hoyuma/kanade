// Builds the sound core. node tools/core-build.mjs [--program]
// The WebAssembly is kept in the repository, so a computer without Rust can
// still make sound; core.json says which source it came from, and a test
// refuses one that is out of date.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {copyFileSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
export const sourceOf=()=>{const h=createHash('sha256');for(const f of ['core/Cargo.toml',...readdirSync('core/src').sort().map(f=>'core/src/'+f)])h.update(f).update(readFileSync(f,'utf8').replace(/\r\n/g,'\n'));return h.digest('hex')};
if(process.argv[1]?.endsWith('core-build.mjs')){
 const cargo=(...a)=>execFileSync('cargo',['build','--release',...a],{cwd:'core',stdio:'inherit'});
 cargo('--bin','kanade-core');
 if(!process.argv.includes('--program')){
   cargo('--lib','--target','wasm32-unknown-unknown');copyFileSync('core/target/wasm32-unknown-unknown/release/kanade_core.wasm','engine/core.wasm');
   writeFileSync('engine/core.json',JSON.stringify({source:sourceOf(),sha256:createHash('sha256').update(readFileSync('engine/core.wasm')).digest('hex')})+'\n');
 }
}
