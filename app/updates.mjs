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
// ---- Windows. One press goes from the download to the new version opening. ----
const ask=async(step,data='')=>(await post('/vault/update-'+step,data)).json();
const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
const mb=n=>Math.round(n/1e6);
/** Everything on the screen is on disk, or an error says what is not. */
async function saved(guard){
 await guard();
 const {inspect}=await import('./compose.mjs');
 for(let n=0;n<40;n++){const s=inspect();if(!s||!s.dirty&&!s.saving)return;await wait(250)}
 throw Error('作曲の編集をまだ保存できていません。作曲の画面で「保存済み」になってから、もう一度押してください。');
}
function windowsControls(el,button,msg,guard){
 let wanted=null,force=false,going=false;
 const bar=document.createElement('progress');bar.hidden=true;bar.setAttribute('aria-label','更新の進み具合');el.insertBefore(bar,msg);
 const label=()=>{button.textContent=!wanted?'アップデートを確認':force?'中断して奏 '+wanted+' に更新する':'奏 '+wanted+' に更新する'};
 const stop=text=>{going=force=false;bar.hidden=true;button.disabled=false;label();msg.textContent=text};
 const busy=work=>{stop('進行中のものがあります：'+work.join('、')+'。終わってから更新できます。今すぐ更新すると、ここで中断します。');force=true;label();watch()};
 // The wording goes back by itself when the work is over.
 async function watch(){
   while(el.isConnected&&force&&!going){
     await wait(3000);if(going||!force)return;
     const s=await ask('state').catch(()=>null);if(going||!s)continue;
     if(!s.working.length){stop('進行中のものが終わりました。更新できます。');return}
   }
 }
 async function follow(){
   going=true;button.disabled=true;let asked=false,lost=0;
   while(going){
     let s;
     // No answer after "closing" is what should happen: the window goes next.
     try{s=await ask('state');lost=0}catch{if(++lost<20){await wait(500);continue}return stop('奏の応答がありません。奏を閉じて開き直してください。')}
     if(!el.isConnected&&s.state!=='closing')return; // Left the settings: nothing closes by surprise.
     wanted=s.version??wanted;
     if(s.state==='failed'){if(s.last&&!s.last.ok)ask('seen').catch(()=>{});return stop(s.reason+' もう一度押すと、最初からやり直します。')}
     bar.hidden=false;
     if(s.state==='downloading'){if(s.size){bar.max=s.size;bar.value=s.done}else bar.removeAttribute('value');msg.textContent='ダウンロード中…'+(s.size?' '+mb(s.done)+' / '+mb(s.size)+' MB':'')}
     else{bar.removeAttribute('value');msg.textContent=s.state==='checking'?'公式の配布物と一致するか照合中…':s.state==='ready'?'編集を保存しています…':'奏を閉じて入れ替えます。終わると自動で開きます。'}
     if(s.state==='idle')return stop('更新を始められませんでした。もう一度押してください。');
     if(s.state==='ready'&&!asked){
       try{await saved(guard)}catch(e){return stop(e.message)}
       if(!el.isConnected)return;
       const next=await ask('apply',force?'!':'').catch(()=>null);
       if(next?.state==='ready'){if(next.working.length)return busy(next.working);asked=true}
     }
     await wait(300);
   }
 }
 async function check(){
   button.disabled=true;msg.textContent='GitHub Releases を確認中…';
   try{
     const r=await ask('check');
     if(r.development){stop('開発版はソースから更新してください。');return}
     wanted=r.available;
     stop(wanted?'押すと、ダウンロードと照合をして奏を閉じ、入れ替えて開き直します。':'公開済みの Windows 版は最新です。');
   }catch{wanted=null;stop('配布元を確認できませんでした。通信を確認して、もう一度押してください。今の版はそのまま使えます。')}
 }
 button.onclick=async()=>{
   if(!wanted)return check();
   button.disabled=true;
   try{
     await saved(guard);
     const s=await ask('start',wanted+(force?'!':''));
     if(!force&&s.working.length&&!['downloading','checking'].includes(s.state))return busy(s.working);
     await follow();
   }catch(e){stop(e.message)}
 };
 (async()=>{
   const s=await ask('state').catch(()=>null);
   if(s?.development){stop('開発版はソースから更新してください。');return}
   if(['downloading','checking','closing'].includes(s?.state))return follow();
   if(s?.state==='ready'){wanted=s.version;stop('ダウンロードと照合が終わっています。押すと、奏を閉じて入れ替えます。');return}
   await check();
 })();
}
/** What became of the update that ran while 奏 was closed. */
async function outcome(){
 const {last,state}=await ask('state').catch(()=>({}));
 if(!last||state!=='idle')return;
 await ask('seen').catch(()=>{});
 const note=document.createElement('button');note.className='update-note';note.setAttribute('role','status');
 note.textContent=last.ok?'奏 '+last.version+' に更新しました':'奏 '+last.version+' に更新できませんでした。'+last.reason+' ×';
 note.onclick=()=>note.remove();document.body.append(note);
 if(last.ok)setTimeout(()=>note.remove(),12000);
}
if(globalThis.document&&desktop())outcome();
export function updateControls(parent,guard){
 const el=document.createElement('section');el.className='update-tools';
 const title=document.createElement('strong'),msg=document.createElement('small'),button=document.createElement('button');
 title.textContent='奏 '+document.querySelector('meta[name="kanade-version"]').content;
 msg.setAttribute('role','status');msg.textContent=status()?.textContent||'';
 button.textContent=available?'更新して再読み込み':'アップデートを確認';
 el.append(title,button,msg);parent.append(el);
 if(desktop())return windowsControls(el,button,msg,guard);
 button.onclick=async()=>{
   button.disabled=true;
   try{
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
     msg.textContent=error instanceof TypeError?'通信を確認し、もう一度お試しください。':error.message;
   }finally{button.disabled=false}
 };
}
