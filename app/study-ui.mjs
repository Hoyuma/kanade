import {esc} from './score.mjs';
import {summary} from './rehearsal.mjs';
import {doubleStops,fingerOptions,inspectNote,pitchLabel,slideOptions} from './research.mjs';
import {difficulty,journalCsv,labels,locateEntry} from './journal.mjs';
import {getTake,reconcile,journal,pendingCount} from './journal-store.mjs';
import {desktop} from './sync.mjs';
import {download} from './transfer.mjs';
import {position} from './practice.mjs';

const when=e=>new Date(e.date).toLocaleString('ja-JP',{hour12:false});
const label=(c,e)=>position(c,e)?.label||'印刷 '+e.number+'〜'+e.last+'（構成変更）';
const sign=n=>n>0?'+'+n:String(n);
const keys=['音と奏法','苦手・履歴','録音比較'];
const finger=x=>x.string+'線 '+(x.position?'第'+x.position+'ポジション '+x.finger+'指':'開放');

function techniques(t,instrument){
 if(instrument==='tb'){
   const before=t.previous==null?[]:slideOptions(t.previous);
   return '<p class="hint">B♭ テナーの第 1〜12 倍音。偏差は平均律に対する理論値です。移動は直前の音の最小番号から数えます。</p>'+
     (slideOptions(t.p).map(x=>'<p><b>第 '+x.position+' ポジション</b>　'+x.harmonic+' 倍音 ・ '+sign(x.cents)+' ¢'+
       (before.length?'　移動 '+sign(x.position-before[0].position):'')+'</p>').join('')||'この音域の候補なし');
 }
 const before=t.previous==null?[]:fingerOptions(t.previous);
 return '<p class="hint">標準調弦の開放弦と第 1・第 3 ポジション。弦や指の移動を比べてください。</p>'+
   (before.length?'<small>前の音　'+before.map(finger).join(' / ')+'</small>':'')+
   '<p><b>'+(fingerOptions(t.p).map(finger).join('　/　')||'この音域の候補なし')+'</b></p>'+
   t.chord.map(p=>'<p>重音 '+pitchLabel(p)+' ・ 隣の弦での組み合わせ<br>'+
     (doubleStops(t.p,p).map(pair=>pair.map(finger).join(' ＋ ')).join('<br>')||'候補なし')+'</p>').join('');
}

function noteHtml(c,i,j,instrument,root){
 const m=c.measures[i],n=m.events[j],t=inspectNote(c,i,j,root);
 const personal=c.notes.filter(a=>a.noteId===n.id&&a.text).map(a=>esc(a.text)).join(' ・ ');
 const stamp=s=>'<button data-stamp="'+esc(s)+'">'+esc(s)+'</button>';
 const pitches=Array.from({length:12},(_,k)=>'<option value="'+k+'" '+(k===root?'selected':'')+'>'+pitchLabel(60+k).slice(0,-1)+'</option>');
 return '<div class="row between"><h3>奏の計算値</h3><span>'+t.meter+'　'+t.beat+' 拍目</span></div>'+
   '<div class="study-facts"><b>記譜 '+t.written+'</b>'+(n.r?'':'<b>実音 '+t.sounding+'</b><b>'+t.hz+' Hz</b>')+'</div>'+
   (n.r?'<p>休符です。前後の音を選んでください。</p>':
   '<p>'+t.interval+'　'+(t.chord.length?'同時音 '+t.chord.map(pitchLabel).join('・'):'')+'</p>'+
   '<label>和音の根音（実音） <select id="rootPitch"><option value="">未指定</option>'+pitches.join('')+'</select></label>　'+t.role+
   '<div class="row between"><h3>奏法の候補</h3><select aria-label="楽器" id="instrument"><option value="vn">バイオリン</option><option value="tb" '+(instrument==='tb'?'selected':'')+'>トロンボーン</option></select></div>'+
   techniques(t,instrument)+
   '<small>譜面の指定　'+esc([n.finger,n.bow==='up-bow'?'上げ弓':n.bow==='down-bow'?'下げ弓':'',n.art].filter(Boolean).join(' ・ ')||'なし')+'</small>'+
   '<h3>自分用の書き込み</h3>'+(personal?'<p>'+personal+'</p>':'')+
   '<div class="row">'+(instrument==='tb'?['1','2','3','4','5','6','7','ʼ ブレス']:['0','1','2','3','4','Π 下げ弓','∨ 上げ弓']).map(stamp).join('')+'</div>')+
   '<div class="study-yui"><b>結の提案 ・ 校訂</b>　'+esc(summary(m)||'この小節に登録された提案はありません。')+'</div>';
}

