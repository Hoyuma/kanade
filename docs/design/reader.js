// K00 案 01。合成譜と表示専用の状態だけを扱う。
const root = document.querySelector('#studio');
const dialog = document.querySelector('dialog');
const icons = {
  shelf:'M3 4h4v16H3zM10 4v16m3-15 4-1 4 15-4 1z',
  read:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  practice:'M9 17V5l11-2v12M9 17a3.5 2.7 0 1 1-7 0 3.5 2.7 0 1 1 7 0m11-2a3.5 2.7 0 1 1-7 0 3.5 2.7 0 1 1 7 0M9 9l11-2',
  yui:'M9 4q0 8 8 8-8 0-8 9 0-9-8-9 8 0 8-8zm9-3v6m-3-3h6m-2 12v5m-2.5-2.5h5',
  carry:'M4 14v5q0 2 2 2h12q2 0 2-2v-5M12 3v13m-5-5 5 5 5-5',
  left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',down:'M6 9l6 6 6-6',
  pen:'M4 16 17 3q1-1 2 0l2 2q1 1 0 2L8 20l-5 1zM14 6l4 4M4 16l4 4',
  view:'M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7zm6 10h4v6h-4z',
  ok:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7',
  close:'M5 5l14 14M19 5 5 19', plus:'M5 12h14M12 5v14',minus:'M5 12h14',
  stand:'M4 4h16l2 11H2zM12 15v6m-4 1 4-4 4 4',
  margin:'M4 6V3h16v3M4 18v3h16v-3M12 6v12m-3-9 3-3 3 3m-6 6 3 3 3-3',
  undo:'M9 5 3 11l6 6M3 11h11q8 0 6 9',
  loop:'M16 2l4 4-4 4M4 12V9q0-3 3-3h13M8 22l-4-4 4-4m12-2v3q0 3-3 3H4',
  play:'M6 4v16l14-8z',stop:'M6 5h4v14H6zM14 5h4v14h-4z',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 4v3',
  eye:'M2 12q10-15 20 0-10 15-20 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  file:'M5 2h10l5 5v15H5zM14 2v6h6M9 12h7m-7 4h4',
  cloud:'M6 19a5 5 0 0 1 0-10 6 6 0 0 1 12-1 5.5 5.5 0 0 1 0 11z',
  sound:'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 5q7 7 0 14',
  flag:'M5 21V4q4-2 7 0t8 0v10q-4 2-8 0t-7 0',
  pc:'M2 4h20v13H2zM8 21h8m-4-4v4',phone:'M6 2h12v20H6zM11 18h2'
};
const icon = (key, size=21) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key]}"/></svg>`;
const btn = (act, content, cls='', title='', disabled=false) =>
  `<button type="button" data-act="${act}" class="${cls}" ${title ? `aria-label="${title}" title="${title}"` : ''} ${disabled?'disabled':''}>${content}</button>`;
const tool = (act, glyph, title, on=false, disabled=false) =>
  btn(act,icon(glyph),'tool'+(on?' on':''),title,disabled);
const pages = {shelf:'音楽棚',read:'譜読み',practice:'練習室',yui:'Yui',carry:'持ち出し'};
const routes = { ...pages, stand:'譜面台', import:'取り込み', notation:'記譜室' };
const device = () => innerWidth >= 1220 && innerHeight > 520 ? 'pc' : 'phone';
const route = () => Object.hasOwn(routes, location.hash.slice(1)) ? location.hash.slice(1) :
  device()==='pc' ? 'notation' : 'read';
