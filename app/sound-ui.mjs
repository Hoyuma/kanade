// The switch between the two sounds, and what each printed instrument is played
// by. Shared by the practice options and the ensemble.
import {desktop} from './sync.mjs';
import {esc} from './score.mjs';
import {wantsNew,chooseSound} from './sound-choice.mjs';
export const soundPicker=()=>!desktop()?'':'<fieldset class="sound-pick"><legend>音</legend><label><input type="radio" name="soundKind" value="new"'+(wantsNew()?' checked':'')+'>新しい音（奏者の録音と音源）</label><label><input type="radio" name="soundKind" value="old"'+(wantsNew()?'':' checked')+'>今までの音（軽い合成音）</label><div class="sound-map" role="status"></div></fieldset>';
/** list(): what is needed, from sound-choice. Substitutes are always written out. */
export async function bindSoundPicker(root,list,changed){
 const box=root.querySelector('.sound-pick');if(!box)return;
 if(changed)box.onchange=e=>{if(e.target.name!=='soundKind')return;chooseSound(e.target.value);changed();bindSoundPicker(root,list)};
 const out=box.querySelector('.sound-map');
 if(!wantsNew()){out.textContent='この設定は、この PC のすべての楽譜に使います。';return}
 try{
   const [{nameOf,recorded},{drumNames},{strokeNames}]=await Promise.all([import('./shelf-sound.mjs'),import('./drums.mjs'),import('./engine-electro.mjs')]);
   const kinds={bd:'大太鼓',sd:'小太鼓',crash:'合わせシンバル',sus:'吊りシンバル',gong:'銅鑼',tom:'トム',tri:'トライアングル',tree:'ウィンドチャイム',anvil:'アンビル'};
   const rows=[...new Set(list().filter(x=>x.name||x.drum!=null).map(x=>{
     const from=x.name||drumNames[x.drum],by=x.stroke?kinds[x.stroke]??strokeNames[x.stroke]:nameOf(x.inst);
     return '<li'+(x.instead||x.unknown?' class="instead"':'')+'>'+esc(from)+' → '+esc(by)+(x.unknown?'（パート名から楽器が分からないため。下の「楽器」で選べます）':x.instead?'で代用':recorded(x.inst)?'':'（合成）')+'</li>';
   }))];
   const state=await (await fetch('/vault/compose',{method:'POST',headers:{'x-kanade':'1'},body:'{"action":"ready"}'})).json();
   if(out.isConnected)out.innerHTML=(state.ready?'':'<p>録音の準備がまだです。録音を使う楽器は、今までの音で鳴ります。「作曲」の「音源を準備する」で取得できます。</p>')+'<ul>'+rows.join('')+'</ul>';
 }catch(e){if(out.isConnected)out.textContent='新しい音を確かめられません。今までの音で再生します。'+e.message}
}
