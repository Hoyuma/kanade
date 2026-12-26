// タグの画面。棚の1行の帯と、1枚の欄（絞り込み・1曲・まとめて・整理）。作曲と譜面で共通。
// 押す所は data-tag で受け、ほかの操作（data-do）とは混ざらない。
import {esc} from './score.mjs';
import {book,changed,norm,tidyName} from './tags.mjs';
const links={on:'連携している',off:'連携していない',need:'途中・要対応'},V={on:[],not:[],link:'',pick:false,picked:new Set(),sheet:null,q:'',ren:null,sure:'',yomi:[],back:null,list:[],box:null};
let redraw=()=>{},area=null,shade=null;
export const onSift=f=>redraw=f;
const linked=(x,k=V.link)=>!k||(k==='on'?x.state!=='off':k==='off'?x.state==='off':['wait','bad'].includes(x.state));
/** x: {id,state}. state: on, off, wait or bad. Two tags chosen: the songs that have both. */
export const sifted=x=>linked(x)&&V.on.every(t=>book.has(x.id,t))&&!V.not.some(t=>book.has(x.id,t));
/** What the shelf is narrowed to, in words. */
export const siftWords=()=>[V.on.join('＋'),V.not.length?V.not.join('・')+' を除く':'',V.link?links[V.link]:''].filter(Boolean).join('　');
export const tagWords=id=>book.of(id).flatMap(t=>[t,book.yomi(t)]).join(' ').toLowerCase();
const sorted=l=>[...l].sort((a,b)=>book.yomi(a).localeCompare(book.yomi(b),'ja'));
export const tagLine=id=>{const l=sorted(book.of(id));return '<div class="tagline" data-words="'+esc(tagWords(id))+'"><span class="tags">'+l.slice(0,8).map(t=>'<span>'+esc(t)+'</span>').join('')+(l.length?'<small class="rest" data-all="'+l.length+'" hidden></small>':'<small>タグなし</small>')+'</span><button type="button" data-tag="song" data-id="'+esc(id)+'">タグ</button></div>'};
export const tagPick=(id,title)=>'<h3>タグ</h3><div class="row tagpick" data-id="'+esc(id)+'">'+picks(id)+'<button type="button" data-tag="song" data-id="'+esc(id)+'" data-title="'+esc(title)+'">タグを付ける・外す</button></div>';
const picks=id=>sorted(book.of(id)).map(t=>'<span class="tagchip" aria-pressed="true"><span>'+esc(t)+'</span></span>').join('')||'<small>タグなし</small>';
export const pickButton=()=>'<button type="button" data-tag="pick" aria-pressed="'+V.pick+'">'+(V.pick?'やめる':'選ぶ')+'</button>';
const base=()=>V.list,count=t=>base().filter(x=>book.has(x.id,t)).length,left=t=>base().filter(x=>sifted(x)&&book.has(x.id,t)).length;
const byUse=l=>{const n=new Map(l.map(t=>[t,count(t)]));return [...l].sort((a,b)=>book.pinned(b)-book.pinned(a)||n.get(b)-n.get(a)||book.yomi(a).localeCompare(book.yomi(b),'ja'))};
const chip=(t,op,{on=false,not=false,some=false,n,off=false,zero=false}={})=>'<button type="button" class="tagchip'+(not?' not':'')+(book.pinned(t)&&!on?' pin':'')+(zero?' zero':'')+'" data-tag="'+op+'" data-name="'+esc(t)+'" aria-pressed="'+(some?'mixed':on)+'"'+(not?' aria-label="'+esc(t)+'を除く"':'')+(off?' disabled':'')+'>'+'<span>'+(some?'一部　':'')+esc(t)+'</span>'+(n==null?'':'<small>'+n+'</small>')+'</button>';
const plain=(op,t,cls='',more='')=>'<button type="button" class="'+cls+'" data-tag="'+op+'" '+more+'>'+t+'</button>';
function prune(){V.on=V.on.filter(book.known);V.not=V.not.filter(book.known)}
/** One line, whatever number of tags there is. What does not fit is behind 絞り込み. */
export function drawBar(box,list){V.box=box;V.list=list;prune();const here=new Set(list.map(x=>x.id));for(const id of V.picked)if(!here.has(id))V.picked.delete(id);bar()}
function bar(){
 const box=V.box;if(!box?.isConnected)return;const many=V.on.length+V.not.length||V.link;
 box.innerHTML='<div class="tagbar" role="group" aria-label="タグと連携で絞り込む">'+plain('filter','絞り込み ▾','tagchip all')+(many?plain('clear','解除','tagchip'):'')+(V.link?'<button type="button" class="tagchip" data-tag="link" data-name="'+V.link+'" aria-pressed="true">'+links[V.link]+'</button>':'')+V.on.map(t=>chip(t,'toggle',{on:true})).join('<span class="tagand">かつ</span>')+(V.on.length&&book.names().length>V.on.length?'<span class="tagand">さらに</span>':'')+V.not.map(t=>chip(t,'toggle',{not:true})).join('')+'</div>';
 const row=box.firstChild,n=new Map(book.names().filter(t=>!V.on.includes(t)&&!V.not.includes(t)).map(t=>[t,left(t)]));if(!row.clientWidth)return;
 // One that would leave nothing stays in sight, with its 0: otherwise it looks as if only one could be chosen.
 const use=byUse([...n.keys()].filter(t=>n.get(t)||V.on.length+V.not.length&&count(t)));
 for(const t of [...use.filter(t=>n.get(t)),...use.filter(t=>!n.get(t))]){row.insertAdjacentHTML('beforeend',chip(t,'toggle',{n:n.get(t),zero:!n.get(t)}));if(row.scrollWidth>row.clientWidth){
   // The first one stays and is shortened to the room there is.
   if(row.children.length===2)row.lastChild.classList.add('fit');else row.lastChild.remove();break}}
}
let wide=0;addEventListener('resize',()=>{if(innerWidth!==wide){wide=innerWidth;bar();if(area?.isConnected)fitTags(area)}});
/** What to say when nothing is left, and the ways out of it. */
export function emptyNote(){
 if(V.on.length<2&&!V.not.length)return '';const names=V.on.map(t=>'「'+esc(t)+'」').join('と');
 return '<div class="tagnone"><p>'+(V.on.length>1?names+'の'+(V.on.length>2?'すべて':'両方')+'を持つ曲は'+(V.not.length||V.link?'、いまの条件では':'まだ')+'ありません。':'当てはまる曲はありません。')+'</p><div class="row">'+(V.on.length>1?V.on.map(t=>'<button type="button" data-tag="only" data-name="'+esc(t)+'">「'+esc(t)+'」だけ　'+count(t)+'曲</button>').join(''):'')+plain('clear','絞り込みを解除')+'</div></div>';
}
/** As many tags as can be read in the room there is, and how many more there are. */
export function fitTags(root){
 const boxes=[...root.querySelectorAll('.tagline .tags')].filter(b=>b.clientWidth);
 for(const box of boxes){const rest=box.querySelector('.rest');if(!rest)continue;const l=[...box.querySelectorAll(':scope>span')],all=+rest.dataset.all;box.classList.remove('only');for(const e of l)e.hidden=false;
   const tell=()=>{const n=all-l.filter(e=>!e.hidden).length;rest.hidden=!n;rest.textContent=n?'＋'+n:''};tell();
   for(let k=l.length-1;k>0&&box.scrollWidth>box.clientWidth;k--){l[k].hidden=true;tell()}
   if(box.scrollWidth>box.clientWidth)box.classList.add('only')}
}
// ---- 何曲か選んで、まとめて付ける
const songOf=el=>el.dataset.piece??el.dataset.song;
export function afterDraw(list){
 area=list;fitTags(list);for(const el of list.querySelectorAll('.album'))el.classList.toggle('picked',V.pick&&V.picked.has(songOf(el)));
 list.classList.toggle('picking',V.pick);document.querySelector('.pickbar')?.remove();for(const b of document.querySelectorAll('[data-tag=pick]')){b.textContent=V.pick?'やめる':'選ぶ';b.setAttribute('aria-pressed',V.pick)}
 if(!V.pick||!V.box?.isConnected)return;const el=document.createElement('div');el.className='pickbar';el.innerHTML='<b role="status">'+V.picked.size+' 曲を選択</b>'+plain('pickAll','すべて')+plain('bulk','タグを付ける','prime',V.picked.size?'':'disabled');list.after(el);
}
const shownSongs=()=>[...area?.querySelectorAll('.album:not([hidden])')??[]].map(songOf);
// ---- 1枚の欄
const targets=()=>V.sheet.songs,stateOf=t=>{const l=targets(),n=l.filter(id=>book.has(id,t)).length;return n===l.length?'on':n?'some':'off'},match=(t,q)=>!q||norm(t).includes(norm(q))||norm(book.yomi(t)).includes(norm(q));
const kana='あかさたなはまやらわ',rowOf=t=>{const c=norm(book.yomi(t)).normalize('NFD')[0];return c>='あ'&&c<='ん'?[...kana].findLast(r=>r<=c):'他'};
function open(type,songs=[],title=''){
 if(!shade){shade=document.createElement('dialog');shade.className='tagsheet';shade.setAttribute('aria-label','タグ');document.body.append(shade);
   shade.addEventListener('click',e=>{if(e.target===shade)shut(true)});shade.addEventListener('close',()=>{V.sheet=V.back=null;redraw();document.querySelectorAll('.tagpick').forEach(el=>{const b=el.lastElementChild;el.innerHTML=picks(el.dataset.id);el.append(b)})});
   shade.addEventListener('cancel',e=>{if(V.sheet?.type==='manage'&&V.back){e.preventDefault();shut()}});
   shade.addEventListener('input',e=>{if(e.target.id==='tagWord'){V.q=e.target.value;if(!V.q)V.yomi=[];if(!e.isComposing)sheet()}});
   // The reading is what was typed before it was turned into kanji. Not every keyboard tells it.
   let typed='';shade.addEventListener('compositionstart',()=>typed='');shade.addEventListener('compositionupdate',e=>{if(/^[ぁ-ゖァ-ヶー]+$/.test(e.data??''))typed=e.data});
   shade.addEventListener('compositionend',e=>{if(e.target.id!=='tagWord')return;if(typed&&e.data)V.yomi.push([e.data,typed]);V.q=e.target.value;sheet()});
   shade.addEventListener('keydown',e=>{if(e.key!=='Enter'||e.isComposing)return;if(e.target.id==='tagNew'){e.preventDefault();return act('renamed',V.ren)}if(e.target.id!=='tagWord')return;e.preventDefault();const q=tidyName(V.q),t=book.names().find(t=>norm(t)===norm(q));if(!q||V.sheet.type==='manage')return;if(t){act('mark',t);V.q='';sheet()}else if(V.sheet.type!=='filter')act('make')});
 }
 V.q='';V.yomi=[];V.ren=null;V.sure='';V.sheet={type,songs,title};sheet();if(!shade.open)shade.showModal();shade.querySelector('.tagbody').scrollTop=0;
}
function shut(all){if(!all&&V.sheet?.type==='manage'&&V.back){V.sheet=V.back;V.back=null;V.q='';V.ren=null;return sheet()}shade.close()}
function sheet(){
 const f=V.sheet.type==='filter',m=V.sheet.type==='manage',q=tidyName(V.q),names=book.names().filter(t=>match(t,q)),exact=book.names().some(t=>norm(t)===norm(q)),n=f?new Map(book.names().map(t=>[t,left(t)])):null;
 const mark=t=>{if(!f){const s=stateOf(t);return chip(t,'mark',{on:s==='on',some:s==='some'})}const on=V.on.includes(t),not=V.not.includes(t);return chip(t,'mark',{on,not,n:on||not?count(t):n.get(t),zero:!on&&!not&&!n.get(t)})};
 const sect=(t,l)=>l.length?'<section class="tagsect"><h3>'+t+'</h3><div class="tagcloud">'+l.map(mark).join('')+'</div></section>':'';
 const chosen=f?[...V.on,...V.not]:m?[]:sorted(book.names().filter(t=>stateOf(t)!=='off')),none=f?names.filter(t=>!chosen.includes(t)&&!count(t)):[],rest=t=>!chosen.includes(t)&&!none.includes(t);
 let inside='';
 if(m)inside=byUse(names).map(t=>V.ren===t?'<div class="tagrow"><input id="tagNew" maxlength="30" aria-label="新しい名前" value="'+esc(t)+'">'+plain('renamed','決める','prime','data-name="'+esc(t)+'"')+plain('rename','やめる')+'</div><small>すでにある名前にすると、1つにまとまります。</small>':'<div class="tagrow"><span>'+esc(t)+'　<small>'+book.songs(t).size+' 曲</small></span>'+plain('pin',book.pinned(t)?'★ 固定中':'☆ 固定','','data-name="'+esc(t)+'"')+plain('rename','名前','','data-name="'+esc(t)+'"')+plain('drop',V.sure===t?'本当になくす':'なくす',V.sure===t?'danger':'','data-name="'+esc(t)+'"')+'</div>').join('')||'<p>タグはまだありません。</p>';
 else if(q)inside=(!f&&!exact?plain('make','＋「'+esc(q)+'」を新しく作って付ける','prime'):'')+(names.length?sect('見つかったタグ '+names.length,byUse(names)):f?'<p>「'+esc(q)+'」に合うタグはありません。</p>':'');
 else{
   const recent=f?[]:book.recent().filter(rest),top=byUse(names.filter(t=>rest(t)&&!recent.includes(t))).slice(0,8),groups=new Map();for(const t of sorted(names.filter(t=>rest(t)&&!top.includes(t)&&!recent.includes(t)))){const r=rowOf(t);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(t)}
   inside=(f?'<section class="tagsect"><h3>スマホとの連携</h3><div class="tagcloud">'+Object.entries(links).map(([k,t])=>'<button type="button" class="tagchip" data-tag="link" data-name="'+k+'" aria-pressed="'+(V.link===k)+'">'+t+'</button>').join('')+'</div></section>':sect('最近使った',recent))+sect('よく使う',top)+[...kana,'他'].filter(r=>groups.has(r)).map(r=>sect(r+(r==='他'?'':'行'),groups.get(r))).join('')+(none.length?'<p class="hint">この棚の曲に付いていないタグ '+none.length+'個は隠しています。名前で探すと出ます。</p>':'')+(!book.names().length?'<p class="hint">'+(f?'タグはまだありません。曲の「タグ」から付けられます。':'名前を打つと、新しいタグを作れます。')+'</p>':'');
 }
 const title=f?'絞り込み':m?'タグの整理':V.sheet.type==='bulk'?targets().length+' 曲にタグを付ける':V.sheet.title,old=shade.querySelector('.tagbody')?.scrollTop??0,focus=document.activeElement?.id==='tagWord',pos=shade.querySelector('#tagWord')?.selectionStart;
 shade.innerHTML='<header><div class="row"><h2>'+esc(title)+'</h2>'+(m?'':plain('manage','整理'))+plain('shut',m&&V.back?'戻る':'閉じる')+'</div><input id="tagWord" type="search" maxlength="60" autocomplete="off" placeholder="'+(f||m?'タグを探す（よみでも）':'タグを探す、または新しく作る')+'" aria-label="タグを探す" value="'+esc(V.q)+'">'+(chosen.length?'<div class="tagon">'+chosen.map(mark).join('')+'</div>':'')+'</header><div class="tagbody">'+inside+'</div>'+(f?'<footer><span>選んだタグを<b>全部</b>持つ曲<br><small>もう一度押すと「除く」</small></span>'+plain('clear','解除')+plain('shut',base().filter(sifted).length+' 曲を見る','prime')+'</footer>':'');
 shade.querySelector('.tagbody').scrollTop=old;if(focus){const e=shade.querySelector('#tagWord');e.focus();try{e.setSelectionRange(pos,pos)}catch{}}
}
const reading=q=>{let s=q;for(const [text,yomi] of V.yomi)s=s.replace(text,yomi);return /^[ぁ-ゖァ-ヶーa-z0-9 ]+$/i.test(s)?norm(s):''};
const flip=(l,t)=>l.includes(t)?l.filter(x=>x!==t):[...l,t],soon=()=>{bar();redraw()};
function act(op,name,el){
 if(op==='filter')return open('filter');
 if(op==='song')return open('song',[el.dataset.id],el.dataset.title??el.closest('.album')?.querySelector('b')?.textContent??'タグ');
 if(op==='bulk')return open('bulk',[...V.picked]);
 if(op==='manage'){V.back=V.sheet;V.sheet={type:'manage',songs:[]};V.q='';return sheet()}
 if(op==='shut')return shut();
 // On the shelf a press only adds or takes away. 除く is for the sheet.
 if(op==='toggle'){if(V.not.includes(name))V.not=flip(V.not,name);else V.on=flip(V.on,name);return soon()}
 if(op==='only'){V.on=[name];V.not=[];return soon()}
 if(op==='link'){V.link=V.link===name?'':name;return V.sheet?sheet():soon()}
 if(op==='clear'){V.on=[];V.not=[];V.link='';return V.sheet?sheet():soon()}
 if(op==='pick'){V.pick=!V.pick;getSelection()?.removeAllRanges();V.picked.clear();return afterDraw(area)}
 if(op==='pickAll'){const l=shownSongs(),all=l.every(id=>V.picked.has(id));V.picked=new Set(all?[]:l);return afterDraw(area)}
 if(op==='mark'){
   if(V.sheet.type==='filter'){if(V.on.includes(name)){V.on=flip(V.on,name);V.not=[...V.not,name]}else if(V.not.includes(name))V.not=flip(V.not,name);else V.on=[...V.on,name];return sheet()}
   const add=stateOf(name)!=='on';for(const id of targets())add?book.add(id,name):book.remove(id,name);
 }
 if(op==='make'){const q=tidyName(V.q);if(!q)return;const t=book.make(q,reading(q));for(const id of targets())book.add(id,t);V.q='';V.yomi=[]}
 if(op==='pin')book.pin(name);
 if(op==='rename'){V.ren=name??null;V.sure='';sheet();const e=shade.querySelector('#tagNew');e?.focus();return e?.select()}
 if(op==='renamed'){const to=book.rename(name,shade.querySelector('#tagNew').value);for(const k of ['on','not'])V[k]=[...new Set(V[k].map(x=>x===name?to:x))];V.ren=null}
 if(op==='drop'){if(V.sure!==name){V.sure=name;return sheet()}V.sure='';book.drop(name);prune()}
 if(V.sheet)sheet();return changed();
}
document.addEventListener('click',e=>{
 const b=e.target.closest?.('[data-tag]');if(b){e.stopPropagation();return act(b.dataset.tag,b.dataset.name,b)}
 // While songs are being chosen, a press on a card chooses it and does nothing else.
 const card=V.pick&&area?.isConnected&&e.target.closest?.('.album');if(card&&area.contains(card)){e.preventDefault();e.stopPropagation();const id=songOf(card);V.picked.has(id)?V.picked.delete(id):V.picked.add(id);afterDraw(area)}
},true);
