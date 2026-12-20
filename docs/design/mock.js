
function chosen() {
  return s.changes[s.current+'-'+s.note] || {sharp:s.current!==17 && (s.current-1)%16===0 && !s.note,delta:0};
}
function practice() {
  if (originalOnly()) return content('原譜で練習', '編集譜が届くまで、原譜に書き込めます。',
    btn('go:read','原譜を開く','primary wide')+btn('go:yui','Yui の依頼を確認','wide'));
  const change = chosen();
  const length = duration();
  const eighth = length==='8分' && !change.short;
  const name = ['ド','レ','ミ','ファ','ソ','ラ','シ','ド','レ','ミ','ファ','ソ','ラ']
    [tones(s.current)[s.note]+change.delta+2] + (change.sharp?'♯':change.flat?'♭':change.natural?'♮':'');
  const pair = (edited) => `<div class="pair"><div class="pairTitle">
    <b>${edited?'編集譜':'原譜'}</b> <small>${edited ? (change.rest?'':name+'　')+length+(change.rest?'休符':'音符') : 'p. '+Math.ceil(s.current/16)}</small>
    ${edited?tool('note:next','right','次の音'):''}</div>
    <div class="zoom">${art(s.current,desktop() && s.current<64?2:1,{compare:true,edited})}</div></div>`;
  return `<div class="work"><div class="column">
    <div class="review">${icon('yui',18)} ${s.decision || (s.current===17?'要確認　ファの♯':'候補を確認')}
      ${btn('adopt','採用')}${btn('hold','保留')}${tool('nextIssue','right','次の要確認箇所')}</div>
    <div class="scroll compare">${pair(false)+pair(true)}</div>
    ${desktop()?'':`<div class="edit">
      ${tool('pitch:-1','down','音を下げる')}
      ${btn('pitch:1',icon('down'),'tool up','音を上げる')}
      ${btn('edit:sharp','♯','tool symbol'+(change.sharp?' on':''),'シャープ')}
      ${btn('edit:short',length,'tool','音価を切り替え',length==='2分'||eighth||change.rest)}
      ${btn('edit:rest','休','tool'+(change.rest?' on':''),'休符')}
      ${btn('edit:dot','・','tool symbol'+(change.dot?' on':''),'スタッカート')}
      ${tool('undo','undo','取り消す',false,!s.undo.length)}
    </div>
    <div class="player">
      ${btn('repeat',icon('loop',18)+loopText(),'range'+(s.repeat?' on':''),'前後を反復')}
      ${btn('bpm','♩ '+s.bpm+icon('down',14),'','テンポ')}
      ${tool('listen','sound','選択音を試聴')}
      ${btn('play',icon(s.playing?'stop':'play'),'primary play',s.playing?'一時停止':'再生')}
    </div>`}${s.playing?'<small class="demo">再生イメージ・音は出ません</small>':''}
    </div>${side()}</div>`;
}
function content(title,sub,body) {
  return `<main class="scroll"><div class="inner"><h1>${title}</h1><p>${sub}</p>${body}</div></main>`;
}
function cover(id=0) {
  return `<div class="cover c${id}">${wave(id)}<i>Vln. I</i></div>`;
}
function item(heading,desc,action='',picture='',extra='') {
  const body = `${picture}<span class="desc"><b>${heading}</b><small>${desc}</small></span>${extra || (action?icon('right',18):'')}`;
  return action ? btn(action,body,'item') : `<div class="item">${body}</div>`;
}
function shelf() {
  return content('音楽棚','次の合奏　 /　春の室内楽会',
    `<div class="featured">${cover()}<div><small>前回の続き　·　第 ${s.current} 小節</small>
    <h2>${title()}</h2>${btn('go:read',icon('read',18)+' 譜読みを再開','primary')}</div></div>
    <h3>楽譜を追加</h3>
    <div class="card">${item('ファイルから取り込む',pc()?'PDF・画像・MusicXML を PC に直接保存':'PDF をこの端末に保存して保管方法を選択','go:import',icon('plus'))}</div>
    <h3>最近開いた曲</h3><div class="card">
    ${item(title(),status(),'go:read',cover())}
    ${item('薄明のワルツ',s.saved?'オフライン可':'持ち出し未設定','go:carry',cover(1))}</div>`);
}
function origin() {
  return `<div class="switch origin">${btn('origin:phone',icon('phone',16)+'スマホ',!pc()?'on':'')}
    ${btn('origin:pc',icon('pc',16)+'自宅 PC',pc()?'on':'')}</div>`;
}
function importing() {
  const name = pc()?'PC の保管庫':'この端末';
  return content('楽譜を取り込む','ファイル選択後の見本です。',origin()+
    `<div class="card">${item('朝の庭.pdf','Violin I　·　4 ページ　·　5.2 MB','',icon('file'))}</div>
    <h3>保管方法</h3><div class="card">
    ${item('ローカル限定',name+'だけに保存します。曲名も外に送りません。','sync:no',icon('lock'),icon(!s.allow?'ok':'minus'))}
    ${item('クラウド同期',pc()?'PC に直接保存後、Cloudflare 経由で他端末と共有します。':'端末に保存後、Cloudflare 経由で自宅 PC に届けます。','sync:yes',icon('cloud'),icon(s.allow?'ok':'minus'))}</div>
    <p>Yui への依頼は取り込み後に選べます。</p>
    ${btn('register',name+'に保存'+(s.allow?'して同期':''),'primary wide')}`);
}
const jobs = {
  queued:['端末に保存・送信待ち','圏外です。依頼はまだクラウドに届いていません。通信が戻るまで原譜で練習できます。'],
  waiting:['自宅 PC 起動待ち','依頼はクラウド受付済みです。スマホを閉じても、PC が原譜 v1 を保存してから処理します。'],
  running:['認識中　2 / 4 ページ','PC 保存済みの原譜 v1 を自宅 PC で処理中です。'],
  error:['中断　3〜4 ページ未処理','PC の空き容量が不足しています。原譜と 2 ページ目までの結果は PC に残っています。'],
  done:['校正完了　要確認 3 件','編集譜は候補です。手修正した音と枠はそのまま残ります。'],
  cancelled:['依頼を取り消しました','この依頼の結果は反映されません。']
};
function yui() {
  const blocked = local() && !pc();
  const [heading,desc] = jobs[s.job] || ['打ち込みを依頼',blocked?'この端末限定の曲は自宅 PC に送れません。':
    pc()?'この PC 内で処理します。クラウドに依頼や譜面を送りません。':'Cloudflare で依頼を受け付け、自宅 PC が取得します。'];
  let actions = '';
  if (!blocked) {
    if (s.job==='done') actions = btn('go:practice','要確認箇所を開く','primary wide');
    else if (s.job==='error') actions = btn('job:running','空き確保後に再試行','primary wide');
    else if (s.job==='queued') actions = btn('job:waiting','見本　通信復帰・クラウド受付完了','outline wide');
    else if (s.job==='waiting') actions = btn('job:running','見本　PC 起動・原譜の保存完了','outline wide');
    else if (s.job==='running') actions = btn('job:done','見本　校正完了','outline wide')+btn('job:error','見本　失敗時の表示','wide');
    else actions = btn('job:'+(pc()?'running':'waiting'),'Yui に打ち込みを依頼','primary wide')+
      (pc()?'':btn('job:queued','見本　圏外で依頼した場合','wide'));
    if (['queued','waiting','running','error'].includes(s.job)) actions += btn('job:cancelled','依頼を取り消す','wide');
  }
  return content('結　Yui','自宅 PC での打ち込みと校正',
    (!s.imported && s.job==='ready'?origin():'')+
    `<div class="card">${item(title(),status(),'',cover())}
    ${item('対象','原譜 v1　·　1〜4 ページ　·　Violin I')}
    ${item('処理先',pc()?'この PC の Yui':blocked?'利用不可':'自宅 PC の Yui（遠隔依頼）')}</div>
    <div class="entry"><h3>${heading}</h3>${desc}</div>
    ${actions}${btn('go:read','原譜に戻る','wide')}`);
}
function carry() {
  if (local()) return content('ローカル限定',title()+' はこの端末だけで読めます。',btn('go:read','原譜を開く','primary wide'));
  return content('春の室内楽会','合奏用の楽譜　 /　2 曲',
    `<div class="card">${item(title(),'オフライン可　·　原譜 '+status(),'info',cover())}
    ${item('薄明のワルツ',s.saved?'オフライン可　·　PC 未反映':'原譜と編集譜が未取得　·　8.4 MB','',cover(1))}</div>
    <p>必要 ${s.saved?'0':'8.4'} MB　 /　空き 2.1 GB</p>
    ${btn('save',icon(s.saved?'ok':'carry')+(s.saved?'全 2 曲をオフラインで利用可':'この端末にも保存'),'primary wide','',s.saved)}
    <h3>同期の確認</h3><div class="card">
    ${item(title()+'　書き込み 1 件','端末に保存・送信待ち','info',icon('pen'))}
    ${item('薄明のワルツ　原譜','クラウド受付済み・PC 未反映','',icon('cloud'))}
    ${item('薄明のワルツ　編集譜 v2',s.conflict?'競合・要確認　両方の版を保持':'別版として両方を保存',s.conflict?'conflict':'',icon('flag'))}</div>`);
}

