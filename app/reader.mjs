import {region} from './alignment.mjs';
import {insertMeasure} from './document.mjs';
import {restFill,meters} from './model.mjs';
import {valid} from './score.mjs';

// Locate dark, near-horizontal systems on a downsampled copy. Keep the measured
// staff geometry separate from the display margin and never retain the bitmap.
function runs(size,include){
 const out=[];
 for(let a=0;a<size;){
   if(!include(a)){a++;continue}
   let b=a;
   while(b+1<size&&include(b+1))b++;
   out.push([a,b]);a=b+1;
 }
 return out;
}
export function detect({width:w,height:h,data},page){
 const black=(x,y)=>{
   const k=(y*w+x)*4;
   return data[k+3]>127&&data[k]+data[k+1]+data[k+2]<615;
 };
 const lines=runs(h,y=>{
   let n=0;
   for(let x=0;x<w;x++)if(black(x,y))n++;
   return n>w*.26;
 }).map(([a,b])=>Math.round((a+b)/2));
 const boxes=[];
 for(let i=0;i+4<lines.length;i++){
   const top=lines[i],bottom=lines[i+4],space=(bottom-top)/4;
   if(space<3||lines.slice(i,i+5).some((y,k)=>Math.abs(y-top-k*space)>space*.24))continue;
   const staff=lines.slice(i,i+5);
   const ends=runs(w,x=>staff.filter(y=>black(x,y)).length>=3);
   if(!ends.length)continue;
   const left=ends[0][0],right=ends.at(-1)[1];
   const vertical=runs(w,x=>{
     let n=0;
     for(let y=top;y<=bottom;y++)if(black(x,y))n++;
     return n>=(bottom-top+1)*.92;
   });
   const min=Math.max(w*.015,space*4);
   const cuts=[left];
   for(const [a,b] of vertical){
     const pos=(a+b)/2;
     if(b-a<space&&pos-cuts.at(-1)>min&&pos<right-min)cuts.push(pos);
   }
   cuts.push(right);
   const y=Math.max(0,top-5*space),end=Math.min(h,bottom+5*space);
   for(let k=1;k<cuts.length;k++){
     const box={page,x:cuts[k-1]/w,w:(cuts[k]-cuts[k-1])/w,y:y/h,h:(end-y)/h,staffTop:top/h,staffSpace:space/h};
     if(valid(box))boxes.push({...region(box,'scan'),pageRatio:w/h});
   }
   i+=4;
 }
 return boxes;
}

export function assignBoxes(c,first,boxes,confirm){
 if(!Number.isInteger(first)||first<0||first>c.measures.length||first+boxes.length>512)throw Error('先頭小節または小節数を確認してください（上限512）。');
 for(const [offset,box] of boxes.entries()){
   const i=first+offset;
   if(i===c.measures.length)insertMeasure(c,i,restFill(meters[c.measures[i-1].meter],30,c.measures[i-1].meter));
   const m=c.measures[i];
   if(m.regions.length||m.sampleIndex!=null)continue;
   if(confirm){
     m.regions=[{...box,manual:true}];m.candidates=[];
   }else m.candidates=[box];
 }
}

export function previewScan(dialog,canvas,boxes,first,c,commit){
 const form=dialog.querySelector('form'),preview=dialog.querySelector('.scan');
 preview.append(canvas);
 const info=form.querySelector('output');
 const paint=()=>{
   preview.querySelectorAll('span').forEach(n=>n.remove());
   const start=+form.elements.first.value-1;
   let skipped=0;
   boxes.forEach((r,i)=>{
     const tag=document.createElement('span'),m=c.measures[i+start];
     const skip=m?.regions.length||m?.sampleIndex!=null;
     if(skip)skipped++;
     tag.classList.toggle('skip',!!skip);
     tag.textContent=skip?'保持':String(start+i+1);
     Object.assign(tag.style,{left:100*r.x+'%',width:100*r.w+'%',top:100*r.y+'%',height:100*r.h+'%'});
     preview.append(tag);
   });
   info.textContent=boxes.length+' 枠を検出 ・ '+skipped+' 枠は変更せず ・ '+Math.max(0,start+boxes.length-c.measures.length)+' 小節を追加';
 };
 form.elements.first.value=first+1;
 form.elements.first.oninput=paint;paint();
 form.onsubmit=e=>{
   e.preventDefault();
   dialog.close();commit(+form.elements.first.value-1,e.submitter?.value==='bind');
 };
}

export function padded(r,extra){
 const y=Math.max(0,r.y-r.staffSpace*extra),end=Math.min(1,r.y+r.h+r.staffSpace*extra);
 return {...r,y,h:end-y};
}

export function density(width){
 return width<500?2:width<820?3:width<1280?4:6;
}
export function spread(u){
 return u.stand&&u.layout==='page'&&innerWidth>innerHeight?2:1;
}

// Keep the same point of the closest system/page at the viewport center,
// including when the heading above the music does not scale with the score.
export function zoomAnchor(pane){
 const layers='.original-page,.line',rect=pane.getBoundingClientRect();
 const x=rect.left+pane.clientWidth/2,y=rect.top+pane.clientHeight/2;
 let nearest;
 pane.querySelectorAll(layers).forEach((el,index)=>{
   const r=el.getBoundingClientRect();
   if(!r.width||!r.height)return;
   const d=Math.max(0,r.top-y,y-r.bottom);
   if(!nearest||d<nearest.d)nearest={index,d,u:(x-r.left)/r.width,v:(y-r.top)/r.height};
 });
 if(!nearest)return;
 return next=>{
   const area=next.getBoundingClientRect(),r=next.querySelectorAll(layers)[nearest.index]?.getBoundingClientRect();
   if(!r)return;
   next.scrollBy(r.left+nearest.u*r.width-area.left-next.clientWidth/2,r.top+nearest.v*r.height-area.top-next.clientHeight/2);
 };
}

let wake,active=0;
export async function standPower(on,fullscreen=true){
 const id=++active;
 if(!on){
   const prior=wake;wake=null;
   await prior?.release().catch(()=>{});
   if(id!==active)return;
   if(document.fullscreenElement)await document.exitFullscreen().catch(()=>{});
   return;
 }
 if(fullscreen)document.documentElement.requestFullscreen?.().catch(()=>{});
 if(wake&&!wake.released)return true;
 try{
   const lock=await navigator.wakeLock.request('screen');
   if(id!==active)await lock.release();
   else wake=lock;
 }catch{return false}
 return true;
}
