import catalog from './catalog.mjs';
import {esc,midi} from './score.mjs';
import {button as b,inkTools,steppers} from './ui.mjs';
import {dynamics} from './model.mjs';
import {staff} from './staff.mjs';

const modes=[['practice','練習'],['correct','校訂'],['ink','書き込み']];
const nav=(active,phone=false)=>'<nav class="'+(phone?'bottom':'modes')+'">'+(phone?b('recent','棚'):'')+
 modes.map(([k,t])=>b('workspace:'+k,phone&&k==='ink'?'書く':t,k===active)).join('')+'</nav>';
const brand=b('recent','奏',false,'最近開いた楽譜','seal');

export function top(c,u,at,tab,status){
 if(tab!=='desk')return brand+'<strong>棚</strong><div class="push"></div>'+
   (c?b('back','‹ '+esc(c.title)+'に戻る'):'')+b('library','音楽棚')+b('marks','書き込み一覧')+b('storage','端末の保存');
 return brand+'<div class="song"><strong>'+esc(c.title)+'</strong><small>'+esc(c.part)+' · 第 '+(at+1)+' 小節</small></div>'+
   nav(u.workspace)+'<div class="actions">'+b('checks','要確認 '+reviews(c).length,false,'確認リスト','checks')+
   b('sync',esc(status),false,'保存と同期','state')+b('commands','⌕ <span>コマンド</span>',false,'コマンド Ctrl+Shift+K')+b('more','•••',false,'曲の操作')+'</div>';
}
export function workspace(c,u,at,view,ready,pages,body,tools,transport){
 const page=u.layout==='page', layer=(key,t)=>b('view:'+key,t,key===view);
 const bar='<div class="command viewbar"><small>配置</small><div class="segment">'+b('layout:page','原譜どおり',page)+b('layout:reflow','小節で組む',!page)+'</div>'+
 (page?b('turn:-1','‹',false,'前の原譜ページ')+u.page+' / '+pages+b('turn:1','›',false,'次の原譜ページ'):
 '<div class="segment">'+[1,2,3,4,6].map(n=>b('cols:'+n,n,n===u.cols)).join('')+'</div><small>小節/行</small>')+
 '<i></i><small>層</small><div class="segment">'+layer('source','原譜')+layer('overlay','重ねる')+layer('edit','編集譜')+layer('both','上下')+'</div>'+
 (view==='overlay'?'<input id="opacity" aria-label="編集譜の濃さ" type="range" min="20" max="100" value="'+u.opacity+'">':'')+
 b('visible','書き込み',u.visible)+(!page?b('prefix','行頭を補う',u.prefix)+(u.prefix?b('prefixTime','拍子も',u.prefixTime):''):'')+
 '<span class="push"></span>'+b('map:'+at,ready?'枠を調整':'原譜を追加')+b('palette','校訂欄',u.workspace==='correct'&&u.palette)+'</div>';
 const left=u.workspace==='correct'?'<aside class="inspector">'+checkList(c,at)+b('yui','結に依頼')+'</aside>':'';
 return '<div class="studio '+view+'-view '+(u.visible?'':'hide-ink')+'" data-mode="'+u.mode+'" style="--opacity:'+u.opacity/100+'">'+bar+
 (u.workspace==='ink'?inkTools(u):'')+'<div class="stage">'+left+
 '<section class="scorepane"><div class="folio"><div class="sheet">'+
 (page?'':'<div class="parthead"><span>'+esc(c.part)+'</span><strong>'+esc(c.title)+'</strong><span>'+esc(c.concert)+'</span></div>')+body+
 '</div></div></section>'+tools+'</div><div class="playerbar">'+transport+
 '<div class="history">'+b('undo','↶',false,'元に戻す')+b('redo','↷',false,'やり直す')+'</div></div>'+nav(u.workspace,true)+'</div>';
}
export function more(u){
 return '<div class="row">'+b('meta','曲の情報')+b('file','PDF・画像')+b('append','小節追加')+b('yui','結に依頼')+b('travel','持ち出し')+b('export','MusicXML')+b('sync','保存と同期')+b('marks','書き込み一覧')+b('checks','確認リスト')+'</div><h3>編集譜の表示</h3>'+steppers(u);
}
export function recent(items,status){
 return '<div class="row">'+b('library','棚をすべて見る　'+items.length+' 件')+b('import','＋ 取り込む',false,'','prime')+'</div>'+
 items.slice(0,4).map(x=>'<div class="mini">'+b('open:'+x.id,staff(x.bars[0],x.bass,0,-1,true)+'<span>'+esc(x.title)+'<small>'+esc(x.part)+' · '+esc(status(x))+'</small></span>')+b('request:'+x.id,'結へ')+'</div>').join('');
}
export function reviews(c){
 return c.measures.flatMap((m,i)=>{
   const labels=[];
   if(m.candidates.length)labels.push('候補枠');
   if(c.notes.some(a=>a.needsTarget&&a.measureId===m.id))labels.push('音の再指定');
   const ref=c.ref?.[m.sampleIndex];
   const j=ref?m.events.findIndex((n,k)=>!ref[k]||['a','p','d','r'].some(key=>n[key]!==ref[k][key])):-1;
   if(j!==-1||ref&&ref.length!==m.events.length)labels.push('見本との差');
   return labels.length?[{i,j:Math.max(0,j),label:labels.join('・')}]:[];
 });
}
export function checkList(c,at){
 const list=reviews(c);
 return '<h3>確認リスト　'+list.length+'</h3>'+(list.map(r=>b('review:'+r.i+':'+r.j,'第 '+(r.i+1)+' 小節　'+r.label,r.i===at)).join('')||'<p>候補枠・再指定待ちなし</p>')+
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
 'Alt+Shift+1':'workspace:practice','Alt+Shift+2':'workspace:correct','Alt+Shift+3':'workspace:ink',
 '[':'check:-1',']':'check:1','↑':'semi:1','↓':'semi:-1','Alt+Shift+↑':'pitch:1','Alt+Shift+↓':'pitch:-1',
 'Ctrl+↑':'pitch:7','Ctrl+↓':'pitch:-7',J:'respell','-':'alt:-1','=':'alt:0','+':'alt:1',
 3:'dur:0.5',4:'dur:1',5:'dur:2',6:'dur:4',7:'dur:8',0:'rest','.':'dot',N:'mode:input',
 'Ctrl+3':'triplet',T:'tie',S:'slur','Shift+V':'art:accent','Shift+S':'art:staccato','Shift+N':'art:tenuto',
 'Ctrl+B':'append','Ctrl+Z':'undo','Ctrl+Shift+Z':'redo','Ctrl+Y':'redo','Ctrl+F9':'commands','Ctrl+Shift+K':'commands',
 Space:'play',ArrowLeft:'step:-1',ArrowRight:'step:1',PageUp:'prev',PageDown:'next','<':'wedge:crescendo','>':'wedge:diminuendo'
};
export function shortcut(e){
 if(e.altKey&&e.shiftKey&&!e.ctrlKey&&!e.metaKey&&/^Digit[123]$/.test(e.code))return shortcuts['Alt+Shift+'+e.code.at(-1)];
 const k=({ArrowUp:'↑',ArrowDown:'↓',' ':'Space'})[e.key]??(e.key.length===1?e.key.toUpperCase():e.key);
 return shortcuts[(e.metaKey||e.ctrlKey?'Ctrl+':'')+(e.altKey?'Alt+':'')+(e.shiftKey&&!['+','<','>'].includes(k)?'Shift+':'')+k];
}
const actions={'棚を開く':'recent','原譜どおりに配置':'layout:page','小節で組む':'layout:reflow',
 '行頭に音部記号と調号を補う':'prefix','行頭に拍子記号も補う':'prefixTime',
 '原譜だけ表示':'view:source','原譜と編集譜を重ねる':'view:overlay','編集譜だけ表示':'view:edit',
 '原譜と編集譜を上下に並べる':'view:both','書き込みの表示':'visible','メトロノーム':'tick',
 'MusicXML を書き出す':'export','ト音記号':'clef:0','ヘ音記号':'clef:1','アップボウ':'bow:up-bow','ダウンボウ':'bow:down-bow',
 'フェルマータ':'art:fermata','マルカート':'art:strong-accent','トリル':'art:trill','ターン':'art:turn','モルデント':'art:mordent'};
export function commands(q,cat){
 const match=catalog.filter(x=>(!cat||cat===x.cat)&&[x.name,x.key,x.en,x.glyph].some(s=>s.toLowerCase().includes(q.toLowerCase())));
 return match.map(x=>{
   const op=shortcuts[x.key]||actions[x.name]||(x.cat==='強弱記号'&&dynamics.includes(x.name)?'dyn:'+x.name:
     x.cat==='拍子記号'&&['2/4','3/4','4/4','6/8'].includes(x.glyph)?'meter:'+x.glyph:null);
   return '<button '+(op?'data-do="'+op+'"':'disabled')+'><span>'+esc(x.name)+'</span> <small>'+esc(x.key)+'　'+(op?'奏':x.stage==='MS'?'MuseScore':x.stage||'後の段階')+'</small></button>';
 }).join('')||'該当なし';
}
export const categories=[...new Set(catalog.map(x=>x.cat))];
