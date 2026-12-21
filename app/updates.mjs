import {desktop,post} from './sync.mjs';

let registration,available=false;
const status=()=>document.getElementById('offlineStatus');
const say=text=>{if(status())status().textContent=text};
function ready(reg){
 registration=reg;
 const watch=worker=>{
   if(!worker)return;
   worker.addEventListener('statechange',()=>{
     if(worker.state==='installed'&&navigator.serviceWorker.controller)waiting();
     if(worker.state==='redundant'&&!reg.waiting)say('更新を取得できません。通信と空き容量を確認してください。');
   });
 };
 watch(reg.installing);
 reg.addEventListener('updatefound',()=>watch(reg.installing));
 if(reg.waiting)waiting();
 document.addEventListener('visibilitychange',()=>{
   if(document.visibilityState==='visible'&&navigator.onLine)reg.update().catch(()=>{});
 });
}
function waiting(){
 available=true;say('更新を適用できます');
 const b=document.querySelector('.update-tools button');
 if(b)b.textContent='更新して再読み込み';
 if(!document.querySelector('.update-note')){
   const note=document.createElement('button');note.className='update-note';
   note.textContent='奏の更新があります ・ 棚で確認';
   note.onclick=()=>{note.remove();if(!document.querySelector('dialog[open],.record-bar'))document.querySelector('[data-do="recent"]')?.click()};
   document.body.append(note);setTimeout(()=>note.remove(),12000);
 }
}
export async function startOffline(){
 const badge=document.createElement('small');
 badge.id='offlineStatus';badge.hidden=true;document.body.append(badge);
 say('オフライン準備中');
 try{
   if(!isSecureContext)throw Error();
   const reg=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});
   ready(reg);
   await Promise.race([navigator.serviceWorker.ready,new Promise((_,fail)=>setTimeout(fail,60000))]);
   if(!available)say('オフライン用アプリを保存済み');
 }catch{say('オフライン未準備。HTTPS 接続と容量を確認してください')}
}
async function activate(reg){
 const worker=reg.waiting;
 if(!worker)throw Error('更新の状態が変わりました。もう一度確認してください。');
 await new Promise((resolve,reject)=>{
   const channel=new MessageChannel();
   const finish=error=>{
     clearTimeout(timer);channel.port1.close();
     navigator.serviceWorker.removeEventListener('controllerchange',changed);
     if(error)reject(Error(error));else resolve();
   };
   const changed=()=>finish();
   const timer=setTimeout(()=>finish('一度すべての奏を閉じて開き直してください。'),15000);
   channel.port1.onmessage=()=>finish('別のタブの奏を閉じてから再試行してください。');
   navigator.serviceWorker.addEventListener('controllerchange',changed);
   worker.postMessage({type:'apply-update'},[channel.port2]);
 });
 location.reload();
}
export function updateControls(parent,guard){
 const el=document.createElement('section');el.className='update-tools';
 const title=document.createElement('strong'),msg=document.createElement('small'),button=document.createElement('button');
 title.textContent='奏 '+document.querySelector('meta[name="kanade-version"]').content;
 msg.setAttribute('role','status');msg.textContent=status()?.textContent||'';
 button.textContent=available?'更新して再読み込み':'アップデートを確認';
 el.append(title,button,msg);parent.append(el);
 let wanted;
 button.onclick=async()=>{
   button.disabled=true;
   try{
     if(desktop()){
       const path=wanted?'/vault/update-download':'/vault/update-check';
       if(wanted&&!confirm('GitHub Releases から奏 '+wanted+' を取得して照合し、保存先を開きます。続けますか？'))return;
       msg.textContent=wanted?'ダウンロード・照合中…':'GitHub Releases を確認中…';
       const result=await (await post(path,wanted||'')).json();
       if(result.development){msg.textContent='開発版はソースから更新してください。';return}
       if(result.file){
         msg.textContent='SHA-256 照合済み。編集を保存し、受信・録音を終えて奏を閉じ、次のセットアップで上書き更新してください。未署名の試用版です。アンインストールは不要です。 '+result.path+'　SHA-256 '+result.hash;
         wanted=null;button.textContent='アップデートを確認';return;
       }
       wanted=result.available;
       msg.textContent=wanted?'Windows x64 ・ 試用版の更新があります。':'公開済みの Windows 版は最新です。';
       button.textContent=wanted?'奏 '+wanted+' をダウンロード':'アップデートを確認';
       return;
     }
     if(!registration)throw Error('オンラインで奏を開き直してください。');
     if(registration.waiting){
       if(!confirm('奏を更新して再読み込みします。再ログインが必要になることがあります。続けますか？'))return;
       await guard();
       if(!el.isConnected)return;
       msg.textContent='更新中…';await activate(registration);return;
     }
     msg.textContent='配信版を確認中…';
     await registration.update();
     if(registration.waiting)waiting();
     let message='配信版を確認できません。通信を確認してください。';
     if(!available&&!registration.installing){
       const response=await fetch('./version.json',{cache:'no-store',credentials:'omit'});
       const {version}=response.ok?await response.json():{};
       if(/^\d+\.\d+\.\d+$/.test(version)){
         message=version===document.querySelector('meta[name="kanade-version"]').content?
           '配信版は最新です。':'配信版は '+version+' です。開いている奏をすべて閉じてから、もう一度確認してください。';
       }
     }
     msg.textContent=available?'更新できます。':registration.installing?'更新を取得中です。準備ができるとボタンが変わります。':message;
   }catch(error){
     msg.textContent=desktop()?'配布情報の取得またはファイルの照合に失敗しました。通信を確認し、再度更新を確認してください。':
       error instanceof TypeError?'通信を確認し、もう一度お試しください。':error.message;
     if(desktop()){wanted=null;button.textContent='アップデートを確認'}
   }finally{button.disabled=false}
 };
}
