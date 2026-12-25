// What this computer is: the host that keeps the originals, or one taken along.
// Kept beside the vault, never in it, so that a copied vault or a restored
// backup does not make a second host.
import {existsSync,mkdirSync,readFileSync,readdirSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {homedir} from 'node:os';
import {dirname,join} from 'node:path';
// Not under AppData: apps in the Windows store sandbox see a private copy of it.
export const pieceHome=(env=process.env)=>env.KANADE_COMPOSE||join(homedir(),'KanadeCompose');
// Claude and Codex start the composing tools by themselves, and may not see
// AppData. So a PC taken along also says so beside its pieces.
const sign=home=>join(home,'travel.json');
export const awayAt=home=>existsSync(sign(home));
function mark(role,env){
 const home=pieceHome(env);
 if(role==='travel'){if(!awayAt(home)){mkdirSync(home,{recursive:true,mode:0o700});writeFileSync(sign(home),'{}')}}
 else if(role==='host')rmSync(sign(home),{force:true});
}

const base=env=>join(env.LOCALAPPDATA||homedir(),'Kanade');
export const roleFile=(env=process.env)=>env.KANADE_TEST_PORT?join(env.KANADE_VAULT,'role.json'):join(base(env),'role.json');
const filled=(dir,test)=>{try{return readdirSync(dir).some(n=>test.test(n))}catch{return false}};
/** 奏 was already in use here, before there was a choice. */
export const usedBefore=(env=process.env)=>filled(env.KANADE_VAULT||join(base(env),'Vault'),/^(?:[0-9a-f]{64}|Editions)$/)||
 filled(pieceHome(env),/^p-[0-9a-f]{8}$/)||existsSync(join(base(env),'K02','Start-Kanade.cmd'));
export function cloudOrigin(value){
 let url;try{url=new URL(String(value).trim())}catch{throw Error('接続先は https:// で始まるアドレスを入れてください')}
 if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('接続先は https:// で始まり、後ろに何も付かないアドレスを入れてください');
 return url.origin;
}
function save(x,env){
 const file=roleFile(env),temp=file+'.'+process.pid;
 mkdirSync(dirname(file),{recursive:true});writeFileSync(temp,JSON.stringify(x,null,1),{mode:0o600});renameSync(temp,file);return x;
}
export function loadRole(env=process.env){
 let text;
 // A file that cannot be read is not the same as none: do not guess a new role.
 try{text=readFileSync(roleFile(env),'utf8')}catch(e){if(e.code!=='ENOENT')throw e}
 if(text!=null){
   const x=JSON.parse(text);
   if(!/^[0-9a-f]{64}$/.test(x.mark)||![null,'host','travel'].includes(x.role))throw Error('この PC の役割の記録を読めません');
   return x;
 }
 const known=env.KANADE_TEST_PORT?env.KANADE_ROLE_ASK!=='1':usedBefore(env);
 return save({mark:randomBytes(32).toString('hex'),role:known?'host':null,name:'',origin:''},env);
}
export function chooseRole({role,name,origin},env=process.env){
 const x=loadRole(env);
 if(role!==undefined){if(!['host','travel'].includes(role))throw Error('役割を選んでください');x.role=role}
 if(name!==undefined){const n=String(name).trim();if(!n||n.length>40||/[\x00-\x1f]/.test(n))throw Error('この PC の名前を40字以内で入れてください');x.name=n}
 if(origin!==undefined)x.origin=origin?cloudOrigin(origin):'';
 if(role!==undefined)mark(role,env);
 return save(x,env);
}
/** The address that was typed in on this PC. One set by hand in Windows goes first. */
export function useOrigin(env=process.env){
 if(env.KANADE_CLOUD!==undefined&&!env.KANADE_CLOUD_TYPED)return;
 try{const {origin}=loadRole(env);if(origin){env.KANADE_CLOUD=origin;env.KANADE_CLOUD_TYPED='1'}}catch{}
}
export const shown=({role,name,origin},env=process.env)=>({role,name,origin:env.KANADE_CLOUD||origin,fixed:env.KANADE_CLOUD!==undefined&&!env.KANADE_CLOUD_TYPED});
