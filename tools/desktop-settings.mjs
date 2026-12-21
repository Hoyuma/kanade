import {join} from 'node:path';
import {existsSync,readFileSync} from 'node:fs';
import {homedir} from 'node:os';

// A previous launcher is data only. Do not execute it, expand variables or read DEVICES.
export function legacyCloud(text){
 const match=/^\s*@?set\s+"?KANADE_CLOUD=(https:\/\/[a-z0-9.-]+(?::\d+)?\/?)"?[ \t]*\r?$/im.exec(text);
 if(!match)return '';
 try{return new URL(match[1]).origin}catch{return ''}
}
export function configure(env=process.env,home=homedir()){
 if(env.KANADE_DESKTOP!=='1'||env.KANADE_TEST_PORT)return;
 if(env.KANADE_CLOUD===undefined&&env.LOCALAPPDATA){
   try{
     const origin=legacyCloud(readFileSync(join(env.LOCALAPPDATA,'Kanade','K02','Start-Kanade.cmd'),'utf8'));
     if(origin)env.KANADE_CLOUD=origin;
   }catch{} // Local-only installation.
 }
 const python=join(home,'Documents','qwen-local-harness','.venv','Scripts','python.exe');
 if(!env.KANADE_PYTHON&&existsSync(python))env.KANADE_PYTHON=python;
}
export function diagnostics(env=process.env){
 let origin='';
 try{
   const url=new URL(env.KANADE_CLOUD);
   if(url.protocol==='https:'||env.KANADE_TEST_PORT&&url.hostname==='127.0.0.1')origin=url.origin;
 }catch{}
 const muse=env.KANADE_MUSESCORE||join(env.ProgramFiles||'C:\\Program Files','MuseScore 4','bin','MuseScore4.exe');
 return {origin,windows:env.KANADE_DESKTOP==='1',python:!!env.KANADE_PYTHON&&existsSync(env.KANADE_PYTHON),muse:existsSync(muse),packaged:env.KANADE_PACKAGED==='1'};
}
