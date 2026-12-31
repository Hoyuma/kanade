// A PC taken along: what it receives and hands in by itself, how the host is
// doing, and the first questions when 奏 is opened on a new computer.
import {onNews,onPace,paceState} from './pace.mjs';
import {cloud,desktop,fingerprint,host,login,loginWaits,onLogin,onLogout,readRole,renewDevice,retryLogin,roleOf,setRole,signedIn,travelling,windowsProfile} from './sync.mjs';
import {esc} from './score.mjs';

/** Short enough to compare by eye, on both screens. Without letters that look alike. */
export function pairCode(id){
 const set='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';let out='';
 for(let i=0;i<8;i++)out+=set[parseInt(id.slice(i*2,i*2+2),16)%32];
 return out.slice(0,4)+'-'+out.slice(4);
}
export const kindName={pc:'ホスト',travel:'持ち出し用',mobile:'スマホ・ブラウザ'};
const call=async(op,data={})=>(await cloud(op,JSON.stringify(data))).json();
const clock=t=>{const d=new Date(t),now=new Date(),hm=d.toLocaleTimeString('ja-JP',{hour:'numeric',minute:'2-digit'});return d.toDateString()===now.toDateString()?hm:(d.getMonth()+1)+'/'+d.getDate()+' '+hm};
export {clock};

/** Before anything that may speak to the cloud. Unknown is never the host. */
export async function startRole(){
 if(!desktop())return null;
 try{const x=await readRole();setRole(x.role===null?'unasked':x.role??'unknown');return x}catch{setRole('unknown');return {role:'unknown'}}
}
// ---- The state of the host, as far as the cloud knows it
export const hostState={state:'off',last:null};const watchers=new Set();
export const onHost=f=>{watchers.add(f);return ()=>watchers.delete(f)};
const tell=(state,last=hostState.last)=>{if(state===hostState.state&&last===hostState.last)return;Object.assign(hostState,{state,last});for(const f of watchers)f()};
export function hostWords({state,last}=hostState){
 return state==='ok'?['ホストとつながっています',last?clock(last)+' に確認':'']:state==='halt'?['ホストが止まっています',last?clock(last)+' から。クラウドまでは届きます':'クラウドまでは届きます']:
   state==='out'?['ログインしていません','この PC だけで続けられます']:['圏外','この PC だけで続けられます'];
}
/** The host says that it is there about once a minute, and every 75 seconds when nothing happens. */
export const hostFrom=({last,now})=>last&&now-last<180000?'ok':'halt';
async function look(){
 if(!signedIn()){retryLogin();return tell(navigator.onLine===false||loginWaits()?'off':'out')}
 // The regular question brings the host's last sign of life along.
 try{const x=paceState.last&&!paceState.old&&Date.now()-paceState.last<130000?{last:paceState.life,now:Date.now()}:await call('jobhealth');tell(hostFrom(x),x.last)}catch(e){tell([401,403].includes(e.status)?'out':'off')}
}
export function hostChip(){
 if(!travelling())return '';
 const [a,b]=hostWords();return '<button type="button" class="host-chip '+hostState.state+'" data-do="syncAll"><i></i><span>'+a+'<small>'+esc(b)+'</small></span></button>';
}
/** Runs on a PC taken along, while 奏 is open. */
export function startTravel({originals,notice}){
 let busy=false,said='';
 const pass=async()=>{
   if(busy)return;busy=true;
   try{
     await look();
     if(!signedIn())return;
     const failed=await originals.follow(),text=failed.length?'同期できない曲があります。'+failed.slice(0,3).join('、'):'';
     if(text&&text!==said)notice(text);said=text;
   }catch{tell('off')}finally{busy=false}
 };
 onLogin(()=>setTimeout(pass,1500));onLogout(()=>tell('out'));
 addEventListener('online',pass);addEventListener('offline',()=>tell('off'));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)pass()});
 onNews(['scores'],pass,{least:120000});onPace(()=>look().catch(()=>{}));pass();
 return pass;
}
/** The cloud has the last word on which computer is the host. */
export async function checkHost(notice){
 const who=await call('who');
 if(who.host&&!who.host.here&&host()){
   setRole('travel');
   notice('ホストは'+(who.host.name?'「'+who.host.name+'」':'別の PC')+'です。この PC は「この PC の設定」で持ち出し用に切り替えてください。それまで、正本の保存と結の受信は行いません。');
 }else if(who.role==='pc'&&who.host===null)notice('PC が2台以上登録されています。正本を置く PC の「この PC の設定」で「この PC をホストにする」を押してください。');
 return who;
}

