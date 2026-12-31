import {windowsProfile,onLogin,localList,post,signedIn,fingerprint,host,travelling,cloud as askCloud,readRole} from './sync.mjs';
import {checkHost,firstRun,pairCode} from './travel.mjs';
import {inbox,pollNow,lastPoll,useWindowsReceiver,listening,listen,receivingStatus,jobApi} from './job-client.mjs';
import {esc} from './score.mjs';
import {active,paceState,paceWords} from './pace.mjs';
import {rest} from './sync.mjs';

const autoKey='kanade-receive-after-login';
let windows=false;
export async function startPC(db,notice){
 const info=await (await post('/vault/desktop')).json();
 if(!info.windows)return;
 windows=true;useWindowsReceiver();
 onLogin(async()=>{
   // An older cloud, or none in reach, does not answer this. Nothing changes then.
   await checkHost(notice).catch(()=>{});
   if(host()&&localStorage.getItem(autoKey)!=='off'&&!listening())listen(true,notice,db);
 });
 const resume=()=>{if(listening()&&Date.now()-paceState.last>8000)active()};
 addEventListener('online',resume);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)resume()});
 if(info.origin)await windowsProfile(db,info.origin);
}
export async function pcPanel({db,dialog,notice,access,items}){
 const open=()=>pcPanel({db,dialog,notice,access,items});
 const info=await (await post('/vault/desktop')).json(),role=await readRole().catch(()=>({})),away=role.role==='travel'||travelling();
 const row=(name,value)=>'<div><dt>'+name+'</dt><dd>'+esc(value)+'</dd></div>';
 dialog('この PC の設定',`<p class="hint">${away?'持ち出し用の PC です。直した所はクラウドを通してホストへ届き、結の依頼はホストが実行します。':'奏を開いている間だけ、スマホや持ち出し用の PC からの依頼を受け取れます。終了後も未受信の依頼はクラウドに残ります。'}</p>
 <dl class="pc-health">
 ${row('この PC の役割',away?'持ち出し用':role.role==='host'?'ホスト（正本を置く PC）':'確認できません')}
 ${row('接続先',info.origin||'未設定')}
 ${row('結の Python',info.python?'検出済み':'未検出')}
 ${row('Qwen 画像校正',info.qwen||'未確認')}
 ${row('MuseScore',info.muse?'検出済み':'未検出')}
 <div><dt>保管庫</dt><dd id="pcVault">確認中…</dd></div>
 <div><dt>クラウド</dt><dd id="pcCloud">未確認</dd></div>
 </dl>
 ${info.origin?'':'<p>スマホやほかの PC とつなぐには「接続と役割を設定」を押してください。PC 単独でも利用できます。</p>'}
 <div class="row"><button type="button" id="pcRole">接続と役割を設定</button><button type="button" id="pcHost" hidden>この PC をホストにする</button></div>
 ${info.python?'':'<p>結を使う場合は KANADE_PYTHON に結の仮想環境の python.exe を指定してください。</p>'}
 <p class="hint">自動起動時は結のタスクの順番を待ちます。画像校正後は奏専用のモデルだけを終了します。設定未検出の場合は KANADE_RUNTIME に結の qwen-runtime.toml を指定してください。</p>
 <section class="panel"><h3>端末登録と受信</h3><p>この PC の符号</p><code id="pcCode" class="device-code"></code><details><summary>端末 ID</summary><code id="pcId"></code></details>
 ${windows&&!away?'<label><input id="pcAuto" type="checkbox" '+(localStorage.getItem(autoKey)!=='off'?'checked':'')+'> ログイン後に自動受信（奏の起動中のみ）</label>':''}
 <div id="access"></div><p role="status" id="receiptMsg"></p>
 <div class="row"><button type="button" id="pcRefresh">接続を診断</button>
 <button type="button" class="prime" id="pcListen" disabled ${away?'hidden':''}>${listening()?'受信を停止':'遠隔依頼を受信'}</button></div>
 <button id="pcNow" ${away?'hidden':''}>今すぐ確認</button><p role="status" id="pcStatus"></p><div id="pcInbox"></div><details id="pcUsage"><summary>クラウドの利用量</summary><div></div></details></section>`);
 const get=id=>document.getElementById(id);
 const vault=get('pcVault'),cloud=get('pcCloud'),button=get('pcListen'),status=get('pcStatus');
 const pending=get('pcInbox');
 const showPending=()=>{
   pending.replaceChildren();
   for(const {song,stage} of inbox.values()){
     const p=document.createElement('p');p.textContent=stage+'　';
     const x=items().find(x=>x.id===song);
     const b=document.createElement('button');b.textContent=x?x.title+' ・ 保存と同期':'クラウドから取得';b.dataset.do=x?'sync:'+song:'cloud';
     p.append(b);pending.append(p);
   }
 };
 showPending();
 get('pcUsage').ontoggle=e=>{if(e.target.open)import('./usage.mjs').then(m=>m.showUsage(get('pcUsage').querySelector('div')))};
 get('pcNow').onclick=()=>{
   if(!signedIn())return notice('先にログインしてください。');
   rest.until=0;if(listening())pollNow();else listen(true,notice,db);
   status.textContent='受信を確認中…';
 };
 if(get('pcAuto'))get('pcAuto').onchange=e=>localStorage.setItem(autoKey,e.target.checked?'on':'off');
 access(open);
 get('pcId').textContent=await fingerprint();get('pcCode').textContent=pairCode(get('pcId').textContent);
 get('pcRole').onclick=()=>{get('pcRole').closest('dialog').close();firstRun({db,start:away?'connect':'role'})};
 if(!button.isConnected)return;
 get('pcRefresh').onclick=()=>open().catch(e=>notice(e.message));
 button.onclick=()=>{
   listen(!listening(),notice,db);
   button.textContent=listening()?'受信を停止':'遠隔依頼を受信';
   status.textContent=listening()?'受信中です。最小化しても奏を開いたままにしてください。':'受信を停止しました。';
 };
 const indicator=setInterval(()=>{
   if(!status.isConnected||!status.closest('dialog')?.open){clearInterval(indicator);return}
   showPending();
   status.textContent=(receivingStatus||(listening()?'受信中':'受信停止中'))+(paceWords()?' ・ '+paceWords():'');
   button.textContent=listening()?'受信を停止':'遠隔依頼を受信';
   if(!signedIn())button.disabled=true;
 },1000);
 status.textContent=receivingStatus||(listening()?'受信中':'受信停止中');
 localList().then(({versions,skipped})=>vault.textContent=versions.length+' 件を確認'+(skipped.length?'・読込不可 '+skipped.length+' 件':''))
   .catch(()=>vault.textContent='読み取りに失敗しました');
 button.disabled=!listening();
 if(!info.origin){cloud.textContent='接続先を設定してください';return}
 cloud.textContent='確認中…';
 try{
   if(signedIn()){
     const who=await (await askCloud('who','{}')).json();
     if(!button.isConnected)return;
     if(who.host===null&&who.role==='pc'){
       const pick=get('pcHost');pick.hidden=false;
       pick.onclick=async()=>{
         if(!confirm('この PC を、正本を置くただ1台のホストにしますか？ ほかの PC は持ち出し用として扱われます。'))return;
         try{await askCloud('host',JSON.stringify(role.name?{name:role.name}:{}));await open()}catch(e){notice(e.message)}
       };
     }
     if(away){cloud.textContent=who.role==='travel'?'持ち出し用として登録済み':who.pending?'承認待ち':who.role==='pc'?'以前の「PC」の登録のままです。ホストかスマホで切り離し、設定し直してください':'端末登録が必要です';return}
     const rows=await jobApi(true,'list');
     if(!signedIn())return;
     cloud.textContent='PC 権限あり・受信対象 '+rows.length+' 件';
     button.disabled=!db;
   }else{
     const config=await (await post('/api/config')).json();
     cloud.textContent=config.apiKey?'接続済み・未ログイン':'認証設定なし';
   }
 }catch(e){
   cloud.textContent=e.status===403?'PC 権限を確認してください':e.message;
 }
}
