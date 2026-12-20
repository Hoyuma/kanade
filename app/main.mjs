import {tone,study,resize,xml,parse,check,name,esc,midi} from './score.mjs';
import {staff} from './staff.mjs';
import * as paper from './paper.mjs';
const $=id=>document.getElementById(id),page=$('screen'),dlg=$('modal'),copy=x=>structuredClone(x);
const btn=(op,s,on=false,cls='')=>'<button type="button" data-do="'+op+'" class="'+cls+(on?' on':'')+'">'+s+'</button>';
const options=(pairs,v)=>pairs.map(([k,t])=>'<option value="'+esc(k)+'" '+(String(v)===String(k)?'selected':'')+'>'+esc(t)+'</option>').join('');
const choose=(id,pairs,v,lab)=>'<select id="'+id+'" aria-label="'+lab+'">'+options(pairs,v)+'</select>';
const head=(title,tag,buttons='')=>'<div class="row between heading"><div><div class="eyebrow">'+esc(tag)+'</div><h1>'+esc(title)+'</h1></div><div class="row">'+buttons+'</div></div>';
const fit=(v,max)=>Math.min(max,Math.max(0,Math.round(+v||0)));
const keys=['concert','genre','part'],labels=['演奏会','ジャンル','楽器'];
let items=[],c,db,ready=false,tab='desk',view='both',start=0,at=0,j=0,count=innerWidth<=640?1:2,bpm=76,loop=false,tick=false,undo=[],redo=[],draft='',filters=['','',''],timer,ac,seq=0,playing=false,voices=[];
function notice(s){clearTimeout(timer);$('notice').hidden=false;$('notice').textContent=s;timer=setTimeout(()=>$('notice').hidden=true,3600)}
function io(action){
 return new Promise((resolve,reject)=>{
 if(!db)return reject(Error('端末に保存できません。編集譜を書き出してください。'));
 const tx=db.transaction(['items','files'],'readwrite'),req=action(tx.objectStore('items'),tx.objectStore('files'));
 tx.oncomplete=()=>resolve(req?.result);tx.onabort=()=>reject(Error('保存できません。端末の空き容量をご確認ください。'));
 });
}
function save(x=c){io(s=>s.put(x,x.id)).catch(e=>notice(e.message))}
function demo(i){
 const bass=i===1,bars=study(bass),ref=copy(bars);bars[0][0].a=0;
 return {id:crypto.randomUUID(),title:['木漏れ日のエチュード','低音のエチュード','弦のエチュード'][i],part:bass?'トロンボーン':'バイオリン',concert:['冬の室内楽会','夏の定期演奏会','春の定期演奏会'][i],genre:['室内楽','吹奏楽','管弦楽'][i],bass,bars,ref,boxes:{},notes:[],demo:true};
}
function reset(i=0){at=start=i;j=0;draft=''}
async function activate(x){
 stop();c=x;reset();undo=[];redo=[];ready=false;paper.drop();
 if(c.ref&&!c.file){
 try{if(!await paper.sample(c.ref.map((b,i)=>staff(b,c.bass,i,-1,true))))return;ready=true}
 catch{notice('見本の範囲調整を読み込めませんでした。')}
 }
 if(c.file)try{const file=await io((s,f)=>f.get(x.id));await paper.openFile(file);ready=true}catch{notice('原譜を表示できません。端末の保存を確認してください。')}
 tab='desk';view='both';render()
}
const n=()=>c.bars[at][j];
const snap=()=>({bars:copy(c.bars),boxes:copy(c.boxes),at,j});
function restore(r){c.bars=r.bars;c.boxes=r.boxes;at=r.at;j=r.j;if(at<start||at>=start+count)start=at}
function edit(change){
 stop();const before=snap();
 try{change();if(!check(c.bars))throw Error('音域・音価を確認してください。');undo.push(before);if(undo.length>50)undo.shift();redo=[];save()}
 catch(e){restore(before);notice(e.message)}
 render()
}
function swap(a,b){if(!a.length)return;b.push(snap());restore(a.pop());save();render()}
function pair(i){
 const box=c.boxes[i],ref=box&&ready?'<div class="cut"><canvas data-cut="'+i+'"></canvas></div>':c.ref?.[i]?staff(c.ref[i],c.bass,i,-1,true):'<div class="cut">'+(c.file?btn('map:'+i,'範囲を指定'):btn('file','原譜を追加'))+'</div>';
 return '<article class="bar '+(i===at?'chosen':'')+'"><div class="row between barhead">'+btn('select:'+i+':0','第 '+(i+1)+' 小節',false,'quiet')+
 (c.file||ready&&c.ref?.[i]?btn('map:'+i,box||c.ref?.[i]?'範囲を調整':'範囲を指定',false,'quiet'):btn('file:'+i,'原譜を追加',false,'quiet'))+'</div>'+
 (view==='edit'?'':'<div class="orig"><div class="label">'+(box?'原譜　p. '+box.page:c.ref?.[i]?'原譜見本':'原譜')+'</div>'+ref+'</div>')+
 (view==='source'?'':'<div class="label">編集譜</div><div id="bar'+i+'">'+staff(c.bars[i],c.bass,i,i===at?j:-1)+'</div>')+'</article>'
}
function inspector(){
 const t=n(),beat=1+c.bars[at].slice(0,j).reduce((s,x)=>s+x.d,0)/2;
 const field=(id,text,opts,val)=>'<label class="field">'+text+choose(id,opts,val,text)+'</label>';
 const vals=a=>a.map(x=>[x,x||'なし']);
 return '<div class="panel"><div class="row between"><span class="eyebrow">第 '+(at+1)+' 小節　'+beat+' 拍目</span><div>'+btn('step:-1','‹ 前',false,'quiet')+btn('step:1','次 ›',false,'quiet')+'</div></div>'+
 '<div class="row between"><h2>'+name(t)+'</h2>'+btn('rest',t.r?'音符に戻す':'休符にする',t.r)+'</div>'+
 '<div class="tools">'+btn('pitch:-1','低く')+btn('pitch:1','高く')+'</div><div class="tools acc">'+['♭','♮','♯'].map((k,i)=>btn('alt:'+(i-1),k,!t.r&&t.a===i-1)).join('')+'</div>'+
 field('dur','音価',[[1,'八分音符'],[2,'四分音符'],[3,'付点四分音符'],[4,'二分音符'],[6,'付点二分音符'],[8,'全音符']],t.d)+
 field('art','奏法・装飾',[['','なし'],['staccato','スタッカート'],['tenuto','テヌート'],['accent','アクセント'],['trill','トリル'],['fermata','フェルマータ']],t.art)+
 '<div class="fields">'+field('dyn','強弱',vals(['','pp','p','mp','mf','f','ff']),t.dyn)+field('finger',c.bass?'ポジション':'運指',vals(['',...(c.bass?'1234567':'01234')]),t.finger)+'</div></div>'+
 '<div class="panel"><strong>第 '+(at+1)+' 小節のメモ</strong><textarea id="memo" rows="2" maxlength="500" placeholder="入りの合図、運指の候補など">'+esc(draft)+'</textarea><div class="tools">'+btn('memo','メモを残す')+btn('ask','相談文を作る')+'</div>'+c.notes.filter(m=>m.at===at).map(m=>'<div class="note">'+esc(m.text)+'</div>').join('')+'</div>';
}
function desk(){
 const end=Math.min(start+count,c.bars.length);
 page.innerHTML=head(c.title,c.concert+'　/　'+c.part+(c.demo?'　·　練習サンプル':''),btn('meta','曲の情報')+btn('undo','元に戻す')+btn('redo','やり直す')+btn('export','楽譜を書き出す',false,'prime'))+
 '<div class="layout"><section class="work"><div class="paper"><div class="row between controls"><div class="group">'+[['source','原譜'],['both','見比べる'],['edit','編集譜']].map(([k,t])=>btn('view:'+k,t,k===view)).join('')+'</div>'+choose('count',[1,2,4,8,16].map(x=>[x,x+' 小節']),count,'表示小節数')+'</div>'+
 '<div class="scores" style="--cols:'+(count===1?1:2)+'">'+Array.from({length:end-start},(_,i)=>pair(start+i)).join('')+'</div>'+
 '<div class="row between pager">'+btn('prev','前の区間')+'<div class="row"><input id="jump" type="number" aria-label="開始小節" value="'+(start+1)+'" min="1" max="'+c.bars.length+'">〜 '+end+' / '+c.bars.length+'</div>'+btn('next','次の区間')+'</div></div>'+
 '<div class="row player">'+btn('play','▶ 再生',false,'play')+btn('loop','反復',loop)+btn('tick','拍音',tick)+'<label><span id="tempo">♩ = '+bpm+'</span><input id="speed" type="range" min="36" max="192" aria-label="テンポ" value="'+bpm+'"></label></div>'+
 '<p class="hint">'+(c.file?'原譜は1ファイル。小節ごとに範囲を記録します。':c.demo?'見本の「範囲を調整」を試せます。第1小節のファに ♯ を付けてみましょう。':'PDF・画像を追加して小節の範囲を指定できます。')+' 再生は音高・リズム確認用です。</p><div class="row">'+btn('append','末尾に小節を追加')+btn('file',c.file?'原譜を取り替える':'PDF・画像を追加')+'</div></section><aside class="side">'+inspector()+'</aside></div>';
 for(const [k,v] of Object.entries({undo:!undo.length,redo:!redo.length,prev:start===0,next:end===c.bars.length}))page.querySelector('[data-do="'+k+'"]').disabled=v;
 $('art').disabled=$('finger').disabled=n().r;
 for(const el of page.querySelectorAll('[data-cut]'))paper.crop(el,c.boxes[el.dataset.cut]).catch(()=>el.replaceWith('読み込み失敗'));
}
function shelf(){
 const rows=items.filter(x=>filters.every((f,i)=>!f||x[keys[i]]===f));
 page.innerHTML=head('音楽棚',rows.length+' 件の演奏記録',btn('new','＋ 新しい楽譜',false,'prime'))+
 '<div class="row">'+keys.map((k,i)=>choose('filter'+i,[['',labels[i]+' すべて'],...[...new Set(items.map(x=>x[k]))].map(x=>[x,x])],filters[i],labels[i])).join('')+btn('clear','解除',false,'quiet')+'</div><div class="collection">'+
 rows.map(x=>'<div class="album panel"><div class="cover"><span>'+esc(x.concert)+'</span><b>'+esc(x.title)+'</b></div><div class="hint">'+esc(x.part)+'　·　'+esc(x.genre)+'　·　'+x.bars.length+' 小節</div><div class="row between">'+btn('open:'+x.id,'譜面を開く',false,'prime')+btn('peek:'+x.id,'プレビュー')+'</div></div>').join('')+'</div>'+(!rows.length?'<p>一致する楽譜はありません。</p>':'');
}
function book(){
 page.innerHTML=head('練習ノート','小節に結び付けたメモ')+'<div class="list">'+(items.flatMap(x=>x.notes.map((m,i)=>'<article class="panel"><small>'+esc(x.concert)+'　·　'+esc(x.part)+'</small><h3>'+esc(x.title)+'　第 '+(m.at+1)+' 小節</h3><p style="white-space:pre-wrap">'+esc(m.text)+'</p><div class="row">'+btn('recall:'+x.id+':'+i,'この小節を開く')+btn('del:'+x.id+':'+i,'削除',false,'quiet')+'</div></article>')).join('')||'<div class="panel">練習室で小節を選び、メモを残すとここから開けます。</div>')+'</div>';
}
function storage(){
 page.innerHTML=head('端末の保存',db?'このブラウザ内に保存':'一時モード')+'<div class="list"><div class="panel"><h2>原譜は1曲に1ファイル</h2><p>ページ番号と範囲を保存し、開くたびに切り出します。原譜を外しても編集譜とメモは残ります。</p><p class="hint">端末のファイル選択画面から読み込みます。自動同期はありません。ブラウザのデータを消すと記録が失われるため、編集譜は書き出して保管してください。</p></div>'+
 items.map(x=>'<div class="panel row between"><div><strong>'+esc(x.title)+'</strong><div class="hint">'+(x.file?esc(x.file.name)+'　'+(x.file.size/1048576).toFixed(2)+' MiB　·　'+Object.keys(x.boxes).length+' 枠':'原譜なし')+'</div></div><div class="row">'+(x.file?btn('detach:'+x.id,'原譜を外す'):'')+btn('delete:'+x.id,'曲を削除',false,'danger')+'</div></div>').join('')+'</div>';
}
function render(){
 if(!c&&tab==='desk')tab='shelf';
 document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('on',b.dataset.page===tab));
 ({desk,shelf,book,storage})[tab]();
}
function dialog(title,body){dlg.innerHTML='<div class="row between"><h2>'+esc(title)+'</h2>'+btn('close','閉じる')+'</div>'+body;dlg.showModal()}
function settings(fresh){
 const x=fresh?{title:'',concert:'未分類',part:'バイオリン',genre:'未分類'}:c;
 dialog(fresh?'新しい楽譜':'曲の情報','<form id="meta"><div class="fields">'+['title',...keys].map((k,i)=>'<label class="field">'+['曲名',...labels][i]+'<input name="'+k+'" maxlength="80" value="'+esc(x[k])+'"></label>').join('')+
 (fresh?'<label class="field">音部記号<select name="clef"><option>ト音</option><option>ヘ音</option></select></label><label class="field">空の小節数<input type="number" name="len" min="1" max="512" value="8" required></label>':'')+'</div>'+
 (fresh?'<label class="field">MusicXML からコピーを作る（任意）<input type="file" name="xml" accept=".musicxml,.xml"></label><p class="hint">非圧縮・単旋律・調号なし・4/4 のみ。レイアウトや一部の記号は引き継ぎません。XML の音部記号と小節数を優先します。PDF は作成後に追加できます。</p>':'')+
 '<p id="warn" class="danger" role="alert"></p><button class="prime">保存</button></form>');
 $('meta').onsubmit=async e=>{
 e.preventDefault();const data=new FormData(e.target),field=k=>String(data.get(k)||'').trim();
 try{
 const info=Object.fromEntries(['title',...keys].map(k=>[k,field(k)||'未分類']));
 if(fresh){
 let bass=field('clef')==='ヘ音',bars=study(bass,true,+field('len'));
 const file=data.get('xml');
 if(file?.size){
 if(file.size>4194304)throw Error('XML は4 MiB以内です');
 const r=parse(await file.text());bars=r.bars;bass=r.bass;
 if(!field('title'))info.title=r.title||file.name;
 if(r.part&&info.part==='バイオリン')info.part=r.part;
 }else if(!field('title'))throw Error('曲名を入力してください。');
 const next={...info,id:crypto.randomUUID(),bars,bass,boxes:{},notes:[]};
 items.unshift(next);filters=['','',''];dlg.close();await activate(next)
 }else{Object.assign(c,info);dlg.close();render()}
 save()
 }catch(e){$('warn').textContent=e.message}
 };
}
function map(i){
 if(!ready)throw Error('原譜を選んでください');
 const boxes={...c.boxes};
 if(c.ref?.[i]&&!boxes[i])boxes[i]=paper.sampleBox(i);
 paper.map(dlg,i,boxes,b=>{if(at!==i)draft='';at=i;j=0;edit(()=>c.boxes[i]=b)})
}
function attach(target=at){
 if(!db)throw Error('端末に保存できません');
 const input=document.createElement('input'),x=c;
 input.type='file';input.accept='application/pdf,image/jpeg,image/png,.pdf,.png,.jpg,.jpeg';
 input.onchange=async()=>{
 const f=input.files[0];if(!f||c!==x)return;
 if(c.file&&!confirm('原譜と切り抜き範囲を置き換えます。編集譜は残ります。'))return;
 try{
 await paper.openFile(f);
 const next={...x,file:{name:f.name,size:f.size},boxes:{},ref:null};
 await io((s,files)=>{files.put(f,x.id);s.put(next,x.id)});
 Object.assign(x,next);if(c!==x)return;
 ready=true;undo=[];redo=[];view='both';render();map(target)
 }catch(e){await activate(c);notice('原譜を開けません。形式、空き容量、96 MiB 上限を確認してください。')}
 };
 input.click();
}
function stop(){
 playing=false;seq++;for(const o of voices)try{o.stop()}catch{}voices=[];
 const b=page.querySelector('.play');if(b)b.textContent='▶ 再生'
}
async function play(){
 if(playing){stop();return}
 ac??=new AudioContext();const id=++seq;playing=true;await ac.resume();if(seq!==id)return;
 page.querySelector('.play').textContent='■ 停止';
 do{
 let t=ac.currentTime+.05;const beat=60/bpm;
 function sound(when,hz,len,amp){
 const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=hz;o.type='triangle';g.gain.setValueAtTime(.0001,when);g.gain.linearRampToValueAtTime(amp,when+.012);g.gain.exponentialRampToValueAtTime(.0001,when+len);
 o.connect(g).connect(ac.destination);o.start(when);o.stop(when+len+.01);voices.push(o)
 }
 for(let i=start;i<Math.min(start+count,c.bars.length);i++){
 if(tick)for(let k=0;k<4;k++)sound(t+k*beat,k?980:1440,.08,.08);
 for(const e of c.bars[i]){
 const len=e.d*beat/2;
 if(!e.r)sound(t,440*2**((midi(e)-69)/12),len*(e.art==='staccato' ? .4:.98),e.art==='accent' ? .25:.17);
 t+=len;
 }
 }
 await new Promise(r=>setTimeout(r,Math.max(0,(t-ac.currentTime)*1000)));
 if(seq!==id)return;voices=[];
 }while(loop);
 stop();
}
async function act(key){
 const [op,v,i]=key.split(':'),x=items.find(t=>t.id===v);
 if(op==='play')return play();
 if(op==='loop'){loop=!loop;page.querySelector('[data-do="loop"]').classList.toggle('on',loop);return}
 stop();
 switch(op){
 case 'tick':tick=!tick;break;
 case 'select':if(at!==+v)draft='';at=+v;j=+i;break;
 case 'step':j=fit(j+Number(v),c.bars[at].length-1);break;
 case 'new':case 'meta':return settings(op==='new');
 case 'view':view=v;break;
 case 'map':return map(+v);
 case 'file':return attach(v===undefined?at:+v);
 case 'prev':case 'next':reset(fit(start+(op==='prev'?-count:count),c.bars.length-1));break;
 case 'undo':return swap(undo,redo);
 case 'redo':return swap(redo,undo);
 case 'pitch':return edit(()=>{n().p=Math.max(7,fit(n().p+Number(v),56));n().r=false});
 case 'alt':return edit(()=>{n().r=false;n().a=+v});
 case 'rest':return edit(()=>{n().r=!n().r;n().finger=n().art='';n().a=0});
 case 'append':if(c.bars.length<512)return edit(()=>{reset(c.bars.length);c.bars.push(study(c.bass,true,1)[0])});throw Error('512小節が上限です');
 case 'export':{
 const a=document.createElement('a');a.download=c.title+'.musicxml';a.href=URL.createObjectURL(new Blob([xml(c)],{type:'application/vnd.recordare.musicxml+xml'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),20000);
 return notice('編集譜のみを書き出しました。原譜・メモ・枠は含みません。')
 }
 case 'open':dlg.close();return activate(x);
 case 'close':return dlg.close();
 case 'peek':return dialog(x.title,'<p>'+esc(x.part)+'　/　編集譜の冒頭</p>'+staff(x.bars[0],x.bass,0,-1,true)+btn('open:'+v,'練習室で開く',false,'prime'));
 case 'clear':filters=['','',''];break;
 case 'memo':if(!draft.trim())throw Error('メモを入力してください');
 c.notes.unshift({at,j,bpm,text:draft.trim()});draft='';save();break;
 case 'ask':return dialog('相談する内容','<p>ローカル Qwen へ自動送信しません。手元のチャットに貼り付けて使えます。</p><textarea id="ask" rows="4">第'+(at+1)+'小節、'+(j+1)+'音目（'+name(n())+'）について。'+esc(draft||'リズムの取り方を教えてください。')+'</textarea>'+btn('copy','文章をコピー'));
 case 'copy':await navigator.clipboard.writeText($('ask').value);dlg.close();return notice('コピーしました');
 case 'recall':{const m=x.notes[+i];await activate(x);reset(m.at);j=Math.min(m.j,c.bars[at].length-1);bpm=m.bpm;break}
 case 'del':if(confirm('メモを削除しますか？')){x.notes.splice(+i,1);save(x)}break;
 case 'detach':if(confirm('端末の原譜コピーと枠を削除します。編集譜とメモは残ります。')){
 const next={...x,boxes:{},file:null};await io((s,f)=>{s.put(next,x.id);f.delete(x.id)});Object.assign(x,next);
 if(x===c){paper.drop();ready=false;undo=[];redo=[]}
 }break;
 case 'delete':if(confirm('「'+x.title+'」と原譜コピー、メモを削除します。元のファイルは残ります。')){
 if(db)await io((s,f)=>{s.delete(x.id);f.delete(x.id)});items=items.filter(y=>y!==x);
 if(x===c){c=null;paper.drop();ready=false;undo=[];redo=[]}
 }break;
 }
 render();
}
function fail(e){stop();notice(e.message||'処理を完了できませんでした')}
document.onclick=e=>{
 const b=e.target.closest('[data-page],[data-do]');if(!b)return;
 if(b.dataset.page){stop();tab=b.dataset.page;render()}else act(b.dataset.do).catch(fail);
};
document.onkeydown=e=>{
 if(e.target.matches('rect[data-do]')&&['Enter',' '].includes(e.key)){e.preventDefault();act(e.target.dataset.do).catch(fail);return}
 if(!c||tab!=='desk'||dlg.open||e.target.closest('input,button,select,textarea'))return;
 if(e.key===' '){e.preventDefault();act('play').catch(fail)}
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();act(e.shiftKey?'redo':'undo').catch(fail)}
};
page.oninput=e=>{
 if(e.target.id==='memo')draft=e.target.value;
 if(e.target.id==='speed'){bpm=+e.target.value;$('tempo').textContent='♩ = '+bpm}
};
page.onchange=e=>{
 const {id,value}=e.target;
 if(id==='speed'){if(playing){stop();play().catch(fail)}return}
 if(id==='memo')return;
 stop();
 if(id.startsWith('filter'))filters[+id.at(-1)]=value;
 if(id==='count'){count=+value;if(at>=start+count)start=at}
 if(id==='jump')reset(fit(+value-1,c.bars.length-1));
 if(id==='dur')return edit(()=>resize(c.bars[at],j,+value));
 if(['dyn','art','finger'].includes(id))return edit(()=>n()[id]=value);
 render();
};
async function init(){
 try{
 db=await new Promise((resolve,reject)=>{
 const req=indexedDB.open('kanade-01',1);
 req.onupgradeneeded=()=>{req.result.createObjectStore('items');req.result.createObjectStore('files')};
 req.onerror=req.onblocked=reject;req.onsuccess=()=>resolve(req.result);
 });
 items=await io(s=>s.getAll());
 if(!items.length&&!localStorage.getItem('ka-welcome')){
 items=[0,1,2].map(demo);
 await io(s=>{for(const x of items)s.put(x,x.id)});localStorage.setItem('ka-welcome','1');
 }
 }catch{db=null;items=[demo(0)];notice('一時モードです。編集譜は書き出して保存してください。')}
 if(items.length)await activate(items.find(x=>x.title.startsWith('木漏れ日'))||items[0]);else{tab='shelf';render()}
}
init().catch(fail);
