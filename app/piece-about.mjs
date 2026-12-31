// 作曲した曲の表紙・情報・タグの候補の画面。決まりは about.mjs、置き場は PC の曲フォルダー。
// スマホでは、音と一緒に届いた分を見るだけ。
import {esc} from './score.mjs';
import {button as b} from './ui.mjs';
import {desktop,signedIn} from './sync.mjs';
import {io} from './storage.mjs';
import {aboutFields,coverOf,coverUrl,opening} from './about.mjs';
import {book,changed as tagsChanged} from './tags.mjs';
import {decideHere,pokeAbout} from './about-share.mjs';
import {asked,askHost,look as lookAsk,onAsked,pagesFrom,readAsk,remote,stopAsk} from './tag-asks.mjs';
export const pdfToPhone=8*1048576;
export const stars=n=>n?'<span class="stars" aria-label="難度 '+n+'">'+'★'.repeat(n)+'☆'.repeat(5-n)+'</span>':'';
const ask=async(action,data)=>{const r=await (await import('./sound-send.mjs')).compose(action,data);if(action==='about')pokeAbout();return r};
// ---- 並び替えと見せ方。端末ごとに覚える
export const sorts={changed:['更新した順','新しい順','古い順'],created:['追加した順','新しい順','古い順'],title:['曲名','逆順','五十音順'],composer:['作曲者','逆順','五十音順'],level:['難度','難しい順','易しい順']};
const read=()=>{try{const x=JSON.parse(localStorage.getItem('kanade-shelf'));return x&&Object.hasOwn(sorts,x.sort)&&['cover','rows'].includes(x.view)?x:null}catch{return null}};
export const look=read()??{sort:'changed',down:true,view:'cover'};
const keep=()=>{try{localStorage.setItem('kanade-shelf',JSON.stringify(look))}catch{}};
const views=()=>'<div class="segment look" role="group" aria-label="見せ方">'+[['cover','表紙'],['rows','一覧']].map(([k,t])=>'<button type="button" data-shelf="'+k+'" class="'+(look.view===k?'on':'')+'" aria-pressed="'+(look.view===k)+'">'+t+'</button>').join('')+'</div>';
/** For the scores: only the way they are shown, the same choice as for the pieces. */
export const viewBar=views;
/** The heads of the list. A press sorts, another press turns it round: the same choice as in the menu. */
export const listHead=()=>'<div class="prow-head" role="group" aria-label="見出しを押すと並び替え"><span></span>'+[['title','曲名'],['composer','作曲・編曲'],['level','編成・難度'],['changed','版・更新']].map(([k,t])=>'<button type="button" data-shelf="by:'+k+'" class="'+(look.sort===k?'on':'')+'" aria-pressed="'+(look.sort===k)+'">'+t+(look.sort===k?look.down?' ↓':' ↑':'')+'</button>').join('')+'<span>タグ</span><span>連携</span><span></span></div>';
export const lookBar=()=>'<select id="pieceSort" aria-label="並び替え">'+Object.entries(sorts).map(([k,[t]])=>'<option value="'+k+'"'+(k===look.sort?' selected':'')+'>'+t+'</option>').join('')+'</select><button type="button" data-shelf="turn" aria-label="並びを逆にする">'+(look.down?'↓ ':'↑ ')+sorts[look.sort][look.down?1:2]+'</button>'+views();
export function setLook(op,v){if(op==='sort'){look.sort=v;look.down=!['title','composer'].includes(v)}else if(op.startsWith('by:')){const k=op.slice(3);if(k===look.sort)look.down=!look.down;else return setLook('sort',k)}else if(op==='turn')look.down=!look.down;else look.view=op;keep()}
export function sortPieces(rows){
 const k=look.sort,val=p=>k==='title'?p.title:k==='composer'?p.about?.values.composer??'':k==='level'?p.about?.values.level??0:k==='created'?p.created??p.at:p.at,none=v=>v===''||v===0;
 // Those without the thing that is sorted by come last, whichever way round.
 return [...rows].sort((x,y)=>{const a=val(x),c=val(y);if(none(a)!==none(c))return none(a)?1:-1;const d=typeof a==='number'?a-c:String(a).localeCompare(String(c),'ja');return (look.down?-d:d)||y.at.localeCompare(x.at)});
}
// ---- 表紙。作った絵は端末に控え、版が変わったら作り直す
const ready=new Map(),wanted=[];let working=false;
export const coverBox=p=>{const url=ready.get(p.piece+'/'+keyOf(p));return '<span class="piece-art'+(p.about?.use==='pdf'?' paper':'')+'" data-cover="'+esc(p.piece)+'">'+(url?'<img alt="" src="'+url+'">':'')+'</span>'};
const keyOf=p=>{const a=p.about;return a?.use==='ai'?'ai'+a.cover:a?.use==='own'?'own'+a.own:a?.use==='pdf'?'pdf'+a.pdf.at+'-'+a.page:'auto'+(p.version??0)};
/** Fills the covers that are on the screen and not there yet, one after the other. */
export function fillCovers(list,rows,db){
 const fit=()=>{while(wanted.length>200)wanted.pop()};
 for(const el of list.querySelectorAll('[data-cover]')){if(el.firstChild)continue;const p=rows.find(r=>r.piece===el.dataset.cover);if(p&&!wanted.some(w=>w.p.piece===p.piece))wanted.push({p,db})}fit();
 if(!working){working=true;next().finally(()=>working=false)}
}
async function next(){
 for(let w;w=wanted.shift();){
   const {p,db}=w,key=p.piece+'/'+keyOf(p);let url=ready.get(key);
   try{url??=await cover(p,db)}catch{url=null}
   if(!url)continue;ready.set(key,url);if(ready.size>400)ready.delete(ready.keys().next().value);
   for(const el of document.querySelectorAll('[data-cover="'+CSS.escape(p.piece)+'"]'))if(!el.firstChild)el.innerHTML='<img alt="" src="'+url+'">';
   await new Promise(ok=>setTimeout(ok));
 }
}
async function cover(p,db){
 const key=keyOf(p);
 const use=p.about?.use;
 if(use&&use!=='auto'){
   const got=p.art??(p.svg?{svg:p.svg}:desktop()?await ask('cover',{piece:p.piece}):{}),good=use==='ai'&&got.svg&&coverOf(got.svg,true);if(good)return coverUrl(good);
   const url=use==='own'?got.own:use==='pdf'?got.page??(desktop()?await firstPage(p).catch(()=>null):null):null;if(url)return url;
 }
 const kept=db&&await io(db,(s,f,t)=>t.get(['piece-cover',p.piece])).catch(()=>null);if(kept?.key===key)return kept.url;
 const o=desktop()?await ask('opening',{piece:p.piece}):await fromSound(p.piece,db);const url=o?.opening&&await drawOpening(o);
 if(url&&db)io(db,(s,f,t)=>t.put({key,url},['piece-cover',p.piece])).catch(()=>{});return url;
}
/** The file as it was given. */
export async function sourcePdf(piece,name='元の楽譜.pdf'){const r=await fetch('/vault/compose-pdf',{method:'POST',headers:{'x-kanade':'1'},body:JSON.stringify({piece})});if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'元の PDF を開けません');return new File([await r.blob()],name,{type:'application/pdf'})}
/** Whole, whatever its shape, and small enough to go to the other devices. */
function small(from,w=640,h=440){
 const k=Math.min(1,w/from.width,h/from.height),c=document.createElement('canvas');c.width=Math.max(1,Math.round(from.width*k));c.height=Math.max(1,Math.round(from.height*k));const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.imageSmoothingQuality='high';g.drawImage(from,0,0,c.width,c.height);
 for(const q of [.86,.75,.6,.45,.3]){const url=c.toDataURL('image/jpeg',q);if(url.length<=64000)return url}
 return k<.05?null:small(c,w*.7,h*.7);
}
async function firstPage(p){
 const {openDocument}=await import('./paper.mjs'),doc=await openDocument(await sourcePdf(p.piece,p.about.pdf.name));
 try{const url=small(await doc.render(1,1280));p.about=(await ask('about',{piece:p.piece,kind:'page',picture:url})).about;return url}finally{doc.close()}
}
async function readImage(file){
 if(!/^image\/(png|jpeg|webp|gif|bmp|avif)$/.test(file.type)||file.size>40e6)throw Error('PNG・JPEG・WebP などの画像（40 MB まで）を選んでください');
 const img=await createImageBitmap(file).catch(()=>{throw Error('この画像は開けません')});try{return small(img)}finally{img.close()}
}
const pick=accept=>new Promise(ok=>{const i=document.createElement('input');i.type='file';i.accept=accept;i.onchange=()=>ok(i.files[0]??null);i.oncancel=()=>ok(null);i.click()});
async function fromSound(piece,db){const {openSound}=await import('./listen-store.mjs'),{music}=await openSound(db,piece);return {opening:opening(music),mine:music.mine??[]}}
/** The first bars, drawn as on the score screen. */
export async function drawOpening({opening:o,mine=[]}){
 const [{score},{instruments}]=await Promise.all([import('./compose-view.mjs'),import('./engine-library.mjs')]);await document.fonts?.load?.('20px Bravura').catch(()=>{});
 const box=document.createElement('div');Object.defineProperties(box,{clientWidth:{value:372},clientHeight:{value:300}});
 // Sounds the user added are lent for the drawing only. A piece may be open that has its own of them.
 const lent=mine.filter(d=>/^u_\w+$/.test(d.id)&&!Object.hasOwn(instruments,d.id));for(const d of lent)instruments[d.id]=d;
 try{score(box,{piece:o.piece,layout:'full',part:'',sel:new Set(),bar:o.bar,span:o.span,steady:false,pitch:'written',at:0},{heard:()=>true,part(){},seek(){},pick(){}})}finally{for(const d of lent)delete instruments[d.id]}
 const from=box.querySelector('canvas'),w=480,h=300,c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');g.fillStyle='#fffefb';g.fillRect(0,0,w,h);// The title stands under the picture already, so it is left out here.
 // So are the players' names, which may be long. Everything else is shown whole: clef, staves, last bar line.
 const r=from.width/parseFloat(from.style.width),cut=(o.bar===1?62:14)*r,left=((matchMedia('(max-width:760px)').matches?46:118)-16)*r,wide=from.width-left,high=from.height-cut,k=Math.min((w-12)/wide,(h-8)/high);g.drawImage(from,left,cut,wide,high,(w-wide*k)/2,(h-high*k)/2,wide*k,high*k);const url=c.toDataURL('image/png');from.width=from.height=0;return url;
}
/** 1行ずつの短い言葉。カードと一覧に出す */
export const aboutLine=p=>{const v=p.about?.values??{};return [v.composer&&esc(v.composer)+(v.arranger?'　編 '+esc(v.arranger):''),[v.band&&esc(v.band),stars(v.level)].filter(Boolean).join('　')].filter(Boolean).map(t=>'<small>'+t+'</small>').join('')};
/** The same, cut into the cells of the list. */
export const aboutCells=p=>{const v=p.about?.values??{};return {who:esc([v.composer,v.arranger&&'編 '+v.arranger].filter(Boolean).join('　')),band:[v.band&&'<span>'+esc(v.band)+'</span>',stars(v.level)].filter(Boolean).join('')}};
export const aboutWords=p=>Object.values(p.about?.values??{}).join(' ').toLowerCase();
// ---- 曲の窓
const field=(k,label,v)=>{
 const {values,by,ideas}=v,now=values[k]??'',tag=by[k]?'　<span class="by-ai">AI が記入</span>':'',idea=ideas[k];
 return '<label class="field'+(['memo','publisher'].includes(k)?' wide':'')+'"><span>'+label+tag+'</span>'+(k==='level'?'<select data-about="level"><option value="">決めない</option>'+[1,2,3,4,5].map(n=>'<option value="'+n+'"'+(n===now?' selected':'')+'>'+'★'.repeat(n)+'☆'.repeat(5-n)+'</option>').join('')+'</select>':k==='memo'?'<textarea data-about="memo" rows="3" maxlength="500">'+esc(now)+'</textarea>':'<input data-about="'+k+'" maxlength="120" value="'+esc(now)+'">')+'</label>'+
   (idea?'<div class="about-idea"><span>AI の案（'+label+'）　'+esc(k==='level'?'★'.repeat(idea[0]):idea[0])+'</span>'+b('pieceIdea:'+k+':1','入れる')+b('pieceIdea:'+k+':0','見送る')+'</div>':'');
};
export function aboutForm(p){
 const v=p.about;if(!desktop()){const l=aboutFields.filter(([k])=>v?.values[k]);return l.length?'<h3>曲の情報</h3><dl class="about-list">'+l.map(([k,t])=>'<div><dt>'+t+'</dt><dd>'+(k==='level'?stars(v.values[k]):esc(v.values[k]))+'</dd></div>').join('')+'</dl>':''}
 const one=(k,t)=>'<button type="button" data-do="pieceCover:'+p.piece+':'+k+'" aria-pressed="'+(v.use===k)+'"><span class="piece-art'+(k==='pdf'?' paper':'')+'" data-own="'+k+'"></span><span>'+t+'</span></button>';
 const said=saidLast;saidLast='';
 return '<h3>表紙</h3>'+(said?'<p class="about-told" role="status">'+esc(said)+'</p>':'')+'<div class="about-covers">'+(v.own?one('own','選んだ画像'):'')+(v.pdf?one('pdf','PDF の1ページ目'):'')+(v.cover?one('ai','AI の表紙'):'')+one('auto','自動（冒頭の譜面）')+'</div><div class="row">'+b('pieceFile:'+p.piece+':image',v.own?'画像を選び直す':'画像を選ぶ')+b('pieceCoverAsk:'+p.piece,v.cover?'AI に別の表紙を頼む':'AI に表紙を頼む')+'</div>'+
   '<h3>元の PDF</h3>'+(v.pdf?'<p class="about-pdf"><b>'+esc(v.pdf.name)+'</b>　<small>'+(v.pdf.size/1048576).toFixed(1)+' MB　入れた PC に、そのまま保存しています</small></p><div class="row">'+b('piecePdf:'+p.piece,'開く')+b('pieceFile:'+p.piece+':pdf','別の PDF にする')+'</div><label class="row"><input type="checkbox" data-share="'+p.piece+'"'+(v.share?' checked':'')+'><span>スマホにも PDF を送る　<small>次に音を送るときに一緒に届きます（'+pdfToPhone/1048576+' MB まで）。表紙と情報は、許さなくてもすぐ届きます</small></span></label><label class="row"><input type="checkbox" data-paper="'+p.piece+'"'+(v.paper?' checked':'')+'><span>原譜の画像を、音と一緒にスマホへ送る　<small>白い紙の画像です。初めは送りません。外すと、クラウドとスマホからも消します</small></span></label>':'<div class="row">'+b('pieceFile:'+p.piece+':pdf','PDF を入れる')+'<small>1ページ目が表紙になり、いつでも開けます</small></div>')+
   '<h3>曲の情報</h3><div class="about-form" data-piece="'+p.piece+'">'+aboutFields.map(([k,t])=>field(k,t,v)).join('')+'</div><p class="hint" role="status" id="aboutSaid">書いた所から保存します。</p>';
}
/** After the window is drawn: the two pictures, and saving at every change. */
export async function bindAbout(dlg,p,db,again){
 const form=dlg.querySelector('.about-form');if(!form)return;
 for(const box of dlg.querySelectorAll('[data-share]'))box.onchange=async()=>{const said=dlg.querySelector('#aboutSaid');try{p.about=(await ask('about',{piece:p.piece,share:box.checked})).about;if(said)said.textContent=box.checked?'次に音を送るとき、PDF も届きます':'次からは、PDF を送りません'}catch(e){box.checked=!box.checked;if(said)said.textContent=e.message}};
 for(const box of dlg.querySelectorAll('[data-paper]'))box.onchange=async()=>{const said=dlg.querySelector('#aboutSaid');try{p.about=(await ask('about',{piece:p.piece,paper:box.checked})).about;pokeAbout();const taken=!box.checked&&await (await import('./sound-send.mjs')).stopPictures(p.piece);if(said)said.textContent=box.checked?'次に音を送るとき、原譜の画像も届きます':taken?'クラウドにある分を消し、画像なしで送り直します。スマホの分は、つながったときに消えます':'原譜の画像は送りません。スマホにある分は、つながったときに消えます'}catch(e){box.checked=!box.checked;if(said)said.textContent=e.message}};
 form.onchange=async e=>{const k=e.target.dataset.about;if(!k)return;const said=dlg.querySelector('#aboutSaid');try{p.about=(await ask('about',{piece:p.piece,fields:{[k]:e.target.value}})).about;if(said)said.textContent='保存しました';e.target.closest('label')?.querySelector('.by-ai')?.remove();again()}catch(x){if(said)said.textContent='保存できません　'+x.message}};
 for(const el of dlg.querySelectorAll('[data-own]')){const q={...p,about:{...p.about,use:el.dataset.own}},url=await cover(q,db).catch(()=>null);if(url&&el.isConnected)el.innerHTML='<img alt="" src="'+url+'">'}
}
// What went wrong is said in the window that was open, and it stays open.
let saidLast='';
export async function aboutAct(x){try{return await act(x)}catch(e){saidLast=e.message;x.notice(e.message)}}
async function act({op,piece,v,notice}){
 if(op==='pieceIdea')return void await ask('about',{piece,idea:v[0],take:v[1]==='1'});
 if(op==='pieceCover')return void await ask('about',{piece,use:v[0]});
 if(op==='pieceFile'){
   const pdf=v[0]==='pdf',file=await pick(pdf?'application/pdf,.pdf':'image/*');if(!file)return;
   if(!pdf)return void await ask('about',{piece,kind:'own',picture:await readImage(file)});
   if(file.size>96*1048576)throw Error('PDF は 96 MB までです');const line=new TextEncoder().encode(JSON.stringify({piece,name:file.name})),n=new DataView(new ArrayBuffer(4));n.setUint32(0,line.length);
   const r=await fetch('/vault/compose-pdf',{method:'POST',headers:{'x-kanade':'1'},body:new Blob([n,line,file])});if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'PDF を保存できません');saidLast='PDF を曲と一緒に保存しました';pokeAbout();return
 }
 if(op==='pieceCoverAsk'){await ask('ask',{piece,text:'この曲の表紙を作ってください（guide の topic=about）。曲の情報の分かる所と、タグの候補もあれば出してください。'});notice('依頼に入れました。Claude などで「奏の依頼を見て」と頼むと、作ってもらえます。')}
}
// ---- 結に考えてもらう。頼んだときだけ
let yui={state:'none'},watching=null;
const far=()=>['waiting','working','stopping'].includes(asked.ask?.state);
export const yuiButton=()=>remote()?signedIn()&&!far()&&!asked.busy?b('yuiTags','結にタグを頼む'):'':yui.state!=='working'?b('yuiTags','結にタグを頼む'):'';
const box=(title,small,button)=>'<div class="about-wait yui"><span><b>'+title+'</b>　<small>'+esc(small)+'</small></span>'+button+'</div>';
/** On a phone or a PC taken along: where the request is, and why it waits. */
function farNote(){
 const a=asked.ask;if(!a)return asked.error&&asked.told?box('結に頼めませんでした',asked.error,b('yuiClose','閉じる')):'';
 if(a.state==='waiting')return box('結への頼みを預かっています　'+a.total+' 曲',asked.error||(asked.host==null||asked.host>180000?'ホストの PC の奏が閉じているようです。開くと始まります':a.ahead?'先の頼みが '+a.ahead+' 件あります':a.note||'ホストがまもなく始めます。結が別の仕事中なら、その後です'),b('yuiStop','取り消す'));
 if(a.state==='working')return box('ホストの結がタグを考えています　'+a.done+' / '+a.total+' 曲',asked.error||(asked.host>180000?'ホストの PC の奏が閉じたようです。開くと続けます':a.note),b('yuiStop','やめる'));
 if(a.state==='stopping')return box('やめています','ホストが結を片付けています','');
 if(a.state==='late')return box('時間切れです','3日のあいだ、ホストの PC の奏が開きませんでした。もう一度頼めます',b('yuiClose','閉じる'));
 if(a.state==='error')return box('結がタグを考えられませんでした',a.note,b('yuiClose','閉じる'));
 if(a.state==='done')return box(a.found?'結の候補ができました　'+a.found+' 曲':'新しい候補はありませんでした',a.found?'届いた曲から、下に出ます':'',b('yuiClose','閉じる'));
 return '';
}
export const yuiNote=()=>remote()?farNote():yui.state==='working'?'<div class="about-wait yui"><span><b>'+(yui.ask?'ほかの端末の頼みで、':'')+'結がタグを考えています　'+yui.done+' / '+yui.total+' 曲</b>　<small>'+esc(yui.note??'')+'</small></span>'+b('yuiStop','やめる')+'</div>':yui.state==='error'?'<div class="about-wait yui"><span><b>結にタグを頼めませんでした</b>　<small>'+esc(yui.error)+'</small></span>'+b('yuiClose','閉じる')+'</div>':'';
/** Looks after it while it works, also when the shelf was opened later. */
let hung=null;
export async function watchYui(again){
 // The shelf is drawn anew at times; only the newest one is told.
 if(!hung)onAsked(()=>hung());hung=remote()?again:()=>watching||watchYui(again);
 if(remote())return lookAsk();
 if(watching)return;watching=again;
 try{for(;;){const was=JSON.stringify(yui);if(yui.seen&&yui.state==='error')break;const now=await ask('tagJob',{});yui=now.state==='error'&&now.error===closed?{state:'none'}:now;if(JSON.stringify(yui)!==was)again();if(yui.state!=='working')break;await new Promise(ok=>setTimeout(ok,1500))}}catch{}finally{watching=null}
}
let closed='';
/** The first page of each PDF, large enough to read the print on it. */
async function pages(l){
 const out={};for(const p of l)if(p.about?.pdf)try{const {openDocument}=await import('./paper.mjs'),doc=await openDocument(await sourcePdf(p.piece));try{out[p.piece]=(await doc.render(1,1000)).toDataURL('image/jpeg',.8)}finally{doc.close()}}catch{}
 return out;
}
pagesFrom(pages);
export function yuiDialog(rows,dialog){
 const few=rows.filter(p=>p.open&&!book.of(p.piece).length),all=rows.filter(p=>p.open),pdf=all.some(p=>p.about?.pdf);
 dialog('結にタグを考えてもらう',(remote()?'<p>ホストの PC の結に頼みます。クラウドに預けるのは曲の番号だけで、曲や楽譜は送りません。結果は候補として出て、選ぶまで付きません。</p><p><b>動いている間、ホストの PC は重くなります。</b>奏が閉じているときは、次に開いたときに始まります。</p>':'<p>この PC の中だけで読みます。外へは送りません。結果は候補として出て、選ぶまで付きません。</p>')+'<h3>頼む曲</h3><div class="yui-pick">'+[['few','タグのない曲',few],['all','すべての曲',all]].map(([k,t,l],i)=>'<label class="row"><input type="radio" name="yuiWhich" value="'+k+'"'+((few.length?i===0:i===1)?' checked':'')+(l.length?'':' disabled')+'><span>'+t+'　'+l.length+' 曲'+(l.length?'　<small>およそ '+Math.max(1,Math.round((30+20*l.length)/60))+' 分</small>':'')+'</span></label>').join('')+'</div><h3>渡すもの</h3><p>曲の情報（題名・楽器・調・拍子・テンポ・書いてある情報）</p>'+(pdf?'<label class="row"><input type="checkbox" id="yuiPdf" checked><span>元の PDF の1ページ目　<small>演奏会名などの印刷の文字も読みます</small></span></label>':'')+
   '<p class="hint">1曲におよそ20秒かかります。初めに、結を起こす時間が30秒ほどかかります。結が別の仕事をしているときは、終わるのを待ちます。間違えることもあるので、付ける前に確かめてください。</p><div class="row">'+b('yuiGo','頼む',false,'','prime')+'</div>');
}
export async function yuiAct({op,rows,dialog,dlg,again}){
 if(op==='yuiTags')return yuiDialog(await rows(),dialog);
 if(remote()&&op==='yuiStop')return void await stopAsk();
 if(remote()&&op==='yuiClose'){asked.told=false;if(asked.ask)await readAsk();else asked.error='';return again()}
 if(op==='yuiClose'){closed=yui.error;yui={state:'none'};return again()}
 if(op==='yuiStop'){yui=await ask('tagJob',{stop:true});return again()}
 if(op==='yuiGo'){
   // What was ticked is read at the press: the window is gone by the time the songs have been looked up.
   const which=dlg.querySelector('[name=yuiWhich]:checked')?.value,withPdf=!!dlg.querySelector('#yuiPdf')?.checked,l=(await rows()).filter(p=>p.open&&(which==='all'||!book.of(p.piece).length)),images={};dlg.close();closed='';
   if(remote()){if(!l.length)return;asked.told=true;const going=askHost(l.map(p=>p.piece),withPdf);again();await going.catch(()=>{});return again()}
   tellNames();yui={state:'working',done:0,total:l.length,note:'用意しています'};again();
   try{if(withPdf)Object.assign(images,await pages(l));
     yui=await ask('tagJob',{start:l.map(p=>p.piece),images})}catch(e){yui={state:'error',error:e.message}}
   again();watchYui(again);
 }
}
// ---- タグの候補
const waiting=rows=>rows.filter(p=>p.about?.tags.length),picks=new Map();
export const waitingNote=rows=>{const l=waiting(rows);return l.length?'<div class="about-wait"><span><b>タグの候補が '+l.length+' 曲にあります</b>　付けるかどうかは選べます</span>'+b('pieceTags','確かめる')+'</div>':''};
const known=t=>book.known(t);
export function tagReview(rows,dialog){
 const l=waiting(rows);if(!l.length)return false;picks.clear();for(const p of l)picks.set(p.piece,Object.fromEntries(p.about.tags.map(t=>[t.name,known(t.name)||book.has(p.piece,t.name)])));
 dialog('タグの候補を確かめる','<p>緑のものだけが付きます。点線はまだ無い新しい名前で、初めは選んでありません。</p>'+l.map(p=>'<div class="about-cand">'+coverBox(p)+'<div><b>'+esc(p.title)+'</b><div class="row">'+p.about.tags.map(t=>'<button type="button" class="tagchip cand'+(known(t.name)?'':' new')+'" data-shelf="cand" data-piece="'+p.piece+'" data-name="'+esc(t.name)+'" aria-pressed="'+picks.get(p.piece)[t.name]+'"><span>'+esc(t.name)+(known(t.name)?'':'（新しい名前）')+'</span></button>').join('')+'</div>'+p.about.tags.filter(t=>t.why).map(t=>'<small>'+esc(t.name)+'：'+esc(t.why)+'</small>').join('')+'</div></div>').join('')+'<div class="row about-end">'+b('pieceTagsNone','どれも付けない')+b('pieceTagsPut','選んだものを付ける',false,'','prime')+'</div>');return true;
}
export function flipCandidate(el){const own=picks.get(el.dataset.piece);if(!own)return;own[el.dataset.name]=!own[el.dataset.name];el.setAttribute('aria-pressed',own[el.dataset.name])}
export async function putTags(all){
 let n=0;for(const [piece,own] of picks){for(const [t,on] of Object.entries(own))if(all&&on){const name=book.make(t);if(!book.has(piece,name)){book.add(piece,name);n++}}const said=Object.fromEntries(Object.entries(own).map(([t,on])=>[t,all&&on]));if(desktop())await ask('about',{piece,tags:said});else await decideHere(piece,said)}
 picks.clear();if(n)await tagsChanged();return n;
}
/** So that an AI does not invent a second name for the same thing. */
let told='';export function tellNames(){if(!desktop())return;const names=book.names().sort(),s=JSON.stringify(names);if(s===told)return;told=s;ask('tagNames',{names}).catch(()=>told='')}