const s = {
  screen:route(), current:17, note:0, mode:'bars', width:0, fixed:false, margin:false,
  showInk:true, pen:false, lines:[], changes:{}, undo:[], repeat:true, bpm:76,
  origin:device(), draft:device(), allow:false, sync:false, imported:false, job:'ready', saved:false, conflict:true,
  source:true, decision:'', playing:false
};
const title = () => s.imported ? '朝の庭' : '風の小径';
const pc = () => (s.screen==='import'?s.draft:s.origin) === 'pc';
const local = () => s.imported && !s.sync;
const originalOnly = () => s.imported && s.job !== 'done';
const sectionStart = () => Math.floor((s.current-1)/16)*16+1;
const spread = () => (s.screen==='stand' && innerWidth>innerHeight && innerWidth>=720) ||
  (s.screen==='notation' && desktop() && innerWidth>=2200);
const firstPageBar = () => spread() ? (s.current>32?33:1) : sectionStart();
const pagesLabel = () => spread() ? (s.current>32?'3 – 4':'1 – 2') : Math.ceil(s.current/16);
const clamp = n => Math.max(1, Math.min(64,n));
const barSpan = (first,last) => first === last ? first : first + ' – ' + last;
const wide = () => s.fixed || innerWidth >= 680;
const size = () => s.mode === 'page' ? 16 : s.mode === 'line' ? 4 : s.width || (wide()?4:2);
const start = () => s.mode === 'bars' ? s.current : Math.floor((s.current-1)/size())*size()+1;
const end = () => Math.min(64,start()+size()-1);
const loopText = () => barSpan(clamp(s.current-1),clamp(s.current+1)) + ' 小節';
const art = (bar,n,opts) => systemArt(bar,n,{...s,...opts});
const status = () => pc() ? (local()?'PC 保存済み・ローカル限定':'PC 保存済み') : local() ? 'ローカル限定' :
  s.pcSaved ? 'PC 保存済み' :
  s.imported ? 'クラウド受付済み・PC 未反映' : 'PC 保存済み';