// ---- The first questions
const steps=['役割','接続','承認','手元に置くもの'];
const line=n=>'<p class="fr-steps">'+steps.map((s,i)=>i===n?'<b>'+(i+1)+' '+s+'</b>':(i+1)+' '+s).join(' › ')+'</p>';
export function firstRun({db,start='role',done=()=>location.reload()}){
 return new Promise(()=>{
   const root=document.createElement('div');root.id='firstRun';root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-label','はじめの設定');
   document.body.append(root);document.body.classList.add('first-running');
   let role='travel',timer,known={name:'',origin:''};
   const $=s=>root.querySelector(s);
   const show=(n,html)=>{clearTimeout(timer);root.innerHTML='<div class="fr">'+(n==null?'':line(n))+html+'<p class="fr-say" role="status"></p></div>';root.querySelector('h1').tabIndex=-1;root.querySelector('h1').focus()};
   const say=t=>{const el=$('.fr-say');if(el)el.textContent=t};
   const on=(s,f)=>{const el=$(s);if(el)el.onclick=async()=>{el.disabled=true;say('');try{await f()}catch(e){say(e.message)}finally{if(el.isConnected)el.disabled=false}}};
   const finish=()=>{clearTimeout(timer);root.remove();document.body.classList.remove('first-running');done()};
   const pages={
     role(){
       show(0,'<h1>この PC の役割を選んでください</h1><div class="fr-pick"><button type="button" data-role="travel"><b>持ち出し用にする</b><span>家のホスト PC とは別に使う PC。</span><ul><li>曲と楽譜の写しを持ち、圏外でも使える</li><li>つながると、直した所をホストへ届ける</li><li>結の読み取りはホストに頼む</li></ul></button>'+
         '<button type="button" data-role="host"><b>ホストにする</b><span>曲と楽譜の正本を置く、家の PC。1台だけ。</span><ul><li>結をこの PC で動かす</li><li>スマホと持ち出し用の受け取り先になる</li><li>使わない間も、奏を開いておくと受け取れる</li></ul></button></div>'+
         '<div class="row"><small class="push-left">この PC だけで使う場合はホストを選びます。</small><button type="button" class="prime" id="frNext">次へ</button></div>');
       const mark=()=>root.querySelectorAll('[data-role]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.role===role));mark();
       root.querySelectorAll('[data-role]').forEach(b=>b.onclick=()=>{role=b.dataset.role;mark()});
       on('#frNext',()=>pages.connect());
     },
     connect(){
       show(1,'<h1>'+(role==='host'?'スマホやほかの PC とつなぎますか':'ホストと同じアカウントでつなぎます')+'</h1><div class="fr-box"><label>接続先<input id="frOrigin" type="url" inputmode="url" placeholder="https://" value="'+esc(known.origin)+'"'+(known.fixed?' readonly':'')+'></label><small>ホスト PC の「ユーザーと端末」に出ています。</small>'+
         '<label>この PC の名前<input id="frName" maxlength="40" value="'+esc(known.name||(role==='host'?'家の PC':'持ち運びノート'))+'"></label><label>メール<input id="frMail" type="email" autocomplete="username"></label><label>パスワード<input id="frPass" type="password" autocomplete="current-password"></label>'+
         '<label class="fr-check"><input type="checkbox" id="frKeep" checked><span>この Windows ユーザーでログインを保持する<small>同じ Windows ユーザーを使える人は、この PC の曲を開けます。共用の PC では外します。</small></span></label></div>'+
         '<div class="row"><button type="button" id="frBack">戻る</button><span class="push-left"></span>'+(role==='host'?'<button type="button" id="frAlone">つながずに使う</button>':'')+'<button type="button" class="prime" id="frLogin">ログインして次へ</button></div>');
       on('#frBack',()=>pages.role());
       on('#frAlone',async()=>{await readRole({role:'host'});finish()});
       on('#frLogin',async()=>{
         const mail=$('#frMail').value,pass=$('#frPass').value,keep=$('#frKeep').checked;
         known=await readRole({name:$('#frName').value,...(known.fixed?{}:{origin:$('#frOrigin').value})});
         $('#frPass').value='';
         await windowsProfile(db,known.origin).catch(()=>{});
         await login(mail,pass,keep);await pages.apply();
       });
     },
     async apply(){
       let who;
       try{who=await call('who')}catch(e){
         // This PC was cut off before. It comes back only as a new one.
         if(e.revoked){await renewDevice();throw Error('この PC は切り離されています。もう一度ログインすると、新しい端末として申請できます。')}
         throw e;
       }
       if(!who.allowed)throw Error('このアカウントは奏に登録されていません。ホストかスマホの「ユーザーと端末」で追加してください。');
       const kind=role==='host'?'pc':'travel';
       if(kind==='pc'&&who.host&&!who.host.here)return pages.taken(who.host);
       if(who.role===kind)return pages.keep();
       if(who.role)throw Error('この PC は「'+kindName[who.role]+'」として登録済みです。役割を変えるには、ホストかスマホの「ユーザーと端末」でこの PC を切り離してから、もう一度ここで設定してください。');
       try{await call('apply',{kind,name:known.name})}catch(e){
         if(e.code==='HOST_EXISTS')return pages.taken(e.host);
         if(e.status===409&&kind==='travel')throw Error('クラウドが持ち出し用の PC にまだ対応していません。奏のクラウドの更新が必要です。');
         throw e;
       }
       return pages.wait();
     },
     taken(h){
       show(null,'<h1>ホストはもうあります</h1><div class="fr-box bad"><b>'+(h?.name?'「'+esc(h.name)+'」':'別の PC')+'がホストです</b><p>ホストが2台になると、どちらが正本か分からなくなるため、この PC はホストにできません。</p></div><p>今のホストは変わりません。ホストの引っ越しは、まだこの画面からはできません。</p><div class="row"><button type="button" id="frBack">戻る</button><span class="push-left"></span><button type="button" class="prime" id="frTravel">持ち出し用として使う</button></div>');
       on('#frBack',()=>pages.role());on('#frTravel',async()=>{role='travel';await pages.apply()});
     },
     async wait(){
       show(2,'<h1>ホスト PC かスマホで承認してください</h1><div class="fr-box"><small>同じ符号が、相手の「ユーザーと端末」に出ます</small><span class="fr-code">'+pairCode(await fingerprint())+'</span><p>符号が同じなら、相手の画面で「承認」を押します。承認するまで、曲はこの PC に届きません。</p></div><div class="row"><span class="push-left hint">承認を待っています…</span><button type="button" id="frLater">あとで続ける</button></div>');
       on('#frLater',async()=>{await readRole({role:role==='host'?'host':'travel'});finish()});
       const ask=async()=>{
         if(!root.isConnected||!$('.fr-code'))return;
         try{const who=await call('who');if(who.role)return await pages.keep();if(!who.pending)return say('申請が断られました。「あとで続ける」を押すと、この PC だけで使えます。')}
         catch(e){if(e.revoked)return say('申請が断られました。この PC だけで使うか、もう一度設定してください。');say('確認できません。'+e.message)}
         timer=setTimeout(ask,4000);
       };
       timer=setTimeout(ask,2000);
     },
     async keep(){
       if(role==='host'){await readRole({role:'host'});return finish()}
       show(3,'<h1>この PC に置くもの</h1><div class="fr-box"><p><b>作曲した曲と、その版</b><br><small>すべて届き、圏外でも開いて直せます。直した所は、つながるとホストへ届きます。</small></p><p><b>クラウドとの同期を許可した楽譜と書き込み</b><br><small>すべて届き、圏外でも開いて直せます。許可していない曲は届きません。ホストの「同期と保存」で選べます。</small></p><p><b>この PC で取り込んだ楽譜</b><br><small>この PC に保存してから、クラウドを通してホストへ送ります。送りたくない曲は「同期と保存」で外せます。</small></p>'+
         '<label class="fr-check"><input type="checkbox" id="frSounds" checked><span>楽器の録音（入れると、圏外でも仕上げの音まで作れます）<small>配布元から約3.0 GB を取得し、整えた後に約2.0 GB が残ります。準備の間は合わせて6 GB の空きが要ります。途中で閉じても続きから。Cloudflare は通りません。</small></span></label></div>'+
         '<div class="row"><span class="push-left"></span><button type="button" class="prime" id="frDone">はじめる</button></div>');
       on('#frDone',async()=>{
         const sounds=$('#frSounds').checked;
         await readRole({role:'travel'});
         if(sounds){const r=await fetch('/vault/compose',{method:'POST',headers:{'x-kanade':'1'},body:JSON.stringify({action:'sounds',start:true})}),x=await r.json().catch(()=>({}));
           if(!r.ok){say((x.error||'録音の取得を始められません')+'。あとから作曲の画面で入れられます。');$('#frSounds').checked=false;return}}
         finish();
       });
     }
   };
   readRole().then(x=>{known=x;if(x.role==='travel'||start!=='role')role=start==='host'?'host':'travel';pages[start==='role'?'role':'connect']()}).catch(e=>{pages.role();say(e.message)});
 });
}
export const asked=()=>roleOf()!=='unasked';
