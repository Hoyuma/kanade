// Look at a score without opening it: one engraved page, the original page and
// the shelf thumbnail. Nothing here changes the open song or its page cache.
import {layout,system} from './system.mjs';
import {rowsFrom} from './engraving.mjs';
import {printedBars} from './multirest.mjs';
import {openDocument} from './paper.mjs';
import {esc} from './score.mjs';

export const infoFields=[['composer','作曲'],['arranger','編曲'],['publisher','出版・出典'],['tempoNote','目標テンポ・時間'],['memo','メモ']];
export const cleanInfo=values=>{
 const info=Object.fromEntries(infoFields.map(([k])=>[k,String(values[k]??'').trim().slice(0,500)]).filter(([,v])=>v));
 return Object.keys(info).length?info:undefined;
};
export const credit=x=>[x.info?.composer,x.info?.arranger&&x.info.arranger+' 編'].filter(Boolean).join('　');
const sheetOf=c=>({measures:c.measures,bars:c.bars,meters:c.meters,clefs:c.clefs});
export const untouched=c=>c.bars.every(b=>b.every(n=>n.r))&&!c.measures.some(m=>m.layers);

function plan(c,cols){
 const printed=printedBars(c),rows=rowsFrom(printed.ids,c.measures,0,cols);
 return {printed,rows,cols};
}
function draw(c,{printed,rows,cols},from,count){
 const sheet=sheetOf(c);
 return rows.slice(from,from+count).map(ids=>{
   const g=layout(sheet,ids,cols,{printed});g.print=true;
   return system(sheet,g,-1,-1,true);
 }).join('');
}
export function thumbnail(c){
 try{return '<div class="thumb-page"><small>'+esc(c.title)+'</small>'+draw(c,plan(c,3),0,4)+'</div>'}
 catch{return '<div class="thumb-page"><small>表示できません</small></div>'}
}
const small=new Map();
// The first scanned page, shown for scores that have not been entered yet.
export async function scanThumbnail(x,file){
 const key=x.sourceHash;
 if(!small.has(key)){
   const doc=await openDocument(file);
   try{
     const canvas=await doc.render(1,420);
     small.set(key,canvas.toDataURL('image/jpeg',.72));
     if(small.size>60)small.delete(small.keys().next().value);
   }finally{doc.close()}
 }
 return small.get(key);
}

export async function previewDialog({title,part,score,file,dialog,dlg,actions='',facts=''}){
 const edited=score&&!(file&&untouched(score));
 dialog(title,'<div class="preview"><div class="row between"><small>'+esc(part)+'</small><div class="segment">'+
   (file?'<button type="button" data-view="source">原譜</button>':'')+(score?'<button type="button" data-view="edit">編集譜</button>':'')+'</div>'+
   '<div class="row"><button type="button" data-go="-1" aria-label="前のページ">‹</button><output></output><button type="button" data-go="1" aria-label="次のページ">›</button></div></div>'+
   '<div class="preview-page" tabindex="0"></div>'+facts+'<div class="row">'+actions+'</div></div>');
 dlg.classList.add('preview-dialog');
 const root=dlg.querySelector('.preview'),pane=root.querySelector('.preview-page'),output=root.querySelector('output');
 const perPage=8,sheet=score&&plan(score,innerWidth<640?2:4);
 let view=edited?'edit':file?'source':'edit',page=1,doc,task=0;
 const total=()=>view==='edit'?Math.max(1,Math.ceil(sheet.rows.length/perPage)):doc?.pages??1;
 async function show(){
   const id=++task;
   for(const b of root.querySelectorAll('[data-view]')){b.classList.toggle('on',b.dataset.view===view);b.setAttribute('aria-pressed',b.dataset.view===view)}
   if(view==='source'&&!doc){
     pane.textContent='原譜を読み込んでいます…';
     try{const next=await openDocument(file);if(!root.isConnected||doc)return next.close();doc=next}
     catch{if(id===task)pane.textContent='原譜を表示できません。';return}
     if(id!==task)return;
   }
   page=Math.max(1,Math.min(total(),page));
   output.textContent=page+' / '+total();
   root.querySelector('[data-go="-1"]').disabled=page<=1;root.querySelector('[data-go="1"]').disabled=page>=total();
   if(view==='edit')pane.innerHTML='<div class="preview-sheet">'+(page===1?'<h3>'+esc(title)+'</h3>':'')+draw(score,sheet,(page-1)*perPage,perPage)+'</div>';
   else{
     const canvas=await doc.render(page,1700).catch(()=>null);
     if(id!==task||!root.isConnected)return;
     pane.replaceChildren(canvas??'このページを表示できません。');
   }
   pane.scrollTop=0;
 }
 root.addEventListener('click',e=>{
   const b=e.target.closest('[data-view],[data-go]');if(!b)return;
   if(b.dataset.view){view=b.dataset.view;page=1}else page+=+b.dataset.go;
   show();
 });
 const finish=new MutationObserver(()=>{if(!root.isConnected){finish.disconnect();doc?.close();task++}});
 finish.observe(dlg,{childList:true});
 await show();
}
