// プレイヤーの画面。棚のタブの1つと、棚の下に残る小さな再生、選ぶための欄。
import {S,acts,barNow,can,rangesOf,setRows,setup,spansNow,tickAt,titleOf,whyNot} from './player.mjs';
import {esc,score} from './compose-view.mjs';
import {coverBox,fillCovers,look,sortPieces,sorts} from './piece-about.mjs';
import {entries,markAt,markText,markWord} from './marks.mjs';
import {now} from './play-queue.mjs';
import {ic} from './icons.mjs';
import {book} from './tags.mjs';
import {desktop} from './sync.mjs';
const time=t=>(t/60|0)+':'+String(Math.floor(t%60)).padStart(2,'0'),b=(op,t,{cls='',label='',on,off}={})=>'<button type="button" data-p="'+op+'"'+(cls?' class="'+cls+'"':'')+(label?' aria-label="'+esc(label)+'" title="'+esc(label)+'"':'')+(on==null?'':' aria-pressed="'+on+'"')+(off?' disabled':'')+'>'+t+'</button>';
const root=document.createElement('section'),roll=document.createElement('div'),box=document.createElement('dialog'),mini=document.createElement('aside');root.className='kp';roll.className='kroll';box.className='kp-sheet';mini.className='kp-mini';mini.hidden=true;mini.setAttribute('aria-label','再生中');document.body.append(mini,box);
let env={},sheet=null,drawn=null,rollKey='',follow=null,shelf={ids:[],label:'すべての曲'};
const pick={from:'shelf',tags:[],how:'all',sort:'changed',mix:false,only:'all'};
const hue=id=>{let h=7;for(const c of id)h=(h*31+c.charCodeAt(0))%360;return h};
/** env: db, rows() for the shelf's songs, notice, visit(piece,{bar,loop}), shown(): which tab is on. */
export function init(e){env=e;setup({db:e.db,told:draw,ticked:live,say:e.notice})}
export const showing=l=>{shelf=l;if(sheet==='range')sheets.range()};
export const pause=()=>acts.pause(),flow=(ids,o)=>acts.flow(ids,o);
/** From the menu of one song. With nothing in the list it begins one, without a sound. */
export const add=(id,next)=>{next?acts.soon(id):acts.last(id)};
// ---- The page
const words={off:'くり返さない',all:'全曲をくり返す',one:'1曲をくり返す'},levels={normal:'ふつう',up:'大きく',mute:'消す'},ways={all:'曲の全部',range:'練習する範囲',mine:'自分の出番'};
const who=id=>{const v=S.rows.get(id)?.about?.values??{};return [v.composer,v.band].filter(Boolean).map(esc).join('　')},cover=id=>{const r=S.rows.get(id);return r?coverBox(r):'<span class="piece-art"></span>'};
/** 曲の地図. Height is how strong the music is; above are the letters, below where the own part plays. */
function map(s){
 const W=1000,x=bar=>s.sec(s.P.starts[Math.min(bar,s.P.bars+1)])/s.end*W,pt=s.strong.map((v,k)=>[(x(k+1)+x(k+2))/2,62-6-v*46]);let d='M0 62 L0 '+(pt[0]?.[1]??56);
 pt.forEach((p,k)=>{const n=pt[k+1];d+=n?' Q'+p.map(v=>v.toFixed(1)).join(' ')+' '+((p[0]+n[0])/2).toFixed(1)+' '+((p[1]+n[1])/2).toFixed(1):' L'+W+' '+p[1].toFixed(1)});d+=' L'+W+' 62 Z';
 const band=(l,y,h,c)=>l.map(([a,z])=>'<rect class="'+c+'" x="'+x(a).toFixed(1)+'" y="'+y+'" width="'+Math.max(2,x(z+1)-x(a)).toFixed(1)+'" height="'+h+'" rx="1.500"/>').join('');
 let last=-99;const signs=s.marks.map(m=>{const at=x(m.bar)/W*100;if(m.start||!m.sign||at-last<4.2||at>97)return '';last=at;return '<i style="left:'+at.toFixed(2)+'%">'+esc(m.sign)+'</i>'}).join('');
 return '<div class="ksigns" aria-hidden="true">'+signs+'</div><div class="kmap"><svg viewBox="0 0 1000 74" preserveAspectRatio="none" aria-hidden="true"><defs><clipPath id="kdone"><rect id="kdoneRect" x="0" y="0" width="0" height="74"/></clipPath></defs>'+(S.loop?band([S.loop],0,62,'kloop'):'')+'<path class="kleft" d="'+d+'"/><path class="kdone" clip-path="url(#kdone)" d="'+d+'"/>'+band(rangesOf(s.id).filter(r=>r[0]<=s.P.bars),0,3,'krange')+band(s.runs,68,4,'kmine')+'</svg><input type="range" id="kseek" min="0" max="'+s.end+'" step=".1" aria-label="再生位置"></div>';
}
const loopWord=()=>S.loop?S.loop.join('–')+' 小節'+(S.speed<1?'　'+Math.round(S.speed*100)+'%':''):'範囲反復';
function draw(){
 const id=now(S.q),s=S.song;document.body.classList.toggle('has-mini',!!id&&S.used);drawMini();
 if(sheet&&!box.contains(document.activeElement?.matches?.('input')?document.activeElement:null))sheets[sheet]?.();
 if(!root.isConnected)return;const top=root.querySelector('.kqueue ol')?.scrollTop??0,down=root.querySelector('.kstage')?.scrollTop??0,side=root.querySelector('.kjump')?.scrollLeft??0,focus=root.contains(document.activeElement)&&document.activeElement.dataset.p;
 root.style.setProperty('--h',hue(id??'kanade'));
 if(!id){root.innerHTML='<div class="kidle"><h1>何を流しますか</h1><p>曲を開かずに、棚の曲を続けて聴けます。</p><div class="row">'+b('sheet:range','流す曲を選ぶ',{cls:'prime'})+b('all',ic.shuffle+'すべてシャッフル')+'</div></div>';return}
 const l=S.q.list,after=l.slice(S.q.at+1).find(can),wait=S.note;
 root.innerHTML='<div class="kstage"><div class="kart">'+(S.art==='score'?'<div class="kslot"></div>':'<div class="kcover">'+cover(id)+'</div>')+'</div><div class="kname"><div><h1>'+esc(titleOf(id))+'</h1><p>'+(wait&&wait!=='次の曲へ'?'<b role="status">'+esc(wait)+'</b>':who(id)||'　')+'</p></div>'+b('art:'+(S.art==='score'?'cover':'score'),S.art==='score'?'表紙':'譜面',{cls:'kpill',label:S.art==='score'?'表紙を出す':'流れる譜面を出す'})+'</div>'+
  (s?map(s)+'<div class="ktime"><span data-live="time"></span><b data-live="bar"></b><span>'+time(s.end)+'</span></div><div class="kjump" role="group" aria-label="練習番号へ移る">'+s.marks.map(m=>b('bar:'+m.bar,esc(markWord(m)),{label:markText(m)})).join('')+'</div>':'<div class="kwait"></div>')+
  '<div class="kkeys">'+b('shuffle',ic.shuffle,{label:S.q.shuffle?'シャッフル中。並び順に戻す':'シャッフルする',on:S.q.shuffle})+b('back',ic.back,{label:'曲の頭・前の曲'})+b('play',S.want?ic.pause:ic.play,{cls:'kplay',label:S.want?'一時停止':'再生'})+b('next',ic.next,{label:'次の曲'})+b('repeat',ic.repeat+(S.q.repeat==='one'?'<sub>1</sub>':''),{label:words[S.q.repeat],on:S.q.repeat!=='off'})+'</div>'+
  '<div class="kmore">'+b('sheet:loop',ic.loop+'<span>'+loopWord()+'</span>',{on:!!S.loop,off:!s})+b('sheet:part',ic.part+'<span>'+(s?.own?esc(s.ownName)+(S.level==='normal'?'':'　'+levels[S.level]):'自分のパート')+'</span>',{on:S.level!=='normal'&&!!s?.own,off:!s})+b('spot',ic.spot+'<span>ここに印</span>',{off:!s})+b('sheet:set',ic.more+'<span>'+(S.sleep?S.sleep==='song'?'この曲まで':'タイマー中':'再生の設定')+'</span>',{on:!!S.sleep})+'</div>'+
  '<div class="kgo">'+b('visit','開く　<small data-live="from"></small>',{cls:'prime',off:!s})+b('sheet:queue',ic.list+'<span><small>'+(S.q.at+1)+' / '+l.length+'</small>'+(after&&S.q.repeat!=='one'?'次　'+esc(titleOf(after)):'流す曲')+'</span>',{cls:'knext'})+'</div>'+(S.spots.length?b('sheet:spots','印を付けた所　'+S.spots.length,{cls:'kquiet'}):'')+'</div>'+
  '<aside class="kqueue" aria-label="流す曲">'+queueHead()+'<ol>'+queue()+'</ol></aside>';
 const slot=root.querySelector('.kslot');if(slot)slot.replaceWith(roll);const ol=root.querySelector('.kqueue ol');ol.scrollTop=top;const j=root.querySelector('.kjump');if(j)j.scrollLeft=side;root.querySelector('.kstage').scrollTop=drawn===id?down:0;drawn=id;
 if(focus)root.querySelector('[data-p="'+CSS.escape(focus)+'"]')?.focus({preventScroll:true});covers(root);marked=0;live();
}
const covers=el=>fillCovers(el,[...S.rows.values()],env.db),waysRow=()=>'<div class="kseg" role="group" aria-label="流し方">'+Object.entries(ways).map(([k,t])=>b('only:'+k,t,{on:S.only===k})).join('')+'</div>';
const queueHead=()=>'<header><div><b>'+esc(S.q.label||'流す曲')+'</b><small>'+(S.q.at+1)+' / '+S.q.list.length+' 曲　'+(S.q.shuffle?'シャッフル':'並び順')+'</small></div>'+b('sheet:range','変える',{cls:'kpill'})+'</header>'+waysRow();
const queue=()=>S.q.list.map((id,k)=>{const why=whyNot(id),on=k===S.q.at,t=titleOf(id),len=S.rows.get(id)?.row?.seconds;return '<li class="'+(on?'on':k<S.q.at?'past':'')+(why?' skip':'')+'">'+b((why?'none:':'jump:')+k,cover(id)+'<span><b>'+esc(t)+'</b><small>'+(why?esc(why):[who(id),len?time(len):''].filter(Boolean).join('　')||'　')+'</small></span>',{cls:'kopen'})+(k>S.q.at+1&&!why?b('soon:'+esc(id),ic.up,{label:t+'を次に流す'}):'')+(on?'':b('drop:'+k,ic.x,{label:t+'を列から外す'}))+'</li>'}).join('');
// ---- 流れる譜面. The sheet of the own part (or the one that leads), following the sound.
function drawRoll(){
 const s=S.song;if(!roll.isConnected||!roll.clientWidth)return;if(!s){if(rollKey){roll.textContent='';rollKey=''}return}
 const part=s.own??s.P.parts.find(p=>p.notes.length)?.id,key=[s.id,s.version,part,roll.clientWidth].join();if(key===rollKey)return;rollKey=key;for(const c of roll.querySelectorAll('canvas'))c.width=c.height=0;roll.textContent='';leaf=document.createElement('div');leaf.className='kleaf';roll.append(leaf);
 const r=score(leaf,{piece:s.P,layout:'part',part,pitch:'written',bar:1,span:4,sel:new Set()},{heard:()=>true,part(){},seek:t=>acts.seek(s.sec(s.P.starts[barAt(t)])),pick:(id,n)=>acts.seek(s.sec(s.P.starts[barAt(n.at)]))});
 const barAt=t=>s.P.starts.findLastIndex((v,i)=>i>0&&i<=s.P.bars&&v<=t),c=roll.querySelector('canvas'),press=c.onpointerdown;c.onpointerdown=null;c.onclick=press;follow=r.x;follow(tickAt(S.pos),false);line=roll.querySelector('.cur')?.style.top;place();
}
// The line that sounds is kept in the middle, however low the window is. The paper is moved,
// not scrolled: on an iPhone a scroll in here took the page around it back to the top.
let leaf=null;const place=()=>{leaf.style.transform='translateY('+-middle()+'px)'};
const middle=()=>{const c=roll.querySelector('.cur');return c?Math.max(0,Math.min(leaf.offsetHeight-roll.clientHeight,c.offsetTop+c.offsetHeight/2-roll.clientHeight/2+4)):0};
let marked=0,said='',line='';
function live(){
 const s=S.song;if(!s)return drawMiniTime();const bar=barNow(),pct=S.pos/s.end;drawMiniTime();if(!root.isConnected||document.hidden)return;
 drawRoll();if(follow&&rollKey){follow(tickAt(S.pos),false);const y=roll.querySelector('.cur')?.style.top;if(y!==line){line=y;place()}}
 const text=[time(S.pos),bar,S.turns,S.place.turn,S.place.k].join();root.querySelector('#kdoneRect')?.setAttribute('width',pct*1000);const k=root.querySelector('#kseek');if(k&&!k.matches(':active'))k.value=S.pos;if(text===said&&marked===bar)return;said=text;
 const put=(n,t)=>{for(const e of root.querySelectorAll('[data-live='+n+']'))e.textContent=t};put('time',time(S.pos));put('from',bar+' 小節');put('bar',bar+' / '+s.P.bars+' 小節'+(S.loop?'　'+(S.turns+1)+'回目':S.only==='range'&&spansNow()?'　'+(S.place.turn+1)+' / '+S.times+'回':S.only==='mine'&&spansNow()?'　出番 '+Math.min(S.place.k+1,spansNow())+' / '+spansNow():''));
 if(marked!==bar){marked=bar;const m=markAt(s.marks,bar);for(const e of root.querySelectorAll('.kjump button')){const on=e.dataset.p==='bar:'+m.bar;if(on!==e.classList.contains('on')){e.classList.toggle('on',on);if(on){const r=e.parentNode;r.scrollTo({left:e.offsetLeft-r.clientWidth/2+e.clientWidth/2,behavior:'smooth'})}}}}
}
// ---- 小さな再生
function drawMini(){
 const id=now(S.q),on=!!id&&S.used&&['shelf','sync'].includes(env.shown?.());mini.hidden=!on;if(!on)return;mini.style.setProperty('--h',hue(id));const held=mini.contains(document.activeElement)&&document.activeElement.dataset.p;
 mini.innerHTML='<i class="kline"></i>'+b('open',cover(id)+'<span><b>'+esc(titleOf(id))+'</b><small></small></span>',{cls:'kopen',label:'プレイヤーを開く'})+b('back',ic.back,{label:'前の曲',cls:'kwide'})+b('play',S.want?ic.pause:ic.play,{label:S.want?'一時停止':'再生'})+b('next',ic.next,{label:'次の曲'})+b('quit',ic.x,{label:'プレイヤーを終える'});if(held)mini.querySelector('[data-p="'+held+'"]')?.focus({preventScroll:true});covers(mini);miniText='';drawMiniTime();
}
let miniText='';function drawMiniTime(){if(mini.hidden)return;const s=S.song,t=s?time(S.pos)+' / '+time(s.end)+'　'+barNow()+' 小節':S.note;const l=mini.querySelector('.kline');if(l)l.style.width=(s?S.pos/s.end*100:0)+'%';if(t!==miniText){miniText=t;const e=mini.querySelector('small');if(e)e.textContent=t}}
export const refreshMini=drawMini;
// ---- 欄。選んでも閉じない
const show=(name,title,inside,foot='')=>{const y=sheet===name?box.querySelector('.kbody')?.scrollTop??0:0,focus=box.contains(document.activeElement)&&document.activeElement.dataset.p;sheet=name;box.style.setProperty('--h',hue(now(S.q)??'kanade'));box.innerHTML='<header><h2>'+esc(title)+'</h2>'+b('shut','閉じる',{cls:'kpill'})+'</header><div class="kbody">'+inside+'</div>'+(foot?'<footer>'+foot+'</footer>':'');if(!box.open)box.showModal();box.querySelector('.kbody').scrollTop=y;if(focus)box.querySelector('[data-p="'+CSS.escape(focus)+'"]')?.focus({preventScroll:true});covers(box)};
const sect=(t,x)=>'<section><h3>'+t+'</h3>'+x+'</section>',opts=(op,l,at)=>'<div class="kopts">'+l.map(([k,t])=>b(op+':'+esc(k),esc(t),{on:String(k)===String(at)})).join('')+'</div>';
function chosen(){
 const rows=[...S.rows.values()];if(pick.from==='shelf')return {ids:shelf.ids,label:shelf.label};
 const l=pick.from==='all'?rows:rows.filter(r=>pick.tags.length&&(pick.how==='all'?pick.tags.every(t=>book.has(r.piece,t)):pick.tags.some(t=>book.has(r.piece,t))));
 const kept={sort:look.sort,down:look.down};let out;try{look.sort=pick.sort;look.down=!['title','composer'].includes(pick.sort);out=sortPieces(l)}finally{Object.assign(look,kept)}
 return {ids:out.map(r=>r.piece),label:pick.from==='all'?'すべての曲':pick.tags.join(pick.how==='all'?'＋':'か')};
}
const sheets={
 range(){
   const c=chosen(),ok=(k=pick.only)=>c.ids.filter(id=>!whyNot(id,k==='mine'?'all':k)).length,big=(op,on,t,x)=>b(op,'<b>'+t+'</b><small>'+x+'</small>',{cls:'kbig',on}),tags=book.names().filter(t=>[...S.rows.keys()].some(id=>book.has(id,t)));
   show('range','流す曲を選ぶ',sect('範囲',big('from:shelf',pick.from==='shelf','いま棚に出ている曲',esc(shelf.label)+'　'+shelf.ids.length+' 曲')+(tags.length?big('from:tag',pick.from==='tag','タグで選ぶ','棚の絞り込みは変わりません')+(pick.from==='tag'?'<div class="kopts">'+tags.map(t=>b('tag:'+esc(t),esc(t),{on:pick.tags.includes(t)})).join('')+'</div>'+(pick.tags.length>1?opts('how',[['all','すべてを持つ曲'],['any','どれかを持つ曲']],pick.how):''):''):'')+big('from:all',pick.from==='all','すべての曲',S.rows.size+' 曲'))+
    sect('流し方',big('way:all',pick.only==='all','曲の全部','頭から終わりまで')+big('way:range',pick.only==='range','練習する範囲だけ　'+ok('range')+' 曲','プレイヤーで覚えた範囲を、曲をまたいで続けて')+(pick.only==='range'?opts('times',[[1,'1回ずつ'],[2,'2回ずつ'],[4,'4回ずつ']],S.times):'')+big('way:mine',pick.only==='mine','自分の出番だけ','自分のパートが鳴る所を、2小節前から。パートのない曲は飛ばします'))+
    sect('順番',opts('mix',[[0,'並び順'],[1,'シャッフル']],+pick.mix)+(pick.mix?'<small>全曲を1回ずつ、順不同で流します</small>':pick.from==='shelf'?'<small>棚と同じ並び</small>':opts('sort',Object.entries(sorts).map(([k,v])=>[k,v[0]]),pick.sort))),
    '<small>'+(ok()<c.ids.length?'流す所がない '+(c.ids.length-ok())+' 曲は飛ばします':'')+'</small>'+b('start',ic.play+ok()+' 曲を流す',{cls:'prime',off:!ok()}))},
 queue(){show('queue','流す曲',queueHead()+'<ol class="klist">'+queue()+'</ol>')},
 loop(){
   const s=S.song;if(!s)return shut();const bar=barNow(),l=S.loop,edge=(k,t)=>'<div class="kedge"><b>'+t+'</b>'+b('edge:'+k+':-1','−',{label:t+'を1小節前へ'})+'<output>'+(l?l[k]:'–')+'</output>'+b('edge:'+k+':1','＋',{label:t+'を1小節後へ'})+b('here:'+k,'いまの '+bar+' 小節')+'</div>',m=markAt(s.marks,bar),after=s.marks[s.marks.indexOf(m)+1],near=entries(s.runs,0).find(r=>r[1]>=bar),saved=rangesOf(s.id);
   show('loop','範囲をくり返す',sect('範囲',edge(0,'始まり')+edge(1,'終わり')+'<div class="kopts">'+b('take:'+m.bar+':'+((after?.bar??s.P.bars+1)-1),esc(markWord(m)+(m.sign||!m.name?'':'　'+m.name))+' のまとまり')+(near?b('take:'+near.join(':'),esc(s.ownName)+'の出番　'+near.join('–')):'')+b('take:'+bar+':'+Math.min(s.P.bars,bar+7),'ここから8小節')+'</div>')+(saved.length?sect('覚えた範囲','<div class="kopts">'+saved.map(r=>b('take:'+r.join(':'),r.join('–')+' 小節',{on:l?.join()===r.join()})).join('')+'</div>'):'')+
    sect('速さ',opts('speed',[[1,'100%'],[.85,'85%'],[.7,'70%'],[.5,'50%']],S.speed)+'<div class="kopts">'+b('ramp','くり返すたびに 5% ずつ速く',{on:S.ramp})+'</div>'),
    l?b('unloop','くり返しをやめる')+(saved.some(r=>r.join()===l.join())?b('forget','覚えた範囲から外す'):b('keep','この範囲を覚える',{cls:'prime'})):'<small>覚えた範囲は、「練習する範囲」で曲をまたいで続けて流せます。この端末に残ります。</small>')},
 part(){
   const s=S.song;if(!s)return shut();const parts=s.P.parts.filter(p=>p.notes.length);
   show('part','自分のパート',sect('この曲のパート','<select id="kpart" aria-label="自分のパート">'+(s.own?'':'<option value="">選んでください</option>')+parts.map(p=>'<option value="'+esc(p.id)+'"'+(p.id===s.own?' selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select><small>ほかの曲でも、同じ楽器のパートを自分のパートにします。</small>')+(s.own?sect('音',opts('level',Object.entries(levels),S.level)+(S.levelNote?'<p role="status"><b>'+esc(S.levelNote)+'</b></p>'+(!desktop()&&/分けて受け取って/.test(S.levelNote)?b('askPart','PC に頼む',{cls:'prime'}):''):'')+'<small>「大きく」で覚え、「消す」で一緒に吹けます。'+(desktop()?'初めての曲は、音を分けるのに時間がかかります。':'「軽い音」で鳴らすので、画面を消すと止まります。')+'</small>'):''))},
 set(){show('set','再生の設定',sect('自動で止める',opts('sleep',[['off','止めない'],[15,'15分後'],[30,'30分後'],[60,'60分後'],['song','この曲で']],S.sleep==null?'off':S.sleep==='song'?'song':S.sleepFor)+(typeof S.sleep==='number'?'<small>'+new Date(S.sleep).toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit'})+' に止まります</small>':''))+sect('曲と曲の間',opts('gap',[[0,'空けない'],[2,'2秒'],[5,'5秒']],S.gap)+'<small>スマホの画面を消している間は、空けずに続けます。</small>')+(S.spots.length?sect('印を付けた所',b('sheet:spots',S.spots.length+' か所を見る',{cls:'kbig'})):''))},
 spots(){show('spots','印を付けた所',S.spots.length?'<ol class="klist">'+S.spots.map((x,k)=>'<li>'+b('see:'+k,cover(x.piece)+'<span><b>'+esc(S.rows.get(x.piece)?.title??x.title)+'</b><small>'+x.bar+' 小節　楽譜で開く</small></span>',{cls:'kopen'})+b('unspot:'+k,ic.x,{label:'印を消す'})+'</li>').join('')+'</ol>':'<p>まだありません。</p>')}
};
const shut=()=>{sheet=null;if(box.open)box.close()};box.addEventListener('close',()=>sheet=null);box.addEventListener('click',e=>{if(e.target===box)shut()});
/** From the menu: what is on the shelf now is asked for, and the song of last time is shown. */
export async function page(host){host.textContent='';host.append(root);draw();await rowsNow();draw();acts.wake()}
export const setShelfRows=rows=>setRows(rows);
async function rowsNow(){try{const r=await env.rows();setRows(r)}catch(e){env.notice(e.message)}}
export async function choose(){await rowsNow();if(!shelf.ids.length)shelf={ids:sortPieces([...S.rows.values()]).map(r=>r.piece),label:'すべての曲'};sheets.range()}
const edges=(k,v)=>{const b=barNow(),l=[...S.loop??[b,Math.min(S.song.P.bars,b+3)]];l[k]=v(l[k]);if(l[0]>l[1])l[1-k]=l[k];acts.loop(l)};
const press={
 play:()=>acts.play(),next:()=>acts.next(),back:()=>acts.back(),quit:()=>acts.quit(),shuffle:()=>acts.shuffle(),repeat:()=>acts.repeat(),bar:v=>acts.bar(v),jump:v=>acts.jump(v),soon:v=>acts.soon(v),drop:v=>acts.drop(v),only:v=>acts.only(v),art:v=>acts.art(v),spot:()=>acts.spot(),
 none:k=>env.notice(whyNot(S.q.list[k])),open:()=>env.open(),shut,sheet:k=>k==='range'?choose():sheets[k](),all:()=>{acts.flow(sortPieces([...S.rows.values()]).map(r=>r.piece),{shuffle:true,label:'すべての曲'})},
 visit:()=>{const o={bar:barNow(),loop:S.loop};acts.pause();env.visit(S.song.id,o)},see:k=>{const x=S.spots[k];if(!S.rows.get(x.piece)?.open)return env.notice('この曲は、いまこの端末で開けません');shut();acts.pause();env.visit(x.piece,{bar:x.bar})},unspot:k=>acts.unspot(k),
 from:k=>{pick.from=k;sheets.range()},tag:t=>{pick.tags=pick.tags.includes(t)?pick.tags.filter(x=>x!==t):[...pick.tags,t];sheets.range()},how:k=>{pick.how=k;sheets.range()},way:k=>{pick.only=k;sheets.range()},mix:k=>{pick.mix=k==='1';sheets.range()},sort:k=>{pick.sort=k;sheets.range()},times:n=>acts.times(n),
 start:()=>{const c=chosen();acts.flow(c.ids,{shuffle:pick.mix,label:c.label,only:pick.only});shut();env.open()},
 edge:(k,d)=>edges(+k,v=>v+(S.loop?+d:0)),here:k=>edges(+k,()=>barNow()),take:(a,z)=>{acts.loop([+a,+z]);acts.play(true)},unloop:()=>acts.loop(null),keep:()=>{acts.keepRange();env.notice('覚えました')},forget:()=>acts.dropRange(),speed:v=>acts.speed(v),ramp:()=>acts.ramp(),level:k=>acts.level(k),sleep:k=>acts.sleep(k),gap:k=>acts.gap(k),
 async askPart(){const s=S.song,parts=[...new Set([s.own,...s.apart?.parts??[]])].slice(0,3);await (await import('./listen-store.mjs')).askAgain(env.db,{piece:s.id,title:s.title},parts);env.notice('PC に頼みました。届いたら使えます')}
};
for(const el of [root,box,mini]){
 el.addEventListener('click',e=>{const t=e.target.closest('[data-p]');if(!t||t.disabled)return;const [op,...a]=t.dataset.p.split(':');Promise.resolve(press[op]?.(...op==='tag'||op==='soon'?[a.join(':')]:a)).catch(e=>env.notice(e.message))});
 el.addEventListener('input',e=>{if(e.target.id==='kseek')acts.seek(+e.target.value)});
 el.addEventListener('change',e=>{if(e.target.id==='kpart')acts.part(e.target.value)});
}
addEventListener('resize',()=>{if(root.isConnected)live()});
document.addEventListener('keydown',e=>{if(e.key!==' '||!root.isConnected||box.open||e.target.closest?.('button,input,select,textarea,dialog'))return;e.preventDefault();acts.play()});
export {inspect} from './player.mjs';
