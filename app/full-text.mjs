// 「…」で省いた文字の全文。省かれているときだけ出す。棚・一覧・タグで共通。
// PC はカーソルを置くかキーボードで選ぶと、スマホは長押しで出る。押す動き（曲を開く・絞り込む）は変えない。
const kinds='.piece-text b,.piece-text small,.r-title b,.r-title small,.r-who,.r-band span,.r-ver,.tagline .tags>span,.tagchip>span,.link,.cover b,.cover span,.album .hint,.about-cand b,.dialog-head h2,.sync-song b,.sync-song small';
const zone='.album,.tagbar,.tagsheet,.about-cand,.dialog-head,.sync-song';
export const cut=el=>el.offsetWidth>0&&(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+2)&&getComputedStyle(el).overflow!=='visible';
/** What is cut short at or in this place, as whole texts. */
function whole(from,point){
 const one=from.closest?.(kinds);if(one&&cut(one))return [one.textContent.trim()];
 // Pressed beside the words, or chosen with the keys: everything that is cut in that button.
 const box=point?from.closest?.('button,.r-title,.piece-text'):from;if(!box?.closest?.(zone))return [];
 return [...new Set([...box.querySelectorAll(kinds)].filter(cut).map(e=>e.textContent.trim()))];
}
let tip,timer,held=null,open=false;
function show(texts,x,y,above){
 if(!texts.length)return false;
 if(!tip){tip=document.createElement('div');tip.className='full-text';tip.setAttribute('role','tooltip');tip.popover='manual';document.body.append(tip)}
 tip.replaceChildren(...texts.map(t=>{const p=document.createElement('p');p.textContent=t;return p}));hide();tip.showPopover?.();open=true;
 // Never under the finger, never over the edge.
 const w=tip.offsetWidth,h=tip.offsetHeight,room=8,top=above?y-h-26:y+20;tip.style.left=Math.max(room,Math.min(innerWidth-w-room,x-w/2))+'px';tip.style.top=Math.max(room,Math.min(innerHeight-h-room,above&&top<room?y+34:!above&&top+h>innerHeight-room?y-h-14:top))+'px';return true;
}
export function hide(){clearTimeout(timer);if(open){open=false;try{tip.hidePopover()}catch{}}}
document.addEventListener('pointerover',e=>{
 if(e.pointerType!=='mouse')return;const el=e.target;clearTimeout(timer);if(open&&!tip.contains(el))hide();if(!el.closest?.(zone))return;
 let {clientX:x,clientY:y}=e;const move=m=>{x=m.clientX;y=m.clientY};el.addEventListener('pointermove',move);timer=setTimeout(()=>{el.removeEventListener('pointermove',move);if(el.isConnected)show(whole(el,true),x,y,false)},450);el.addEventListener('pointerleave',()=>{el.removeEventListener('pointermove',move);clearTimeout(timer)},{once:true});
});
document.addEventListener('focusin',e=>{const el=e.target;if(held?.shown)return;hide();if(!el.closest?.(zone)||!el.matches(':focus-visible')||el.matches('input,textarea,select'))return;timer=setTimeout(()=>{if(document.activeElement!==el)return;const r=el.getBoundingClientRect();show(whole(el),r.left+r.width/2,r.bottom-14,false)},350)});
document.addEventListener('focusout',()=>{if(!held?.shown)hide()});
document.addEventListener('pointerdown',e=>{
 hide();held=null;if(e.pointerType==='mouse'||!e.isPrimary)return;const {target:el,clientX:x,clientY:y}=e;if(!el.closest?.(zone))return;
 const press=held={x,y,shown:false};timer=setTimeout(()=>{if(held===press&&el.isConnected)press.shown=show(whole(el,true),x,y,true)},480);
},true);
document.addEventListener('pointermove',e=>{if(held&&!held.shown&&Math.hypot(e.clientX-held.x,e.clientY-held.y)>10){clearTimeout(timer);held=null}},true);
document.addEventListener('pointercancel',()=>{clearTimeout(timer);held=null},true);
document.addEventListener('pointerup',()=>{if(held&&!held.shown)clearTimeout(timer)},true);
// The end of a long press that showed something is not a tap.
document.addEventListener('click',e=>{if(held?.shown){held=null;e.preventDefault();e.stopImmediatePropagation()}},true);
document.addEventListener('contextmenu',e=>{if(held?.shown||held&&e.target.closest?.(zone))e.preventDefault()},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&open){hide();e.stopPropagation()}},true);
addEventListener('scroll',hide,{capture:true,passive:true});addEventListener('resize',hide);
