// Correcting only: a few measures, large, and nothing that is not needed for it.
// Choosing what is wrong comes first, and each choice has its own set of tools.
import {issues,issueCard,barTools,kinds,badge,reasonsOf} from './issues.mjs';
import {button as b,pressed,lengthName,voiceKeys,nameKeys,fits} from './ui.mjs';
import {familySections,signButton,familyTabs,durations,noteSign,tips} from './palettes.mjs';
import {esc,name} from './score.mjs';

const key=(op,face,label,on=false,off=false,cls='')=>'<button type="button" data-do="'+op+'" class="'+cls+(on?' on':'')+'" aria-label="'+label+'" title="'+label+'"'+(off?' disabled':'')+'>'+face+'</button>';
const tabs=[['check','確認'],...Object.entries(kinds).map(([k,[,t]])=>[k,t])];

function notes(c,u,at,j){
 const m=c.measures[at],lane=u.lane||1,row=lane>1?m.layers?.[lane]??[]:m.events,k=lane>1?u.laneIndex||0:j,n=row[k]??{slot:true,r:true,d:u.duration||2},quiet=!!n.r;
 return '<div class="fix-note"><div class="fix-now">'+key('step:-1','‹ 前の音','前の音')+'<strong>'+(k+1)+'番目　'+(n.slot?'未入力':n.r?'休符':esc([n,...n.chord??[]].map(name).join('＋')))+'<small>'+(n.slot?'':lengthName(n.d))+'</small></strong>'+key('step:1','次の音 ›','次の音')+'</div>'+
   '<h4>'+(quiet?'音を入れる（この休符と同じ長さ）':'音名')+'</h4>'+nameKeys(n)+
   '<h4>高さ</h4><div class="fix-keys">'+key('semi:-1','↓ 半音','半音下げる',false,quiet)+key('semi:1','↑ 半音','半音上げる',false,quiet)+[[-1,'♭','フラット'],[0,'♮','ナチュラル'],[1,'♯','シャープ']].map(([a,t,l])=>key('alt:'+a,t,l,!n.r&&n.a===a,quiet)).join('')+key('pitch:-7','−8度','1オクターブ下げる',false,quiet)+key('pitch:7','＋8度','1オクターブ上げる',false,quiet)+'</div>'+
   '<h4>長さ</h4><div class="fix-keys">'+durations.slice(0,6).map(([d,t])=>key('dur:'+d,noteSign(d),t+(fits(row,k,d,m)?'':'　小節に入りません'),n.d===d,false,fits(row,k,d,m)?'':'over')).join('')+key('dot','付点','付点を付ける・外す')+'</div>'+
   '<h4>入れ替え・つながり</h4><div class="fix-keys words">'+key('rest',n.r?'音符にする':'休符にする','音符と休符を切り替える')+key('addNext','＋ 次の音','次の休符に音を入れる')+key('tie','タイ','次の音とタイでつなぐ',!!n.tie,quiet)+key('triplet','3連符','3連符にする・解除する',!!n.tri)+key('fitTuplet','連符に直す','余分な休符を除いて連符にまとめる')+key('rangeSelect',u.rangeId?'範囲を解除':'範囲を選ぶ','続きの音をまとめて選ぶ',!!u.rangeId)+'</div>'+
   (u.canFrame?'<div class="fix-align">'+b('align','音符を原譜の位置に合わせる',false,'印刷された音符の真上に置く')+'</div>':'')+
   '<div class="fix-voice"><small>声部</small>'+voiceKeys(lane)+'</div></div>';
}
// What the next press will do, for as long as it is waited for.
function step(u,c){
 if(u.from||u.laneSlur)return '<p class="fix-step" role="status"><b>スラー</b>　終わりの音を押してください'+b('cancelSlur','やめる')+'</p>';
 if(u.rangeId)return '<p class="fix-step" role="status"><b>'+u.rangeSize+' 音を選択中</b>　端にする音を押すと、そこまで広がります'+b('clearRange','解除')+'</p>';
 return '';
}
function signs(c,u,at,j){
 const family=u.family??4,m=c.measures[at],n=(u.lane>1?m.layers?.[u.lane]?.[u.laneIndex||0]:m.events[j])??m.events[0];
 return '<div class="families fix-families" role="group" aria-label="記号の分類">'+familyTabs(family)+'</div><div class="row fix-range">'+b('rangeSelect',u.rangeId?'範囲を解除':'範囲を選ぶ',!!u.rangeId,'続きの音をまとめて選ぶ')+'<small>'+(u.rangeId?'選んだ音にまとめて付けます。':'1音に付けます。まとめて付けるときは範囲を選びます。')+'</small></div>'+(tips[family]?'<p class="hint">'+tips[family]+'</p>':'')+
   familySections(family).map(([title,items])=>'<h4>'+title+'</h4><div class="signs">'+items.map(x=>signButton(x,pressed(x[1],n,m,c,at,u))).join('')+'</div>').join('');
}
export function fixView(c,u,at,j,view,body,{ready,why,start,count}){
 const list=issues(c),p=list.get(at),left=[...list.values()].filter(p=>!p.request).length,likely=p&&(kinds[p.kind]?p.kind:p.kind==='pitch'?'notes':null),tab=u.fix??'check';
 const end=Math.min(start+count,c.measures.length),picks=u.picks;
 const panel=tab==='bars'?barTools(c,at,picks,why)+'<p class="hint">譜面の上の番号を続けて押すと、まとめる小節を選べます。番号の間の「＋」は、抜けた小節を足します。</p>':
   tab==='notes'?notes(c,u,at,j):tab==='signs'?signs(c,u,at,j):
   p?issueCard(c,at,{left}):'<div class="fix-done"><strong>'+(left?'第 '+(at+1)+' 小節は確認済みです':'確認が必要な小節はありません')+'</strong><p>'+(left?'残り '+left+' 小節':'このまま、上のタブから自由に直せます。')+'</p>'+(left?b('check:1','次の確認へ',false,'','prime'):'')+'</div>';
 const why1=p&&reasonsOf(p),foot=tab==='check'||!p?'':'<button type="button" class="fix-why" data-do="fix:check" title="'+esc(why1.join(' ・ '))+'"><b>第 '+(at+1)+' 小節</b>　'+esc(why1[0]??'')+(why1.length>1?'　ほか '+(why1.length-1)+' 件':'')+'</button><div class="issue-foot"><span class="issue-badge kind-'+p.kind+'">'+badge(p.kind)+'</span>'+b('memoBar:'+at,'メモして保留')+(p.pitch?b('settle:keep','今のまま')+b('settle:accept','提案どおり',false,'','prime'):b('settle:keep','✓ 直した・合っている',false,'','prime'))+'</div>';
 return '<div class="studio fix-view correcting '+view+'-view" data-workspace="correct" data-mode="'+u.mode+'" style="--opacity:'+u.opacity/100+'">'+
   '<div class="fix-top">'+b('fixView','✕ 終わる',false,'集中モードを終わる')+b('prev','‹',false,'前の小節へ')+'<strong><span>第 </span>'+(start+1)+(end>start+1?'〜'+end:'')+'<span> 小節</span><small> / '+c.measures.length+'</small></strong>'+b('next','›',false,'次の小節へ')+
     '<span class="fix-left">'+(left?'残り '+left:'✓')+'</span><span class="push"></span>'+b('fixPlay','▶ 再生',false,'見えている小節を聴く','play')+b('undo','取消',false,'元に戻す')+b('redo','↷',false,'やり直す')+
     '<span class="counter">'+b('fixCols:-1','−',false,'並べる小節を減らす')+'<strong>'+u.cols+'小節</strong>'+b('fixCols:1','＋',false,'並べる小節を増やす')+'</span></div>'+
   '<div class="stage"><section class="scorepane"><div class="folio"><div class="sheet" style="width:'+u.zoom*100+'%">'+body+'</div></div></section>'+
   '<aside class="fix-panel"><nav class="fix-tabs" aria-label="直すもの">'+tabs.map(([k,t])=>k==='frame'&&!ready?'':'<button type="button" data-do="fix:'+k+'" class="'+(tab===k?'on':'')+(k===likely?' likely':'')+'" aria-pressed="'+(tab===k)+'">'+t+'</button>').join('')+'</nav>'+step(u,c)+'<div class="fix-body">'+panel+'</div>'+foot+'</aside></div></div>';
}
