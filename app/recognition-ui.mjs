import {adjust,inspect,readyScore,recognitionDraft} from './recognition-draft.mjs';
import {staff} from './staff.mjs';
import {esc,midi,name} from './score.mjs';
import {ticks} from './model.mjs';
import {io} from './storage.mjs';
import {digest,uid} from './document.mjs';
import {crop,pages} from './paper.mjs';

const btn=(op,title,cls='')=>'<button type="button" data-repair="'+op+'" class="'+cls+'">'+title+'</button>';
const first=issues=>[...issues.keys()].sort((a,b)=>a-b)[0]??0;

// Only local corrections, keyed by immutable result. A different tab cannot
// silently replace the correction history seen by this editor.
export async function openRecognition(root,{result,song,spec,attempt,db,source,commit,preview}){
 const draft=recognitionDraft(result.xml);
 const key=['recognition-draft',song,spec.id,attempt,await digest(new Blob([result.xml]))];
 const saved=await io(db,(s,f,t)=>t.get(key));
 let version=saved?.version,history=saved?.history||[],future=[],busy=false;
 function replay(){
   draft.state={counts:{},changes:{}};
   for(const change of history)adjust(draft,...change);
 }
 replay();
 async function save(){
   const next=uid('draft');
   let ok=false;
   await io(db,(s,f,t)=>{
     const req=t.get(key);
     req.onsuccess=()=>{
       if(req.result?.version!==version)return;
       t.put({version:next,history,position:i},key);ok=true;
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
   '<div class="repair-body"><div class="repair-grid" aria-label="全小節"></div><section class="repair-panel"></section></div>'+
   '<p role="status" class="repair-message"></p>';
 const grid=root.querySelector('.repair-grid'),panel=root.querySelector('section'),msg=root.querySelector('[role=status]');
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
   let k=i;
   function measure(){
     if(ctx!==audio)return;
     if(k>=score.bars.length)return stop();
     grid.querySelector('.sounding')?.classList.remove('sounding');
     grid.children[k].classList.add('sounding');
     let t=ctx.currentTime+.03;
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
     k++;timer=setTimeout(measure,Math.max(5,(t-ctx.currentTime-.03)*1000));
   }
   measure();
 }
 function draw(){
   const {issues,score}=inspect(draft);
   const bar=score.bars[i],n=bar[j]||bar[j=0],group=draft.groups.find(g=>g.i===i);
   grid.innerHTML=score.bars.map((b,k)=>btn('pick:'+k,'<small>第 '+(k+1)+' 小節'+
     (issues.has(k)?' ・ 要修正':coverage.local.has(k)?' ・ 原譜未確認':draft.state.changes[k]||draft.state.counts[k]!=null?' ・ 修正済み':'')+
     '</small>'+staff(b,score.clefs[k],k,-1,true,score.meters[k]),(issues.has(k)?'issue ':'')+(k===i?'chosen':''))).join('');
   const cell=grid.children[i];
   const diff=cell.getBoundingClientRect().top-grid.getBoundingClientRect().top;
   if(diff<0||diff+cell.offsetHeight>grid.clientHeight)grid.scrollTop+=diff-4;
   const loc=source&&result.boxes[i];
   panel.innerHTML='<div class="row between"><strong>第 '+(i+1)+' / '+score.bars.length+' 小節</strong>'+
     (issues.size?btn('next','要修正 '+issues.size+' 件 ›'):'<small>構造の修正不要</small>')+'</div>'+
     '<p class="hint">'+esc(coverage.summary)+' ・ 原譜要確認 '+coverage.local.size+' 小節</p>'+
     (coverage.local.size?btn('concern','次の原譜要確認'):'')+
     [...coverage.global,...coverage.local.get(i)??[]].map(t=>'<p class="repair-warning">'+esc(t)+'</p>').join('')+
     (issues.has(i)?'<p class="repair-warning">'+esc(issues.get(i).join(' '))+'</p>':'')+
     (loc&&loc.page<=pages()?'<canvas aria-label="原譜の推定位置"></canvas>':'')+
     (group?'<div class="repair-count"><label>長休符　<input type="number" min="0" max="'+group.limit+'" value="'+
       (draft.state.counts[i]??group.count)+'"> 小節</label> '+btn('count','範囲を確定')+
       '<small>認識は '+esc(group.label)+' 小節。0 でまとめを解除します。小節の追加や削除はしません。</small></div>':'')+
     '<div class="repair-notes">'+staff(bar,score.clefs[i],i,j,false,score.meters[i]).replace('<svg ','<svg style="min-width:'+Math.max(280,58+bar.length*48)+'px" ').replaceAll('data-do="select:'+i+':','data-repair="note:')+'</div>'+
     '<div class="row">'+btn('prev','‹ 前')+btn('forward','次 ›')+btn('play','ここから再生')+'</div>'+
     '<div class="row"><strong>'+name(n)+'</strong>'+btn('step:-1','下げる')+btn('step:1','上げる')+btn('alter:-1','♭')+btn('alter:0','♮')+btn('alter:1','♯')+'</div>'+
     '<div class="row">'+btn('rest',n.r?'音符に':'休符に')+[[8,'全'],[4,'二分'],[2,'四分'],[1,'八分'],[.5,'十六分']].map(([d,l])=>btn('length:'+d,l,n.d===d?'on':'')).join('')+'</div>'+
     '<div class="row">'+btn('silence','小節休みに確定')+btn('restore','認識時に戻す')+'</div>'+
     '<div class="row">'+btn('undo','元に戻す')+btn('redo','やり直す')+btn('apply','検証して全小節を採用','prime')+'</div>';
   const disable=(op,v)=>panel.querySelector('[data-repair="'+op+'"]').disabled=v;
   disable('prev',!i);disable('forward',i===score.bars.length-1);
   disable('undo',!history.length);disable('redo',!future.length);disable('apply',!!issues.size);
   const canvas=panel.querySelector('canvas');
   const strip=panel.querySelector('.repair-notes');
   strip.scrollLeft=Math.max(0,(j+.5)*48+56-strip.clientWidth/2);
   if(canvas)crop(canvas,loc).catch(()=>canvas.replaceWith('原譜を表示できません。'));
 }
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
     if(op==='exit'){preview.render(i);root.remove();return}
     if(op==='apply'){
       const score=readyScore(draft);
       if(!confirm('下書きを検証し、全 '+score.bars.length+' 小節を編集譜に反映しますか？ 手修正済みの小節は保護します。'))return;
       if((await io(db,(s,f,t)=>t.get(key)))?.version!==version)throw Error('下書きを開き直してください。');
       return await commit(score,async()=>root.isConnected&&modal.open&&
         (await io(db,(s,f,t)=>t.get(key)))?.version===version,version??null,draft.summary);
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
       const old=[history.slice(),future.slice()];
       try{
         if(op==='undo'){future.push(history.pop());replay();i=future.at(-1)[0];j=0}
         else{
           const change=op==='redo'?future.pop():[i,j,op,op==='count'?panel.querySelector('input').valueAsNumber:Number(v||0)];
           if(op!=='redo')future=[];
           adjust(draft,...change);history.push(change);i=change[0];j=change[1];
         }
         await save();msg.textContent='この端末に下書きを保存しました。';
       }catch(e){[history,future]=old;replay();throw e}
     }
     draw();
   }catch(e){msg.textContent=e.message;msg.scrollIntoView({block:'nearest'})}
   finally{busy=false}
 };
 draw();
}
