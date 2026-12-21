import {isMusic,asset,chunkSize,hex,identify,kinds,same} from './asset.mjs';
import {digest,uid} from './document.mjs';

export const desktop=()=>location.origin==='http://127.0.0.1:5178';
export async function original(x,file){
 const kind=await identify(file);
 const xml=isMusic(kind);
 const hash=await digest(file);
 if(!xml&&hash!==x.sourceHash)throw Error('原譜が一致しません');
 return asset({song:x.id,version:xml?uid('xml'):x.sourceId,title:x.title,part:x.part,kind,size:file.size,hash});
}
export function label(m){
 if(!m)return '端末限定';
 const pc=m.pc||m.saved;
 if(m.accepted){
   const state=pc?'原本 PC 保存済み':'クラウド受付済み・PC 未反映';
   return state+(m.allowed?'':'・同期解除');
 }
 const local=pc?'原本 PC 保存済み':desktop()?'PC 保存待ち':'端末に保存';
 return local+(m.allowed?'・送信待ち':'・限定');
}
export async function post(path,body,headers={}){
 const res=await fetch(path,{method:'POST',body,headers:{'X-Kanade':'1',...headers},redirect:'error',credentials:'omit',cache:'no-store'});
 if(!res.ok)throw Error(res.status===403?'本人確認・端末の許可を確認してください。':res.status===409?'版または転送内容が一致しません。':'接続先・容量を確認し、再試行してください。');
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

let token='';
function device(){
 let secret=localStorage.getItem('kanade-device');
 if(!secret){secret=hex(crypto.getRandomValues(new Uint8Array(32)));localStorage.setItem('kanade-device',secret)}
 return secret;
}
export const fingerprint=()=>digest(new Blob([device()]));
export const signedIn=()=>!!token;
export function logout(){token=''}
export async function login(email,password){
 const {apiKey}=await (await post('/api/config')).json();
 if(!apiKey)throw Error('Firebase 未設定です');
 const res=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(apiKey),{
   method:'POST',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',
   headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})
 });
 if(!res.ok)throw Error('ログインできませんでした');
 token=(await res.json()).idToken;
}
export async function cloud(path,body){
 if(!token)throw Error('ログインして再試行してください。');
 return post('/api/'+path,body,{Authorization:'Bearer '+token,'X-Device':device()});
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
