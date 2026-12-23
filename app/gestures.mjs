// Vertical drags change pitch; horizontal drags keep selecting a range. One
// semitone per 24 px, measured from the start so jitter cannot accumulate.
const unit=24,slack=9;
export function scoreGestures(root,{active,note,selected,label,select,move,refresh}){
 let g,swallow=false,hold,held=null;
 // Only the click of this very gesture is dropped, never a later command.
 const ignoreClick=()=>{swallow=true;setTimeout(()=>swallow=false,350)};
 const hint=()=>{
   let el=root.getElementById('signHint');
   if(!el){el=root.createElement('div');el.id='signHint';el.setAttribute('role','tooltip');el.hidden=true}
   // A modal dialog is painted above everything outside it.
   const host=root.querySelector('dialog[open]')??root.body;
   if(el.parentElement!==host)host.append(el);
   return el;
 };
 const show=(text,x,y)=>{
   const el=hint();el.textContent=text;el.hidden=false;
   el.style.left=Math.max(4,Math.min(innerWidth-el.offsetWidth-4,x-el.offsetWidth/2))+'px';
   el.style.top=(y>el.offsetHeight+12?y-el.offsetHeight-9:y+40)+'px';
 };
 const hide=()=>{const el=root.getElementById('signHint');if(el)el.hidden=true};
 const explain=el=>{const r=el.getBoundingClientRect();show(el.dataset.tip,r.left+r.width/2,r.top)};
 const cancel=()=>{if(g){g=null;root.body.classList.remove('dragging-note');hide()}};
 root.addEventListener('pointerdown',e=>{
   clearTimeout(hold);held=null;hide();swallow=false;
   const tip=e.target.closest?.('[data-tip]');
   if(tip&&e.pointerType!=='mouse')hold=setTimeout(()=>{held=tip;explain(tip)},420);
   const hit=e.target.closest?.('rect.hit[data-do^="select:"]');
   if(!hit||!e.isPrimary||e.button||!active())return;
   const [,a,b]=hit.dataset.do.split(':').map(Number),target=note(a,b);
   if(!target||target.r||target.drum!=null)return;
   // Touch must stay free to scroll until a note is already selected.
   if(e.pointerType==='touch'&&!selected(a,b))return;
   g={id:e.pointerId,a,b,x:e.clientX,y:e.clientY,delta:0,on:false,target};
 },true);
 root.addEventListener('pointermove',e=>{
   if(!g||e.pointerId!==g.id)return;
   const dx=Math.abs(e.clientX-g.x),dy=g.y-e.clientY;
   if(!g.on){
     if(Math.max(dx,Math.abs(dy))<slack)return;
     if(dx>=Math.abs(dy)){g=null;return}
     g.on=true;root.body.classList.add('dragging-note');
   }
   const delta=Math.round(Math.abs(dy)/unit)*Math.sign(dy);
   let text;
   try{text=label(g.target,delta);g.delta=delta}catch(error){text=error.message}
   show(text+'　'+(g.delta>0?'＋':'')+g.delta+' 半音',e.clientX,e.clientY-18);
 },true);
 root.addEventListener('pointerup',e=>{
   clearTimeout(hold);
   if(held){ignoreClick();held=null;setTimeout(hide,900)}
   if(!g||e.pointerId!==g.id)return;
   const done=g;cancel();
   if(!done.on)return;
   ignoreClick();e.stopPropagation();
   if(!selected(done.a,done.b))select(done.a,done.b);
   if(done.delta)move(done.delta);else refresh();
 },true);
 for(const type of ['pointercancel','blur'])addEventListener(type,()=>{clearTimeout(hold);if(held){held=null;hide()}cancel()});
 root.addEventListener('keydown',e=>{if(e.key==='Escape'&&g?.on){e.stopPropagation();cancel()}},true);
 // The click that follows a drag or a long press is not a command.
 root.addEventListener('click',e=>{if(swallow){swallow=false;e.stopPropagation();e.preventDefault()}},true);
 root.addEventListener('contextmenu',e=>{if(e.target.closest?.('[data-tip],rect.hit')&&(held||g))e.preventDefault()});
 root.addEventListener('pointerover',e=>{const el=e.target.closest?.('[data-tip]');if(el&&e.pointerType==='mouse'&&!g)explain(el)});
 root.addEventListener('pointerout',e=>{if(e.target.closest?.('[data-tip]')&&!g&&e.pointerType==='mouse')hide()});
 root.addEventListener('focusin',e=>{if(e.target.matches?.('[data-tip]:focus-visible'))explain(e.target)});
 root.addEventListener('focusout',()=>{if(!g&&!held)hide()});
}
