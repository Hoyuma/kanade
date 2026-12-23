import {reviewCoverage,groupedReasons,ranges} from './jobs.mjs';
import * as paper from './paper.mjs';
import {tone,name,parse} from './score.mjs';
import {staff} from './staff.mjs';
import {typeOf} from './model.mjs';
import {firstReadable,indexMusic} from './exchange.mjs';

const read=(node,key)=>node.querySelector(key)?.textContent.trim()||'';
function add(parent,tag,text,cls){
 const el=document.createElement(tag);
 if(text!=null)el.textContent=text;
 if(cls)el.className=cls;
 parent.append(el);
 return el;
}

// Keep the review independent of the editor's voice, duration and measure limits.
// No strings from the recognition result are inserted as HTML.
export function reviewRows(xml){
 if(/<!ENTITY|<!\[|\0/i.test(xml))throw Error('認識データの形式を確認してください。');
 const doc=new DOMParser().parseFromString(xml,'application/xml');
 if(doc.querySelector('parsererror')||doc.documentElement.tagName!=='score-partwise')
   throw Error('譜面の構造を読み取れません。');
 const rows=[];
 for(const [p,part] of [...doc.querySelectorAll('score-partwise > part')].entries()){
   let meter='',clef='',div=0;
   for(const [i,m] of [...part.querySelectorAll(':scope > measure')].entries()){
     let entry,changed=false;
     const units=new Map();
     for(const node of m.children){
       if(node.tagName==='attributes'){
         const time=node.querySelector('time'),key=node.querySelector('clef');
         if(time)meter=time.querySelector('senza-misura')?'無拍子':read(time,'beats')+'/'+read(time,'beat-type');
         if(key)clef=read(key,'sign')+read(key,'line');
         if(node.querySelector('divisions'))div=Number(read(node,'divisions'));
       }else if(node.tagName==='note'){
         entry??={div,meter,clef};
         changed||=entry.clef!==clef||entry.meter!==meter;
         units.set(node,div);
       }
     }
     const mark=m.querySelector('measure-style > multiple-rest');
     const count=mark?.textContent.trim();
     const rest=mark?(/^[1-9]\d{0,4}$/.test(count)?count:'不明'):'';
     rows.push({p,i,m,div,meter,clef,...entry,units,changed,rest,number:m.getAttribute('number')||String(i+1)});
   }
 }
 if(!rows.length)throw Error('認識できた小節がありません。');
 return rows;
}

function notes(panel,row){
 const {m,rest,clef,meter,div}=row;
 if(rest){
   const bar=add(panel,'div',null,'long-rest');
   add(bar,'strong',rest+' 小節休み');
 }
 const lanes=new Map();
 for(const n of m.querySelectorAll(':scope > note')){
   const voice=(read(n,'staff')||'1')+' 段 ・ 声部 '+(read(n,'voice')||'1');
   if(!lanes.has(voice))lanes.set(voice,{labels:[],bar:[],simple:true});
   const lane=lanes.get(voice);
   const step=read(n,'pitch > step'),octave=read(n,'pitch > octave');
   const r=!!n.querySelector('rest'),a=Number(read(n,'pitch > alter'));
   const d=2*Number(read(n,'duration'))/(row.units?.get(n)??div);
   const valid=r||(/^[A-G]$/.test(step)&&/^[1-7]$/.test(octave)&&[-2,-1,0,1,2].includes(a));
   const note=tone(r?28:Number(octave)*7+'CDEFGAB'.indexOf(step),d,r);
   note.a=a;
   const chord=n.querySelector('chord'),grace=n.querySelector('grace');
   lane.labels.push((chord?'＋':'')+(grace?'装飾 ':'')+(valid?name(note):'音高不明')+
     (grace?'':Number.isFinite(d)&&d>0?' ('+Number((d/2).toFixed(3))+')':' (長さ不明)'));
   if(!valid||chord||grace||!typeOf(d)||![1,1.5,2,3,4,6,8].includes(d))lane.simple=false;
   lane.bar.push(note);
 }
 if(!lanes.size&&!rest)add(panel,'p','音符・休符の認識なし');
 for(const [voice,{bar,labels,simple}] of lanes){
   add(panel,'small',voice);
   if(!row.changed&&simple&&bar.length<=64&&['G2','F4'].includes(clef)&&/^\d{1,2}\/\d{1,2}$/.test(meter)&&!rest){
     const view=add(panel,'div',null,'review-staff');
     view.innerHTML=staff(bar,clef==='F4',row.i,-1,true,meter);
     view.firstElementChild.style.minWidth=Math.max(245,bar.length*34+58)+'px';
   }
   add(panel,'div',labels.join('　'),'review-notes');
 }
}

// Use the same reading as adoption. A readable measure repeat is always kept.
// If nothing can be read, every combined or repeated measure stays flagged
// because its outcome is unknown.
function combinedLoss(rows){
 const combined=({m})=>!!m.querySelector('backup,forward,chord'),repeated=({m})=>!!m.querySelector('measure-repeat');
 const chords=rows.some(combined);
 if(!chords&&!rows.some(repeated))return ()=>[];
 try{
   if(rows.at(-1).p)throw Error('multiple parts');
   const raw=new XMLSerializer().serializeToString(rows[0].m.ownerDocument);
   if(!chords){parse(raw);return ()=>[]}
   const {lost}=firstReadable(indexMusic(raw));
   return ({i})=>lost.get(i)??[];
 }catch{return row=>[...(repeated(row)?['measure-repeat']:[]),...(combined(row)?['声部・和音']:[])]}
}

export function recognitionCoverage(result,rows){
 const coverage=reviewCoverage(result,rows.length),loss=combinedLoss(rows);
 for(const [i,row] of rows.entries()){
   const {m}=row;
   const marks=[...new Set([...m.querySelectorAll('harmonic,glissando,slide,lyric,pedal,octave-shift,unpitched,cue,technical > *:not(up-bow,down-bow,fingering)')].map(e=>e.tagName))];
   for(const text of loss(row))if(!marks.includes(text))marks.push(text);
   if(marks.length){
     if(!coverage.local.has(i))coverage.local.set(i,new Set());
     coverage.local.get(i).add('編集用コピーで省略される可能性があります（原文に保存）　'+marks.join('、'));
   }
 }
 if(coverage.first===null&&coverage.local.size)coverage.first=Math.min(...coverage.local.keys());
 return coverage;
}

export function describeCoverage(root,coverage){
 const {summary,global,local}=coverage;
 add(root,'p',summary+' ・ 要確認 '+local.size+' 小節');
 for(const reason of global)add(root,'p','全体 ・ '+reason,'review-hint');
 for(const {reason,indices} of groupedReasons(local))add(root,'p','第 '+ranges(indices)+'　'+reason,'review-hint');
}

export function confirmCoverage(coverage){
 if(!coverage.global.length&&!coverage.local.size)return Promise.resolve(true);
 const dialog=document.createElement('dialog');
 dialog.className='coverage-confirm';
 add(dialog,'h3','未確認を残して採用しますか？');
 add(dialog,'p','演奏や再生の位置・音が原譜と異なる可能性があります。採用後も確認リストに残ります。');
 const details=add(dialog,'div');
 describeCoverage(details,coverage);
 const actions=add(dialog,'div',null,'row');
 const cancel=add(actions,'button','戻る'),ok=add(actions,'button','未確認を残して採用','prime');
 cancel.onclick=()=>dialog.close();
 ok.onclick=()=>dialog.close('accept');
 document.body.append(dialog);
 return new Promise(resolve=>{
   dialog.onclose=()=>{dialog.remove();resolve(dialog.returnValue==='accept')};
   dialog.showModal();
 });
}

export function showReview(root,result,source,start=0,full=false,{crop,pages}=paper){
 const rows=reviewRows(result.xml);
 const coverage=full?recognitionCoverage(result,rows):reviewCoverage(result,rows.length);
 const holds=coverage.local;
 const issues=rows.flatMap(({rest},k)=>rest||holds.has(k)?[k]:[]);
 const box=add(root,'div',null,'result-review');
 const count=rows.reduce((n,{m})=>n+m.querySelectorAll(':scope > note > pitch, :scope > note > unpitched').length,0);
 add(box,'strong','認識結果　'+rows.length+' 小節 ・ '+count+' 音'+(issues.length?' ・ 要確認 '+issues.length+' 件':''));
 if(full){
   const all=add(box,'details');
   add(all,'summary',coverage.summary+' ・ 理由と範囲を見る');
   describeCoverage(all,coverage);
 }
 const nav=add(box,'div',null,'row');
 const back=add(nav,'button','前へ'),jump=add(nav,'input'),forward=add(nav,'button','次へ');
 jump.type='number';jump.inputMode='numeric';jump.min=1;jump.max=rows.length;jump.setAttribute('aria-label','認識順で移動');
 const next=add(nav,'button','次の要確認');next.hidden=!issues.length;
 const body=add(box,'div');
 let pos=0,navigated=false;
 function render(k){
   navigated=true;
   pos=Math.max(0,Math.min(rows.length-1,Number.isInteger(k)?k:pos));
   jump.value=pos+1;back.disabled=!pos;forward.disabled=pos===rows.length-1;
   const row=rows[pos],{p,i,number,meter,rest}=row;
   body.replaceChildren();
   add(body,'h4',(rows.at(-1).p?'パート '+(p+1)+' ・ ':'')+'第 '+(pos+1)+' 小節　'+(number!==String(pos+1)?'XML '+number+' ・ ':'')+meter+
     (rest||holds.has(pos)?'　要確認':'')).setAttribute('aria-live','polite');
   const loc=rows.at(-1).p?null:result.boxes[i];
   const ref=add(body,'div');
   if(source&&loc&&loc.page<=pages()){
     add(ref,'small','原譜 '+loc.page+' ページ ・ 推定位置');
     const canvas=add(ref,'canvas');
     crop(canvas,loc).catch(()=>canvas.replaceWith('原譜の範囲を表示できません。'));
   }else if(source){
     let page=Math.min(pages(),rows.slice(1,pos+1).filter(r=>r.m.querySelector('print[new-page="yes"]')).length+1);
     const toggle=add(ref,'button','原譜と見比べる');
     toggle.onclick=()=>{
       const frame=add(ref,'div',null,'review-page'),canvas=add(frame,'canvas');
       const controls=add(ref,'div',null,'row');
       const prev=add(controls,'button','前ページ'),label=add(controls,'small'),after=add(controls,'button','次ページ');
       toggle.remove();
       function draw(){
         prev.disabled=page===1;after.disabled=page===pages();label.textContent='原譜 '+page+' / '+pages()+'（位置未確定）';
         const current=canvas.cloneNode(false);frame.replaceChildren(current);
         crop(current,{page,x:0,y:0,w:1,h:1}).catch(()=>current.replaceWith('原譜を表示できません。'));
       }
       prev.onclick=()=>{page--;draw()};after.onclick=()=>{page++;draw()};draw();
     };
   }
   notes(body,row);
   add(body,'small','簡易表示 ・ 数字は四分音符を 1 とした長さ。＋は和音。装飾や配置は原譜で確認してください。');
   const hints=holds.get(pos)||[];
   for(const hint of hints)add(body,'p',hint,'review-hint');
 }
 back.onclick=()=>render(pos-1);forward.onclick=()=>render(pos+1);
 jump.onchange=()=>render(jump.valueAsNumber-1);
 jump.onkeydown=e=>{if(e.key==='Enter')jump.blur()};
 next.onclick=()=>render(issues.find(i=>i>pos)??issues[0]);
 render(full&&Number.isFinite(coverage.first)?coverage.first:start);
 navigated=false;
 return {coverage,position:()=>pos,navigated:()=>navigated,render};
}
