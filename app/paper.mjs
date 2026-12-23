import {rect,valid} from './score.mjs';
let doc,img,queue=Promise.resolve(),epoch=0;
const cache=new Map(),ratios=new Map();
export const pageRatio=page=>img?img.width/img.height:ratios.get(page);
function release(canvas){canvas.width=canvas.height=1}
export function drop(){
 epoch++;ratios.clear();
 doc?.loadingTask.destroy().catch(()=>{});
 img?.close();doc=img=null;
 for(const canvas of cache.values())release(canvas);
 cache.clear();
}
const isPdf=file=>file.type==='application/pdf'||/\.pdf$/i.test(file.name);
async function readPdf(data){
 const lib=await import('./pdf.min.mjs');
 lib.GlobalWorkerOptions.workerSrc=new URL('./pdf.worker.min.mjs',import.meta.url).href;
 return lib.getDocument({data,isEvalSupported:false,enableXfa:false,useWasm:false,wasmUrl:new URL("./",import.meta.url).href,useWorkerFetch:false,
 standardFontDataUrl:new URL('./standard_fonts/',import.meta.url).href,
 cMapUrl:new URL('./cmaps/',import.meta.url).href,cMapPacked:true,maxImageSize:25000000}).promise;
}
function checkSize(file){if(!file||file.size>96*1024*1024)throw Error('PDF・画像は96 MiB以内です')}
// A second, short-lived reader beside the open song, closed by its caller.
export async function openDocument(file){
 checkSize(file);
 if(isPdf(file)){
   const pdf=await readPdf(new Uint8Array(await file.arrayBuffer()));
   return {pages:pdf.numPages,close:()=>pdf.loadingTask.destroy().catch(()=>{}),async render(page,longest,turn=0){
     const p=await pdf.getPage(page),base=p.getViewport({scale:1}),rotation=(p.rotate+turn)%360;
     const viewport=p.getViewport({scale:longest/Math.max(base.width,base.height),rotation});
     const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
     try{await p.render({canvasContext:canvas.getContext('2d'),viewport}).promise}finally{p.cleanup()}
     return canvas;
   }};
 }
 const image=await createImageBitmap(file);
 if(image.width*image.height>25000000){image.close();throw Error('画像は2500万画素以内です')}
 return {pages:1,close:()=>image.close(),async render(page,longest,turn=0){
   const k=Math.min(1,longest/Math.max(image.width,image.height)),w=Math.round(image.width*k),h=Math.round(image.height*k),side=turn%180!==0;
   const canvas=document.createElement('canvas');canvas.width=side?h:w;canvas.height=side?w:h;
   const ctx=canvas.getContext('2d');ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(turn*Math.PI/180);
   ctx.drawImage(image,-w/2,-h/2,w,h);
   return canvas;
 }};
}
export async function openFile(file){
 checkSize(file);
 const id=++epoch;
 if(isPdf(file)){
 const data=new Uint8Array(await file.arrayBuffer());
 if(id!==epoch)return false;
 const next=await readPdf(data);
 if(id!==epoch){await next.destroy().catch(()=>{});return false}
 drop();doc=next;
 }else{
 const next=await createImageBitmap(file);
 if(id!==epoch){next.close();return false}
 if(next.width*next.height>25000000){next.close();throw Error('画像は2500万画素以内です')}
 drop();img=next;
 }
 return true;
}
// Two pages cover a spread or a reflow across a page break. Evict before
// rendering so detached high-resolution canvases do not wait for GC.
function reserve(){
 if(cache.size<2)return;
 const [key,old]=cache.entries().next().value;
 cache.delete(key);
 if(!old.isConnected)release(old);
}
export function load(page){
 const id=epoch;
 const job=queue.then(async()=>{
 if(id!==epoch)throw Error('中断');
 if(img)return img;
 if(cache.has(page)){
   const canvas=cache.get(page);cache.delete(page);cache.set(page,canvas);
   return canvas;
 }
 const p=await doc.getPage(page),v=p.getViewport({scale:1});
 if(id!==epoch)throw Error('中断');
 reserve();
 const viewport=p.getViewport({scale:Math.min(3,2450/Math.max(v.width,v.height))});
 const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
 try{
   await p.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
   if(epoch!==id)throw Error('中断');
   ratios.set(page,canvas.width/canvas.height);cache.set(page,canvas);return canvas;
 }catch(e){release(canvas);throw e}
 finally{p.cleanup()}
 });
 queue=job.catch(()=>{});return job;
}
export async function crop(canvas,b){cut(canvas,await load(b.page),b)}
// The same two calls for a score that is not open, with its own small cache.
export async function readerOf(file){
 const other=await openDocument(file),kept=new Map();
 const page=n=>{
   if(!kept.has(n)){
     if(kept.size>1){const [key,old]=kept.entries().next().value;kept.delete(key);old.then(release,()=>{})}
     kept.set(n,other.render(n,2450));
   }
   return kept.get(n);
 };
 return {pages:()=>other.pages,load:page,async crop(canvas,b){cut(canvas,await page(b.page),b)},
   close(){for(const p of kept.values())p.then(release,()=>{});kept.clear();other.close()}};
}
function cut(canvas,src,b){
 if(!canvas.isConnected)return;
 const w=src.width*b.w,h=src.height*b.h,k=Math.min(2,1400/w,660/h);
 canvas.width=Math.ceil(w*k);canvas.height=Math.ceil(h*k);
 canvas.getContext('2d').drawImage(src,b.x*src.width,b.y*src.height,w,h,0,0,canvas.width,canvas.height);
}
export function map(dialog,i,boxes,commit,insert){
 const initial=boxes[i]?JSON.stringify(boxes[i]):null;
 let b=boxes[i]?{...boxes[i]}:{x:.08,y:.2,w:.4,h:.18},p=b.page||boxes[i-1]?.page||1,drag,rev=0;
 const pages=doc?.numPages||1;
 dialog.innerHTML='<form method="dialog" class="row between"><strong>第 '+(i+1)+' 小節の範囲を調整</strong><button>閉じる</button></form><p>内側で移動、四隅で大きさを調整。外側からドラッグすると描き直せます。</p><div class="row"><button id="prevP">前のページ</button><span id="page"></span><button id="nextP">次のページ</button><button id="pad">余白を広げる</button><button id="shrink">狭める</button></div><div class="zone"><div class="map"><canvas></canvas><div class="box"><i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i></div></div></div><div class="row between"><span id="status"></span><button class="prime" id="bind">この範囲を保存</button></div>'+
 (insert?'<div class="row map-insert"><small>小節が足りないとき</small><button id="blankBefore">前に空の小節を差し込む</button><button id="blankAfter">後ろに空の小節を差し込む</button></div><p class="hint">この枠を保存してから、追加した小節の枠を続けて指定します。</p>':'');
 const get=s=>dialog.querySelector(s),frame=get('.map'),area=get('.box'),canvas=get('canvas');
 dialog.showModal();
 function paint(){
 Object.assign(area.style,{left:b.x*100+'%',top:b.y*100+'%',width:b.w*100+'%',height:b.h*100+'%'});
 get('#bind').disabled=!valid(b);get('#status').textContent='幅 '+Math.round(b.w*100)+'%　高さ '+Math.round(b.h*100)+'%';
 }
 async function show(){
 const t=++rev;get('#page').textContent=p+' / '+pages;get('#prevP').disabled=p<=1;get('#nextP').disabled=p>=pages;
 get('#bind').disabled=true;frame.hidden=true;
 try{
 const src=await load(p);if(t!==rev||!dialog.open)return;
 canvas.width=Math.min(src.width,1600,Math.round(2000*src.width/src.height));canvas.height=Math.round(canvas.width*src.height/src.width);
 canvas.getContext('2d').drawImage(src,0,0,canvas.width,canvas.height);
 frame.style.width='min(100%, '+(56*src.width/src.height)+'dvh)';frame.hidden=false;paint();
 }catch{get('#status').textContent='ページを表示できません。'}
 }
 get('#prevP').onclick=()=>{p--;show()};get('#nextP').onclick=()=>{p++;show()};
 function pad(d){if(frame.hidden||b.w+2*d<.02||b.h+2*d<.02)return;b=rect({x:b.x-d,y:b.y-d},{x:b.x+b.w+d,y:b.y+b.h+d});paint()}
 get('#pad').onclick=()=>pad(.012);get('#shrink').onclick=()=>pad(-.012);
 const point=e=>{const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height}};
 frame.onpointerdown=e=>{if(!e.isPrimary)return;drag={pos:point(e),base:{...b},h:e.target.dataset.h||(e.target===area?'move':'new')};frame.setPointerCapture(e.pointerId)};
 frame.onpointermove=e=>{
 if(!drag||!e.isPrimary)return;
 const {pos,base:r,h}=drag,t=point(e);
 if(h==='move')b={...r,x:Math.min(1-r.w,Math.max(0,r.x+t.x-pos.x)),y:Math.min(1-r.h,Math.max(0,r.y+t.y-pos.y))};
 else b=rect(h==='new'?pos:{x:h.includes('w')?r.x+r.w:r.x,y:h.includes('n')?r.y+r.h:r.y},t);
 paint()
 };
 frame.onpointerup=()=>{drag=null};frame.onpointercancel=()=>{if(drag)b=drag.base;drag=null;paint()};
 get('#bind').onclick=()=>{if(!frame.hidden&&valid(b)){dialog.close();commit({...b,page:p,pageRatio:canvas.width/canvas.height})}};
 for(const [id,after] of [['#blankBefore',false],['#blankAfter',true]])if(insert)get(id).onclick=()=>{
   if(frame.hidden||!valid(b))return;
   // Keep an adjustment made in this window. An untouched frame stays as it was.
   const box={...b,page:p,pageRatio:canvas.width/canvas.height},same=initial&&['page','x','y','w','h'].every(k=>JSON.parse(initial)[k]===box[k]);
   dialog.close();insert(after,box,!same);
 };
 show();
}

