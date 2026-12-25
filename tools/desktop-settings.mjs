import {join,isAbsolute} from 'node:path';
import {existsSync,readFileSync} from 'node:fs';
import {homedir} from 'node:os';

// A previous launcher is data only. Do not execute it, expand variables or read DEVICES.
export function legacyCloud(text){
 const match=/^\s*@?set\s+"?KANADE_CLOUD=(https:\/\/[a-z0-9.-]+(?::\d+)?\/?)"?[ \t]*\r?$/im.exec(text);
 if(!match)return '';
 try{return new URL(match[1]).origin}catch{return ''}
}
export function runtimePath(env){
 if(env.KANADE_RUNTIME!==undefined)return env.KANADE_RUNTIME;
 if(env.QWEN_RUNTIME_CONFIG)return env.QWEN_RUNTIME_CONFIG;
 if(env.QWEN_CONSOLE_HOME&&isAbsolute(env.QWEN_CONSOLE_HOME))return join(env.QWEN_CONSOLE_HOME,'qwen-runtime.toml');
 if(env.LLAMA_CACHE&&isAbsolute(env.LLAMA_CACHE))return join(env.LLAMA_CACHE,'..','console','qwen-runtime.toml');
 return '';
}
export function configure(env=process.env,home=homedir()){
 if(env.KANADE_TEST_PORT){env.KANADE_QWEN='off';return}
 const runtime=runtimePath(env);
 if(runtime&&existsSync(runtime))env.KANADE_RUNTIME=runtime;
 if(env.KANADE_DESKTOP!=='1')return;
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
 const qwen=env.KANADE_QWEN==='off'?'停止中':!env.KANADE_RUNTIME||!existsSync(env.KANADE_RUNTIME)?'設定未検出':
   (env.KANADE_QWEN||'auto')==='auto'&&existsSync(env.KANADE_QWEN_POLICY||join(env.KANADE_RUNTIME,'..','policy.toml'))?'自動起動設定あり':'手動起動';
 return {origin,qwen,windows:env.KANADE_DESKTOP==='1',python:!!env.KANADE_PYTHON&&existsSync(env.KANADE_PYTHON),muse:existsSync(muse),packaged:env.KANADE_PACKAGED==='1',certificates:env.NODE_USE_SYSTEM_CA==='1'};
}
/** Why the cloud was not reached, as a word the page has a sentence for. */
export function unreached(e){
 const code=String(e?.cause?.code??e?.code??'');
 if(/CERT|SELF_SIGNED|UNABLE_TO_(?:GET|VERIFY)|^ERR_TLS/.test(code))return 'NET_CERT';
 if(/^(?:ENOTFOUND|EAI_AGAIN)$/.test(code))return 'NET_NAME';
 if(e?.name==='TimeoutError'||/TIMEOUT|ETIMEDOUT/.test(code))return 'NET_SLOW';
 return 'NET_DOWN';
}
