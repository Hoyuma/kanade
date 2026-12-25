// 画面案14　校訂の記号の道具。並べる道具は UX14-signs.js（今の実装から自動で抜き出したもの）だけを使う。
// 直した所は紫で重ねて示す。楽譜の組み直し、保存、音への反映はしない。
'use strict';
const F={tab:'signs',fam:0,view:false,focus:false,panel:true,sel:0,range:null,slur:null,next:2,lane:1,on:new Set(['tint','visible']),pick:{view:'edit',layout:'reflow',cols:'auto',flow:'page',unit:'bar'},store:{},check:0,form:null};
const fixing=()=>V.screen==='song'&&V.mode==='correct'&&song().kind==='score'&&has();
// ---- 今の画面の道具のうち、この案で置き場所が変わるもの。左の操作は右の場所にある
const moved={
 'workspace:practice':'mode:practice','workspace:correct':'mode:correct','workspace:ink':'mode:write',recent:'shelf',play:'play',
 foldPane:'sign:palette',issueClose:'sign:palette','laneSelect:0':'sign:step:-1','laneSelect:1':'sign:step:1'};
const rename={'memberTie:0':'1つ目の音のタイ','memberTie:1':'2つ目の音のタイ','memberCue:1':'2つ目の音をキューに',clearLane:'この声部を削除',palette:'校訂欄'};
// ---- 音を読む。紙面の符頭の位置から、音名と長さを求める
const letters=['ド','レ','ミ','ファ','ソ','ラ','シ'],cache=new WeakMap(),lists={};
const accs={57952:-1,57953:0,57954:1},signOf=a=>({'-2':'𝄫','-1.5':'−150¢','-1':'♭','-0.5':'−50¢',0:'','0.5':'＋50¢',1:'♯','1.5':'＋150¢',2:'𝄪'})[a]??'';
const pitch=(p,a)=>letters[(p%7+7)%7]+signOf(a)+Math.floor(p/7);
function scan(page){
 if(cache.has(page))return cache.get(page);
 const g=page.i.filter(q=>q[0]===0),out=[],carry={};
 for(const q of page.p){
  const sp=(q[5]-q[4])/4,row=page.p.filter(z=>z[4]===q[4]),x0=Math.min(...row.map(z=>z[2])),near=g.filter(z=>z[3]>q[4]-4.6*sp&&z[3]<q[5]+4.6*sp);
  const clef=near.filter(z=>[57424,57436,57442].includes(z[1])&&z[2]<q[2]+sp).sort((a,b)=>b[2]-a[2])[0]?.[1]??57424,base={57424:30,57436:24,57442:18}[clef];
  const keys=near.filter(z=>accs[z[1]]&&z[2]<x0),fifths=keys.length*(accs[keys[0]?.[1]]??0);
  for(let i=0;i<q[6].length;i+=2){
   const tick=q[6][i],x=q[6][i+1],heads=near.filter(z=>z[1]>=57506&&z[1]<=57508&&Math.abs(z[2]-x)<1.25*sp).map(z=>{
    const p=base+Math.round((q[5]-z[3])/(sp/2)),near2=near.find(s=>s[1] in accs&&s[2]>=x0-sp&&s[2]<z[2]&&z[2]-s[2]<2.4*sp&&Math.abs(s[3]-z[3])<.3*sp),id=q[0]+'/'+p,inKey=fifths>0?+([3,0,4,1,5,2,6].indexOf(p%7)<fifths):-([6,2,5,1,4,0,3].indexOf(p%7)<-fifths);
    if(near2)carry[id]=accs[near2[1]];return {p,a:carry[id]??(inKey||0),y:z[3],x:z[2]}}).sort((a,b)=>b.p-a.p);
   out.push({tick,bar:q[0],x,q,sp,base,heads,rest:!heads.length});
  }
 }
 cache.set(page,out);return out;
}
function notes(){
 const id=song().data+V.part;if(lists[id])return lists[id];const s=D(),l=D().pages[V.part].a4.flatMap(scan).sort((a,b)=>a.tick-b.tick);
 l.forEach((n,i)=>{const bar=l[i+1]?.bar===n.bar?l[i+1].tick:s.starts[n.bar];n.d=(bar-n.tick)/5040;n.beat=1+(n.tick-s.starts[n.bar-1])/10080;n.i=i});return lists[id]=l;
}
const book=()=>F.store[V.song+'/'+V.part]??={e:{n:{},b:{},s:[]},undo:[],redo:[]};
const at=()=>notes()[F.sel=Math.max(0,Math.min(notes().length-1,F.sel))];
const span=()=>F.range==null?[F.sel,F.sel]:[Math.min(F.range,F.sel),Math.max(F.range,F.sel)];
const chosen=()=>notes().slice(span()[0],span()[1]+1);
/** 直した後の音 */
const view=n=>{const e=book().e.n[n.tick]??{},h=n.heads[0];return {r:e.r??n.rest,d:e.d??n.d,p:e.p??h?.p??n.base+4,a:e.a??h?.a??0,marks:e.marks??[],changed:e.r!=null||e.d!=null||e.p!=null||e.a!=null,chord:e.chord??[]}};
const lengths={16:'倍全',8:'全',4:'2分',2:'4分',1:'8分',.5:'16分',.25:'32分',.125:'64分'};
const lengthOf=d=>lengths[d]?lengths[d]:lengths[d/1.5]?'付点'+lengths[d/1.5]:lengths[d/1.75]?'複付点'+lengths[d/1.75]:'';
// ---- 押された印
const uniq=['dyn','bow','finger','string','head','tech','tremolo','words','meter','key','clef','staffClef','barline','pattern','appoggiatura'];
function pressedOp(op){
 const [k,v,x]=op.split(':'),n=view(at()),b=book().e.b[at().bar]??[];
 if(k==='dur')return !n.r&&n.d===+v||n.r&&n.d===+v;if(k==='rest')return n.r;if(k==='kind')return n.r===(v==='rest');if(k==='dot')return !!lengths[n.d/1.5];if(op==='rhythm:dots')return !!lengths[n.d/1.75];
 if(k==='alt')return !n.r&&n.a===+v;if(k==='putName')return !n.r&&n.p%7===+v;if(k==='lane')return F.lane===+v;if(k==='family')return F.fam===+v;if(k==='fix')return F.tab===v;if(k==='unitLength')return F.next===+v;
 if(k==='viewbar')return F.view;if(k==='sidebar')return F.panel&&F.tab==='check';if(k==='barMode')return F.panel&&F.tab==='bars';if(k==='fixView')return F.focus;if(k==='palette')return F.panel;if(k==='rangeSelect')return F.range!=null;if(k==='slur')return F.slur!=null||n.marks.includes(op);
 if(k in F.pick)return F.pick[k]===v;return F.on.has(op)||n.marks.includes(op)||b.includes(op)||book().e.s.some(s=>s.op===op&&s.a<=at().tick&&s.b>=at().tick);
}
const names=new Map(),looks=new Map();for(const l of [...SIGNS.families.flatMap(f=>f[2].map(g=>g[1])),...SIGNS.notes.map(g=>g[1]),...['key','view','line','list','review','head','step','focus','card','bars','voice','play','all','next'].map(k=>SIGNS[k])])for(const [op,name,face] of l){if(!names.has(op))names.set(op,name);if(!looks.has(op))looks.set(op,face)}for(const [,name,op] of SIGNS.commands)if(!names.has(op))names.set(op,name);
const nameOf=op=>rename[op]??names.get(op)??op;
const key=([op,name,face,long],cls='')=>{const go=moved[op]??'sign:'+op,t=rename[op]??name,f=rename[op]??face,word=!f.includes('<svg')&&!f.includes('metre'),w=word&&f.replace(/<[^>]*>/g,'').length>4;return '<button class="k '+cls+(long||w?' long':'')+(word?' word':'')+'" data-do="'+go+'" aria-label="'+esc(t)+'" title="'+esc(t)+'"'+pressed(pressedOp(op))+'>'+f+'</button>'};
const keys=(l,cls)=>'<div class="signs">'+l.map(x=>key(x,cls)).join('')+'</div>';
const strip=(l)=>l.map(x=>key(x)).join('');
// ---- 欄
const tabsOf=[['check','確認'],...SIGNS.kinds.map(([k,t])=>[k,t])];
function fixDraw(){
 if(!fixing())return;const bars=$('#cbars'),box=$('.panel.fix'),n=at(),v=view(n),keep=$$('[data-keep]').map(e=>[e.dataset.keep,e.scrollLeft,e.scrollTop]);
 const pos='第'+n.bar+'小節　'+(+n.beat.toFixed(2))+'拍目';
 bars.innerHTML=F.focus?'<div class="strip" data-keep="focus">'+strip(SIGNS.focus.filter(x=>!['undo','redo'].includes(x[0])))+strip(SIGNS.key.filter(x=>['undo','redo','rangeSelect','commands'].includes(x[0])))+'</div>':
  '<div class="strip" data-keep="key">'+(phone()?key(SIGNS.focus.find(x=>x[0]==='fixPlay')):'')+strip(SIGNS.key)+'</div>'+(F.view?'<div class="strip" data-keep="view">'+strip(SIGNS.view)+'</div>':'')+(phone()?'':'<div class="fams"><div class="strip" data-keep="fams">'+SIGNS.families.map(([t],k)=>'<button data-do="sign:family:'+k+'"'+pressed(F.fam===k&&F.tab==='signs')+'>'+t+'</button>').join('')+'</div>'+strip(SIGNS.all)+'</div>');
 box.hidden=!F.panel;if(F.panel){
  const left=song().check?.length??0,head='<div class="now-note"><b>'+pos+(F.lane>1?'　声部'+F.lane:'')+'</b><span class="grow">'+(v.r?lengthOf(v.d)+'休符':lengthOf(v.d)+'音符　'+esc([v.p,...v.chord].map((p,i)=>pitch(p,i?0:v.a)).join('・')))+(chosen().length>1?'　'+chosen().length+'音を選択中':'')+'</span></div>',step=F.slur!=null?'<p class="step"><b>スラー</b>　終わりの音を押してください '+strip(SIGNS.step)+'</p>':F.range!=null?'<p class="step">端にする音を押すと、そこまで広がります '+strip(SIGNS.line.filter(x=>x[0]==='clearRange'))+'</p>':'';
  box.innerHTML='<nav class="fix-tabs" data-keep="tabs">'+tabsOf.map(([k,t])=>'<button data-do="sign:fix:'+k+'"'+pressed(F.tab===k)+'>'+t+(k==='check'&&left?' '+left:'')+'</button>').join('')+'<button data-do="sign:palette" aria-label="校訂欄を閉じる">×</button></nav>'+(['notes','signs'].includes(F.tab)?head+step:'')+'<div class="fix-body" data-keep="body-'+F.tab+(F.tab==='signs'?F.fam:'')+'">'+panels[F.tab]()+'</div>';
 }
 for(const [k,x,y] of keep){const e=$('[data-keep="'+k+'"]');if(e){e.scrollLeft=x;e.scrollTop=y}}
 const on=$('.fams [aria-pressed=true],.fix-fams [aria-pressed=true]');if(on&&F.shown!==F.fam){F.shown=F.fam;const p=on.parentNode;p.scrollLeft=on.offsetLeft-p.clientWidth/2+on.offsetWidth/2}
}
const block=(t,l,cls)=>l.length?(t?'<h4>'+t+'</h4>':'')+keys(l,cls):'';
const pickOps=(l,...k)=>l.filter(x=>k.includes(x[0].split(':')[0]));
const panels={
 check(){
  const l=song().check??[];if(!l.includes(F.check))F.check=l[0]??0;
  return (l.length?'<p><b>第'+F.check+'小節</b>　残り '+l.length+'<br><small>音が違うかもしれません。原譜と見比べてください（原譜との並べ表示は見本では省略）。</small></p>'+keys(SIGNS.card.filter(x=>x[0].startsWith('check')))+'<h4>違うところを選んで直す</h4>'+keys(SIGNS.card.filter(x=>x[0].startsWith('fix')))+'<h4>この小節を決める</h4>'+keys(SIGNS.card.filter(x=>/^(memo|settle)/.test(x[0])),'wide-key')+'<h4>残りの小節</h4>'+l.map(b=>'<div class="ver"><button class="grow" data-do="bar:'+b+'">第'+b+'小節</button><button class="prime" data-do="good:'+b+'">合っている</button></div>').join(''):'<p>確認が必要な小節はありません。このまま、上のタブから自由に直せます。</p>'+keys(SIGNS.card.filter(x=>!/^(issue)/.test(x[0])),'wide-key'))+block('結の提案・枠の候補があるとき',SIGNS.review)+block('まとめて確認・依頼',SIGNS.list);
 },
 bars:()=>'<p><b>第'+[...new Set([chosen()[0].bar,chosen().at(-1).bar])].join('〜')+'小節</b></p>'+keys(SIGNS.bars.filter((x,i,l)=>l.findIndex(y=>y[0]===x[0])===i),'wide-key'),
 frame:()=>'<p>'+SIGNS.kinds.find(k=>k[0]==='frame')[3]+'</p>'+block('',[...pickOps(SIGNS.view,'map','scan','align')],'wide-key')+'<small>枠そのものを動かす画面は、今のものを使います。</small>',
 notes:()=>SIGNS.notes.map(([t,l])=>block(t,l)).join('')+block('入力',pickOps(SIGNS.head,'kind','nextUnit','addNext','rhythm'))+block('声部の表示',pickOps(SIGNS.head,'soloVoice','tint')),
 signs(){
  const [t,tip,g]=SIGNS.families[F.fam];
  return (phone()||F.focus?'<div class="strip fix-fams" data-keep="ffams">'+SIGNS.families.map(([t],k)=>'<button data-do="sign:family:'+k+'"'+pressed(F.fam===k)+'>'+t+'</button>').join('')+strip(SIGNS.all)+'</div>':'<h3>'+t+'</h3>')+(tip?'<p class="dim">'+tip+'</p>':'')+(F.fam===0?block('音名',pickOps(SIGNS.head,'putName')):'')+(F.fam===11?block('声部',SIGNS.voice.filter(x=>!(x[0] in moved)&&!/^member|^trill|^hearH/.test(x[0])))+block('和音・トリル・和声が付いた音で',SIGNS.voice.filter(x=>/^member|^trill|^hearH/.test(x[0]))):'')+g.map(([t,l])=>block(t,l)).join('')+block('選択と確かめ方',SIGNS.line);
 }
};
// ---- 直す
function change(f){const b=book(),was=JSON.stringify(b.e);f(b.e);if(JSON.stringify(b.e)===was)return;b.undo.push(was);b.redo=[];refresh()}
function refresh(){marks();fixDraw()}
const edit=(e,n)=>e.n[n.tick]??={},flip=(l,op)=>{const [k]=op.split(':'),i=l.indexOf(op);if(i>=0){l.splice(i,1);return}if(uniq.includes(k)){const j=l.findIndex(x=>x.split(':')[0]===k);if(j>=0)l.splice(j,1)}l.push(op)};
const mark=op=>change(e=>{const l=chosen().filter(n=>!/^(art|bow|finger|string|head|courtesy|parenthesized|arpeggio)/.test(op)||!view(n).r||/fermata|breath|caesura/.test(op));if(!l.length)return toast('音符を選択してください');for(const n of l){const m=edit(e,n);flip(m.marks??=[],op)}});
const barMark=op=>change(e=>{const l=e.b[at().bar]??=[];flip(l,op)});
const line=op=>{const l=chosen();if(l.length<2){if(/^(wedge|beam)/.test(op))return toast('「範囲選択」で2音以上を選んでください');return mark(op)}change(e=>{const a=l[0].tick,b=l.at(-1).tick,i=e.s.findIndex(s=>s.op===op&&s.a===a&&s.b===b);i>=0?e.s.splice(i,1):e.s.push({op,a,b})})};
const pitched=f=>{const l=chosen().filter(n=>!view(n).r);if(!l.length)return toast('音符を選択してください');change(e=>{for(const n of l){const v=view(n),r=f({p:v.p,a:v.a});Object.assign(edit(e,n),r)}})};
const semis=[0,2,4,5,7,9,11],semi=(p,a)=>12*Math.floor(p/7)+semis[(p%7+7)%7]+a;
function moveBy(d){pitched(({p,a})=>{const t=semi(p,a)+d;if(!d){for(const q of [p+1,p-1]){const b=t-semi(q,0);if(Math.abs(b)<=1)return {p:q,a:b}}return {p,a}}const c=[p-1,p,p+1,p+d].map(q=>({p:q,a:t-semi(q,0)})).filter(x=>Math.abs(x.a)<=1).sort((x,y)=>Math.abs(x.a)-Math.abs(y.a)||d*(y.a-x.a));return c[0]??{p,a}})}
const setLength=d=>change(e=>{for(const n of chosen())edit(e,n).d=d});
function select(i,quiet){F.sel=Math.max(0,Math.min(notes().length-1,i));if(F.slur!=null&&F.slur!==F.sel){const a=Math.min(F.slur,F.sel),b=Math.max(F.slur,F.sel);F.slur=null;const l=notes();change(e=>e.s.push({op:'slur',a:l[a].tick,b:l[b].tick}))}if(!T.on){V.follow=true;seek(tickSec(at().tick))}refresh();if(!quiet&&!T.on)place(true)}
const toggleOn=op=>{F.on.has(op)?F.on.delete(op):F.on.add(op)};
const only='見本では、押した状態だけが変わります';
function sign(op){
 const [k,v,x]=op.split(':'),stays=['bpm','unit','tick','loop','unpin','pick'].includes(k);if(!stays)shade.hidden=true;
 const again=()=>{if(F.sheet==='play'&&!shade.hidden)playSheet();else refresh()};
 if(k==='undo'||k==='redo'){const b=book(),from=b[k],to=b[k==='undo'?'redo':'undo'];if(!from.length)return toast(k==='undo'?'取り消すものはありません':'やり直すものはありません');to.push(JSON.stringify(b.e));b.e=JSON.parse(from.pop());return refresh()}
 if(k==='family'){F.fam=+v;F.tab='signs';return panelOn()}if(k==='families')return sheet(sheetHead('分類を選択')+'<div class="signs">'+SIGNS.families.map(([t],i)=>'<button class="k long word" data-do="sign:family:'+i+'"'+pressed(F.fam===i)+'>'+t+'</button>').join('')+'</div>');
 if(k==='fix'){F.tab=v;return panelOn()}if(k==='sidebar'||k==='checkup'){if(k==='sidebar'&&F.panel&&F.tab==='check')F.tab='signs';else F.tab='check';return panelOn()}if(k==='barMode'){F.tab=F.tab==='bars'?'signs':'bars';return panelOn()}
 if(k==='palette'){F.panel=!F.panel;return resize()}if(k==='viewbar'){F.view=!F.view;return resize()}if(k==='fixView'){F.focus=!F.focus;return resize()}
 if(k==='commands')return search();if(k==='lane'){F.lane=+v;return refresh()}if(k==='step')return select(F.sel+ +v);
 if(k==='rangeSelect'){F.slur=null;F.range=F.range==null?F.sel:null;return refresh()}if(k==='clearRange'||k==='pickClear'){F.range=null;return refresh()}if(k==='rangeMeasure'){const l=notes().filter(n=>n.bar===at().bar);F.range=l[0].i;F.sel=l.at(-1).i;return refresh()}if(k==='cancelSlur'){F.slur=null;return refresh()}
 if(k==='check'){const l=song().check??[];if(!l.length)return toast('確認が必要な小節はありません');F.tab='check';F.check=l[(Math.max(0,l.indexOf(F.check))+ +v+l.length)%l.length];acts.bar(F.check);return}
 if(k==='settle'){if(!song().check?.length)return toast('この小節の確認は済んでいます');return acts.good(F.check||song().check[0])}
 if(k==='memoBar')return sheet(sheetHead('メモして保留')+'<textarea style="min-height:90px" aria-label="直し方のメモ" placeholder="例　3拍目の音が違うかも"></textarea><div class="row"><span class="grow"></span><button class="prime" data-do="shut">保留にする</button></div>');
 if(k==='nextUnit')return sheet(sheetHead('次に入力する音価')+'<div class="signs">'+SIGNS.next.map(q=>key(q)).join('')+'</div>');if(k==='unitLength'){F.next=+v;return refresh()}
 if(k==='stand')return acts.full();if(k==='recent'||k==='library')return acts.shelf();if(k==='workspace')return acts.mode({ink:'write'}[v]??v);if(k==='turn'||k==='prev'||k==='next')return turn(k==='prev'||v==='-1'?-1:1);
 if(k==='play'||k==='fixPlay')return acts.play();if(k==='hear'){seek(tickSec(D().starts[Math.max(0,at().bar-2)]));if(!T.on)play();return}
 if(k==='playMore')return playSheet();
 if(k in F.pick){F.pick[k]=v;toast(only);return again()}
 if(['fit','visible','margin','sourceBreaks','fold','prefix','prefixTime','tick','loop','pick','concertPitch','expand','soloVoice','tint','insertMode','repitch'].includes(k)||op==='mode:input'){toggleOn(op);if(!['tint','soloVoice'].includes(k))toast(only);return again()}
 if(['zoom','size','bpm','fixCols','unpin'].includes(k)){toast(only);return again()}
 // 音
 if(k==='dur')return setLength(+v);if(k==='scale')return setLength(view(at()).d*+v);if(k==='dot'||op==='rhythm:dots'){const d=view(at()).d,z=k==='dot'?1.5:1.75,was=[1.5,1.75].find(q=>lengths[d/q]);return setLength(was===z?d/z:(was?d/was:d)*z)}
 if(k==='rest'||k==='kind')return change(e=>{const r=k==='kind'?v==='rest':!view(at()).r;for(const n of chosen())edit(e,n).r=r});
 if(k==='semi'||k==='laneShift')return moveBy(+v);if(k==='respell')return moveBy(0);if(k==='pitch')return pitched(({p,a})=>({p:p+ +v,a}));if(k==='alt')return pitched(({p,a})=>({p,a:a===+v&&+v?0:+v}));
 if(k==='putName')return change(e=>{const n=at(),w=view(n),o=Math.round((w.p- +v)/7);Object.assign(edit(e,n),{p:+v+7*o,a:0,r:false})});
 if(k==='addNext'||k==='laneAdd'||k==='laneRest'){if(F.sel<notes().length-1)F.sel++;return change(e=>Object.assign(edit(e,at()),{r:k==='laneRest',d:F.next}))}
 if(k==='chord')return pitched(({p,a})=>({chord:[...new Set([...view(at()).chord,p+ +v-1])]}));if(k==='clearChord')return change(e=>{for(const n of chosen())delete edit(e,n).chord});
 if(k==='wholeRest')return change(e=>{for(const n of notes().filter(n=>n.bar===at().bar))edit(e,n).r=true});
 if(k==='slur'){if(F.range!=null&&chosen().length>1)return line('slur');const n=at(),l=book().e.s,i=l.findIndex(s=>s.op==='slur'&&s.a<=n.tick&&s.b>=n.tick);if(i>=0)return change(e=>e.s.splice(i,1));F.slur=F.slur==null?F.sel:null;return refresh()}
 if(k==='tie'){if(view(at()).r)return toast('音符を選択してください');return mark(op)}
 if(k==='triplet'||/^rhythm:\d/.test(op)||k==='fitTuplet')return line(op);if(k==='rhythm')return rhythm();
 if(k==='wedge'||k==='beam'||op.startsWith('detail:')&&chosen().length>1)return line(op);
 if(['meter','key','clef','staffClef','barline','repeat','pattern','beatPattern','break','routeEdit','freeTime','atonal','fermata'].includes(k)&&v!==undefined||['freeTime','atonal'].includes(k)||['format'].includes(k))return barMark(op);
 if(['splitBar','joinBars','blankAt','dropBars','append','insert','insertAfter'].includes(k))return barMark(op);
 if(['decision','useFrame','skipFrame','reviewedSource'].includes(k)){toast('「'+nameOf(op)+'」にしました（見本）');return}
 if(['art','dyn','bow','finger','string','head','tech','tremolo','words','side','detail','appoggiatura','effect','fermata','memberTie','memberCue'].includes(k)||['courtesy','parenthesized','arpeggio','cue','flipStem','memberSlur','duplicate','figureRepeat','hand','prall'].includes(k)||k==='figureRepeat')return mark(op);
 // 詳しい入力欄や別の画面を開く道具
 const symbol=SIGNS.families.some(f=>f[2].some(g=>g[1].some(x=>x[0]===op)));
 sheet(sheetHead(nameOf(op))+'<p>今の奏にある'+(symbol?'入力欄':'画面')+'を、そのままここから開きます。中身は、この見本では省いています。</p>'+(symbol&&!['route','restGroup','bars','insertMany','pagination','noteNames','tuning','drum','transposition','ambitus','check','view','magnify','yui','draftBatch'].includes(k)?'<div class="row"><span class="grow"></span><button class="prime" data-do="marked:'+op+'">付けたことにする</button></div>':''));
}
const sheetHead=t=>{F.sheet=null;return '<div class="row"><h2 class="grow">'+esc(t)+'</h2><button data-do="shut">閉じる</button></div>'};
function panelOn(){const was=F.panel;F.panel=true;was?refresh():resize()}
function resize(){fixDraw();pages()}
function rhythm(){
 const l=chosen(),n=l.length>1?l.length:3,num=(k,v)=>'<input id="r-'+k+'" type="number" min="1" max="512" value="'+v+'" style="width:100%">',sel=(k,o)=>'<select id="r-'+k+'" style="width:100%">'+o.map(t=>'<option>'+t+'</option>').join('')+'</select>',f=(t,h)=>'<label><small>'+t+'</small>'+h+'</label>';
 const lens=SIGNS.families[0][2][0][1].filter(q=>q[0].startsWith('dur')).concat(SIGNS.commands.filter(q=>/^dur:(16|32)$/.test(q[2])).map(q=>[q[2],q[1],q[1]]),SIGNS.families[0][2].find(g=>g[0]==='臨時記号・付点')[1].filter(q=>['dot','rhythm:dots'].includes(q[0])));
 sheet(sheetHead('音価・付点・連符')+keys(lens)+'<h3>'+(l.length>1?'選択範囲の連符':'選択音を等分')+'</h3><div class="two4">'+f('連符の数',num('a',n))+f('通常の数',num('b',l.length>1?Math.max(1,n-1):2))+f('括弧',sel('c',['自動','表示','非表示']))+f('数字',sel('d',['分割数','比率','なし']))+f('位置',sel('e',['自動','上','下']))+f('線幅',num('f',1))+'</div><div class="row"><span class="grow"></span><button class="prime" data-do="tuplet">連符にする</button></div>');
}
function playSheet(){sheet(sheetHead('再生の設定')+keys(SIGNS.play.filter(x=>!(x[0] in moved)),'wide-key')+'<small>今の再生の帯にある道具です。</small>');F.sheet='play'}
function search(){sheet(sheetHead('コマンド')+'<input id="cmd" type="search" placeholder="日本語・記号で探す" aria-label="コマンドを探す"><div id="found" class="found"></div>');found('');if(!phone())$('#cmd').focus()}
function found(q){const f=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,''),l=SIGNS.commands.filter(x=>f(x[1]+x[0]).includes(f(q)));$('#found').innerHTML='<small>'+l.length+' 件</small>'+l.map(([c,t,op])=>'<button data-do="'+(moved[op]??'sign:'+op)+'"><span class="grow">'+esc(t)+'</span><small>'+esc(c)+'</small></button>').join('')}
Object.assign(window,{fixActs:{sign:(...a)=>sign(a.join(':')),marked(...a){shade.hidden=true;mark(a.join(':'))},tuplet(){const a=+$('#r-a').value,b=+$('#r-b').value,num=$('#r-d').value,op='ratio:'+(num==='比率'?a+':'+b:num==='なし'?'':a);shade.hidden=true;if(!(a>0&&b>0))return toast('数を確かめてください');line(op)}}});
document.addEventListener('input',e=>{if(e.target.id==='cmd')found(e.target.value)});
// ---- 紙面に重ねる
const label=op=>{const [k,...r]=op.split(':');if(k==='ratio')return r.join(':')||' ';if(k==='triplet')return '3';if(/^rhythm:\d/.test(op))return r[0];if(k==='words')return r[0];if(k==='meter'&&/\//.test(r[0]))return r[0];if(k==='key')return +r[0]?(r[0]>0?'♯':'♭')+Math.abs(r[0]):'♮';if(k==='finger')return r[0];return (looks.get(op)??nameOf(op)).replace(/<[^>]*>/g,'').trim()||nameOf(op)};
function put(op,x,y,h,mid){
 const f=looks.get(op)??'',m=/<svg[^>]*viewBox="([^"]*)"[^>]*>([\s\S]*)<\/svg>/.exec(f);
 if(m&&!['tie','slur'].includes(op)){const [,,w,t]=m[1].split(' ').map(Number),H=Math.min(h*1.25,t*h/16),W=w*H/t;return '<svg x="'+(mid?x-W/2:x)+'" y="'+(y-H)+'" width="'+W+'" height="'+H+'" viewBox="'+m[1]+'">'+m[2]+'</svg>'}
 return '<text x="'+x+'" y="'+(y-h*.12)+'" font-size="'+h*.86+'"'+(mid?' text-anchor="middle"':'')+(op.startsWith('words')?' font-style="italic"':'')+'>'+esc(label(op))+'</text>';
}
const note=(d,r)=>{const base=[8,4,2,1,.5,.25,.125].find(b=>[1,1.5,1.75].some(z=>b*z===d))??[8,4,2,1,.5,.25,.125].find(b=>b<=d)??.125;const f=r?(d>=8?looks.get('wholeRest'):looks.get('rest')):SIGNS.next.find(q=>q[0]==='unitLength:'+base)[2],m=/viewBox="([^"]*)"[^>]*>([\s\S]*)<\/svg>/.exec(f);return {box:m[1].split(' ').map(Number),d:m[2],dots:d===base?0:d===base*1.5?1:2}};
const under=op=>/^(dyn|wedge|detail:pedal|lyric|annotation:figures|side:.*:below)/.test(op);
function marks(){
 if(V.screen!=='song')return;$$('.ed').forEach(e=>e.remove());if(song().kind!=='score'||!has()||!P.leaves.length)return;
 const e=book().e,all=notes(),index=new Map(all.map(n=>[n.tick,n])),[a,b]=span(),edits=fixing();
 for(const leaf of P.leaves)for(const d of leaf.children){
  const l=scan(d.page),at=new Map(l.map(n=>[n.tick,n]));let s='';
  for(const n of l){
   const g=index.get(n.tick),x=n.x,sp=n.sp,v=g&&view(g);if(!g)continue;let top=Math.min(n.q[4],...n.heads.map(h=>h.y))-1.6*sp,low=Math.max(n.q[5],...n.heads.map(h=>h.y))+1.4*sp;
   if(edits&&g.i>=a&&g.i<=b)s+='<rect x="'+(x-.7*sp)+'" y="'+(n.q[4]-1.2*sp)+'" width="'+2.6*sp+'" height="'+6.4*sp+'" rx="2" fill="#4a3cc0" fill-opacity=".13"'+(g.i===F.sel?' stroke="#4a3cc0" stroke-width=".9"':'')+'/>';
   if(v.changed||v.chord.length){
    if(v.changed)for(const h of n.heads)s+='<rect x="'+(h.x-.15*sp)+'" y="'+(h.y-.62*sp)+'" width="'+1.6*sp+'" height="'+1.24*sp+'" fill="#fffefb" fill-opacity=".86"/>';
    const y=p=>n.q[5]-(p-n.base)*sp/2;
    if(v.r){const r=note(v.d,true),k=sp/8.5;s+='<svg x="'+x+'" y="'+((n.q[4]+n.q[5])/2-r.box[3]*k/2)+'" width="'+r.box[2]*k+'" height="'+r.box[3]*k+'" viewBox="'+r.box.join(' ')+'">'+r.d+'</svg>'}
    else for(const [i,p] of [v.p,...v.chord].entries()){if(!i&&!v.changed)continue;const q=note(i?Math.min(4,v.d):v.d),k=sp/8.5,Y=y(p);top=Math.min(top,Y-3.6*sp);low=Math.max(low,Y+1.2*sp);
     s+='<svg x="'+(x-1.5*k)+'" y="'+(Y+.5*sp+1.5*k-q.box[3]*k)+'" width="'+q.box[2]*k+'" height="'+q.box[3]*k+'" viewBox="'+q.box.join(' ')+'">'+q.d+'</svg>';
     for(let z=n.q[5]+sp;z<=Y+.1;z+=sp)s+='<path d="M'+(x-.4*sp)+' '+z+'h'+2*sp+'" stroke="currentColor" stroke-width=".7"/>';for(let z=n.q[4]-sp;z>=Y-.1;z-=sp)s+='<path d="M'+(x-.4*sp)+' '+z+'h'+2*sp+'" stroke="currentColor" stroke-width=".7"/>';
     for(let z=0;z<q.dots;z++)s+='<circle cx="'+(x+(1.7+.6*z)*sp)+'" cy="'+(Y-.25*sp)+'" r="'+.22*sp+'"/>';
     const h=n.heads[0];if(!i&&v.a!==(h?.p===v.p?h.a:0)||!i&&v.a&&h?.p!==v.p)s+='<text x="'+(x-.3*sp)+'" y="'+(Y+.7*sp)+'" font-size="'+2.4*sp+'" text-anchor="end">'+(signOf(v.a)||'♮')+'</text>'}
   }
   for(const op of v.marks){if(op==='tie'){const t=all[g.i+1],z=t&&at.get(t.tick),X=z&&z.q[4]===n.q[4]?z.x:x+5*sp,Y=(n.heads[0]?.y??n.q[5])+sp;s+='<path d="M'+(x+sp)+' '+Y+'Q'+(x+X)/2+' '+(Y+1.6*sp)+' '+X+' '+Y+'" fill="none" stroke="currentColor" stroke-width="1.1"/>';continue}
    if(under(op)){s+=put(op,x+.6*sp,low+2.4*sp,2.3*sp,true);low+=2.5*sp}else{s+=put(op,x+.6*sp,top,2.2*sp,true);top-=2.4*sp}}
  }
  for(const q of e.s){const row=l.filter(n=>n.tick>=q.a&&n.tick<=q.b);for(const y of new Set(row.map(n=>n.q[4]))){
   const r=row.filter(n=>n.q[4]===y),sp=r[0].sp,x1=r[0].x+.5*sp,x2=Math.max(r.at(-1).x+.8*sp,x1+3*sp),up=Math.min(y,...r.flatMap(n=>n.heads.map(h=>h.y)))-1.7*sp,dn=Math.max(r[0].q[5],...r.flatMap(n=>n.heads.map(h=>h.y)))+2.6*sp;
   if(q.op==='slur')s+='<path d="M'+x1+' '+up+'Q'+(x1+x2)/2+' '+(up-2.6*sp)+' '+x2+' '+up+'" fill="none" stroke="currentColor" stroke-width="1.3"/>';
   else if(q.op.startsWith('wedge')){const c=q.op.endsWith('crescendo')&&!q.op.includes('decre')&&!q.op.includes('dimin');s+='<path d="M'+(c?x2:x1)+' '+(dn-.7*sp)+'L'+(c?x1:x2)+' '+dn+'L'+(c?x2:x1)+' '+(dn+.7*sp)+'" fill="none" stroke="currentColor" stroke-width=".9"/>'}
   else{const Y=up-1.2*sp;s+='<path d="M'+x1+' '+(Y+.7*sp)+'V'+Y+'H'+x2+'V'+(Y+.7*sp)+'" fill="none" stroke="currentColor" stroke-width=".8"/>'+put(q.op,(x1+x2)/2,Y-.3*sp,2.1*sp,true)}
  }}
  for(const q of d.page.p)for(let bar=q[0];bar<=q[1];bar++){const sp=(q[5]-q[4])/4,end=/^(repeat:end|barline|break|append|insertAfter|blankAt:after|routeEdit:(both|end|dacapo|dalsegno|fine|tocoda))/;let L=0,R=0;for(const op of e.b[bar]??[])s+=end.test(op)?put(op,q[3]-sp,q[4]-(1.8+2.4*R++)*sp,2.2*sp,true):put(op,q[2]+.5*sp,q[4]-(1.8+2.4*L++)*sp,2.2*sp)}
  if(s)d.insertAdjacentHTML('beforeend','<svg class="ed" viewBox="0 0 '+d.page.w+' '+d.page.h+'">'+s+'</svg>');
 }
}
/** 紙面を押したとき。いちばん近い音を選ぶ */
function pickNote(d,q,px){const l=scan(d.page).filter(n=>n.q===q),n=l.reduce((a,b)=>Math.abs(b.x+b.sp*.6-px)<Math.abs(a.x+a.sp*.6-px)?b:a),i=notes().findIndex(x=>x.tick===n.tick);if(i>=0)select(i,true)}