function nav() {
  return `<nav aria-label="メイン">
    ${Object.entries(pages).map(([key,text])=>btn('go:'+key, icon(key,23)+text,
      (s.screen==='import'?'shelf':s.screen==='notation'?'practice':s.screen) === key ? 'active' : '')).join('')}
    </nav>`;
}
function wave(id) {
  return `<svg viewBox="0 0 200 200" aria-hidden="true">
    <circle cx="136" cy="63" r="34" fill="#ffdfaa"/>
    ${Array.from({length:25},(_,i)=>stroke(`M-5 ${96+3*i} Q40 ${40+id*35+i*7} 99 ${109+i*2}T208 ${83+i*5}`,1.6,'#f9f6ff')).join('')}</svg>`;
}
function head() {
  const music = ['read','practice','stand'].includes(s.screen);
  const stand = s.screen==='stand';
  return `<header>${music && !stand ? tool('go:shelf','left','音楽棚へ') : ''}
    <div class="heading">${music ? `<strong>${title()}</strong><small>Violin I<span> / </span>${(s.screen==='read' && s.mode==='page') || stand ? 'p. '+pagesLabel()+' / 4' : '第 '+s.current+' 小節'}</small>` :
      `<strong>奏　kanade</strong>`}</div>
    ${stand ? btn('go:read',icon('lock',17)+' 編集ロックを解除','outline') :
      (music ? btn('info',icon('ok',16)+' オフライン可','offline','この曲の保存状態') : '<small>K00　案 01</small>') +
      tool('settings','view','表示設定')}
    </header>`;
}
function toolbar() {
  return `<div class="toolbar"><div class="switch">
    ${btn('mode:page','原譜',s.mode==='page'?'on':'')}
    ${btn('mode:line','段',s.mode==='line'?'on':'')}
    ${btn('width',(s.mode==='bars'?size():'')+'小節'+icon('down',14),s.mode==='bars'?'on':'')}
    </div>
    ${tool('margin','margin','上下の余白',s.margin)}
    ${tool('pen','pen','書き込み',s.pen)}
    ${tool('go:stand','stand','譜面台')}
  </div>`;
}
function tools() {
  return `<div class="tools">${tool('pen','pen','ペン',s.pen)}
    ${tool('undoInk','undo','線を取り消す',false,!s.lines.length)}
    ${tool('ink','eye','書き込みを表示',s.showInk)}
    ${tool('margin','margin','上下の余白',s.margin)}
    ${tool('go:stand','stand','譜面台')}</div>`;
}
function pageArt(first,stand=false) {
  const page = Math.ceil(first/16);
  return `<section class="paper full"><div class="paperTitle">Violin I <b>${title()}</b> ${page} / 4</div>
    ${phraseHead(first)}
    ${[0,4,8,12].map(i=>art(first+i,4,{plain:stand})).join('')}</section>`;
}
function phraseHead(first) {
  return `<div class="tempo"><b>${letter(first)}</b><i>Andante cantabile</i><span>♩ = 76</span></div>`;
}
function readMusic() {
  if (s.mode === 'page') return pageArt(start());
  const bars = size(), row = s.mode==='line'?4:Math.min(bars,wide()?4:2);
  const first = start(), result = [];
  const limit = Math.min(65, first+Math.max(4*row,bars));
  for (let n=first; n<limit; n+=row) {
    result.push(art(n,Math.min(row,limit-n),{edited:!s.source}));
  }
  return `<section class="paper strips ${row===1?'one':''}">
    ${!s.source?'<small class="edition">編集譜</small>':''}${phraseHead(first)}${result.join('')}<div class="paperEnd">Violin I　 ·　${title()}</div></section>`;
}
function pager(stand=false) {
  const first = stand ? firstPageBar() : start(), byPage = stand || s.mode==='page';
  const prev = stand ? 'turn:-1':'step:-1', next = stand ? 'turn:1':'step:1';
  return `<div class="pager">
    ${btn(prev,icon('left',26),'arrow','前へ',first===1)}
    ${btn(stand?'pages':'jump',`<span class="position"><b>${byPage?'p. '+pagesLabel():barSpan(first,end())}</b> / ${byPage?'4':'64 小節'} ${icon('down',14)}</span>
      <span class="track"><i style="width:${(stand?first+(spread()?31:15):end())/64*100}%"></i></span>`,'jump','位置を選ぶ')}
    ${btn(next,icon('right',26),'arrow forward','次へ',byPage?first===(spread()?33:49):end()===64)}
  </div>`;
}
function side() { return desktop() ? sidePanel() : ''; }
function notebook() {
  return `<div class="notebook"><h2>${icon('flag')} 練習ノート</h2>
    <div class="entry"><small>練習記号 ${letter(s.current)}</small>
      <h3>第 ${s.current} 小節</h3>
      ${s.current===17 ? '入りのファ♯を確認。<br>弓を返す前に少し余裕を。' : '前後の小節とつなげて弾く。'}
    </div>
    ${s.screen==='read'?btn('go:practice',icon('practice')+' 練習室で確認','primary wide'):''}
    <h4>練習記号へ移動</h4>
    ${['A','B','C','D'].map((t,i)=>btn('bar:'+(i*16+1),`<b>${t}</b> ${i*16+1} – ${i*16+16} 小節 ${icon('right',16)}`,'cue '+(letter(s.current)===t?'on':''))).join('')}
    <h4>原譜 v1</h4><p>${status()}</p></div>`;
}
function reader() {
  return `<div class="work"><div class="column">${desktop()?'':toolbar()}
    ${s.pen?'<div class="tip">ペンで書く　·　指でスクロール</div>':''}
    <div class="desk ${s.pen?'drawing':''} ${s.fixed?'fixed':''}">
    <div class="scroll">${readMusic()}</div>${desktop()?'':tools()}</div>
    ${pager()}</div>${side()}</div>`;
}
function stand() {
  const left = firstPageBar();
  return `<div class="stand ${spread()?'spread':''}">
    ${pageArt(left,true)}${spread()?pageArt(left+16,true):''}
    ${btn('turn:-1','','turn','前のページ')}${btn('turn:1','','turn','次のページ')}
    </div>${pager(true)}`;
}
