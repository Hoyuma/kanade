import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {existsSync,statSync} from 'node:fs';

// Keep the WebView build separate from a running browser server.
process.env.KANADE_DIST=resolve('desktop/target/client');
await import('./build.mjs');
const exe=resolve('desktop/target/debug/kanade-desktop.exe');
const sources=['Cargo.toml','Cargo.lock','build.rs','tauri.conf.json','src/main.rs'];
const built=existsSync(exe)&&sources.every(name=>statSync('desktop/'+name).mtimeMs<=statSync(exe).mtimeMs);
const child=built?spawn(exe,[],{stdio:'inherit'}):
  spawn('cargo',['run','--locked','--offline','--manifest-path','desktop/Cargo.toml'],{stdio:'inherit'});
child.on('error',()=>{console.error('既存の Rust と Tauri 2 の依存を確認してください。');process.exitCode=1});
child.on('exit',code=>{process.exitCode=code??1});
