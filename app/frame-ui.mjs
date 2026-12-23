// Correct the frames of the source on an enlarged page. The work is done on a copy
// with its own undo, and reaches the score as one edit when it is saved.
import {collect,label,joinable,splitFrame,mergeFrames,skipFrame,linkFrame,shapeFrame,addFrame,deleteFrame,confirmPage,barLines} from './frames.mjs';
import {joinPanel} from './bar-ui.mjs';
import {measureView} from './measure-view.mjs';
import {hydrate,finishEdit} from './document.mjs';
import {rect,valid} from './score.mjs';
import {detect} from './reader.mjs';

const b=(op,text,cls='',extra='')=>'<button type="button" data-frame="'+op+'" class="'+cls+'"'+extra+'>'+text+'</button>';
const two=(op,title,text,cls='')=>b(op,'<b>'+title+'</b><small>'+text+'</small>',cls);

export function frameEditor({c,at,page:first,reader,dialog,dlg,save,notice}){
 let d=hydrate(structuredClone({...c})),past=[],page=1,zoom=0,picked=[],mode='pick',line=null,lines=[],panel=null,ahead=null,drag=null,draft=null,message='',rev=0;
 const pages=reader.pages(),frames=()=>collect(d);
 const start=frames().find(f=>f.unit!=null&&f.first<=at&&at<=f.last);
 page=start?.r.page??first??1;if(start)picked=[start.key];
 dialog('原譜の枠を直す','<div class="frames"><div class="frame-bar">'+b('page:-1','‹','',' aria-label="前のページ"')+'<span class="frame-page"></span>'+b('page:1','›','',' aria-label="次のページ"')+
   '<i></i>'+b('zoom:-1','−','',' aria-label="縮小"')+b('zoom:0','全体')+b('zoom:1','＋','',' aria-label="拡大"')+'<i></i>'+b('undo','↶','',' aria-label="ひとつ戻す"')+'<span class="push"></span>'+b('save','保存','prime')+'</div>'+
   '<div class="frame-area"><div class="frame-sheet"><canvas></canvas><div class="frame-marks"></div></div></div><div class="frame-panel"></div><div class="frame-sub" hidden></div></div>');
 dlg.className='frame-dialog';
 const root=dlg.querySelector('.frames'),area=root.querySelector('.frame-area'),sheet=root.querySelector('.frame-sheet'),canvas=root.querySelector('canvas'),marks=root.querySelector('.frame-marks'),foot=root.querySelector('.frame-panel'),sub=root.querySelector('.frame-sub');
 const state=()=>({measures:d.measures,notes:d.notes,bass:d.bass,skips:d.skips});
 /** Every step is checked like an edit. A refused one changes nothing. */
 function step(change){
   const before=structuredClone(state());
   try{const value=change(d);finishEdit(d,before);past.push(before);if(past.length>40)past.shift();return {value}}
   catch(e){Object.assign(d,before);if(before.skips===undefined)delete d.skips;message=e.message;return null}
 }
 async function show(center=true){
   const id=++rev;root.querySelector('.frame-page').textContent=page+' / '+pages;
   try{
     const src=await reader.load(page);if(id!==rev||!root.isConnected)return;
     canvas.width=src.width;canvas.height=src.height;canvas.getContext('2d',{willReadFrequently:true}).drawImage(src,0,0);
   }catch{message='ページを表示できません。'}
   size();draw();if(center)look();
 }
 // The first view shows a few measures at a readable size, not the whole page.
 function size(){
   const space=frames().find(f=>f.r.page===page)?.r.staffSpace,wide=area.clientWidth-8,ratio=canvas.height/canvas.width||1.4;
   if(!zoom)zoom=space?Math.min(4,Math.max(1,(innerWidth<700?7.5:10)/(space*wide*ratio))):1;
   sheet.style.width=wide*zoom+'px';
 }
 function look(){
   const f=frames()[picked[0]]??frames().find(f=>f.r.page===page);if(!f)return;
   area.scrollTo({left:sheet.clientWidth*(f.r.x+f.r.w/2)-area.clientWidth/2,top:sheet.clientHeight*(f.r.y+f.r.h/2)-area.clientHeight/2});
 }
 const place=r=>'left:'+r.x*100+'%;top:'+r.y*100+'%;width:'+r.w*100+'%;height:'+r.h*100+'%';
 function draw(){
   const now=frames(),list=(ahead?collect(ahead.score):now).filter(f=>f.r.page===page);
   // While a step is only proposed, each frame shows its old and new number.
   const was=f=>{if(!ahead)return '';const x=f.r.x+f.r.w/2,y=f.r.y+f.r.h/2,g=now.find(g=>g.r.page===page&&x>=g.r.x&&x<=g.r.x+g.r.w&&y>=g.r.y&&y<=g.r.y+g.r.h),old=g&&label(g);return old!=null&&old!==label(f)?old+' → ':''};
   marks.innerHTML=list.map(f=>'<button type="button" data-key="'+f.key+'" class="frame-box'+(f.skip?' skip':'')+(f.fixed?'':' loose')+(f.clash?' clash':'')+(!ahead&&picked.includes(f.key)?' picked':'')+(was(f)?' moved':'')+'" style="'+place(f.r)+'" aria-pressed="'+picked.includes(f.key)+'" aria-label="'+(f.skip?'余白の枠':'第 '+label(f)+' 小節の枠')+'"><span>'+was(f)+label(f)+'</span></button>').join('')+
     (mode==='shape'&&draft?'<div class="frame-draft" style="'+place(draft)+'">'+['nw','ne','sw','se','w','e'].map(h=>'<i data-h="'+h+'"></i>').join('')+'</div>':'')+
     (mode==='add'&&draft?'<div class="frame-draft" style="'+place(draft)+'"></div>':'')+
     (mode==='cut'&&line!=null?'<div class="frame-cut" style="left:'+line*100+'%;top:'+frames()[picked[0]].r.y*100+'%;height:'+frames()[picked[0]].r.h*100+'%"></div>':'');
   sheet.classList.toggle('drawing',['cut','shape','add'].includes(mode));
   controls();
 }
 function controls(){
   const list=frames(),chosen=picked.map(k=>list[k]).filter(Boolean),f=chosen[0],loose=list.filter(g=>g.r.page===page&&!g.fixed).length;
   root.querySelector('[data-frame="undo"]').disabled=!past.length;
   root.querySelector('[data-frame="page:-1"]').disabled=page<=1;root.querySelector('[data-frame="page:1"]').disabled=page>=pages;
   const say='<p class="frame-say" role="status">'+(message||'')+'</p>';message='';
   if(panel)return foot.innerHTML=say+panel;
   if(mode==='cut')return foot.innerHTML=say+'<p>区切り線を合わせてください。原譜を押すと、そこに動きます。</p><div class="row">'+b('nudge:-1','◀','',' aria-label="左へ"')+b('nudge:1','▶','',' aria-label="右へ"')+b('cutHere','この線で分ける','prime')+b('leave','やめる')+'</div>';
   if(mode==='shape')return foot.innerHTML=say+'<p>角や左右の端を動かしてください。隣の枠の端も一緒に動きます。</p><div class="row">'+b('shapeOk','この形にする','prime')+b('leave','やめる')+'</div>';
   if(mode==='add')return foot.innerHTML=say+'<p>'+(draft?'この範囲は、どの小節ですか？':'原譜の上で、枠にする範囲を斜めになぞってください。')+'</p>'+(draft?'<div class="frame-choices">'+two('addTo:blank','抜けていた小節','空の小節を編集譜に差し込んで対応させます','prime')+two('addTo:number','すでにある小節','小節番号を指定します')+two('addTo:none','余白・編集譜にない所','編集譜とは対応させません')+'</div>':'')+'<div class="row">'+b('leave','やめる')+'</div>';
   if(!chosen.length)return foot.innerHTML=say+'<p>直す枠を押してください。続けて押すと、隣の枠も一緒に選べます。</p><div class="row">'+b('add','＋ 枠を足す')+(loose?b('confirm','このページの '+loose+' 枠を合っているとする'):'')+'</div>';
   const run=joinable(list,picked),clash=chosen.some(g=>g.clash);
   foot.innerHTML=say+'<div class="frame-target"><b>'+(chosen.length>1?chosen.length+' 枠を選択中　'+chosen.map(label).join('・'):f.skip?'余白の枠':'第 '+label(f)+' 小節の枠')+'</b>'+b('clear','選択を解除')+'</div>'+(clash?'<p class="hint">同じ小節に2つの枠があります。まとめるか、対応する小節を直してください。</p>':'')+
     (chosen.length>1?'<div class="row">'+b('merge','<b>1つにまとめる</b>','prime',run?'':' disabled')+(run?'':'<small>同じ段で隣り合う枠だけをまとめられます。</small>')+'</div>':
     '<div class="frame-one">'+(f.skip||!f.first&&f.first!==0?'':'<div class="frame-music"><small>この枠の編集譜</small>'+measureView(d,f.first)+'</div>')+'<div class="row frame-ops">'+
       b('cut','<b>分ける</b>')+b('merge:-1','<b>前とまとめる</b>','',joinable(list,[f.key-1,f.key])?'':' disabled')+b('merge:1','<b>次とまとめる</b>','',joinable(list,[f.key,f.key+1])?'':' disabled')+b('shape','端を動かす')+b('link',f.skip?'小節と対応させる':'対応する小節を変える')+(f.skip?b('remove','枠を消す','danger'):b('skip','余白として飛ばす'))+b('add','＋ 枠を足す')+'</div></div>');
 }
 const leave=()=>{mode='pick';panel=null;ahead=null;draft=null;line=null};
 const after=(r,next)=>{leave();if(r){picked=next??[];message=message||''}draw()};
 const done=(r,next)=>after(r,next);
 /** Show where the numbers go before they are moved. */
 function propose(change,next,text){
   const score=hydrate(structuredClone({...d})),before=structuredClone({measures:d.measures,notes:d.notes,bass:d.bass});
   try{change(score);finishEdit(score,before)}catch(e){leave();message=e.message;return draw()}
   const old=frames().filter(f=>f.unit!=null),after=collect(score).filter(f=>f.unit!=null),spot=f=>[f.r.page,f.r.y,f.r.x].map(v=>(+v).toFixed(4)).join();
   const known=new Map(old.map(f=>[spot(f),label(f)])),moved=after.filter(f=>known.has(spot(f))&&known.get(spot(f))!==label(f)),last=moved.at(-1),added=score.measures.length-d.measures.length;
   if(!moved.length&&added<=0){const r=step(change);if(r)message=text(r.value);return done(r,next)}
   ahead={score,commit:()=>{const r=step(change);if(r)message=text(r.value);done(r,next)}};mode='pick';line=null;
   panel='<p><b>枠の番号がこう変わります</b></p><p class="frame-moves">'+(moved.length?'<b>'+moved.length+' 枠</b>　'+moved.slice(0,5).map(f=>known.get(spot(f))+' → '+label(f)).join('、')+(moved.length>5?' … '+known.get(spot(last))+' → '+label(last):'')+(last.r.page!==page?'<br>'+last.r.page+' ページまで変わります。「›」で先のページも見られます。':'<br>変わるのはこのページだけです。'):'後ろの枠の番号は変わりません。')+(added>0?'<br>小節が足りないため、曲の末尾に空の小節を '+added+' つ足します。':'')+'</p><div class="row">'+b('goAhead','この番号で進める','prime')+b('leave','やめる')+'</div>';
   draw();
 }
 function merge(keys){
   const list=frames(),parts=keys.map(k=>list[k]).sort((a,b)=>a.key-b.key),used=[...new Set(parts.filter(f=>f.unit!=null).map(f=>f.unit))],one=[parts[0].key];
   if(used.length<2)return after(step(s=>mergeFrames(s,keys)),one);
   picked=keys;
   panel='<p><b>編集譜の小節はどうしますか？</b></p><div class="frame-choices">'+
     two('mergeMusic','編集譜の小節もまとめる','音も '+used.length+' 小節に分かれているとき。残す音を選べます','prime')+
     two('mergeOnly:page','枠だけまとめる','音は合っているとき。このページの後ろの枠を前の小節へ送ります')+
     two('mergeOnly:all','枠だけまとめ、曲の最後まで送る','後ろのページの番号もずれているとき')+'</div><div class="row">'+b('leave','やめる')+'</div>';
   draw();
 }
 const pointer=e=>{const r=canvas.getBoundingClientRect();return {x:Math.min(1,Math.max(0,(e.clientX-r.left)/r.width)),y:Math.min(1,Math.max(0,(e.clientY-r.top)/r.height))}};
 const snap=x=>{const near=lines.reduce((a,v)=>Math.abs(v-x)<Math.abs(a-x)?v:a,9),r=canvas.getBoundingClientRect();return Math.abs(near-x)*r.width<14?near:x};
 const clampLine=x=>{const r=frames()[picked[0]].r;return Math.min(r.x+r.w-.011,Math.max(r.x+.011,x))};
 sheet.onpointerdown=e=>{
   if(mode==='pick'||panel&&mode!=='cut'||!e.isPrimary)return;
   e.preventDefault();sheet.setPointerCapture(e.pointerId);
   const p=pointer(e);
   if(mode==='cut'){line=clampLine(snap(p.x));drag={kind:'line'}}
   else if(mode==='shape')drag={kind:e.target.dataset.h??'move',p,r:{...draft}};
   else{drag={kind:'new',p};draft=null}
   draw();
 };
 sheet.onpointermove=e=>{
   if(!drag||!e.isPrimary)return;
   const p=pointer(e);
   if(drag.kind==='line')line=clampLine(snap(p.x));
   else if(drag.kind==='new')draft={page,...rect(drag.p,p)};
   else{
     const r=drag.r,h=drag.kind;
     if(h==='move')draft={...r,x:Math.min(1-r.w,Math.max(0,r.x+p.x-drag.p.x)),y:Math.min(1-r.h,Math.max(0,r.y+p.y-drag.p.y))};
     else{
       const x0=h.includes('w')?p.x:r.x,x1=h.includes('e')?p.x:r.x+r.w,y0=h[0]==='n'?p.y:r.y,y1=h[0]==='s'?p.y:r.y+r.h;
       if(x1-x0>.012&&y1-y0>.012)draft={...r,x:x0,w:x1-x0,y:y0,h:y1-y0};
     }
   }
   // Only the moving part is redrawn, so the captured element stays in place.
   const el=marks.querySelector(drag.kind==='line'?'.frame-cut':'.frame-draft');
   if(!el)return draw();
   if(drag.kind==='line')el.style.left=line*100+'%';else el.style.cssText=place(draft);
 };
 sheet.onpointerup=sheet.onpointercancel=()=>{
   if(!drag)return;
   if(drag.kind==='new'&&(!draft||!valid(draft))){draft=null;message='もう少し大きくなぞってください。'}
   drag=null;draw();
 };
 const ask=(text,now)=>{const v=prompt(text,now);if(v==null)return null;const i=Number(v)-1;if(!Number.isInteger(i)||i<0||i>=d.measures.length){message='1〜'+d.measures.length+' の番号を入れてください。';draw();return null}return i};
 root.onclick=e=>{
   const box=e.target.closest('[data-key]');
   if(box&&mode==='pick'&&!panel){
     const k=+box.dataset.key,list=frames();
     if(picked.includes(k))picked=picked.filter(n=>n!==k);
     else picked=joinable(list,[...picked,k])?[...picked,k]:[k];
     return draw();
   }
   const t=e.target.closest('[data-frame]');if(!t)return;
   const [op,v]=t.dataset.frame.split(':'),list=frames(),f=list[picked[0]];
   const fold=()=>draw();
   switch(op){
   case 'page':{const look=ahead,keep=panel;page=Math.min(pages,Math.max(1,page+Number(v)));if(!look)picked=[];leave();ahead=look;if(look)panel=keep;return show().catch(()=>{})}
   case 'goAhead':return ahead?.commit();
   case 'zoom':{const mid=[(area.scrollLeft+area.clientWidth/2)/sheet.clientWidth,(area.scrollTop+area.clientHeight/2)/sheet.clientHeight];zoom=+v?Math.min(8,Math.max(1,zoom*(v>0?1.35:1/1.35))):1;size();return area.scrollTo(mid[0]*sheet.clientWidth-area.clientWidth/2,mid[1]*sheet.clientHeight-area.clientHeight/2)}
   case 'undo':{const old=past.pop();if(old){Object.assign(d,old);if(old.skips===undefined)delete d.skips}picked=[];leave();return fold()}
   case 'clear':picked=[];return fold();
   case 'leave':leave();return fold();
   case 'confirm':return after(step(s=>confirmPage(s,page)));
   case 'cut':{
     mode='cut';lines=[];
     try{
       const image=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
       lines=barLines(image,f.r);
       // The staff of a frame drawn by hand is only a guess. Measure the page then.
       if(!lines.length)lines=detect(image,page).filter(r=>r.staffTop+2*r.staffSpace>f.r.y&&r.staffTop+2*r.staffSpace<f.r.y+f.r.h&&r.x>f.r.x+.02&&r.x<f.r.x+f.r.w-.02).map(r=>r.x);
     }catch{/* a very large page: the line is set by hand */}
     const centre=f.r.x+f.r.w/2;line=lines.length?lines.reduce((a,x)=>Math.abs(x-centre)<Math.abs(a-centre)?x:a):centre;
     message=lines.length?'小節線らしい縦線に合わせました。':'';return fold();
   }
   case 'nudge':line=clampLine(line+v*Math.max(.001,f.r.w*.012));return fold();
   case 'cutHere':{
     if(f.skip)return after(step(s=>splitFrame(s,f.key,line)),[f.key]);
     panel='<p><b>編集譜の小節はどうしますか？</b></p><div class="frame-choices">'+
       (f.last>f.first?'':two('cutMusic','編集譜の小節も分ける','1小節に2小節分がまとまっているとき。足りない分は休符で埋めます','prime'))+
       two('cutOnly','枠だけ分ける','音は合っているとき。後ろの枠の番号を1つずつ送ります',f.last>f.first?'prime':'')+'</div><div class="row">'+b('leave','やめる')+'</div>';
     return fold();
   }
   case 'cutOnly':{const x=line,k=f.key;return propose(s=>splitFrame(s,k,x),[k,k+1],v=>v.lost?'枠を分けました。足りない '+v.lost+' 小節を末尾に足しました。':'枠を分け、後ろの番号を送りました。')}
   case 'cutMusic':{
     const x=line,r=step(s=>splitFrame(s,f.key,x,{music:true}));
     if(r)message='枠と編集譜を分けました。音の分かれ目は、保存したあと「小節の区切り」から直せます。';
     return after(r,[f.key,f.key+1]);
   }
   case 'merge':{const keys=v?[f.key,f.key+Number(v)]:picked;return joinable(list,keys)?merge(keys):undefined}
   case 'mergeOnly':{const keys=[...picked];return propose(s=>mergeFrames(s,keys,{scope:v}),[Math.min(...keys)],()=>'枠をまとめ、後ろの番号を送りました。')}
   case 'mergeMusic':{
     const keys=[...picked],parts=keys.map(k=>list[k]).filter(g=>g.unit!=null);
     const a=Math.min(...parts.map(g=>g.first)),z=Math.max(...parts.map(g=>g.last));
     sub.hidden=false;
     const close=()=>{sub.hidden=true;sub.replaceChildren()};
     return joinPanel(sub,{c:d,first:a,last:z,reader,cancel:close,apply:(join,keep)=>{
       const r=step(s=>mergeFrames(s,keys,{music:true,keep}));close();
       if(r)message='枠と編集譜をまとめました。';after(r,[Math.min(...keys)]);
     }});
   }
   case 'skip':
     panel='<p><b>この枠は編集譜にない部分ですか？</b></p><div class="frame-choices">'+
       two('skipDo:shift','余白だった','枠を対応から外し、このページの後ろの枠を1つ前の小節へ送ります','prime')+
       two('skipDo:music','編集譜の小節も消す','余白を1小節として読んでしまっているとき')+
       two('skipDo:only','この枠だけ外す','後ろの枠の番号は合っているとき')+'</div><div class="row">'+b('leave','やめる')+'</div>';
     return fold();
   case 'skipDo':{const k=f.key;return propose(s=>skipFrame(s,k,v),[k],()=>v==='music'?'枠と編集譜の小節を外しました。':'余白として外しました。')}
   case 'remove':return after(step(s=>deleteFrame(s,f.key)));
   case 'link':{
     const i=ask('この枠は第何小節ですか（1〜'+d.measures.length+'）',String((f.first??at)+1));if(i==null)return;
     const more=list.some(g=>g.key>f.key&&g.r.page===page&&g.unit!=null)&&confirm('このページの後ろの枠も、続きの番号にしますか？');
     const k=f.key;return propose(s=>linkFrame(s,k,i,more),[k],v=>v?'小節が足りず、'+v+' 枠の対応を外しました。':'対応する小節を直しました。');
   }
   case 'shape':mode='shape';draft={...f.r};return fold();
   case 'shapeOk':{const next=draft;return after(step(s=>shapeFrame(s,f.key,next)),[f.key])}
   case 'add':picked=[];mode='add';draft=null;return fold();
   case 'addTo':{
     const box={...draft,page,pageRatio:canvas.width/canvas.height};let to=v==='blank'?'blank':null;
     if(v==='number'){to=ask('この枠は第何小節ですか（1〜'+d.measures.length+'）','');if(to==null)return}
     const r=step(s=>addFrame(s,box,to));if(r&&v==='blank')message='空の小節を差し込みました。音は保存したあとに入力できます。';
     return after(r);
   }
   case 'save':{
     if(!past.length)return dlg.close();
     const f=list[picked[0]];
     dlg.dataset.saved='1';
     return save(d,f?.first);
   }
   }
 };
 root.onkeydown=e=>{
   if(mode==='cut'&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();line=clampLine(line+(e.key==='ArrowLeft'?-1:1)*.001);draw()}
   if(mode==='pick'&&!panel&&(e.ctrlKey||e.metaKey)&&e.key==='z'){e.preventDefault();root.querySelector('[data-frame="undo"]').click()}
 };
 delete dlg.dataset.saved;
 // Leaving with changes asks once. The page's own close button runs first.
 const guard=e=>{
   const out=e.type==='cancel'||e.target.closest?.('[data-do="close"],[data-do="goBack"]');
   if(!out||!root.isConnected||!past.length||dlg.dataset.saved)return;
   if(!confirm('枠の変更を保存せずに閉じますか？')){e.preventDefault();e.stopPropagation()}
   else past=[];
 };
 dlg.addEventListener('click',guard,true);dlg.addEventListener('cancel',guard);
 dlg.addEventListener('close',()=>{dlg.removeEventListener('click',guard,true);dlg.removeEventListener('cancel',guard)},{once:true});
 show().catch(()=>notice('ページを表示できません'));
}
