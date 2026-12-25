// Which windows are menus, and which of their buttons leave them open. A setting
// that shows its own state stays, so that the next one can be changed too. What
// moves on, opens another window or is finished in one press closes the window.
// The agreed list is in docs/DESIGN.md. near: opens beside the button it belongs to.
const device=/^(tablet|stylus|size:.+)$/;
export const menus={
 preferences:{stay:device},pref:{stay:device},syncList:{},sync:{},
 inkGroup:{near:true,stay:/^(group:.+|solo)$/},chooseCols:{near:true,stay:/^cols:/},
 pagination:{near:true},playSettings:{near:true},nextUnit:{near:true},stamps:{near:true},families:{near:true},
 pieceMenu:{stay:/^piece(Idea|Cover|CoverAsk|File):/},organize:{stay:/^folder(Put|New):/},
 trash:{stay:/^(recover|purge):/},more:{},recent:{},commands:{},checks:{}
};
export const menuOf=op=>op?menus[op.split(':')[0]]:undefined;
/** The button only changes something that the open window itself shows. */
export const stays=(from,op)=>!!menuOf(from)?.stay?.test(op);
// The two pages of the settings and their items take each other's place.
const pages=/^(preferences|pref:\d|syncList|syncList:.*|sync)$/;
export const swaps=(from,op)=>!!from&&pages.test(from)&&pages.test(op);

const marks=['data-do','data-move','id','name'];
function finder(el){
 const mark=marks.find(k=>el.getAttribute(k));
 if(!mark&&!el.value)return null;
 const test=el.localName+(mark?'['+mark+'="'+CSS.escape(el.getAttribute(mark))+'"]':'')+(el.localName==='button'&&el.value?'[value="'+CSS.escape(el.value)+'"]':'');
 return root=>root.querySelector(test);
}
const panes='.sync-scroll,.pref-columns>div,.sync-list';
/** Remember where a window was read. Call the result when it has been drawn again. */
export function holdPlace(dlg){
 const el=document.activeElement,find=dlg.contains(el)&&el!==dlg?finder(el):null;
 const all=()=>[dlg,...dlg.querySelectorAll(panes)],tops=all().map(x=>x.scrollTop),open=[...dlg.querySelectorAll('details')].map(d=>d.open);
 return ()=>{
   dlg.querySelectorAll('details').forEach((d,i)=>{if(open[i]!=null)d.open=open[i]});
   find?.(dlg)?.focus({preventScroll:true});
   all().forEach((x,i)=>{if(tops[i])x.scrollTop=tops[i]});
 };
}
/** The score is drawn anew after every press. A button reached with the keyboard keeps its focus. */
export function keepFocus(...roots){
 const el=document.activeElement;
 if(!el?.matches('button:focus-visible,input[type=range]:focus-visible')||!roots.some(r=>r.contains(el)))return()=>{};
 const find=finder(el);
 return ()=>{
   if(!find||el.isConnected||document.activeElement!==document.body)return;
   for(const root of roots){const next=find(root);if(next){next.focus({preventScroll:true});return}}
 };
}
/** Beside the button that opened it, where the score stays in sight. A narrow screen has a sheet. */
export function placeMenu(dlg,op){
 // The next window must not inherit the place of this one.
 dlg.style.left=dlg.style.top='';dlg.classList.remove('beside');
 if(!dlg.classList.contains('menu'))return;
 const from=[...document.querySelectorAll('#screen [data-do="'+CSS.escape(op)+'"]')].find(el=>el.offsetParent)?.getBoundingClientRect();
 if(innerWidth<=640||!from||from.right<0||from.left>innerWidth)return;
 dlg.classList.add('beside');
 const w=dlg.offsetWidth,h=dlg.offsetHeight,below=from.bottom+6,above=from.top-h-6;
 dlg.style.left=Math.max(8,Math.min(from.left,innerWidth-w-8))+'px';
 dlg.style.top=Math.max(8,below+h<=innerHeight-8?below:above>=8?above:innerHeight-h-8)+'px';
}
const outside=(dlg,e)=>{
 if(e.target!==dlg)return false;
 const r=dlg.getBoundingClientRect();
 return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;
};
/** A press outside closes a menu. Words that were typed in it are not thrown away. */
export function closeOutside(dlg){
 let began=false;
 dlg.addEventListener('pointerdown',e=>{began=outside(dlg,e)});
 dlg.addEventListener('click',e=>{
   if(!began||!outside(dlg,e)||!menuOf(dlg.now?.op))return;
   began=false;
   if([...dlg.querySelectorAll('textarea,input:is([type=text],[type=email],[type=password],:not([type]))')].some(f=>f.id!=='query'&&f.value!==f.defaultValue))return;
   dlg.close();
 });
}
