// One question per measure and four ways to correct it. The same words are used
// on the score, in the focus view and in the comparison window.
import {pendingChecks} from './checks.mjs';
import {esc,name} from './score.mjs';

export const kinds={
 bars:['区切り','小節の区切り','2小節が1つになっている、1小節が2つに分かれている、小節が抜けている'],
 frame:['枠','原譜の枠','原譜を囲む枠の位置や、どの小節の枠かが違う。音は合っている'],
 notes:['音','音・長さ','音の高さ、長さ、休符、連符が違う'],
 signs:['記号','記号・演奏指示','強弱、スラー、奏法、反復などが違う']
};
const badges={pitch:'音の提案',memo:'メモ'};
export const badge=kind=>badges[kind]??kinds[kind][0];
const words=[
 ['bars',/小節線|小節数|小節割|区切り|区間を復元|分割を保留|長休符/],
 ['frame',/枠|位置対応|位置が不確か|段位置|小節の対応/],
 ['notes',/音価|拍|音高|音数|臨時記号|符頭|タイ|連符|声部|音が異なり|休符|符尾/],
 ['signs',/強弱|奏法|スラー|トレモロ|記号|標識|倍音|歌詞|反復|調号|速度|表情|省略される/]
];
/** What to look at first. A guess from the reasons, never a decision. */
export function issueKind(p){
 if(p.request)return 'memo';
 if(p.pitch)return 'pitch';
 for(const reason of p.reasons)for(const [kind,test] of words)if(test.test(reason))return kind;
 return p.frameOnly?'frame':'notes';
}
export const issues=c=>new Map(c.measures?pendingChecks(c).map(p=>[p.i,{...p,kind:issueKind(p)}]):[]);
export function reasonsOf(p){
 return [...p.request?['直し方のメモ　'+p.request]:[],...p.reasons,
   ...p.pitch?['結の提案　'+[p.pitch.from,p.pitch.to].map(([p,a])=>name({p,a})).join(' → ')]:p.review&&!p.reasons.length?['結が確認を求めています']:[],
   ...p.frameOnly?['枠の位置が合っているか確認してください']:[]];
}
const b=(op,label,cls='',extra='')=>'<button type="button" data-do="'+op+'" class="'+cls+'"'+extra+'>'+label+'</button>';
/** The four ways. The likely one is marked, the open one is pressed. */
export function ways(open,likely){
 return '<div class="ways" role="group" aria-label="違うところを選んで直す">'+Object.entries(kinds).map(([k,[,label,hint]])=>
   b('fix:'+k,'<b>'+label+'</b>'+(k===likely?'<i>まずここ</i>':''),'way way-'+k+(k===open?' on':''),' title="'+hint+'" aria-pressed="'+(k===open)+'"')).join('')+'</div>';
}
/** Everything that changes the number of measures. */
export function barTools(c,at,picks,why){
 const [a,z]=picks??[at,at],many=z>a,span=many?'第 '+(a+1)+'〜'+(z+1)+' 小節':'第 '+(a+1)+' 小節',off=why?' disabled':'';
 const long=c.measures.findIndex((m,i)=>i<=a&&i+m.restSpan>a)>=0;
 return '<div class="bar-tools"><p class="bar-target"><b>'+span+'</b>'+(many?'　'+b('pickClear','選択を解除'):'')+'</p>'+
   (why?'<p class="hint">'+esc(why)+'</p>':'')+'<div class="bar-ops">'+
   (many?b('joinBars:'+a+':'+z,'<b>'+(z-a+1)+' 小節をまとめる</b><small>残す音を選びます</small>','prime',off):
     b('splitBar:'+a,'<b>2つに分ける</b><small>足りない分は休符で埋めます</small>','',off)+
     b('joinBars:'+(a-1)+':'+a,'<b>前とまとめる</b><small>'+(a?'第 '+a+' 小節と1つに':'前の小節はありません')+'</small>','',a&&!why?'':' disabled')+
     b('joinBars:'+a+':'+(a+1),'<b>次とまとめる</b><small>'+(a+1<c.measures.length?'第 '+(a+2)+' 小節と1つに':'次の小節はありません')+'</small>','',a+1<c.measures.length&&!why?'':' disabled'))+
   b('blankAt:'+a,'<b>＋ 前に空の小節</b><small>抜けた小節を足します</small>')+b('blankAt:'+(z+1),'<b>＋ 後ろに空の小節</b><small>抜けた小節を足します</small>')+
   (long?b('restCount:'+a,'<b>長休符の小節数</b><small>何小節休みかを直します</small>'):'')+
   b('dropBars:'+a+':'+z,'<b>'+(many?'まとめて削除':'この小節を削除')+'</b><small>余分な小節を消します</small>','danger',off)+'</div></div>';
}
/** The question about one measure, with everything needed to answer it. */
export function issueCard(c,i,{fix,left,why,picks,anchored=false}={}){
 const p=issues(c).get(i),reasons=p?reasonsOf(p):[],waiting=left??0;
 const foot=!p?'':p.pitch?b('settle:keep','今のまま')+b('settle:accept','提案どおりに直す','prime'):b('settle:keep','✓ 合っている','prime');
 return '<div class="issue-card'+(p?' kind-'+p.kind:'')+(anchored?' anchored':'')+'"><div class="issue-head"'+(anchored?' title="つかんで動かせます"':'')+'>'+(anchored?'<button type="button" class="grip" data-move="card" aria-label="カードを動かす　矢印キーで移動、Home で自動の位置"></button>':'')+(p?'<span class="issue-badge">'+badge(p.kind)+'</span>':'')+'<strong>第 '+(i+1)+(p?.count>1?'〜'+(i+p.count):'')+' 小節</strong><small>'+(p?'残り '+waiting:'確認済み')+'</small>'+
   b('check:-1','‹','',' aria-label="前の確認"')+b('check:1','›','',' aria-label="次の確認"')+(anchored?'<button type="button" data-home aria-label="カードを自動の位置に戻す" title="自動の位置に戻す">↺</button>'+b('issueClose','×','',' aria-label="この確認を閉じる"'):'')+'</div>'+
   (reasons.length?'<div class="issue-why"><p>'+esc(reasons[0])+'</p>'+(reasons.length>1?'<details><summary>ほかの指摘 '+(reasons.length-1)+' 件</summary>'+reasons.slice(1).map(t=>'<p>'+esc(t)+'</p>').join('')+'</details>':'')+'</div>':'')+
   '<h4>違うところを選んで直す</h4>'+ways(fix,p&&kinds[p.kind]?p.kind:p?.kind==='pitch'?'notes':null)+
   (fix==='bars'?barTools(c,i,picks,why):fix==='notes'?'<p class="hint">譜面の音を選んで直してください。直したら「✓ 合っている」を押します。</p>':fix==='signs'?'<p class="hint">音を選び、記号の一覧から付け外しします。直したら「✓ 合っている」を押します。</p>':'')+
   '<div class="issue-foot">'+b('memoBar:'+i,p?.request?'メモを直す':'メモして保留')+foot+'</div></div>';
}
