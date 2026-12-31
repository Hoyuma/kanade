// 「紙面」の設定と、区切りを決めるときの帯。どの譜面の画面からも開く。
// Neither covers the score: what is chosen shows on it at once.
import {mostBars,mostRows,spaces} from './sheet-plan.mjs';
import {barsStay,keepBarsOn} from './reader.mjs';
let panel=null,band=null;
const seg=(name,now,list)=>'<div class="ss-seg" role="group" aria-label="'+name+'">'+list.map(([k,t])=>'<button type="button" data-ss="'+k+'" aria-pressed="'+(k===now)+'">'+t+'</button>').join('')+'</div>';
const step=(what,n,most,unit)=>'<div class="ss-step"><button type="button" data-ss="'+what+':n:-1" aria-label="減らす"'+(n<=1?' disabled':'')+'>−</button><b>'+n+unit+'</b><button type="button" data-ss="'+what+':n:1" aria-label="増やす"'+(n>=most?' disabled':'')+'>＋</button></div>';
/** 行間. s: {now(), next(d) → the next one that shows or null, set(v)}. In the middle stands how
 *  far it is from the usual, and a press there goes back to it. */
const spaceStep=s=>{const v=s.now(),usual=v===spaces.usual,b=(d,t,name)=>'<button type="button" data-ss="space:'+d+'" aria-label="'+name+'"'+(s.next(d)==null?' disabled':'')+'>'+t+'</button>';
 return '<div class="ss-step ss-space" role="group" aria-label="行間">'+b(-1,'詰める','行間を詰める')+'<button type="button" class="ss-usual" data-ss="space:0"'+(usual?' disabled':'')+' aria-label="'+(usual?'行間は標準':'行間は標準の '+v+'%。標準に戻す')+'"><b>'+(usual?'標準':v+'%')+'</b>'+(usual?'':'<small>標準に戻す</small>')+'</button>'+b(1,'広げる','行間を広げる')+'</div>'};
const setSpace=(s,d)=>{const v=d?s.next(d):spaces.usual;if(v!=null)s.set(v)};
/** on: {plan(), flow(), note(), setPlan(plan), setFlow(flow), cut(what), space, full?()} */
export function openSheetSettings(on){
 if(panel){panel.remove();const same=panel.on===on;panel=null;if(same)return}
 const el=document.createElement('section');el.className='tab-box sheet-box';el.setAttribute('role','dialog');el.setAttribute('aria-label','紙面');el.on=on;panel=el;
 const draw=()=>{
   const p=on.plan(),flow=on.flow(),y=el.scrollTop,row=(what,title,list,unit,most)=>'<div class="ss-row"><h3>'+title+'</h3>'+seg(title,what+':how:'+p[what].how,list.map(([k,t])=>[what+':how:'+k,t]))+(p[what].how==='fixed'?step(what,p[what].n,most,unit):p[what].how==='manual'?'<button type="button" class="ss-cut" data-ss="cut:'+what+'">区切りを決める</button>':'')+'</div>';
   const other=on.other?.();
   el.innerHTML='<div class="tab-head"><b>紙面</b><button type="button" data-ss="close" aria-label="閉じる">×</button></div><div class="ss-row"><h3>送り方</h3>'+seg('送り方','flow:'+flow,[['flow:page','ページ送り'],['flow:scroll','全スクロール']])+'</div>'+(other?'<div class="ss-row"><small>'+other+'</small><button type="button" class="ss-cut" data-ss="reflow">小節で組む</button></div>':'<div class="ss-row"><h3>行間</h3>'+spaceStep(on.space)+(on.space.next(-1)==null?'<small>これ以上詰めると、音符や記号が重なります</small>':flow==='page'&&p.rows.how==='auto'?'<small>1ページの行数も、行間に合わせて変わります</small>':'')+'</div>'+row('bars','1行の小節数',[['auto','自動'],['fixed','固定'],['manual','行ごと']],'小節',mostBars)+
     (flow==='scroll'?'<div class="ss-row off"><h3>1ページの行数</h3><small>全スクロールでは使いません</small></div>':row('rows','1ページの行数',[['auto','自動'],['fixed','固定'],['manual','ページごと']],'行',mostRows)))+(on.full?.()&&document.fullscreenEnabled?'<div class="ss-row"><h3>端末の上下の帯</h3>'+seg('端末の上下の帯','bars-on:'+barsStay(),[['bars-on:false','隠す'],['bars-on:true','残す']])+'<small>「残す」にすると、ブラウザーの「全画面表示を終了するには…」は出ません</small></div>':'')+'<small class="ss-note">'+on.note()+'</small>';el.scrollTop=y;
 };
 el.addEventListener('click',e=>{
   e.stopPropagation();const op=e.target.closest('[data-ss]')?.dataset.ss;if(!op)return;const [what,k,v]=op.split(':');if(what==='close')return closeSheetSettings();
   if(what==='flow')on.setFlow(k);else if(what==='space')setSpace(on.space,+k);else if(what==='bars-on')keepBarsOn(k==='true',true);else if(what==='reflow')on.reflow();else if(what==='cut'){closeSheetSettings();return on.cut(k)}
   else{const p=structuredClone(on.plan());if(k==='how'){if(p[what].how===v)return;if(v==='manual'){closeSheetSettings();return on.cut(what)}p[what].how=v}else p[what].n=Math.max(1,Math.min(what==='bars'?mostBars:mostRows,p[what].n+ +v));on.setPlan(p)}
   draw();(el.querySelector('[data-ss="'+op+'"]:not(:disabled)')??el.querySelector('.ss-space button:not(:disabled)'))?.focus({preventScroll:true});
 });
 el.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape')closeSheetSettings()});
 draw();document.body.append(el);el.querySelector('button').focus({preventScroll:true});
}
export function closeSheetSettings(){panel?.remove();panel=null}
/** The band while lines or pages are being cut. on: {what(), set(what), again(), done(), space} */
export function cutBand(on){
 band?.remove();band=null;if(!on)return;closeSheetSettings();const what=on.what(),t=what==='rows'?'ページ':'行';
 band=document.createElement('section');band.className='cut-band';band.setAttribute('role','toolbar');band.setAttribute('aria-label','区切りを決める');
 band.innerHTML='<div class="ss-seg"><button type="button" data-cb="bars" aria-pressed="'+(what==='bars')+'">行</button><button type="button" data-cb="rows" aria-pressed="'+(what==='rows')+'">ページ</button></div><span>小節を押すと、そこから新しい<b>'+t+'</b>になります。もう一度押すと、前とつながります。</span><div class="cb-space"></div><button type="button" data-cb="again">自動の区切りに戻す</button><button type="button" class="prime" data-cb="done">終わる</button>';
 const el=band,draw=()=>{el.querySelector('.cb-space').innerHTML='<small>行間</small>'+spaceStep(on.space)};draw();
 band.addEventListener('click',e=>{e.stopPropagation();const s=e.target.closest('[data-ss]')?.dataset.ss;if(s){setSpace(on.space,+s.split(':')[1]);return draw()}const k=e.target.closest('[data-cb]')?.dataset.cb;if(k==='done')on.done();else if(k==='again')on.again();else if(k&&k!==what)on.set(k)});
 document.body.append(band);
}
