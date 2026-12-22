import {labels,itinerary,sections,validEnding,validSigns} from './route.mjs';
import {esc} from './score.mjs';

export function editRoute({c,at,dialog,edit,dlg,preset,mode}){
 const m=c.measures[at],field=(key,label,value,attrs='')=>'<label class="field">'+label+'<input name="'+key+'" '+attrs+' value="'+esc(value??'')+'"></label>';
 dialog('第'+(at+1)+'小節　反復・ジャンプ','<form id="editRoute"><label><input type="checkbox" name="begin" '+(m.repeatStart?'checked':'')+'> 反復開始</label>'+
 field('times','反復終了　初回を含む合計回数（空欄で解除）',m.repeatEnd||'','type="number" min="2" max="10000"')+
 '<div class="fields">'+field('endingStart','番括弧の始点',m.endingStart)+field('endingStop','終点',m.endingStop)+'</div><p>共通の番括弧は 1,3 のように両端に入力します。</p>'+
 '<label><input type="checkbox" name="open" '+(m.endingType==='discontinue'?'checked':'')+'> 終端を開く</label>'+
 '<h3>標識と移動先</h3><p>D.S. と Segno、To Coda と Coda に対応する同じ番号を入力します。D.C. と Fine は yes を入力します。</p><div class="fields">'+
 Object.entries(labels).map(([k,label])=>field(k,label,m.signs?.[k],'maxlength="64"')).join('')+
 '</div><label class="field">戻った後の移動<select name="mode"><option value="">標識に従う</option><option value="plain">最後まで</option><option value="fine">Fine で終止</option><option value="coda">To Coda から飛ぶ</option></select></label><label><input type="checkbox" name="next"> 次の小節から新しい反復を開始</label><p role="alert"></p><button class="prime">適用</button></form>');
 const form=dlg.querySelector('form');
 const inputs=form.elements;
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
   if(data.has('next')&&!c.measures[at+1])return warn('次の小節がありません');
   if(signs.dacapo&&signs.dalsegno||jumpMode&&!signs.dacapo&&!signs.dalsegno)return warn('D.C. または D.S. を一つ指定してください');
   dlg.close();edit(()=>{
     if(data.has('next'))Object.assign(c.measures[at+1],{repeatStart:true,routeEdited:true});
     if(jumpMode)m.jumpMode=jumpMode;else delete m.jumpMode;
     m.routeEdited=true;m.repeatStart=data.has('begin');m.repeatEnd=Number(data.get('times'));
     for(const k of ['signs','endingStart','endingStop','endingType'])delete m[k];
     if(Object.keys(signs).length)m.signs=signs;
     if(ending[0])m.endingStart=ending[0];
     if(ending[1]){m.endingStop=ending[1];m.endingType=data.has('open')?'discontinue':'stop'}
   });
 };
}
export function routePanel(c,u){
 let body;
 try{
   const visits=itinerary(c.measures,{skip:!u.expand,afterJump:u.afterJump});
   body=sections(visits).map(r=>{
     const range=r.index===r.end?String(r.index+1):(r.index+1)+'–'+(r.end+1);
     const exit=visits[r.offset+r.times*(r.end-r.index+1)];
     return '<form class="visit" data-offset="'+r.offset+'" data-width="'+(r.end-r.index+1)+'"><strong>'+range+
       (r.times>1?'　反復 × '+r.times:r.jumped?'　ジャンプ後':r.count>1?'　'+r.pass+'回目':'')+'</strong>'+
       '<small>'+(exit?' → 第'+(exit.index+1)+'小節':' 終止')+'</small><div class="row"><label>小節 <input aria-label="開始小節" type="number" required min="'+(r.index+1)+'" max="'+(r.end+1)+'" value="'+(r.index+1)+'"></label>'+
       (r.times>1?'<label>回 <input aria-label="開始回" type="number" required value="1" min="1" max="'+r.times+'"></label>':'')+
       '<button>ここから再生</button></div></form>';
   }).join('');
 }catch(e){body='<p role="alert">'+esc(e.message)+'</p>'}
 return '<aside class="palette route-panel"><div class="row between"><strong>演奏順</strong><button data-do="route">閉じる</button></div><div class="row"><button data-do="expand">'+(u.expand?'譜面通り':'反復省略')+'</button><button data-do="jumpRepeat">戻った後も反復 '+(u.afterJump?'あり':'なし')+'</button></div><div class="row">選択小節から '+[1,2,4].map(n=>'<button data-do="pattern:'+n+'">'+n+'小節反復</button>').join('')+'</div><div class="row">選択音から <button data-do="beatPattern:1">1拍反復</button><button data-do="beatPattern:2">2拍反復</button></div><small>空の小節に直前の音型を写します。再操作で省略を解除し、音符を残します。</small>'+body+'</aside>';
}