function sheet(heading,body) {
  dialog.innerHTML = `<div class="sheetTitle"><h2 id="sheet-title">${heading}</h2>${tool('close','close','閉じる')}</div>${body}`;
  if (!dialog.open) dialog.showModal();
}
function draw() {
  const standMode = s.screen==='stand';
  root.className = standMode ? 'locked' : desktop() ? 'pc'+(panel.left?' leftDock':'') : '';
  root.innerHTML = (desktop()?topMenu():(standMode?'':nav())+head())+
    ({read:reader,practice,shelf,yui,carry,stand,notation,import:importing})[s.screen]();
}
function move(n) {
  s.current = clamp(n);
  s.note = 0;
  s.decision = '';
  s.playing = false;
}
function navigate(target) {
  if (target==='import') { s.draft=device();s.allow=false; }
  if (target!==s.screen) panel.tab=target==='read'?'notes':'palette';
  s.screen = target;
  s.pen = s.playing = false;
  history.replaceState(null,'','#'+target);
}
function changeNote(patch) {
  s.undo.push({changes:s.changes,decision:s.decision,current:s.current,note:s.note});
  const next = {...chosen(),...patch};
  s.changes = {...s.changes,[s.current+'-'+s.note]:next};
  s.decision='手修正済み';
}
function action(act) {
  const [key,arg] = act.split(':');
  const scroll = root.querySelector('.scroll')?.scrollTop;
  const horizontal = root.querySelector('.scroll')?.scrollLeft;
  const panelScroll = root.querySelector('.dock')?.scrollTop;
  if (dialog.open && key!=='bpm') dialog.close();
  switch (key) {
    case 'close': return;
    case 'go': navigate(arg);break;
    case 'dock': panel.visible=!panel.visible;break;
    case 'side': panel.left=!panel.left;panel.visible=true;break;
    case 'tab': panel.tab=arg;break;
    case 'zoom': panel.zoom+=Number(arg);break;
    case 'group': if (opened.has(+arg)) opened.delete(+arg); else opened.add(+arg);break;
    case 'pick': {
      const [bar,index]=arg.split('-');
      move(+bar);s.note=+index;break;
    }
    case 'mode': s.mode=arg;s.source=true;break;
    case 'width': return sheet('一度に送る小節数',`<div class="choices">
      ${[0,1,2,4,8].map(n=>btn('size:'+n,n||'自動',s.width===n?'on':'')).join('')}</div>
      <p>自動はスマホ縦で 2 小節、広い画面で 4 小節です。</p>
      ${!originalOnly()?btn('source',s.source?'編集譜に切り替える':'原譜に切り替える','outline wide'):''}`);
    case 'size': s.width=+arg;s.mode='bars';break;
    case 'source': s.source=!s.source;s.mode='bars';break;
    case 'settings': return sheet('表示設定',`<div class="card">
      ${item('表示密度',s.fixed?'タブレットで固定':'画面に合わせる','fixed',icon('view'))}
      ${item('書き込み',s.showInk?'表示中':'非表示','ink',icon('eye'))}
      ${item('譜面台','編集をロックして表示','go:stand',icon('stand'))}</div>
      <p>K00　案 01　·　架空の譜面を使った操作見本です。保存・通信・音声出力はありません。再読み込みで初期状態に戻ります。</p>`);
    case 'fixed': s.fixed=!s.fixed;break;
    case 'margin': s.margin=!s.margin;break;
    case 'ink': s.showInk=!s.showInk;s.pen=false;break;
    case 'pen': s.pen=!s.pen;s.source=s.showInk=true;break;
    case 'undoInk': s.lines.pop();break;
    case 'bar': move(+arg);break;
    case 'step': move(start()+size()*Number(arg));break;
    case 'turn': {
      const target = firstPageBar() + (spread()?32:16) * Number(arg);
      if (target >= 1 && target <= 64) move(target);
      break;
    }
    case 'jump': case 'pages': return sheet('練習記号へ移動',
      ['A','B','C','D'].map((t,i)=>btn('bar:'+(i*16+1),`<b>${t}</b> 第 ${i*16+1} 小節　·　p. ${i+1}`,'cue '+(letter(s.current)===t?'on':''))).join(''));
    case 'note': s.note=arg==='next'?(s.note+1)%tones(s.current).length:+arg;break;
    case 'mark': mark(arg);break;
    case 'edit': if (arg==='short') changeNote({short:!chosen().short});else mark(arg);break;
    case 'pitch': changeNote({delta:Math.min(2,Math.max(-2,chosen().delta+Number(arg)))});break;
    case 'hold': case 'adopt':
      s.undo.push({changes:s.changes,decision:s.decision,current:s.current,note:s.note});
      s.decision=key==='hold'?'保留中':'採用済み';break;
    case 'nextIssue': move(s.current===17?22:s.current===22?29:17);break;
    case 'undo': if (s.undo.length) Object.assign(s,s.undo.pop());break;
    case 'play': s.playing=!s.playing;break;
    case 'listen': return sheet('選択音を試聴','<p>試聴ボタンの位置を確認する見本です。音は出ません。</p>');
    case 'repeat': s.repeat=!s.repeat;break;
    case 'bpm': return sheet('テンポ',`<div class="choices">${[60,68,76,84,92].map(n=>btn('tempo:'+n,n,s.bpm===n?'on':'')).join('')}</div>`);
    case 'tempo': s.bpm=+arg;break;
    case 'origin': if (s.screen==='import') s.draft=arg; else s.origin=arg;break;
    case 'sync': s.allow=arg==='yes';break;
    case 'register':
      Object.assign(s,{imported:true,origin:s.draft,sync:s.allow,pcSaved:false,source:true,changes:{},undo:[],lines:[],job:'ready'});
      move(1);s.mode='page';navigate('read');draw();
      return sheet('朝の庭を取り込みました',`<p>${pc()?status()+(s.sync?'・クラウド送信待ち':''):'端末に保存　·　'+status()}</p>
        ${btn('go:read','原譜を読む','primary wide')}${pc()||s.sync?btn('go:yui','Yui の処理範囲を確認','wide'):''}`);
    case 'job': s.job=arg;if (['running','error','done'].includes(arg)) s.pcSaved=true;if (arg==='done') move(17);break;
    case 'save': s.saved=true;break;
    case 'conflict': return sheet('第 8 小節の音価が競合',
      '<p>スマホ版は 8 分音符、PC 版は 4 分音符です。自動反映を止め、両版を保持しています。</p>'+
      btn('keep','両方を別版として残す','primary wide'));
    case 'keep': s.conflict=false;break;
    case 'info': return sheet(title(),`<div class="card">
      ${item('この端末','オフラインで利用可','',icon('ok'))}
      ${item('原譜 v1',status(),'',icon('file'))}
      ${item('書き込み',local()?'ローカル限定':'端末に保存・送信待ち','',icon('pen'))}</div>
      ${btn('go:carry','持ち出しを確認','wide')}`);
  }
  draw();
  if (['margin','pen','undoInk','ink','edit','note','undo','pitch','repeat','play','tempo','mark','pick','group','tab','side','dock','zoom'].includes(key)) {
    root.querySelector('.scroll')?.scrollTo(horizontal,scroll);
    if (panelScroll && key!=='tab') root.querySelector('.dock')?.scrollTo(0,panelScroll);
  }
}
document.addEventListener('click',e=>{
  const target = e.target.closest('[data-act]');
  if (target) action(target.dataset.act);
});
document.addEventListener('keydown',e=>{
  if (e.target.matches('rect[data-act]') && ['Enter',' '].includes(e.key)) {
    e.preventDefault();action(e.target.dataset.act);
  }
});

