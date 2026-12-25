// 同期と保存　「どこまで届いたか」を、作曲と譜面で同じ並びに見せる1枚の画面。
// 行は場所（stage）の列でできている。受け取る端末が増えたら、場所を足すだけでよい。
import {esc} from './score.mjs';
import {button as b} from './ui.mjs';
import {desktop,signedIn,travelling} from './sync.mjs';
const left=(until,now)=>Math.max(0,Math.ceil((until-now)/86400000)),many=(l,none='')=>l.length?l:[{name:none,state:'',text:''}];
/** 作曲　PC → クラウド → 受け取る端末 */
async function pieces(db){
 const send=await import('./sound-send.mjs'),{sizeText}=send;
 if(travelling()){
   const {pieceState,versionText}=await import('./piece-sync.mjs');
   return {error:pieceState.error,cloud:null,sizeText,rows:(await send.compose('home')).pieces.map(p=>{const q=p.pair??{},mine=q.own+q.wishes,held=pieceState.held.has(p.piece),away=mine||!q.official;
     return {id:p.piece,title:p.title,info:versionText(p.version),act:q.clash?b('pieceClash:'+p.piece,'選ぶ',false,'','prime'):'',stages:[{name:'この PC',state:'ok',text:mine?'直した所 '+mine+' 件':'保存済み'},
       q.clash?{name:'クラウド',state:'bad',text:'選ぶまで送らない'}:{name:'クラウド',state:!away||held?'ok':'now',text:!away?'渡して消去済み':held?'受付済み':signedIn()?'つながると送る':'ログインが必要'},
       q.clash?{name:'ホスト',state:'bad',text:'両方で直しました'}:q.hostOld?{name:'ホスト',state:'bad',text:'奏の更新待ち'}:{name:'ホスト',state:!away?'ok':held?'now':'',text:!away?'第'+q.official+'版 保存済み':held?'受け取り待ち':'まだ'}]}})};
 }
 if(desktop()){
   const share=await import('./about-share.mjs'),[home,phones]=await Promise.all([send.compose('home'),send.compose('phones')]);let cloud=null,error='';if(signedIn())try{cloud=await send.cloudSounds()}catch(e){error=e.message}
   return {error,cloud,sizeText,rows:home.pieces.map(p=>{
     const f=phones.pieces.find(q=>q.piece===p.piece),w=send.work.get(p.piece),s=cloud?.sounds.find(x=>x.piece===p.piece),on=!!f?.on,sent=f?.sent?.version,ready=s?.state==='ready',v='第'+p.version+'版',old=sent&&sent!==p.version?'第'+sent+'版は渡した':'';
     // One entry for every device that receives. Today the relay tells only how many have it.
     const to=many((cloud?.receivers??[{name:cloud?.phones>1?'スマホ '+cloud.phones+'台':'スマホ'}]).map(d=>!on?{...d,state:'',text:'送らない'}:ready?{...d,state:'now',text:s.got?s.got+' / '+cloud.phones+' 台が受け取り済み':'未受信'}:sent===p.version?{...d,state:'ok',text:v+' を渡した'}:{...d,state:'',text:old||'まだ'}));
     return {id:p.piece,title:p.title,info:v+(on&&share.aboutStage(p.piece)?'　'+share.aboutStage(p.piece):''),on,error:w?.error,full:!!w?.full,stages:[{name:'PC',state:'ok',text:v+' 保存済み'},!on?{name:'クラウド',state:'',text:'送らない'}:w?.error?{name:'クラウド',state:'bad',text:'送れていない'}:w?{name:'クラウド',state:'now',text:w.text+(w.part!=null?' '+Math.round(w.part*100)+'%':'')}:s?.state==='open'?{name:'クラウド',state:'now',text:'受け取りの途中'}:ready?{name:'クラウド',state:'ok',text:'第'+s.version+'版を受付　あと'+left(s.until,cloud.now)+'日'}:sent?{name:'クラウド',state:'ok',text:'渡して消去済み'}:{name:'クラウド',state:'',text:signedIn()?'まだ送っていない':'ログインが必要'},...to]};
   })};
 }
 const store=await import('./listen-store.mjs'),[rows,asks]=await Promise.all([store.pieces(db),store.notes(db)]),{status}=store,seen=new Map(rows.map(r=>[r.piece,r]));
 for(const s of status.cloud?.sounds??[])if(!seen.has(s.piece))seen.set(s.piece,{...s,gone:true});
 return {error:status.error,cloud:status.cloud,sizeText:store.sizeText,used:rows.filter(r=>!r.gone).reduce((n,r)=>n+r.size+(r.older?.size??0),0),rows:[...seen.values()].map(r=>{
   const s=status.cloud?.sounds.find(x=>x.piece===r.piece),busy=status.busy.get(r.piece),newer=s&&s.version!==r.version,ready=s?.state==='ready';
   return {id:r.piece,title:r.title,info:'第'+(s?.version??r.version)+'版',act:r.gone||newer&&ready?ready?b('pieceGet:'+r.piece,'受け取る'):asks.some(n=>n.piece===r.piece&&n.kind==='send')?'':b('pieceAsk:'+r.piece,'PC に頼む'):'',
     stages:[{name:'PC',state:'ok',text:asks.some(n=>n.piece===r.piece&&n.kind==='send')?'送るよう頼みました':'保存済み'},{name:'クラウド',state:ready?'ok':s?.state==='open'?'now':'',text:ready?'第'+s.version+'版を受付　あと'+left(s.until,status.cloud.now)+'日':s?.state==='open'?'PC が送信中':r.gone?'ない':'渡して消去済み'},{name:'この端末',state:busy!=null?'now':r.gone?'':newer?'now':'ok',text:busy!=null?'受け取り中 '+Math.round(busy*100)+'%':r.gone?'未受信':'第'+r.version+'版 保存済み'}]};
 })};
}
/** 譜面　端末 → クラウド → PC（持ち出し用の PC では、この PC → クラウド → ホスト） */
export function scoreStages({text,cloud,pc,allowed,deviceIsPC,away=false}){
 const bad=/失敗|競合|削除済み/.test(text),wait=/待ち/.test(text),here=deviceIsPC||away?'この PC':'この端末';
 return [{name:here,state:/端末への保存失敗/.test(text)?'bad':'ok',text:/端末への保存失敗/.test(text)?'保存できていない':'保存済み'},
   !allowed?{name:'クラウド',state:'',text:'送らない'}:{name:'クラウド',state:bad?'bad':wait&&!/PC/.test(text)?'now':cloud?'ok':'now',text:bad?text:wait&&!/PC/.test(text)?'送信待ち':cloud?'受付済み':'送信待ち'},
   ...(deviceIsPC?[{name:'ほかの端末',state:allowed&&cloud?'ok':'',text:allowed&&cloud?'取得できる':'なし'}]:[{name:away?'ホスト':'PC',state:pc?'ok':allowed?'now':'',text:pc?'保存済み':allowed?'未保存':'なし'}])];
}
const way=l=>'<ol class="way">'+l.map(s=>'<li class="'+s.state+'"><b>'+esc(s.name)+'</b><span>'+esc(s.text)+'</span></li>').join('')+'</ol>';
/** Draws the page and keeps it up to date while it is shown. */
export function syncPage({page,db,kind,shown,scores,act,notice}){
 page.innerHTML='<div class="sync-page"><section class="panel sync-head"></section><p class="shelf-note" role="status">確かめています…</p><div class="sync-rows"></div></div>';
 const head=page.querySelector('.sync-head'),rows=page.querySelector('.sync-rows'),note=page.querySelector('.shelf-note'),off=[];let busy=false,again=false,asked='';
 const put=(el,html)=>{if(el.last!==html)el.innerHTML=el.last=html};
 async function refresh(){
   if(!shown()||!rows.isConnected){clearInterval(timer);for(const f of off.splice(0))f();return}if(busy){again=true;return}busy=true;
   try{
     const login=signedIn()?'':'<div class="row"><span class="grow">ログインすると、端末のあいだで受け渡しできます。</span>'+b('pref:1','ログイン',false,'','prime')+'</div>';
     if(kind==='score'){
       const l=scores();put(head,'<h2>譜面　端末どうしでそろえる</h2><p>'+(travelling()?'直した所は自動で送ります。ホストに保存されるまで、この PC の曲を消さないでください。':'クラウドの受付と、PC への保存を分けて示します。クラウドにも残ります。')+'</p>'+login+'<div class="row">'+b('syncList','送る曲を選ぶ・まとめて送る')+b('cloud','クラウドから取得')+(desktop()?b('vault','PC 保管庫を見る'):'')+'</div>');
       put(rows,l.map(r=>'<article class="panel sync-song"><div><b>'+esc(r.title)+'</b><small>'+esc(r.part)+'</small></div>'+way(r.stages)+'<div>'+b('sync:'+r.id,'設定')+'</div></article>').join(''));note.hidden=!!l.length;note.textContent='譜面がありません。';return;
     }
     const {pieces:_,...x}={pieces:0,...await pieces(db)},send=await import('./sound-send.mjs');if(!rows.isConnected)return;
     if(travelling()){put(head,'<h2>作曲　この PC からホストへ</h2><p>直した所は自動で送ります。ホストが保存すると、クラウドから消えます。それまで、この PC の曲を消さないでください。</p>'+login);}
     else put(head,'<h2>作曲　PC からスマホへ</h2><p>スマホが受け取るか14日たつと、クラウドから消えます。PC の曲は消えません。</p>'+login+(x.cloud?'<div class="row"><span class="grow">クラウドの置き場</span><small>'+x.sizeText(x.cloud.used)+' / '+x.sizeText(x.cloud.limits.total)+'</small></div><progress max="'+x.cloud.limits.total+'" value="'+x.cloud.used+'"></progress>':'')+
       (desktop()?'<label class="row"><input type="checkbox" data-sync="auto"'+(send.autoSend.on?' checked':'')+'><span><b>AI が完成の印を付けた版を、自動で送る</b><small>途中の版と自分の編集は送りません。</small></span></label>':'<div class="row"><span class="grow">この端末の曲</span><small>'+x.sizeText(x.used)+'</small></div><label class="row"><input type="checkbox" data-sync="take"'+(localStorage.getItem('kanade-listen-auto')==='off'?'':' checked')+'><span><b>届いた曲を自動で受け取る</b><small>1分あたり約1.2MB。分けたパートがあると増えます。</small></span></label>'));
     put(rows,x.rows.map(r=>'<article class="panel sync-song"><div><b>'+esc(r.title)+'</b><small>'+esc(r.info)+'</small></div>'+way(r.stages)+'<div>'+(r.on!=null?'<label class="sync-on"><input type="checkbox" data-sync="on:'+r.id+'"'+(r.on?' checked':'')+' aria-label="'+esc(r.title)+'をスマホと連携する"><small>連携</small></label>':r.act??'')+'</div>'+(r.error?'<div class="why"><p>'+esc(r.error)+(r.full?'。空くと自動で送り直します。':'')+'</p><button type="button" data-sync="again:'+r.id+'">今すぐ送り直す</button></div>':'')+'</article>').join('')+
       (desktop()&&x.cloud?.sounds.some(s=>s.state!=='taken')?'<h3>クラウドに置いてあるもの</h3>'+x.cloud.sounds.filter(s=>s.state!=='taken').map(s=>'<div class="row sync-left"><span class="grow">'+esc(s.title)+'　第'+s.version+'版　'+x.sizeText(s.size)+'</span><button type="button" data-sync="drop:'+s.id+'">'+(asked===s.id?'本当に消す':'クラウドから消す')+'</button></div>').join(''):''));
     note.hidden=!x.error&&!!x.rows.length;note.textContent=x.error||'まだ曲がありません。';
   }catch(e){note.hidden=false;note.textContent=e.message}
   finally{busy=false;if(again){again=false;refresh()}}
 }
 page.querySelector('.sync-page').onclick=async e=>{
   const el=e.target.closest('[data-sync]');if(!el)return;const [op,id]=el.dataset.sync.split(':'),send=await import('./sound-send.mjs');
   try{
     if(op==='auto'){send.autoSend.on=el.checked;if(el.checked)send.relay();return}
     if(op==='take'){localStorage.setItem('kanade-listen-auto',el.checked?'on':'off');if(el.checked)(await import('./listen-store.mjs')).sync(db);return}
     if(op==='on'){await send.compose('phoneSet',{piece:id,on:el.checked,want:el.checked});if(el.checked){if(signedIn())send.relay(id);else notice('連携しました。ログインすると送られます。')}}
     if(op==='again')send.relay(id);
     if(op==='drop'){if(asked!==id)asked=id;else{asked='';await send.dropSound(id)}}
   }catch(x){notice(x.message)}
   refresh();
 };
 const timer=setInterval(refresh,6000);
 if(kind==='compose')(desktop()?import('./sound-send.mjs').then(m=>m.onWork(refresh)):import('./listen-store.mjs').then(m=>{m.sync(db);return m.onChange(refresh)})).then(f=>off.push(f)).catch(()=>{});
 if(kind==='compose'&&travelling())import('./piece-sync.mjs').then(m=>off.push(m.onPieces(refresh)));
 refresh();return refresh;
}