function report(a){
 const first=a.attacks[0],delta=first?.pitch!=null&&a.expected!=null?(first.pitch-a.expected)*100+first.cents:null;
 return '<p>発音 '+a.attacks.length+' 回'+(a.attacks.length===256?'（解析上限）':'')+(delta===null?'':' ・ 冒頭の譜音 '+pitchLabel(a.expected)+' と '+sign(delta)+' ¢')+'</p>'+
   (first?'<details><summary>音程と発音間隔</summary><div class="attack-list">'+a.attacks.map((p,k)=>
     '<div>'+((p.ms)/1000).toFixed(2)+' 秒　'+(p.pitch==null?'音高不明':pitchLabel(p.pitch)+' '+sign(p.cents)+' ¢')+
     (k?'　'+(p.ms-a.attacks[k-1].ms)+' ms':'')+'</div>').join('')+'</div></details>':'<small>発音を検出できませんでした。</small>');
}

export function studyDialog({c,db,at,j,bpm,bars,rows,dialog,jump,stamp,log,start,refresh,tab=0,filter=false}){
 let i=at,root=null,instrument=/トロンボーン|trombone/i.test(c.part)?'tb':'vn';
 let choices=[],urls=[],generation=0,shown=30;
 dialog('音楽研究','<div id="study"></div><p class="hint" id="journalStatus"></p>');
 const body=document.getElementById('study'),dlg=body.closest('dialog');
 const status=dlg.querySelector('#journalStatus');
 async function storageStatus(){
   if(!desktop()){status.textContent='練習履歴と録音はこの端末だけに保存します。';return}
   try{
     const n=await pendingCount(db,c.id);
     status.textContent=n?'PC 保存待ち '+n+' 件。「苦手・履歴」で PC 保管庫と照合できます。':'練習履歴と録音の PC 保存待ちなし';
   }catch{status.textContent='端末に保存できません。'}
 }
 document.addEventListener('journal-archived',storageStatus);
 const $=s=>body.querySelector(s);
 function cleanup(){
   generation++;
   body.querySelectorAll('audio').forEach(x=>x.pause());
   urls.forEach(url=>URL.revokeObjectURL(url));urls=[];
 }
 dlg.addEventListener('close',function closed(){
   if(dlg.open&&body.isConnected)return;
   document.removeEventListener('journal-archived',storageStatus);
   dlg.removeEventListener('close',closed);cleanup();
 });
 const active=()=>body.isConnected&&dlg.open;
 const close=fn=>{cleanup();dlg.close();fn()};
 const setBar=k=>{if(i!==k)j=0;i=k;filter=true;choices=[];shown=30;draw()};
 const msg=text=>{if(active())$('#studyMsg').textContent=text};
 const action=(selector,fn)=>{
   const b=$(selector);
   if(b)b.onclick=async()=>{
     b.disabled=true;
     try{await fn()}catch(e){msg(e.message)}finally{b.disabled=false}
   };
 };
 function draw(){
   if(!active())return;
   cleanup();
   storageStatus();
   const focus=c.measures[i],stats=difficulty(rows),counts=stats.get(focus.id);
   const list=filter?rows.filter(e=>e.kind==='stop'?e.focus===focus.id:e.ids.includes(focus.id)):rows;
   body.innerHTML='<div class="study-tabs">'+keys.map((s,k)=>'<button data-study="'+k+'" class="'+(k===tab?'on':'')+'">'+s+'</button>').join('')+'</div>'+
     '<div class="row between study-heading"><strong>第 '+(i+1)+' 小節　'+esc(focus.rehearsal||'')+'</strong><button id="studyJump">譜面で開く</button></div>'+
     '<div role="status" id="studyMsg"></div><div id="studyPage"></div>';
   body.querySelectorAll('[data-study]').forEach(b=>b.onclick=()=>{tab=+b.dataset.study;draw()});
   action('#studyJump',()=>close(()=>jump(i,j)));
   const page=$('#studyPage');
   if(tab===0){
     page.innerHTML='<div class="row between"><button id="prevNote">‹ 前の音</button><span>'+(j+1)+' / '+focus.events.length+' 音</span><button id="nextNote">次の音 ›</button></div>'+
       noteHtml(c,i,j,instrument,root);
     $('#prevNote').disabled=!j;$('#nextNote').disabled=j===focus.events.length-1;
     action('#prevNote',()=>{j--;draw()});action('#nextNote',()=>{j++;draw()});
     if($('#instrument')){
       $('#instrument').onchange=e=>{instrument=e.target.value;draw()};
       $('#rootPitch').onchange=e=>{root=e.target.value===''?null:+e.target.value;draw()};
     }
     body.querySelectorAll('[data-stamp]').forEach(b=>b.onclick=()=>close(()=>stamp(i,j,b.dataset.stamp.split(' ')[0])));
     return;
   }
   const toggle='<button id="studyFilter" class="'+(filter?'on':'')+'">'+(filter?'全小節を表示':'第 '+(i+1)+' 小節で絞る')+'</button>';
   if(tab===1){
     page.innerHTML='<h3>苦手マップ</h3><p class="hint">途中停止と弾き直しの合計です。小節を押すと履歴と録音を絞れます。</p>'+
       '<div class="study-map">'+c.measures.map((m,k)=>{
         const n=stats.get(m.id)?.total||0;
         return '<button data-map="'+k+'" class="heat'+Math.min(3,n)+(k===i?' current':'')+'" aria-label="第 '+(k+1)+' 小節　'+n+' 回">'+(k+1)+'<small>'+n+' 回</small></button>';
       }).join('')+'</div><p>第 '+(i+1)+' 小節　途中停止 '+(counts?.stop||0)+' 回 ・ 弾き直し '+(counts?.retry||0)+' 回</p>'+
       '<div class="row"><button id="retryBar">弾き直し ＋1</button><button id="playedBar">弾いた ＋1</button></div>'+
       '<div class="row between"><h3>練習履歴　'+list.length+' 件</h3>'+toggle+'</div>'+
       '<div class="study-history">'+(list.slice(0,shown).map((e,k)=>{
         const pos=locateEntry(c,e);
         return '<div><span><small>'+when(e)+'　♩ '+e.bpm+' / '+e.target+rateLabel(e)+'</small><br>'+labels[e.kind]+'　'+esc(label(c,e))+' 小節'+
           (pos?.j<0?' ・ 音の変更あり':'')+'</span><button data-log="'+k+'" '+(pos?'':'disabled')+'>'+(pos?'第 '+(pos.i+1)+' 小節へ':'小節なし')+'</button></div>';
       }).join('')||'<p>この範囲の記録はまだありません。</p>')+'</div>'+
       (list.length>shown?'<button id="moreLogs">さらに表示</button>':'')+
       '<div class="row"><button id="logCsv">全履歴 CSV</button>'+(desktop()?'<button id="pcJournal">PC 保管庫と照合・補完</button>':'')+'</div>';
     body.querySelectorAll('[data-map]').forEach(b=>b.onclick=()=>setBar(+b.dataset.map));
     body.querySelectorAll('[data-log]').forEach(b=>b.onclick=()=>{
       const e=list[+b.dataset.log],pos=locateEntry(c,e);
       if(pos)close(()=>jump(pos.i,Math.max(0,pos.j),e));
     });
     action('#moreLogs',()=>{shown+=30;draw()});
     action('#retryBar',async()=>{await log('retry',i,j);draw()});
     action('#playedBar',async()=>{await log('played',i,j);draw()});
     action('#logCsv',()=>download(new Blob([journalCsv(rows)],{type:'text/csv;charset=utf-8'}),c.title+'-練習履歴.csv'));
     action('#pcJournal',async()=>{
       await reconcile(db,c.id);
       const loaded=await journal(db,c.id);
       rows.splice(0,rows.length,...loaded);refresh();draw();msg('PC と端末の不足分を補完しました。');
     });
   }else{
     const takes=list.filter(e=>e.audio);
     const range=filter?[focus]:bars;
     page.innerHTML='<div class="row between"><h3>録音範囲　'+position(c,{ids:range.map(m=>m.id)}).label+' 小節 ・ ♩ '+bpm+'</h3>'+toggle+'</div>'+
       '<button class="record-start" id="recordTake">● 録音を始める</button>'+
       '<p class="hint">最長 2 分。'+(desktop()?'この端末と PC 保管庫':'この端末のみ')+'に保存します。クラウド送信なし。画面を離れると停止します。</p>'+
       '<h3>テイクを聴き比べる</h3><div class="take-pair"></div>'+
       '<p class="hint">奏の推定値 ・ 単音を離して弾いた場合の音高と間隔です。最初の発音と録音時のテンポから小節位置を推定します。重音・雑音・速い演奏では誤差が出ます。</p>';
     action('#recordTake',()=>close(()=>start(range)));
     if(!takes.length)$('.take-pair').textContent='まだ録音がありません。';
     for(let k=0;k<Math.min(2,takes.length);k++){
       const pick=choices[k]??k,e=takes[pick],slot=document.createElement('article');
       slot.innerHTML='<label>テイク '+(k?'B':'A')+'<select aria-label="テイク '+(k?'B':'A')+'">'+takes.map((t,l)=>'<option value="'+l+'" '+(pick===l?'selected':'')+'>'+when(t)+' ・ '+esc(label(c,t))+'</option>').join('')+'</select></label>'+
         '<p>♩ '+e.bpm+' / '+e.target+rateLabel(e)+'　'+(e.audio.duration/1000).toFixed(1)+' 秒</p><div class="listen">読込中…</div>'+report(e.audio);
       slot.querySelector('select').onchange=ev=>{
         const next=+ev.target.value,other=1-k;
         if((choices[other]??other)===next)choices[other]=pick;
         choices[k]=next;draw();
       };
       $('.take-pair').append(slot);
       listen(slot.querySelector('.listen'),e,generation);
     }
   }
   action('#studyFilter',()=>{filter=!filter;choices=[];shown=30;draw()});
 }
 async function listen(slot,e,token){
   try{
     const blob=await getTake(db,e);
     if(!active()||generation!==token)return;
     const player=document.createElement('audio'),save=document.createElement('button');
     player.controls=true;player.src=URL.createObjectURL(blob);urls.push(player.src);
     player.onplay=()=>body.querySelectorAll('audio').forEach(other=>{if(other!==player)other.pause()});
     save.textContent='WAV を保存';save.onclick=()=>download(blob,e.id+'.wav');
     slot.replaceChildren(player,save);
     const points=e.audio.points.filter(p=>p.ms>=0&&p.ms<e.audio.duration&&c.measures.some(m=>m.id===p.id));
     if(points.length){
       const select=document.createElement('select');
       select.setAttribute('aria-label','小節から聴く');
       select.add(new Option('小節から聴く',''));
       for(const p of points)select.add(new Option('第 '+(c.measures.findIndex(m=>m.id===p.id)+1)+' 小節',p.ms));
       select.onchange=()=>{if(select.value){player.currentTime=+select.value/1000;player.play().catch(()=>msg('再生ボタンを押してください。'));select.value=''}};
       slot.append(select);
     }
   }catch(e){slot.textContent=e.message}
 }
 draw();
}

function rateLabel(e){
 return e.playback?' ・ 倍率 '+e.playback.rate+'%'+(e.playback.pass>1?' ・ '+e.playback.pass+'回目から':''):'';
}
