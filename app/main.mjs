import {annotation,createScore,finishEdit,insertMeasure,playOrder,record,resolveMark,digest,hydrate} from './document.mjs';
import {io as transact,openLibrary,loadLibrary} from './storage.mjs';
import {region} from './alignment.mjs';
import {applyProposal,matchMissingIds} from './proposal.mjs';
import {board,palette,strip,steppers,transport} from './ui.mjs';
import {wire} from './ink.mjs';
import {time,meters,spans,setSlur,changeMeter,addTriplet,neighbor,stride,advance} from './model.mjs';
import {connectYui,attachSource,annotatedSvg,portable,unpack,download,local} from './transfer.mjs';
import {tone,study,resize,xml,parse,esc,midi} from './score.mjs';
import {staff} from './staff.mjs';
import * as paper from './paper.mjs';
const $=id=>document.getElementById(id),page=$('screen'),dlg=$('modal'),copy=x=>structuredClone(x);
const btn=(op,s,on=false,cls='')=>'<button type="button" data-do="'+op+'" class="'+cls+(on?' on':'')+'">'+s+'</button>';
const options=(pairs,v)=>pairs.map(([k,t])=>'<option value="'+esc(k)+'" '+(String(v)===String(k)?'selected':'')+'>'+esc(t)+'</option>').join('');
const choose=(id,pairs,v,lab)=>'<select id="'+id+'" aria-label="'+lab+'">'+options(pairs,v)+'</select>';
const head=(title,tag,buttons='')=>'<div class="row between heading"><div><div class="eyebrow">'+esc(tag)+'</div><h1>'+esc(title)+'</h1></div><div class="row">'+buttons+'</div></div>';
const fit=(v,max)=>Math.min(max,Math.max(0,Math.round(+v||0)));
const keys=['concert','genre','part'],labels=['演奏会','ジャンル','楽器'];
let items=[],c,db,ready=false,tab='desk',view='both',start=0,at=0,j=0,count=innerWidth<=640?1:2,bpm=76,loop=false,tick=false,undo=[],redo=[],filters=['','',''],timer,ac,seq=0,playing=false,voices=[];
const u={mode:'select',color:0,thick:false,duration:2,cols:innerWidth<=640?2:4,rows:innerWidth<=640?3:2,unit:'page',palette:innerWidth>910};
try{const q=JSON.parse(localStorage.getItem(innerWidth<=640?'kanade-phone':'kanade-layout'));if(q&&[q.cols,q.rows].every(n=>Number.isInteger(n)&&n>=1&&n<=8)&&['bar','row','page'].includes(q.unit))Object.assign(u,{cols:q.cols,rows:q.rows,unit:q.unit})}catch{}
function persist(){try{const {cols,rows,unit}=u;localStorage.setItem(innerWidth<=640?'kanade-phone':'kanade-layout',JSON.stringify({cols,rows,unit}))}catch{}}
function notice(s){clearTimeout(timer);$('notice').hidden=false;$('notice').textContent=s;timer=setTimeout(()=>$('notice').hidden=true,3600)}
const io=action=>transact(db,action);
function save(x=c){io(s=>s.put(record(x),x.id)).catch(e=>notice(e.message))}
function demo(i){
 const bass=i===1,bars=study(bass),ref=copy(bars);bars[0][0].a=0;
 return createScore({title:['木漏れ日のエチュード','低音のエチュード','弦のエチュード'][i],part:bass?'トロンボーン':'バイオリン',concert:['冬の室内楽会','夏の定期演奏会','春の定期演奏会'][i],genre:['室内楽','吹奏楽','管弦楽'][i],bass,bars,ref});
}
function reset(i=0){at=start=i;j=0}
async function activate(x){
 stop();u.from=null;u.mode="select";c=x;reset();undo=[];redo=[];ready=false;paper.drop();
 if(c.ref&&!c.file){
 try{if(!await paper.sample(c.ref.map((b,i)=>staff(b,c.bass,i,-1,true))))return;ready=true}
 catch{notice('見本の範囲調整を読み込めませんでした。')}
 }
 if(c.file)try{const file=await io((s,f)=>f.get(x.id));if(!file||await digest(file)!==x.sourceHash)throw Error();await paper.openFile(file);ready=true}catch{notice('原譜を表示できません。端末の保存を確認してください。')}
 tab='desk';view='edit';render()
}
const n=()=>c.bars[at][j];
const snap=()=>({...copy({bass:c.bass,measures:c.measures,notes:c.notes}),at,j,start});
function restore(r){c.bass=r.bass;c.measures=r.measures;c.notes=r.notes;start=r.start;at=r.at;j=r.j;if(at<start||at>=start+count)start=at}
function edit(change,manual=true){
 stop();const before=snap();
 try{
 change();spans(c.bars);finishEdit(c,before,manual);
 if(c.notes.filter(m=>m.needsTarget).length>before.notes.filter(m=>m.needsTarget).length)notice('音がなくなったメモは小節に残しました。練習ノートで音を指定し直せます。');
 undo.push(before);if(undo.length>50)undo.shift();redo=[];save()
 }catch(e){restore(before);notice(e.message)}
 render()
}
function swap(a,b){if(!a.length)return;b.push(snap());restore(a.pop());save();render()}
function desk(){
 count=u.cols*u.rows;
 try{
 localStorage.setItem('kanade-position',JSON.stringify({id:c.id,first:c.measures[start].id,measure:c.measures[at].id,note:n().id}));
 }catch{}
 const state=board(c,u,at,j,start,view,ready);
 const open=[...page.querySelectorAll('details')].map(d=>d.open);
 const scroll=page.querySelector('.folio')?.scrollLeft||0,top=page.querySelector('.folio')?.scrollTop||0;
 const commandX=page.querySelector('.command')?.scrollLeft||0;
 const scrollY=page.querySelector('.palette')?.scrollTop||0;
 page.innerHTML='<div class="studio" data-mode="'+u.mode+'"><div class="titlebar row between"><div class="row"><h1>'+esc(c.title)+'</h1><small>'+esc(c.part)+'</small>'+btn('meta','曲の情報',false,'quiet')+'</div><div class="row">'+btn('file','PDF・画像')+btn('append','小節追加')+btn('travel','持ち出し')+btn('export','MusicXML')+'</div></div>'+
 strip(c,u,at,j,ready)+'<div class="stage">'+(u.palette?palette(c,u,at,j):'')+'<section class="scorepane"><div class="row between settings"><div class="group">'+[['edit','編集譜'],['both','見比べる'],['source','原譜']].map(([k,t])=>btn('view:'+k,t,k===view)).join('')+'</div>'+steppers(u)+'</div>'+
 '<div class="folio"><div class="sheet"><div class="parthead"><span>'+esc(c.part)+'</span><strong>'+esc(c.title)+'</strong><span>'+esc(c.concert)+'</span></div>'+state.html+'</div></div>'+
 transport(c,u,start,count,bpm,loop,tick)+'</section></div></div>';
 const folio=page.querySelector('.folio');folio.scrollLeft=scroll;folio.scrollTop=top;page.querySelector('.command').scrollLeft=commandX;
 page.querySelectorAll('details').forEach((d,i)=>{if(open[i]!=null)d.open=open[i]});
 if(u.palette)page.querySelector('.palette').scrollTop=scrollY;
 for(const [k,v] of Object.entries({undo:!undo.length,redo:!redo.length,prev:start===0,next:start+stride(u.unit,u.cols,u.rows)>=c.bars.length}))page.querySelector('[data-do="'+k+'"]').disabled=v;
 for(const el of page.querySelectorAll('[data-cut]'))paper.crop(el,state.cuts[el.dataset.cut].region||paper.sampleBox(state.cuts[el.dataset.cut].index)).catch(()=>el.replaceWith('読み込み失敗'));
 page.querySelectorAll('.system').forEach((svg,k)=>{
 const {g,layer}=state.list[k];
 wire(svg,g,layer,c,u,m=>edit(()=>c.notes.push(...annotation(c,{...m,bpm}))),placeNote,(p,l)=>{
 if(l==='edit'&&u.mode==='input'){at=p.at;j=p.j;enterPitch(p.p,false)}
 else act('select:'+p.at+':'+Math.min(p.j,c.bars[p.at].length-1)).catch(fail)
 })
 });
}
function placeNote(p,layer,index){
 const old=c.notes[index];
 if(old&&u.mode==='erase')return edit(()=>c.notes.splice(index,1));
 if(old?.points||(!old&&!p))return;
 dialog('第'+((old?resolveMark(c,old).at:p.at)+1)+'小節に書き込む','<textarea id="memo" rows="3" maxlength="500" placeholder="ここで弓を返す">'+esc(old?.text||'')+'</textarea><div class="row">'+(old?btn('removeMark:'+index,'削除'):'')+btn('memo','譜面に保存',false,'prime')+'</div>');
 $('memo').focus();
 dlg.querySelector('[data-do="memo"]').onclick=e=>{
 e.stopPropagation();const value=$('memo').value.trim();if(!value)return;
 dlg.close();edit(()=>{if(old)old.text=value;else c.notes.push(...annotation(c,{...p,text:value,layer,color:u.color,bpm}))})
 }
}
function goto(i,k){at=i;j=k;if(at<start||at>=start+count)start=at}
function stepBy(dir){
 const pos=neighbor(c.bars,at,j,dir);if(pos)goto(...pos)
}
function enterPitch(p,forward){
 edit(()=>{
 if(u.mode==='input'&&u.duration!==n().d&&!n().tri)resize(c.bars[at],j,u.duration);
 n().r=false;n().p=p;if(forward)stepBy(1)
 })
}
function slur(){
 if(u.from){u.from=null;render();return}
 const all=c.bars.flat();
 if(n().slur){
 const pair=spans(c.bars).find(([a,b,k])=>k==='slur'&&(all[a]===n()||all[b]===n()));
 return edit(()=>{for(const k of pair.slice(0,2))delete all[k].slur})
 }
 if(n().r)throw Error('音符を選択してください');
 u.mode='select';u.from=[at,j];notice('スラーの終点を選んでください');render()
}
function shelf(){
 const rows=items.filter(x=>filters.every((f,i)=>!f||x[keys[i]]===f));
 page.innerHTML=head('音楽棚',rows.length+' 件の演奏記録',btn('receive','持ち出しを読込')+btn('pdf','PDFから作成')+btn('new','＋ 新しい楽譜',false,'prime'))+
 '<div class="row">'+keys.map((k,i)=>choose('filter'+i,[['',labels[i]+' すべて'],...[...new Set(items.map(x=>x[k]))].map(x=>[x,x])],filters[i],labels[i])).join('')+btn('clear','解除',false,'quiet')+'</div><div class="collection">'+
 rows.map(x=>'<div class="album panel"><div class="cover"><span>'+esc(x.concert)+'</span><b>'+esc(x.title)+'</b></div><div class="hint">'+esc(x.part)+'　·　'+esc(x.genre)+'　·　'+x.bars.length+' 小節</div><div class="row between">'+btn('open:'+x.id,'譜面を開く',false,'prime')+btn('peek:'+x.id,'プレビュー')+'</div></div>').join('')+'</div>'+(!rows.length?'<p>一致する楽譜はありません。</p>':'');
}
function book(){
 page.innerHTML=head('練習ノート','小節に結び付けたメモ')+'<div class="list">'+(items.flatMap(x=>x.notes.map((m,i)=>'<article class="panel"><small>'+esc(x.concert)+'　·　'+esc(x.part)+'</small><h3>'+esc(x.title)+'　第 '+(resolveMark(x,m).at+1)+' 小節</h3><p style="white-space:pre-wrap">'+esc(m.points?'手書きメモ':m.text)+'</p><div class="row">'+btn('recall:'+x.id+':'+i,'この小節を開く')+(m.needsTarget?btn('retarget:'+x.id+':'+i,'音を再指定'):'')+btn('del:'+x.id+':'+i,'削除',false,'quiet')+'</div></article>')).join('')||'<div class="panel">練習室で小節を選び、メモを残すとここから開けます。</div>')+'</div>';
}
function storage(){
 page.innerHTML=head('端末の保存',db?'このブラウザ内に保存':'一時モード')+'<div class="list"><div class="panel"><h2>原譜は1曲に1ファイル</h2><p>ページ番号と範囲を保存し、開くたびに切り出します。原譜を外しても編集譜とメモは残ります。</p><p class="hint">端末のファイル選択画面から読み込みます。自動同期はありません。ブラウザのデータを消すと記録が失われるため、編集譜は書き出して保管してください。</p></div>'+
 items.map(x=>'<div class="panel row between"><div><strong>'+esc(x.title)+'</strong><div class="hint">'+(x.file?esc(x.file.name)+'　'+(x.file.size/1048576).toFixed(2)+' MiB　·　'+x.measures.reduce((n,m)=>n+m.regions.length,0)+' 枠':'原譜なし')+'</div></div><div class="row">'+(x.file?btn('detach:'+x.id,'原譜を外す'):'')+btn('delete:'+x.id,'曲を削除',false,'danger')+'</div></div>').join('')+'</div>';
}
function render(){
 document.body.classList.toggle('editing',tab==='desk'&&!!c);
 if(!c&&tab==='desk')tab='shelf';
 document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('on',b.dataset.page===tab));
 ({desk,shelf,book,storage})[tab]();
}
function dialog(title,body){dlg.innerHTML='<div class="row between"><h2>'+esc(title)+'</h2>'+btn('close','閉じる')+'</div>'+body;dlg.showModal()}
function settings(fresh){
 const x=fresh?{title:'',concert:'未分類',part:'バイオリン',genre:'未分類'}:c;
 dialog(fresh?'新しい楽譜':'曲の情報','<form id="meta"><div class="fields">'+['title',...keys].map((k,i)=>'<label class="field">'+['曲名',...labels][i]+'<input name="'+k+'" maxlength="80" value="'+esc(x[k])+'"></label>').join('')+
 (fresh?'<label class="field">音部記号<select name="clef"><option>ト音</option><option>ヘ音</option></select></label><label class="field">空の小節数<input type="number" name="len" min="1" max="512" value="8" required></label>':'')+'</div>'+
 (fresh?'<label class="field">MusicXML からコピーを作る（任意）<input type="file" name="xml" accept=".musicxml,.xml"></label><p class="hint">非圧縮・単旋律・調号なし・2/4・3/4・4/4・6/8。レイアウトや一部の記号は引き継ぎません。XML の音部記号と小節数を優先します。PDF は作成後に追加できます。</p>':'')+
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
 const r=parse(await file.text());bars=r.bars;bass=r.bass;info.meters=r.meters;info.clefs=r.clefs;info.measureIds=r.measureIds;info.numbers=r.numbers;
 if(!field('title'))info.title=r.title||file.name;
 if(r.part&&info.part==='バイオリン')info.part=r.part;
 }else if(!field('title'))throw Error('曲名を入力してください。');
 const next=createScore({...info,bars,bass});
 items.unshift(next);filters=['','',''];dlg.close();await activate(next)
 }else{Object.assign(c,info);dlg.close();render()}
 save()
 }catch(e){$('warn').textContent=e.message}
 };
}
function map(i){
 if(!ready)throw Error('原譜を選んでください');
 const m=c.measures[i];
 const boxes=c.measures.map(m=>m.regions[0]??m.candidates[0]);
 if(m.sampleIndex!=null&&!boxes[i])boxes[i]=paper.sampleBox(m.sampleIndex);
 paper.map(dlg,i,boxes,b=>{at=i;j=0;edit(()=>{
 const {page,x,y,w,h}=b;
 m.regions[0]=region({page,x,y,w,h});m.candidates=[];
 })})
}
function attach(target=at,fresh=false){
 if(!db)throw Error('端末に保存できません');
 const input=document.createElement('input'),x=c;
 input.type='file';input.accept='application/pdf,image/jpeg,image/png,.pdf,.png,.jpg,.jpeg';
 input.onchange=async()=>{
 const f=input.files[0];if(!f||c!==x)return;
 let opened=false;
 try{
 const base=fresh?createScore({bars:study(false,true),bass:false,title:f.name.replace(/\.[^.]+$/,''),concert:'未分類',part:'バイオリン',genre:'未分類'}):x;
 const next=await attachSource(base,f);
 if(c!==x)return;
 await paper.openFile(f);opened=true;
 if(c!==x)return;
 await io((s,files)=>{files.put(f,next.id);s.put(record(next),next.id)});
 if(fresh){items.unshift(next);filters=['','',''];c=next;tab='desk';reset();u.mode='select';u.from=null}else Object.assign(x,next);
 ready=true;undo=[];redo=[];view='both';render();yuiDialog()
 }catch(e){if(opened&&c===x&&c)await activate(c);notice(e.message||'原譜を開けません。形式、空き容量、96 MiB 上限を確認してください。')}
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
 let remaining=0,volume=.16;
 const order=playOrder(c,c.measures.slice(start,start+count).map(m=>m.id));
 const sequence=order.flatMap(m=>m.events);let cursor=0;
 for(const {meter,events} of order){
 if(tick)for(let k=0;k<meters[meter]/2;k+=meter==='6/8'?1.5:1)sound(t+k*beat,k?980:1440,.08,.08);
 for(const e of events){
 const len=time(e)*beat/2;
 if(e.dyn)volume=({ppp:.045,pp:.065,p:.09,mp:.12,mf:.16,f:.2,ff:.24,fff:.28,sfz:.25,fp:.2})[e.dyn];
 let total=len,k=cursor++;
 while(sequence[k].tie&&sequence[k+1])total+=time(sequence[++k])*beat/2;
 if(remaining){remaining--;t+=len;continue}
 remaining=k-cursor+1;
 if(!e.r)sound(t,440*2**((midi(e)-69)/12),total*(e.art==='staccato' ? .4:.98),e.art==='accent' ? volume*1.35:volume);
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
 if(view==='source'&&['pitch','dur','art','tie','slur','wedge','grace','dyn','finger','bow','meter','clef','alt','rest','triplet'].includes(op))view='both';
 if(op==='play')return play();
 if(op==='loop'){loop=!loop;page.querySelector('[data-do="loop"]').classList.toggle('on',loop);return}
 stop();
 if(!['select','slur','next','prev','view'].includes(op))u.from=null;
 switch(op){
 case 'tick':tick=!tick;break;
 case 'select':{
 if(u.from){const [a,k]=u.from;u.from=null;return edit(()=>{setSlur(c.bars,c.bars[a][k],c.bars[+v][+i]);goto(+v,+i)})}
 goto(+v,+i);break}
 case 'step':stepBy(+v);break;
 case 'mode':u.mode=u.mode===v?'select':v;u.from=null;if(u.mode==='input'){u.duration=n().d;if(view==='source')view='edit'}break;
 case 'palette':u.palette=!u.palette;break;
 case 'color':u.color=+v;break;
 case 'thick':u.thick=!u.thick;break;
 case 'removeMark':dlg.close();return edit(()=>c.notes.splice(+v,1));
 case 'size':u[v]=Math.max(1,Math.min(8,u[v]+Number(i)));count=u.rows*u.cols;if(at>=start+count)start=at;persist();break;
 case 'unit':u.unit=v;persist();break;
 case 'yui':return yuiDialog();
 case 'travel':return travel();
 case 'dur':if(u.mode==='input'){u.duration=+v;break}return edit(()=>resize(c.bars[at],j,+v));
 case 'triplet':{
 if(!n().tri)return edit(()=>addTriplet(c.bars[at],j));
 if(!confirm('3音を先頭の音または休符にまとめますか？'))return;
 return edit(()=>{j-=n().tri-1;const note={...n(),d:n().d*2};delete note.tri;delete note.tie;c.bars[at].splice(j,3,note)})
 }
 case 'meter':return edit(()=>{changeMeter(c,at,v);j=Math.min(j,c.bars[at].length-1)});
 case 'clef':return edit(()=>c.measures[at].clef=!!+v);
 case 'tie':return edit(()=>{n().tie=!n().tie;spans(c.bars)});
 case 'slur':return slur();
 case 'grace':case 'dyn':case 'art':case 'bow':case 'finger':case 'wedge':return edit(()=>{
 if(n().r&&op!=='dyn'&&op!=='wedge')throw Error('音符を選択してください');
 const value=op==='grace'?+v:v;n()[op]=n()[op]===value?(op==='grace'?0:''):value
 });
 case 'new':case 'meta':return settings(op==='new');
 case 'view':view=v;if(v==='source'&&u.mode==='input')u.mode='select';break;
 case 'map':return ready&&(c.file||c.ref?.[c.measures[+v].sampleIndex])?map(+v):attach(+v);
 case 'pdf':return attach(0,true);
 case 'receive':return bringIn();
 case 'file':return attach(v===undefined?at:+v);
 case 'prev':case 'next':reset(advance(start,c.bars.length,u.unit,u.cols,u.rows,op==='prev'?-1:1));break;
 case 'undo':return swap(undo,redo);
 case 'redo':return swap(redo,undo);
 case 'pitch':return edit(()=>{n().p=Math.max(7,fit(n().p+Number(v),56));n().r=false});
 case 'alt':return edit(()=>{n().r=false;n().a=+v});
 case 'rest':return edit(()=>{n().r=!n().r;n().finger=n().art=n().bow='';n().grace=n().a=0});
 case 'append':if(c.bars.length<512)return edit(()=>{reset(c.bars.length);const v=meters[c.meters.at(-1)];insertMeasure(c,at,Array.from({length:v/2},()=>tone(c.clefs.at(-1)?20:32,2,true)))});throw Error('512小節が上限です');
 case 'export':{
 const a=document.createElement('a');a.download=c.title+'.musicxml';a.href=URL.createObjectURL(new Blob([xml(c)],{type:'application/vnd.recordare.musicxml+xml'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),20000);
 return notice('編集譜のみを書き出しました。原譜・メモ・枠は含みません。')
 }
 case 'open':dlg.close();return activate(x);
 case 'close':return dlg.close();
 case 'peek':return dialog(x.title,'<p>'+esc(x.part)+'　/　編集譜の冒頭</p>'+staff(x.bars[0],x.bass,0,-1,true)+btn('open:'+v,'練習室で開く',false,'prime'));
 case 'clear':filters=['','',''];break;
 case 'retarget':{
 const m=x.notes[+i],bar=x.measures[resolveMark(x,m).at];
 const answer=prompt('メモを付ける音の番号（1〜'+bar.events.length+'）');
 if(answer===null)return;
 const note=bar.events[Number(answer)-1];if(!note)throw Error('音の番号を確認してください');
 const assign=()=>{m.noteId=note.id;delete m.needsTarget};
 if(x!==c){await activate(x);tab='book'}
 return edit(assign)
 }
 case 'recall':{const m=x.notes[+i],p=resolveMark(x,m);await activate(x);reset(p.at);j=Math.max(0,p.j);bpm=m.bpm;view=m.layer==='source'&&ready?'source':'edit';break}
 case 'del':if(confirm('メモを削除しますか？')){if(x===c)return edit(()=>x.notes.splice(+i,1));x.notes.splice(+i,1);save(x)}break;
 case 'detach':if(confirm('端末の原譜コピーを削除します。枠・編集譜・メモは残り、同じ原譜を選び直せます。')){
 const next=hydrate({...x,file:null});await io((s,f)=>{s.put(record(next),x.id);f.delete(x.id)});Object.assign(x,next);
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
 if(!c||tab!=='desk'||dlg.open||e.target.closest('input,select,textarea')||e.isComposing)return;
 const key=e.key.toLowerCase(),mod=e.metaKey||e.ctrlKey;
 const cmd=mod?({z:e.shiftKey?'redo':'undo',y:'redo',3:'triplet'})[key]:({n:'mode:input',' ':'play',arrowup:'pitch:1',arrowdown:'pitch:-1',arrowleft:'step:-1',arrowright:'step:1',0:'rest',3:'dur:0.5',4:'dur:1',5:'dur:2',6:'dur:4',7:'dur:8','+':'tie',s:'slur',pagedown:'next',pageup:'prev'})[key];
 if(key==='escape'){u.mode='select';u.from=null;render();return}
 if(cmd){e.preventDefault();act(cmd).catch(fail);return}
 if(!mod&&u.mode==='input'&&/^[a-g]$/.test(key)){
 const p=n().p,delta=('cdefgab'.indexOf(key)-p%7+10)%7-3;
 e.preventDefault();enterPitch(p+delta,true)
 }
};
page.oninput=e=>{

 if(e.target.id==='speed'){bpm=+e.target.value;$('tempo').textContent='♩ = '+bpm}
};
page.onchange=e=>{
 const {id,value}=e.target;
 if(id==='speed'){if(playing){stop();play().catch(fail)}return}

 stop();
 if(id.startsWith('filter'))filters[+id.at(-1)]=value;

 if(id==='jump')reset(fit(+value-1,c.bars.length-1));


 render();
};
async function init(){
 try{
 db=await openLibrary();
 items=await loadLibrary(db,n=>setTimeout(()=>notice(n+' 曲を読み込めませんでした。元のデータは端末に残しています。'),0));
 if(!items.length&&!localStorage.getItem('ka-welcome')){
 items=[0,1,2].map(demo);
 await io(s=>{for(const x of items)s.add(record(x),x.id)});localStorage.setItem('ka-welcome','1');
 }
 }catch{db=null;items=[demo(0)];notice('保存データを開けません。元のデータを残し、一時モードで起動しました。')}
 if(!items.length){tab='shelf';render();return}
 let position;
 try{position=JSON.parse(localStorage.getItem('kanade-position'))}catch{}
 await activate(items.find(x=>x.id===position?.id)||items.find(x=>x.title.startsWith('木漏れ日'))||items[0]);
 if(c.id===position?.id){
 const i=c.measures.findIndex(m=>m.id===position.measure);
 if(i<0)return;
 start=Math.max(0,c.measures.findIndex(m=>m.id===position.first));
 goto(i,Math.max(0,c.bars[i].findIndex(n=>n.id===position.note)));render()
 }
}
init().catch(fail);
function travel(){
 dialog('この曲を持ち出す','<h3>'+esc(c.title)+'</h3><p>編集譜・手書き・メモ・範囲を .kanade に保存します。音楽棚の「持ち出しを読込」で別の曲として開けます。原譜を含めない場合、同じ PDF・画像を選ぶと枠が戻ります。</p>'+
 (c.file?'<label><input type="checkbox" id="withFile"> 原譜も含める（'+(c.file.size/1048576).toFixed(1)+' MiB）</label>':'')+'<p class="hint">暗号化されません。貸譜や持ち出せない資料の取り扱いに注意してください。</p><button class="prime" id="take">この端末に保存</button><p>編集譜と書き込みを、奏の外で読める画像にします。原譜は含みません。</p><button id="svgExport">書き込み付き SVG</button><p role="alert" id="packmsg"></p>');
 $('svgExport').onclick=()=>download(new Blob([annotatedSvg(c)],{type:'image/svg+xml'}),c.title+'.svg');
 $('take').onclick=async()=>{
 try{const file=$('withFile')?.checked?await io((s,f)=>f.get(c.id)):null;
 if($('withFile')?.checked&&!file)throw Error('原譜を取得できません');
 download(await portable(c,file),c.title+'.kanade');dlg.close()}catch(e){$('packmsg').textContent=e.message}
 }
}
function bringIn(){
 const field=document.createElement('input');field.type='file';field.accept='.kanade';
 field.onchange=async()=>{
 if(!field.files[0])return;
 try{const {x,file}=await unpack(field.files[0]);
 await io((s,f)=>{if(file)f.add(file,x.id);s.add(record(x),x.id)});items.unshift(x);filters=['','',''];await activate(x)}
 catch{notice('持ち出しファイルの形式・容量を確認してください')}
 };field.click()
}
function yuiDialog(){
 const original=c,id=c.id,base=xml(c),number=at+1;
 let operation=c.file?'transcribe':'inspect',result,proposed,target;
 dialog('結に依頼','<p>'+esc(c.title)+'　·　'+esc(c.part)+'</p><div class="row" id="tasks"></div><div id="request"></div>'+
 '<div class="hint" id="hostinfo"></div><div class="row" id="send"></div><div id="response" role="status"></div><div class="row" id="decision"></div>');
 const response=$('response'),decision=$('decision'),send=$('send');
 $('request').oninput=()=>{response.textContent='';decision.replaceChildren()};
 const active=()=>response.isConnected&&dlg.open;
 const action=(where,label,fn,primary=false)=>{
 const b=document.createElement('button');b.textContent=label;b.className=primary?'prime':'';b.onclick=fn;where.append(b);return b
 };
 function form(){
 response.textContent='';decision.replaceChildren();send.replaceChildren();$('tasks').replaceChildren();
 for(const [key,label] of [['transcribe','打ち込み'],['inspect','精密精査'],['correct','小節を修正']]){
 const button=action($('tasks'),label,()=>{operation=key;form()});button.classList.toggle('on',operation===key)
 }
 const full=operation==='transcribe';
 $('request').innerHTML=full?'<p>原譜を結で認識し、最良版の MusicXML を確認します。Qwen の画像校正には対応モデルの起動が必要です。</p>'+(c.file?'<label class="field">原譜ページ（空欄で全体）<input id="pages" placeholder="例　2-4"></label>':'<p>原譜を追加してください。</p>'):
 '<label class="field">対象小節<input id="target" type="number" min="1" max="'+c.bars.length+'" value="'+number+'"></label>'+
 (operation==='correct'?'<label class="field">音高の指示<input id="correction" maxlength="80" value="'+(j+1)+'音目はファ♯"></label>':'<p>指定した小節の原譜と編集譜を画像で照合し、修正候補を最大1件提示します。</p>');
 $('hostinfo').textContent=local()?(full?'送信先はこのPCの結。ページ指定時も原譜1ファイルを渡します。':'送信先はこのPCの結。編集譜のXMLと、精査時は対象小節の画像を渡します。'):
 'この画面は結に未接続です。自宅PCで python tools/yui.py を起動し、表示されたURLで開くと実行できます。ここから楽譜は送信されません。';
 if(local()&&(!full||c.file))action(send,'結で実行',run,true);
 if(!local()||full&&!c.file)action(send,'依頼文をコピー',async()=>{
 try{
 const text=full?'楽譜を打ち込んで':operation==='correct'?$('target').value+'小節目の'+$('correction').value:'第'+$('target').value+'小節の音高・音価・記号を原譜と比較してください。';
 await navigator.clipboard.writeText(text);response.textContent='依頼文をコピーしました。楽譜の添付は含みません。'
 }catch{response.textContent='コピーできませんでした'}
 });
 action(send,'原譜の範囲を指定',()=>{dlg.close();act('map:'+at).catch(fail)});
 if(full)action(send,'MusicXMLを読み込む',()=>{
 const el=document.createElement('input');el.type='file';el.accept='.musicxml,.xml';
 el.onchange=async()=>{try{if(!el.files[0])return;if(el.files[0].size>4194304)throw Error('4 MiB以内のXMLに対応しています');const source=await el.files[0].text();if(active()&&operation==='transcribe')review({xml:source,report:['手元のファイルを確認']})}catch(e){response.textContent=e.message}};el.click()
 });
 }
 async function run(){
 const full=operation==='transcribe';target=full?0:+$('target').value-1;
 const pages=$('pages')?.value.trim()||'';
 if(!Number.isInteger(target)||!c.bars[target]||!/^(?:[1-9]\d{0,3}(?:-[1-9]\d{0,3})?)?$/.test(pages)){response.textContent='対象小節またはページ指定を確認してください';return}
 const text=operation==='correct'?(target+1)+'小節目の'+$('correction').value.trim():'';
 const fields=dlg.querySelectorAll('#tasks button,#send button,input');
 fields.forEach(el=>el.disabled=true);decision.replaceChildren();response.textContent='結で処理中です。閉じると結果を破棄します。';
 try{
 const file=full?await io((s,f)=>f.get(id)):null;
 if(full&&!file)throw Error('原譜を選択してください');
 const data=await connectYui(operation,c,target,text,pages,base,file);
 if(active())review(data)
 }catch(e){if(active())response.textContent=e.message}
 finally{fields.forEach(el=>el.disabled=false)}
 }
 function review(data){
 if(!active())return;
 const requestedTarget=target;
 decision.replaceChildren();result=data;response.textContent=result.report.filter(Boolean).join('\n');
 if(!data.xml)return;
 action(decision,'結果のXMLを保存',()=>download(new Blob([data.xml]),c.title+'-yui.musicxml'));
 try{if(data.xml.length>4194304)throw Error('XMLが大きすぎます');proposed=parse(data.xml)}
 catch(e){response.append('\n奏の編集対象外です。XMLを保存できます。'+e.message);return}
 const full=operation==='transcribe';
 if(!full&&proposed.bars.length!==c.bars.length){response.append('\n小節数が異なります');return}
 const index=full?0:requestedTarget;
 response.append('\n'+(full?'最初の小節を表示。採用すると全'+proposed.bars.length+'小節を置換します。手修正や対応を保てない場合は置換を停止します。':'第'+(target+1)+'小節のみ修正します。'));
 const pane=document.createElement('div');pane.className='compare';
 pane.innerHTML='<div>現在'+staff(c.bars[index],c.clefs[index],index,-1,true)+'</div><div>候補'+staff(proposed.bars[index],proposed.clefs[index],index,-1,true)+'</div>';response.append(pane);
 const candidate=proposed,boxes=result.boxes;
 action(decision,full?'全小節を置換':'この小節を採用',async()=>{
 try{await matchMissingIds(original,candidate)}catch{response.textContent='小節の対応を確認できません。';return}
 if(!active()||proposed!==candidate)return;
 if(c!==original||xml(c)!==base){response.textContent='譜面が変わっています。再実行してください';decision.replaceChildren();return}
 dlg.close();edit(()=>{
 applyProposal(c,candidate,full?null:index,boxes);
 if(full)reset();else goto(index,0);
 view='both'
 },false)
 },true);
 action(decision,'現状を維持',()=>dlg.close())
 }
 form()
}