// Drawing is intentionally transient. Each stroke belongs to the strip where it starts.
let drawing;
function point(e,svg) {
  return new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
}
root.addEventListener('pointerdown',e=>{
  const svg = e.target.closest('.drawing .system');
  if (!svg || e.pointerType==='touch' || e.button!==0 || drawing) return;
  const p = point(e,svg), i = Math.max(0,Math.min(svg.querySelectorAll('rect[data-act]').length-1, Math.floor((p.x-64)/220)));
  const x = 64 + 220*i;
  const line = {bar:Number(svg.dataset.first)+i,path:`M${p.x-x} ${p.y}`};
  const path = document.createElementNS('http://www.w3.org/2000/svg','path');
  path.setAttribute('style','stroke:#df584b;stroke-width:3;fill:none;stroke-linecap:round');
  path.setAttribute('transform',`translate(${x} 0)`);
  svg.querySelector('.ink').append(path);
  svg.setPointerCapture(e.pointerId);
  drawing = {svg,path,x,line,id:e.pointerId};
});
root.addEventListener('pointermove',e=>{
  if (drawing?.id!==e.pointerId) return;
  const {svg,path,x,line}=drawing, p=point(e,svg);
  line.path+=` L${p.x-x} ${p.y}`;
  path.setAttribute('d',line.path);
});
for (const event of ['pointercancel','pointerup']) root.addEventListener(event,e=>{
  if (drawing?.id!==e.pointerId) return;
  s.lines.push(drawing.line);
  drawing=null;
  root.querySelector('[data-act="undoInk"]').disabled=false;
});
window.addEventListener('resize',()=>{
  drawing=null;
  draw();
});
window.addEventListener('hashchange',()=>{navigate(route());draw()});
draw();
