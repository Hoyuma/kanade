// Put the notes where they are printed. It runs only when asked, shows what it
// found, and changes the score only after that has been accepted.
import {inkOf,alignBar,alignable,place} from './align.mjs';
import {baseLine} from './clefs.mjs';
import {notePoint} from './alignment.mjs';
import {surroundings} from './checks.mjs';

const b=(op,text,cls='',extra='')=>'<button type="button" data-align="'+op+'" class="'+cls+'"'+extra+'>'+text+'</button>';
const reasons={more:['原譜のほうが音符が多い','読み落としがあるかもしれません。音・長さを確かめてください。'],unseen:['音符の形が合わない','音の高さや長さが原譜と違うか、薄くて見つけられません。'],
 broken:['段をまたぐ小節','1つの段に収まる小節だけを合わせます。'],frame:['原譜の枠がない','先に「原譜の枠」で場所を決めてください。']};
const ranges=list=>{const out=[];for(const i of list)if(out.at(-1)?.[1]===i-1)out.at(-1)[1]=i;else out.push([i,i]);return out};

export function alignDialog({c,at,picks,reader,dialog,dlg,busy,apply,go}){
 let job=0;
 const size=c.measures.length,[a,z]=picks??[at,at];
 dialog('音符を原譜の位置に合わせる','<div class="align"></div>');dlg.className='align-dialog';
 const root=dlg.querySelector('.align'),anchored=(x,y)=>c.measures.slice(x,y+1).some(m=>m.events.some(n=>n.u!=null));
 dlg.addEventListener('close',()=>job++,{once:true});
 function form(note=''){
   root.innerHTML='<form><p>印刷された音符を探し、編集譜の音符をその真上に置きます。音の高さや長さは変えません。休符は前後の音符の間に置きます。</p>'+
     '<div class="align-scope">'+[['one','この小節　第 '+(at+1)+' 小節'],['span','範囲を決める'],['all','曲全体　'+size+' 小節']].map(([k,t])=>'<label><input type="radio" name="scope" value="'+k+'"'+(k===(z>a?'span':'one')?' checked':'')+'> '+t+'</label>').join('')+
     '<div class="align-span">第 <input name="from" type="number" min="1" max="'+size+'" value="'+(a+1)+'" aria-label="最初の小節"> 〜 <input name="to" type="number" min="1" max="'+size+'" value="'+(z>a?z+1:Math.min(size,a+4))+'" aria-label="最後の小節"> 小節</div></div>'+
     (busy?'<p class="align-warn">この曲は結が処理中です。先に位置を合わせると、届いた結果をそのまま採用できなくなります。結果を採用してから合わせてください。</p>':'')+
     '<p role="alert">'+note+'</p><div class="row"><button class="prime">原譜を調べる</button>'+(anchored(0,size-1)?b('reset','位置合わせをやめて、長さで並べる'):'')+'</div></form>';
   const f=root.querySelector('form').elements;
   for(const x of [f.from,f.to])x.onfocus=()=>{f.scope.value='span'};
   root.querySelector('form').onsubmit=e=>{e.preventDefault();const s=span();if(s)search(...s)};
 }
 function span(){
   const f=root.querySelector('form').elements,k=f.scope.value,s=k==='one'?[at,at]:k==='all'?[0,size-1]:[+f.from.value-1,+f.to.value-1];
   if(s.some(n=>!Number.isInteger(n)||n<0||n>=size)||s[1]<s[0]){root.querySelector('[role=alert]').textContent='最初と最後の小節を確かめてください。';return null}
   return s;
 }
 async function search(from,to){
   const id=++job,found=new Map(),left=new Map(),still=c.measures;let page=null,num=0,seen=0;
   root.innerHTML='<p role="status">原譜を調べています…</p><progress max="'+(to-from+1)+'" value="0"></progress><div class="row">'+b('stop','やめる')+'</div>';
   const skip=(i,k)=>{if(k==='rest')return;if(!left.has(k))left.set(k,[]);left.get(k).push(i)};
   try{
     for(let i=from;i<=to;i++){
       const why=alignable(c,i);
       if(why)skip(i,why);
       else{
         const m=c.measures[i],r=(m.regions.length?m.regions:m.candidates)[0];
         if(r.page!==num){
           const src=await reader.load(r.page);if(id!==job)return;
           const cv=document.createElement('canvas');cv.width=src.width;cv.height=src.height;
           const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.drawImage(src,0,0);page=inkOf(ctx.getImageData(0,0,cv.width,cv.height));cv.width=cv.height=1;num=r.page;
         }
         const f=alignBar(page,m,baseLine(m));
         if(f.state==='fit')found.set(m.id,{i,u:f.u});else skip(i,f.state);
       }
       // Let the page breathe, so that the search can be watched and stopped.
       if(++seen%6===0||i===to){const bar=root.querySelector('progress');if(bar)bar.value=i-from+1;await new Promise(r=>setTimeout(r));if(id!==job)return}
     }
   }catch(e){if(id===job)form('原譜を調べられませんでした。'+e.message);return}
   if(c.measures!==still)return form('調べている間に楽譜が変わりました。もう一度調べてください。');
   result([...found.values()],left);
 }
 function result(found,left){
   const spot=(m,j)=>notePoint(m.events,j,m.clef).u;
   for(const f of found){const m=c.measures[f.i];f.old=m.events.map((n,j)=>n.r?null:spot(m,j));f.moved=Math.max(...f.u.map((v,j)=>v==null?0:Math.abs(v-f.old[j])))}
   const moved=found.filter(f=>f.moved>.004).sort((x,y)=>x.i-y.i);let k=0;
   const lists=[...left].map(([key,list])=>'<details'+(key==='more'?' open':'')+'><summary>'+reasons[key][0]+'　'+list.length+' 小節</summary><p class="hint">'+reasons[key][1]+'</p><div class="align-bars">'+ranges(list).map(([x,y])=>b('go:'+x,x===y?String(x+1):(x+1)+'〜'+(y+1))).join('')+'</div></details>').join('');
   root.innerHTML='<p class="align-sum"><b>'+found.length+' 小節</b>の音符を原譜で見つけました。'+(moved.length?'そのうち '+moved.length+' 小節で位置が変わります。':found.length?'すでに原譜と同じ位置です。':'')+'</p>'+
     (moved.length?'<div class="align-look"><div class="row">'+b('look:-1','‹ 前')+'<strong></strong>'+b('look:1','次 ›')+'</div><div class="align-crop"><canvas></canvas><div class="align-lines"></div></div><p class="hint"><i class="was"></i>今の位置　<i class="will"></i>合わせた後</p></div>':'')+
     (lists?'<h3>動かさない小節</h3>'+lists:'')+'<div class="align-foot">'+b('again','選び直す')+(moved.length?b('apply',moved.length+' 小節を合わせる','prime'):'')+'</div>';
   const show=()=>{
     const f=moved[k];if(!f)return;const m=c.measures[f.i],r=(m.regions.length?m.regions:m.candidates)[0],{box,frame}=surroundings(r),canvas=root.querySelector('.align-crop canvas'),lines=root.querySelector('.align-lines');
     root.querySelector('.align-look strong').textContent='第 '+(f.i+1)+' 小節　'+(k+1)+' / '+moved.length;
     root.querySelector('[data-align="look:-1"]').disabled=!k;root.querySelector('[data-align="look:1"]').disabled=k===moved.length-1;
     const line=(u,cls)=>u==null?'':'<i class="'+cls+'" style="left:'+(frame.x+u*frame.w)*100+'%"></i>';
     lines.innerHTML=f.old.map(u=>line(u,'was')).join('')+f.u.map(u=>line(u,'will')).join('');
     reader.crop(canvas,box).catch(()=>{});
   };
   root.onshow=d=>{k=Math.min(moved.length-1,Math.max(0,k+d));show()};
   root.onapply=()=>apply(s=>place(s,new Map(moved.map(f=>[c.measures[f.i].id,f.u]))),moved.length);
   show();
 }
 root.onclick=e=>{
   const t=e.target.closest('[data-align]');if(!t)return;
   const [op,v]=t.dataset.align.split(':');
   if(op==='stop'){job++;form()}
   else if(op==='again')form();
   else if(op==='look')root.onshow(+v);
   else if(op==='go')go(+v);
   else if(op==='apply')root.onapply();
   else if(op==='reset'){
     const s=span();if(!s)return;
     if(!anchored(...s))return void(root.querySelector('[role=alert]').textContent='この範囲には、合わせた位置がありません。');
     apply(d=>{for(const m of d.measures.slice(s[0],s[1]+1))for(const n of m.events)delete n.u},0);
   }
 };
 form();
}
