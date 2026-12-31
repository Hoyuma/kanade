import {isMusic,asset,chunkSize,hex,identify,kinds,same} from './asset.mjs';
import {digest,uid} from './document.mjs';

export const desktop=()=>location.origin==='http://127.0.0.1:5178';
// The Windows app is not always where the originals live. Only the host vouches
// for what is saved and runs Yui; a PC taken along works like a phone there.
let pcRole=null;
export const roleOf=()=>pcRole;
export function setRole(role){pcRole=role}
export const host=()=>desktop()&&(pcRole===null||pcRole==='host');
export const travelling=()=>desktop()&&pcRole==='travel';
export async function readRole(change={}){
 const x=await (await post('/vault/role',JSON.stringify(change))).json();
 if(x.error&&Object.keys(change).length)throw Error(x.error);
 return x;
}
export async function original(x,file){
 const kind=await identify(file);
 const xml=isMusic(kind);
 const hash=await digest(file);
 if(!xml&&hash!==x.sourceHash)throw Error('原譜が一致しません');
 return asset({song:x.id,version:xml?uid('xml'):x.sourceId,title:x.title,part:x.part,kind,size:file.size,hash});
}
export function label(m){
 if(!m)return '端末限定';
 if(travelling())return (m.accepted?m.saved?'原本 ホストに保存済み':'クラウド受付済み・ホスト未反映':'この PC に保存')+(m.allowed?m.accepted?'':'・送信待ち':m.accepted?'・同期解除':'・限定');
 const pc=m.pc||m.saved;
 if(m.accepted){
   const state=pc?'原本 PC 保存済み':'クラウド受付済み・PC 未反映';
   return state+(m.allowed?'':'・同期解除');
 }
 const local=pc?'原本 PC 保存済み':desktop()?'PC 保存待ち':'端末に保存';
 return local+(m.allowed?'・送信待ち':'・限定');
}
const unreached={
 NO_CLOUD:'PC の接続先が未設定です。KANADE_CLOUD に奏の HTTPS URL を設定して再起動してください。',
 NET_CERT:'接続先の証明書を確かめられないため、つなぎませんでした。会社などの回線では、別の回線で試すか、管理者に確かめてください。',
 NET_NAME:'接続先が見つかりません。アドレスの打ち間違いと、ネットワークの接続を確かめてください。',
 NET_SLOW:'接続先から返事がありません。時間をおくか、別の回線で試してください。',
 NET_DOWN:'接続先につながりません。ネットワークの接続を確かめてください。会社などの回線では、止められていることがあります。'
};
export async function post(path,body,headers={},signal){
 const res=await fetch(path,{method:'POST',signal,body,headers:{'X-Kanade':'1',...headers},redirect:'error',credentials:'omit',cache:'no-store'});
 if(!res.ok){
   const revoked=res.status===403&&(await res.json().catch(()=>null))?.code==='DEVICE_REVOKED';
   if(res.status===422&&path==='/vault/muse'&&await res.text()==='MUSE_ROUTE')
     throw Object.assign(Error('MuseScore の演奏順が譜面と一致しません。移動標識を確認してください。'),{status:422});
   if(res.status===500&&path.startsWith('/vault/')&&await res.text()==='EDITION_DAMAGED')
     throw Object.assign(Error('PC の編集版が破損しているか、読み取れません。外部アプリを閉じて複製先を接続し、再試行してください。直らない場合は世代別バックアップを確認してください。'),{status:500});
   const net=res.status===503&&path.startsWith('/api/')&&(word=>Object.hasOwn(unreached,word)&&unreached[word])(await res.text());
   if(net)throw Object.assign(Error(net),{status:503});
   const messages={
     401:'本人確認が必要です。ログインを確認してください。',
     403:revoked?'この端末の登録は失効しました。':'この操作に必要な端末の許可を確認してください。',
     410:'クラウドから削除済みです。音楽棚の「整理」から新しい曲として戻せます。',
     409:'版または転送内容が一致しません。',
     425:'原本の受付が完了していません。原本を再送してから再試行してください。',
     507:'PC のバックアップ先の接続・空き容量を確認し、保存を再試行してください。'
   };
   const text=[409,429].includes(res.status)?await res.text().catch(()=>''):'';let why=null;try{why=JSON.parse(text)}catch{}
   throw Object.assign(Error(messages[res.status]||(path.startsWith('/api/')&&res.status>=500?'クラウドが応答できません。時間をおいて再試行してください。':'接続先・容量を確認し、再試行してください。（'+res.status+'）')),{status:res.status,revoked,...(why?.code?{code:why.code,host:why.host,until:why.until}:{}),...(res.status===429&&/^\s*(<|error code)/i.test(text)?{plain:true}:{})});
 }
 return res;
}
export async function savePC(m,file){
 if(!file||file.size!==m.size)throw Error('端末に原本がありません。再取得してください。');
 if(!desktop())throw Error('PC の通常版で開いてください');
 const json=new TextEncoder().encode(JSON.stringify(asset(m)));
 const length=new DataView(new ArrayBuffer(4));length.setUint32(0,json.length);
 const reply=await (await post('/vault/save',new Blob([length,json,file]))).json();
 if(!same(reply,m))throw Error('PC の保存確認に失敗しました');
}
export const localList=async()=> (await post('/vault/list')).json();

