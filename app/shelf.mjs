import {cloud,signedIn} from './sync.mjs';
import {io} from './storage.mjs';
import {esc} from './score.mjs';
import {button} from './ui.mjs';
import {folderPick} from './music-shelf.mjs';

// The trash flag hides a complete local record, including pending versions,
// practice takes and unsubmitted Yui drafts. A remote event never deletes it.
export function shelfTools({db,items,originals,notice,dialog,remove,restore}){
 const trash=new Map(),removed=new Map();
 const all=()=>[...items(),...trash.values()];
 async function load(list){
   const keys=await io(db(),(s,f,t)=>t.getAllKeys(IDBKeyRange.bound(['trash'],['trash',[]])));
   const hidden=new Set(keys.map(k=>k[1]));
   for(const x of list)if(hidden.has(x.id))trash.set(x.id,x);
   const records=await io(db(),(s,f,t)=>t.getAll(IDBKeyRange.bound(['erased'],['erased',[]])));
   for(const row of records)removed.set(row.song,row);
   return list.filter(x=>!hidden.has(x.id));
 }
 async function hide(x){
   await originals.suspend(x,true);
   trash.set(x.id,x);remove(x);
 }
 async function show(x){
   await io(db(),(s,f,t)=>t.delete(['trash',x.id]));
   trash.delete(x.id);restore(x);
 }
 async function remember(row){
   await io(db(),(s,f,t)=>{t.put(row,['erased',row.song]);t.delete('shelf')});
   removed.set(row.song,row);
 }
 let checking=false;
 async function check(){
   if(checking||!signedIn()||!db())return;
   checking=true;
   try{
     const records=await (await cloud('erased')).json();
     if(records.some(r=>r.pending))notice('削除処理が残っています。音楽棚で削除状況を再確認すると再試行します。');
     for(const row of records){
       if(!signedIn())return;
       const x=all().find(x=>x.id===row.song);
       if(!x||removed.get(x.id)?.stamp===row.stamp)continue;
       const move=!trash.has(x.id)&&confirm('別の端末で「'+x.title+'」がクラウドから削除されました。この端末でもごみ箱へ移しますか？\nOK でごみ箱へ、キャンセルで端末に残します。未送信の変更も保持します。');
       if(move)await hide(x);
       else await originals.suspend(x,false);
       await remember(row);
     }
   }catch(e){if(signedIn()&&e.status!==403)notice('クラウドの削除状況を確認できません。「音楽棚」で再確認できます。')}
   finally{checking=false}
 }
 async function erase(x){
   if(!signedIn())throw Error('「設定」→「保存と同期」でログインしてください。');
   const data=await (await cloud('inventory/'+x.id)).json();
   if(!data.versions.length){await check();return notice('クラウドに原本がありません。')}
   if(!confirm('「'+x.title+'」のクラウド原本 '+data.versions.length+' 件とすべての編集履歴・書き込み・結の依頼と結果を完全に削除します。クラウドからは取り消せません。端末と PC 保管庫には残ります。続けますか？'))return;
   const row=await (await cloud('erase/'+x.id,JSON.stringify(data))).json();
   const local=all().find(y=>y.id===x.id);
   if(local)await originals.suspend(local,false);
   await remember(row);
   notice('クラウドから削除し、端末のコピーを残しました。');
   return true;
 }
 function organize(x){
   const erased=removed.has(x.id);
   dialog('棚の整理　'+x.title,'<p>'+esc(x.concert)+' ・ '+esc(x.part)+'</p><div class="row">'+
     button('metadata:'+x.id,'曲名・演奏会・分類を編集')+
     (!x.file?button('attachHere:'+x.id,'この曲に原譜を追加'):'')+
     button('sync:'+x.id,'保存と同期')+'</div>'+folderPick(x.id)+'<h3>この端末</h3><p>ごみ箱から編集・書き込みも戻せます。PC 保管庫の正本とバックアップは残ります。</p>'+
     button('delete:'+x.id,'ごみ箱へ移す')+'<h3>クラウド</h3>'+
     (erased?'<p>削除済み。端末の内容を新しい曲として送信できます。</p>'+button('republish:'+x.id,'クラウドに戻す'):
     '<p>同期したすべての原本・編集・結の結果が削除対象です。</p>'+button('eraseCloud:'+x.id,'クラウドから完全に削除',false,'','danger')));
 }
 function recycle(){
   dialog('この端末のごみ箱','<p>戻した曲はこの端末に残ります。クラウドへ送るには「整理」から操作してください。</p>'+
     ([...trash.values()].map(x=>'<div class="panel"><strong>'+esc(x.title)+'</strong> ・ '+esc(x.part)+'<div class="row">'+
       button('recover:'+x.id,'棚に戻す')+button('purge:'+x.id,'端末から完全に削除',false,'','danger')+'</div></div>').join('')||'<p>ごみ箱は空です。</p>'));
 }
 async function action(op,id){
   const x=all().find(x=>x.id===id);
   if(op==='trash')return recycle();
   if(op==='checkRemoved')return check();
   if(!x)throw Error('棚を開き直してください。');
   if(op==='organize')return organize(x);
   if(op==='delete'&&confirm('「'+x.title+'」をこの端末のごみ箱へ移しますか？ クラウドには残ります。'))return hide(x);
   if(op==='recover'&&trash.has(id))return show(x);
   if(op==='purge'&&trash.has(id)&&confirm('「'+x.title+'」の端末コピーと書き込み・練習履歴・録音を完全に削除します。取り消せません。')){
     await originals.remove(x);trash.delete(id);recycle();
   }
   if(op==='eraseCloud')return erase(x);
   if(op==='republish'&&removed.has(id)){
     if(!confirmed(x))return;
     await originals.republish(x);
     notice('新しい曲として送信しました。他の端末では「クラウドから取得」で戻せます。');
   }
 }
 function confirmed(x){
   return confirm('「'+x.title+'」を新しい曲として棚とクラウドに追加します。端末にある原本（MusicXML・PDF・画像）、現在の編集・書き込みを送ります。削除前の曲や結の履歴は変更しません。');
 }
 return {load,action,check,erase,trash,removed};
}
