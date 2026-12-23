// Compare one measure of the original with the entered notes, then approve it
// or correct it on the spot. The window stays open and moves to the next one.
import {pendingChecks,settleCheck,setRequest,surroundings} from './checks.mjs';
import {decide} from './rehearsal.mjs';
import {hydrate} from './document.mjs';
import {kinds,issueKind} from './issues.mjs';
import {measureView} from './measure-view.mjs';
import {noteSign} from './palettes.mjs';
import {esc,name} from './score.mjs';

const b=(op,label,cls='',extra='')=>'<button type="button" data-check="'+op+'" class="'+cls+'"'+extra+'>'+label+'</button>';
const lengths=[[8,'全音符'],[4,'2分'],[2,'4分'],[1,'8分'],[.5,'16分'],[.25,'32分']];

export function checkDialog({c,reader,dialog,dlg,state,go,run,settle,listen,openMap,leave,toYui}){
 let editing=false,i=state().at,memo='',summary=false;
 const active=()=>pendingChecks(c).filter(p=>!p.request);
 // Text that was typed but not yet kept is never thrown away by moving on.
 const keepMemo=()=>{if(editing&&memo.trim()!==(c.measures[i]?.request??'')){const k=i,text=memo;return settle(()=>setRequest(c,k,text))}return false};
 dialog('原譜と見比べて確認','<div class="check"></div><p class="check-note" role="status"></p>');
 dlg.className='check-dialog';
 const root=dlg.querySelector('.check'),note=dlg.querySelector('.check-note');
 function notesOf(score,k,selected){
   // The window has its own handler. The page must not see these as commands.
   return measureView(score,k,{attr:'data-check',at:selected});
 }
 function proposal(){
   try{
     const next=hydrate(structuredClone({...c}));
     decide(next,i,'accepted',{confirmManual:true});
     return '<h3>結の提案どおりにした場合</h3><div class="check-staff proposed">'+notesOf(next,i,-1)+'</div>';
   }catch{return ''}
 }
 function draw(){
   const all=pendingChecks(c),list=all.filter(p=>!p.request),held=all.filter(p=>p.request),at=list.findIndex(p=>p.i===i),item=all.find(p=>p.i===i),frames=list.filter(p=>p.frameOnly).length,canUndo=state().undo;
   const undo=b('undo','↶ 元に戻す','',canUndo?'':' disabled');
   if(summary||!item&&!editing){
     root.innerHTML='<div class="check-body check-done"><strong>'+(list.length?'第 '+(i+1)+' 小節は確認済みです':held.length?'残りは、メモして保留した小節だけです':'確認が必要な小節はありません')+'</strong>'+(held.length?waiting(held):'')+'</div>'+
       '<div class="check-foot">'+undo+(list.length?b('next','次の小節へ　残り '+list.length,'prime'):b('close','閉じる','prime'))+'</div>';
     return;
   }
   const m=c.measures[i],j=Math.min(state().j,m.events.length-1),n=m.events[j],boxes=m.regions.length?m.regions:m.candidates,span=item?.count??1;
   const why=[...(item?.request&&!editing?['直し方のメモ　'+item.request]:[]),...(item?.reasons??[]),...(item?.pitch?['結の提案　'+[item.pitch.from,item.pitch.to].map(([p,a])=>name({p,a})).join(' → ')]:item?.review?['結が確認を求めています']:[]),...(item?.frameOnly?['小節の枠が正しいか確認してください']:[])];
   root.classList.toggle('editing-notes',editing);
   root.innerHTML='<div class="check-head">'+b('prev','‹','',' aria-label="前の要確認"'+(!held.length&&list.length<(at<0?1:2)?' disabled':''))+
     '<strong>第 '+(i+1)+(span>1?'〜'+(i+span):'')+' 小節</strong><small>'+(item?.request?'保留中':item?(at+1)+' / 残り '+list.length:'確認済み')+(held.length?'　保留 '+held.length:'')+'</small>'+b('next','›','',' aria-label="次の要確認"'+(!held.length&&list.length<(at<0?1:2)?' disabled':''))+'</div>'+
     '<div class="check-body"><div class="check-why">'+why.map(t=>'<p>'+esc(t)+'</p>').join('')+'</div>'+
     '<h3>原譜</h3><div class="check-source">'+(reader&&boxes.length?boxes.map((_,k)=>'<div class="check-crop"><canvas data-box="'+k+'" aria-label="原譜の第 '+(i+1)+' 小節"></canvas><i></i></div>').join(''):
       '<p class="hint">'+(reader?'この小節の場所がまだ決まっていません。':'原譜を表示できません。')+'</p>')+'</div>'+
     '<h3>入っている音</h3><div class="check-staff">'+notesOf(c,i,editing?j:-1)+'</div>'+
     (item?.pitch&&!editing?proposal():'')+
     (editing?'<div class="check-edit"><div class="row">'+b('note:'+(j-1),'‹ 前の音','',j?'':' disabled')+'<strong>'+(j+1)+'番目　'+(n.r?'休符':esc([n,...n.chord??[]].map(name).join('＋')))+'</strong>'+b('note:'+(j+1),'次の音 ›','',j<m.events.length-1?'':' disabled')+'</div>'+
       '<div class="check-keys">'+b('do:semi:-1','↓ 半音','',n.r?' disabled':'')+b('do:semi:1','↑ 半音','',n.r?' disabled':'')+[[-1,'♭'],[0,'♮'],[1,'♯']].map(([a,t])=>b('do:alt:'+a,t,!n.r&&n.a===a?'on':'',n.r?' disabled':'')).join('')+'</div>'+
       '<div class="check-keys">'+lengths.map(([d,t])=>b('do:dur:'+d,noteSign(d),n.d===d?'on':'',' aria-label="'+t+'"')).join('')+b('do:dot','付点')+b('do:rest',n.r?'音符に':'休符に')+'</div><label class="check-memo">直し方を書く（保留して、あとで自分や AI が直すとき用）<textarea rows="2" maxlength="240" placeholder="例　2拍目はミ♭。最後の2つは8分音符でタイ">'+esc(memo)+'</textarea></label></div>':
       (frames>1?'<p>'+b('frames','枠だけの確認 '+frames+' 件をまとめて採用','quiet')+'</p>':''))+
     '<h3>違うところを選んで直す</h3><div class="check-ways">'+Object.entries(kinds).map(([k,[,label]])=>k==='frame'&&!reader?'':b(k==='frame'?'map':'leave:'+k,label,'way way-'+k+(item&&issueKind(item)===k?' likely':''))).join('')+'</div>'+
     '<div class="row check-more">'+b('listen','▶ この小節を聴く')+undo+'</div></div>'+
     '<div class="check-foot">'+(editing?b('edit','閉じる')+b('hold','メモして保留')+(item?b('keep','これで確定','prime'):''):
       item.pitch?b('edit','自分で直す')+b('keep','今のまま')+b('accept','提案どおりに直す','prime'):b('later','あとで')+b('edit','直す・メモ')+b('keep','✓ 合っている','prime'))+'</div>';
   for(const canvas of root.querySelectorAll('[data-box]')){
     const {box,frame}=surroundings(boxes[canvas.dataset.box]);
     Object.assign(canvas.nextElementSibling.style,{left:frame.x*100+'%',top:frame.y*100+'%',width:frame.w*100+'%',height:frame.h*100+'%'});
     reader.crop(canvas,box).catch(()=>{if(canvas.isConnected)canvas.parentElement.textContent='原譜を表示できません。'});
   }
 }
 function waiting(held){
   return '<div class="check-held">'+held.map(p=>'<button type="button" data-check="open:'+p.i+'"><b>第 '+(p.i+1)+' 小節</b> '+esc(p.request)+'</button>').join('')+'</div>'+
     '<p class="hint">Claude Code・Codex に校訂を頼むと、このメモも指示として渡ります。結に頼むときは次を押してください。</p>'+b('yui','メモした小節を結の依頼に入れる');
 }
 function step(dir){
   const list=active();editing=false;summary=!list.length;
   if(list.length)i=(dir>0?list.find(p=>p.i>i)??list[0]:list.findLast(p=>p.i<i)??list.at(-1)).i;
   go(i,0);
 }
 function show(){const top=root.querySelector('.check-body')?.scrollTop??0,now=i;draw();if(root.dataset.at===String(now)){const body=root.querySelector('.check-body');if(body)body.scrollTop=top}root.dataset.at=now}
 let busy=false;
 root.onclick=async e=>{
   const target=e.target.closest('[data-check]');
   if(!target||busy)return;
   const [op,...rest]=target.dataset.check.split(':'),arg=rest.join(':');
   if(op==='close')return dlg.close();
   if(op==='yui')return toYui();
   if(['leave','map'].includes(op)){keepMemo();memo='';editing=false}
   if(op==='leave'){go(i,state().at===i?state().j:0);return leave(arg||'notes')}
   if(op==='map')return openMap(i);
   if(op==='listen')return listen(i);
   busy=true;note.textContent='';
   try{
     const start=()=>{if(!editing)memo=c.measures[i].request??'';editing=true};
     if(op==='prev'||op==='next'||op==='later'){keepMemo();step(op==='prev'?-1:1)}
     else if(op==='open'){editing=summary=false;i=+arg;go(i,0)}
     else if(op==='edit'){if(editing){keepMemo();editing=false}else{start();go(i,state().at===i?state().j:0)}}
     else if(op==='hold'){
       if(!memo.trim()){note.textContent='直し方を書いてから保留してください。';root.querySelector('textarea').focus();return}
       const old=i;keepMemo();step(1);note.textContent='第 '+(old+1)+' 小節をメモ付きで保留しました。';
     }
     else if(op==='select'){start();go(+rest[0],+rest[1]);i=state().at}
     else if(op==='note')go(i,+arg);
     else if(op==='do'){go(i,Math.min(state().j,c.measures[i].events.length-1));await run(arg)}
     else if(op==='undo'){await run('undo');i=state().at;memo=c.measures[i].request??'';summary=false}
     else if(op==='frames'){
       const list=pendingChecks(c).filter(p=>p.frameOnly);
       if(confirm('小節の枠だけが未確認の '+list.length+' 件をまとめて採用しますか？ 音は変わりません。1回の「元に戻す」で戻せます。')&&
         settle(()=>{for(const p of list)settleCheck(c,p.i)})){step(1);note.textContent=list.length+' 件の枠を採用しました。'}
     }else if(op==='keep'||op==='accept'){
       const accept=op==='accept',item=pendingChecks(c).find(p=>p.i===i),manual=accept&&!!item?.pitch?.manualBefore;
       if(manual&&!confirm('手で直した音です。この音の音高を提案どおりに変えますか？'))return;
       if(editing&&memo.trim()&&memo.trim()!==(c.measures[i].request??'')&&!confirm('書いたメモは残さず、この内容で確定しますか？'))return;
       const old=i;
       if(settle(()=>settleCheck(c,old,{accept,confirmManual:manual}))){step(1);note.textContent='第 '+(old+1)+' 小節を確定しました。'}
     }
     show();
   }finally{busy=false}
 };
 root.oninput=e=>{if(e.target.matches('.check-memo textarea'))memo=e.target.value};
 dlg.addEventListener('close',()=>{keepMemo();editing=false},{once:true});
 root.onkeydown=e=>{
   if(e.target.matches('rect[data-check]')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}))}
 };
 const list=active();summary=!list.length;
 if(list.length&&!pendingChecks(c).some(p=>p.i===i)){i=(list.find(p=>p.i>i)??list[0]).i;go(i,0)}
 show();
}
