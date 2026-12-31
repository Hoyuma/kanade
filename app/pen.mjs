// ペンの操作。ボタン、後ろの消しゴム、手のひらの扱いを、どの譜面でも同じにする。
// Pens of Xiaomi send the keys PageUp and PageDown for their buttons; others report
// the button together with the stroke. Which one a pen does shows only on the device,
// so the settings have a place to try it.
const key='kanade-pen',store={side:['erase','marker','none'],down:0,up:0};
export const penActs={erase:'ペン ⇔ 消しゴム',marker:'ペン ⇔ 蛍光',color:'次の色',text:'文字',undo:'取り消す',ink:'書き込みを始める・終える',next:'次のページ',prev:'前のページ',none:'何もしない'};
export const sideActs={erase:'押している間は消しゴム',marker:'押している間は蛍光',none:'何もしない'};
const first={down:'erase',up:'undo',side:'erase',palm:true,seen:false};
let prefs={...first};
try{const v=JSON.parse(localStorage.getItem(key));if(v){for(const k of ['down','up'])if(Object.hasOwn(penActs,v[k]))prefs[k]=v[k];if(store.side.includes(v.side))prefs.side=v.side;for(const k of ['palm','seen'])if(typeof v[k]==='boolean')prefs[k]=v[k]}}catch{}
const save=()=>{try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}};
export const penPrefs=()=>({...prefs});
export function setPen(k,v){prefs={...prefs,[k]:v};save()}
let near=-1e9,kind='mouse',spot={x:0,y:0},told=()=>{};
/** The last thing that touched the page: a click that follows does not always say it. */
export const lastPointer=()=>kind,lastSpot=()=>spot;
/** A pen was over the page a moment ago, so a page key may well be its button. */
export const penNear=()=>performance.now()-near<20000;
/** With a pen in use the finger moves the page and the hand may rest on it. */
export const fingerMoves=()=>prefs.seen&&prefs.palm;
/** What a stroke does whatever tool is chosen: erase, marker, or null. */
export function strokeAs(e){
 if(e.pointerType!=='pen')return null;if(e.buttons&32||e.button===5)return 'erase';
 return (e.buttons&2||e.button===2)&&prefs.side!=='none'?prefs.side:null;
}
/** Down with the tip, the eraser or the side button. */
export const inkDown=e=>e.isPrimary&&(e.button===0||e.pointerType==='pen'&&(e.button===2||e.button===5));
/** Every point of a move, also those between two pictures. A press has none of them, only itself. */
export const trail=e=>{const l=e.getCoalescedEvents?.();return l?.length?l:[e]};
const screens=[];
/** screen: {active(), writing(), act(name)}. The last one that is active is asked. */
export const onPenKey=screen=>screens.push(screen);
if(typeof window!=='undefined'&&typeof window.addEventListener==='function'){
 for(const type of ['pointerdown','pointermove'])window.addEventListener(type,e=>{
   if(type==='pointerdown'){kind=e.pointerType;spot={x:e.clientX,y:e.clientY}}if(e.pointerType!=='pen')return;near=performance.now();if(!prefs.seen){prefs.seen=true;save()}
   if(type==='pointerdown'||e.buttons)told(e.buttons&32||e.button===5?'eraser':e.buttons&2||e.button===2?'side':'tip');
 },{capture:true,passive:true});
 window.addEventListener('keydown',e=>{
   const which={PageDown:'down',PageUp:'up'}[e.key];if(!which||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey)return;
   const take=()=>{e.preventDefault();e.stopImmediatePropagation()};
   if(box?.open){take();if(!e.repeat)told(which);return}
   if(e.target.closest?.('textarea,input:not([type=range]),dialog'))return;
   const screen=screens.findLast(s=>s.active());if(!screen||!prefs.seen)return;const act=prefs[which],writing=screen.writing();
   // Without a pen at hand these are the keys of a keyboard or a page pedal.
   if(!writing&&!penNear()||act==='next'||act==='prev'){if(act==='next'||act==='prev'){if(!writing&&!penNear())return;take();if(!e.repeat)screen.act(act)}return}
   take();if(e.repeat||act==='none')return;
   // Not writing yet: the button takes the pen out.
   screen.act(writing?act:'ink');
 },true);
}
// ---- Settings, in a window of their own because three screens open them.
let box=null;
const names={down:'ボタン1（PageDown）',up:'ボタン2（PageUp）',side:'側面のボタン',eraser:'後ろの消しゴム',tip:'ペン先'};
export function openPen(done=()=>{}){
 box?.remove();const pick=(k,list)=>'<select data-pen="'+k+'">'+Object.entries(list).map(([v,t])=>'<option value="'+v+'"'+(prefs[k]===v?' selected':'')+'>'+t+'</option>').join('')+'</select>';
 box=document.createElement('dialog');box.className='tab-box pen-box';box.setAttribute('aria-label','ペンの設定');
 box.innerHTML='<div class="tab-head"><b>ペンの設定</b><button type="button" data-x aria-label="閉じる">×</button></div><div class="pen-try" role="status"><b>ここで試す</b><span>ペンのボタンを押すか、この枠に書いてください。届いた操作が出ます。</span></div>'+
   '<label data-row="down"><span>ボタン1<small>Xiaomi のペンの片方</small></span>'+pick('down',penActs)+'</label><label data-row="up"><span>ボタン2<small>Xiaomi のペンのもう片方</small></span>'+pick('up',penActs)+'</label><label data-row="side"><span>押しながら書く<small>側面のボタンの情報を送るペン</small></span>'+pick('side',sideActs)+'</label>'+
   '<label class="check"><input type="checkbox" data-pen="palm"'+(prefs.palm?' checked':'')+'><span>書くのはペンだけ<small>指と手のひらでは書かず、指で紙面を送る</small></span></label><p>書き込みを出していないときは、ペンを画面に近づけてボタンを押すと、書き込みが始まります。後ろの消しゴムのあるペンは、いつでも消せます。</p>';
 box.addEventListener('change',e=>{const k=e.target.dataset.pen;if(k)setPen(k,k==='palm'?e.target.checked:e.target.value)});
 box.addEventListener('click',e=>{if(e.target===box||e.target.closest('[data-x]'))box.close()});box.addEventListener('contextmenu',e=>e.preventDefault());
 told=what=>{if(!box?.open)return;const t=box.querySelector('.pen-try');t.classList.add('got');t.querySelector('span').textContent=names[what]+'が届きました'+({down:1,up:1,side:1}[what]?'　→　'+({...penActs,...sideActs}[prefs[what]]):what==='eraser'?'　→　消しゴム':'');for(const l of box.querySelectorAll('[data-row]'))l.classList.toggle('on',l.dataset.row===what)};
 box.addEventListener('close',()=>{told=()=>{};box?.remove();box=null;done()});document.body.append(box);box.showModal();
}
