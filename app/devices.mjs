import {cloud,desktop,signedIn,onLogout} from './sync.mjs';

const api=async(op,data={})=>(await cloud(op,JSON.stringify(data))).json();
const make=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el};
const kind=k=>k==='pc'?'PC（正本保存・遠隔受信）':'閲覧・同期端末';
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
 async function mutate(op,data,question){
   if(question&&!confirm(question))return;
   await api(op,data);await refresh();
 }
 async function refresh(){
   const who=await api('who');
   if(!live())return;
   root.replaceChildren();
   const me=card('この端末');
   field(me,'ユーザー ID',who.uid);field(me,'端末 ID',who.id);
   me.append(make('p',who.role?kind(who.role)+(who.admin?' ・ 管理者':''):!who.allowed?'ユーザー未登録または停止中。管理者にユーザー ID をお知らせください。':who.pending?'管理者の承認待ちです。':'端末登録が必要です。'));
   button(me,'ID をコピー',async()=>{await navigator.clipboard.writeText(who.uid+'\n'+who.id);msg.textContent='2 つの ID をコピーしました。'});
   button(me,'一覧を更新',refresh);
   if(!who.role){
     if(who.allowed&&!who.pending)button(me,'この端末を申請',()=>mutate('apply',{kind:desktop()?'pc':'mobile'})).className='prime';
     return;
   }
   const {users,rows}=await api('devices');
   if(!live())return;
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
     const box=card((item.approved?'登録済み':'承認待ち')+' ・ '+kind(k));
     field(box,'ユーザー ID',uid);field(box,'端末 ID',id);
     if(id===who.id){box.append(make('small','現在の端末'));continue}
     if(!who.admin)continue;
     if(!item.approved)button(box,'照合して承認',()=>mutate('approve',{uid,id,kind:k},
       '手元の 2 つの ID と一致しますか？\n'+uid+'\n'+id+'\n'+kind(k)+' として承認します。')).className='prime';
     button(box,item.approved?'端末を失効':'申請を拒否',()=>mutate('remove',{uid,id},'この ID は再利用できません。端末内のデータは残ります。\n'+uid+'\n'+id+'\n失効しますか？'));
   }
 }
 await refresh().catch(e=>{msg.textContent=e.message});
}
