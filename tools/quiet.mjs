// 奏を画面なしで動かし、できた曲を送り終えたら閉じる。MCP の側と、奏のサーバーの側。
// The composing tools only write music down. Compressing it and handing it to the
// cloud is done by 奏 itself, which holds the login. So when 奏 is not open the tools
// start it without a window. It ends by itself, unless the user opens it meanwhile:
// from then on it is an ordinary 奏. One that was open before is never touched.
import {spawn} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {awayAt} from './role.mjs';
const here=dirname(fileURLToPath(import.meta.url));
// Beside the pieces and not under AppData, of which a store app sees its own copy.
const wish=home=>join(home,'quiet-start'),told=home=>join(home,'quiet-state.json');
const read=home=>{try{return JSON.parse(readFileSync(told(home),'utf8'))}catch{return null}};
const write=(home,x)=>{mkdirSync(home,{recursive:true});const f=told(home),t=f+'.'+process.pid;writeFileSync(t,JSON.stringify(x));renameSync(t,f)};
export const finals=['done','idle','login','error','taken'];
// ---- In the server of 奏
let quiet=process.env.KANADE_QUIET==='1',now={state:'starting',text:'奏を画面なしで起動しています'};
/** state from the page. After the last word the window ends, if it is still ours. */
export function quietApi(path,x,home,out=console.log){
 if(path==='/vault/quiet-state')return {quiet,...(quiet?now:{state:'open'})};
 if(path==='/vault/show'){
   if(quiet){quiet=false;write(home,{state:'taken',text:'利用者が奏を開いたので、そのまま開いておきます。続きは奏が送ります',at:Date.now()})}
   out('show');return {};
 }
 if(!quiet)return {go:false};
 now={state:finals.includes(x.state)?x.state:'working',text:String(x.text??'').slice(0,400),sent:(Array.isArray(x.sent)?x.sent:[]).slice(0,50).map(s=>({title:String(s.title).slice(0,120),version:+s.version||0})),at:Date.now()};
 write(home,now);if(finals.includes(now.state))setTimeout(()=>quiet&&out('quiet-done'),200);return {go:true};
}
// ---- In the composing tools
const port=()=>process.env.KANADE_APP_PORT||'5179';
async function running(){
 const origin='http://127.0.0.1:'+port();
 try{const r=await fetch(origin+'/vault/quiet-state',{method:'POST',headers:{origin,'x-kanade':'1'},body:'{}',signal:AbortSignal.timeout(2500)});return r.ok?await r.json():{state:'open',quiet:false}}catch{return null}
}
/** The app that these tools were installed with. */
export const appFile=()=>process.env.KANADE_APP||(l=>existsSync(l)?l:null)(join(here,'..','..','kanade-desktop.exe'));
function launch(file){
 // Started by the shell, so that it does not inherit the sandbox of the AI app.
 const c=process.env.KANADE_APP?spawn(file,[],{detached:true,stdio:'ignore'}):spawn(join(process.env.SystemRoot||'C:\\Windows','explorer.exe'),[file],{detached:true,stdio:'ignore'});
 c.on('error',()=>{});c.unref();
}
const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
/** Sees to it that what is finished gets on its way. seconds: how long to stay and watch. */
export async function sendOff(home,seconds=0,{start=launch,ask=running,file=appFile()}={}){
 if(awayAt(home))return {state:'travel',text:'持ち出し用の PC です。送るのはホストの奏です'};
 let r=await ask();
 if(r&&!r.quiet)return {state:'open',text:'奏が開いているので、その奏が送ります。奏は閉じません'};
 const begun=Date.now();
 if(!r){
   if(!file)return {state:'closed',text:'奏が閉じています。開くと送ります'};
   rmSync(told(home),{force:true});mkdirSync(home,{recursive:true});writeFileSync(wish(home),String(begun));start(file);
 }
 for(;;){
   const s=read(home);if(s&&s.at>=begun-(r?6e5:0)&&finals.includes(s.state))return s;
   if(Date.now()-begun>=seconds*1000)return s??{state:'starting',text:'奏を画面なしで起動しています'};
   await wait(700);r=await ask();
   if(r&&!r.quiet)return read(home)??{state:'open',text:'奏が開いています。その奏が送ります'};
   if(!r&&Date.now()-begun>40000&&!read(home))return {state:'error',text:'奏を起動できませんでした。奏を開くと送ります'};
 }
}
export const sendState=async home=>{const r=await running(),s=read(home);return r?.quiet?{state:r.state,text:r.text,sent:r.sent}:s??{state:r?'open':'closed',text:r?'奏が開いています':'奏は閉じています'}};
