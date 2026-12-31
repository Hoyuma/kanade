import {catalogOp} from './expression.mjs';
import catalog from './catalog.mjs';
import {jobLabel} from './job-ui.mjs';
import {tabs as draftTabs} from './job-drafts.mjs';
import {openReview,summary,outstanding,reviewAudit} from './rehearsal.mjs';
import {pendingChecks} from './checks.mjs';
import {barTools,kinds} from './issues.mjs';
import {esc,midi} from './score.mjs';
import {button as b,inkTools,voiceKeys} from './ui.mjs';
import {noteSign,glyph,durations,familyTabs} from './palettes.mjs';
import {dynamics,meters} from './model.mjs';
import {staff} from './staff.mjs';
import {spread} from './reader.mjs';
import {strokeStyle} from './ink.mjs';

import {kindTabs} from './music-shelf.mjs';
const modes=[['practice','練習'],['correct','校訂'],['ink','書き込み']];
const nav=(active,phone=false)=>'<nav class="'+(phone?'bottom':'modes')+'" aria-label="この楽譜の画面">'+
 modes.map(([k,t])=>b('workspace:'+k,t,k===active)).join('')+'</nav>';
const brand=b('recent','奏',false,'最近開いた楽譜','seal');

// The shelf holds both kinds of music. A song that is open shows only its own screens.
export function top(c,u,at,tab,status,kind='score'){
 if(tab!=='desk')return brand+kindTabs(['shelf','sync'].includes(tab)?kind:'')+'<div class="push"></div><div class="shelf-top">'+
   (c?b('back','‹ '+esc(c.title)+'に戻る'):'')+b('library','音楽棚',tab==='shelf')+b('player','プレイヤー',tab==='player')+b('syncAll','同期と保存',tab==='sync')+b('preferences','設定')+'</div>';
 return b('library','‹ <span>棚</span>',false,'音楽棚へ戻る','to-shelf')+brand+'<div class="song"><strong>'+esc(c.title)+'</strong><small>'+esc(c.part)+' · 第 '+(at+1)+' 小節</small></div>'+
   nav(u.workspace)+'<div class="actions">'+b('checks','要確認 '+reviews(c).length,false,'確認リスト','checks')+
   '<small class="state">'+esc(status)+'</small>'+b('stand','⛶ <span>全画面</span>',false,'全画面','to-full')+b('commands','⌕ <span>コマンド</span>',false,'コマンド Ctrl+Shift+K')+b('preferences','設定')+'</div>';
}
// Original pages need their page controls, so that layout opens them itself.
export const viewOpen=u=>u.viewbar??u.layout==='page';
// The correction toolbar keeps frequent entries still while families scroll.
// On a phone the families live in the panel below the score, and the strip above
// it plays: the bar of the player gives its place to the notes.
const slim=()=>innerWidth<=740&&innerHeight>510;
const familyRow=u=>'<div class="familybar"><div class="families" role="group" aria-label="コマンドの分類">'+familyTabs(u.family||0)+'</div>'+b('families','全分類 ▾')+'</div>';
/** The one panel of 校訂: what to check, and the four kinds of repair. body: the signs. */
export function sidePanel(c,u,at,body,{why='',ready=false}={}){
 const tab=u.panel??'signs',left=reviews(c).length,now=tab==='signs'&&!(u.family||0)?'notes':tab;
 const tabs='<nav class="panel-tabs" aria-label="直すもの">'+[['check','確認'],...Object.entries(kinds).map(([k,[t]])=>[k,t])].map(([k,t])=>k==='frame'&&!ready?'':'<button type="button" data-do="panel:'+k+'" class="'+(now===k?'on':'')+'" aria-pressed="'+(now===k)+'">'+t+(k==='check'&&left?' <i>'+left+'</i>':'')+'</button>').join('')+b('palette','×',false,'校訂欄を閉じる','close-pane')+'</nav>';
 if(tab==='check'||tab==='bars')return '<aside class="palette side-'+tab+'">'+tabs+'<div class="details">'+(tab==='check'?'<div class="inspector inside">'+draftTabs(checkList(c,at)+b('yui','結に依頼'))+'</div>':barTools(c,at,u.picks,why))+'</div></aside>';
 return body.replace(/^<aside[^>]*>/,open=>open+tabs+(slim()?familyRow(u):''));
}
function keybar(c,u,at,view){
 const m=c.measures[at],row=u.lane>1?m.layers?.[u.lane]??[]:m.events;
 const n=row[u.lane>1?u.laneIndex||0:u.event||0],now=!n||n.slot||u.mode==='input'?u.duration:n.d;
 const tool=(op,face,label,on=false,cls='')=>'<button type="button" data-do="'+op+'" class="'+cls+(on?' on':'')+'" aria-label="'+label+'" data-tip="'+label+'" aria-pressed="'+!!on+'">'+face+'</button>';
 return '<div class="command keybar">'+(slim()?b('play','▶ 再生',false,'再生と停止','play')+'<small class="route-now"></small>'+b('prev','‹',false,'前へ')+b('next','›',false,'次へ'):'')+b('commands','⌕ <span>検索</span>',false,'コマンド検索 Ctrl+Shift+K')+b('undo','↶ <span>取消</span>',false,'取り消す')+b('redo','↷',false,'やり直す')+'<i></i>'+
   durations.slice(2).map(([d,t])=>tool('dur:'+d,noteSign(d),t,now===d,'note-key')).join('')+b('rhythm','音価 ▾',false,'音価・付点・連符')+tool('rest',glyph(0xe4e5),'音符と休符を切り替え',!!n?.r&&!n.slot,'note-key')+
   b('family:1','連符 ▾',u.family===1)+b('family:3','反復 ▾',u.family===3)+'<i></i><span class="voice-keys"><small>声部</small>'+voiceKeys(u.lane||1)+'</span><i></i>'+
   b('viewbar','表示 '+(viewOpen(u)?'▴':'▾'),viewOpen(u),'原譜・編集譜の表示と配置')+b('view:overlay','原譜と重ねる',view==='overlay')+b('sidebar','確認リスト',!!u.palette&&u.panel==='check')+b('barMode','小節',!!u.strip,'小節を選んで分ける・まとめる・足す')+b('fixView','集中',false,'校訂に集中する表示')+b('yui','結の結果')+
   '<span class="push"></span>'+b('rangeSelect',u.rangeId?'範囲選択中':'範囲選択',!!u.rangeId)+b('rangeMeasure','小節全体')+b('more','この楽譜')+'</div>'+(slim()&&u.palette?'':familyRow(u));
}
function selectionLine(c,u,at){
 const m=c.measures[at],k=u.lane>1?u.laneIndex||0:u.event||0,row=u.lane>1?m.layers?.[u.lane]??[]:m.events,n=row[k];
 const text=u.from||u.laneSlur?'スラーの終点を選び、もう一度スラーを押す':u.rangeId?'終点の音を選択':u.mode==='input'?'A〜G か譜面を押して入力':!n||n.slot?'音価を選び「＋ 音符を入力」':n.r?'「音符」で同じ長さの音に戻す':u.lane>1?'↑↓ で半音移動':'音符を上下にドラッグで半音移動';
 return '<div class="select-line"><b>第'+(at+1)+'小節　'+(k+1)+'番目</b><span>'+text+'</span>'+(u.rangeId?b('clearRange','解除'):'')+b('hear','前後を聴く')+b('magnify','原譜ルーペ')+(u.zoom!==1?b('zoom:0','戻す'):b('zoom:1','拡大'))+'</div>';
}
export function workspace(c,u,at,view,ready,pages,body,tools,transport,practicePanel='',card=''){
 if(u.stand){
   const label=spread(u)===2&&u.page<pages?u.page+'–'+(u.page+1):u.page;
   const marker=u.layout==='page'?label+' / '+pages+' ページ':'第 '+(at+1)+' 小節';
   const pen=(op,face,label,on=false,cls='')=>'<button type="button" data-do="'+op+'" class="'+cls+(on?' on':'')+'" aria-label="'+label+'" title="'+label+'" aria-pressed="'+!!on+'">'+face+'</button>';
   const brush=u.mode==='pen'?u.tool:'';
   const ink=u.standInk?'<div class="stand-ink" role="toolbar" aria-label="書き込みの道具">'+pen('standInk','›','書き込みの道具をしまう',false,'fold')+
     pen('mode:select','☝','譜めくりに戻す',u.mode==='select')+pen('tool:pen','ペン','ペン',brush==='pen')+pen('tool:pencil','鉛筆','鉛筆',brush==='pencil')+pen('tool:marker','蛍光','蛍光ペン',brush==='marker')+
     pen('mode:text','文字','文字を書く',u.mode==='text')+pen('stamps',esc(u.stamp),'記号を選んで押す',u.mode==='stamp')+pen('mode:erase','消す','消しゴム',u.mode==='erase')+
     '<div class="stand-colors">'+[0,1,2,3].map(i=>pen('color:'+i,'<span class="swatch" style="background:'+strokeStyle({color:i,tool:brush}).stroke+'"></span>',['赤','青','緑','黒'][i],i===u.color)).join('')+'</div>'+
     pen('thick','太線','太線',u.thick)+pen('stylus','指送り','ペンで書き、指で譜面を動かす',u.stylus)+pen('undo','↶','元に戻す')+pen('redo','↷','やり直す')+pen('penSet','ペン設定','ペンのボタンの設定')+'</div>':
     pen('standInk','✎','書き込む',false,'stand-ink-open');
   return '<div class="studio stand '+view+'-view '+(u.visible?'':'hide-ink')+(u.standInk?' inking-stand':'')+(u.hud?' hud':'')+(u.cutting?' cutting':'')+'" data-mode="'+u.mode+'">'+
     '<div class="folio"><div class="sheet"'+(u.standInk&&u.mode!=='select'||u.cutting?'':' inert')+'>'+body+'</div></div>'+ink+
     '<div class="standbar">'+b('prev','‹ 前へ')+'<small>'+marker+'</small>'+'<div class="stand-tabs">'+b('standTab:practice','練習',!u.standInk)+b('standTab:correct','校訂')+b('standTab:ink','書き込み',u.standInk)+'</div>'+b('sheetSet','紙面')+b('unlock','編集ロックを解除')+b('next','次へ ›')+'</div></div>';
 }
 const page=u.layout==='page', layer=(key,t)=>b('view:'+key,t,key===view);
 const bar='<div class="command viewbar">'+(u.workspace==='correct'?'':b('more','この楽譜'))+'<small>配置</small><div class="segment">'+b('layout:page','原譜どおり',page)+b('layout:reflow','小節で組む',!page)+'</div>'+b('fit','全体表示',u.fit)+b('pagination','行・小節数')+b('sheetSet','紙面')+
 (page?b('turn:-1','‹',false,'前の原譜ページ')+'<span class="page-now">'+u.page+'</span> / '+pages+b('turn:1','›',false,'次の原譜ページ'):
 '<div class="segment">'+[1,2,3,4,6].map(n=>b('cols:'+n,n,!u.auto&&n===u.cols)).join('')+b('cols:auto','自動',u.auto)+'</div><small>小節/行</small>'+(u.flow==='scroll'?'':'<span class="counter">'+b('size:rows:-1','−',false,'1ページの行数を減らす')+'<strong>'+u.rows+'行/頁</strong>'+b('size:rows:1','＋',false,'1ページの行数を増やす')+'</span>')+(c.measures?.some(m=>m.breakBefore&&!m.breakManual)?b('sourceBreaks','原譜の改段',u.sourceBreaks,'原譜と同じ位置で段を分ける'):''))+
 '<small>送り方</small><div class="segment">'+b('flow:page','ページ',u.flow!=='scroll')+b('flow:scroll','縦スクロール',u.flow==='scroll')+'</div>'+
 (!page&&ready?b('margin','余白＋',!!u.margin,'上下の余白を広げる・戻す'):'')+
 '<i></i><small>層</small><div class="segment">'+layer('source','原譜')+layer('overlay','重ねる')+layer('edit','編集譜')+layer('both','上下')+'</div>'+
 (view==='overlay'?'<input id="opacity" aria-label="編集譜の濃さ" type="range" min="20" max="100" value="'+u.opacity+'">':'')+
 b('visible','書き込み',u.visible)+(!page&&c.measures?.some(m=>m.restSpan)?b('fold',u.openRests?'長休符をまとめる':'長休符を展開',u.openRests):'')+(!page?b('prefix','行頭を補う',u.prefix)+(u.prefix?b('prefixTime','拍子も',u.prefixTime):''):'')+
 b('zoom:-1','−',false,'縮小')+b('zoom:0',Math.round(u.zoom*100)+'%',false,'等倍')+b('zoom:1','＋',false,'拡大')+
 b('navigator','ナビゲーター')+(page&&c.notes.some(a=>a.page===u.page)?b('bindInk','ページのメモを小節へ'):'')+
 '<span class="push"></span>'+b(u.canFrame?'frames:'+at:'map:'+at,ready?'枠を調整':'原譜を追加')+(ready&&c.file?b('scan','枠を検出')+b('align','音符を合わせる',false,'音符を原譜の位置に合わせる'):'')+b('palette','校訂欄',u.workspace==='correct'&&u.palette)+'</div>';
 const correct=u.workspace==='correct';
 return '<div class="studio '+view+'-view '+(u.visible?'':'hide-ink')+(correct?' correcting'+(u.tint===false?' plain-voices':'')+(u.soloVoice?' solo-'+(u.lane||1):''):'')+'" data-workspace="'+u.workspace+'" data-mode="'+u.mode+'" style="--opacity:'+u.opacity/100+'">'+(correct?keybar(c,u,at,view)+(viewOpen(u)?bar:''):bar)+
 (u.workspace==='ink'?inkTools(u):'')+'<div class="stage">'+practicePanel+
 '<section class="scorepane"><div class="folio"><div class="sheet" style="width:'+u.zoom*100+'%">'+
 (page?'':'<div class="parthead"><span>'+esc(c.part)+'</span><strong>'+esc(c.title)+'</strong><span>'+esc(c.concert)+'</span></div>')+body+
 '</div></div>'+card+(correct?selectionLine(c,u,at):'')+'</section>'+tools+'</div>'+(correct&&slim()?'':'<div class="playerbar">'+transport+
 (correct?'':'<div class="history">'+b('undo','↶',false,'元に戻す')+b('redo','↷',false,'やり直す')+'</div>')+'</div>')+nav(u.workspace,true)+'</div>';
}
export function recent(items,status){
 return '<div class="row">'+b('library','棚をすべて見る　'+items.length+' 件')+b('import','＋ 取り込む',false,'','prime')+'</div>'+
 items.slice(0,4).map(x=>'<div class="mini">'+b('open:'+x.id,staff(x.bars[0],x.bass,0,-1,true)+'<span>'+esc(x.title)+'<small>'+esc(x.part)+' · '+esc(status(x))+'</small></span>')+b('request:'+x.id,esc(jobLabel(x)))+'</div>').join('');
}
export function reviews(c){
 return c.measures.flatMap((m,i)=>{
   const labels=[];
   if(m.request)labels.push('保留メモ');
   if(m.candidates.length)labels.push('候補枠');
   if(openReview(m))labels.push(esc(summary(m)));
   if(outstanding(c,m).length)labels.push('原譜未確認');
   if(c.notes.some(a=>a.needsTarget&&a.measureId===m.id))labels.push('音の再指定');
   const ref=c.ref?.[m.sampleIndex];
   const j=ref?m.events.findIndex((n,k)=>!ref[k]||['a','p','d','r'].some(key=>n[key]!==ref[k][key])):-1;
   if(j!==-1||ref&&ref.length!==m.events.length)labels.push('見本との差');
   const change=openReview(m)&&m.review.changes[0];
   const focus=change?m.events.findIndex(n=>n.id===change.id):j;
   return labels.length?[{i,j:Math.max(0,focus),label:labels.join('・')}]:[];
 });
}
export function checkList(c,at){
 const list=reviews(c);
 const a=reviewAudit(c);
 return '<h3>確認リスト　'+list.length+'</h3>'+(pendingChecks(c).length?b('checkup','原譜と見比べて確認する',false,'','prime'):'')+
 (a?.unverified?'<p class="hint">未確認を残して採用 ・ '+esc(a.summary)+'</p>'+a.global.map(t=>'<p>'+esc(t)+'</p>').join(''):'')+(list.map(r=>b('review:'+r.i+':'+r.j,'第 '+(r.i+1)+' 小節　'+r.label,r.i===at)).join('')||'<p>候補枠・再指定待ちなし</p>')+
 '<p class="hint">[　] で前後に移動</p><h3>原譜との対応</h3><p>確定枠　'+c.measures.filter(m=>m.regions.length).length+' / '+c.measures.length+'</p>';
}
export function transpose(n,delta){
 if(n.r)throw Error('音符を選択してください');
 const target=midi(n)+delta,options=[];
 for(let p=Math.max(7,n.p-2);p<=Math.min(56,n.p+2);p++){
   const a=target-midi({p,a:0});
   if(Math.abs(a)<=1&&(delta||p!==n.p))options.push({p,a});
 }
 const next=options.sort((a,b)=>Math.abs(a.a)-Math.abs(b.a)||delta*(b.a-a.a))[0];
 if(!next)throw Error('対応する音域・臨時記号がありません');
 Object.assign(n,next);
}
const shortcuts={
 Insert:'insert',Ins:'insert','Ctrl+C':'copy','Ctrl+V':'paste',
 'Alt+Shift+1':'workspace:practice','Alt+Shift+2':'workspace:correct','Alt+Shift+3':'workspace:ink','Alt+Shift+4':'compose',
 '[':'check:-1',']':'check:1','↑':'semi:1','↓':'semi:-1','Alt+Shift+↑':'pitch:1','Alt+Shift+↓':'pitch:-1',
 'Ctrl+↑':'pitch:7','Ctrl+↓':'pitch:-7',J:'respell','-':'alt:-1','=':'alt:0','+':'alt:1',
 1:'dur:0.125',2:'dur:0.25',3:'dur:0.5',4:'dur:1',5:'dur:2',6:'dur:4',7:'dur:8',0:'rest','.':'dot',N:'mode:input',
 'Ctrl+3':'triplet',T:'tie',S:'slur','Shift+V':'art:accent','Shift+S':'art:staccato','Shift+N':'art:tenuto',
 'Ctrl+B':'append','Ctrl+Z':'undo','Ctrl+Shift+Z':'redo','Ctrl+Y':'redo','Ctrl+F9':'commands','Ctrl+Shift+K':'commands',
 Space:'play',ArrowLeft:'step:-1',ArrowRight:'step:1',PageUp:'prev',PageDown:'next','<':'wedge:crescendo','>':'wedge:diminuendo'
};
export function shortcut(e){
 if(e.altKey&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&/^[2-8]$/.test(e.key))return 'chord:'+e.key;
 if(e.shiftKey&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&/^[a-g]$/i.test(e.key))return 'chord:'+e.key.toLowerCase();
 if(e.altKey&&e.shiftKey&&!e.ctrlKey&&!e.metaKey&&/^Digit[1234]$/.test(e.code))return shortcuts['Alt+Shift+'+e.code.at(-1)];
 const k=({ArrowUp:'↑',ArrowDown:'↓',' ':'Space'})[e.key]??(e.key.length===1?e.key.toUpperCase():e.key);
 return shortcuts[(e.metaKey||e.ctrlKey?'Ctrl+':'')+(e.altKey?'Alt+':'')+(e.shiftKey&&!['+','<','>'].includes(k)?'Shift+':'')+k];
}
const actions={'長休符（指定小節休み）':'restGroup','録音':'study:2','小節を分割 / 結合':'bars','コピー / 貼り付け':'bars','ダブルシャープ':'alt:2','ダブルフラット':'alt:-2','括弧付き臨時記号（注意喚起）':'courtesy',
 '反復の始まり':'repeat:start','反復の終わり':'repeat:end','反復を展開して再生':'expand',
 'トレモロ 8 分（単音）':'tremolo:1','トレモロ 16 分（単音）':'tremolo:2','トレモロ 32 分（単音）':'tremolo:3',
 'MuseScore で開く（浄書・パート譜・印刷）':'muse','棚を開く':'library','原譜どおりに配置':'layout:page','小節で組む':'layout:reflow',
 '行頭に音部記号と調号を補う':'prefix','行頭に拍子記号も補う':'prefixTime',
 '原譜だけ表示':'view:source','原譜と編集譜を重ねる':'view:overlay','編集譜だけ表示':'view:edit',
 '原譜と編集譜を上下に並べる':'view:both','書き込みの表示':'visible','メトロノーム':'tick','反復範囲を選ぶ':'practicePlan',
 'MusicXML を書き出す':'export','ト音記号':'clef:0','ヘ音記号':'clef:1','アップボウ':'bow:up-bow','ダウンボウ':'bow:down-bow',
 'フェルマータ':'art:fermata','マルカート':'art:strong-accent','トリル':'art:trill','ターン':'art:turn','モルデント':'art:mordent'};
