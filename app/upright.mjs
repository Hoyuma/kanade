// Find pages scanned sideways and rebuild them as an upright copy. The received
// file is never changed; the copy becomes the source of a separate score.
import {openDocument} from './paper.mjs';
import {pdfDocument} from './annotated-pdf.mjs';

const dark=({width,height,data})=>{
 const out=new Uint8Array(width*height);
 for(let i=0,k=0;i<out.length;i++,k+=4)out[i]=data[k+3]>127&&data[k]+data[k+1]+data[k+2]<480?1:0;
 return out;
};
export function turned({width:w,height:h,data},turn){
 if(!turn)return {width:w,height:h,data};
 const side=turn%180!==0,W=side?h:w,H=side?w:h,out=new Uint8ClampedArray(W*H*4),from=new Uint32Array(data.buffer,data.byteOffset,w*h),to=new Uint32Array(out.buffer);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const [X,Y]=turn===90?[h-1-y,x]:turn===270?[y,w-1-x]:[w-1-x,h-1-y];
   to[Y*W+X]=from[y*w+x];
 }
 return {width:W,height:H,data:out};
}
// Staff lines give strong steps between neighbouring rows, or columns when the
// page lies on its side. A slight skew weakens both directions alike.
export function sideways(image){
 const {width:w,height:h}=image,ink=dark(image),rows=new Float64Array(h),cols=new Float64Array(w);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(ink[y*w+x]){rows[y]+=1/w;cols[x]+=1/h}
 const energy=a=>{let n=0;for(let i=1;i<a.length;i++)n+=(a[i]-a[i-1])**2;return n};
 return energy(cols)/Math.max(energy(rows),1e-9);
}
function staves(ink,w,h,from,to){
 const lines=[],need=(to-from)*.62;
 for(let y=0,run=null;y<=h;y++){
   let n=0;
   if(y<h)for(let x=from;x<to;x++)n+=ink[y*w+x];
   if(n>need)run??=y;
   else if(run!=null){lines.push((run+y-1)/2);run=null}
 }
 const found=[];
 for(let i=0;i+4<lines.length;i++){
   const space=(lines[i+4]-lines[i])/4;
   if(space<3||[1,2,3].some(k=>Math.abs(lines[i+k]-lines[i]-k*space)>space*.3))continue;
   found.push({top:lines[i],space});i+=4;
 }
 return found;
}
// Follow the five lines outwards from the middle to the end of the system.
function edge(ink,w,h,staff,x,dir){
 let {top}=staff,last=x,gap=0;
 const {space}=staff,hit=(y,x)=>ink[Math.round(y)*w+x]===1;
 for(;x>=0&&x<w;x+=dir){
   let best=-1,shift=0;
   for(const d of [0,-1,1]){
     let n=0;for(let k=0;k<5;k++){const y=top+d+k*space;if(y>=0&&y<h&&hit(y,x))n++}
     if(n>best){best=n;shift=d}
   }
   if(best>=4){if(shift&&best===5)top+=shift*.5;last=x;gap=0}
   else if(++gap>space*1.5)break;
 }
 return {x:last,top};
}
const gridW=30,gridH=26;
function patch(ink,w,h,{x,top},space,dir){
 const out=new Float64Array(gridW*gridH);
 for(let r=0;r<gridH;r++)for(let c=0;c<gridW;c++){
   let n=0,t=0;
   const x0=x+dir*(.4+c*.25)*space,y0=top+(r*.25-1.25)*space;
   for(let v=0;v<3;v++)for(let u=0;u<3;u++){
     const X=Math.round(x0+dir*u*space/12),Y=Math.round(y0+v*space/12);
     if(X>=0&&X<w&&Y>=0&&Y<h){n+=ink[Y*w+X];t++}
   }
   out[r*gridW+c]=t?n/t:0;
 }
 // Remove what all columns share, namely the staff lines themselves.
 for(let r=0;r<gridH;r++){
   const row=out.subarray(r*gridW,(r+1)*gridW),mean=row.reduce((a,b)=>a+b,0)/gridW;
   for(let c=0;c<gridW;c++)row[c]-=mean;
 }
 return out;
}
function likeness(patches){
 let sum=0,n=0;
 const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
 for(let i=0;i<patches.length;i++)for(let j=0;j<i;j++){
   const a=dot(patches[i],patches[i]),b=dot(patches[j],patches[j]);
   sum+=a>1e-6&&b>1e-6?dot(patches[i],patches[j])/Math.sqrt(a*b):0;n++;
 }
 return n?sum/n:0;
}
// Every system starts with the same clef and key, while its end differs. Above
// zero: the beginning is on the left, so the page is the right way up.
export function facing(image){
 const {width:w,height:h}=image,ink=dark(image),left=[],right=[];
 for(const [list,from,dir] of [[left,.3,-1],[right,.58,1]]){
   for(const s of staves(ink,w,h,Math.round(w*from),Math.round(w*(from+.12)))){
     const e=edge(ink,w,h,s,Math.round(w*(from+.06)),dir);
     list.push(patch(ink,w,h,e,s.space,-dir));
   }
 }
 return {systems:Math.min(left.length,right.length),score:likeness(left)-likeness(right)};
}
const pixels=canvas=>canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);

