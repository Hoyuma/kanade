import {cloud,desktop,host,readRole,signedIn,onLogout} from './sync.mjs';
import {clock,kindName,pairCode} from './travel.mjs';

const api=async(op,data={})=>(await cloud(op,JSON.stringify(data))).json();
const make=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el};
const kind=k=>kindName[k]??'端末';
export async function devices(dialog){
 if(!signedIn())return;
 dialog('ユーザーと端末','<div id="directory"></div><p id="directoryMsg" role="status"></p>');
 const root=document.getElementById('directory'),msg=document.getElementById('directoryMsg');
 const modal=root.closest('dialog');
 const live=()=>root.isConnected&&modal.open&&signedIn();
 const stop=onLogout(()=>{if(root.isConnected){root.replaceChildren();modal.close()}stop()});
 modal.addEventListener('close',stop,{once:true});
 let busy=false;
 function button(parent,label,action){
   const b=make('button',label);
   b.type='button';
   b.onclick=async()=>{
     if(busy||!live())return;
     busy=true;b.disabled=true;msg.textContent='';
     try{await action()}catch(e){msg.textContent=e.status===409?'登録内容が変わったか、同じ ID が登録済みです。再確認してください。':e.message}
     finally{busy=false;b.disabled=false}
   };
   parent.append(b);return b;
 }
 function card(title){
   const box=make('section','');box.className='panel identity-card';
   box.append(make('h3',title));root.append(box);return box;
 }
 function field(parent,label,value){
   parent.append(make('small',label),make('code',value));
 }
 // The long numbers are only for telling the administrator, or for looking closer.
 function ids(parent,uid,id){
   const box=make('details','');box.append(make('summary','ユーザー ID と端末 ID'));field(box,'ユーザー ID',uid);field(box,'端末 ID',id);parent.append(box);
 }
 function code(parent,id){const el=make('span',pairCode(id));el.className='device-code';parent.append(make('small','符号'),el)}
 async function mutate(op,data,question){
   if(question&&!confirm(question))return;
   await api(op,data);await refresh();
 }
 async function refresh(){
   const who=await api('who');
   if(!live())return;
   root.replaceChildren();
   const me=card('この端末');
   if(who.name)me.append(make('b',who.name));
   code(me,who.id);ids(me,who.uid,who.id);
   me.append(make('p',who.role?kind(who.role)+(who.admin?' ・ 管理者':''):!who.allowed?'ユーザー未登録または停止中。管理者にユーザー ID をお知らせください。':who.pending?'管理者の承認待ちです。':'端末登録が必要です。'));
   button(me,'ID をコピー',async()=>{await navigator.clipboard.writeText(who.uid+'\n'+who.id);msg.textContent='2 つの ID をコピーしました。'});
   button(me,'一覧を更新',refresh);
   if(!who.role){
     if(who.allowed&&!who.pending)button(me,'この端末を申請',async()=>{const x=desktop()?await readRole():{};await mutate('apply',{kind:!desktop()?'mobile':host()?'pc':'travel',...(x.name?{name:x.name}:{})})}).className='prime';
     return;
   }
   if(who.host)me.append(make('p',who.host.here?'この PC がホスト（正本を置く PC）です。':'ホストは'+(who.host.name?'「'+who.host.name+'」':'別の PC')+'です。'));
   if(who.role==='travel')me.append(make('p','持ち出し用の PC では一覧を見るだけです。承認と切り離しは、ホストかスマホで行います。'));
   const {users,rows}=await api('devices');
   if(!live())return;
   if(who.admin&&desktop()){
     const add=card('PC を足す');
     add.append(make('p','足す PC に同じ奏のセットアップを入れて開き、「持ち出し用にする」を選びます。次の接続先を入れて、同じアカウントでログインしてください。'));
     field(add,'接続先',(await readRole()).origin||'未設定');
     add.append(make('p','この画面に承認待ちが出たら、符号を見比べて承認します。「一覧を更新」で確かめ直せます。'));
   }
   if(who.admin){
     const form=card('ユーザーを追加');
     form.append(make('p','本人の Firebase ユーザー ID を登録します。クラウドの楽譜は別々です。同じ Windows ユーザーやブラウザの保存領域を複数人で共用しないでください。'));
     const uid=make('input','');uid.maxLength=128;uid.placeholder='Firebase UID';uid.setAttribute('aria-label','追加するユーザー ID');
     form.append(uid);
     button(form,'追加',async()=>{
       const value=uid.value.trim();
       if(!/^[a-zA-Z0-9_-]{1,128}$/.test(value))throw Error('ユーザー ID を確認してください。');
       await mutate('adduser',{uid:value},'このユーザーを奏に追加しますか？\n'+value);
     });
     for(const u of users){
       field(form,u.enabled?'利用中':'停止中',u.uid);
       const label=u.enabled?'利用を停止':'利用を再開';
       button(form,label,()=>mutate('setuser',{uid:u.uid,enabled:!u.enabled},label+'しますか？\n'+u.uid+'\n保存済みの端末内データは残ります。'));
     }
   }
   for(const item of rows.sort((a,b)=>a.approved-b.approved)){
     const {uid,id,kind:k}=item;
     const box=card((item.approved?item.host?'':'登録済み ・ ':'承認待ち ・ ')+(k==='pc'&&!item.host&&who.host!==undefined?'PC（以前の登録）':kind(k)));
     // Someone is waiting in front of the other screen.
     if(!item.approved)me.after(box);
     if(item.name)box.append(make('b',item.name));
     if(item.seen)box.append(make('small','最後の通信　'+clock(item.seen)));
     code(box,id);ids(box,uid,id);
     if(id===who.id){box.append(make('small','現在の端末'));continue}
     if(!who.admin)continue;
     if(uid===who.uid&&item.host){box.append(make('small','ホストは切り離せません。'));continue}
     if(!item.approved)button(box,'照合して承認',()=>mutate('approve',{uid,id,kind:k},
       '相手の画面の符号と同じですか？\n\n'+pairCode(id)+(item.name?'\n'+item.name:'')+'\n\n'+kind(k)+' として承認します。')).className='prime';
     button(box,item.approved?'切り離す':'申請を断る',()=>mutate('remove',{uid,id},(item.name||kind(k))+'（'+pairCode(id)+'）\n\n'+(item.approved?'すぐに送受信と依頼を止めます。その端末にある曲は残ります。':'')+'もう一度使うには、新しく申請します。続けますか？'));
   }
 }
 await refresh().catch(e=>{msg.textContent=e.message});
}
