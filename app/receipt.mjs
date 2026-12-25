import {edition} from './edition.mjs';
import {musicText} from './mxl.mjs';
import {journal,draftKey,shelf,rescuePC,fetchEdition} from './editions.mjs';
import {controls,historyView} from './history-view.mjs';
import {isMusic,asset,same} from './asset.mjs';
import {io,transfers,transferKey,fileKey} from './storage.mjs';
import {portable,download} from './transfer.mjs';
import {uid,record,readRecord,createScore,hydrate,validate} from './document.mjs';
import {study,esc} from './score.mjs';
import {indexMusic,firstReadable,linkSource} from './exchange.mjs';
import {devices} from './devices.mjs';
import * as sync from './sync.mjs';
import {button as b} from './ui.mjs';

import {help,tabs} from './preferences.mjs';
import {holdPlace} from './menus.mjs';
export function receipts({db,items,dialog,render,notice,activate,settle=async()=>{},eraseCloud,opened=()=>null,trashed=()=>false,preview,peek}){
 const data=new Map(),drafts=new Map();
 const edits=journal(db,notice,(m,d)=>{
   drafts.set(m.version,d);
   const marker=document.querySelector('#top .state');
   if(marker?.dataset.song===m.song){
     const current=items().find(x=>x.id===m.song);
     if(current)marker.textContent=status(current);
   }
 });
 const primary=x=>list(x).find(m=>x.sourceId?m.version===x.sourceId:isMusic(m.kind));
 async function prepare(x,remote,options){
   let m=primary(x);
   if(!m)throw Error('先に原本を選んでください。');
   return edits.exclusive(m,async()=>{
     if(remote){
       await edits.permit(m);
       if(sync.desktop()&&(!m.pc||sync.host()&&!m.saved)){await send(m);m=await state(m)}
       const revision=await edits.synchronize(m,x,options);
       if(!m.saved){
         const found=(await sync.cloudList()).find(r=>same(r,m));
         if(found?.saved)m=await update(m,{saved:true});
       }
       return {m,revision};
     }
     if(!sync.desktop())throw Error('PC の通常版で実行してください。');
     if(!m.pc)m=await save(m,await originalFile(m));
     return {m,revision:await edits.checkpoint(m,x)};
   });
 }
 async function removable(x){
   await edits.current(x);
   for(const m of list(x)){
     const d=await edits.state(m);
     if(d.pending||d.conflict||d.dirty&&d.archivedSerial!==d.serial&&(!d.pc||d.grant)||m.allowed&&!m.accepted)
       throw Error('未送信の変更または競合があります。保存と同期で確認してください。');
   }
 }

 const $=id=>document.getElementById(id);
 const size=m=>m.size<1048576?Math.ceil(m.size/1024)+' KiB':(m.size/1048576).toFixed(2)+' MiB';
 const key=m=>JSON.stringify(transferKey(m));
 const list=x=>[...data.values()].filter(m=>m.song===x.id);
 const state=m=>io(db(),(s,f,t)=>t.get(transferKey(m)));
 const read=m=>io(db(),(s,f)=>f.get(fileKey(m)));
 async function originalFile(m){
   const file=await read(m);
   if(file)return file;
   if(sync.desktop()&&m.pc)return sync.retrieve(m,true);
   if(m.accepted&&m.allowed)return sync.retrieve(m);
   throw Error('原譜を再取得してください。');
 }
 const status=x=>{
   if(!db())return '一時モード';
   if(edits.failures.has(x.id))return '端末への保存失敗';
   const all=list(x),m=all.find(m=>m.allowed&&!m.saved)||all.find(m=>!isMusic(m.kind))||all[0];
   const d=drafts.get(primary(x)?.version);
   if(d?.backupFailed)return 'バックアップ失敗';
   if(d?.conflict)return '編集の競合';
   if(d?.deleted)return '編集は削除済み';
   if(d?.grant&&m?.accepted){
     if(d.dirty||d.pending)return '編集 送信待ち';
     if(d.base&&sync.travelling())return d.saved?'ホストに保存済み':'クラウド受付済み・ホスト未反映';
     if(d.base)return d.saved?'編集 PC 保存済み':'編集 PC 未反映';
   }
   return sync.label(m);
 };
 /** Where the score is, step by step, for the page 同期と保存. */
 const stages=x=>{const m=list(x).find(m=>m.allowed&&!m.saved)||list(x).find(m=>!isMusic(m.kind))||list(x)[0],d=drafts.get(primary(x)?.version);return {text:status(x),allowed:!!m?.allowed,cloud:!!m?.accepted&&!d?.dirty&&!d?.pending,pc:!!(m?.pc&&!sync.travelling()||m?.saved)&&(!d?.grant||!!d.saved)}};
 async function update(m,patch){
   let next;
   await io(db(),(s,f,t)=>{
     const row=t.get(transferKey(m));
     row.onsuccess=()=>{
       if(!same(row.result,m))return;
       next={...row.result,...patch};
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
   const previous=list(x).find(v=>isMusic(v.kind));
   let m=meta||await sync.original(x,file);
   const existing=await state(m);
   if(existing&&!same(existing,m))throw Error('同じ版の別原本があります。');
   m={...m,...existing};
   let inherited;
   const linking=previous&&x.sourceId&&!existing&&!isMusic(m.kind);
   if(linking){
     const draft=await edits.state(previous);
     if(draft.pending||draft.dirty&&(draft.grant||meta)||!meta&&draft.conflict)
       throw Error('先に MusicXML の未送信・競合を解決してください。');
     // The PDF inherits the observed XML base, never the newest unseen head.
     // Attaching a local original is itself a new, separately granted edit.
     inherited={version:m.version,serial:0,grant:false,base:draft.base,dirty:!meta,
       received:!!meta,conflict:!!draft.conflict};
   }
   await io(db(),(s,f,t)=>{
     if(!fresh)edits.guardSong(s,x.id);
     if(inherited){
       const check=t.get(draftKey(previous));
       check.onsuccess=()=>{
         const d=check.result;
         if(d?.pending||d?.base!==inherited.base||d?.dirty&&(meta||d.grant))return s.transaction.abort();
         t.delete(draftKey(previous));
         t.add(inherited,draftKey(m));
       };
     }
     f.put(file,fileKey(m));
     if(fresh)s.add(record(x),x.id);else s.put(record(x),x.id);
     t.put(m,transferKey(m));
   });
   data.set(key(m),m);
   if(inherited){drafts.delete(previous.version);drafts.set(m.version,inherited)}
   edits.remember(x);
   if(sync.desktop()){
     try{m=await save(m,file)}catch(e){notice('端末に保存しました。'+e.message)}
     // The chosen staff and voice are local edition data, absent from the immutable original.
     if(!meta&&m.pc&&(linking||fresh&&isMusic(m.kind)&&x.measures[0].xmlLink)){
       try{await edits.exclusive(m,()=>edits.checkpoint(m,x))}
       catch{notice('原本は PC 保存済み。選択した声部は「保存と同期」から再保存してください。')}
     }
   }
   return m;
 }
 async function send(m){
   if(!m.allowed)m=await update(m,{allowed:true});
   const file=await originalFile(m);
   if(sync.desktop())m=await save(m,file);
   const reply=await sync.upload(m,file,async current=>{
     const row=await state(current);
     return same(row,current)&&row.allowed;
   });
   m=await update(m,{accepted:true,saved:reply.saved});
   if(sync.host()&&!reply.saved){
     await sync.acknowledge(await state(m));
     await update(m,{saved:true});
   }
 }
 async function suspend(x,trash){
   await edits.current(x);
   const records=list(x);
   await io(db(),(s,f,t)=>{
     edits.guardSong(s,x.id);
     if(trash)t.put(true,['trash',x.id]);
     for(const m of records){
       const original=t.get(transferKey(m)),draft=t.get(draftKey(m));
       original.onsuccess=()=>{if(original.result)t.put({...original.result,allowed:false,accepted:trash&&original.result.accepted,saved:trash&&original.result.saved},transferKey(m))};
       draft.onsuccess=()=>{if(draft.result)t.put({...draft.result,grant:false},draftKey(m))};
     }
   });
   for(const m of records){
     data.set(key(m),await state(m));drafts.set(m.version,await edits.state(m));
   }
 }
 async function republish(x){
   if(!sync.signedIn())throw Error('ログインしてください。');
   await edits.current(x);
   const sources=list(x);
   if(!sources.length)throw Error('受領原本がありません。');
   const files=await Promise.all(sources.map(originalFile));
   const y=hydrate(structuredClone(x));
   y.id=crypto.randomUUID();
   if(y.sourceId){
     y.sourceId=uid('s');
     for(const a of y.notes)if(a.page)a.sourceId=y.sourceId;
     const file=files[sources.findIndex(m=>!isMusic(m.kind))];
     if(!file)throw Error('原譜を同じファイルから戻してください。');
     y.file={name:file.name,size:file.size};
   }
   // Old queue IDs refer to deleted server results. Preserve adopted music.
   for(const bar of y.measures){
     if(bar.recognition?.audit)bar.detachedAudit=bar.recognition.audit;
     delete bar.recognition;
   }
   const next=await Promise.all(files.map(f=>sync.original(y,f)));
   const m=next.find(r=>r.version===y.sourceId)||next[0];
   await io(db(),(s,f,t)=>{
     s.add(record(y),y.id);
     next.forEach((v,i)=>{f.add(files[i],fileKey(v));t.add(v,transferKey(v))});
   });
   for(const v of next)data.set(key(v),v);
   items().unshift(y);edits.remember(y);
   try{
     for(const v of next)await send(v);
     await edits.update(m,d=>({...d,grant:true,dirty:true}));
     await prepare(y,true,{forJob:true});
   }catch(e){throw Error('棚に追加済みです。新しい曲の「保存と同期」で再試行してください。'+e.message)}
 }
 async function receive(row,fromPC,open=true){
   if(await io(db(),(s,f,t)=>t.get(['trash',row.song])))throw Error('この端末のごみ箱から先に曲を戻してください。');
   const m=asset(row),old=items().find(x=>x.id===m.song);
   if(old)await edits.current(old);
   const known=await state(m);
   const xml=isMusic(m.kind);
   const attach=old&&!known&&!xml&&!old.sourceId&&list(old).some(v=>isMusic(v.kind));
   if(old&&!same(known,m)&&!attach)throw Error('同じ曲の別の版があります。既存の編集は置き換えません。');
   if(attach){
     const prev=await edits.state(primary(old));
     if(prev.dirty||prev.pending)throw Error('MusicXML の変更を先に保存・同期してください。');
   }
   const file=await sync.retrieve(m,fromPC);
   const meta={...m,accepted:!fromPC,saved:!!row.saved,allowed:!fromPC};
   const source={file:{name:file.name,size:file.size},sourceId:m.version,sourceHash:m.hash};
   let x=old;
   if(!old){
     const edition=xml?firstReadable(indexMusic(await musicText(file))):null;
     const parsed=edition?.music??{bars:study(false,true),bass:false};
     x=createScore({...parsed,id:m.song,title:m.title,part:m.part,concert:'未分類',genre:'未分類'});
     if(!xml)validate(Object.assign(x,source));
     else await linkSource(x,file,edition);
     await store(x,file,meta,true);
     items().unshift(x);
   }else if(attach||!await read(m)){
     const next=hydrate(xml?{...old}:{...old,...source});
     await store(next,file,known||meta,false);
     Object.assign(old,next);
   }
   if(!fromPC){
     const receipt=await update(m,{accepted:true,saved:!!row.saved});
     if(sync.desktop()&&receipt.allowed){
       // A cloud receipt may predate restoration of this PC's vault.
       if((old&&!attach)||!receipt.pc)await save(receipt,file);
       if(!row.saved&&sync.host()){
         await sync.acknowledge(await state(m));
         await update(m,{saved:true});
       }
     }
   }
   const target=primary(x);
   if(target&&(fromPC||!known||known.allowed)&&(target.version===m.version||fromPC||target.allowed)){
     await edits.receive(target,x,fromPC,!old||attach);
   }
   if(open){$('modal').close();await activate(x)}
   return x;
 }
 function run(button,fn){
   button.onclick=async()=>{
     const msg=$('receiptMsg');
     const picker=$('syncSong');
     if(picker)picker.disabled=true;
     button.disabled=true;msg.textContent='処理中…';
     try{await fn();msg.textContent=''}
     catch(e){msg.textContent='失敗・再試行待ち　'+e.message}
     finally{button.disabled=false;if(picker)picker.disabled=false;render()}
   };
 }
 function access(callback){
   if(sync.signedIn()){
     $('access').innerHTML='<div class="row"><button id="manageDevices">ユーザーと端末</button><button id="logout">ログアウト</button></div>';
     $('manageDevices').onclick=()=>devices(dialog).catch(e=>notice(e.message));
     $('logout').onclick=()=>{sync.logout();callback()};
     return;
   }
   $('access').innerHTML='<details><summary>クラウドにログイン・端末登録</summary>'+
     '<p>奏用に許可された Firebase アカウントを使います。ログイン後に「ユーザーと端末」から登録を申請できます。</p>'+
     '<code id="device"></code><label class="field">メール<input id="email" type="email" autocomplete="username"></label>'+
     '<label class="field">パスワード<input type="password" id="password" autocomplete="current-password"></label>'+(sync.canRemember()?'<label><input type="checkbox" id="rememberPC" '+(sync.desktop()?'':'checked')+'> この端末でログインを保持する（共用端末ではオフ）</label>':'')+'<button id="login">ログイン</button></details>';
   const id=$('device');
   sync.fingerprint().then(hash=>id.textContent=hash).catch(()=>id.textContent='端末 ID を保存できません');
   run($('login'),async()=>{
     const password=$('password').value,email=$('email').value;
     $('password').value='';
     await sync.login(email,password,$('rememberPC')?.checked);
     if(id.isConnected&&$('modal').open)await callback();
   });
 }
 const footer='<div id="access"></div><p role="status" id="receiptMsg"></p>';
 // K01 imports stay local. Merely viewing the dialog must not copy them out.
 async function register(x){
   if(!x?.file||list(x).some(m=>!isMusic(m.kind)))return;
   const m=await sync.original(x,await io(db(),(s,f)=>f.get(x.id)));
   await io(db(),(s,f,t)=>t.add(m,transferKey(m)));
   data.set(key(m),m);edits.remember(x);
 }
 // Syncing never leaves the settings. What arrives is put into the open song behind them.
 async function quietly(x,fn){
   const print=()=>JSON.stringify(record(x)),source=()=>JSON.stringify([x.sourceHash,x.file]),before=print(),file=source();
   try{await fn()}finally{if(print()!==before)await settle(x,source()!==file)}
   return print()!==before;
 }
 // The answer is written where the button was pressed, too: the top may be out of sight.
 function say(id,text){
   $('receiptMsg').textContent=text;
   const row=$(id)?.closest('.row');if(!row)return;
   $('modal').querySelector('.sync-said')?.remove();
   const el=document.createElement('p');el.className='sync-said';el.setAttribute('role','status');el.textContent=text;row.after(el);
 }
 async function show(x,fromPicker,said){
   if(!db())throw Error('一時モードです。');
   await register(x);
   const records=x?list(x):[],target=x&&primary(x),draft=target&&await edits.state(target);
   if(fromPicker&&(!fromPicker.isConnected||!$('modal').open))return;
   const place=x&&$('modal').open&&$('syncSong')?.value===x.id?holdPlace($('modal')):null,seat=place&&said?$(said[0])?.getBoundingClientRect().top:null;
   dialog('設定',tabs(true)+'<div class="sync-scroll">'+
     '<section class="pref-row"><div><h3>アカウントと受け取り</h3><p>この端末の登録や、ほかの端末で保存した曲の取得はこちらです。</p></div>'+
     help('保存先','クラウド受付は自宅 PC への保存待ちです。PC 保存済みになるまで、手元のデータを残してください。')+
     footer+'<div class="row">'+b('cloud','クラウドから取得')+(sync.desktop()?b('vault','PC 保管庫を見る')+b('pcSettings','この PC の設定・接続診断'):'')+'</div></section>'+
     '<div class="row">'+b('syncList','‹ すべての楽譜の一覧')+'</div>'+
     (x?'<label class="song-picker">同期する楽譜<select id="syncSong">'+items().map(y=>'<option value="'+esc(y.id)+'" '+(x.id===y.id?'selected':'')+'>'+esc(y.title)+' ・ '+esc(y.part)+'</option>').join('')+'</select></label>':'<p>楽譜を取り込むと、この下で曲ごとに同期を許可できます。</p>')+
     (x?'<section class="pref-row"><div><h3>原本</h3><p>元のファイルと曲名、パート、版情報を送ります。編集譜の送受信は下で別に許可します。</p></div>'+
     help('原本','PC 保管庫への保存・検証はこの PC 内で行います。クラウドに送ると、許可したほかの端末でも取得できます。再送では保存状況も確認します。')+
     (records.map((m,i)=>'<section class="panel"><small>'+esc(m.title)+' · '+esc(m.part)+'</small><br><b>'+m.kind.toUpperCase()+' ・ '+size(m)+'</b><p>'+sync.label(m)+'</p><div class="row">'+
       (sync.desktop()?'<button id="pc'+i+'">PC 保管庫に保存・検証</button>':'')+
       '<button id="send'+i+'">'+(m.allowed?'再送・保存確認':'クラウド同期を許可して送る')+'</button>'+
       (m.allowed?'<button id="cancel'+i+'">同期を解除</button>':'')+'</div></section>').join('')||'<p>同期できる受領原本はありません。</p>')+
       '</section>'+controls(target,draft)+'<p class="hint">同期を解除すると以後の同期が止まります。受付済みの複製と、取得した端末のデータは残ります。</p>':'')+'</div>');
   $('modal').className='preferences';
   const picker=$('syncSong');
   if(picker)picker.onchange=async()=>{
     const next=items().find(y=>y.id===picker.value);
     // Never leave active buttons bound to the previous song under a new label.
     picker.value=x.id;
     if(!next)return;
     const panel=$('modal');
     panel.inert=true;
     try{await show(next,picker)}
     catch(e){notice(e.message)}
     finally{panel.inert=false}
   };
   access(()=>show(x));
   if(target){
     const change=grant=>edits.update(target,d=>({...d,grant}));
     if($('rescue'))run($('rescue'),()=>edits.exclusive(target,async()=>{
       const d=await edits.state(target),pending=d.pending?.revision;
       if(!pending||!d.rejected)return;
       if(!confirm('送信を拒否された版を持ち出し、送信待ちを解除しますか？ 端末の編集は保持し、再同期時は別の版として送ります。'))return;
       const copy=pending.score?readRecord(pending.score):x;
       download(await portable(copy,null),x.title+'-未送信.kanade');
       if(!confirm('持ち出しの保存先とファイルを確認できましたか？ キャンセルすると送信待ちを残します。'))return;
       await edits.update(target,now=>{
         if(now.pending?.revision.id!==pending.id||!now.rejected)throw Error('履歴を開き直してください。');
         return {...now,pending:null,base:null,dirty:true,conflict:false,rejected:false,grant:false,
           archivedSerial:now.serial===d.pending.serial&&!d.pending.replacing?now.serial:null};
       });
       await show(x);
     }));
     if($('editStop'))run($('editStop'),async()=>{await change(false);await show(x)});
     function offerRescue(){
       if(!$('editSave'))return;
       $('editSave').closest('.row').querySelector('#emergency')?.remove();
       const rescue=document.createElement('button');
       rescue.id='emergency';
       rescue.textContent='原本と編集を PC 内に退避';
       $('editSave').after(rescue);
       run(rescue,async()=>{
         await rescuePC(edition(target,x));
         rescue.remove();
         notice('保管庫の Rescue に退避しました。外付けの接続後に PC 保存を再試行してください。');
       });
     }
     if(draft.backupFailed)offerRescue();
     if($('editSave'))run($('editSave'),async()=>{
       try{await prepare(x,false);await show(x)}
       catch(error){
         if(error.status===507)offerRescue();
         throw error;
       }
     });
     run($('editSync'),async()=>{
       const granted=await state(target);
       if(!granted?.allowed)throw Error('先に原本の同期を許可してください。');
       await change(true);
       try{
         if(!granted.accepted)await send(granted);
         const came=await quietly(x,()=>prepare(x,true));
         if($('editSync')&&$('modal').open){await show(x,null,['editSync',came?'新しい編集を受け取りました。':'送受信しました。端末とクラウドは同じ内容です。'])}
       }catch(e){
         if($('editSync')&&$('modal').open){
           await show(x,null,['editSync','再試行待ち　'+e.message]);
         }else notice(e.message);
       }
     });
     for(const local of [true,false]){
       const button=$(local?'pcHistory':'editHistory');
       if(button)run(button,()=>historyView({journal:edits,m:target,x,local,dialog,activate,
         rebuild:()=>edits.exclusive(target,async()=>{await send(target);await edits.rebuild(target,async source=>{
           const other=await state(source);
           if(!other?.allowed||!same(other,source))throw Error('親の原本の同期を許可してから再構築してください。');
           await send(other);
         })})}));
     }
   }
   records.forEach((m,i)=>{
     if($('pc'+i))run($('pc'+i),async()=>{await save(m,await originalFile(m));await show(x)});
     run($('send'+i),async()=>{
       const current=$('send'+i);
       try{await send(m)}catch(e){
         if(current.isConnected&&$('modal').open){await show(x,null,['send'+i,'失敗・再試行待ち　'+e.message])}
         else notice('送信できませんでした。保存と同期から再試行してください。');
         return;
       }
       if(current.isConnected&&$('modal').open){await show(x,null,['send'+i,'送りました。'])}
     });
     if(m.allowed)run($('cancel'+i),async()=>{await update(m,{allowed:false});await edits.update(m,d=>({...d,grant:false}));await show(x)});
   });
   // First the words, then the place: they are part of the length.
   if(said)say(...said);
   place?.();
   // The button that was pressed stays under the finger, however long the words are.
   if(seat!=null)for(const el of [$('modal').querySelector('.sync-scroll'),$('modal')])el.scrollTop+=($(said[0])?.getBoundingClientRect().top??seat)-seat;
 }
 // What another device would see: compare every cloud original and the newest
 // edit with this device. Used by both the song list and the download list.
 async function cloudState(rows,heads){
   const songs=new Map();
   for(const row of rows){
     if(!songs.has(row.song))songs.set(row.song,{song:row.song,versions:[],heads:heads.filter(h=>h.song===row.song)});
     songs.get(row.song).versions.push(row);
   }
   for(const item of songs.values()){
     const here=items().some(x=>x.id===item.song);
     item.missing=[];
     for(const row of item.versions){
       const m=asset(row);
       if(!same(data.get(key(m)),m)||(await read(m))?.size!==m.size)item.missing.push(row);
     }
     const live=item.heads.filter(h=>!h.deleted),x=items().find(x=>x.id===item.song),m=x&&primary(x),d=m?await edits.state(m):{};
     item.saved=item.versions.every(v=>v.saved)&&item.heads.every(h=>h.saved);
     item.title=live[0]?.title||item.versions[0].title;item.part=live[0]?.part||item.versions[0].part;
     item.state=trashed(item.song)?'trash':!here?'missing':d.conflict||live.length>1?'conflict':
       item.missing.length||live.length===1&&d.base!==live[0].id?'update':d.dirty||d.pending?'waiting':'current';
   }
   return songs;
 }
 const badges={missing:['↓ 未取得','missing'],update:['⟳ 更新あり','update'],conflict:['! 競合','conflict'],waiting:['↑ 送信待ち','waiting'],current:['✓ 取得済み・最新','current'],trash:['この端末のごみ箱','off'],local:['この端末だけ','off'],off:['この端末の変更は未送信','off'],check:['クラウド未確認','off']};
 const badge=(state,label)=>'<span class="sync-badge '+badges[state][1]+'">'+(label??badges[state][0])+'</span>';
 const enabled=x=>{const all=list(x),d=drafts.get(primary(x)?.version);return all.length>0&&all.every(m=>m.allowed)&&!!d?.grant};
 async function turnOn(x){
   if(!sync.signedIn())throw Error('先にログインしてください。');
   await register(x);
   for(const m of list(x))if(!m.allowed||!m.accepted)await send(m);
   const target=primary(x);
   if(!target)throw Error('同期できる原本がありません。');
   await edits.update(target,d=>({...d,grant:true}));
   await renew(x);
 }
 async function turnOff(x){
   for(const m of list(x)){await update(m,{allowed:false});await edits.update(m,d=>({...d,grant:false}))}
 }
 async function renew(x,item){
   await quietly(x,async()=>{
     for(const row of (item?.missing??[]).toSorted((a,b)=>Number(isMusic(b.kind))-Number(isMusic(a.kind))))await receive(row,false,false);
     await prepare(x,true);
   });
 }
 async function obtain(item){
   for(const row of item.versions.toSorted((a,b)=>Number(isMusic(b.kind))-Number(isMusic(a.kind))))await receive(row,false,false);
 }
 async function remotePreview(item,parent){
   const scan=item.versions.find(v=>!isMusic(v.kind)),head=item.heads.find(h=>!h.deleted);
   const file=scan?await sync.retrieve(asset(scan)):null;
   const source=head&&item.versions.find(v=>v.version===head.version);
   const score=source?readRecord((await fetchEdition(asset(source),head)).score):null;
   if(!file&&!score)throw Error('この曲は取得すると表示できます。');
   return preview({title:item.title,part:item.part+'　·　クラウドの内容（端末には保存していません）',file,score},parent);
 }
 const onceOn=song=>['travel-on',song];
 /** A PC taken along keeps itself up to date. Each song is switched on once,
  *  so that one the user switched off stays off. Returns what went wrong. */
 async function follow(){
   if(!db()||!sync.travelling()||!sync.signedIn())return [];
   const rows=await sync.cloudList(),heads=await shelf(),failed=[],news=[];
   await io(db(),(s,f,t)=>t.put({rows,heads},'shelf'));
   const cloud=await cloudState(rows,heads),decided=song=>io(db(),(s,f,t)=>t.get(onceOn(song))),decide=song=>io(db(),(s,f,t)=>t.put(true,onceOn(song)));
   const attempt=async(title,fn)=>{if(!sync.signedIn())return;try{await fn();news.push(title)}catch(e){failed.push(title+'（'+e.message+'）')}};
   for(const item of cloud.values())if(item.state==='missing')await attempt(item.title,()=>obtain(item));
   for(const x of [...items()]){
     if(!list(x).length&&!x.file||trashed(x.id)||await decided(x.id))continue;
     await attempt(x.title,async()=>{await turnOn(x);await decide(x.id)});
   }
   for(const x of [...items()]){
     if(!enabled(x))continue;
     const item=cloud.get(x.id),m=primary(x),d=await edits.state(m);
     if(d.conflict)continue;
     if(item)for(const v of item.versions){const known=list(x).find(k=>k.version===v.version);if(known&&v.saved&&!known.saved){await update(known,{saved:true});news.push(x.title)}}
     // A score that is open is handed in, but never changed under the hand.
     const mine=d.dirty||d.pending,head=item?.heads.find(h=>!h.deleted),behind=item?.state==='update'||!!head&&d.base!==head.id;
     if(mine&&!behind&&opened()===x)await attempt(x.title,()=>prepare(x,true));
     else if((mine||behind)&&opened()!==x)await attempt(x.title,()=>renew(x,item));
     else if(head?.saved&&!d.saved&&d.base===head.id){await edits.update(m,n=>n.base===head.id?{...n,saved:true}:n);news.push(x.title)}
   }
   // The shelf shows where each song has got to. A score on the desk is left alone.
   if(news.length&&document.body.classList.contains('on-shelf'))render();
   return failed;
 }
 let remote=null;
 // One list decides what is kept in the cloud, song by song.
 async function overview(filter='all'){
   if(!db())throw Error('一時モードです。');
   dialog('設定',tabs(true)+'<div class="sync-scroll"><section class="pref-row"><div><h3>アカウント</h3></div>'+footer+'</section>'+
     '<p class="hint">オンにした曲だけ、原本・編集譜・書き込みをクラウドに送り、ほかの端末で開けるようにします。オフの曲は、取得はできますが、この端末での変更は送りません。クラウドの複製は残ります。</p>'+
     '<div class="sync-filters" role="group" aria-label="表示する楽譜"></div><div class="row sync-bulk"></div><div class="sync-list" aria-live="polite"></div>'+
     '<div class="row">'+(sync.desktop()?b('vault','PC 保管庫を見る')+b('pcSettings','この PC の設定・接続診断'):'')+b('cloud','版ごとに取得・削除')+'</div></div>');
   $('modal').className='preferences';
   access(()=>overview(filter));
   const pane=$('modal').querySelector('.sync-list'),chips=$('modal').querySelector('.sync-filters'),bulk=$('modal').querySelector('.sync-bulk'),msg=$('receiptMsg');
   const alive=()=>pane.isConnected&&$('modal').open;
   let busy=false;
   async function work(label,fn){
     if(busy)return;
     busy=true;pane.inert=bulk.inert=true;msg.textContent=label;
     let error='';
     try{await fn()}catch(e){error='失敗・再試行できます　'+e.message}
     busy=false;
     render();
     if(!alive()){if(error)notice(error);return}
     pane.inert=bulk.inert=false;
     await refresh(error);
   }
   async function refresh(error=''){
     if(sync.signedIn())try{
       const [rows,heads]=[await sync.cloudList(),await shelf()];
       remote={rows,heads};await io(db(),(s,f,t)=>t.put(remote,'shelf'));
     }catch(e){error||='クラウドを確認できません。'+e.message}
     else remote=await io(db(),(s,f,t)=>t.get('shelf')).catch(()=>null);
     if(!alive())return;
     await paint();
     msg.textContent=error;
   }
   async function paint(){
     const cloud=remote?await cloudState(remote.rows,remote.heads):new Map(),rows=[];
     for(const x of items()){
       const item=cloud.get(x.id),on=enabled(x);
       const state=!item?(on?(sync.signedIn()?'waiting':'check'):'local'):!on&&item.state==='waiting'?'off':item.state;
       rows.push({x,item,on,state,title:x.title,part:x.part});
     }
     for(const item of cloud.values())if(!items().some(x=>x.id===item.song))rows.push({item,on:false,state:item.state,title:item.title,part:item.part});
     if(!alive())return;
     const kinds={all:['すべて',()=>true],on:['同期中',r=>r.on],need:['取得・更新が必要',r=>['missing','update','conflict','waiting'].includes(r.state)],local:['この端末だけ',r=>r.x&&!r.item]};
     if(!kinds[filter])filter='all';
     chips.innerHTML=Object.entries(kinds).map(([k,[label,test]])=>'<button type="button" data-filter="'+k+'" aria-pressed="'+(k===filter)+'" class="'+(k===filter?'on':'')+'">'+label+' '+rows.filter(test).length+'</button>').join('');
     for(const el of chips.children)el.onclick=()=>{filter=el.dataset.filter;paint()};
     const missing=rows.filter(r=>r.state==='missing'),stale=rows.filter(r=>r.x&&(r.state==='update'||r.on&&r.state==='waiting'));
     bulk.innerHTML=(missing.length?'<button type="button" id="getAll">未取得 '+missing.length+' 曲をまとめて取得</button>':'')+(stale.length?'<button type="button" id="renewAll">'+stale.length+' 曲を最新にする</button>':'')+'<button type="button" id="recheck">状態を確認し直す</button>';
     // Without permission to send, an update is only received.
     const refreshed=async r=>{
       if(r.on)return renew(r.x,r.item);
       await quietly(r.x,()=>obtain(r.item));
     };
     const many=(list,fn)=>async()=>{
       const failed=[];
       for(const [i,r] of list.entries()){msg.textContent=(i+1)+' / '+list.length+'　'+r.title;try{await fn(r)}catch(e){failed.push(r.title+'（'+e.message+'）')}}
       if(failed.length)throw Error(failed.join('、'));
     };
     if($('getAll'))$('getAll').onclick=()=>work('取得しています…',many(missing,r=>obtain(r.item)));
     if($('renewAll'))$('renewAll').onclick=()=>work('同期しています…',many(stale,refreshed));
     $('recheck').onclick=()=>work('確認しています…',async()=>{});
     const shown=rows.filter(kinds[filter][1]);
     pane.innerHTML=shown.map(r=>'<article class="sync-row'+(r.x&&r.x===opened()?' current':'')+'"><div class="sync-name"><strong>'+esc(r.title)+'</strong><small>'+esc(r.part)+(r.x&&r.x===opened()?'　·　開いている楽譜':'')+'</small></div>'+
       '<div class="sync-state">'+badge(r.state)+(r.item?'<small>'+(r.item.saved?'自宅 PC に保存済み':'自宅 PC への保存待ち')+'</small>':'')+'</div>'+
       '<label class="switch">'+(r.x?'<input type="checkbox" role="switch" aria-label="'+esc(r.title)+'を同期する"'+(r.on?' checked':'')+'><span>'+(r.on?'同期する':'同期しない')+'</span>':'<span>端末にありません</span>')+'</label>'+
       '<div class="row"><button type="button" class="look">プレビュー</button>'+
       (r.state==='missing'?'<button type="button" class="get prime">取得する</button>':stale.includes(r)?'<button type="button" class="renew prime">'+(r.state==='update'?'更新を取得':'今すぐ同期')+'</button>':'')+
       (r.x?b('sync:'+r.x.id,'詳細・履歴'):'')+'</div></article>').join('')||'<p>該当する楽譜はありません。</p>';
     [...pane.querySelectorAll('.sync-row')].forEach((el,i)=>{
       const r=shown[i],box=el.querySelector('input');
       if(box)box.onchange=()=>{
         const on=box.checked;
         if(on&&!sync.signedIn()){box.checked=false;msg.textContent='クラウドにログインすると同期できます。';return}
         work(r.title+(on?' を送っています…':' の同期を止めています…'),()=>on?turnOn(r.x):turnOff(r.x));
       };
       el.querySelector('.look').onclick=()=>{
         if(r.x)return peek(r.x,'syncList:'+filter);
         work('読み込んでいます…',()=>remotePreview(r.item,'syncList:'+filter));
       };
       if(el.querySelector('.get'))el.querySelector('.get').onclick=()=>work(r.title+' を取得しています…',()=>obtain(r.item));
       if(el.querySelector('.renew'))el.querySelector('.renew').onclick=()=>work(r.title+' を同期しています…',()=>refreshed(r));
     });
   }
   await paint();
   await refresh();
 }
 function browse(fromPC){
   dialog(fromPC?'PC 保管庫':'クラウドから取得','<p>曲または演奏会を選んで原本と編集譜を保存します。未送信の編集は端末に残します。</p>'+footer+
     '<button id="refresh">一覧を更新</button><p id="space"></p><div id="concerts"></div><div id="versions"></div>');
   if(!fromPC)access(()=>browse(false));
   const target=$('versions');
   run($('refresh'),async()=>{
     const {versions:rows,skipped=[]}=fromPC?await sync.localList():{versions:await sync.cloudList()};
     const heads=fromPC?[]:await shelf();
     const estimate=await navigator.storage?.estimate?.().catch(()=>null);
     const space=estimate?.quota?estimate.quota-estimate.usage:null;
     if(!fromPC)await io(db(),(s,f,t)=>t.put({rows,heads},'shelf'));
     if(!target.isConnected)return;
     $('space').textContent='端末の空き目安　'+(space==null?'不明':size({size:space}))+'　必要量は原本と編集データの概算です。';
     $('concerts').replaceChildren();
     const groups=new Map(),ready=new Set(),amount=new Map();
     for(const row of rows){
       const versions=heads.filter(h=>h.song===row.song);
       const lead=versions.find(h=>!h.deleted);
       const m=asset(row),d=await edits.state(m);
       if(same(data.get(key(m)),m)&&(await read(m))?.size===m.size&&
          (!versions.length||versions.length===1&&d.base===lead?.id))ready.add(m.version);
       amount.set(m.version,m.size+versions.reduce((a,v)=>a+v.size,0));
       if(lead?.concert&&lead.concert!=='未分類'){
         if(!groups.has(lead.concert))groups.set(lead.concert,new Set());
         groups.get(lead.concert).add(m.song);
       }
     }
     if(!target.isConnected)return;
     target.textContent=rows.length?'':'原本はありません。';
     if(skipped.length){
       const warn=document.createElement('p');
       warn.className='hint';
       warn.textContent='読めない版 '+skipped.length+' 件を一覧から外しました。保管庫のフォルダー '+skipped.map(s=>s.slice(0,8)).join('、')+'… の version.json を確認してください。フォルダーは変更していません。';
       target.append(warn);
     }
     // Build the editing copy before attaching a PDF for the same song.
     rows.sort((a,b)=>Number(isMusic(b.kind))-Number(isMusic(a.kind)));
     for(const [name,songs] of groups){
       const selected=rows.filter(r=>songs.has(r.song));
       const bytes=selected.reduce((a,r)=>a+(ready.has(r.version)?0:amount.get(r.version)),0);
       const group=document.createElement('button');
       group.textContent=name+' · '+songs.size+' 曲 · 残り '+size({size:bytes})+'　まとめて保存';
       $('concerts').append(group);
       run(group,async()=>{
         if(space!=null&&space<bytes)throw Error('端末の空き容量が不足しています。未送信の変更は削除しません。');
         for(const row of selected)if(!ready.has(row.version))await receive(row,fromPC,false);
         browse(fromPC);
       });
     }
     const stateOf=row=>ready.has(row.version)?'current':items().some(x=>x.id===row.song)?'update':trashed(row.song)?'trash':'missing';
     const order=['missing','update','trash','current'],titles={missing:'まだ取得していません',update:'取得済み・新しい内容があります',trash:'この端末のごみ箱にあります',current:'取得済み'};
     rows.sort((a,b)=>order.indexOf(stateOf(a))-order.indexOf(stateOf(b)));
     let section;
     for(const row of rows){
       const m=asset(row),state=stateOf(row);
       if(state!==section){
         section=state;
         const heading=document.createElement('h3');heading.className='version-heading '+state;
         heading.textContent=titles[state]+'　'+rows.filter(r=>stateOf(r)===state).length+' 件';target.append(heading);
       }
       if(!fromPC&&same(data.get(key(m)),m))await update(m,{accepted:true,saved:!!row.saved});
       const button=document.createElement('button');
       const lead=heads.find(h=>h.version===m.version);
       const editsForSong=heads.filter(h=>h.song===m.song);
       const editState=editsForSong.length?' · 編集 '+(editsForSong.length>1?'競合・':'')+
         (editsForSong.every(h=>h.saved)?'PC 保存済み':'PC 未反映'):'';
       button.textContent=(lead?.title||m.title)+' · '+(lead?.part||m.part)+' · '+m.kind+' · '+size({size:amount.get(m.version)})+
         (ready.has(m.version)?' · 端末に保存済み':'')+(lead?.deleted?' · 編集は削除済み':'')+'　'+'原本 '+(fromPC||row.saved?'PC 保存済み':'クラウド受付済み・PC 未反映')+editState+(state==='current'?'　もう一度取得':'　取得');
       button.classList.add('version-row',state);button.insertAdjacentHTML('afterbegin',badge(state==='current'&&fromPC?'current':state,state==='current'?'✓ 取得済み':undefined));
       if(!isMusic(m.kind)&&!items().some(x=>x.id===m.song)&&rows.some(r=>r.song===m.song&&isMusic(r.kind))){
         button.disabled=true;
         button.textContent+='（先に MusicXML を取得）';
       }else run(button,()=>receive(row,fromPC));
       target.append(button);
       if(!fromPC&&eraseCloud&&rows.find(r=>r.song===m.song)===row){
         const remove=document.createElement('button');remove.textContent='クラウドから削除';remove.className='danger';
         run(remove,async()=>{if(await eraseCloud({id:m.song,title:m.title}))browse(false)});
         target.append(remove);
       }
     }
   });
   if(fromPC||sync.signedIn())$('refresh').click();
   else io(db(),(s,f,t)=>t.get('shelf')).then(cache=>{
     if(!cache||!target.isConnected)return;
     target.textContent='前回取得した棚（再取得にはログインが必要です）';
     for(const row of cache.rows){
       const p=document.createElement('p'),m=asset(row);
       p.textContent=(cache.heads.find(h=>h.version===m.version)?.title||m.title)+' · '+m.part+' · '+size(m);
       target.append(p);
     }
   }).catch(()=>{});

 }
 async function beforeUpgrade(){
   if(!db()||document.querySelector('.record-bar'))throw Error('録音を終了し、端末への保存を確認してください。');
   await edits.beforeUpgrade();
 }
 return {beforeUpgrade,follow,overview,access,suspend,republish,stages,
   async enableJob(x){
     const m=primary(x);
     if(!sync.signedIn()||!m)throw Error('「設定」→「保存と同期」でログインしてください。');
     if(!m.allowed||!m.accepted)await send(m);
     await edits.update(m,d=>({...d,grant:true}));
   },store,status,show,browse,list,prepare,removable,remember:edits.remember,current:edits.current,guardSong:edits.guardSong,
   async write(x,snapshot){
     await edits.write(primary(x),x,x,snapshot);
     const marker=document.querySelector('#top .state');
     if(marker&&marker.dataset.song===x.id)marker.textContent=status(x);
   },
   xmlFile(x){
     const m=list(x).find(m=>isMusic(m.kind));
     return m?read(m):Promise.resolve(null);
   },
   async load(){
     for(const m of await transfers(db()))data.set(key(m),m);
     const draftsByVersion=await io(db(),(s,f,t)=>t.getAll(IDBKeyRange.bound(['draft'],['draft',[]])));
     for(const d of draftsByVersion)drafts.set(d.version,d);
   },
   async remove(x){
     await removable(x);
     const all=list(x);
     await io(db(),(s,f,t)=>{
       edits.guardSong(s,x.id);
       s.delete(x.id);f.delete(x.id);t.delete(['trash',x.id]);
       f.delete(IDBKeyRange.bound(['job-xml',x.id],['job-xml',x.id,[]]));
       t.delete(['practice',x.id]);
       t.delete(IDBKeyRange.bound(['recognition-draft',x.id],['recognition-draft',x.id,[]]));
       t.delete(IDBKeyRange.bound(['journal',x.id],['journal',x.id,[]]));
       t.delete(IDBKeyRange.bound(['journal-pending',x.id],['journal-pending',x.id,[]]));
       f.delete(IDBKeyRange.bound(['take',x.id],['take',x.id,[]]));
       t.delete(['jobs',x.id,'xml']);
       if(x.sourceId)t.delete(['jobs',x.id,x.sourceId]);
       for(const m of all){
         t.delete(['jobs',x.id,m.version]);
         t.delete(draftKey(m));t.delete(transferKey(m));f.delete(fileKey(m));
       }
     });
     for(const m of all)data.delete(key(m));
   }
 };
}
