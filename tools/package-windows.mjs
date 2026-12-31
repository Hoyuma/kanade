// Build only from tracked sources. Never copy a developer's dist, vault or settings.
import {execFileSync} from 'node:child_process';
import {copyFileSync,existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync,rmSync,statSync} from 'node:fs';
import {join,dirname,resolve,relative} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

assert(process.platform==='win32'&&process.arch==='x64','Windows x64 Node.js が必要です');
const config=JSON.parse(readFileSync('desktop/tauri.conf.json'));
assert.equal(config.version,JSON.parse(readFileSync('package.json')).version);
const root=resolve('desktop/runtime');
rmSync(root,{recursive:true,force:true});
mkdirSync(join(root,'tools'),{recursive:true});
const tracked=new Set(execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0'));
for(const file of readdirSync('app')){
 assert(tracked.has('app/'+file)&&statSync('app/'+file).isFile(),'未管理の app ファイルを除外してください');
}
process.env.KANADE_DIST=join(root,'app');
await import('./build.mjs');
for(const file of ['serve.mjs','vault.mjs','quiet.mjs','role.mjs','piece-pair.mjs','jobs.mjs','practice.mjs','history.mjs','muse.mjs','notebook.mjs','ai.mjs','ai-picture.mjs','ai-setup.mjs','mcp.mjs',
  'job_runner.py','yui.py','vision_session.py','qwen_demand.py','desktop-settings.mjs','updates.mjs','update-install.mjs']){
 assert(tracked.has('tools/'+file),file);
 copyFileSync('tools/'+file,join(root,'tools',file));
}
// The music engine and its MCP server. Recordings are never packaged.
for(const file of ['compose.mjs','compose-mcp.mjs','compose-guide.mjs','compose-picture.mjs','compose-sound.mjs','compose-api.mjs','compose-phone.mjs','paper.mjs','pieces.mjs','tag-names.mjs','piece-pdf.mjs','piece-print.mjs','piece-numbers.mjs','piece_numbers.py','piece-tags.mjs','piece_tags.py','my-sounds.mjs','sounds.mjs','sounds-prepare.mjs','flac.mjs','sound-files.mjs','studio.mjs','jobs-sound.mjs','taste.mjs']){
 assert(tracked.has('tools/'+file),file);
 copyFileSync('tools/'+file,join(root,'tools',file));
}
mkdirSync(join(root,'engine'));
for(const file of readdirSync('engine').filter(f=>/\.(mjs|wasm|json)$/.test(f))){
 assert(tracked.has('engine/'+file),file);
 copyFileSync('engine/'+file,join(root,'engine',file));
}
// The sound core as a program. Without it the packaged WebAssembly plays the same.
execFileSync('cargo',['build','--release','--locked','--bin','kanade-core'],{cwd:'core',stdio:'inherit'});
copyFileSync('core/target/release/kanade-core.exe',join(root,'kanade-core.exe'));
copyFileSync('package.json',join(root,'package.json'));
copyFileSync(process.execPath,join(root,'node.exe'));
const license=process.env.KANADE_NODE_LICENSE||join(dirname(process.execPath),'LICENSE');
if(!existsSync(license))throw Error('同じ Node.js の配布物の LICENSE を KANADE_NODE_LICENSE に指定してください。');
copyFileSync(license,join(root,'NODE-LICENSE.txt'));
// The updater and the installer check compare what was installed with this list.
const files=readdirSync(root,{recursive:true,withFileTypes:true}).filter(e=>e.isFile()).map(e=>relative(root,join(e.parentPath,e.name)).replaceAll('\\','/')).sort();
writeFileSync(join(root,'files.json'),JSON.stringify(Object.fromEntries(files.map(f=>[f,createHash('sha256').update(readFileSync(join(root,f))).digest('hex')])),null,1));
writeFileSync('desktop/release.json',JSON.stringify({bundle:{resources:['runtime/']}}));
console.log('奏 '+config.version+' • Windows x64 • Node.js '+process.version);
