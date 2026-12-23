import {labels,indexedRoute,validEnding,validSigns} from './route.mjs';
import {esc} from './score.mjs';

export function editRoute({c,at,dialog,edit,dlg,preset,mode}){
 const m=c.measures[at],field=(key,label,value,attrs='')=>'<label class="field">'+label+'<input name="'+key+'" '+attrs+' value="'+esc(value??'')+'"></label>';
 dialog('第'+(at+1)+'小節　反復・ジャンプ','<form id="editRoute"><label><input type="checkbox" name="begin" '+(m.repeatStart?'checked':'')+'> 反復開始</label>'+
 field('times','反復終了　初回を含む合計回数（空欄で解除）',m.repeatEnd||'','type="number" min="2" max="10000"')+
 '<label class="field">D.C.・D.S. で戻った後の反復<select name="replay"><option value="">演奏順の設定に従う</option><option value="yes">反復する</option><option value="no">反復しない</option></select></label>'+
 '<div class="fields">'+field('endingStart','番括弧の始点',m.endingStart)+field('endingStop','終点',m.endingStop)+'</div><p>共通の番括弧は 1,3 のように両端に入力します。</p>'+
 '<label><input type="checkbox" name="open" '+(m.endingType==='discontinue'?'checked':'')+'> 終端を開く</label>'+
 '<h3>標識と移動先</h3><p>D.S. と Segno、To Coda と Coda に対応する同じ番号を入力します。D.C. と Fine は yes を入力します。</p><div class="fields">'+
 Object.entries(labels).map(([k,label])=>field(k,label,m.signs?.[k],'maxlength="64"')).join('')+
 '</div><label class="field">戻った後の移動<select name="mode"><option value="">標識に従う</option><option value="plain">最後まで</option><option value="fine">Fine で終止</option><option value="coda">To Coda から飛ぶ</option></select></label><label><input type="checkbox" name="next"> 次の小節から新しい反復を開始</label><p role="alert"></p><button class="prime">適用</button></form>');
 const form=dlg.querySelector('form');
 const inputs=form.elements;
 inputs.replay.value=m.repeatAfterJump==null?'':m.repeatAfterJump?'yes':'no';
 inputs.mode.value=mode&&['dacapo','dalsegno'].includes(preset)?mode:m.jumpMode??'';
 if(Object.hasOwn(labels,preset)){
   inputs[preset].value||=['fine','dacapo'].includes(preset)?'yes':'1';
   inputs[preset].focus();
 }
 if(preset==='begin')inputs.begin.checked=true;
 if(preset==='end'||preset==='both')inputs.times.value||='2';
 if(preset==='both')inputs.next.checked=true;
 if(preset==='ending'){
   inputs.endingStart.value=inputs.endingStop.value=mode[0];
   inputs.open.checked=mode.endsWith('open');
 }
 form.onsubmit=e=>{
   e.preventDefault();
   const data=new FormData(form),signs={};
   for(const k of Object.keys(labels))if(data.get(k).trim())signs[k]=data.get(k).trim();
   const ending=['endingStart','endingStop'].map(k=>data.get(k).replace(/\s/g,''));
   if(!validSigns(signs)||ending.some(s=>s&&!validEnding(s)))return form.querySelector('p[role]').textContent='番括弧の番号と標識の英数字を確認してください';
   const jumpMode=data.get('mode');
   const warn=msg=>form.querySelector('p[role]').textContent=msg;
   if(data.get('replay')&&(!Number(data.get('times'))||ending.some(Boolean)))return warn('戻った後の反復は番括弧のない反復終了に指定してください');
   if(signs.dacapo&&signs.dacapo!=='yes')return warn('D.C. には yes と入力してください');
   if(data.has('next')&&!c.measures[at+1])return warn('次の小節がありません');
   if(signs.dacapo&&signs.dalsegno||jumpMode&&!signs.dacapo&&!signs.dalsegno)return warn('D.C. または D.S. を一つ指定してください');
   dlg.close();edit(()=>{
     if(data.has('next'))Object.assign(c.measures[at+1],{repeatStart:true,routeEdited:true});
     if(data.get('replay'))m.repeatAfterJump=data.get('replay')==='yes';else delete m.repeatAfterJump;
     if(jumpMode)m.jumpMode=jumpMode;else delete m.jumpMode;
     m.routeEdited=true;m.repeatStart=data.has('begin');m.repeatEnd=Number(data.get('times'));
     for(const k of ['signs','endingStart','endingStop','endingType'])delete m[k];
     if(Object.keys(signs).length)m.signs=signs;
     if(ending[0])m.endingStart=ending[0];
     if(ending[1]){m.endingStop=ending[1];m.endingType=data.has('open')?'discontinue':'stop'}
   });
 };
}
const windowSize=32;
export function visitRow(rows,offset){
 let lo=0,hi=rows.length;
 while(lo+1<hi){
   const mid=Math.floor((lo+hi)/2);
   if(rows.at(mid).offset<=offset)lo=mid;else hi=mid;
 }
 return lo;
}
export function routePanel(c,u){
 return '<aside tabindex="-1" class="palette route-panel"><div class="route-heading"><div class="row between"><strong>演奏順</strong><button type="button" data-follow>追従中</button><button data-do="route">閉じる</button></div><div class="route-place"></div></div><details class="route-edit"><summary>反復の設定・記号の追加</summary><div class="row"><button data-do="routeEdit">この小節の反復・ジャンプ</button></div><div class="row"><button data-do="expand">'+(u.expand?'譜面通り':'反復省略')+'</button><button data-do="jumpRepeat">戻った後も反復（未指定の箇所） '+(u.afterJump?'あり':'なし')+'</button></div><div class="row">選択小節から '+[1,2,4].map(n=>'<button data-do="pattern:'+n+'">'+n+'小節反復</button>').join('')+'</div><div class="row">選択音から <button data-do="beatPattern:1">1拍反復</button><button data-do="beatPattern:2">2拍反復</button></div><div class="row"><button data-do="figureRepeat">選択音型を直後に反復</button><button data-do="figureRepeat:all">全声部まとめて反復</button></div><small>拍・音型は選択中の声部だけに適用します。「全声部まとめて」は同じ時間範囲の全声部を写します。音型は範囲選択し、直後に同じ長さの休符を用意します。反復先の先頭で再操作すると記号を外します。</small><div class="row"><button data-do="words:simile">simile（同じ奏法で）</button></div><small>音を写さず、直前のスタッカートやアクセントなどを続けます。</small><small>小節反復は空の小節に直前の音型を写します。再操作で省略を解除し、音符を残します。</small></details><div class="route-list"></div></aside>';
}
export function wireRoute(page,c,u,play){
 const panel=page.querySelector('.route-panel');
 if(!panel)return;
 const list=panel.querySelector('.route-list'),button=panel.querySelector('[data-follow]');
 let visits,rows;
 try{
   visits=indexedRoute(c.measures,{skip:!u.expand,afterJump:u.afterJump});
   rows=visits.rows;
 }catch(e){
   list.setAttribute('role','alert');list.textContent=e.message;button.disabled=true;return;
 }
 // Bound retained state by physical measures, even for millions of visits.
 const identity=JSON.stringify([c.id,!!u.expand,!!u.afterJump,c.measures.map(m=>[
   m.id,m.repeatStart,m.repeatEnd,m.repeatAfterJump,m.endingStart,m.endingStop,m.endingType,m.signs,m.jumpMode])]);
 const storage='kanade-route-selection';
 if(u.routeView?.identity!==identity){
   u.routeGroup=0;u.routePaused=false;
   u.routeView={identity};
   try{
     const saved=JSON.parse(sessionStorage.getItem(storage));
     if(c.id&&saved?.identity===identity&&Number.isSafeInteger(saved.offset)&&saved.offset>=0&&saved.offset<visits.length){
       u.routeView.offset=saved.offset;
       u.routeGroup=Math.floor(visitRow(rows,saved.offset)/windowSize);
       u.routePaused=true;
       if(Number.isSafeInteger(saved.n)&&saved.n>0&&visits.occurrence(visits.at(saved.offset).index,saved.n)===saved.offset)u.routeView.n=saved.n;
     }
   }catch{}
 }
 const state=u.routeView;
 const remember=(offset,n)=>{
   state.offset=offset;state.n=n;state.scrolled=false;
   try{if(c.id)sessionStorage.setItem(storage,JSON.stringify({identity,offset,n}))}catch{}
 };
 const syncRow=(row,offset)=>{
   const [measure,pass]=row.querySelectorAll('input'),delta=offset-Number(row.dataset.offset),width=Number(row.dataset.width);
   measure.value=Number(measure.min)+delta%width;
   if(pass)pass.value=1+Math.floor(delta/width);
 };
 let programTop=0;
 const scrollTo=y=>{panel.scrollTop=y;programTop=state.top=panel.scrollTop};
 const reveal=row=>{
   const rect=row.getBoundingClientRect(),top=panel.querySelector('.route-heading').getBoundingClientRect().bottom;
   const bottom=panel.getBoundingClientRect().bottom-1;
   if(rect.height>bottom-top){
     const target=row.querySelector('button').getBoundingClientRect();
     if(target.top<top||target.bottom>bottom)scrollTo(panel.scrollTop+target.bottom-bottom);
   }else if(rect.top<top||rect.bottom>bottom)scrollTo(panel.scrollTop+rect.top-top);
 };
 const pageCount=Math.ceil(rows.length/windowSize);
 if(pageCount>1){
   const seek=document.createElement('form');
   seek.className='route-seek';
   seek.innerHTML='<strong>小節と通過回数で移動</strong><div class="row"><label>第 <input type="number" min="1" max="'+c.measures.length+'" required value="1" aria-label="検索小節"> 小節</label><label><input type="number" min="1" required value="1" aria-label="通過回数"> 回目</label><button>表示</button></div><small>小節は通し番号で指定し、ジャンプ後も含めて曲頭から数えます。</small><output role="status"></output>';
   list.before(seek);
   if(state.n){
     const [bar,n]=seek.querySelectorAll('input');
     bar.value=visits.at(state.offset).index+1;n.value=state.n;
   }
   seek.onsubmit=e=>{
     e.preventDefault();
     const [bar,n]=[...seek.querySelectorAll('input')].map(i=>Number(i.value));
     const offset=Number.isSafeInteger(n)?visits.occurrence(bar-1,n):-1;
     const status=seek.querySelector('output');
     if(offset<0){status.textContent='指定した通過回はありません';return}
     pause();remember(offset,n);
     const i=visitRow(rows,offset),r=rows.at(i);
     show(Math.floor(i/windowSize));
     const row=list.querySelector('[data-offset="'+r.offset+'"]');
     syncRow(row,offset);
     status.textContent='第'+bar+'小節の'+n+'回目を選択しました';
     row.querySelector('button').focus({preventScroll:true});
     reveal(row);
   };
 }
 let group=-1,current=-1,label='';
 const show=g=>{
   const hadFocus=list.contains(document.activeElement);
   group=u.routeGroup=Math.max(0,Math.min(g,pageCount-1));
   const first=group*windowSize;
   const nav=pageCount>1?'<div class="row"><button data-shift="-1" '+(group?'':'disabled')+'>前へ</button>'+ (group+1)+' / '+pageCount+'<button data-shift="1" '+(group+1===pageCount?'disabled':'')+'>次へ</button></div>':'';
   list.innerHTML=nav+rows.slice(first,first+windowSize).map((r,step)=>{
     const printed=i=>esc(c.measures[i].number??i+1);
     const range=r.index===r.end?printed(r.index):printed(r.index)+'–'+printed(r.end);
     const exit=visits.at(r.offset+r.times*(r.end-r.index+1));
     return '<form class="visit" data-step="'+(first+step+1)+'" data-offset="'+r.offset+'" data-width="'+(r.end-r.index+1)+'"><strong>'+range+
       (r.times>1?'　反復 × '+r.times:r.jumped?'　ジャンプ後':r.count>1?'　'+r.pass+'回目':'')+'</strong>'+
       '<small>'+(exit?' → 第'+printed(exit.index)+'小節':' 終止')+'</small><div class="row"><label>通し番号 <input aria-label="開始小節" type="number" required min="'+(r.index+1)+'" max="'+(r.end+1)+'" value="'+(r.index+1)+'"></label>'+
       (r.times>1?'<label>回 <input aria-label="開始回" type="number" required value="1" min="1" max="'+r.times+'"></label>':'')+
       '<button>ここから再生</button></div></form>';
   }).join('')+nav;
   if(hadFocus)panel.focus({preventScroll:true});
   for(const form of list.querySelectorAll('.visit')){
     const [bar,pass]=form.querySelectorAll('input');
     const offset=()=>+form.dataset.offset+(+(pass?.value||1)-1)*Number(form.dataset.width)+Number(bar.value)-Number(bar.min);
     if(state.offset!=null&&rows.at(visitRow(rows,state.offset)).offset===Number(form.dataset.offset))syncRow(form,state.offset);
     form.oninput=()=>{pause();if(form.checkValidity())remember(offset())};
     form.onsubmit=e=>{
       e.preventDefault();
       const start=offset();
       remember(start,state.offset===start?state.n:undefined);
       u.routePaused=false;button.textContent='追従中';play(start);
     };
   }
   for(const move of list.querySelectorAll('[data-shift]'))move.onclick=()=>{
     pause();show(group+Number(move.dataset.shift));panel.focus({preventScroll:true});scrollTo(list.offsetTop-panel.offsetTop-panel.querySelector('.route-heading').offsetHeight);
   };
 };
 const pause=()=>{u.routePaused=true;button.textContent='追従再開'};
 const track=(offset,value)=>{
   current=offset;label=value;
   panel.querySelector('.route-place').textContent=label;
   const i=visitRow(rows,offset),g=Math.floor(i/windowSize);
   if(!u.routePaused&&g!==group)show(g);
   const row=list.querySelector('[data-offset="'+rows.at(i).offset+'"]');
   for(const item of list.querySelectorAll('[aria-current]'))item.removeAttribute('aria-current');
   if(!row)return;
   row.setAttribute('aria-current','step');
   if(u.routePaused)return;
   syncRow(row,offset);reveal(row);programTop=state.top=panel.scrollTop;
 };
 panel.track=track;
 show(u.routeGroup||0);
 scrollTo(state.top||0);
 if(u.routePaused){
   pause();
   const selected=state.offset!=null&&list.querySelector('[data-offset="'+rows.at(visitRow(rows,state.offset)).offset+'"]');
   if(selected&&!state.scrolled)reveal(selected);
 }
 panel.addEventListener('scroll',()=>{
   if(!panel.isConnected||Math.abs(panel.scrollTop-programTop)<1)return;
   state.top=programTop=panel.scrollTop;state.scrolled=true;pause();
 },{passive:true});
 for(const event of ['wheel','touchmove'])panel.addEventListener(event,pause,{passive:true});
 panel.addEventListener('focusin',e=>{if(e.target.matches('input'))pause()});
 button.onclick=()=>{
   if(!u.routePaused)return pause();
   u.routePaused=false;button.textContent='追従中';
   state.scrolled=false;
   if(current>=0)track(current,label);
 };
}
