import {familySections,signButton,families,tips,durations} from './palettes.mjs';
import {hasSlur} from './connections.mjs';
import {voicePanel} from './voices.mjs';
import {sampleBox,pages,pageRatio} from './paper.mjs';
import {openReview,summary,outstanding} from './rehearsal.mjs';
import {pendingChecks} from './checks.mjs';
import {issues,badge} from './issues.mjs';
import {padded,spread} from './reader.mjs';
import {region,fragments,reflowFragments} from './alignment.mjs';
import {esc,name} from './score.mjs';
import {sum,baseDuration,marksOf} from './model.mjs';
import {system,layout,prefixGlyphs} from './system.mjs';
import {colors,inkGroups,shown,strokeStyle} from './ink.mjs';
export const button=(op,s,on=false,title='',cls='')=>'<button type="button" data-do="'+op+'" class="'+cls+(on?' on':'')+'" '+(title?'aria-label="'+esc(title)+'" title="'+esc(title)+'"':'')+'>'+s+'</button>';
const b=button;
const tabs=(key,list,now)=>list.map(([v,s])=>b(key+':'+v,s,v===now)).join('');
export function inkTools(u){
 const brush=u.mode==='pen'?u.tool:'';
 const palette=u.mode==='pen'&&u.tool==='marker'?['橙','水色','緑','黄']:['赤','青','緑','黒'];
 return '<div class="command inktools">'+b('mode:select','選択',u.mode==='select')+
 b('tool:pencil','鉛筆',brush==='pencil')+b('mode:pen','ペン',brush==='pen')+b('tool:marker','蛍光',brush==='marker')+
 tabs('mode',[['text','文字'],['erase','消しゴム']],u.mode)+
 b('mode:stamp',esc(u.stamp),u.mode==='stamp','記号を押す')+b('stamps','記号を選ぶ')+
 b('inkGroup',inkGroups[u.group]+(u.solo?' だけ':' ・ 全組表示'),u.solo)+
 (brush==='pencil'?'':colors.map((color,i)=>b('color:'+i,'<span class="swatch" style="background:'+strokeStyle({color:i,tool:brush}).stroke+'"></span>',i===u.color,palette[i])).join(''))+b('thick','太線',u.thick)+b('stylus','指でスクロール',u.stylus,'ペンで書いて指でスクロール')+'</div>'
}
export const voiceKeys=now=>[1,2,3,4].map(v=>'<button type="button" data-do="lane:'+v+'" class="voice-key v'+v+(v===now?' on':'')+'" aria-label="声部'+v+'に固定" aria-pressed="'+(v===now)+'" data-tip="声部'+v+'に固定">'+v+'</button>').join('');
export const lengthName=d=>{
 const base=baseDuration(d),k=durations.find(([v])=>v===base)?.[1]??({16:'倍全音符',32:'ロンガ'})[base]??'';
 return (base===d?'':base*1.5===d?'付点':'複付点')+k.replace('音符','');
};
// The names of the notes. On a rest they enter a note of the same length.
export const nameKeys=n=>'<div class="name-keys" role="group" aria-label="音名">'+[...'ドレミ','ファ',...'ソラシ'].map((t,k)=>b('putName:'+k,t,!n.r&&!n.slot&&n.p%7===k,t+(n.r?'を入れる':'にする'))).join('')+'</div>';
/** Whether a length still fits between this event and the bar line. */
export const fits=(row,k,d,m)=>!!m?.free||!row[k]||row[k].tri||!!row[k].ratio||sum(row.slice(0,k))+d<=sum(row)+1e-9;
// The state of an entry, read from the selected event and measure.
export function pressed(op,n,m,c,at,u){
 const [k,v,x]=op.split(':');
 if(k==='dur')return +v===(n.slot||u.mode==='input'?u.duration:n.d);
 if(k==='rest')return !!n.r;
 if(k==='dot'){const d=n.slot||u.mode==='input'?u.duration:n.d;return baseDuration(d)!==d}
 if(k==='alt')return !n.r&&n.a===+v;
 if(k==='art')return v.split(',').every(t=>marksOf(n).includes(t));
 if(['words','dyn','bow','finger','wedge','head','tech'].includes(k))return v!=null&&String(n[k])===v;
 if(k==='string')return n.string===+v;
 if(k==='side')return (v==='art'?n.artSide:n.slurSide??(n.slur==='start'?undefined:''))===(x==='auto'?undefined:x);
 if(k==='tie')return !!n.tie;
 if(k==='slur')return hasSlur(n)||!!u.from||!!u.laneSlur;
 if(k==='triplet')return !!n.tri;
 if(['cue','courtesy','parenthesized','arpeggio','lyric','fret','pair'].includes(k))return n[k]!=null&&n[k]!==false;
 if(k==='tremolo')return n.tremolo===+v;
 if(k==='mode')return u.mode===v&&!u.insert;
 if(k==='insertMode')return !!u.insert;
 if(k==='concertPitch')return !!u.concert;
 if(k==='expand')return !!u.expand;
 if(k==='meter')return !m.free&&(['common','cut'].includes(v)?m.timeSymbol===v:!m.timeSymbol&&c.meters[at]===v);
 if(k==='key')return !m.atonal&&(m.fifths??0)===+v;
 if(k==='clef')return !m.cLine&&!m.clefShift&&!m.staffKind&&+c.clefs[at]===+v;
 if(k==='staffClef')return v[0]==='C'?'C'+m.cLine===v:m.staffKind===v||!!m.clefShift&&(c.clefs[at]?'F':'G')+m.clefShift===v;
 if(k==='break')return m.breakBefore===v&&!!(m.breakManual||u.sourceBreaks);
 if(k==='barline')return (m.barline??'regular')===v;
 if(op==='repeat:start')return !!m.repeatStart;
 if(op==='repeat:end')return !!m.repeatEnd;
 if(k==='pattern')return m.pattern===+v;
 if(k==='detail'&&v==='octave')return n.octave===+x;
 if(k==='detail'&&v==='glide')return !!n.glide;
 return false;
}
export function palette(c,u,at,j){
 const measure=c.measures?.[at]??{},lane=u.lane||1,family=u.family||0;
 const row=lane>1?measure.layers?.[lane]??[]:c.bars[at];
 const pos=lane>1?Math.max(0,Math.min(row.length-1,u.laneIndex||0)):j;
 const n=row[pos]??{slot:true,r:true,d:u.duration||2};
 const concerns=c.measures?outstanding(c,measure):[];
 const currentIssue=concerns.length&&measure.review&&measure.review.job===c.measures.find(b=>b.recognition)?.recognition.id&&!measure.review?.changes.length;
 const waiting=c.measures?pendingChecks(c):[],held=waiting.filter(p=>p.request).length,here=waiting.find(p=>p.i===at);
 const entry=waiting.length?'<div class="check-entry">'+b('fixView','集中して直す',false,'数小節ずつ大きく出して校訂する','fix-entry')+b('checkup',(waiting.length>held?'確認する　残り '+(waiting.length-held):'保留したメモ '+held),false,'原譜と見比べて確認','prime')+'<span>'+esc(here?.request?'メモ　'+here.request:here?here.reasons[0]??(here.review?'結の提案があります':'枠が未確認です'):'この小節は確認済み')+'</span></div>':'';
 const decisions=entry+(concerns.length?'<div class="review-tools">原譜未確認　'+esc(concerns.join(' ・ '))+b('reviewedSource','原譜で確認した')+'</div>':'')+(measure.review&&!currentIssue?'<div class="review-tools">'+esc(summary(measure))+(openReview(measure)?
   '<div class="row">'+(measure.review.changes.length?b('decision:accepted','採用'):'')+b('decision:held','保留')+b('decision:kept',measure.review.changes.length?'このまま':'確認した')+'</div>':'')+'</div>':'')+
   (measure.candidates?.length?'<div class="row review-tools">'+(!measure.regions.length?b('useFrame','候補枠を採用'):'')+b('skipFrame','候補枠を外す')+'</div>':'');
 const beat=+(1+sum(row.slice(0,pos))/2).toFixed(2);
 const kind=n.slot?'未入力':lengthName(n.d)+(n.r?'休符':'音符');
 const quiet=n.r?' disabled':'';
 const step=(op,arrow,label)=>b(op,'<b>'+arrow+'</b> 半音',false,label).replace('<button','<button'+quiet);
 const pick=(rest,label)=>'<button type="button" data-do="kind:'+(rest?'rest':'note')+'" class="'+(!n.slot&&!!n.r===rest?'current':'')+'" aria-pressed="'+(!n.slot&&!!n.r===rest)+'">'+label+'</button>';
 const next=u.duration||2;
 const body=familySections(family).map(([title,items])=>'<h4>'+title+'</h4><div class="signs">'+items.map(x=>signButton(x,pressed(x[1],n,measure,c,at,u))).join('')+'</div>').join('');
 const extra=family===11?voicePanel(measure,lane,pos)+(c.bars?'<p class="hint">'+esc((n.chord??[]).map(name).join('・'))+'</p>':''):
   family===13?'<div class="draft-editor"></div>':'';
 return '<aside class="palette'+(u.folded?' folded':'')+'"><div class="focus"><div class="row between"><small>第'+(at+1)+'小節　'+beat+'拍目'+(c.sourceHash&&n.u==null?'　横位置は推定':'')+'</small></div>'+
  '<div class="pitch-row">'+b('rhythm',kind+' ▾',false,'選択した音価を変更','kind-chip')+'<strong>'+(n.slot?'':n.r?'':name(n))+'</strong>'+step('semi:-1','↓','半音下げる')+step('semi:1','↑','半音上げる')+b('foldPane',u.folded?'詳細 ▴':'畳む ▾',false,'','fold-pane')+'</div></div>'+
  '<div class="input-row"><div class="kind-pair" role="group" aria-label="選択中の種類">'+pick(false,'音符')+pick(true,'休符')+'</div>'+b('nextUnit','次 '+lengthName(next)+' ▾',false,'次に入力する音価')+b('addNext',n.slot?'＋ 音符を入力':'＋ 次の音',false,'','append-note')+'</div>'+
  '<div class="voice-row"><span class="v'+lane+'">声部'+lane+' 固定</span>'+voiceKeys(lane)+b('soloVoice',u.soloVoice?'声部'+lane+'のみ ✓':'この声部のみ',!!u.soloVoice,'選択声部のみ表示')+b('tint',u.tint===false?'色分け':'色分け ✓',u.tint!==false,'声部の色分け')+'</div>'+
  decisions+'<div class="details">'+(!n.slot&&(n.r||family===0)?'<h4>'+(n.r?'音を入れる（この休符と同じ長さ）':'音名')+'</h4>'+nameKeys(n):'')+'<h3>'+families[family]+'</h3>'+(tips[family]?'<p class="hint">'+tips[family]+'</p>':'')+extra+body+'<p class="hint">記号の名前は長押しでも確認できます。</p></div></aside>';
}
import {rowsFrom,concertSheet} from './engraving.mjs';
export function board(c,u,at,j,start,view,ready){
 const ids=u.printed?.ids??c.bars.map((_,i)=>i),folds=u.printed?.folds;
 const list=[],cuts=[],staves=rowsFrom(ids,c.measures,Math.max(0,ids.indexOf(start)),u.cols,u.rows,u.sourceBreaks,u.own);
 const display=u.concert&&view==='edit'?concertSheet(c):c;
 const heads=new Set(staves.map(r=>r[0]));
 function highlight(i,x,y,w,h){
   if(u.cutting){
     const rows=u.cutting==='rows',page=u.sheets?.get(i),on=rows?!!page:heads.has(i);
     return '<button type="button" data-do="cutBar:'+i+'" class="range-pick cut-pick'+(on?' cut-on':'')+(rows?' cut-rows':'')+'" aria-pressed="'+on+'" style="left:'+x*100+'%;top:'+y*100+'%;width:'+w*100+'%;height:'+h*100+'%" aria-label="第 '+(i+1)+' 小節から新しい'+(rows?'ページ':'行')+'">'+(page&&(rows||page.k>1)?'<i class="pg'+(page.over?' over':'')+'">'+page.name+'</i>':on?'<i>行</i>':'')+'</button>';
   }
   const selected=Array.from({length:folds?.get(i)??1},(_,k)=>i+k).some(x=>u.highlight?.has(x)),pick=u.workspace==='practice'&&u.pick!=null;
   if(!selected&&!pick)return '';
   const style='left:'+x*100+'%;top:'+y*100+'%;width:'+w*100+'%;height:'+h*100+'%';
   if(pick)return '<button type="button" data-do="pickBar:'+i+'" class="range-pick'+(selected?' chosen':'')+'" style="'+style+'" aria-label="第 '+(i+1)+' 小節を選ぶ"></button>';
   return '<span class="range-highlight" data-range="'+i+'" style="'+style+'"></span>';
 }
 // Each open question is drawn where it is on the score, with its kind in words.
 const asked=u.workspace==='correct'&&!u.stand?issues(c):new Map();
 function question(i,x,y,w,h,tag){
   const p=asked.get(i),picked=!!u.picks&&i>=u.picks[0]&&i<=u.picks[1];
   if(!p&&!picked)return '';
   return '<div class="ask-box'+(p?' kind-'+p.kind:'')+(i===at?' now':'')+(picked?' picked':'')+'" data-issue="'+i+'" style="left:'+x*100+'%;top:'+y*100+'%;width:'+w*100+'%;height:'+h*100+'%">'+
     (p&&tag&&!u.strip?'<button type="button" data-do="issue:'+i+'" aria-label="第 '+(i+1)+' 小節の確認　'+badge(p.kind)+'">'+badge(p.kind)+'</button>':'')+'</div>';
 }
 const fitWidth=(g,minimum)=>'max-width:'+Math.round(g.w*1.65*(u.zoom||1))+'px;min-width:'+Math.round(minimum*.64*(u.zoom||1))+'px';
 const leastWidth=g=>rawRows.size?g.w:g.w-g.bars.reduce((delta,b)=>delta+b.width-b.natural,0);
 // Measures to pick, and a place between any two of them for a missing one.
 function strip(g){
   const plus=(i,x)=>'<button type="button" class="bar-plus'+(x<g.w*.03?' edge-l':x>g.w*.97?' edge-r':'')+'" data-do="blankAt:'+i+'" style="left:'+x/g.w*100+'%" aria-label="第 '+(i+1)+' 小節として空の小節を差し込む" title="ここに空の小節を差し込む">＋</button>',last=g.bars.at(-1);
   return '<div class="bar-strip" style="'+fitWidth(g,leastWidth(g))+'">'+g.bars.map(q=>{
     const picked=!!u.picks&&q.i>=u.picks[0]&&q.i<=u.picks[1],p=asked.get(q.i);
     return '<button type="button" class="bar-chip'+(picked?' on':'')+(q.i===at?' now':'')+(p?' kind-'+p.kind:'')+'" data-do="bar:'+q.i+'" aria-pressed="'+picked+'" style="left:'+q.x/g.w*100+'%;width:'+q.w/g.w*100+'%"><b>'+(q.i+1)+(q.restSpan>1?'–'+(q.i+q.restSpan):'')+'</b>'+(p?'<i>'+badge(p.kind)+'</i>':'')+'</button>';
   }).join('')+g.bars.map(q=>plus(q.i,q.x)).join('')+plus(last.i+(last.restSpan||1),last.x+last.w)+'</div>';
 }
 // Equal scale for every visible system, including a short last row.
 // Do not let an editing minimum or the end of a line stretch an image.
 const rawRows=new Map(),sourceWidths=new Map(),sourceParts=new Map();
 if(ready&&c.file&&u.layout!=='page'){
   for(const i of staves.flat()){
     const m=c.measures[i];
     const boxes=m.regions.length?m.regions:u.workspace==='correct'&&m.candidates[0]?.origin==='yui'?m.candidates:[];
     if(!boxes.length)continue;
     const widths=boxes.map(r=>10*r.w*(pageRatio(r.page)||r.pageRatio)/r.staffSpace);
     const total=widths.reduce((a,b)=>a+b,0);
     if(!Number.isFinite(total)||total<=0)continue;
     sourceWidths.set(i,total);
     sourceParts.set(i,reflowFragments(boxes,widths,total));
   }
   if(sourceWidths.size){
     for(const ids of staves)rawRows.set(ids,layout(c,ids,u.cols,{...u,sourceWidths,sourceParts}));
     const width=Math.max(...[...rawRows.values()].map(g=>g.w));
     for(const g of rawRows.values())g.w=width;
   }
 }
 function row(ids,source){
 const layer=source?'source':'edit',raw=source&&(!!c.file||ids.some(i=>c.measures[i].regions.length||!c.ref?.[c.measures[i].sampleIndex]));
 const sheet=source&&!raw?{measures:c.measures,bars:c.measures.map(m=>c.ref[m.sampleIndex]??m.events),meters:c.measures.map(()=>'4/4'),clefs:c.measures.map(()=>c.bass)}:display;
 const g=rawRows.get(ids)??layout(sheet,ids,u.cols,u);
 if(!source&&u.workspace==='correct')g.solo=!!u.soloVoice;
 if(!source&&u.workspace==='correct'&&u.lane>1)g.focus={voice:u.lane,index:u.laneIndex||0};
 let svg=system(sheet,g,at,j,source);
 if(raw){
 const pieces=g.bars.map(({i,left,width})=>{
 const m=c.measures[i];
 const preview=!m.regions.length&&u.workspace==='correct'&&m.candidates[0]?.origin==='yui';
 if(!ready||(!preview&&!m.regions.length&&m.sampleIndex==null))
   return '<div style="left:'+left/g.w*100+'%;width:'+width/g.w*100+'%">'+b('map:'+i,(i+1)+' ・範囲を指定')+'</div>';
 const parts=sourceParts.get(i)??fragments(preview?m.candidates:m.regions.length?m.regions:[region(sampleBox(m.sampleIndex),'sample')]);
 return parts.map(({region:box,start,end})=>{
 const r=padded(box,u.margin??0);
 const cut=cuts.push({region:r,index:m.sampleIndex})-1;
 const top=g.line-40-(r?(r.staffTop-r.y)*10/r.staffSpace:50);
 const height=r?r.h*10/r.staffSpace:140;
 const prev=c.measures[i-1]?.regions.at(-1);
 const boundary=start>0||(prev&&(prev.page!==r.page||Math.abs(r.staffTop-prev.staffTop)>2*r.staffSpace));
 return '<div class="'+(boundary?'staff-break':'')+(preview?' draft-frame':'')+'" style="left:'+(left+start*width)/g.w*100+'%;width:'+width*(end-start)/g.w*100+'%;top:'+top/g.h*100+'%;height:'+height/g.h*100+'%"><canvas data-cut="'+cut+'"></canvas></div>';
 }).join('')
 }).join('');
 const prefix=g.bars.map(bar=>prefixGlyphs(c,bar,g.line)).join('');
 svg='<div class="slices">'+pieces+'</div><svg class="system overlay" viewBox="0 0 '+g.w+' '+g.h+'"><g fill="#7261bb" font-family="Georgia,serif" text-anchor="middle" class="prefix">'+prefix+'</g><g class="marks"></g></svg>';
 }
 list.push({g,layer});
 if(view!=='overlay'||!source)svg+=g.bars.map(bar=>highlight(bar.i,bar.x/g.w,.04,bar.w/g.w,.92)).join('');
 if(view!=='overlay'||!source)svg+=g.bars.map(bar=>question(bar.i,bar.x/g.w,.02,bar.w/g.w,.96,view!=='both'||source===(asked.get(bar.i)?.kind==='frame'))).join('');
 return '<div class="line '+layer+(raw?' raw':'')+'" style="'+fitWidth(g,leastWidth(g))+'">'+(view==='both'?'<span class="rowtag">'+(source?'原譜':'編集譜')+'</span>':'')+svg+'</div>'
 }
 if(u.layout==='page'&&ready){
   function pageLayer(layer,page){
     let bars='';
     c.measures.forEach((m,i)=>{
       if(u.printed&&u.printed.heads[i]!==i)return;
       const regions=m.regions.length?m.regions:m.sampleIndex!=null?[region(sampleBox(m.sampleIndex),'sample')]:[];
       if(!regions.length)for(const r of m.candidates)if(r.page===page)bars+=question(i,r.x,r.y,r.w,r.h,true);
       for(const {region:r,start,end} of fragments(regions)){
         if(r.page!==page)continue;
         bars+=highlight(i,r.x,r.y,r.w,r.h)+question(i,r.x,r.y,r.w,r.h,start===0);
         const g=layout(c,[i],1,{printed:u.printed}),bar=g.bars[0];
         const box=[bar.left+start*bar.width,g.line-40+(r.y-r.staffTop)*10/r.staffSpace,bar.width*(end-start),r.h*10/r.staffSpace].join(' ');
         const [,cy,,ch]=box.split(' ');
         // Signs may overflow the frame, the touch areas must not.
         const svg=layer==='edit'?system(c,g,at,j).replace(/(<rect class="hit[^>]*?) y="[^"]*"( width="[^"]*") height="[^"]*"/g,(_,a,w)=>a+' y="'+cy+'"'+w+' height="'+ch+'"'):'<svg class="system"><g class="marks"></g></svg>';
         bars+=svg.replace(/<svg /,'<svg preserveAspectRatio="none" style="left:'+r.x*100+'%;top:'+r.y*100+'%;width:'+r.w*100+'%;height:'+r.h*100+'%" ').replace(/ viewBox="[^"]*"/,'').replace('<svg ','<svg viewBox="'+box+'" ');
         list.push({g,layer});
       }
     });
     return '<div class="original-page '+layer+'"><canvas class="original" data-page-number="'+page+'"'+(u.scroll?' style="aspect-ratio:'+(pageRatio(page)||c.measures.flatMap(m=>m.regions).find(r=>r.page===page)?.pageRatio||.707)+'"':'')+'></canvas>'+bars+'<svg class="page-ink marks" viewBox="0 0 1000 1000" preserveAspectRatio="none"></svg></div>';
   }
   const sheet=page=>view==='both'?pageLayer('source',page)+pageLayer('edit',page):pageLayer(view==='source'?'source':'edit',page);
   if(u.scroll)return {html:Array.from({length:pages()},(_,i)=>sheet(i+1)).join(''),list,cuts};
   let html=sheet(u.page);
   if(spread(u)===2&&u.page<pages())html='<div class="spread">'+html+pageLayer('source',u.page+1)+'</div>';
   return {html,list,cuts};
 }
 const spacing=ids=>{
   const formats=ids.map(i=>c.measures?.[i]?.format??{});
   const below=formats.find(f=>f.fixed!=null)?.fixed??Math.max(...formats.map(f=>f.below??0));
   return 'padding-top:'+Math.max(...formats.map(f=>(f.above??0)+(f.vertical??0)))+'px;padding-bottom:'+below+'px';
 };
 const html=(u.insert&&u.mode==='input'?'<small>挿入モード</small>':'')+(display!==c?'<small>実音表示</small>':'')+staves.map(ids=>{const body=(view!=='edit'?row(ids,true):'')+(view!=='source'?row(ids,false):'');return (u.strip&&u.workspace==='correct'?strip(list.at(-1).g):'')+'<div style="'+spacing(ids)+'" class="pair '+(view==='overlay'?'stacked':'')+'">'+body+'</div>'}).join('');
 const margin=c.notes.filter(a=>a.page&&shown(a,u)).length;
 return {html:(margin&&u.visible?'<small class="hint">原譜ページの書き込み '+margin+' 件</small>':'')+html,list,cuts}
}
export function steppers(u){
 const counter=(key,label,val)=>'<span class="counter">'+b('size:'+key+':-1','−',false,label+'を減らす')+'<strong>'+val+label+'</strong>'+b('size:'+key+':1','＋',false,label+'を増やす')+'</span>';
 return '<div class="row dimensions">'+counter('cols','小節',u.cols)+' × '+counter('rows','行',u.rows)+'</div>'
}
/** 練習番号へ. Only where the score has some. */
function signs(c,at){
 const l=c.measures.flatMap((m,i)=>m.rehearsal?[[i,m.rehearsal]]:[]);if(!l.length)return '';if(l[0][0])l.unshift([0,'冒頭']);const now=l.findLast(([i])=>i<=at)?.[0]??0;
 return '<select id="mark" aria-label="練習番号へ移る">'+l.map(([i,t])=>'<option value="'+i+'"'+(i===now?' selected':'')+'>'+(i||t==='冒頭'?esc(t):'冒頭　'+esc(t))+'　'+(i+1)+'小節</option>').join('')+'</select>';
}
export function transport(c,u,start,count,bpm,loop,tick){
 const end=Math.min(start+count,c.bars.length);
 const range=u.workspace==='practice'?b('pick',u.pick==null?u.rehearse?.label||'範囲選択':u.pick<0?'始点を押す':'終点を押す',u.pick!=null,'譜面で反復範囲を選ぶ','pick-range'):'';
 const goal=u.rehearse?.target;
 const tempo='<div class="tempo-buttons">'+b('bpm:-2','−',false,'テンポを下げる')+'<b id="tempo">♩ = '+bpm+'</b>'+
   (goal?'<small>目標 '+goal+' の '+Math.round(100*bpm/goal)+'%</small>':'')+b('bpm:2','＋',false,'テンポを上げる')+'</div>';
 return '<div class="transport row">'+b('play','▶ 再生',false,'再生と停止','play')+b('route','演奏順',u.route)+'<small class="route-now"></small>'+b('playSettings',esc(u.tone?.name||'音源')+(u.rate&&u.rate!==100?' ×'+u.rate+'%':'')+' ・ '+(u.rehearse?.label||'曲末まで'),false,'音源と再生範囲')+range+
   (range?b('study:0','研究',false,'音と奏法・苦手マップ・録音比較','study-mobile'):'')+tempo+
   b('loop','反復',loop)+(u.rehearse?b('unpin',range?'固定を解除':u.rehearse.label+' ×',true,'再生範囲の固定を解除'):b('hear','前後を聴く'))+
   b('practicePlan','範囲・テンポ'+(u.rehearse?.id?' '+u.rehearse.completed+' 回':''))+b('tick','拍音',tick)+
   '<input id="speed" type="range" min="36" max="192" aria-label="テンポ" value="'+bpm+'"><span class="push"></span>'+signs(c,start)+'<div class="row unit">送り'+tabs('unit',[['bar','小節'],['row','行'],['page','ページ']],u.unit)+'</div><div class="row jump">'+b('prev','前へ')+'<input id="jump" aria-label="開始小節" type="number" value="'+(start+1)+'" min="1" max="'+c.bars.length+'"> 〜 '+end+' / '+c.bars.length+b('next','次へ')+'</div></div>'
}
