import {region} from './alignment.mjs';
import {insertMeasure} from './document.mjs';
import {restFill,meterLength} from './model.mjs';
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
const clutter=new WeakMap();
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
   const radius=Math.round(space*.23);
   const ends=runs(w,x=>staff.filter(y=>{
     for(let j=-radius;j<=radius;j++)if(black(x,y+j))return true;
     return false;
   }).length>=3);
   const solid=ends.filter(([a,b])=>b-a>space*3);
   if(!solid.length)continue;
   const left=solid[0][0],right=solid.at(-1)[1];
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
     if(valid(box)){
       const r={...region(box,'scan'),pageRatio:w/h};
       // Stems have beams or heads beside the vertical run.
       const x=Math.round(cuts[k-1]),d=Math.max(2,Math.round(space*.33));
       let ink=0;
       for(let y=Math.round(top-space);y<=bottom+space;y++)if(black(x-d,y)||black(x+d,y))ink++;
       clutter.set(r,ink);
       boxes.push(r);
     }
   }
   i+=4;
 }
 return boxes;
}

export function assignBoxes(c,first,boxes,confirm){
 if(!Number.isInteger(first)||first<0||first>c.measures.length||first+boxes.length>512)throw Error('先頭小節または小節数を確認してください（上限512）。');
 for(const [offset,box] of boxes.entries()){
   const i=first+offset;
   if(i===c.measures.length)insertMeasure(c,i,restFill(meterLength(c.measures[i-1].meter),30,c.measures[i-1].meter));
   const m=c.measures[i];
   if(m.regions.length||m.sampleIndex!=null)continue;
   if(confirm){
     m.regions=[{...box,manual:true}];m.candidates=[];
   }else m.candidates=[box];
 }
}

// One count per scanned rectangle. Zero ignores a false bar line.
// Shared rests retain one crop and one stable ID per written measure.
export function mappedBoxes(boxes,counts,limit){
 if(counts.length!==boxes.length||counts.some(n=>!Number.isSafeInteger(n)||n<0||n>512)||
    counts.reduce((n,v)=>n+v,0)>limit)throw Error('編集譜の小節数を超えます。先頭小節・枠の割り当てを確認してください。');
 return boxes.flatMap((r,i)=>Array.from({length:counts[i]},()=>({...r})));
}