// Keep only a sealed refresh credential in the opted-in device profile.
import * as memory from './remember.mjs';
let profile;
const logins=new Set();
export function onLogin(fn){logins.add(fn);return ()=>logins.delete(fn)}
const loggedIn=()=>{for(const fn of logins)fn()};
async function persist(current){
 if(!current.remember||!profile)return;
 const {db,origin}=profile;
 const row=await memory.seal(current.refreshToken,origin,await fingerprint());
 if(session!==current)throw expired();
 await memory.save(db,row);
}
export async function windowsProfile(db,origin){
 if(desktop())return rememberProfile(db,origin);
}
export async function mobileProfile(db){
 if(!desktop()&&location.protocol==='https:')return rememberProfile(db,location.origin);
}
async function rememberProfile(db,origin){
 if(!db||!origin||session)return;
 const generation=attempt;
 if(!profile){
   const retry=()=>{
     if(!session&&generation===attempt&&!profile.busy){
       profile.busy=true;
       rememberProfile(db,origin).catch(()=>{}).finally(()=>profile.busy=false);
     }
   };
   profile={db,origin,busy:false,retry};
   addEventListener('online',retry);
   document.addEventListener('visibilitychange',()=>{if(!document.hidden)retry()});
 }
 const row=await memory.load(db);
 if(!row||generation!==attempt||session)return;
 profile.kept=true;
 const refreshToken=await memory.unseal(row,origin,await fingerprint());
 const {apiKey}=await (await post('/api/config')).json();
 if(generation!==attempt||!apiKey||session)return;
 const current={apiKey,refreshToken,until:0,remember:true};
 session=current;
 try{await refresh(current)}
 catch(e){if(session===current)session=undefined;throw e}
 if(session===current)loggedIn();
}
export const canRemember=()=>!!profile;
/** A kept login that could not be renewed yet, because nothing was in reach. */
export const loginWaits=()=>!session&&!!profile?.kept;
export const retryLogin=()=>{if(loginWaits())profile.retry()};
let session,attempt=0;
const listeners=new Set();
export function onLogout(fn){listeners.add(fn);return ()=>listeners.delete(fn)}
function device(){
 let secret=localStorage.getItem('kanade-device');
 if(!secret){secret=hex(crypto.getRandomValues(new Uint8Array(32)));localStorage.setItem('kanade-device',secret)}
 return secret;
}
export const fingerprint=()=>digest(new Blob([device()]));
/** A device that was cut off never comes back under its old key. */
export async function renewDevice(){
 logout();if(profile)await memory.forget(profile.db);localStorage.removeItem('kanade-device');
}
export const signedIn=()=>!!session;
export function logout(){
 attempt++;session=undefined;if(profile)profile.kept=false;
 if(profile)memory.forget(profile.db).catch(()=>alert('保存したログインの削除に失敗しました。再度ログアウトしてください。'));
 for(const notify of listeners)notify();
}
const expired=()=>Error('ログインして再試行してください。');
const expiry=seconds=>Date.now()+1000*(Math.min(3600,Number(seconds)||3600)-60);
export async function login(email,password,remember=false){
 logout();
 const generation=attempt;
 const {apiKey}=await (await post('/api/config')).json();
 if(!apiKey)throw Error('Firebase 未設定です');
 const res=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(apiKey),{
   method:'POST',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',
   headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})
 });
 if(!res.ok)throw Error('ログインできませんでした');
 const {idToken,refreshToken,expiresIn}=await res.json();
 if(attempt!==generation||!idToken)throw expired();
 const current=session={apiKey,idToken,refreshToken,until:expiry(expiresIn),remember:!!(profile&&remember)};
 try{await persist(current)}catch{if(session===current)logout();throw Error('ログインを保持できません。チェックを外して再試行してください。')}
 if(session!==current)throw expired();
 loggedIn();
}
async function renew(current){
 if(!current.refreshToken){logout();throw expired()}
 const res=await fetch('https://securetoken.googleapis.com/v1/token?key='+encodeURIComponent(current.apiKey),{
   method:'POST',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',
   body:new URLSearchParams({grant_type:'refresh_token',refresh_token:current.refreshToken})
 });
 if(!res.ok){
   const reason=(await res.json().catch(()=>null))?.error?.message;
   if(session===current&&['TOKEN_EXPIRED','USER_DISABLED','USER_NOT_FOUND','INVALID_REFRESH_TOKEN','INVALID_GRANT'].includes(reason))logout();
   throw signedIn()?Error('認証の更新を再試行してください。'):expired();
 }
 const {id_token,refresh_token,expires_in}=await res.json();
 if(session!==current||!id_token||!refresh_token)throw expired();
 Object.assign(current,{idToken:id_token,refreshToken:refresh_token,until:expiry(expires_in)});
 await persist(current);
}
async function refresh(current){
 current.refreshing??=renew(current).finally(()=>{delete current.refreshing});
 await current.refreshing;
 if(current!==session)throw expired();
}
/** Until when the cloud is left alone because the free allowance of the day is gone. */
export const rest={until:0};
const spent=()=>Object.assign(Error('クラウドの今日の無料枠を使い切りました。'+new Date(rest.until).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+' ごろに自動で再開します。この端末の保存は続きます。'),{status:429,quota:true});
export async function cloud(path,body,signal){
 const current=session;
 if(!current)throw expired();
 if(Date.now()<rest.until)throw spent();
 if(Date.now()>=current.until)await refresh(current);
 for(let attempt=0;attempt<=1;attempt++){
   if(session!==current)throw expired();
   const token=current.idToken;
   try{
     const response=await post('/api/'+path,body,{Authorization:'Bearer '+token,'X-Device':device()},signal);
     if(current!==session)throw expired();
     return response;
   }catch(error){
     if(session!==current)throw expired();
     if(error.revoked)logout();
     // Its own answer names the hour. One from in front of it is tried again a little later.
     if(error.status===429&&(error.code==='QUOTA'||error.plain)){rest.until=error.until>Date.now()?Math.min(error.until,Date.now()+86400000)+60000:Date.now()+900000;throw spent()}
     if(error.status!==401||attempt)throw error;
     // Another request may have refreshed the same session in the meantime.
     if(current.idToken===token)await refresh(current);
   }
 }
}
export const cloudList=async()=> (await cloud('list')).json();
export async function acknowledge(m,send=cloud){
 if(!m.pc||!m.accepted||!m.allowed)throw Error('この版を PC に保存してから確認してください。');
 const reply=await (await send('ack/'+m.version,m.hash)).json();
 if(!same(reply,m)||reply.saved!==true)throw Error('保存確認を再試行してください。');
 return reply;
}
export async function upload(input,file,permitted,send=cloud){
 const m=asset(input);
 const request=async(path,body)=>{
   if(!await permitted(m))throw Error('同期の許可がありません。');
   return (await send(path,body)).json();
 };
 if(!await permitted(m))throw Error('同期の許可がありません。');
 if(file?.size!==m.size||await digest(file)!==m.hash)throw Error('原本が一致しません。');
 const chunks=[];
 for(let i=0;i<m.size;i+=chunkSize)chunks.push(await digest(file.slice(i,i+chunkSize)));
 const {received,accepted}=await request('begin/'+m.version,JSON.stringify({...m,chunks}));
 if(!accepted){
   for(let i=0;i<chunks.length;i++){
     if(!received.includes(i))await request('part/'+m.version+'/'+i,file.slice(i*chunkSize,(i+1)*chunkSize));
   }
 }
 const reply=await request('finish/'+m.version);
 if(!same(reply,m))throw Error('受付版が一致しません。');
 return reply;
}
export async function retrieve(input,fromPC=false,send=cloud){
 const m=asset(input),parts=[];
 if(fromPC)parts.push(await (await post('/vault/read',JSON.stringify(m))).blob());
 else for(let i=0;i<Math.ceil(m.size/chunkSize);i++)parts.push(await (await send('get/'+m.version+'/'+i)).blob());
 const file=new File(parts,'original.'+m.kind,{type:kinds[m.kind]});
 if(file.size!==m.size||await digest(file)!==m.hash||await identify(file)!==m.kind)throw Error('取得した原本が一致しません。');
 return file;
}
