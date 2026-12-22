import {techniques,symbols} from './expression.mjs';
import {voicePanel} from './voices.mjs';
import {sampleBox,pages,pageRatio} from './paper.mjs';
import {openReview,summary,outstanding} from './rehearsal.mjs';
import {padded,spread} from './reader.mjs';
import {region,fragments,reflowFragments} from './alignment.mjs';
import {esc,name} from './score.mjs';
import {sum,groups,dynamics,meters,dotted,baseDuration,marksOf} from './model.mjs';
import {system,layout,prefixGlyphs} from './system.mjs';
import {colors,inkGroups,shown,strokeStyle} from './ink.mjs';
export const button=(op,s,on=false,title='',cls='')=>'<button type="button" data-do="'+op+'" class="'+cls+(on?' on':'')+'" '+(title?'aria-label="'+esc(title)+'" title="'+esc(title)+'"':'')+'>'+s+'</button>';
const b=button;
function icon(d){
 const dot=dotted(d)?'<circle cx="22" cy="18" r="1.6"/>':'';
 d=baseDuration(d);
 const lines=d<=1?Array.from({length:1+Math.log2(1/d)},(_,k)=>'<path d="M15 '+(2+4*k)+'q12 6 5 13q1 -5 -5 -6Z"/>').join(''):'';
 return '<svg viewBox="0 0 26 28" width="24" height="27" fill="currentColor" aria-hidden="true"><ellipse cx="10" cy="'+(d===8?15:21)+'" rx="5.3" ry="3.5" fill="'+(d>=4?'none':'currentColor')+'" stroke="currentColor" stroke-width="1.7" transform="rotate(-20 10 '+(d===8?15:21)+')"/>'+(d===8?'':'<path d="M15 20V2" stroke="currentColor" stroke-width="1.7"/>')+lines+dot+'</svg>'
}
export const lengths=[[8,'全音符'],[6,'付点二分音符'],[4,'二分音符'],[3,'付点四分音符'],[2,'四分音符'],[1.5,'付点八分音符'],[1,'八分音符'],[.75,'付点十六分音符'],[.5,'十六分音符'],[.25,'三十二分音符'],[.125,'六十四分音符']];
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
export function palette(c,u,at,j){
 const measure=c.measures?.[at]??{};
 const row=u.lane>1?measure.layers?.[u.lane]??[]:c.bars[at];
 const pos=u.lane>1?Math.max(0,Math.min(row.length-1,u.laneIndex||0)):j;
 const n=row[pos]??{slot:true,r:true,d:u.duration||2};
 const actions='<div class="row review-tools">'+b('route','演奏順')+b('routeEdit','反復・ジャンプ')+b('hear','前後を聴く')+b('magnify','原譜ルーペ')+b('yui','結に依頼')+'</div>'+
   (measure.candidates?.length?'<div class="row review-tools">'+(!measure.regions.length?b('useFrame','候補枠を採用'):'')+b('skipFrame','候補枠を外す')+'</div>':'');
 const concerns=c.measures?outstanding(c,measure):[];
 const currentIssue=concerns.length&&measure.review&&measure.review.job===c.measures.find(b=>b.recognition)?.recognition.id&&!measure.review?.changes.length;
 const decisions=(concerns.length?'<div class="review-tools">原譜未確認　'+esc(concerns.join(' ・ '))+b('reviewedSource','原譜で確認した')+'</div>':'')+(measure.review&&!currentIssue?'<div class="review-tools">'+esc(summary(measure))+(openReview(measure)?
   '<div class="row">'+(measure.review.changes.length?b('decision:accepted','採用'):'')+b('decision:held','保留')+b('decision:kept',measure.review.changes.length?'このまま':'確認した')+'</div>':'')+'</div>':'');
 const grid=(key,list,now,cls='')=>'<div class="cells '+cls+'">'+list.map(([v,s,t])=>b(key+':'+v,s,key==='art'?marksOf(n).includes(v):v===now,t||'')).join('')+'</div>';
 const group=(label,body,open=true)=>'<details '+(open?'open':'')+'><summary>'+label+'</summary>'+body+'</details>';
 const beat=+(1+sum(row.slice(0,pos))/2).toFixed(2);
 return '<aside class="palette"><div class="focus"><div class="row between"><small>第'+(at+1)+'小節　'+beat+'拍目'+(c.sourceHash&&n.u==null?'　横位置は推定':'')+'</small>'+b('more','この楽譜')+'</div><div class="row between"><strong>'+(n.slot?'未入力':name(n))+'</strong>'+b('step:-1','‹',false,'前の音')+b('step:1','›',false,'次の音')+b('palette','×',false,'校訂欄を閉じる')+'</div></div>'+
 group('音高 ・ 臨時記号','<div class="cells sym">'+b('semi:-1','↓',false,'半音下げる')+b('semi:1','↑',false,'半音上げる')+b('respell','異名')+'</div>'+grid('alt',[[-1,'♭','フラット'],[0,'♮','ナチュラル'],[1,'♯','シャープ']],n.r?null:n.a,'sym'))+
 (measure.events?voicePanel(measure,u.lane||1,pos):'')+(u.lane===1?'<div class="row">'+b('rangeSelect','範囲選択',!!u.rangeId)+b('rangeMeasure','小節全体')+(u.rangeId?b('beam:join','連桁を結ぶ')+b('beam:break','切る')+b('beam:auto','自動'):'')+'</div>':row.length?'<div class="row">'+b('rangeSelect','音型の範囲選択',!!u.rangeId)+'</div>':'')+decisions+actions+'<div class="draft-editor"></div>'+group('音価','<div class="cells">'+lengths.slice().reverse().map(([d,t])=>b('dur:'+d,icon(d),d===(u.mode==='input'?u.duration:n.d),t)).join('')+b('rest','休',n.r,'休符と音符を切り替え')+'</div>')+
 group('つながり ・ 入力','<div class="cells wide">'+b('tie','タイ',n.tie)+b('slur',u.laneSlur&&u.lane>1?'終点を選び再度押す':'スラー',!!n.slur||!!u.from||!!u.laneSlur)+b('triplet','3連符',!!n.tri)+b('mode:input','音符入力',u.mode==='input')+'</div>')+
 group('演奏指示・奏法',grid('words',techniques.map(x=>[x,x]),n.words,'wide')+b('words','譜表テキスト')+b('tempoMark','速度指定')+b('cue','キュー音符',n.cue,'キュー音符。和音全体と前後打音を含め、選択音・範囲を通常の演奏と奏者の音数から除外')+b('pair','2音間トレモロ',!!n.pair)+b('tremolo:4','64分トレモロ',n.tremolo===4),false)+
 group('符頭・弦・歌詞',grid('head',Object.entries(symbols),n.head,'wide')+grid('string',[1,2,3,4,5,6].map(x=>[x,x+'弦']),n.string)+b('fret','フレット')+b('lyric','歌詞')+b('break:system','改段')+b('break:page','改ページ'),false)+
 group('強弱記号',grid('dyn',dynamics.slice(1).map(t=>[t,t]),n.dyn,'dynamics')+grid('wedge',[['crescendo','＜','クレッシェンド'],['diminuendo','＞','ディミヌエンド']],n.wedge,'wide'))+
 group('アーティキュレーション',grid('art',[['staccato','•','スタッカート'],['tenuto','–','テヌート'],['accent','>','アクセント'],['strong-accent','∧','マルカート'],['staccatissimo','▾','スタッカティッシモ'],['fermata','𝄐','フェルマータ']],n.art,'sym'))+
 group('装飾音・装飾記号',grid('grace',[[1,'上の前打音'],[-1,'下の前打音']],n.grace,'wide')+grid('art',[['trill','tr','トリル'],['turn','∽','ターン'],['mordent','⌁','モルデント']],n.art,'sym'))+
 group('弓順・'+(c.bass?'ポジション':'運指'),grid('bow',[['down-bow','Π 下げ弓'],['up-bow','∨ 上げ弓']],n.bow,'wide')+grid('finger',(c.bass?'1234567':'01234').split('').map(s=>[s,s]),n.finger))+
 group('拍子・音部記号',grid('meter',[...new Set([...Object.keys(meters),c.meters[at]])].map(t=>[t,t]),c.meters[at])+b('customMeter','拍子を作る')+grid('clef',[[0,'ト音'],[1,'ヘ音']],measure.cLine||measure.clefShift?null:+c.clefs[at],'wide')+grid('staffClef',[['C3','アルト'],['C4','テノール']],measure.cLine?'C'+measure.cLine:null,'wide')+'<small>選択小節のみ変更</small>')+
 group('和音',grid('chord',[2,3,4,5,6,7,8].map(k=>[k,k+'度']))+b('clearChord','追加音を外す')+'<p>'+esc((n.chord??[]).map(name).join('・'))+'</p>',false)+
 group('小節と記号','<div class="cells wide">'+b('restGroup','長休符')+b('rehearsal','練習番号')+b('expand','反復展開',u.expand)+b('repeat:start','反復開始',measure.repeatStart)+b('repeat:end','反復終了',!!measure.repeatEnd)+b('alt:-2','♭♭')+b('alt:2','×',false,'ダブルシャープ')+b('courtesy','括弧付き',n.courtesy)+b('tremolo:'+(((n.tremolo||0)+1)%4),'トレモロ '+(n.tremolo||0))+'</div>',false)+
 group('調号',grid('key',[0,1,2,3,4,5,6,7,-1,-2,-3,-4,-5,-6,-7].map(k=>[k,k?(k>0?'♯':'♭')+Math.abs(k):'♮']),c.measures?.[at]?.fifths??0)+'<small>選択小節の調号を変更し、音高を維持します。</small>',false)+'</aside>'
}
import {regroup,concertSheet} from './engraving.mjs';
export function board(c,u,at,j,start,view,ready){
 const ids=u.printed?.ids??c.bars.map((_,i)=>i),folds=u.printed?.folds;
 const list=[],cuts=[],staves=regroup(groups(ids.indexOf(start),ids.length,u.cols,u.rows).map(row=>row.map(i=>ids[i])),c.measures);
 const display=u.concert&&view==='edit'?concertSheet(c):c;
 function highlight(i,x,y,w,h){
   const selected=Array.from({length:folds?.get(i)??1},(_,k)=>i+k).some(x=>u.highlight?.has(x)),pick=u.workspace==='practice'&&u.pick!=null;
   if(!selected&&!pick)return '';
   const style='left:'+x*100+'%;top:'+y*100+'%;width:'+w*100+'%;height:'+h*100+'%';
   if(pick)return '<button type="button" data-do="pickBar:'+i+'" class="range-pick'+(selected?' chosen':'')+'" style="'+style+'" aria-label="第 '+(i+1)+' 小節を選ぶ"></button>';
   return '<span class="range-highlight" data-range="'+i+'" style="'+style+'"></span>';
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
 const minimum=rawRows.size?g.w:g.w-g.bars.reduce((delta,b)=>delta+b.width-b.natural,0);
 return '<div class="line '+layer+(raw?' raw':'')+'" style="max-width:'+Math.round(g.w*1.65*(u.zoom||1))+'px;min-width:'+Math.round(minimum*.64*(u.zoom||1))+'px">'+(view==='both'?'<span class="rowtag">'+(source?'原譜':'編集譜')+'</span>':'')+svg+'</div>'
 }
 if(u.layout==='page'&&ready){
   function pageLayer(layer,page){
     let bars='';
     c.measures.forEach((m,i)=>{
       if(u.printed&&u.printed.heads[i]!==i)return;
       const regions=m.regions.length?m.regions:m.sampleIndex!=null?[region(sampleBox(m.sampleIndex),'sample')]:[];
       for(const {region:r,start,end} of fragments(regions)){
         if(r.page!==page)continue;
         bars+=highlight(i,r.x,r.y,r.w,r.h);
         const g=layout(c,[i],1,{printed:u.printed}),bar=g.bars[0];
         const box=[bar.left+start*bar.width,g.line-40+(r.y-r.staffTop)*10/r.staffSpace,bar.width*(end-start),r.h*10/r.staffSpace].join(' ');
         const svg=layer==='edit'?system(c,g,at,j):'<svg class="system"><g class="marks"></g></svg>';
         bars+=svg.replace(/<svg /,'<svg preserveAspectRatio="none" style="left:'+r.x*100+'%;top:'+r.y*100+'%;width:'+r.w*100+'%;height:'+r.h*100+'%" ').replace(/ viewBox="[^"]*"/,'').replace('<svg ','<svg viewBox="'+box+'" ');
         list.push({g,layer});
       }
     });
     return '<div class="original-page '+layer+'"><canvas class="original" data-page-number="'+page+'"></canvas>'+bars+'<svg class="page-ink marks" viewBox="0 0 1000 1000" preserveAspectRatio="none"></svg></div>';
   }
   let html=view==='both'?pageLayer('source',u.page)+pageLayer('edit',u.page):pageLayer(view==='source'?'source':'edit',u.page);
   if(spread(u)===2&&u.page<pages())html='<div class="spread">'+html+pageLayer('source',u.page+1)+'</div>';
   return {html,list,cuts};
 }
 const spacing=ids=>{
   const formats=ids.map(i=>c.measures?.[i]?.format??{});
   const below=formats.find(f=>f.fixed!=null)?.fixed??Math.max(...formats.map(f=>f.below??0));
   return 'padding-top:'+Math.max(...formats.map(f=>(f.above??0)+(f.vertical??0)))+'px;padding-bottom:'+below+'px';
 };
 const html=(u.insert&&u.mode==='input'?'<small>挿入モード</small>':'')+(display!==c?'<small>実音表示</small>':'')+staves.map(ids=>'<div style="'+spacing(ids)+'" class="pair '+(view==='overlay'?'stacked':'')+'">'+(view!=='edit'?row(ids,true):'')+(view!=='source'?row(ids,false):'')+'</div>').join('');
 const margin=c.notes.filter(a=>a.page&&shown(a,u)).length;
 return {html:(margin&&u.visible?'<small class="hint">原譜ページの書き込み '+margin+' 件</small>':'')+html,list,cuts}
}
export function steppers(u){
 const counter=(key,label,val)=>'<span class="counter">'+b('size:'+key+':-1','−',false,label+'を減らす')+'<strong>'+val+label+'</strong>'+b('size:'+key+':1','＋',false,label+'を増やす')+'</span>';
 return '<div class="row dimensions">'+counter('cols','小節',u.cols)+' × '+counter('rows','行',u.rows)+'</div>'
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
   '<input id="speed" type="range" min="36" max="192" aria-label="テンポ" value="'+bpm+'"><span class="push"></span><div class="row unit">送り'+tabs('unit',[['bar','小節'],['row','行'],['page','ページ']],u.unit)+'</div><div class="row jump">'+b('prev','前へ')+'<input id="jump" aria-label="開始小節" type="number" value="'+(start+1)+'" min="1" max="'+c.bars.length+'"> 〜 '+end+' / '+c.bars.length+b('next','次へ')+'</div></div>'
}
