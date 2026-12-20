// PC の配置比較用。ツールバーとパレットから同じ見本を操作する。
const desktop = () => device()==='pc' && !s.fixed && s.screen!=='stand';
const editing = () => ['notation','practice'].includes(s.screen) && !originalOnly();
const panel = {left:false, visible:true, tab:s.screen==='read'?'notes':'palette', zoom:100};
const palettes = [
  ['音価・休符', [['quarter','♩','4分音符'],['eighth','♪','8分音符'],['rest','休','休符']]],
  ['臨時記号', [['flat','♭','フラット'],['natural','♮','ナチュラル'],['sharp','♯','シャープ']]],
  ['奏法・アーティキュレーション', [['accent','>','アクセント'],['tenuto','−','テヌート'],['dot','•','スタッカート'],['bow','∨','上げ弓']]],
  ['強弱記号', ['p','mp','mf','f'].map(mark=>[mark,mark,mark])]
];
const opened = new Set([0,1,2,3]);
const duration = () => {
  const n = tones(s.current).length;
  if (n===3 && s.note===2) return '2分';
  if (n>=5 && s.note<(n===6?4:2)) return '8分';
  return chosen().short ? '8分' : '4分';
};
function commandButtons(i) {
  const current = chosen(), length = duration();
  return palettes[i][1].map(([id,symbol,text])=>{
    const time = ['quarter','eighth'].includes(id);
    const on = time ? !current.rest && text.startsWith(length) : i===3 ? current.dynamic===id : current[id];
    const disabled = !editing() || (time && (length==='2分' || (length==='8分' && !current.short)));
    return btn('mark:'+id,symbol,'markBtn'+(on&&editing()?' on':'')+(i===3?' dyn':''),text,disabled);
  }).join('');
}
function mark(id) {
  const current=chosen();
  const patch = { [id]:!current[id] };
  if (['quarter','eighth'].includes(id)) {
    changeNote({short:id==='eighth',rest:false});
  } else if (['flat','natural','sharp'].includes(id)) {
    changeNote({flat:false,natural:false,sharp:false,rest:false,...patch});
  } else if (['p','mp','mf','f'].includes(id)) {
    changeNote({dynamic:current.dynamic===id?'':id});
  } else if (['accent','tenuto','dot'].includes(id)) {
    changeNote({accent:false,tenuto:false,dot:false,...patch});
  } else changeNote(patch);
}
function topMenu() {
  const menus = {
    'ファイル':[['音楽棚','go:shelf'],['楽譜を取り込む','go:import'],['持ち出し','go:carry']],
    '編集':[['編集譜を開く','go:notation'],['元に戻す','undo'],['次の音','note:next']],
    '表示':[['原譜','go:read'],['譜面台','go:stand'],['パレットの表示切替','dock'],['パレットを左右入れ替え','side'],['表示設定','settings']],
    '練習':[['練習室','go:practice'],['テンポ','bpm'],['練習記号へ移動','jump']],
    'ツール':[['Yui に依頼','go:yui'],['保存状況','info']]
  };
  const menu = Object.entries(menus).map(([name,entries])=>
    `<details name="menu"><summary>${name}</summary><div>
    ${entries.map(([text,act])=>btn(act,text,'','',act==='undo'&&!s.undo.length || act==='note:next'&&!editing() || act==='go:notation'&&originalOnly())).join('')}</div></details>`).join('');
  const tabs = {...pages,notation:'記譜室'};
  const music = s.screen==='read' || editing();
  return `<div class="pcTop"><div class="menu"><strong>奏</strong>${menu}
    <span>${music?title()+'　/　Violin I':routes[s.screen]}</span>${music?btn('info',icon('ok',15)+' '+status(),'fileState'):'<small class="fileState">K00　案 01</small>'}</div>
    <nav>${['shelf','read','notation','practice','yui','carry'].map(key=>
      btn('go:'+key,tabs[key],(key===(s.screen==='import'?'shelf':s.screen)?'active':''),'',key==='notation'&&originalOnly())).join('')}
      <div class="transport">${music && !originalOnly() ?
        tool('listen','sound','試聴')+tool('play',s.playing?'stop':'play',s.playing?'一時停止':'再生',s.playing)+
        btn('repeat',icon('loop',17)+loopText(),s.repeat?'on':'','前後を反復')+
        btn('bpm','♩ = '+s.bpm+icon('down',14),'','テンポ'):''}
        ${tool('settings','view','表示設定')}</div>
    </nav>
    ${music ? `<div class="commands">
      ${s.screen==='read'? toolbar()+tools() :
        tool('undo','undo','取り消す',false,!s.undo.length)+'<i></i>'+
        palettes.map((_,i)=>commandButtons(i)).join('<i></i>')+'<i></i>'+
        tool('pitch:-1','down','音を下げる')+btn('pitch:1',icon('down'),'tool up','音を上げる')+
        tool('note:next','right','次の音')}
      ${btn('dock',icon('shelf',17)+' パレット','panelSwitch'+(panel.visible?' on':''))}
    </div>`:''}</div>`;
}
function sidePanel() {
  if (!panel.visible) return '';
  const tabs = [['palette','パレット'],['props','プロパティ'],['notes','ノート']];
  const actions = `<div class="dockActions">${btn('side',icon(panel.left?'right':'left',16)+(panel.left?'右':'左')+'に移す')}${tool('dock','close','パレットを閉じる')}</div>`;
  const palette = palettes.map(([name],i)=>`<div class="group">
    ${btn('group:'+i,icon(opened.has(i)?'down':'right',15)+name)}
    ${opened.has(i)?'<div>'+commandButtons(i)+'</div>':''}</div>`).join('');
  const focus = `<div class="focus">${icon('practice',18)} 第 ${s.current} 小節　 /　${s.note+1} 音目</div>`;
  const props = `<div class="properties"><p>パート　　Violin I</p><p>練習記号　${letter(s.current)}</p>
    <p>音価　　　${duration()}${chosen().rest?'休符':'音符'}</p>
    ${btn('jump','練習記号へ移動','wide')}${btn('go:practice','原譜と比較','wide')}</div>`;
  const hint = originalOnly()?btn('go:yui','Yui の依頼を確認','wide'):btn('go:notation','記譜室で編集','wide');
  return `<aside class="dock">
    <div class="dockTabs">${tabs.map(([id,name])=>btn('tab:'+id,name,panel.tab===id?'selected':'')).join('')}</div>
    ${actions}
    ${panel.tab==='notes'?notebook(): (editing()?focus:hint)+(panel.tab==='props'?props:palette)}
    <div class="dockFoot">K00　/　案 01　　 合成譜・保存なし</div>
    </aside>`;
}
function notation() {
  if (!desktop() || originalOnly()) return practice();
  const first = firstPageBar();
  const page = start => `<div class="paper notation">
    <div class="paperTitle">Violin I <b>${title()}</b> ${Math.ceil(start/16)} / 4</div>
    ${phraseHead(start)}
    ${[0,4,8,12].map(i=>art(start+i,4,{notation:true,edited:true})).join('')}
    </div>`;
  return `<div class="work"><div class="column">
    <div class="desk"><div class="scroll">
      <div class="sheets" style="width:${panel.zoom}%;max-width:${(spread()?27:13.5)*panel.zoom}px">
        ${page(first)}${spread()?page(first+16):''}
      </div>
    </div></div>
    <div class="statusLine">
      <strong>編集譜</strong>　 第 ${s.current} 小節　·　${s.note+1} 音目
      ${tool('turn:-1','left','前のページ',false,first===1)} p. ${pagesLabel()} / 4
      ${tool('turn:1','right','次のページ',false,first===(spread()?33:49))}
      <span>${s.playing?'再生イメージ・無音':s.decision}</span>
      ${tool('zoom:-10','minus','縮小',false,panel.zoom===70)} ${panel.zoom}%
      ${tool('zoom:10','plus','拡大',false,panel.zoom===160)}
    </div></div>${sidePanel()}</div>`;
}
document.addEventListener('click',e=>{
  for (const menu of document.querySelectorAll('.menu details[open]')) {
    if (!menu.contains(e.target)) menu.open=false;
  }
});
document.addEventListener('keydown',e=>{
  if (e.key==='Escape') for (const menu of document.querySelectorAll('.menu details')) menu.open=false;
});
