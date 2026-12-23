// Open one score to Claude Code, then compare and accept what it proposes.
import {desktop,post} from './sync.mjs';
import {record,readRecord} from './document.mjs';
import {applyEdits,touched,handWork,measureText} from './claude-edits.mjs';
import {layout,system} from './system.mjs';
import {finishEdit,digest} from './document.mjs';
import {esc} from './score.mjs';
import * as paper from './paper.mjs';

const ask=async data=>(await post('/vault/claude',JSON.stringify(data))).json();
const mark=async m=>(await digest(new Blob([measureText(m)]))).slice(0,24);
const states={open:'確認待ち',applied:'採用済み',declined:'見送り',withdrawn:'取り下げ'};
async function sendImages(c,progress){
 const list=c.measures.filter(m=>m.regions.length),holder=document.createElement('canvas');
 holder.hidden=true;document.body.append(holder);
 try{
   for(const [i,m] of list.entries()){
     progress(i+1,list.length);
     const r=m.regions[0],y=Math.max(0,r.y-r.staffSpace),h=Math.min(1,r.y+r.h+r.staffSpace)-y;
     await paper.crop(holder,{...r,y,h});
     const jpeg=new Uint8Array(await (await new Promise(ok=>holder.toBlob(ok,'image/jpeg',.85))).arrayBuffer());
     const head=new TextEncoder().encode(JSON.stringify({song:c.id,measure:m.id})),size=new Uint8Array(4);
     new DataView(size.buffer).setUint32(0,head.length);
     await post('/vault/claude-image',new Blob([size,head,jpeg]));
   }
 }finally{holder.remove()}
 return list.length;
}
export async function claudeDialog({c,ready,dialog,dlg,edit,notice,show,current}){
 if(!desktop())return dialog('Claude と校正','<p>Windows 版の奏で使えます。譜面はこの PC 内の専用フォルダーを通して Claude Code に渡します。</p>');
 const state=await ask({action:'state',song:c.id}),setup=await ask({action:'setup'});
 if(current()!==c)return;
 const command='claude mcp add --scope user kanade -- "'+setup.node+'" "'+setup.server+'"';
 const open=state.proposals.filter(p=>p.status==='open'),done=state.proposals.filter(p=>p.status!=='open').reverse();
 dialog('Claude と校正','<div id="claudePane"><p>この楽譜を Claude Code に開き、原譜との見比べや細かな直しを頼めます。Claude は提案を送るだけで、採用するまで譜面は変わりません。</p>'+
   '<section class="panel"><h3>1　この楽譜を開く</h3><p class="hint">開くと、Claude Code に頼んだときに譜面の内容が Anthropic に送られます。奏から自動で送ることはありません。貸譜などの取り扱いにはご注意ください。</p>'+
   (ready&&c.measures.some(m=>m.regions.length)?'<label><input type="checkbox" id="claudeImages" checked> 原譜の小節の画像も渡す（枠のある '+c.measures.filter(m=>m.regions.length).length+' 小節）</label>':'<p class="hint">原譜の枠がないため、編集譜だけを渡します。</p>')+
   '<div class="row"><button id="claudeShare" class="prime">'+(state.shared?'今の内容で開き直す':'Claude に開く')+'</button>'+(state.shared?'<button id="claudeStop">閉じて、渡した内容を消す</button>':'')+'</div>'+
   '<p role="status" id="claudeStatus">'+(state.shared?'開いています（'+new Date(state.shared).toLocaleString()+' の内容'+(state.images?'・画像あり':'')+'）':'開いていません')+'</p></section>'+
   '<section><h3>2　Claude の提案　'+open.length+' 件</h3><button id="claudeRefresh">提案を確認し直す</button><div class="claude-list"></div></section>'+
   '<details><summary>はじめて使うときの設定</summary><p>ターミナルで次を1回だけ実行すると、Claude Code に「kanade」が加わります。</p><pre class="claude-command">'+esc(command)+'</pre><button id="claudeCopy">コマンドをコピー</button><p>その後、Claude Code で「奏で開いている曲の3〜8小節を原譜と見比べて直して」のように頼みます。</p></details></div>');
 const root=dlg.querySelector('#claudePane'),get=id=>root.querySelector('#'+id),status=get('claudeStatus'),list=root.querySelector('.claude-list');
 const reload=()=>claudeDialog({c,ready,dialog,dlg,edit,notice,show,current});
 const run=(button,fn)=>{if(button)button.onclick=async()=>{button.disabled=true;try{await fn()}catch(e){if(status.isConnected)status.textContent=e.message;else notice(e.message)}finally{button.disabled=false}}};
 run(get('claudeShare'),async()=>{
   const images=!!get('claudeImages')?.checked;
   await ask({action:'share',song:c.id,record:record(c),page:images});
   if(images)await sendImages(c,(i,n)=>{if(!root.isConnected)throw Error('画像の受け渡しを中断しました。');status.textContent='原譜の画像を渡しています… '+i+' / '+n});
   if(root.isConnected)await reload();
 });
 run(get('claudeStop'),async()=>{await ask({action:'stop',song:c.id});await reload()});
 run(get('claudeRefresh'),reload);
 run(get('claudeCopy'),async()=>{await navigator.clipboard.writeText(command);notice('コマンドをコピーしました。')});
 for(const p of open)list.append(await card(p));
 if(!open.length)list.innerHTML='<p class="hint">確認待ちの提案はありません。</p>';
 if(done.length){
   const old=document.createElement('details');
   old.innerHTML='<summary>処理済み '+done.length+' 件</summary>'+done.slice(0,30).map(p=>'<p><b>'+states[p.status]+'</b>　第'+p.measures.join('、')+'小節　'+esc(p.summary.slice(0,160))+'</p>').join('');
   list.after(old);
 }
 async function card(p){
   const el=document.createElement('article');el.className='panel claude-card';
   const head='<h3>第'+p.measures.slice(0,12).join('・')+(p.measures.length>12?'…':'')+'小節</h3><p class="claude-reason">'+esc(p.summary)+'</p>';
   let after,problem='';
   for(const m of c.measures)if(p.base[m.id]&&p.base[m.id]!==await mark(m)){problem='Claude に開いた後で対象の小節が変わっています。開き直してから、もう一度頼んでください。';break}
   if(!problem&&Object.keys(p.base).some(id=>!c.measures.some(m=>m.id===id)))problem='対象の小節がなくなっています。';
   const trial=()=>{const next=readRecord(structuredClone(record(c)));applyEdits(next,p.edits);finishEdit(next,{measures:structuredClone(c.measures),notes:c.notes,bass:c.bass});return next};
   if(!problem)try{after=trial()}catch(e){problem='この提案は今の譜面に使えません。'+e.message}
   const draw=(score,i)=>{const g=layout(score,[i],1,{prefix:true});g.print=true;return system(score,g,-1,-1,true)};
   const rows=after?touched(c,after):[],hand=after?handWork(c,after):0;
   el.innerHTML=head+(problem?'<p class="review-hint">'+esc(problem)+'</p>':'')+rows.slice(0,8).map(({i,id,added})=>{
     const old=c.measures.findIndex(m=>m.id===id);
     return '<div class="claude-compare"><b>第'+(i+1)+'小節</b><div><small>今</small>'+(added?'<p>（新しい小節）</p>':draw(c,old))+'</div><div><small>提案</small>'+draw(after,i)+'</div>'+(old>=0&&ready&&c.measures[old].regions.length?'<div class="claude-source"><small>原譜</small><canvas data-measure="'+old+'"></canvas></div>':'')+'</div>';
   }).join('')+(rows.length>8?'<p>ほか '+(rows.length-8)+' 小節</p>':'')+(hand?'<p class="review-hint">手で直した音 '+hand+' 個が変わります。</p>':'')+
     '<div class="row">'+(after?'<button class="prime take">この提案を採用</button>':'')+'<button class="skip">見送る</button>'+(rows.length?'<button class="jump">譜面で見る</button>':'')+'</div>';
   const message=e=>{status.textContent=e.message;notice(e.message)};
   if(after)el.querySelector('.take').onclick=async()=>{
     if(hand&&!confirm('手で直した音 '+hand+' 個もこの提案の内容に変わります。採用しますか？'))return;
     try{
       if(current()!==c)throw Error('曲が切り替わりました。');
       dlg.close();
       if(!edit(()=>applyEdits(c,p.edits),rows[0]?.i??0))return notice('採用できませんでした。今の譜面を開き直して、もう一度頼んでください。');
       notice('提案を採用しました。「取消」で戻せます。');
       await ask({action:'decide',song:c.id,proposal:p.id,status:'applied'});
     }catch(e){message(e)}
   };
   el.querySelector('.skip').onclick=()=>ask({action:'decide',song:c.id,proposal:p.id,status:'declined'}).then(reload).catch(message);
   if(el.querySelector('.jump'))el.querySelector('.jump').onclick=()=>{dlg.close();show(Math.min(rows[0].i,c.measures.length-1))};
   requestAnimationFrame(()=>{for(const canvas of el.querySelectorAll('canvas'))paper.crop(canvas,c.measures[+canvas.dataset.measure].regions[0]).catch(()=>canvas.replaceWith('表示できません'))});
   return el;
 }
}
