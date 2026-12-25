import {sharedDraft} from './draft-share.mjs';
import {adjust,inspect,readyScore,recognitionDraft,shareChanges} from './recognition-draft.mjs';
import {staff} from './staff.mjs';
import {layout,system} from './system.mjs';
import {esc,midi,name} from './score.mjs';
import {ticks} from './model.mjs';
import {io} from './storage.mjs';
import {digest,uid} from './document.mjs';
import * as paper from './paper.mjs';
import {reveal} from './strips.mjs';

const btn=(op,title,cls='')=>'<button type="button" data-repair="'+op+'" class="'+cls+'">'+title+'</button>';
const first=issues=>[...issues.keys()].sort((a,b)=>a-b)[0]??0;

// Autosave locally, keyed by immutable result. A different tab cannot
// silently replace the correction history seen by this editor.
export async function openRecognition(root,{result,song,spec,attempt,db,source,commit,preview,transfer,reader=paper}){
 const {crop,pages}=reader;
 const draft=recognitionDraft(result.xml);
 const key=['recognition-draft',song,spec.id,attempt,await digest(new Blob([result.xml]))];
 const saved=await io(db,(s,f,t)=>t.get(key));
 let version=saved?.version,history=saved?.history||[],future=saved?.future||[],busy=false,memos={...saved?.memos},writing=Promise.resolve();
 function replay(){
   draft.state={counts:{},changes:{}};
   for(const change of history){
     if(!Number.isInteger(change[0])||!draft.music.bars[change[0]])throw Error('下書きの小節位置を確認してください。');
     adjust(draft,...change);
   }
 }
 replay();
 // Typing a memo and a correction may ask to save at the same moment.
 function save(archive=false){const now=writing.then(()=>write(archive));writing=now.catch(()=>{});return now}
 async function write(archive){
   const next=uid('draft');
   let ok=false;
   await io(db,(s,f,t)=>{
     const req=t.get(key);
     req.onsuccess=()=>{
       if(req.result?.version!==version)return;
       if(archive&&req.result)t.put(req.result,[...key,version]);
       t.put({version:next,history,future,position:i,memos},key);ok=true;
     };
   });
   if(!ok)throw Error('別の画面で更新されました。結果を開き直してください。');
   version=next;
 }
 const coverage=preview.coverage;
 const selected=preview.navigated()?preview.position():saved?.position??preview.position();
 let i=Number.isInteger(selected)&&draft.music.bars[selected]?selected:first(inspect(draft).issues),j=0,audio,timer;
 const modal=root.closest('dialog');
 if(!modal?.open)return;
 root.className='repair';
 root.innerHTML='<div class="row between"><strong>校訂用の下書き</strong>'+btn('exit','認識結果に戻る')+'</div>'+
   '<p class="hint">この端末だけに自動保存します。採用まで編集譜は変わりません。認識原文は採用後も残ります。'+esc(draft.summary)+'</p>'+
   (transfer?'<details class="repair-transfer"><summary>別の端末で校訂を続ける</summary>'+
     '<p class="hint">「版を送る」で修正の手順と位置を共有します。上書き前の歌詞・コード・数字付き低音を除きます。やり直しはこの端末に残ります。競合する版は別々に残し、読み込む前の下書きも端末に残します。1件の依頼に64版まで。</p>'+
     '<div class="row">'+btn('share','版を送る')+btn('list','共有版を取得')+btn('local','端末の退避版')+'</div><div class="repair-revisions"></div></details>':'')+
   '<div class="repair-body"><div class="repair-grid" aria-label="全小節"></div><section class="repair-panel"></section></div>'+
   '<p role="status" class="repair-message"></p>';
 const grid=root.querySelector('.repair-grid'),panel=root.querySelector('section'),msg=root.querySelector('[role=status]');
 const versions=root.querySelector('.repair-revisions');
 let choices=[];
 const active=()=>modal.open&&root.isConnected&&!root.hidden;
 const hashOf=value=>digest(new Blob([JSON.stringify(value)]));
 async function changeVersion(op,index){
   if(op==='share'){
     const data=sharedDraft({format:1,history:shareChanges(draft,history),position:i});
     if(!confirm('修正の手順（現在の歌詞や記号を含む）と小節位置を、この依頼のクラウドに別の版として保存しますか？'))return;
     if((await io(db,(s,f,t)=>t.get(key)))?.version!==version)throw Error('下書きを開き直してください。');
     const {rev}=await transfer('draftput',{draft:data});
     if(rev!==await hashOf(data))throw Error('送信した版を確認できません。');
     msg.textContent='共有版 '+rev.slice(0,10)+' を保存しました。';
     return;
   }
   if(op==='list'||op==='local'){
     const local=op==='local';
     const rows=local?await io(db,(s,f,t)=>t.getAllKeys(IDBKeyRange.bound([...key,''],[...key,[]]))):
       await transfer('draftlist');
     if(!active())return;
     choices=rows.map(r=>({local,rev:local?r.at(-1):r.rev}));
     versions.innerHTML=choices.length?'<div class="row">'+choices.map(({rev},k)=>btn('load:'+k,
       (local?'退避版 ':'共有版 ')+esc(rev.slice(0,local?16:10)))).join('')+'</div>':'保存された版はありません。';
     return;
   }
   const {local,rev}=choices[index];
   let data;
   if(local)data=await io(db,(s,f,t)=>t.get([...key,rev]));
   else{
     const received=await transfer('draftget',{rev});
     data=sharedDraft(received.draft);
     if(received.rev!==rev||await hashOf(data)!==rev)throw Error('共有版の内容が一致しません。');
   }
   if(!active())return;
   const edits=[...new Set(data.history.map(h=>h[0]+1))];
   if(!confirm('第 '+(data.position+1)+' 小節から再開しますか？ 修正した小節は '+(edits.join('、')||'なし')+'。今の下書きは端末に退避します。'))return;
   const previous=[history,future,i,j,draft.state];
   try{
     if(!draft.music.bars[data.position])throw Error('小節位置を確認してください。');
     history=data.history;future=data.future||[];if(data.memos)memos={...data.memos};i=data.position;j=0;
     replay();inspect(draft);
     await save(true);
   }catch(error){[history,future,i,j,draft.state]=previous;throw error}
   msg.textContent='下書きに読み込みました。採用前に原譜を確認してください。';
   draw();
 }
 function stop(){
   clearTimeout(timer);
   audio?.close().catch(()=>{});audio=null;grid.querySelector('.sounding')?.classList.remove('sounding');
   const b=root.querySelector('[data-repair="play"]');if(b)b.textContent='ここから再生';
 }
 const watch=new MutationObserver(()=>{
   if(!root.isConnected||!modal.open||root.hidden){stop();watch.disconnect()}
 });
 watch.observe(modal,{subtree:true,childList:true,attributes:true,attributeFilter:['open','hidden']});
 async function play(){
   if(audio)return stop();
   const ctx=audio=new AudioContext();await ctx.resume();
   if(ctx!==audio)return;
   root.querySelector('[data-repair="play"]').textContent='停止';
   const {score}=inspect(draft);
   // One clock for the whole passage: a late timer must not push the bars back.
   let k=i,due=ctx.currentTime+.05;
   function measure(){
     if(ctx!==audio)return;
     if(k>=score.bars.length)return stop();
     grid.querySelector('.sounding')?.classList.remove('sounding');
     grid.children[k].classList.add('sounding');
     let t=Math.max(due,ctx.currentTime+.01);
     for(const n of score.bars[k]){
       const len=ticks(n)/20;
       if(!n.r)for(const p of [n,...n.chord??[]]){
         const osc=ctx.createOscillator(),g=ctx.createGain();
         osc.frequency.value=440*2**((midi(p)+(score.attributes[k].chromatic||0)-69)/12);
         g.gain.setValueAtTime(.001,t);g.gain.linearRampToValueAtTime(.085,t+.009);
         g.gain.exponentialRampToValueAtTime(.001,t+len);osc.connect(g).connect(ctx.destination);
         osc.start(t);osc.stop(t+len);
       }
       t+=len;
     }
     k++;due=t;timer=setTimeout(measure,Math.max(5,(t-ctx.currentTime-.06)*1000));
   }
   measure();
 }
 const thumbnails=new WeakMap();
 function draw(){
   const {issues,score}=inspect(draft);
   const bar=score.bars[i],n=bar[j]||bar[j=0],group=draft.groups.find(g=>g.i===i);
   const sheet={...score,measures:score.bars.map((events,k)=>({...score.attributes[k],number:score.numbers[k],events,
     clef:score.clefs[k],meter:score.meters[k],regions:[]}))};
   function renderBar(k,selected=-1){
     const notes=score.bars[k],preview=selected<0;
     if(preview&&thumbnails.has(notes))return thumbnails.get(notes);
     let svg;
     try{
       const g=layout(sheet,[k],1,{prefix:true});
       g.print=preview;
       svg=system(sheet,g,k,selected,preview).replace('class="system"','class="staff"');
     }catch{
       // In-progress drafts can still have dangling ties between bars.
       svg='<small>接続記号を確認してください</small>'+staff(notes,score.clefs[k],k,selected,preview,score.meters[k]);
     }
     if(preview)thumbnails.set(notes,svg);
     return svg;
   }
   grid.innerHTML=score.bars.map((b,k)=>btn('pick:'+k,'<small>第 '+(k+1)+' 小節'+
     (issues.has(k)?' ・ 要修正':memos[k]?' ・ メモあり':coverage.local.has(k)?' ・ 原譜未確認':draft.state.changes[k]||draft.state.counts[k]!=null?' ・ 修正済み':'')+
     '</small>'+renderBar(k),(issues.has(k)?'issue ':'')+(k===i?'chosen':''))).join('');
   const cell=grid.children[i];
   const diff=cell.getBoundingClientRect().top-grid.getBoundingClientRect().top;
   if(diff<0||diff+cell.offsetHeight>grid.clientHeight)grid.scrollTop+=diff-4;
   const loc=source&&result.boxes[i];
   const fragment=draft.fragments[i];
   const partial=fragment&&!draft.state.changes[i]?'<div class="repair-count"><label>読めた音を残す　'+
     esc(fragment.bar.map(name).join('・'))+'<br>不足分（四分音符 '+fragment.left/2+' 個分）の位置<select name="gap">'+
     fragment.bar.map((t,k)=>'<option value="'+k+'">'+(k+1)+'個目の'+esc(name(t))+'の前</option>').join('')+
     '<option value="'+fragment.bar.length+'">最後の音の後</option></select></label>'+btn('place','仮の休符を入れる')+'</div>':
     draft.state.placed?.[i]&&!draft.state.confirmed?.[i]?'<p>不足分を原譜と照合し、音符・休符と長さを修正してください。</p>'+btn('approveGap','不足分の位置と音を確認した'):'';
   const notesX=panel.querySelector('.repair-notes')?.scrollLeft??0;
   panel.innerHTML='<div class="row between"><strong>第 '+(i+1)+' / '+score.bars.length+' 小節</strong>'+
     (issues.size?btn('next','要修正 '+issues.size+' 件 ›'):'<small>構造の修正不要</small>')+'</div>'+
     '<p class="hint">'+esc(coverage.summary)+' ・ 原譜要確認 '+coverage.local.size+' 小節</p>'+
     (coverage.local.size?btn('concern','次の原譜要確認'):'')+
     [...coverage.global,...coverage.local.get(i)??[]].map(t=>'<p class="repair-warning">'+esc(t)+'</p>').join('')+
     (issues.has(i)?'<p class="repair-warning">'+esc(issues.get(i).join(' '))+'</p>':'')+
     (loc&&loc.page<=pages()?'<canvas aria-label="原譜の推定位置"></canvas>':'')+
     partial+(group?'<div class="repair-count"><label>長休符　<input type="number" min="0" max="'+group.limit+'" value="'+
       (draft.state.counts[i]??group.count)+'"> 小節</label> '+btn('count','範囲を確定')+
       '<small>認識は '+esc(group.label)+' 小節。0 でまとめを解除します。小節の追加や削除はしません。</small></div>':'')+
     '<div class="repair-notes">'+renderBar(i,j).replace('<svg ','<svg style="min-width:'+Math.max(280,58+bar.length*48)+'px" ').replaceAll('data-do="select:'+i+':','data-repair="note:')+'</div>'+
     '<div class="row">'+btn('prev','‹ 前')+btn('forward','次 ›')+btn('play','ここから再生')+'</div>'+
     '<div class="row"><strong>'+[n,...n.chord??[]].map(name).join('＋')+(n.head==='cross'?' ×符頭':'')+(n.arpeggio?' アルペジオ':'')+'</strong>'+btn('step:-1','下げる')+btn('step:1','上げる')+btn('alter:-1','♭')+btn('alter:0','♮')+btn('alter:1','♯')+'</div>'+
     '<div class="row">'+btn('rest',n.r?'音符に':'休符に')+[[8,'全'],[4,'二分'],[2,'四分'],[1,'八分'],[.5,'十六分']].map(([d,l])=>btn('length:'+d,l,n.d===d?'on':'')).join('')+'</div>'+
     (!n.r?'<details><summary>和音・符頭と四分音</summary><div class="row">'+btn('cross',n.head==='cross'?'×符頭を解除':'×符頭')+(n.chord?.length?btn('arpeggio',n.arpeggio?'アルペジオを解除':'アルペジオ'):'')+btn('alter:-0.5','−50¢')+btn('alter:0.5','+50¢')+
       [1,2,3,4,5,6,7].map(v=>btn('stack:'+v,'上に'+(v+1)+'度')).join('')+'</div></details>':'')+
     '<details><summary>奏法・コード・数字付き低音・歌詞</summary>'+
     (n.r?'':'<div class="row">'+btn('hammer',n.delivery==='hammer'?'ハンマリングを解除':'ハンマリング')+
       btn('pull',n.delivery==='pull'?'プリングを解除':'プリング')+'</div>')+
     [['harmony','コード','C/E'],['figures','数字付き低音','6 4'],['lyric','歌詞','']].map(([field,label,hint])=>
       '<div class="row"><label>'+label+' <input name="'+field+'" placeholder="'+hint+'" value="'+esc(n[field]??'')+'"></label>'+
       btn(field,'反映')+'</div>').join('')+'</details>'+
     '<div class="row">'+btn('silence','小節休みに確定')+btn('restore','認識時に戻す')+'</div>'+
     '<label class="check-memo">直し方のメモ（採用後もこの小節に残り、あとで AI に渡せます）<textarea name="memo" rows="2" maxlength="240" placeholder="例　2拍目はミ♭">'+esc(memos[i]??'')+'</textarea></label>'+
     '<div class="row">'+btn('undo','元に戻す')+btn('redo','やり直す')+btn('apply','検証して全小節を採用','prime')+'</div>';
   const disable=(op,v)=>panel.querySelector('[data-repair="'+op+'"]').disabled=v;
   disable('prev',!i);disable('forward',i===score.bars.length-1);
   disable('undo',!history.length);disable('redo',!future.length);disable('apply',!!issues.size);
   const canvas=panel.querySelector('canvas');
   const strip=panel.querySelector('.repair-notes');
   strip.scrollLeft=notesX;reveal(strip);
   if(canvas)crop(canvas,loc).catch(()=>canvas.replaceWith('原譜を表示できません。'));
 }
 root.oninput=e=>{
   if(e.target.name!=='memo')return;
   if(e.target.value.trim())memos[i]=e.target.value.trim();else delete memos[i];
   save().catch(error=>msg.textContent=error.message);
 };
 root.onkeydown=e=>{
   if(e.target.matches('rect[data-repair]')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}))}
 };
 root.onclick=async e=>{
   const target=e.target.closest('[data-repair]');
   if(!target||busy)return;
   const [op,v]=target.dataset.repair.split(':');
   busy=true;msg.textContent='';
   try{
     if(op==='play')return await play();
     stop();
     if(transfer&&['share','list','local','load'].includes(op))return await changeVersion(op,+v);
     if(op==='exit'){preview.render(i);root.remove();return}
     if(op==='apply'){
       await writing;
       const score=readyScore(draft);
       if(!confirm('下書きを検証し、全 '+score.bars.length+' 小節を編集譜に反映しますか？ 手修正済みの小節は保護します。'))return;
       if((await io(db,(s,f,t)=>t.get(key)))?.version!==version)throw Error('下書きを開き直してください。');
       return await commit(score,async()=>root.isConnected&&modal.open&&
         (await io(db,(s,f,t)=>t.get(key)))?.version===version,version??null,draft.summary,memos);
     }
     if(op==='concern'){
       const ids=[...coverage.local.keys()].sort((a,b)=>a-b);
       i=ids.find(k=>k>i)??ids[0];j=0;
     }else if(op==='note')j=+v;
     else if(['pick','prev','forward','next'].includes(op)){
       const {issues}=inspect(draft);
       i=op==='pick'?+v:op==='prev'?i-1:op==='forward'?i+1:
         [...issues.keys()].sort((a,b)=>a-b).find(k=>k>i)??first(issues);
       j=0;
     }else{
       if(draft.missing[i]&&!draft.state.changes[i]&&['rest','step','alter','length'].includes(op)&&
         !confirm('第 '+(i+1)+' 小節の仮の休符から入力を始めますか？ 休符の長さだけでは確定しません。'))return;
       if(op==='silence'&&!confirm('第 '+(i+1)+' 小節の下書きを全て休みにしますか？ 認識原文は残ります。'))return;
       const old=[history.slice(),future.slice(),i,j];
       try{
         if(op==='undo'){future.push(history.pop());replay();i=future.at(-1)[0];j=0}
         else{
           const change=op==='redo'?future.pop():[i,j,op,['harmony','figures','lyric'].includes(op)?panel.querySelector('[name='+op+']').value:
             op==='count'?panel.querySelector('.repair-count input').valueAsNumber:op==='place'?Number(panel.querySelector('[name=gap]').value):Number(v||0)];
           if(op!=='redo')future=[];
           adjust(draft,...change);history.push(change);i=change[0];j=change[1];
         }
         await save();msg.textContent='この端末に下書きを保存しました。';
       }catch(e){[history,future,i,j]=old;replay();throw e}
     }
     draw();
   }catch(e){msg.textContent=e.message;msg.scrollIntoView({block:'nearest'})}
   finally{busy=false}
 };
 draw();
}
