// Both computers changed the same part of a piece. Listen to either, then say
// which one stays. The other one is kept among the versions.
import {esc} from './score.mjs';
import {chooseSides,pieceClash,versionText} from './piece-sync.mjs';
const other={tempos:'テンポ',sections:'区間',meters:'拍子',master:'全体の音',title:'曲名',motifs:'動機',key:'調',keys:'調',by:'作曲者',bars:'長さ',play:'演奏の指示',leads:'主役',phrases:'フレーズ',flows:'流れ',buses:'まとめ',sound:'演奏エンジン'};
const when=s=>s?new Date(s).toLocaleString('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'';
export async function clashDialog({piece,dialog,dlg,notice}){
 const c=await pieceClash(piece);if(!c)return notice('選ぶ所はもうありません。');
 const picks={},side=(k,x,name)=>'<div class="clash-side"><b>'+name+'</b><small>'+esc([when(x.at),x.by].filter(Boolean).join(' ・ '))+'<br>'+esc(x.summary??'')+'</small><button type="button" data-hear="'+k+'">▶ 聴く</button></div>';
 dialog(c.title+'　どちらを残しますか','<p>ホストとこの PC の両方で同じ所を直しました。ほかの変更は、もう合わせてあります。</p>'+(c.locked.length?'<p>ホストで固定した所を、この PC の AI が変えています。</p>':'')+
   '<div class="clash-sides">'+side('theirs',c.theirs,'ホストの版（'+versionText(c.theirs.version)+'）')+side('mine',c.mine,'この PC の版')+'</div>'+
   c.ids.map(i=>'<fieldset class="clash-pick"><legend>'+esc(i.part?i.name:other[i.id]??i.id)+'</legend>'+[['theirs','ホスト'],['mine','この PC']].map(([k,n])=>'<label><input type="radio" name="c-'+esc(i.id)+'" value="'+k+'">'+n+(i.part&&!i[k]?'（このパートはない）':'')+'</label>').join('')+'</fieldset>').join('')+
   '<p class="hint">選ばなかった方も版として残り、いつでも戻せます。決めるまで、この曲はホストへ送りません。</p><p role="status" class="clash-say"></p><div class="row"><button type="button" class="prime" id="clashDone" disabled>これにする</button></div>');
 const say=t=>{const el=dlg.querySelector('.clash-say');if(el)el.textContent=t},ready=()=>dlg.querySelector('#clashDone').disabled=!c.ids.every(i=>picks[i.id]);
 let audio=null,url='',turn=0;const quiet=()=>{turn++;audio?.pause();audio=null;if(url)URL.revokeObjectURL(url);url='';for(const b of dlg.querySelectorAll('[data-hear]'))b.textContent='▶ 聴く'};
 dlg.addEventListener('close',quiet,{once:true});
 for(const i of c.ids)for(const r of dlg.querySelectorAll('input[name="c-'+CSS.escape(i.id)+'"]'))r.onchange=()=>{picks[i.id]=r.value;ready()};
 for(const b of dlg.querySelectorAll('[data-hear]'))b.onclick=async()=>{
   const on=b.textContent.startsWith('■');quiet();if(on)return;const mine=turn,version=c[b.dataset.hear].version,post=(path,x)=>fetch(path,{method:'POST',headers:{'x-kanade':'1'},body:JSON.stringify(x)});
   say('仕上げの音を作っています…');
   try{
     for(;;){const r=await post('/vault/compose',{action:'render',piece,version}),x=await r.json();if(!r.ok||x.state==='error')throw Error(x.error||'音を作れませんでした');if(mine!==turn||!b.isConnected)return;if(x.state==='ready')break;await new Promise(ok=>setTimeout(ok,700))}
     const r=await post('/vault/compose-sound',{piece,version});if(!r.ok)throw Error('音を読めませんでした');const blob=await r.blob();if(mine!==turn||!b.isConnected)return;
     url=URL.createObjectURL(blob);audio=new Audio(url);audio.onended=quiet;b.textContent='■ 止める';say('');await audio.play();
   }catch(e){if(mine===turn)say(e.message)}
 };
 dlg.querySelector('#clashDone').onclick=async e=>{e.target.disabled=true;try{await chooseSides(piece,picks);quiet();dlg.close();notice('合わせました。選ばなかった方も版に残しました。')}catch(x){say(x.message);ready()}};
}
