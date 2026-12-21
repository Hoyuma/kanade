import {musicText} from './mxl.mjs';
import {journal,draftKey,shelf} from './editions.mjs';
import {controls,historyView} from './history-view.mjs';
import {isMusic,asset,same} from './asset.mjs';
import {io,transfers,transferKey,fileKey} from './storage.mjs';
import {record,createScore,hydrate,validate} from './document.mjs';
import {study,esc} from './score.mjs';
import {indexMusic,firstReadable,linkSource} from './exchange.mjs';
import * as sync from './sync.mjs';
import {button as b} from './ui.mjs';

export function receipts({db,items,dialog,render,notice,activate}){
 const data=new Map(),drafts=new Map();
 const edits=journal(db,notice,(m,d)=>drafts.set(m.version,d));
 const primary=x=>list(x).find(m=>x.sourceId?m.version===x.sourceId:isMusic(m.kind));
 async function prepare(x,remote,options){
   let m=primary(x);
   if(!m)throw Error('先に原本を選んでください。');
   return edits.exclusive(m,async()=>{
     if(remote){
       await edits.permit(m);
       if(sync.desktop()&&(!m.pc||!m.saved)){await send(m);m=await state(m)}
       const revision=await edits.synchronize(m,x,options);
       if(!m.saved){
         const found=(await sync.cloudList()).find(r=>same(r,m));
         if(found?.saved)m=await update(m,{saved:true});
       }
       return {m,revision};
     }
     if(!sync.desktop())throw Error('PC の通常版で実行してください。');
     m=await save(m,await read(m));
     return {m,revision:await edits.checkpoint(m,x)};
   });
 }
 async function removable(x){
   await edits.current(x);
   for(const m of list(x)){
     const d=await edits.state(m);
     if(d.pending||d.conflict||d.dirty&&(!d.pc||d.grant)||m.allowed&&!m.accepted)
       throw Error('未送信の変更または競合があります。保存と同期で確認してください。');
   }
 }

 const $=id=>document.getElementById(id);
 const size=m=>m.size<1048576?Math.ceil(m.size/1024)+' KiB':(m.size/1048576).toFixed(2)+' MiB';
 const key=m=>JSON.stringify(transferKey(m));
 const list=x=>[...data.values()].filter(m=>m.song===x.id);
 const state=m=>io(db(),(s,f,t)=>t.get(transferKey(m)));
 const read=m=>io(db(),(s,f)=>f.get(fileKey(m)));
 const status=x=>{
   if(!db())return '一時モード';
   if(edits.failures.has(x.id))return '端末への保存失敗';
   const all=list(x),m=all.find(m=>m.allowed&&!m.saved)||all.find(m=>!isMusic(m.kind))||all[0];
   const d=drafts.get(primary(x)?.version);
   if(d?.conflict)return '編集の競合';
   if(d?.deleted)return '編集は削除済み';
   if(d?.grant&&m?.accepted){
     if(d.dirty||d.pending)return '編集 送信待ち';
     if(d.base)return d.saved?'編集 PC 保存済み':'編集 PC 未反映';
   }
   return sync.label(m);
 };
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
   if(previous&&isMusic(previous.kind)&&x.sourceId){
     const draft=await edits.state(previous);
     if(draft.pending||draft.conflict||draft.grant&&draft.dirty)throw Error('先に MusicXML の未送信・競合を解決してください。');
   }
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
   edits.remember(x);
   if(sync.desktop()){
     try{m=await save(m,file)}catch{notice('端末に保存しました。PC 保管庫は「保存と同期」から再試行してください。')}
     // The chosen staff and voice are local edition data, absent from the immutable original.
     if(fresh&&!meta&&m.pc&&isMusic(m.kind)&&x.measures[0].xmlLink){
       try{await edits.exclusive(m,()=>edits.checkpoint(m,x))}
       catch{notice('原本は PC 保存済み。選択した声部は「保存と同期」から再保存してください。')}
     }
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
   if(sync.desktop()&&!reply.saved){
     await sync.acknowledge(await state(m));
     await update(m,{saved:true});
   }
 }
 async function receive(row,fromPC,open=true){
   const m=asset(row),old=items().find(x=>x.id===m.song);
   if(old)await edits.current(old);
   const known=await state(m);
   const xml=isMusic(m.kind);
   const attach=old&&!known&&!xml&&!old.sourceId&&list(old).some(v=>isMusic(v.kind));
   if(old&&!same(known,m)&&!attach)throw Error('同じ曲の別の版があります。既存の編集は置き換えません。');
   if(attach){
     const prev=await edits.state(primary(old));
     if(prev.dirty||prev.conflict||prev.pending)throw Error('MusicXML の変更を先に保存・同期してください。');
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
       if(!row.saved){
         await sync.acknowledge(await state(m));
         await update(m,{saved:true});
       }
     }
   }
   if(primary(x)?.version===m.version&&(fromPC||!known||known.allowed)){
     await edits.receive(m,x,fromPC,!old||attach);
   }
   if(open){$('modal').close();await activate(x)}
   return x;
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
   if(x.file&&!list(x).some(m=>!isMusic(m.kind))){
     // K01 imports stay local. Merely viewing the dialog must not copy them out.
     const m=await sync.original(x,await io(db(),(s,f)=>f.get(x.id)));
     await io(db(),(s,f,t)=>t.add(m,transferKey(m)));
     data.set(key(m),m);edits.remember(x);
   }
   const records=list(x),target=primary(x),draft=target&&await edits.state(target);
   dialog('保存と同期','<h3>'+esc(x.title)+'</h3><p>原本の送信には曲名、パートと版情報を含みます。</p>'+
     (records.map((m,i)=>'<section class="panel"><small>'+esc(m.title)+' · '+esc(m.part)+'</small><br><b>'+m.kind.toUpperCase()+' ・ '+size(m)+'</b><p>'+sync.label(m)+'</p><div class="row">'+
       (sync.desktop()?'<button id="pc'+i+'">PC 保管庫に保存・検証</button>':'')+
       '<button id="send'+i+'">'+(m.allowed?'再送・保存確認':'クラウド同期を許可して送る')+'</button>'+
       (m.allowed?'<button id="cancel'+i+'">同期を解除</button>':'')+'</div></section>').join('')||'<p>同期できる受領原本はありません。</p>')+
       controls(target,draft)+'<p class="hint">同期解除後も受付済みの複製は残ります。取得済みの端末からも消えません。</p>'+footer+
       '<div class="row">'+b('cloud','クラウドから取得')+(sync.desktop()?b('vault','PC 保管庫を見る'):'')+'</div>');
   access(()=>show(x));
   if(target){
     const change=grant=>edits.update(target,d=>({...d,grant}));
     if($('editStop'))run($('editStop'),async()=>{await change(false);await show(x)});
     if($('editSave'))run($('editSave'),async()=>{await prepare(x,false);await show(x)});
     run($('editSync'),async()=>{
       const granted=await state(target);
       if(!granted?.allowed)throw Error('先に原本の同期を許可してください。');
       await change(true);
       try{
         if(!granted.accepted)await send(granted);
         await prepare(x,true);
         await activate(x);
         if($('modal').open)await show(x);
       }catch(e){
         if($('modal').open){
           await show(x);
           $('receiptMsg').textContent='再試行待ち　'+e.message;
         }else notice(e.message);
       }
     });
     for(const local of [true,false]){
       const button=$(local?'pcHistory':'editHistory');
       if(button)run(button,()=>historyView({journal:edits,m:target,x,local,dialog,activate,
         rebuild:()=>edits.exclusive(target,async()=>{await send(target);await edits.rebuild(target)})}));
     }
   }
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
     if(m.allowed)run($('cancel'+i),async()=>{await update(m,{allowed:false});await edits.update(m,d=>({...d,grant:false}));await show(x)});
   });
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
       const versions=heads.filter(h=>h.version===row.version);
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
     for(const row of rows){
       const m=asset(row);
       if(!fromPC&&same(data.get(key(m)),m))await update(m,{accepted:true,saved:!!row.saved});
       const button=document.createElement('button');
       const lead=heads.find(h=>h.version===m.version);
       button.textContent=(lead?.title||m.title)+' · '+(lead?.part||m.part)+' · '+m.kind+' · '+size({size:amount.get(m.version)})+
         (ready.has(m.version)?' · 端末に保存済み':'')+(lead?.deleted?' · 編集は削除済み':'')+'　'+(fromPC||row.saved?'PC 保存済み':'クラウド受付済み・PC 未反映')+'　取得';
       if(!isMusic(m.kind)&&!items().some(x=>x.id===m.song)&&rows.some(r=>r.song===m.song&&isMusic(r.kind))){
         button.disabled=true;
         button.textContent+='（先に MusicXML を取得）';
       }else run(button,()=>receive(row,fromPC));
       target.append(button);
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
 return {store,status,show,browse,list,prepare,removable,remember:edits.remember,
   async write(x){
     await edits.write(primary(x),x);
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
       s.delete(x.id);f.delete(x.id);
       t.delete(['practice',x.id]);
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
