import {asset,same} from './asset.mjs';
import {io,transfers,transferKey,fileKey} from './storage.mjs';
import {record,createScore,hydrate,validate} from './document.mjs';
import {parse,study,esc} from './score.mjs';
import * as sync from './sync.mjs';
import {button as b} from './ui.mjs';

export function receipts({db,items,dialog,render,notice,activate}){
 const data=new Map();
 const $=id=>document.getElementById(id);
 const size=m=>m.size<1048576?Math.ceil(m.size/1024)+' KiB':(m.size/1048576).toFixed(2)+' MiB';
 const key=m=>JSON.stringify(transferKey(m));
 const list=x=>[...data.values()].filter(m=>m.song===x.id);
 const state=m=>io(db(),(s,f,t)=>t.get(transferKey(m)));
 const read=m=>io(db(),(s,f)=>f.get(fileKey(m)));
 const status=x=>{
   if(!db())return '一時モード';
   const all=list(x),m=all.find(m=>m.allowed&&!m.saved)||all.find(m=>m.kind!=='musicxml')||all[0];
   return sync.label(m);
 };
 async function update(m,patch){
   let next;
   await io(db(),(s,f,t)=>{
     const row=t.get(transferKey(m));
     row.onsuccess=()=>{
       if(!same(row.result,m))return;
       next={...row.result,...patch};
       if(row.result.saved)next.saved=true;
       t.put(next,transferKey(m));
     };
   });
   if(!next)throw Error('対象版が見つかりません。');
   data.set(key(m),next);
   return next;
 }
 async function save(m,file){
   await sync.savePC(m,file);
   return update(m,{pc:true});
 }
 async function store(x,file,meta,fresh){
   let m=meta||await sync.original(x,file);
   const existing=await state(m);
   if(existing&&!same(existing,m))throw Error('同じ版の別原本があります。');
   m={...m,...existing};
   await io(db(),(s,f,t)=>{
     f.put(file,fileKey(m));
     if(fresh)s.add(record(x),x.id);else s.put(record(x),x.id);
     t.put(m,transferKey(m));
   });
   data.set(key(m),m);
   if(sync.desktop()){
     try{m=await save(m,file)}catch{notice('端末に保存しました。PC 保管庫は「保存と同期」から再試行してください。')}
   }
   return m;
 }
 async function send(m){
   if(!m.allowed)m=await update(m,{allowed:true});
   const file=await read(m);
   if(sync.desktop())m=await save(m,file);
   const reply=await sync.upload(m,file,async current=>{
     const row=await state(current);
     return same(row,current)&&row.allowed;
   });
   m=await update(m,{accepted:true,saved:reply.saved});
   if(sync.desktop()&&!m.saved){
     await sync.acknowledge(await state(m));
     await update(m,{saved:true});
   }
 }
 async function receive(row,fromPC){
   const m=asset(row),old=items().find(x=>x.id===m.song);
   const known=await state(m);
   const xml=m.kind==='musicxml';
   const attach=old&&!known&&!xml&&!old.sourceId&&list(old).some(v=>v.kind==='musicxml');
   if(old&&!same(known,m)&&!attach)throw Error('同じ曲の別の版があります。既存の編集は置き換えません。');
   const file=await sync.retrieve(m,fromPC);
   const meta={...m,accepted:!fromPC,saved:!!row.saved,allowed:!fromPC};
   const source={file:{name:file.name,size:file.size},sourceId:m.version,sourceHash:m.hash};
   let x=old;
   if(!old){
     const parsed=xml?parse(await file.text()):{bars:study(false,true),bass:false};
     x=createScore({...parsed,id:m.song,title:m.title,part:m.part,concert:'未分類',genre:'未分類'});
     if(!xml)validate(Object.assign(x,source));
     await store(x,file,meta,true);
     items().unshift(x);
   }else if(attach||!await read(m)){
     const next=hydrate(xml?{...old}:{...old,...source});
     await store(next,file,known||meta,false);
     Object.assign(old,next);
   }
   if(!fromPC){
     const receipt=await update(m,{accepted:true,saved:!!row.saved});
     if(sync.desktop()&&!row.saved&&receipt.allowed){
       if((old&&!attach)||!receipt.pc)await save(receipt,file);
       await sync.acknowledge(await state(m));
       await update(m,{saved:true});
     }
   }
   $('modal').close();await activate(x);
 }
 function run(button,fn){
   button.onclick=async()=>{
     const msg=$('receiptMsg');
     button.disabled=true;msg.textContent='処理中…';
     try{await fn();msg.textContent=''}
     catch(e){msg.textContent='失敗・再試行待ち　'+e.message}
     finally{button.disabled=false;render()}
   };
 }
 function access(callback){
   if(sync.signedIn()){
     $('access').innerHTML='<button id="logout">ログアウト</button>';
     $('logout').onclick=()=>{sync.logout();callback()};
     return;
   }
   $('access').innerHTML='<details><summary>クラウドにログイン・端末登録</summary>'+
     '<p>奏用に許可された Firebase アカウントを使います。端末の登録用 ID を管理者の許可リストに追加してください。</p>'+
     '<code id="device"></code><label class="field">メール<input id="email" type="email" autocomplete="username"></label>'+
     '<label class="field">パスワード<input type="password" id="password" autocomplete="current-password"></label><button id="login">ログイン</button></details>';
   const id=$('device');
   sync.fingerprint().then(hash=>id.textContent=hash).catch(()=>id.textContent='端末 ID を保存できません');
   run($('login'),async()=>{
     const password=$('password').value,email=$('email').value;
     $('password').value='';
     await sync.login(email,password);
     if(id.isConnected&&$('modal').open)await callback();
   });
 }
 const footer='<div id="access"></div><p role="status" id="receiptMsg"></p>';
 async function show(x){
   if(!db())throw Error('一時モードです。');
   if(x.file&&!list(x).some(m=>m.kind!=='musicxml')){
     // K01 imports stay local. Merely viewing the dialog must not copy them out.
     const m=await sync.original(x,await io(db(),(s,f)=>f.get(x.id)));
     await io(db(),(s,f,t)=>t.add(m,transferKey(m)));
     data.set(key(m),m);
   }
   const records=list(x);
   dialog('保存と同期','<h3>'+esc(x.title)+'</h3><p>対象は受領原本、曲名、パートと版情報です。校訂・枠・書き込みはこの端末に残ります。</p>'+
     (records.map((m,i)=>'<section class="panel"><small>'+esc(m.title)+' · '+esc(m.part)+'</small><br><b>'+m.kind.toUpperCase()+' ・ '+size(m)+'</b><p>'+sync.label(m)+'</p><div class="row">'+
       (sync.desktop()?'<button id="pc'+i+'">PC 保管庫に保存・検証</button>':'')+
       '<button id="send'+i+'">'+(m.allowed?'再送・保存確認':'クラウド同期を許可して送る')+'</button>'+
       (m.allowed?'<button id="cancel'+i+'">同期を解除</button>':'')+'</div></section>').join('')||'<p>同期できる受領原本はありません。</p>')+
       '<p class="hint">同期解除後も受付済みの複製は残ります。取得済みの端末からも消えません。</p>'+footer+
       '<div class="row">'+b('cloud','クラウドから取得')+(sync.desktop()?b('vault','PC 保管庫を見る'):'')+'</div>');
   access(()=>show(x));
   records.forEach((m,i)=>{
     if($('pc'+i))run($('pc'+i),async()=>{await save(m,await read(m));await show(x)});
     run($('send'+i),async()=>{
       const current=$('send'+i);
       try{await send(m)}catch(e){
         if(current.isConnected&&$('modal').open){await show(x);$('receiptMsg').textContent='失敗・再試行待ち　'+e.message}
         else notice('送信できませんでした。保存と同期から再試行してください。');
         return;
       }
       if(current.isConnected&&$('modal').open)await show(x);
     });
     if(m.allowed)run($('cancel'+i),async()=>{await update(m,{allowed:false});await show(x)});
   });
 }
 function browse(fromPC){
   dialog(fromPC?'PC 保管庫':'クラウドから取得','<p>受領原本を選んでこの端末に保存します。既存の編集内容は置き換えません。</p>'+footer+
     '<button id="refresh">一覧を更新</button><div id="versions"></div>');
   if(!fromPC)access(()=>browse(false));
   const target=$('versions');
   run($('refresh'),async()=>{
     const {versions:rows,skipped=[]}=fromPC?await sync.localList():{versions:await sync.cloudList()};
     if(!target.isConnected)return;
     target.textContent=rows.length?'':'原本はありません。';
     if(skipped.length){
       const warn=document.createElement('p');
       warn.className='hint';
       warn.textContent='読めない版 '+skipped.length+' 件を一覧から外しました。保管庫のフォルダー '+skipped.map(s=>s.slice(0,8)).join('、')+'… の version.json を確認してください。フォルダーは変更していません。';
       target.append(warn);
     }
     // Build the editing copy before attaching a PDF for the same song.
     rows.sort((a,b)=>Number(b.kind==='musicxml')-Number(a.kind==='musicxml'));
     for(const row of rows){
       const m=asset(row);
       if(!fromPC&&same(data.get(key(m)),m))await update(m,{accepted:true,saved:!!row.saved});
       const button=document.createElement('button');
       button.textContent=m.title+' · '+m.part+' · '+m.kind+'　'+(fromPC||row.saved?'PC 保存済み':'クラウド受付済み・PC 未反映')+'　取得';
       if(m.kind!=='musicxml'&&!items().some(x=>x.id===m.song)&&rows.some(r=>r.song===m.song&&r.kind==='musicxml')){
         button.disabled=true;
         button.textContent+='（先に MusicXML を取得）';
       }else run(button,()=>receive(row,fromPC));
       target.append(button);
     }
   });
   if(fromPC||sync.signedIn())$('refresh').click();
 }
 return {store,status,show,browse,
   async load(){for(const m of await transfers(db()))data.set(key(m),m)},
   async remove(x){
     const all=list(x);
     await io(db(),(s,f,t)=>{
       s.delete(x.id);f.delete(x.id);
       for(const m of all){t.delete(transferKey(m));f.delete(fileKey(m))}
     });
     for(const m of all)data.delete(key(m));
   }
 };
}