/** The clockwise turn each page needs, and whether the direction is certain. */
export async function inspect(file){
 const doc=await openDocument(file);
 try{
   const pages=[];
   for(let p=1;p<=Math.min(doc.pages,60);p++){
     const image=pixels(await doc.render(p,1500)),ratio=sideways(image);
     if(ratio<1.8){pages.push({turn:0,lies:false,strong:ratio<.5});continue}
     const test=facing(turned(image,90));
     pages.push({turn:test.score>=0?90:270,lies:true,certain:test.systems>=2&&Math.abs(test.score)>.12,weight:test.systems*test.score});
   }
   const lying=pages.filter(p=>p.lies);
   if(!lying.length)return {needed:false,certain:true,turns:pages.map(()=>0),pages:doc.pages};
   // Pages of one scan nearly always lie the same way. Let clear pages decide.
   const sum=lying.reduce((n,p)=>n+p.weight,0),common=sum>=0?90:270;
   const turns=pages.map(p=>!p.lies?p.strong?0:common:p.certain?p.turn:common);
   while(turns.length<doc.pages)turns.push(common);
   return {needed:true,certain:lying.some(p=>p.certain),turns,pages:doc.pages};
 }finally{doc.close()}
}
/** Redraw every page upright at print resolution. */
export async function rebuild(file,turns,progress=()=>{}){
 const doc=await openDocument(file),pdf=pdfDocument();
 try{
   for(let p=1;p<=doc.pages;p++){
     progress(p,doc.pages);
     const canvas=await doc.render(p,3300,turns[p-1]??0),flat=document.createElement('canvas');
     flat.width=canvas.width;flat.height=canvas.height;
     const ctx=flat.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,flat.width,flat.height);ctx.drawImage(canvas,0,0);
     pdf.page(flat.width,flat.height,await new Promise(ok=>flat.toBlob(ok,'image/jpeg',.92)));
     canvas.width=canvas.height=flat.width=flat.height=1;
   }
 }finally{doc.close()}
 return new File([pdf.finish()],file.name.replace(/\.[^.]+$/,'')+'-縦向き.pdf',{type:'application/pdf'});
}
/** Show the pages and let the user choose the turn. */
export async function uprightDialog({file,found,dialog,dlg,apply}){
 const doc=await openDocument(file),turns=found.turns.slice();
 let page=Math.max(1,turns.findIndex(Boolean)+1),task=0;
 dialog('原譜の向きを直す','<div id="uprightForm"><p>回した原譜から、縦向きの新しい楽譜を棚に作ります。受け取った元の原譜と楽譜はそのまま残ります。</p>'+
   '<div class="row"><button data-turn="270">↺ 左へ90°</button><button data-turn="90">↻ 右へ90°</button><button data-turn="180">180°</button><label><input type="checkbox" id="turnAll" checked> 全ページを同じだけ回す</label></div>'+
   '<div class="row"><button data-page="-1" aria-label="前のページ">‹</button><output></output><button data-page="1" aria-label="次のページ">›</button></div>'+
   '<div class="upright-page"></div><p role="status"></p><button class="prime" id="makeUpright">この向きで作り直す</button></div>');
 const root=dlg.querySelector('#uprightForm'),pane=root.querySelector('.upright-page');
 const watch=new MutationObserver(()=>{if(!root.isConnected){watch.disconnect();task++;doc.close()}});
 watch.observe(dlg,{childList:true});
 async function show(){
   const id=++task;
   root.querySelector('output').textContent=page+' / '+doc.pages;
   const canvas=await doc.render(page,900,turns[page-1]??0);
   if(id===task)pane.replaceChildren(canvas);
 }
 root.onclick=e=>{
   const b=e.target.closest('button');if(!b)return;
   e.stopPropagation();
   if(b.dataset.turn){
     const by=+b.dataset.turn,all=root.querySelector('#turnAll').checked;
     for(let i=0;i<doc.pages;i++)if(all||i===page-1)turns[i]=((turns[i]??0)+by)%360;
     show();
   }else if(b.dataset.page){page=Math.max(1,Math.min(doc.pages,page+ +b.dataset.page));show()}
   else if(b.id==='makeUpright'){
     const status=root.querySelector('[role=status]');
     if(!turns.some(Boolean)){status.textContent='回すページがありません。';return}
     b.disabled=true;
     apply(turns,(p,n)=>{status.textContent=p+' / '+n+' ページを作り直しています…'}).catch(error=>{status.textContent=error.message;b.disabled=false});
   }
 };
 await show();
}