// A single synthetic page for trying the crop editor without choosing a file.
export function sampleBox(i){
 return {x:(16+i%2*346)/720,y:(40+Math.floor(i/2)*170)/740,w:342/720,h:158/740,page:1};
}
export async function sample(staves){
 const id=epoch;
 const page='<svg xmlns="http://www.w3.org/2000/svg" width="2160" height="2220" viewBox="0 0 720 740">'+
 '<rect width="720" height="740" fill="#faf4e9"/><text x="360" y="27" text-anchor="middle" font-family="serif" font-size="17">K A N A D E　 /　 Étude</text>'+
 staves.map((s,i)=>{
 const x=27+i%2*346,y=48+Math.floor(i/2)*170;
 return '<text x="'+x+'" y="'+(y+13)+'" font-size="12">'+(i+1)+'</text>'+s.replace('<svg ','<svg x="'+x+'" y="'+y+'" width="320" height="139" ');
 }).join('')+'</svg>';
 const a=new Image();a.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(page);
 await a.decode();if(id!==epoch)return false;
 const canvas=document.createElement('canvas');canvas.width=a.naturalWidth;canvas.height=a.naturalHeight;
 canvas.getContext('2d').drawImage(a,0,0);
 cache.set(1,canvas);return true;
}

export const pages=()=>doc?.numPages||1;
export function unmount(pane){
 pane?.querySelector('.folio')?.fitObserver?.disconnect();
 pane?.querySelector('.folio')?.observers?.forEach(o=>o.disconnect());
 // A cached DOM canvas must not retain the old score and its event handlers.
 for(const canvas of pane.querySelectorAll('canvas.original')){
   canvas.remove();
   if(![...cache.values()].includes(canvas))release(canvas);
 }
}
export async function full(canvas,page){
 const id=epoch,src=await load(page);
 if(!canvas.isConnected||id!==epoch)return;
 if(canvas.matches('.both-view .edit canvas,.edit-view .edit canvas')){
   // Hidden source beneath the edited layer only reserves page geometry.
   canvas.style.aspectRatio=src.width+' / '+src.height;
   return canvas;
 }
 if(src===img&&!cache.has(page)){
   const display=document.createElement('canvas'),k=Math.min(1,2450/Math.max(src.width,src.height));
   display.width=Math.max(1,Math.round(src.width*k));display.height=Math.max(1,Math.round(src.height*k));
   display.getContext('2d').drawImage(src,0,0,display.width,display.height);
   cache.set(page,display);
 }
 const display=cache.get(page);
 display.className=canvas.className;display.dataset.pageNumber=page;
 canvas.replaceWith(display);
 return display;
}
