// Adds one entry, "kanade" or "kanade-compose", to the settings of Claude Code and Codex. Nothing
// else in those files is changed, a copy is kept first, and no other file of
// theirs (sign-in data in particular) is opened.
import {readFile,writeFile,rename,rm,stat,mkdir,copyFile} from 'node:fs/promises';
import {join} from 'node:path';
import {homedir} from 'node:os';

const missing=e=>{if(e.code==='ENOENT')return null;throw e};
const pause=ms=>new Promise(ok=>setTimeout(ok,ms));
export const places=(env=process.env,home=homedir())=>({
 claude:env.CLAUDE_CONFIG_DIR?join(env.CLAUDE_CONFIG_DIR,'.claude.json'):join(home,'.claude.json'),
 codex:join(env.CODEX_HOME||join(home,'.codex'),'config.toml')
});
const same=(a,b)=>!!a&&a.command===b.command&&JSON.stringify(a.args)===JSON.stringify(b.args);

// ---- Codex: TOML, edited as text so that comments and order are kept -------
const header=/^\s*\[{1,2}\s*([^\]]+?)\s*\]{1,2}\s*(?:#.*)?$/;
const plain=name=>name.replace(/\s*\.\s*/g,'.').replace(/["']/g,'');
const ours=(name,id)=>name==='mcp_servers.'+id||name.startsWith('mcp_servers.'+id+'.');
/** Lines of our own tables, ignoring anything inside multi-line strings. */
function sections(text,id='kanade'){
 const lines=text.split('\n'),out=[];let open=null,mine=false,table='',other=false;
 for(const line of lines){
   const inside=open;
   for(const [q] of line.matchAll(/"""|'''/g))open=open?open===q?null:open:q;
   const head=inside?null:header.exec(line);
   if(head){table=plain(head[1]);mine=ours(table,id)}
   else if(!inside&&(table==='mcp_servers'&&new RegExp('^\\s*["\']?'+id+'["\']?\\s*[.=]').test(line)||table===''&&/^\s*mcp_servers\s*[.=]/.test(line)))other=true;
   out.push([line,mine]);
 }
 return {lines:out,other};
}
export function codexEntry({command,args,name='kanade'}){
 return ['[mcp_servers.'+name+']','command = '+JSON.stringify(command),'args = '+JSON.stringify(args),'startup_timeout_sec = 20','tool_timeout_sec = 120'];
}
export function readCodex(text,name){
 const own=sections(text,name).lines.filter(([,mine])=>mine).map(([l])=>l.trim());
 const value=key=>{const l=own.find(l=>l.startsWith(key+' ')||l.startsWith(key+'='));try{return l?JSON.parse(l.slice(l.indexOf('=')+1).trim()):undefined}catch{return null}};
 return own.length?{command:value('command'),args:value('args'),off:value('enabled')===false}:null;
}
export function editCodex(text,server){
 const eol=text.includes('\r\n')?'\r\n':'\n',{lines,other}=sections(text,server.name);
 if(other)throw Error('Codex の設定ファイルに別の書き方の MCP 設定があります。Codex の「Settings」→「MCP servers」から追加してください。');
 const rest=lines.filter(([,mine])=>!mine).map(([l])=>l.replace(/\r$/,'')).join('\n').replace(/\n*$/,'');
 return ((rest?rest+'\n\n':'')+codexEntry(server).join('\n')+'\n').replaceAll('\n',eol);
}
// ---- Claude Code: JSON, shared with the running app ------------------------
export function editClaude(text,{command,args,name='kanade'}){
 const data=text?.trim()?JSON.parse(text.replace(/^\uFEFF/,'')):{};
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Claude Code の設定ファイルを読めません。');
 data.mcpServers={...data.mcpServers,[name]:{type:'stdio',command,args,env:{}}};
 return JSON.stringify(data,null,2);
}
export async function setupState(server,where=places()){
 const claude=await readFile(where.claude,'utf8').catch(missing),codex=await readFile(where.codex,'utf8').catch(missing);
 let entry=null;try{entry=JSON.parse(claude??'{}').mcpServers?.[server.name??'kanade']??null}catch{}
 const state=(present,e)=>!present?'absent':!e?'none':!same(e,server)?'other':e.off?'off':'ready';
 return {claude:state(claude!=null,entry),codex:state(codex!=null,codex==null?null:readCodex(codex,server.name)),places:where};
}
async function lock(path,work){
 // The same lock folder Claude Code uses while it rewrites its settings.
 const dir=path+'.lock';
 for(let n=0;;n++)try{await mkdir(dir);break}catch(e){
   if(e.code!=='EEXIST')throw e;
   const s=await stat(dir).catch(missing);
   if(s&&Date.now()-s.mtimeMs>15000)await rm(dir,{recursive:true,force:true});
   else if(n>40)throw Error('Claude Code が設定を保存中です。少し待ってもう一度押してください。');
   else await pause(150);
 }
 try{return await work()}finally{await rm(dir,{recursive:true,force:true})}
}
async function rewrite(path,change){
 const before=await readFile(path,'utf8').catch(missing);
 const next=change(before??'');
 let backup=null;
 if(before===next)return {path,backup,changed:false};
 if(before!=null){
   backup=path+'.kanade-'+new Date().toISOString().replace(/\D/g,'').slice(0,14)+'.bak';
   await copyFile(path,backup);
 }
 if(await readFile(path,'utf8').catch(missing)!==before)throw Error('設定がほかのアプリで変わりました。もう一度押してください。');
 const temp=path+'.kanade-new';
 await writeFile(temp,next,{mode:0o600});
 try{for(let n=0;;n++)try{await rename(temp,path);break}catch(e){if(n>8||!['EPERM','EACCES','EBUSY'].includes(e.code))throw e;await pause(50)}}
 finally{await rm(temp,{force:true})}
 return {path,backup,changed:true};
}
export async function register(app,server,where=places()){
 if(app==='codex'){
   if(!await stat(join(where.codex,'..')).catch(missing))throw Error('Codex が見つかりません。Codex を一度起動してから、もう一度押してください。');
   return rewrite(where.codex,text=>same(readCodex(text,server.name),server)&&!readCodex(text,server.name).off?text:editCodex(text,server));
 }
 if(app==='claude'){
   if(!await stat(where.claude).catch(missing))throw Error('Claude Code の設定が見つかりません。Claude Code を一度起動してから、もう一度押してください。');
   return lock(where.claude,()=>rewrite(where.claude,text=>{
     let old=null;try{old=JSON.parse(text).mcpServers?.[server.name??'kanade']}catch{}
     return same(old,server)?text:editClaude(text,server);
   }));
 }
 throw Error('設定先を確認してください。');
}