export function commands(q,cat){
 const norm=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
 const query=norm(q).replace(/^リピート$/,'反復').replace(/^弓に戻す$/,'arco');
 const ratio=/^(14連符|14:16)$/.test(query)?'連符(その他の比)':query;
 const match=catalog.filter(x=>(!cat||cat===x.cat)&&[x.name,x.key,x.en,x.glyph].some(s=>norm(s).includes(ratio))).sort((a,b)=>Number(norm(b.name)===ratio)-Number(norm(a.name)===ratio));
 // These are shortcuts to the route panel outside the numbered command list.
 const route=query&&(!cat||cat==='繰り返しとジャンプ')?[
   ['1拍反復','拍反復 1拍 beat repeat','beatPattern:1'],
   ['2拍反復','拍反復 2拍 beat repeat','beatPattern:2'],
   ['選択音型を直後に反復','音型反復 figure repeat','figureRepeat'],
   ['全声部の音型を直後に反復','音型反復 複声部 figure repeat voices','figureRepeat:all'],
   ['simile','シミーレ 奏法を継続 sim.','words:simile']
 ].filter(([name,alias])=>[name,alias].some(s=>norm(s).includes(query)))
  .map(([name,,op])=>'<button data-do="'+op+'"><span>'+name+'</span> <small>演奏順</small></button>').join(''):'';
 const extra=query&&!cat?[
   ['無拍子','カデンツァ senza misura','freeTime'],
   ['休符を除いて連符にまとめる','14連符 7連符 休符を削除 詰める tuplet','fitTuplet'],
   ['校訂に集中する表示','集中 フォーカス 全画面 focus 数小節','fixView'],
   ['音符を原譜の位置に合わせる','位置合わせ 微調整 そろえる 重ねる align','align'],
   ['原譜の枠を直す','枠 分割 統合 余白 小節線 frame','frames'],
   ['小節を選んで分割・統合','小節 分ける まとめる 結合 split join','barMode'],
   ['結への依頼の一覧','結 依頼 履歴 一覧','jobs'],
   ['空の小節を前後に挿入','小節を追加 差し込む blank measure','insertMany'],
   ['小節途中の音部・調・拍子','音部記号 調号 拍子変更','inline'],
   ['奏法・倍音と指替え','自然倍音 人工倍音 弱音器 ミュート プリング スライド ハンマリング スラップ ポップ ゴースト フラッター ポジション','playingTech'],
   ['ポルタメント','portamento port. 滑らせる','portamento'],
   ['代替譜（ossia）を追加','オッシア ossia 別の譜','ossia'],
   ['前打音・後打音の列','連続装飾音 同音 grace notes','graceRun'],
   ['調弦とTAB','開放弦 フレット ギター ベース tuning','tuning'],
   ['非音高打楽器','ドラム 一線譜 drum','drum'],
   ['編集譜の印刷用 PDF','A4 印刷 print','travel']
 ].filter(([name,alias])=>[name,alias].some(s=>norm(s).includes(query)))
  .map(([name,,op])=>'<button data-do="'+op+'"><span>'+name+'</span> <small>奏</small></button>').join(''):'';
 return route+extra+match.map(x=>{
   const op=shortcuts[x.key]||actions[x.name]||catalogOp(x)||(x.cat==='強弱記号'&&dynamics.includes(x.name)?'dyn:'+x.name:
     x.cat==='調号'&&/^[♯♭][1-7]$/.test(x.glyph)?'key:'+Number(x.glyph[1])*(x.glyph[0]==='♯'?1:-1):
     x.cat==='調号'&&x.glyph==='♮'?'key:0':
     x.cat==='拍子記号'&&Object.hasOwn(meters,x.glyph)?'meter:'+x.glyph:null);
   return '<button '+(op?'data-do="'+op+'"':'disabled')+'><span>'+esc(x.name)+'</span> <small>'+esc(x.key)+'　'+(op?'奏':x.stage==='MS'?'MuseScore':x.stage||'後の段階')+'</small></button>';
 }).join('')||'該当なし';
}
export const categories=[...new Set(catalog.map(x=>x.cat))];
