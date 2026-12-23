// "This one or that one": the listener's ear sets how the players play. Only
// the choice is asked for; which setting differed is told afterwards.
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
export async function openTaste({dialog,box,api,post,piece,apply,fail}){
 const audio=new Audio(),urls=[];let now=null,busy=false,which=null;const S=piece();
 const stop=()=>{audio.pause();audio.removeAttribute('src');for(const u of urls.splice(0))URL.revokeObjectURL(u)};
 dialog('<h2>好みを教える</h2><p>同じ所を2通りに弾きます。音量はそろえてあります。</p><div class="tasteBody" aria-live="polite"></div><div class="row"><button data-t="end">閉じる</button></div>');
 const d=box(),body=d.querySelector('.tasteBody');d.addEventListener('close',stop,{once:true});
 const learned=s=>'<p><b>'+s.count+' 回答えました。</b>'+(s.steady==null?'':'　同じ問いへの答えは '+Math.round(s.steady*100)+'% そろっています。')+'</p><table class="tasteTable">'+Object.values(s.settings).map(v=>'<tr><td>'+esc(v.name)+'</td><td>'+v.value+'</td><td><small>初めは '+v.usual+'</small></td><td><small>'+(v.answers?(v.sure>60?'ほぼ決まり':v.sure>25?'見えてきた':'まだ分からない'):'未確認')+'</small></td></tr>').join('')+'</table>';
 async function next(){
   if(busy)return;busy=true;stop();which=null;body.innerHTML='<p>2通りの演奏を作っています…</p>';
   try{const s=piece();now=await api('tasteNext',{piece:s.id,version:s.version});
     if(!d.open)return;const get=async w=>{const u=URL.createObjectURL(new Blob([await post('/vault/compose-sound',{taste:now.pair,which:w},true)],{type:'audio/wav'}));urls.push(u);return u};now.a=await get('a');now.b=await get('b');
     body.innerHTML='<p>'+now.number+' 回目　第'+now.bars+'小節</p><div class="tasteTwo"><button data-t="a">▶ 1つ目</button><button data-t="b">▶ 2つ目</button></div><p><small>何度でも聴けます。</small></p><div class="tastePick"><button data-t="pick:a" disabled>1つ目がよい</button><button data-t="pick:b" disabled>2つ目がよい</button><button data-t="pick:same" disabled>違いが分からない</button><button data-t="pick:neither" disabled>どちらも違う</button></div>';now.heard=new Set();
   }catch(e){body.innerHTML='<p>'+esc(e.message)+'</p><button data-t="next">もう一度</button>'}finally{busy=false}
 }
 d.querySelector('div').onclick=async e=>{
   const b=e.target.closest('[data-t]');if(!b||b.disabled)return;const [op,v]=b.dataset.t.split(':');
   try{
     if(op==='end'){d.close();return}
     if(op==='a'||op==='b'){for(const x of body.querySelectorAll('.tasteTwo button'))x.classList.toggle('on',x===b);if(which===op&&!audio.paused){audio.pause();b.classList.remove('on');return}which=op;audio.src=now[op];await audio.play();now.heard.add(op);if(now.heard.size===2)for(const x of body.querySelectorAll('.tastePick button'))x.disabled=false;return}
     if(op==='pick'){if(busy)return;busy=true;audio.pause();const s=await api('tasteAnswer',{pair:now.pair,pick:v});busy=false;body.innerHTML=learned(s)+'<div class="row"><button class="prime" data-t="next">次を聴く</button><button data-t="apply">この曲に入れる</button><button data-t="forget">覚えたことを消す</button></div>';return}
     if(op==='next')return next();
     if(op==='apply'){const {line}=await api('tasteState',{bars:S.piece.bars});if(!line){b.outerHTML='<small>まだ決められるほど答えがありません。</small>';return}apply(line);d.close();return}
     if(op==='forget'){await api('tasteForget');body.innerHTML='<p>消しました。</p><button data-t="next">初めから聴く</button>'}
   }catch(e){busy=false;fail(e)}
 };
 audio.onended=()=>{for(const x of body.querySelectorAll('.tasteTwo button'))x.classList.remove('on')};
 const s=await api('tasteState').catch(()=>null);if(s?.count){body.innerHTML=learned(s)+'<div class="row"><button class="prime" data-t="next">続きを聴く</button><button data-t="apply">この曲に入れる</button><button data-t="forget">覚えたことを消す</button></div>'}else next();
}