// Respect the XML page and line starts when they describe this scan.
// Merge only surplus short fragments, never invent a missing boundary.
export function scanPlan(input,layout,page,fallback){
 const starts=[0],rows=[];
 layout.forEach((m,i)=>{if(i&&m.breakBefore==='page')starts.push(i)});
 const first=starts[page-1]??fallback;
 const end=starts[page]??layout.length;
 const lines=[];
 for(let i=first;i<end;){
   if(!lines.length||layout[i].breakBefore)lines.push([]);
   const n=layout[i].restSpan??1;
   lines.at(-1).push(n);i+=n;
 }
 for(const r of input){
   if(!rows.length||rows.at(-1)[0].staffTop!==r.staffTop)rows.push([]);
   rows.at(-1).push(r);
 }
 const aligned=lines.length===rows.length&&(lines.length>1||starts.length>1);
 if(!aligned)return {boxes:input,first};
 const mismatches=[];
 rows.forEach((row,i)=>{
   const expected=lines[i].length;
   while(row.length>expected){
     const width=row.reduce((s,r)=>s+r.w,0)/expected;
     let at=row.reduce((j,r,k)=>r.w<row[j].w?k:j,0);
     if(row[at].w>width*.55)break;
     if(!at||at+1<row.length&&(clutter.get(row[at+1])??0)>(clutter.get(row[at])??0))at++;
     const l=row[at-1],r=row[at];
     const combined={...l,w:r.x+r.w-l.x};
     clutter.set(combined,clutter.get(l));
     row.splice(at-1,2,combined);
   }
   if(row.length!==expected)mismatches.push(i+1);
 });
 return {boxes:rows.flat(),first,lines,end,mismatches};
}
const scanned=m=>m.regions.length===1&&m.regions[0].origin==='scan';
export function bindScan(c,first,mapped,bind,{replace,page,layout,counts}){
 const last=first+mapped.length;
 if(bind&&replace)for(let i=first;i<last;i++){
   const m=c.measures[i];
   if(m?.restSpan&&i+m.restSpan<=last&&scanned(m))delete m.restSpan;
 }
 if(bind&&replace)for(const [i,m] of c.measures.entries()){
   if(scanned(m)&&(m.regions[0].page===page||i>=first&&i<last))m.regions=[];
 }
 assignBoxes(c,first,mapped,bind);
 if(!bind)return;
 let i=first;
 for(const n of counts){
   if(!n)continue;
   const m=c.measures[i];
   if(n>1){
     if(!c.measures.slice(i,i+n).every(b=>b.events.every(e=>e.r&&!e.grace)))
       throw Error('第 '+(i+1)+' 小節からの長休符に音符があります。枠と小節数を見直してください。');
     m.restSpan=n;
   }
   i+=n;
 }
 for(let k=first;k<last;k++){
   if(layout[k]?.breakBefore)c.measures[k].breakBefore=layout[k].breakBefore;
 }
}
export function previewScan(dialog,canvas,input,fallback,c,commit,layout=c.measures){
 const page=input[0].page;
 const {boxes,first,lines,end,mismatches}=scanPlan(input,layout,page,fallback);
 const form=dialog.querySelector('form'),preview=dialog.querySelector('.scan');
 preview.append(canvas);
 const info=form.querySelector('output');
 const linked=!!c.measures[0].xmlLink;
 const defaults=start=>boxes.map(()=>{
   const n=layout[start]?.restSpan??1;
   start+=n;return n;
 });
 let counts=defaults(first);
 const option=document.createElement('label');
 option.innerHTML='<input type="checkbox"> このページと割り当て先の検出枠を再配置（手で調整した枠は保持）';
 const replace=option.firstChild;
 if(c.measures.some(scanned))preview.before(option);
 const mapping=document.createElement('p');
 mapping.className='hint';
 mapping.textContent='枠を押すと対応する小節数を変更できます。長休符はその小節数、不要な枠は 0。'+(linked?'MusicXML の小節数・音符・書き込みは維持します。':'');
 preview.before(mapping);
 const paint=()=>{
   preview.querySelectorAll('span').forEach(n=>n.remove());
   const start=+form.elements.first.value-1;
   let skipped=0,cursor=start;
   boxes.forEach((r,i)=>{
     const tag=document.createElement('span'),first=cursor;
     cursor+=counts[i];
     const kept=c.measures.slice(first,cursor).filter(m=>m.sampleIndex!=null||m.regions.length&&!(replace.checked&&scanned(m))).length;
     skipped+=kept;
     tag.classList.toggle('skip',!!kept||!counts[i]);
     tag.textContent=!counts[i]?'除外':(kept?'保持 ':'')+(first+1)+(counts[i]>1?'–'+cursor:'');
     tag.style.pointerEvents='auto';tag.style.cursor='pointer';
     tag.setAttribute('role','button');tag.tabIndex=0;
     tag.onclick=()=>{
       const n=prompt('この枠に対応する小節数（0 で除外）',String(counts[i]));
       if(n!==null&&/^\d+$/.test(n)&&+n<=512){counts[i]=+n;paint()}
     };
     tag.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();tag.click()}};
     Object.assign(tag.style,{left:100*r.x+'%',width:100*r.w+'%',top:100*r.y+'%',height:100*r.h+'%'});
     preview.append(tag);
   });
   const excess=cursor>(linked?c.measures.length:512);
   const incomplete=lines&&start===first&&cursor!==end;
   const warning=mismatches?.length?'第 '+mismatches.join('・')+' 段の枠数を要確認。':'';
   info.textContent=warning+(incomplete?'このページは第 '+end+' 小節までの予定です。':'')+'第 '+(start+1)+'〜'+cursor+' 小節 ・ '+boxes.length+' 枠を検出 ・ '+skipped+' 枠は変更せず ・ '+(excess?'小節数を超えています。不要な枠を除外してください':Math.max(0,cursor-c.measures.length)+' 小節を追加');
   form.querySelectorAll('button[value]').forEach(btn=>btn.disabled=excess||start===cursor||replace.checked&&btn.value!=='bind');
 };
 form.elements.first.value=first+1;
 form.elements.first.oninput=()=>{counts=defaults(+form.elements.first.value-1);paint()};replace.onchange=paint;paint();
 form.onsubmit=e=>{
   e.preventDefault();
   const start=+form.elements.first.value-1;
   const mapped=mappedBoxes(boxes,counts,(linked?c.measures.length:512)-start);
   if(lines&&start===first&&(mismatches.length||start+mapped.length!==end)&&!confirm('MusicXML の段割りと枠数が一致しません。対応を確認しましたか？'))return;
   dialog.close();commit(start,e.submitter?.value==='bind',mapped,{replace:replace.checked,page,layout,counts});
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
 return u.stand&&u.flow!=='scroll'&&u.layout==='page'&&innerWidth>innerHeight?2:1;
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

// Chrome on Android shows its own notice on entering the whole screen, and a page can neither
// shorten nor hide it. Who keeps the bars of the device never sees it.
const barsKey='kanade-keep-bars';
export const barsStay=()=>{try{return localStorage.getItem(barsKey)==='1'}catch{return false}};
export async function keepBarsOn(on,now){
 try{localStorage.setItem(barsKey,on?'1':'0')}catch{}
 if(on){if(document.fullscreenElement)await document.exitFullscreen().catch(()=>{})}
 else if(now)await document.documentElement.requestFullscreen?.().catch(()=>{});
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
 if(fullscreen&&!barsStay())document.documentElement.requestFullscreen?.().catch(()=>{});
 if(wake&&!wake.released)return true;
 try{
   const lock=await navigator.wakeLock.request('screen');
   if(id!==active)await lock.release();
   else wake=lock;
 }catch{return false}
 return true;
}
