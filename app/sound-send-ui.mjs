// 「スマホへ」 of 作曲: send this version, see where it is, and what the relay
// and the phones hold. Nothing is sent until it is chosen here.
import {signedIn,travelling} from './sync.mjs';
import {versionText} from './piece-sync.mjs';
import {esc} from './score.mjs';
import {cloudSounds,compose,dropSound,onWork,relay,sizeText,work} from './sound-send.mjs';
import {apartSize,maxApart} from './sound-parcel.mjs';
const left=(until,now)=>Math.max(0,Math.ceil((until-now)/86400000));
export function phonePanel(box,{piece,version,save,parts=()=>[],seconds=()=>0}){
 let own=null,cloud=null,mine=null,error='',asked='';
 const bar=w=>w?.error?'<p class="bad">送れませんでした。'+esc(w.error)+'</p>'+(w.full?'<p>下の「クラウドの置き場」から、消してよいものを選んでください。スマホに保存済みの音は、消しても聴けます。</p>':''):w?'<p>'+esc(w.text)+(w.part!=null?'　'+Math.round(w.part*100)+'%':'…')+'</p><progress max="1"'+(w.part!=null?' value="'+w.part+'"':'')+'></progress>':'';
 function draw(){
   if(!box.isConnected){stop();clearInterval(timer);return}
   const chosen=(own??mine?.phone?.apart??[]).filter(p=>parts().some(q=>q.id===p)),now=version(),there=cloud?.sounds.find(s=>s.piece===piece),w=work.get(piece),on=mine?.phone?.on;
   box.innerHTML='<h2>スマホへ送る</h2><p>仕上げた音と譜面を、圧縮してスマホへ渡します（1分あたり約1.2MB）。クラウドは通り道で、登録済みのスマホが全部受け取るか14日たつと、クラウドから消えます。</p>'+
     (!signedIn()?'<p class="bad">先に「設定」→「保存と同期」でログインしてください。</p>':error?'<p class="bad">'+esc(error)+'</p>':'')+
     (travelling()?'<p><b>送るのはホストです。</b>この PC の変更がホストに届いてから、ホストが仕上げの音を作って送ります。</p>':'')+
     '<details'+(box.querySelector('details')?.open?' open':'')+'><summary>分けて送るパート'+(chosen.length?'　'+esc(chosen.map(p=>parts().find(q=>q.id===p).name).join('、')):'　なし')+'</summary><p class="dim">選んだパートを、スマホの「軽い音」で消したり大きくしたりできます。'+maxApart+'つまで。'+(chosen.length?'約'+sizeText(apartSize(seconds(),chosen.length))+' 増えます。':'')+'</p><div class="row">'+parts().map(p=>'<button data-p="own:'+p.id+'" class="'+(chosen.includes(p.id)?'on':'')+'" aria-pressed="'+chosen.includes(p.id)+'"'+(!chosen.includes(p.id)&&chosen.length>=maxApart?' disabled':'')+'>'+esc(p.name)+'</button>').join('')+'</div></details>'+
     '<div class="row"><button class="prime" data-p="send"'+(!signedIn()||w&&!w.error?' disabled':'')+'>'+(there||mine?.phone?.sent?'今の版（'+versionText(now)+'）を送り直す':'この曲を送る（'+versionText(now)+'）')+'</button>'+(on?'<button data-p="off">この曲を送る設定をやめる</button>':'')+'</div>'+bar(w)+
     (there?'<p><b>第'+there.version+'版</b>　'+({open:'送信の途中',ready:there.got?there.got+' / '+cloud.phones+' 台が受け取り済み':'スマホの受け取り待ち',taken:'すべてのスマホが受け取り済み。クラウドからは消えました'})[there.state]+(there.state==='ready'?'　あと'+left(there.until,cloud.now)+'日':'')+'</p>':'')+
     (on?'<p class="dim">スマホで書いた指示に Claude が返事をすると、その版の音は自動で送ります。ほかの編集は、上のボタンを押したときだけ送ります。奏を開いてログインしている間に動きます。</p>':'')+
     (cloud?'<h3>クラウドの置き場　'+sizeText(cloud.used)+' / '+sizeText(cloud.limits.total)+'</h3>'+(cloud.sounds.filter(s=>s.state!=='taken').map(s=>'<div class="row"><span class="grow">'+esc(s.title)+'　第'+s.version+'版　'+sizeText(s.size)+'<br><small>'+(s.state==='open'?'送信の途中':s.got+' / '+cloud.phones+' 台が受け取り済み・あと'+left(s.until,cloud.now)+'日')+'</small></span><button data-p="drop:'+s.id+'">'+(asked===s.id?'本当に消す':'クラウドから消す')+'</button></div>').join('')||'<p class="dim">いまは何も置いていません。</p>')+(cloud.phones?'':'<p class="bad">登録済みのスマホがありません。スマホの奏でログインし、「ユーザーと端末」で登録してください。</p>'):'');
 }
 async function look(){
   try{mine=(await compose('head',{piece}));if(signedIn())cloud=await cloudSounds();error=''}catch(e){error=e.message}draw();
 }
 box.onclick=async e=>{
   const b=e.target.closest('[data-p]');if(!b)return;const [op,id]=b.dataset.p.split(':');
   if(op==='own'){const l=own??mine?.phone?.apart??[];own=l.includes(id)?l.filter(p=>p!==id):[...l,id];return draw()}
   b.disabled=true;
   try{
     if(op==='send'){await save();await compose('phoneSet',{piece,on:true,want:true,...(own?{apart:own}:{})});own=null;if(travelling()){(await import('./piece-sync.mjs')).passPieces();await look();return}work.set(piece,{text:'準備しています'});draw();await relay(piece)}
     if(op==='off')await compose('phoneSet',{piece,on:false,want:false});
     // Removing it takes it from phones that have not fetched it: ask once more.
     if(op==='drop'){if(asked!==id){asked=id;return draw()}asked='';cloud=await dropSound(id);if(work.get(piece)?.full)work.delete(piece)}
   }catch(x){error=x.message}
   await look();
 };
 const stop=onWork(()=>draw()),timer=setInterval(()=>box.isConnected?look():(clearInterval(timer),stop()),6000);draw();look();
}
