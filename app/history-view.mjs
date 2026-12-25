import {help} from './preferences.mjs';
import {name,esc} from './score.mjs';
import {readRecord} from './document.mjs';
import {applyEdition,boundScore,localHistory,index,fetchEdition,summary} from './editions.mjs';
import {download,portable} from './transfer.mjs';
import {desktop} from './sync.mjs';

const $=id=>document.getElementById(id);
export function controls(m,d){
 if(!m)return '';
 return '<section class="panel edits"><h3>編集譜・書き込み</h3>'+help('編集譜の同期','同期はクラウドと送受信します。競合したら履歴でどちらの編集を残すか確認できます。PC 保存はローカルの版を作り、世代別バックアップで以前の版を確認できます。')+'<p id="editStatus">'+esc(summary(d))+'</p>'+
   '<p class="hint">校訂・枠・全ての書き込み・分類・編集版にコピーした合奏履歴を含みます。原本とは別に許可し、同期ボタンで送受信します。</p><div class="row">'+
   '<button id="editSync" class="prime">'+(d.grant?'編集を同期・再送':'編集の同期も許可して送受信')+'</button>'+
   (d.rejected&&d.pending?'<button id="rescue">送信待ちを持ち出して解除</button>':'')+
   (d.grant?'<button id="editStop">編集の同期を解除</button><button id="editHistory">同期履歴・競合</button>':'')+
   (desktop()?'<button id="editSave">PC に編集を保存</button><button id="pcHistory">世代別バックアップ</button>':'')+'</div></section>';
}
function ensembleDiff(x,c){
 if(JSON.stringify(x.ensemble)===JSON.stringify(c.ensemble))return '';
 const pitch=([p,a])=>name({p,a});
 const describe=v=>{
   if(!v)return '履歴なし';
   const {undo,redo}=v.draft;
   const tail=undo.slice(-3).map(p=>'原文の音 '+(p.serial+1)+' '+(p.kind==='staff'?'五線 '+p.from+' → '+p.to:
     pitch(p.from)+' → '+pitch(p.to)));
   return '変更 '+undo.length+' 件・やり直し '+redo.length+' 件 '+tail.join('、');
 };
 return '合奏譜の履歴が異なります。'+(x.ensemble&&c.ensemble&&x.ensemble.hash!==c.ensemble.hash?'原文も異なります。':'')+
   '\n端末　'+describe(x.ensemble)+'\nこの版　'+describe(c.ensemble)+'\n';
}
function diff(x,c){
 const changed=c.measures.flatMap((bar,i)=>JSON.stringify(x.measures[i])!==JSON.stringify(bar)?[i+1]:[]);
 const previous=new Map(x.notes.map(a=>[a.id,JSON.stringify(a)]));
 const notes=c.notes.filter(n=>previous.get(n.id)!==JSON.stringify(n)).length;
 const events=bar=>bar?.events.map(n=>name(n)+' '+(n.tri?'3連・':'')+
   ({1.5:'付点8分',0.75:'付点16分',0.0078125:'1024分',0.015625:'512分',0.03125:'256分',0.0625:'128分',0.125:'64分',0.25:'32分',0.5:'16分',1:'8分',2:'4分',3:'付点4分',4:'2分',6:'付点2分',8:'全'}[n.d]||'')).join('、')||'なし';
 const example=changed.slice(0,3).map(i=>'第 '+i+' 小節\n端末　'+events(x.measures[i-1])+'\nこの版　'+events(c.measures[i-1]));
 return ensembleDiff(x,c)+(changed.length?'変更小節 '+changed.slice(0,12).join('、')+(changed.length>12?'…':''):'共通範囲は同じ')+
   '　全 '+c.measures.length+' 小節・書き込み '+c.notes.length+' 件（追加・変更 '+notes+' 件）\n'+example.join('\n');
}
export async function historyView({journal,m,x,local,dialog,activate,rebuild}){
 if(!local)await journal.permit(m);
 const rows=local?await localHistory({version:m.version}):await index(m);
 const heads=rows.filter(r=>r.head);
 const d=await journal.state(m);
 dialog(local?'世代別バックアップ':'同期履歴・競合',
   '<h3>'+esc(x.title)+'</h3><p>'+esc(summary(d))+'</p>'+
   (heads.length>1?'<p class="hint">競合しています。採用前に各版を持ち出せます。採用後も元の版は履歴に残ります。</p>':'')+
   '<p role="status" id="historyStatus"></p><div id="historyRows"></div>');
 const pane=$('historyRows'),msg=$('historyStatus');
 if(!rows.length)pane.textContent='履歴はありません。';
 const action=(where,label,fn)=>{
   const button=document.createElement('button');
   button.textContent=label;where.append(button);
   button.onclick=async()=>{
     pane.inert=true;msg.textContent='確認中…';
     try{await fn();msg.textContent=''}catch(e){msg.textContent=e.message}
     finally{pane.inert=false}
   };
 };
 for(const [i,row] of [...rows.entries()].reverse()){
   const box=document.createElement('section');box.className='panel';
   box.innerHTML='<strong>第 '+(i+1)+' 版 · '+(row.deleted?'削除記録':esc(row.title))+'</strong><p class="hint">'+
     (row.source?esc(row.source.kind.toUpperCase())+' · ':'')+(row.local?'PC 限定 ':row.head?'現行版 <span>·</span> ':'')+(row.id===d.base?'端末の基準 ':'')+(local||row.saved?'PC 保存済み':'PC 未反映')+'</p>';
   pane.append(box);
   if(!row.deleted)action(box,'差分・復元',async()=>{
     if(!local)await journal.permit(m);
     const e=await fetchEdition(m,row,local,local);
     const c=readRecord(e.score);
     const info=document.createElement('p');
     info.style.whiteSpace='pre-wrap';info.textContent=diff(x,c);
     box.querySelector('button').remove();box.append(info);
     action(box,'この版を持ち出す',async()=>download(await portable(c,null),c.title+'-'+(i+1)+'.kanade'));
     action(box,local?'端末に復元':'この版を採用',async()=>{
       if(!confirm(local?'端末の編集譜をこの版に戻しますか？':'この版を採用して同期しますか？ 変更前の版は履歴に残ります。'))return;
       if(local){
         const now=await journal.state(m);
         if(now.pending||now.dirty&&!now.pc)throw Error('端末の編集を PC に保存してから復元してください。');
         const restored=boundScore(m,x,e);
         await journal.write(m,restored,x);
         applyEdition(x,restored);
       }else await journal.exclusive(m,()=>journal.resolve(m,x,e,heads));
       $('modal').close();await activate(x);
     });
   });
 }
 if(!local&&heads.some(r=>!r.deleted))action(pane,'同期先で編集を削除',async()=>{
   if(!confirm('編集を削除済みにしますか？ 原本、端末の内容、過去の履歴は削除しません。'))return;
   await journal.exclusive(m,()=>journal.resolve(m,x,null,heads));
   $('modal').close();
 });
 if(local&&d.grant)action(pane,'PC 保存版で同期先を再構築',async()=>{
   if(!confirm('受付中の編集を先に退避し、同期を許可した履歴を補います。続けますか？'))return;
   await rebuild();$('modal').close();
 });
}
