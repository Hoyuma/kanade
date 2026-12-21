'use strict';
// K00 案 02 の操作モック。合成譜だけを使い、保存・通信・音声出力は行わない。

const ORIG = buildOriginal();
const LAY = layoutOriginal(ORIG);
document.getElementById('defs').innerHTML = defsArt(ORIG, LAY);

const ICON = {
  play: 'M7 4v16l13-8z', stop: 'M6 6h12v12H6z', loop: 'M17 2l4 4-4 4M3 12V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-2v3a3 3 0 0 1-3 3H3',
  metro: 'M9 3h6l4 18H5zM12 15l5-9M8 15h8', rec: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z', undo: 'M9 5 3 11l6 6M3 11h11a7 7 0 0 1 0 14h-3',
  redo: 'M15 5l6 6-6 6M21 11H10a7 7 0 0 0 0 14h3', pen: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4', hl: 'M4 20h7M6 16l9-12 5 4-9 12H6z',
  eraser: 'M8 20h12M4 15l9-10 7 7-8 8H8z', stamp: 'M9 3h6v7l3 3v3H6v-3l3-3zM5 21h14', lasso: 'M4 9c0-4 16-6 16 0s-12 6-14 2c-1-2 2-3 3-1 1 3-2 7-4 9',
  search: 'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l6 6', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', down: 'M6 9l6 6 6-6', up: 'M6 15l6-6 6 6',
  check: 'M4 12l5 5L20 6', shelf: 'M4 4v16M9 4v16M14 5l5 15M3 20h18', music: 'M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM9 18V5l11-2v12M20 15a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  correct: 'M4 5h16M4 10h16M4 15h9M15 17l2 2 4-4', ink: 'M3 21c3-1 5-4 8-4s3 3 6 2 4-4 4-4M5 13 15 3l3 3L8 16H5z', layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5',
  yui: 'M9 4q0 8 8 8-8 0-8 9 0-9-8-9 8 0 8-8z', pc: 'M2 4h20v13H2zM8 21h8m-4-4v4', cloud: 'M6 19a5 5 0 0 1 0-10 6 6 0 0 1 12-1 5.5 5.5 0 0 1 0 11z',
  close: 'M5 5l14 14M19 5 5 19', minus: 'M5 12h14', plus: 'M5 12h14M12 5v14', eye: 'M2 12q10-15 20 0-10 15-20 0zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  hold: 'M8 5v14M16 5v14', flag: 'M5 21V4h11l-2 4 2 4H5', mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  frame: 'M3 7V3h4M17 3h4v4M21 17v4h-4M7 21H3v-4M8 8h8v8H8z', list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01'
};
const icon = (k, sz = 18) => `<svg class="i" width="${sz}" height="${sz}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;
const btn = (act, inner, cls = '', title = '', extra = '') =>
  `<button type="button" data-act="${act}" class="${cls}"${title ? ` title="${title}" aria-label="${title}"` : ''} ${extra}>${inner}</button>`;
const seg = (items, cur, prefix, cls = '') =>
  `<div class="seg ${cls}" role="group">${items.map(([v, label, t]) =>
    btn(`${prefix}:${v}`, label, String(v) === String(cur) ? 'on' : '', t || '', `aria-pressed="${String(v) === String(cur)}"`)).join('')}</div>`;

// ---------- 状態 ----------
const anchorsOf = id => LAY.anchors[id];
const baseInk = () => {
  const a = id => LAY.anchors[id];
  const circle = (u, v, ru, rv) => Array.from({ length: 23 }, (_, i) => {
    const t = i / 20 * Math.PI * 2 + .4; return [u + Math.cos(t) * ru, v + Math.sin(t) * rv * (1 + i * .004)];
  });
  return [
    { id: 'k1', m: 17, set: 'self', kind: 'pen', color: 'red', pts: circle(a('m17n0') - .03, 3.6, .14, 1.9) },
    { id: 'k2', m: 9, set: 'self', kind: 'text', color: 'pencil', u: a('m9n1') - .02, v: -1.6, text: '2' },
    { id: 'k3', m: 9, set: 'self', kind: 'text', color: 'pencil', u: a('m9n3') - .02, v: -1.6, text: '4' },
    { id: 'k4', m: 12, set: 'self', kind: 'pen', color: 'pencil', pts: [[.9, -2.4], [.94, -1.3], [.99, -2.6]] },
    { id: 'k5', m: 21, set: 'self', kind: 'hl', pts: [[.03, 2], [1, 2]] },
    { id: 'k6', m: 22, set: 'self', kind: 'hl', pts: [[0, 2], [.96, 2]] },
    { id: 'k7', m: 25, set: 'tutti', kind: 'text', color: 'blue', u: .3, v: -2.6, text: '少し遅く' },
    { id: 'k8', m: 33, set: 'tutti', kind: 'pen', color: 'blue', pts: [[.02, 6.2], [.5, 6.6], [.98, 6.2]] }
  ];
};
const phone = () => matchMedia('(max-width: 760px), (max-height: 500px)').matches;
const land = () => phone() && innerWidth > innerHeight;
const tablet = () => !phone() && matchMedia('(max-width: 1180px)').matches;

const s = {
  mode: 'correct', layout: 'page', per: 0, layer: 'overlay', opacity: .8, showInk: true, prefix: true, zoom: 1,
  edit: buildEdit(ORIG), ink: baseInk(), sets: { self: true, tutti: true },
  sel: 'm17n0', reviews: { m6: 'open', m17: 'open', m24: 'open' }, revFilter: 'open',
  range: { a: 16, b: 18 }, pick: 0, bpm: 76, target: 96, playing: false, cursor: 16, beat: 0, metro: true, count: true,
  tool: 'pencil', stamp: '2', undo: [], redo: [], sheet: false, panel: null, palette: '', palCat: '', scrollTo: 17, toast: '',
  prefixTime: true, shelfF: 'all', back: 'correct', drawer: false, drawerYui: -1, leftTab: 'review', batchOpen: false,
  // 結への小節ごとの依頼（校訂の「依頼」にたまり、まとめて送る）
  yuiReq: {
    11: { kinds: ['リズム'], text: '2 拍目の 8 分音符が 1 つ抜けている。原譜どおり 8 分 4 つに組み直してほしい。' },
    24: { kinds: ['音価', '奏法記号'], text: '最後の音は原譜では二分音符。上に小さくテヌートがあるかもしれないので確認して再現してほしい。' }
  },
  jobs: [
    { score: '朝の庭', what: '打ち込み · 全 4 ページ', state: 'クラウド受付済み · PC 起動待ち', cls: 'cloud' },
    { score: '練習曲 第 3 番', what: '打ち込み · 全 2 ページ', state: '完了 12/19 · 要確認 5', cls: 'done' }
  ]
};
const YUI_KINDS = ['音高', 'リズム', '音価', '臨時記号', '奏法記号', '強弱', 'スラー・タイ', '装飾音', '運指・弓', '連符', '繰り返し', '文字'];

function applyPreset() {
  const h = location.hash.slice(1);
  const P = {
    'pc-correct': { mode: 'correct', layout: 'page', layer: 'overlay', sel: 'm17n0', scrollTo: 17 },
    'pc-edit': { mode: 'correct', layout: 'page', layer: 'edit', sel: 'm17n0', scrollTo: 17 },
    'pc-stack': { mode: 'correct', layout: 'reflow', per: 2, layer: 'stack', sel: 'm6n1', scrollTo: 6 },
    'pc-practice': { mode: 'practice', layout: 'reflow', per: 4, layer: 'orig', sel: null, cursor: 17, range: { a: 16, b: 19 }, scrollTo: 16 },
    'pc-ink': { mode: 'ink', layout: 'reflow', per: 3, layer: 'orig', sel: null, scrollTo: 17 },
    'tab-ink': { mode: 'ink', layout: 'page', layer: 'orig', sel: null, scrollTo: 9 },
    'sp-practice': { mode: 'practice', layout: 'reflow', per: 2, layer: 'orig', sel: null, cursor: 17, range: { a: 17, b: 18 }, scrollTo: 17 },
    'sp-land': { mode: 'practice', layout: 'reflow', per: 3, layer: 'orig', sel: null, cursor: 17, range: { a: 17, b: 19 }, scrollTo: 17 },
    'sp-one': { mode: 'practice', layout: 'reflow', per: 1, layer: 'orig', sel: null, cursor: 17, range: { a: 17, b: 18 }, scrollTo: 17 },
    'sp-correct': { mode: 'correct', layout: 'reflow', per: 1, layer: 'overlay', sel: 'm17n0', sheet: true, scrollTo: 17 },
    'sp-review': { mode: 'correct', layout: 'reflow', per: 2, layer: 'overlay', sel: null, panel: 'review', scrollTo: 5 },
    'recent': { drawer: true, drawerYui: 0 },
    'shelf': { mode: 'shelf', back: 'correct' },
    'sp-shelf': { mode: 'practice', layout: 'reflow', per: 2, layer: 'orig', sel: null, drawer: true, scrollTo: 17 },
    'pc-yui': { mode: 'correct', layout: 'page', layer: 'overlay', sel: 'm17n0', leftTab: 'yui', scrollTo: 17 },
    'pc-batch': { mode: 'correct', layout: 'page', layer: 'overlay', sel: 'm17n0', leftTab: 'yui', batchOpen: true, scrollTo: 17 },
    'pc-palette': { mode: 'correct', layout: 'page', layer: 'overlay', sel: 'm17n0', scrollTo: 17, openPal: 'アーティキュレーション' },
    'pc-reflow': { mode: 'practice', layout: 'reflow', per: 3, layer: 'orig', sel: null, cursor: 17, range: { a: 16, b: 19 }, scrollTo: 16 }
  };
  const isPhone = phone();
  Object.assign(s, { drawer: false, drawerYui: -1, batchOpen: false, leftTab: 'review', panel: null, sheet: false });
  Object.assign(s, isPhone ? { mode: 'practice', layout: 'reflow', layer: 'orig', sel: null } : {}, P[h] || {});
  if (s.openPal) { const c = s.openPal; delete s.openPal; setTimeout(() => openPalette(c), 0); }
}

// ---------- 音高（MuseScore と同じく ↑↓ は半音、Alt+Shift+↑↓ は全音階、J は異名同音） ----------
const SEMI = [0, 1, 3, 5, 7, 8, 10];                     // E F G A B C D（step 0 = E4）
const mod7 = x => ((x % 7) + 7) % 7;
const natOf = st => SEMI[mod7(st)] + 12 * Math.floor(st / 7);
const keyOff = st => mod7(st) === 1 ? 1 : 0;              // ト長調：ファは ♯
const accOff = n => n.acc === 'sharp' ? 1 : n.acc === 'flat' ? -1 : n.acc === 'natural' ? 0 : keyOff(n.step);
const accFor = (st, off) => off === keyOff(st) ? null : off === 0 ? 'natural' : off === 1 ? 'sharp' : 'flat';
function semitone(n, d) {
  const midi = natOf(n.step) + accOff(n) + d;
  const best = [n.step, n.step + d].map(st => ({ st, off: midi - natOf(st) }))
    .filter(c => Math.abs(c.off) <= 1)
    .sort((a, b) => ((a.off !== keyOff(a.st)) - (b.off !== keyOff(b.st))) || (b.off * d - a.off * d))[0];
  n.step = best.st; n.acc = accFor(best.st, best.off); n.rest = false;
}
function respell(n) {
  const midi = natOf(n.step) + accOff(n);
  const alt = [n.step + 1, n.step - 1].map(st => ({ st, off: midi - natOf(st) })).find(c => Math.abs(c.off) <= 1);
  if (!alt) return false;
  n.step = alt.st; n.acc = accFor(alt.st, alt.off); return true;
}

// ---------- 計算 ----------
const editBar = m => s.edit[m - 1];
const total = bar => bar.notes.reduce((a, n) => a + n.dur, 0);
const beatIssues = () => s.edit.filter(b => Math.abs(total(b) - 4) > 1e-6).map(b => b.n);
const findNote = id => { for (const b of s.edit) { const j = b.notes.findIndex(n => n.id === id); if (j >= 0) return { bar: b, n: b.notes[j], j }; } return null; };
const reviewItems = () => {
  const items = [];
  const pn = (m, j) => pitchName(ORIG[m - 1].notes[j]).ja;
  const yui = [
    { key: 'm6', m: 6, note: 'm6n1', kind: '音高', text: `原譜は${pn(6, 1)}、編集譜は${pitchName(editBar(6).notes[1]).ja}`, conf: .58 },
    { key: 'm17', m: 17, note: 'm17n0', kind: '臨時記号', text: '原譜は ♮ 付き。編集譜は調号どおり ♯ で鳴る', conf: .64 },
    { key: 'm24', m: 24, note: 'm24n0', kind: '音価', text: '最後の二分音符が白玉か黒玉か判定が揺れた（差はない可能性）', conf: .71 }
  ];
  yui.forEach(r => items.push({ ...r, src: 'Yui', state: s.reviews[r.key] }));
  beatIssues().forEach(m => items.push({
    key: 'beat' + m, m, note: editBar(m).notes[0]?.id, src: '奏 検査', kind: '拍数',
    text: `${total(editBar(m))} / 4 拍。音価か音の数が合わない`, state: s.reviews['beat' + m] || 'open'
  }));
  return items.sort((a, b) => a.m - b.m);
};
const focusBar = () => (s.mode === 'correct' && s.sel && findNote(s.sel)?.bar.n) || s.cursor;
const reqCount = () => Object.keys(s.yuiReq).length;
const openItems = () => reviewItems().filter(r => r.state === 'open');
const preW = () => s.prefix ? (s.prefixTime ? 100 : 74) : 0;
const perLine = () => s.per || (phone() ? (innerWidth > innerHeight ? 4 : 2) : tablet() ? 3 : 4);

function snapshot() { return JSON.stringify({ edit: s.edit, ink: s.ink, reviews: s.reviews }); }
function pushUndo() { s.undo.push(snapshot()); if (s.undo.length > 80) s.undo.shift(); s.redo = []; }
function restore(json) { const o = JSON.parse(json); s.edit = o.edit; s.ink = o.ink; s.reviews = o.reviews; }
function toast(t) { s.toast = t; clearTimeout(toast.h); toast.h = setTimeout(() => { s.toast = ''; paintToast(); }, 2600); paintToast(); }
function paintToast() { const el = document.querySelector('.toast'); if (el) { el.textContent = s.toast; el.classList.toggle('show', !!s.toast); } }

// ---------- 楽譜の描画 ----------
const geos = {};            // svg キー → [{ m, x, w, top, sp }]
let lineScales = {};        // 行頭の小節番号 → 表示倍率
const COLORS = { pencil: '#55514b', red: '#d0432f', blue: '#2a63c9' };

function inkArt(m, g) {
  if (!s.showInk) return '';
  return s.ink.filter(k => k.m === m && s.sets[k.set]).map(k => {
    const X = u => g.x + u * g.w, Y = v => g.top + v * g.sp;
    if (k.kind === 'text') return `<text data-ink="${k.id}" class="ink-text" x="${f(X(k.u))}" y="${f(Y(k.v))}" font-size="${f(1.9 * g.sp)}" fill="${COLORS[k.color]}">${k.text}</text>`;
    const d = k.pts.map((p, i) => `${i ? 'L' : 'M'}${f(X(p[0]))} ${f(Y(p[1]))}`).join('');
    if (k.kind === 'hl') return `<path data-ink="${k.id}" d="${d}" stroke="#f4c430" stroke-opacity=".42" stroke-width="${f(1.9 * g.sp)}" fill="none" stroke-linecap="butt"/>`;
    return `<path data-ink="${k.id}" d="${d}" stroke="${COLORS[k.color]}" stroke-width="${f((k.color === 'pencil' ? .17 : .22) * g.sp)}" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity=".92"/>`;
  }).join('');
}

// 小節ごとの上乗せ（範囲・選択・要確認・書き込み・当たり判定）
function decorate(m, g, opt = {}) {
  const y0 = g.top - ABOVE * g.sp, h = BOXH * g.sp;
  let under = '', over = '', hits = '';
  const rv = reviewItems().find(r => r.m === m && r.state === 'open');
  if (s.mode === 'practice' && m >= s.range.a && m <= s.range.b) under += `<rect x="${f(g.x)}" y="${f(y0 + 6)}" width="${f(g.w)}" height="${f(h - 12)}" class="range"/>`;
  if (s.mode === 'practice' && s.cursor === m) over += `<rect x="${f(g.x)}" y="${f(y0 + 6)}" width="${f(Math.max(3, g.w * (s.beat + 1) / 4))}" height="${f(h - 12)}" class="cursor"/>`;
  const sel = s.sel && findNote(s.sel);
  if (s.mode === 'correct' && sel && sel.bar.n === m) under += `<rect x="${f(g.x)}" y="${f(y0 + 4)}" width="${f(g.w)}" height="${f(h - 8)}" rx="6" class="selbar"/>`;
  if (s.mode === 'correct' && rv && !opt.noReview) {
    over += `<rect x="${f(g.x + 2)}" y="${f(y0 + 3)}" width="${f(g.w - 4)}" height="${f(h - 6)}" rx="7" class="review"/>
      <g class="review-badge"><circle cx="${f(g.x + g.w - 9)}" cy="${f(y0 + 12)}" r="8"/><text x="${f(g.x + g.w - 9)}" y="${f(y0 + 15.5)}" text-anchor="middle">!</text></g>`;
  }
  if (opt.number) over += `<text class="barno" x="${f(g.x + (ORIG[m - 1].mark ? 2.8 * g.sp : 4))}" y="${f(y0 + (opt.numberY || 13))}">${m}</text>`;
  over += inkArt(m, g);
  hits += `<rect class="hit-bar" data-bar="${m}" x="${f(g.x)}" y="${f(y0)}" width="${f(g.w)}" height="${f(h)}"/>`;
  if (s.mode === 'correct' && opt.edit !== false) editBar(m).notes.forEach(n => {
    const a = LAY.anchors[n.id]; if (a == null) return;
    hits += `<circle class="hit-note" data-note="${n.id}" cx="${f(g.x + a * g.w)}" cy="${f(yOf(g.top, n.step, g.sp))}" r="${f(Math.max(1.6 * g.sp, 13))}"><title>第${m}小節 ${pitchName(n).ja || ''}</title></circle>`;
  });
  return { under, over, hits };
}

function editNotes(m, g, full) {
  return `<g class="${full ? 'edit-full' : 'edit-ink'}">${barArt(editBar(m), g, LAY.anchors, { selected: s.mode === 'correct' ? s.sel : null })}</g>`;
}

// 原譜どおりの配置：ページ上で 3 層を重ねる
function pageSvg(page, layer) {
  const key = `page-${page}-${layer}`;
  const list = []; let under = '', over = '', hits = '', body = '';
  const showOrig = layer === 'orig' || layer === 'overlay';
  if (showOrig) body += `<use href="#orig-${page}"/>`;
  else body += `<rect width="${PW}" height="${PH}" fill="#fffefb"/>`;
  if (layer === 'edit' && page === 1) body += `<g class="edit-full"><text x="500" y="128" text-anchor="middle" font-family="'Yu Mincho',serif" font-size="40" letter-spacing="6">風の小径</text><text x="64" y="196" font-family="Georgia,serif" font-weight="700" font-size="21">Violin I</text></g>`;
  let notes = '';
  LAY.systems.filter(sy => sy.page === page).forEach(sy => {
    if (layer === 'edit') {
      notes += `<g class="edit-full">${staffLines(sy.left, sy.right, sy.top, SP)}${prefixArt(sy.left, sy.top, SP, sy.first)}${line(sy.left, sy.top, sy.left, sy.top + 40, 1.2)}`;
      sy.bars.forEach(n => { const r = LAY.regions[n]; notes += line(r.x + r.w, r.top, r.x + r.w, r.top + 40, 1.2); });
      notes += '</g>';
    }
    sy.bars.forEach(n => {
      const r = LAY.regions[n], g = { x: r.x, w: r.w, top: r.top, sp: SP };
      list.push({ m: n, ...g });
      if (layer !== 'orig') notes += editNotes(n, g, layer === 'edit');
      const d = decorate(n, g, { edit: layer !== 'orig', number: true, numberY: 9 });
      under += d.under; over += d.over; hits += d.hits;
    });
  });
  geos[key] = list;
  const op = layer === 'overlay' ? `style="--edit-op:${s.opacity}"` : '';
  return `<figure class="page-wrap"><svg class="score-svg page" data-geo="${key}" viewBox="0 0 ${PW} ${PH}" ${op} role="img" aria-label="${page} ページ">
    ${body}<g>${under}</g>${notes}<g>${over}</g><g class="live"></g><g class="hits">${hits}</g></svg>
    <figcaption>${layer === 'edit' ? '編集譜' : '原譜'} p.${page}${layer === 'overlay' ? '・編集譜を重ねて表示' : ''}</figcaption></figure>`;
}

// 小節で組む：原譜の小節を切り抜き、1 行に N 小節並べる。行頭の音部記号と調号は楽譜層から補う
function lineSvg(bars, layer, idx) {
  const key = `line-${idx}-${layer}`, H = BOXH * SP, PRE = preW();
  let x = PRE, body = '', under = '', over = '', hits = '', notes = '';
  const list = [];
  const showOrig = layer === 'orig' || layer === 'overlay';
  const totalW = PRE + bars.reduce((a, m) => a + LAY.regions[m].w, 0) + 6;
  if (!showOrig) body += `<rect width="${f(totalW)}" height="${H}" fill="#fffefb"/>`;
  if (s.prefix) {
    body += `<g class="${showOrig ? 'aux' : 'edit-full'}">${staffLines(2, PRE, ABOVE * SP, SP)}${prefixArt(4, ABOVE * SP, SP, s.prefixTime)}</g>`;
  }
  bars.forEach((m, i) => {
    const r = LAY.regions[m], top = ABOVE * SP, g = { x, w: r.w, top, sp: SP };
    if (showOrig) body += `<svg x="${f(x)}" y="0" width="${f(r.w)}" height="${H}" viewBox="${f(r.x)} ${f(r.y)} ${f(r.w)} ${H}" overflow="hidden"><use href="#orig-${r.page}"/></svg>`;
    else {
      notes += `<g class="edit-full">${staffLines(x, x + r.w, top, SP)}${line(x + r.w, top, x + r.w, top + 40, 1.2)}${i === 0 && !s.prefix ? line(x, top, x, top + 40, 1.2) : ''}</g>`;
    }
    if (layer !== 'orig') notes += editNotes(m, g, layer === 'edit');
    if (showOrig && i > 0 && !r.sysFirst && LAY.regions[bars[i - 1]].sys !== r.sys) under += '';
    const d = decorate(m, g, { edit: layer !== 'orig', number: true });
    under += d.under; over += d.over; hits += d.hits;
    list.push({ m, ...g });
    // 原譜で段やページが変わる箇所に細い印
    if (i > 0 && LAY.regions[bars[i - 1]].sys !== r.sys) over += `<path class="seam" d="M${f(x)} 8v${H - 16}"/>`;
    x += r.w;
  });
  geos[key] = list;
  const op = layer === 'overlay' ? `--edit-op:${s.opacity};` : '';
  return `<svg class="score-svg line" data-geo="${key}" viewBox="0 0 ${f(totalW)} ${H}" style="${op}width:${Math.floor(totalW * (lineScales[idx] || 1))}px" role="img" aria-label="第${bars[0]}〜${bars[bars.length - 1]}小節">
    ${body}<g>${under}</g>${notes}<g>${over}</g><g class="live"></g><g class="hits">${hits}</g></svg>`;
}

function scoreView() {
  if (s.layout === 'page') {
    const pages = [1, 2].map(p => s.layer === 'stack'
      ? `<div class="pair">${pageSvg(p, 'orig')}${pageSvg(p, 'edit')}</div>` : pageSvg(p, s.layer));
    return `<div class="pages z${s.zoom > 1 ? 'up' : ''}" style="--zoom:${s.zoom}">${pages.join('')}</div>`;
  }
  const n = perLine(), rows = [];
  // 各行を幅いっぱいに組むが、五線の大きさは行どうしで ±15% 以内に揃える（原譜の小節幅のばらつき対策）
  const cv = document.querySelector('.canvas');
  const cw = (cv?.clientWidth || innerWidth) - (phone() ? 18 : 54) - 16;   // 16 は縦スクロールバーの分
  const ch = cv?.clientHeight || innerHeight;
  const cap = Math.min((phone() ? 2.6 : 1.7) * s.zoom, ch * .92 / (BOXH * SP)), widths = {};
  for (let m = 1; m <= NBARS; m += n) widths[m] = preW() + 6 +
    Array.from({ length: Math.min(n, NBARS - m + 1) }, (_, i) => LAY.regions[m + i].w).reduce((a, c) => a + c, 0);
  const fits = Object.values(widths).map(w => Math.min(cap, cw / w)).sort((a, b) => a - b);
  const mid = fits[Math.floor(fits.length / 2)];
  lineScales = {};
  for (const m in widths) lineScales[m] = Math.min(cw / widths[m], Math.max(mid * .85, Math.min(mid * 1.15, cw / widths[m], cap)));
  for (let m = 1; m <= NBARS; m += n) {
    const bars = Array.from({ length: Math.min(n, NBARS - m + 1) }, (_, i) => m + i);
    if (s.layer === 'stack') rows.push(`<div class="row stack"><div class="tag">原譜</div>${lineSvg(bars, 'orig', m)}<div class="tag ed">編集譜</div>${lineSvg(bars, 'edit', m)}</div>`);
    else rows.push(`<div class="row">${lineSvg(bars, s.layer, m)}</div>`);
  }
  return `<div class="reflow per${n}">${rows.join('')}</div>`;
}

// ---------- 画面の部品 ----------
const MODES = [['practice', icon('music') + '<span>練習</span>'], ['correct', icon('correct') + '<span>校訂</span>'], ['ink', icon('ink') + '<span>書き込み</span>']];

function topbar() {
  const open = openItems().length;
  const sel = s.sel && findNote(s.sel);
  const where = s.mode === 'practice' ? `第 ${s.cursor} 小節` : sel ? `第 ${sel.bar.n} 小節` : 'p.1–2';
  return `<header class="top">
    ${btn('drawer', `<b class="brand">奏</b>`, 'brand-btn' + (s.drawer ? ' on' : ''), '棚を開く', `aria-expanded="${s.drawer}"`)}
    ${s.mode === 'shelf' ? `<div class="title"><strong>棚</strong><span>この PC · 楽譜 ${SCORES.length} 件</span></div><span class="grow"></span>${btn('open', icon('left', 16) + '風の小径に戻る', 'ghost')}` : `<div class="title"><strong>風の小径</strong><span>Violin I · ${where}</span></div>
    ${seg(MODES, s.mode, 'mode', 'modes')}`}
    <div class="status">
      ${btn('panel:review', icon('yui', 16) + `<span>要確認 ${open}</span>`, 'chip ' + (open ? 'warn' : ''), 'Yui と奏の検査で見つかった要確認箇所')}
      ${reqCount() ? btn('batch', icon('yui', 16) + `<span>結へ依頼 ${reqCount()}</span>`, 'chip yui', '小節ごとの依頼をまとめて結に送る') : ''}
      <span class="chip ok" title="自宅 PC の保管庫に保存済み">${icon('pc', 16)}<span>PC 保存済み</span></span>
      ${btn('palette', icon('search', 16) + '<span>コマンド</span><kbd>Ctrl Shift K</kbd>', 'chip cmd', 'すべての操作を検索（Ctrl+Shift+K）')}
    </div>
  </header>`;
}

function viewbar() {
  if (s.mode === 'shelf') return '';
  const n = perLine();
  return `<div class="viewbar">
    <label class="vb-label">配置</label>
    ${seg([['page', '原譜どおり', 'ページを原譜の段組みのまま表示'], ['reflow', '小節で組む', '切り出した小節を 1 行 N 小節で組み直す']], s.layout, 'layout')}
    ${s.layout === 'reflow' ? seg([[1, '1'], [2, '2'], [3, '3'], [4, '4'], [6, '6']], n, 'per', 'per') + '<span class="unit">小節/行</span>' : ''}
    <span class="sep"></span>
    <label class="vb-label">層</label>
    ${seg([['orig', '原譜'], ['overlay', '重ねる'], ['edit', '編集譜'], ['stack', '上下']], s.layer, 'layer')}
    ${s.layer === 'overlay' ? `<input type="range" min="0.2" max="1" step="0.05" value="${s.opacity}" data-input="opacity" aria-label="編集譜の濃さ" class="op">` : ''}
    ${btn('toggle:showInk', icon('ink', 16) + '書き込み', 'tog ' + (s.showInk ? 'on' : ''), '書き込みの表示', `aria-pressed="${s.showInk}"`)}
    ${s.layout === 'reflow' ? `<span class="tog-group">${btn('toggle:prefix', '行頭を補う', 'tog ' + (s.prefix ? 'on' : ''), '各行の頭に音部記号と調号を楽譜層から補って描く', `aria-pressed="${s.prefix}"`)}${s.prefix ? btn('toggle:prefixTime', '拍子も', 'tog sub ' + (s.prefixTime ? 'on' : ''), '行頭に拍子記号も補う', `aria-pressed="${s.prefixTime}"`) : ''}</span>` : ''}
    <span class="grow"></span>
    ${btn('zoom:-', icon('minus', 16), 'icon', '縮小')}<span class="zoom">${Math.round(s.zoom * 100)}%</span>${btn('zoom:+', icon('plus', 16), 'icon', '拡大')}
  </div>`;
}

function reviewList(compact) {
  const items = reviewItems().filter(r => s.revFilter === 'all' || r.state === 'open');
  const st = { open: '未確認', accepted: '原譜に合わせた', held: '保留', kept: 'このまま' };
  return `<div class="review-list">
    <div class="panel-head"><h3>確認リスト</h3>${seg([['open', '未確認'], ['all', 'すべて']], s.revFilter, 'rf', 'mini')}</div>
    ${items.length ? items.map(r => `<button type="button" class="rv ${r.state} ${s.sel && findNote(s.sel)?.bar.n === r.m ? 'cur' : ''}" data-act="goto:${r.note || ''}:${r.m}">
      <span class="rv-m">${r.m}</span>
      <span class="rv-body"><b>${r.kind}</b><small>${r.text}</small>
      <em>${r.src}${r.conf ? ` · 信頼度 ${r.conf.toFixed(2)}` : ''}${r.state !== 'open' ? ' · ' + st[r.state] : ''}</em></span></button>`).join('')
      : '<p class="empty">未確認の箇所はありません。</p>'}
    ${compact ? '' : `<p class="hint"><kbd>[</kbd> <kbd>]</kbd> で前後の要確認へ。採否は右の音の欄で選ぶ。直しきれない箇所は「結への依頼」に小節ごとに書いてまとめて送る。</p>`}
  </div>`;
}

function leftPanel() {
  if (s.mode === 'correct') {
    const issues = beatIssues().length;
    const tabs = seg([['review', `確認リスト <b class="n">${openItems().length}</b>`], ['yui', `結への依頼 <b class="n">${reqCount()}</b>`]], s.leftTab, 'ltab', 'tabs');
    if (s.leftTab === 'yui') return `<aside class="left">${tabs}${yuiQueue()}</aside>`;
    return `<aside class="left">${tabs}${reviewList()}
      <div class="card">
        <h3>検査</h3>
        <div class="kv"><span>拍数</span><b class="${issues ? 'bad' : 'good'}">${issues ? issues + ' 小節が不一致' : '全 40 小節一致'}</b></div>
        <div class="kv"><span>音域（Violin）</span><b class="good">範囲内</b></div>
        <div class="kv"><span>MuseScore 補足</span><b class="${s.undo.length ? 'warn-t' : 'good'}">${s.undo.length ? '編集後の再生成待ち' : 'MusicXML と一致'}</b></div>
      </div>
      <div class="card">
        <h3>原譜との対応</h3>
        <div class="kv"><span>原譜の版</span><b>v1 · PDF 2 ページ</b></div>
        <div class="kv"><span>小節の枠</span><b>40 / 40（手修正 3）</b></div>
        <div class="kv"><span>音の位置</span><b>自動 · 全音符</b></div>
        ${btn('toast:枠の調整は 0.2 の枠エディタを案 02 の配色で継承する想定（この版では表示のみ）', icon('frame', 16) + '枠を調整', 'ghost')}
      </div></aside>`;
  }
  if (s.mode === 'practice') {
    const heat = Array.from({ length: NBARS }, (_, i) => { const m = i + 1; const v = [6, 11, 17, 18, 24, 33].includes(m) ? 3 : [5, 12, 16, 19, 34].includes(m) ? 2 : (m % 7 === 0 ? 1 : 0); return v; });
    const ladder = [60, 66, 72, 76, 84, 92, 96];
    return `<aside class="left">
      <div class="card"><div class="panel-head"><h3>反復範囲</h3>${btn('pick', s.pick ? '小節を押す…' : '範囲を選ぶ', 'ghost small ' + (s.pick ? 'on' : ''))}</div>
        ${[['B 冒頭', 16, 19], ['11–12 の 8 分', 11, 12], ['C → D のつなぎ', 31, 34]].map(([t, a, b]) =>
          btn(`range:${a}:${b}`, `<span>${t}</span><small>${a}–${b}</small>`, 'saved ' + (s.range.a === a && s.range.b === b ? 'on' : ''))).join('')}
      </div>
      <div class="card"><h3>テンポ段階 <small>目標 ♩=${s.target}</small></h3>
        <div class="ladder">${ladder.map(b => btn('bpm:' + b, b, (b === s.bpm ? 'on ' : '') + (b < s.bpm ? 'done' : ''), `♩=${b}`)).join('')}</div>
        <p class="hint">3 回続けて通せたら次の段へ。回数は奏が記録する。</p></div>
      <div class="card"><h3>録音 <small>16–19 小節</small></h3>
        ${[['12/20 21:14', '♩=72', '1:02'], ['12/21 07:40', '♩=76', '0:58']].map(([d, t, l]) => `<div class="take">${icon('play', 14)}<span>${d}</span><small>${t} · ${l}</small></div>`).join('')}
        <p class="hint">音声は標準形式で保存し、小節の時刻対応だけ奏が持つ。</p></div>
      <div class="card"><h3>苦手マップ</h3><div class="heat">${heat.map((v, i) => btn('jump:' + (i + 1), '', 'h' + v, `第${i + 1}小節`)).join('')}</div>
        <p class="hint">止まった・弾き直した回数から算出。押すとその小節へ。</p></div>
    </aside>`;
  }
  if (s.mode === 'ink') return `<aside class="left">${inkTools()}</aside>`;
  return '';
}

function inkTools(compact) {
  const tools = [['pencil', icon('pen'), '鉛筆'], ['red', icon('pen'), '赤'], ['blue', icon('pen'), '青'], ['hl', icon('hl'), '蛍光'], ['eraser', icon('eraser'), '消す'], ['stamp', icon('stamp'), '記号']];
  const stamps = ['0', '1', '2', '3', '4', 'V', '⊓', '’', '◯'];
  return `<div class="ink-tools ${compact ? 'compact' : 'card'}">
    ${compact ? '' : '<h3>道具</h3>'}
    <div class="tool-row">${tools.map(([k, ic, t]) => btn('tool:' + k, ic + `<span>${t}</span>`, 'tool t-' + k + (s.tool === k ? ' on' : ''), t)).join('')}</div>
    ${s.tool === 'stamp' ? `<div class="stamps">${stamps.map(x => btn('stamp:' + x, x, s.stamp === x ? 'on' : '')).join('')}</div>` : ''}
    ${compact ? '' : `<h3>書き込みの組</h3>
    ${[['self', '自分の練習用'], ['tutti', '合奏 12/20 の指示']].map(([k, t]) => btn('set:' + k, `${icon('eye', 16)}<span>${t}</span>`, 'saved ' + (s.sets[k] ? 'on' : ''))).join('')}
    <p class="hint">書き込みは小節に結び付けて保存する。配置や 1 行の小節数を変えても、原譜・編集譜のどちらでも同じ位置に出る。小節線をまたぐ線は小節ごとに分けて持つ。</p>
    <p class="hint">ペンとマウスで描き、指はスクロール。</p>`}
  </div>`;
}

function noteEditor(compact) {
  const hit = s.sel && findNote(s.sel);
  if (!hit) return `<div class="inspector empty"><p>${s.mode === 'correct' ? '音符を押すと、ここで原譜と見比べながら直せます。' : ''}</p></div>`;
  const { bar, n, j } = hit, m = bar.n;
  const orig = ORIG[m - 1].notes.find(o => o.id === n.id);
  const rv = reviewItems().find(r => r.m === m);
  const p = pitchName(n), po = orig ? pitchName(orig) : null;
  const diff = orig && (orig.step !== n.step || orig.acc !== n.acc || orig.dur !== n.dur || orig.rest !== n.rest);
  const t = total(bar), missing = ORIG[m - 1].notes.length - bar.notes.length;
  const r = LAY.regions[m];
  const loupe = `<svg class="loupe" viewBox="${f(r.x - 6)} ${f(r.y)} ${f(r.w + 12)} ${BOXH * SP}" style="--edit-op:.85"><use href="#orig-${r.page}"/>${editNotes(m, { x: r.x, w: r.w, top: r.top, sp: SP }, false)}</svg>`;
  const durs = [[.0625, '64分', '1'], [.125, '32分', '2'], [.25, '16分', '3'], [.5, '8分', '4'], [1, '4分', '5'], [2, '2分', '6'], [4, '全', '7']];
  const base = [.0625, .125, .25, .5, 1, 2, 4].find(d => Math.abs(n.dur - d) < 1e-6 || Math.abs(n.dur - d * 1.5) < 1e-6);
  const dotted = Math.abs(n.dur - base * 1.5) < 1e-6 && n.dur !== base;
  return `<div class="inspector ${compact ? 'compact' : ''}">
    <div class="ins-head">
      <div><small>第 ${m} 小節 · ${j + 1} 音目</small><strong>${n.rest ? '休符' : `${p.ja}<span>${p.en}</span>`} · ${DUR_LABEL[n.dur] || n.dur}</strong></div>
      ${compact ? btn('closesheet', icon('close'), 'icon', '閉じる') : ''}
    </div>
    <div class="loupe-wrap">${compact ? '' : loupe}<div class="loupe-cap"><span class="dot o"></span>原譜 p.${r.page}<span class="dot e"></span>編集譜${diff ? `<b class="diff">原譜は ${orig.rest ? '休符' : po.ja} · ${DUR_LABEL[orig.dur]}</b>` : missing ? `<b class="diff">この小節は原譜より ${missing} 音少ない</b>` : '<b class="same">この音は一致</b>'}</div></div>
    ${rv && rv.state === 'open' ? `<div class="decide"><div><b>${rv.kind}</b><small>${rv.text}</small></div>
      <div class="decide-btns">${btn('rev:accepted', icon('check', 16) + '原譜に合わせる', 'primary')}${btn('rev:held', '保留', 'ghost')}${btn('rev:kept', 'このまま', 'ghost')}</div></div>` : ''}
    <div class="grid">
      <div class="field"><label>音高</label><div class="btns">${btn('semi:-1', icon('down'), 'big', '半音下げる（↓）')}${btn('semi:1', icon('up'), 'big', '半音上げる（↑）')}${btn('respell', '異名', '', '異名同音に書き換える（J）')}${compact ? '' : btn('oct:-1', '8va↓', '', 'オクターブ下（Ctrl+↓）') + btn('oct:1', '8va↑', '', 'オクターブ上（Ctrl+↑）')}</div></div>
      <div class="field"><label>臨時記号</label><div class="btns">${[['flat', '♭', '-'], ['natural', '♮', '='], ['sharp', '♯', '+'], ['none', 'なし', '']].map(([k, g, key]) => btn('acc:' + k, g, 'glyph ' + ((n.acc || 'none') === k ? 'on' : ''), key ? `${k}（${key}）` : '臨時記号なし')).join('')}</div></div>
      <div class="field wide"><label>音価</label><div class="btns">${durs.map(([d, l, key]) => btn('dur:' + d, `${l}<kbd>${key}</kbd>`, base === d ? 'on' : '', `${l}（${key}）`)).join('')}${btn('dot', '付点<kbd>.</kbd>', dotted ? 'on' : '', '付点（.）')}${btn('rest', '休符<kbd>0</kbd>', n.rest ? 'on' : '', '休符（0）')}</div></div>
      ${compact ? '' : `<div class="field wide"><label>つながり</label><div class="btns">${btn('toast:タイ（T）はモックでは表示のみ', 'タイ<kbd>T</kbd>')}${btn('toast:スラー（S）はモックでは表示のみ', 'スラー<kbd>S</kbd>')}${btn('toast:連符（Ctrl+2〜9）はモックでは表示のみ', '3連<kbd>Ctrl 3</kbd>')}${btn('toast:向きの反転（X）はモックでは表示のみ', '反転<kbd>X</kbd>')}${btn('palette:装飾', 'ほか…', '', 'コマンドから記号を探す')}</div></div>
      <div class="field wide"><label>奏法</label><div class="btns">${[['accent', '&gt;', 'アクセント（Shift+V）'], ['tenuto', '–', 'テヌート（Shift+N）'], ['staccato', '·', 'スタッカート（Shift+S）'], ['downbow', '⊓', 'ダウンボウ'], ['upbow', 'V', 'アップボウ']].map(([k, g, tt]) => btn('art:' + k, g, 'glyph ' + ((n.art || []).includes(k) ? 'on' : ''), tt)).join('')}</div></div>
      <div class="field wide"><label>強弱</label><div class="btns">${['pp', 'p', 'mp', 'mf', 'f', 'ff'].map(d => btn('dyn:' + d, `<i>${d}</i>`, 'dyn ' + (bar.dyn === d ? 'on' : ''))).join('')}</div></div>`}
    </div>
    ${reqEditor(m, compact)}
    <div class="ins-foot">
      ${btn('nav:-1', icon('left', 16) + '前の音', 'ghost')}
      <span class="beats ${Math.abs(t - 4) > 1e-6 ? 'bad' : ''}">${t} / 4 拍</span>
      ${btn('nav:1', '次の音' + icon('right', 16), 'ghost')}
    </div>
    ${compact ? '' : '<p class="hint">細かい浄書（位置・間隔・改段）は MuseScore で開いて行う。奏は音楽の内容と原譜との一致を直す。</p>'}
  </div>`;
}

// ---------- 結への依頼（小節ごとに書いてためる → 校訂のメニューからまとめて送る） ----------
function draftFor(m) {
  const rv = reviewItems().find(r => r.m === m);
  const r = LAY.regions[m];
  return { kinds: rv ? [rv.kind] : [], text: rv ? `${rv.text}。原譜どおりに再現してほしい。` : `原譜 p.${r.page} の第 ${m} 小節を、記号まで含めて原譜どおりに再現してほしい。` };
}
function cropSvg(m, cls = 'crop') {
  const r = LAY.regions[m];
  return `<svg class="${cls}" viewBox="${f(r.x - 4)} ${f(r.y)} ${f(r.w + 8)} ${BOXH * SP}"><use href="#orig-${r.page}"/></svg>`;
}
function reqEditor(m, compact) {
  const q = s.yuiReq[m];
  if (!q) return `<div class="req add">${btn('req:add:' + m, icon('yui', 16) + `第 ${m} 小節を結に依頼する`, 'ghost wide')}
    ${compact ? '' : '<p class="hint">自分で直すより結に任せたい細かな再現（装飾音、連符の組み方、記号の位置など）を小節ごとに書いてためる。</p>'}</div>`;
  return `<div class="req">
    <div class="req-head">${icon('yui', 16)}<b>結への依頼 · 第 ${m} 小節</b>${btn('req:del:' + m, icon('close', 14), 'icon sm', '依頼から外す')}</div>
    <div class="kinds">${YUI_KINDS.map(k => btn(`req:kind:${m}:${k}`, k, 'kind ' + (q.kinds.includes(k) ? 'on' : ''), '', `aria-pressed="${q.kinds.includes(k)}"`)).join('')}</div>
    <textarea data-req="${m}" rows="${compact ? 2 : 3}" aria-label="第 ${m} 小節への依頼文">${q.text}</textarea>
    <p class="hint">送るときに原譜の版・ページ・小節の枠と、いまの編集譜の小節を添える。結の結果は通常の提案として確認リストに戻る。</p>
  </div>`;
}
function yuiQueue() {
  const ms = Object.keys(s.yuiReq).map(Number).sort((a, b) => a - b);
  return `<div class="yq">
    <div class="panel-head"><h3>結への依頼</h3>${btn('req:add:' + focusBar(), icon('plus', 14) + `第 ${focusBar()} 小節`, 'ghost small', '選んでいる小節を依頼に加える')}</div>
    ${ms.length ? ms.map(m => `<button type="button" class="yq-item" data-act="goto::${m}">${cropSvg(m)}<span class="yq-body"><b>第 ${m} 小節</b><em>${s.yuiReq[m].kinds.join('・') || '種類なし'}</em><small>${s.yuiReq[m].text}</small></span></button>`).join('')
      : '<p class="empty">依頼はまだありません。音の欄の「結に依頼する」から小節ごとに加える。</p>'}
    ${ms.length ? btn('batch', icon('yui', 16) + `${ms.length} 小節をまとめて結に送る…`, 'primary wide') : ''}
    <p class="hint">送る前に一覧で文面を見直せる。送った依頼は棚の「結への依頼」で進み具合を見る。</p>
  </div>`;
}
function batchDialog() {
  if (!s.batchOpen) return '';
  const ms = Object.keys(s.yuiReq).map(Number).sort((a, b) => a - b);
  const dirty = s.undo.length > 0;
  return `<div class="scrim" data-act="batch"></div><section class="batch" role="dialog" aria-label="結への一括依頼">
    <div class="batch-head"><div><strong>結にまとめて依頼</strong><small>風の小径 · Violin I · ${ms.length} 小節</small></div>${btn('batch', icon('close'), 'icon', '閉じる')}</div>
    <div class="batch-body">
      <div class="batch-list">${ms.map(m => `<div class="bi">${cropSvg(m, 'crop big')}<div class="bi-body"><div class="bi-head"><b>第 ${m} 小節</b><span>原譜 p.${LAY.regions[m].page}</span>${btn('req:del:' + m, '外す', 'ghost small')}</div>
        <div class="kinds">${YUI_KINDS.map(k => btn(`req:kind:${m}:${k}`, k, 'kind ' + (s.yuiReq[m].kinds.includes(k) ? 'on' : ''))).join('')}</div>
        <textarea data-req="${m}" rows="2" aria-label="第 ${m} 小節への依頼文">${s.yuiReq[m].text}</textarea></div></div>`).join('')}</div>
      <aside class="batch-side">
        <h3>全体への一言</h3>
        <textarea data-input="batchnote" rows="3" placeholder="例: 弓の記号は原譜の位置を優先。運指は消さない。"></textarea>
        <h3>対象の版</h3>
        <div class="kv"><span>原譜</span><b>v1 · PDF 2 ページ</b></div>
        <div class="kv"><span>編集譜</span><b class="${dirty ? 'warn-t' : ''}">${dirty ? 'r12（未保存の変更は含まない）' : 'r12 · PC 保存済み'}</b></div>
        <h3>結の返し方</h3>
        <div class="kv"><span>結果</span><b>提案として確認リストへ</b></div>
        <div class="kv"><span>手修正した音</span><b>上書きしない</b></div>
        <h3>届け方</h3>
        <div class="kv"><span>この端末</span><b>${phone() ? 'スマホ → クラウド受付 → PC が取得' : 'PC から直接'}</b></div>
        ${btn('batch:send', icon('yui', 16) + `${ms.length} 小節を送る`, 'primary wide')}
        <p class="hint">送るのは依頼文と小節の位置だけ。原譜画像は PC の保管庫から結が読む。</p>
      </aside>
    </div></section>`;
}

// ---------- 棚（奏を押すと「最近開いた楽譜」の横欄、そこから棚の全画面へ） ----------
const SCORES = [
  { t: '風の小径', sub: 'Violin I · 12/20 合奏', seen: '開いている', tags: () => ['編集譜あり', '要確認 ' + openItems().length, 'この端末に保存'], cur: true, f: ['concert', 'review'] },
  { t: '朝の庭', sub: 'Violin I · 1/18 本番', seen: '今日 07:40', tags: () => ['原譜のみ', '結で打ち込み中'], f: ['concert', 'yui'] },
  { t: '架空の舞曲', sub: 'Trombone 1', seen: '昨日', tags: () => ['編集譜あり', 'ローカル限定'], f: [] },
  { t: '練習曲 第 3 番', sub: 'Violin', seen: '12/19', tags: () => ['編集譜あり', '要確認 5'], f: ['review'] },
  { t: '小さな行進曲', sub: 'Violin I · 1/18 本番', seen: '12/15', tags: () => ['編集譜あり'], f: ['concert'] },
  { t: '冬の夜想', sub: 'Violin · 独奏', seen: '12/10', tags: () => ['原譜のみ'], f: [] },
  { t: '音階の練習帳', sub: 'Violin · 基礎', seen: '12/08', tags: () => ['編集譜あり', 'この端末に保存'], f: [] },
  { t: '川辺の歌', sub: 'Violin II · 2/22 合奏', seen: '12/01', tags: () => ['原譜のみ', '結の結果待ち'], f: ['yui'] },
  { t: '序曲 第 1 番', sub: 'Violin I · 2/22 合奏', seen: '11/28', tags: () => ['編集譜あり', '要確認 2'], f: ['review'] },
  { t: '古い舞曲集', sub: 'Viola', seen: '11/20', tags: () => ['編集譜あり'], f: [] },
  { t: 'エチュード 12', sub: 'Violin', seen: '11/02', tags: () => ['原譜のみ'], f: [] },
  { t: '三つの小品', sub: 'Violin · 独奏', seen: '10/30', tags: () => ['編集譜あり', 'ローカル限定'], f: [] }
];
const RECENT = 4;
const thumb = cls => `<svg viewBox="0 0 120 64" class="${cls}"><svg viewBox="60 260 880 470" width="120" height="64" preserveAspectRatio="xMidYMin slice"><use href="#orig-1"/></svg></svg>`;
function yuiMenu(i) {
  if (s.drawerYui !== i) return '';
  return `<div class="dr-yui">
    ${btn('toast:原譜全体を結に渡し、MusicXML と小節の枠を作ってもらう（モックでは表示のみ）', '<b>打ち込み</b><small>原譜 → 編集譜と小節の枠</small>')}
    ${btn('toast:選んだページだけ認識し直す。手修正した枠と音は上書きしない（モックでは表示のみ）', '<b>ページを読み直す</b><small>枠と音の再認識。手修正は残す</small>')}
    ${btn('toast:原譜と編集譜を突き合わせ、違いを確認リストに出してもらう（モックでは表示のみ）', '<b>校正</b><small>原譜と照合して要確認を出す</small>')}
    ${SCORES[i].cur ? btn('batch', `<b>校訂の依頼を送る</b><small>小節ごとの依頼 ${reqCount()} 件</small>`) : ''}
  </div>`;
}
function scoreItem(sc, i, cls) {
  return `<div class="dr-item ${cls} ${sc.cur ? 'cur' : ''}">
    <button type="button" class="dr-open" data-act="${sc.cur ? 'open' : 'toast:この版では「風の小径」だけ開けます'}">${thumb('dr-thumb')}
      <span class="dr-body"><strong>${sc.t}</strong><small>${sc.sub}</small><span class="tags">${sc.tags().map(x => `<em>${x}</em>`).join('')}</span></span></button>
    ${btn('dyui:' + i, icon('yui', 16) + '<span>結へ</span>', 'dr-yui-btn ' + (s.drawerYui === i ? 'on' : ''), '結に渡す', `aria-expanded="${s.drawerYui === i}"`)}
    ${yuiMenu(i)}</div>`;
}
const jobsList = () => `<div class="jobs">${s.jobs.map(j => `<div class="job ${j.cls}"><span class="dot"></span><div><b>${j.score}</b><small>${j.what}</small><em>${j.state}</em></div></div>`).join('')}</div>`;
function drawer() {
  if (!s.drawer) return '';
  return `<div class="scrim" data-act="drawer"></div><aside class="drawer" aria-label="最近開いた楽譜">
    <div class="dr-head">${btn('drawer', '<b class="brand">奏</b>', 'brand-btn on', '閉じる')}<div class="title"><strong>最近開いた楽譜</strong><span>この PC · 棚に ${SCORES.length} 件</span></div>${btn('drawer', icon('close'), 'icon', '閉じる')}</div>
    <div class="dr-actions">${btn('shelf', icon('shelf', 16) + `棚をすべて見る<small>${SCORES.length} 件</small>`, 'ghost grow to-shelf')}${btn('toast:PDF・画像を取り込む。受領原本は変えずに版として保管する（取り込み画面は案 01 を継続）', icon('plus', 16) + '取り込む', 'primary')}</div>
    <div class="dr-list">${SCORES.slice(0, RECENT).map((sc, i) => `<span class="seen">${sc.seen}</span>${scoreItem(sc, i, '')}`).join('')}</div>
    <h4>結への依頼</h4>${jobsList()}
    <p class="hint">結は PC に保存済みの版を読む。スマホからの依頼はクラウドで受け付け、PC が起動したときに取得する。</p>
  </aside>`;
}
function shelfView() {
  const F = [['all', 'すべて'], ['concert', '演奏会が近い'], ['review', '要確認あり'], ['yui', '結で処理中']];
  const list = SCORES.map((sc, i) => [sc, i]).filter(([sc]) => s.shelfF === 'all' || sc.f.includes(s.shelfF));
  return `<div class="shelf">
    <div class="shelf-head"><h2>棚</h2>
      <div class="dr-search">${icon('search', 16)}<input placeholder="曲名・パート・演奏会で探す" aria-label="棚を探す"></div>
      ${seg(F, s.shelfF, 'shelfF', 'mini')}<span class="grow"></span>
      ${btn('toast:PDF・画像を取り込む。受領原本は変えずに版として保管する（取り込み画面は案 01 を継続）', icon('plus', 16) + '取り込む', 'primary')}</div>
    <div class="shelf-body">
      <div class="shelf-grid">${list.map(([sc, i]) => scoreItem(sc, i, 'card')).join('')}</div>
      <aside class="shelf-side">
        ${location.search === '?k02' ? `<h3>K02　保存と同期の操作見本</h3>
          <p>風の小径 · 原本 PDF のみ。校訂・枠・書き込みはこの端末に残ります。</p>
          <p role="status">${['端末に保存・ローカル限定','端末に保存・送信待ち','クラウド受付済み・PC 未反映','原本 PC 保存済み'][s.receipt || 0]}</p>
          ${btn('receipt:1','クラウド同期を許可して送る','ghost')}
          ${btn('receipt:2','中断後に再送する','ghost')}
          ${btn('receipt:3','PC で原本を検証・保存','ghost')}
          ${btn('receipt:0','見本を初期化','ghost')}
          <p class="hint">通信と保存は行いません。実装画面では端末登録とログインが必要です。</p>` : ''}
        ${location.search === '?k01' ? `<h3>持ち出し・復元の操作見本</h3>
          <p class="hint">風の小径 · 第 17 小節　原譜なしの持ち出しを別の曲として開きました。</p>
          ${btn('toast:元の原譜と一致しました。枠を再表示します', '同じ PDF を選ぶ', 'ghost')}
          ${btn('toast:原譜が一致しません。元の PDF・画像を選んでください。', '別の PDF を選ぶ', 'ghost')}
          ${btn('toast:編集譜と書き込みを SVG に保存する操作です。見本では保存しません', '書き込み付き SVG', 'ghost')}
          <p class="hint">「弓を返す」の対象音が削除されました。メモは小節に残ります。</p>
          ${btn('retarget', '音を再指定', 'ghost')}` : ''}
        <h3>結への依頼</h3>${jobsList()}
        <h3>演奏会</h3><div class="kv"><span>1/18 本番</span><b>2 曲 · この端末に保存</b></div><div class="kv"><span>2/22 合奏</span><b>2 曲</b></div>
        <p class="hint">同期と持ち出しは <a href="../index.html#shelf">案 01</a> の画面を継続。結は PC に保存済みの版を読む。</p></aside>
    </div></div>`;
}

function rightPanel() {
  if (s.mode !== 'correct') return '';
  return `<aside class="right">${noteEditor(false)}</aside>`;
}

function transport() {
  if (s.mode === 'shelf') return '';
  const pct = Math.round(s.bpm / s.target * 100);
  const short = phone();
  return `<footer class="transport">
    ${s.mode === 'correct' && !short ? `<span class="input-state"><kbd>N</kbd> 入力モード · 選択中</span>` : ''}
    ${short && s.mode === 'practice' ? btn('step:-1', icon('left', 22), 'icon big', '前へ') : ''}
    ${btn('play', icon(s.playing ? 'stop' : 'play', 20), 'play', s.playing ? '停止（Space）' : '再生（Space）')}
    ${btn('pick', `${icon('loop', 16)}<span>${s.pick ? (s.pick === 1 ? '始点を押す' : '終点を押す') : `${s.range.a}–${s.range.b} 小節`}</span>`, 'chip loop ' + (s.pick ? 'on' : ''), '反復範囲')}
    <span class="tempo">${btn('bpm:' + (s.bpm - 2), icon('minus', 14), 'icon sm', 'テンポを下げる')}<b>♩=${s.bpm}</b>${short ? '' : `<small>目標 ${s.target} の ${pct}%</small>`}${btn('bpm:' + (s.bpm + 2), icon('plus', 14), 'icon sm', 'テンポを上げる')}</span>
    ${short ? '' : btn('toggle:metro', icon('metro', 16) + 'クリック', 'tog ' + (s.metro ? 'on' : ''))}
    ${short ? '' : btn('toggle:count', 'カウント 1 小節', 'tog ' + (s.count ? 'on' : ''))}
    ${s.mode === 'practice' ? btn('toast:録音は 16–19 小節に紐づけて保存する想定（モックでは表示のみ）', icon('rec', 16) + (short ? '' : '録音'), 'rec', '録音') : ''}
    <span class="beat-dots">${[0, 1, 2, 3].map(i => `<i class="${s.playing && s.beat === i ? 'on' : ''}"></i>`).join('')}</span>
    ${short && s.mode === 'practice' ? btn('step:1', icon('right', 22), 'icon big', '次へ') : ''}
    <span class="grow"></span>
    ${short ? '' : `${btn('undo', icon('undo', 16), 'icon', '取り消し（Ctrl+Z）', s.undo.length ? '' : 'disabled')}${btn('redo', icon('redo', 16), 'icon', 'やり直し（Ctrl+Shift+Z）', s.redo.length ? '' : 'disabled')}<span class="meta">K00 案 02 · 合成譜 · 保存なし</span>`}
  </footer>`;
}

function bottomNav() {
  const items = [['drawer', icon('shelf', 22), '棚'], ['practice', icon('music', 22), '練習'], ['correct', icon('correct', 22), '校訂'], ['ink', icon('ink', 22), '書く']];
  return `<nav class="bottom">${items.map(([k, ic, t]) => btn(k === 'drawer' ? 'drawer' : 'mode:' + k, ic + `<span>${t}</span>`, (k === 'drawer' ? s.drawer || s.mode === 'shelf' : s.mode === k) ? 'on' : '')).join('')}</nav>`;
}

function sheet() {
  if (!phone()) return s.panel === 'review' && s.mode !== 'correct' ? `<div class="pop">${reviewList(true)}${btn('closepanel', '閉じる', 'ghost')}</div>` : '';
  if (s.panel === 'review') return `<div class="sheet">${seg([['review', `確認リスト ${openItems().length}`], ['yui', `結への依頼 ${reqCount()}`]], s.leftTab, 'ltab', 'tabs')}${s.leftTab === 'yui' ? yuiQueue() : reviewList(true)}${btn('closepanel', '閉じる', 'ghost wide')}</div>`;
  if (s.mode === 'correct' && s.sheet && s.sel) return `<div class="sheet">${noteEditor(true)}</div>`;
  if (s.mode === 'ink') return `<div class="sheet slim">${inkTools(true)}</div>`;
  return '';
}

// ---------- 全体 ----------
function render() {
  const app = document.getElementById('app');
  const scrollEl = app.querySelector('.canvas');
  const keep = scrollEl ? [scrollEl.scrollTop, scrollEl.scrollLeft] : null;
  app.className = `app m-${s.mode} ${phone() ? 'is-phone' : tablet() ? 'is-tablet' : 'is-pc'}${land() ? ' land' : ''}`;
  app.innerHTML = `${topbar()}${viewbar()}
    <main>${phone() ? '' : leftPanel()}<section class="canvas" tabindex="-1"></section>${phone() ? '' : rightPanel()}</main>
    ${transport()}${sheet()}${phone() && !land() ? bottomNav() : ''}${drawer()}${batchDialog()}<div class="toast" role="status"></div>`;
  paintToast();
  const canvas = app.querySelector('.canvas');
  canvas.innerHTML = s.mode === 'shelf' ? shelfView() : scoreView();   // 幅が決まってから組む
  if (s.scrollTo) {
    const el = canvas.querySelector(`.hit-bar[data-bar="${s.scrollTo}"]`);
    s.scrollTo = null;
    const go = () => {
      const r = el.getBoundingClientRect(), c = canvas.getBoundingClientRect();
      canvas.scrollTop += r.top - c.top - c.height * (phone() ? .06 : .3);
    };
    if (el) { go(); requestAnimationFrame(go); }
  } else if (s.top) { s.top = false; } else if (keep) { canvas.scrollTop = keep[0]; canvas.scrollLeft = keep[1]; }
  bindInk();
}

// ---------- 操作 ----------
function selectNote(id, scroll) {
  s.sel = id; if (phone()) s.sheet = true;
  if (scroll) s.scrollTo = findNote(id)?.bar.n;
}
function editSel(fn) {
  const hit = s.sel && findNote(s.sel); if (!hit) return;
  pushUndo(); fn(hit.n, hit.bar); render();
}
function moveSel(d) {
  const flat = s.edit.flatMap(b => b.notes.map(n => n.id));
  const i = flat.indexOf(s.sel); if (i < 0) return;
  s.sel = flat[Math.max(0, Math.min(flat.length - 1, i + d))];
}
function gotoReview(d) {
  const items = openItems(); if (!items.length) { toast('未確認の箇所はありません'); return; }
  const curM = s.sel ? findNote(s.sel)?.bar.n || 0 : 0;
  const next = d > 0 ? items.find(r => r.m > curM) || items[0] : [...items].reverse().find(r => r.m < curM) || items[items.length - 1];
  s.mode = 'correct'; selectNote(next.note, true);
}
let timer = null;
function play(on) {
  s.playing = on; clearInterval(timer);
  if (on) {
    if (s.cursor < s.range.a || s.cursor > s.range.b) s.cursor = s.range.a;
    s.beat = 0;
    timer = setInterval(() => {
      s.beat++;
      if (s.beat > 3) { s.beat = 0; s.cursor = s.cursor >= s.range.b ? s.range.a : s.cursor + 1; }
      render();
    }, 60000 / s.bpm);
  }
}

function act(a, ev) {
  const [k, v, w] = a.split(':');
  switch (k) {
    case 'mode': s.mode = v; s.panel = null; if (v === 'correct' && !s.sel) s.sel = openItems()[0]?.note || 'm17n0';
      if (v === 'practice' && s.layout === 'page' && phone()) s.layout = 'reflow'; break;
    case 'layout': s.layout = v; s.scrollTo = focusBar(); break;
    case 'per': s.per = +v; s.scrollTo = focusBar(); break;
    case 'layer': s.layer = v; break;
    case 'toggle': s[v] = !s[v]; break;
    case 'zoom': s.zoom = Math.max(.6, Math.min(2, +(s.zoom + (v === '+' ? .2 : -.2)).toFixed(1))); break;
    case 'panel': s.panel = s.panel === v ? null : v; if (!phone() && v === 'review') { s.mode = 'correct'; s.panel = null; gotoReview(1); } break;
    case 'closepanel': s.panel = null; break;
    case 'closesheet': s.sheet = false; break;
    case 'rf': s.revFilter = v; break;
    case 'goto': s.mode = 'correct'; s.panel = null; selectNote(v || editBar(+w).notes[0].id, true); break;
    case 'rev': {
      const hit = findNote(s.sel); const m = hit.bar.n; const rv = reviewItems().find(r => r.m === m);
      pushUndo();
      if (v === 'accepted') { s.edit[m - 1] = JSON.parse(JSON.stringify(ORIG[m - 1])); }
      s.reviews[rv.key] = v;
      toast(v === 'accepted' ? `第${m}小節を原譜に合わせました（取り消し可）` : v === 'held' ? '保留にしました' : '編集譜をこのまま採用しました');
      const nx = openItems().find(r => r.m > m) || openItems()[0]; if (nx && v !== 'held') selectNote(nx.note, true); else s.sel = s.edit[m - 1].notes[0].id;
      break;
    }
    case 'drawer': s.drawer = !s.drawer; if (!s.drawer) s.drawerYui = -1; break;
    case 'shelf': s.top = true; if (s.mode !== 'shelf') s.back = s.mode; s.mode = 'shelf'; s.drawer = false; s.drawerYui = -1; break;
    case 'open': s.drawer = false; s.drawerYui = -1; if (s.mode === 'shelf') { s.mode = s.back; s.scrollTo = focusBar(); } break;
    case 'receipt': if (location.search === '?k02') s.receipt = +v; break;
    case 'shelfF': s.shelfF = v; break;
    case 'dyui': s.drawerYui = s.drawerYui === +v ? -1 : +v; break;
    case 'ltab': s.leftTab = v; break;
    case 'batch':
      if (v === 'send') {
        const n = reqCount();
        s.jobs.unshift({ score: '風の小径', what: `校訂依頼 · ${n} 小節（${Object.keys(s.yuiReq).join('・')}）`, state: phone() ? 'クラウド受付済み · PC 取得待ち' : 'PC で受付 · 結が処理中', cls: 'wait' });
        s.yuiReq = {}; s.batchOpen = false; toast(`${n} 小節の依頼を結に送りました。結果は提案として確認リストに戻ります`);
      } else { s.batchOpen = !s.batchOpen; s.drawer = false; }
      break;
    case 'req': {
      const m = +w;
      if (v === 'add') { if (!s.yuiReq[m]) s.yuiReq[m] = draftFor(m); s.mode = 'correct'; if (!phone()) s.leftTab = 'yui'; }
      if (v === 'del') delete s.yuiReq[m];
      if (v === 'kind') { const k = a.split(':')[3], q = s.yuiReq[m]; q.kinds = q.kinds.includes(k) ? q.kinds.filter(x => x !== k) : [...q.kinds, k]; }
      if (v === 'add' && !s.batchOpen) toast(`第 ${m} 小節を結への依頼に加えました`);
      break;
    }
    case 'semi': editSel(n => semitone(n, +v)); return;
    case 'respell': editSel(n => { if (!respell(n)) toast('この音は書き換えられません'); }); return;
    case 'diat': editSel(n => { n.step = Math.max(-6, Math.min(14, n.step + +v)); n.rest = false; }); return;
    case 'pitch': editSel(n => { n.step = Math.max(-6, Math.min(14, n.step + +v)); n.rest = false; }); return;
    case 'oct': editSel(n => { n.step += 7 * +v; }); return;
    case 'acc': editSel(n => { n.acc = v === 'none' ? null : v; }); return;
    case 'dur': editSel(n => { n.dur = +v; }); return;
    case 'dot': editSel(n => { const b = [.25, .5, 1, 2, 4].find(d => Math.abs(n.dur - d * 1.5) < 1e-6); n.dur = b ? b : n.dur * 1.5; }); return;
    case 'rest': editSel(n => { n.rest = !n.rest; if (n.rest) n.step = 4; }); return;
    case 'art': editSel(n => { n.art = n.art || []; n.art = n.art.includes(v) ? n.art.filter(x => x !== v) : [...n.art, v]; }); return;
    case 'dyn': editSel((n, b) => { b.dyn = b.dyn === v ? null : v; }); return;
    case 'nav': moveSel(+v); break;
    case 'undo': if (s.undo.length) { s.redo.push(snapshot()); restore(s.undo.pop()); } break;
    case 'redo': if (s.redo.length) { s.undo.push(snapshot()); restore(s.redo.pop()); } break;
    case 'play': play(!s.playing); break;
    case 'pick': s.pick = s.pick ? 0 : 1; if (s.pick) toast('反復の始点の小節を押してください'); break;
    case 'range': s.range = { a: +v, b: +w }; s.cursor = +v; s.scrollTo = +v; break;
    case 'bpm': s.bpm = Math.max(30, Math.min(200, +v)); if (s.playing) play(true); break;
    case 'jump': s.cursor = +v; s.scrollTo = +v; if (+v < s.range.a || +v > s.range.b) s.range = { a: +v, b: Math.min(NBARS, +v + 1) }; break;
    case 'step': { const n = s.layout === 'reflow' ? perLine() : 4; s.cursor = Math.max(1, Math.min(NBARS, s.cursor + n * +v)); s.scrollTo = s.cursor; break; }
    case 'tool': s.tool = v; break;
    case 'stamp': s.stamp = v; break;
    case 'set': s.sets[v] = !s.sets[v]; break;
    case 'palette': openPalette(v || ''); return;
    case 'retarget': {
      const n = prompt('メモを付ける音の番号（1〜4）');
      if (n !== null) toast(/^[1-4]$/.test(n) ? '第17小節の' + n + '音目に付け直しました' : '音の番号を確認してください');
      return;
    }
    case 'toast': toast(a.slice(6)); return;
  }
  render();
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) { act(b.dataset.act, e); return; }
  if (s.mode === 'ink') return;
  const note = e.target.closest('.hit-note');
  if (note && s.mode === 'correct') { selectNote(note.dataset.note); render(); return; }
  const bar = e.target.closest('.hit-bar');
  if (!bar) return;
  const m = +bar.dataset.bar;
  if (s.mode === 'correct') { selectNote(editBar(m).notes[0].id); render(); return; }
  if (s.mode === 'practice') {
    if (s.pick === 1) { s.range = { a: m, b: m }; s.pick = 2; toast('終点の小節を押してください'); }
    else if (s.pick === 2) { s.range = { a: Math.min(s.range.a, m), b: Math.max(s.range.a, m) }; s.pick = 0; s.cursor = s.range.a; }
    else if (e.shiftKey) s.range = { a: Math.min(s.range.a, m), b: Math.max(s.range.a, m) };
    else s.cursor = m;
    render();
  }
});
document.addEventListener('input', e => {
  if (e.target.dataset.input === 'opacity') {
    s.opacity = +e.target.value;
    document.querySelectorAll('.score-svg').forEach(el => el.style.setProperty('--edit-op', s.opacity));
  }
  if (e.target.id === 'pal-q') { s.palette = e.target.value; palIdx = 0; paintPalette(); }
  if (e.target.dataset.req) { const q = s.yuiReq[+e.target.dataset.req]; if (q) q.text = e.target.value; }
});

// キーは MuseScore 4 の既定に合わせる。奏だけの操作は MuseScore で空いているキーに置く
// （[ ] 要確認の移動、Alt+Shift+1〜3 モード、Ctrl+Shift+K コマンド）
const DUR_KEYS = { '1': .0625, '2': .125, '3': .25, '4': .5, '5': 1, '6': 2, '7': 4 };
const shown = t2 => toast(`${t2}：モックでは表示のみ`);
document.addEventListener('keydown', e => {
  const pal = document.getElementById('palette');
  if (pal.open) return;
  if (e.target.matches?.('input, textarea')) return;
  const ctrl = e.ctrlKey || e.metaKey, k = e.key;
  if ((ctrl && e.shiftKey && k.toLowerCase() === 'k') || (ctrl && k === 'F9')) { e.preventDefault(); openPalette(); return; }
  if (ctrl && k.toLowerCase() === 'z') { e.preventDefault(); act(e.shiftKey ? 'redo' : 'undo'); return; }
  if (e.altKey && e.shiftKey && /^Digit[123]$/.test(e.code)) { e.preventDefault(); act('mode:' + ['practice', 'correct', 'ink'][+e.code.slice(5) - 1]); return; }
  if (k === 'Escape') { if (s.batchOpen) s.batchOpen = false; else if (s.drawer) s.drawer = false; else s.sel = null; render(); return; }
  if (k === ' ') { e.preventDefault(); act('play'); return; }
  if (k === ']') { gotoReview(1); render(); return; }
  if (k === '[') { gotoReview(-1); render(); return; }
  if (s.mode !== 'correct' || !s.sel) return;
  if (k === 'ArrowUp' || k === 'ArrowDown') {
    e.preventDefault(); const d = k === 'ArrowUp' ? 1 : -1;
    act(ctrl ? 'oct:' + d : e.altKey && e.shiftKey ? 'diat:' + d : 'semi:' + d); return;
  }
  if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); moveSel(k === 'ArrowLeft' ? -1 : 1); render(); return; }
  if (ctrl && e.altKey && /^Digit[1-4]$/.test(e.code)) { e.preventDefault(); shown(`声部 ${e.code.slice(5)}`); return; }
  if (ctrl && /^Digit[2-9]$/.test(e.code)) { e.preventDefault(); shown(`${e.code.slice(5)} 連符`); return; }
  if (ctrl || e.altKey) return;
  if (DUR_KEYS[k]) act('dur:' + DUR_KEYS[k]);
  else if (k === '8' || k === '9') toast(`${k === '8' ? '倍全音符' : 'ロンガ'}は 4/4 の小節に入りません`);
  else if (k === '.') act('dot');
  else if (k === '0') act('rest');
  else if (k === '-') act('acc:flat');
  else if (k === '=') act('acc:natural');
  else if (k === '+') act('acc:sharp');
  else if (k === 'j' || k === 'J') act('respell');
  else if (k === 'S') act('art:staccato');
  else if (k === 'V') act('art:accent');
  else if (k === 'N') act('art:tenuto');
  else if (k === 'O') shown('マルカート');
  else if (k === 't') shown('タイ');
  else if (k === 's') shown('スラー');
  else if (k === 'x') shown('向きの反転');
  else if (k === '/') shown('短前打音');
});

// ---------- 書き込み（ペン・マウスで描き、指はスクロール） ----------
function svgPoint(svg, e) {
  const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
  return p.matrixTransform(svg.getScreenCTM().inverse());
}
function cellAt(key, pt) {
  return (geos[key] || []).find(g => pt.x >= g.x && pt.x <= g.x + g.w && pt.y >= g.top - ABOVE * g.sp && pt.y <= g.top + (BOXH - ABOVE) * g.sp);
}
function bindInk() {
  if (s.mode !== 'ink') return;
  document.querySelectorAll('.score-svg').forEach(svg => {
    const key = svg.dataset.geo; let stroke = null, done = [];
    const live = svg.querySelector('.live');
    const toUV = (g, pt) => [+((pt.x - g.x) / g.w).toFixed(4), +((pt.y - g.top) / g.sp).toFixed(3)];
    const drawLive = () => {
      const all = [...done, stroke].filter(Boolean);
      live.innerHTML = all.map(st => { const g = (geos[key] || []).find(c => c.m === st.m); return g ? inkArtFor(st, g) : ''; }).join('');
    };
    svg.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') return;          // 指はスクロール
      const pt = svgPoint(svg, e), g = cellAt(key, pt);
      if (!g) return;
      if (s.tool === 'eraser') {
        const t = e.target.closest('[data-ink]');
        const id = t?.dataset.ink;
        if (id) { pushUndo(); s.ink = s.ink.filter(k => k.id !== id); render(); }
        else toast('消したい書き込みに触れてください');
        return;
      }
      if (s.tool === 'stamp') {
        pushUndo();
        const [u, v] = toUV(g, pt);
        s.ink.push({ id: 'n' + Date.now(), m: g.m, set: 'self', kind: 'text', color: 'pencil', u, v, text: s.stamp });
        render(); return;
      }
      e.preventDefault(); svg.setPointerCapture(e.pointerId);
      stroke = { m: g.m, pts: [toUV(g, pt)] }; done = [];
    });
    svg.addEventListener('pointermove', e => {
      if (!stroke) return;
      const pt = svgPoint(svg, e), g = cellAt(key, pt);
      if (g && g.m !== stroke.m) {           // 小節線をまたいだら小節ごとに分ける
        // 小節線の上で切り、前の小節は u=1、次の小節は u=0 から続ける
        const prev = (geos[key] || []).find(c => c.m === stroke.m);
        const last = stroke.pts[stroke.pts.length - 1], here = toUV(g, pt);
        const forward = g.x >= prev.x, v = +((last[1] + here[1]) / 2).toFixed(3);
        stroke.pts.push([forward ? 1 : 0, v]);
        done.push(stroke); stroke = { m: g.m, pts: [[forward ? 0 : 1, v], here] };
      } else {
        const cur = (geos[key] || []).find(c => c.m === stroke.m);
        stroke.pts.push(toUV(cur, pt));
      }
      drawLive();
    });
    const end = () => {
      if (!stroke) return;
      const all = [...done, stroke].filter(st => st.pts.length > 1);
      stroke = null; done = [];
      if (!all.length) { live.innerHTML = ''; return; }
      pushUndo();
      const kind = s.tool === 'hl' ? 'hl' : 'pen', color = ['red', 'blue'].includes(s.tool) ? s.tool : 'pencil';
      all.forEach((st, i) => s.ink.push({ id: 'n' + Date.now() + i, m: st.m, set: 'self', kind, color, pts: st.pts }));
      render();
    };
    svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  });
}
function inkArtFor(st, g) {
  const kind = s.tool === 'hl' ? 'hl' : 'pen', color = ['red', 'blue'].includes(s.tool) ? s.tool : 'pencil';
  const tmp = s.ink; s.ink = [{ ...st, id: 'live', set: 'self', kind, color }];
  const sets = s.sets; s.sets = { self: true };
  const out = inkArt(st.m, g); s.ink = tmp; s.sets = sets; return out;
}

// ---------- コマンド（MuseScore のパレットとキーを名前・英語名・キーで探せる。一覧は commands.js） ----------
const STAGE = { '': ['', '奏で直せる'], K05: ['k', '後の段階'], K04: ['k', '後の段階'], K07: ['k', '後の段階'], K08: ['k', '後の段階'], K10: ['k', '後の段階'], MS: ['ms', 'MuseScore で'], '自動': ['auto', '原譜から自動'] };
let palHits = [], palIdx = 0;
function openPalette(cat = '') {
  const d = document.getElementById('palette'); s.palette = ''; s.palCat = CMD_CATS.includes(cat) ? cat : ''; palIdx = 0;
  d.innerHTML = `<div class="pal"><div class="pal-in">${icon('search')}<input id="pal-q" placeholder="操作や記号を探す（例: 3連、スタッカート、ニ長調、D.S.、pizz.、tuplet）" autocomplete="off"><kbd>Esc</kbd></div>
    <div class="pal-cats">${['', ...CMD_CATS].map(c => `<button type="button" data-cat="${c}">${c || 'すべて'}</button>`).join('')}</div>
    <div class="pal-list"></div>
    <div class="pal-foot"><span><i class="st"></i>奏で直せる</span><span><i class="st k">K05</i>後の段階</span><span><i class="st ms">MS</i>MuseScore で行う</span><span><i class="st auto">自動</i>原譜から決まる</span><span class="grow"></span><span>${COMMANDS.length} 件 · MuseScore 4 の既定パレットとキー</span></div></div>`;
  d.showModal(); paintPalette(); d.querySelector('input').focus();
}
function paintPalette() {
  const d = document.getElementById('palette'), q = s.palette.trim().toLowerCase();
  d.querySelectorAll('[data-cat]').forEach(b => b.classList.toggle('on', b.dataset.cat === s.palCat));
  d.querySelector('[data-cat].on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  palHits = COMMANDS.filter(c => (!s.palCat || c.cat === s.palCat) &&
    (!q || q.split(/\s+/).every(w => (c.name + ' ' + c.en + ' ' + c.cat + ' ' + c.key + ' ' + c.glyph).toLowerCase().includes(w))));
  palIdx = Math.min(palIdx, Math.max(0, palHits.length - 1));
  let last = '', html = '';
  palHits.forEach((c, i) => {
    if (c.cat !== last) { html += `<h5>${c.cat}</h5>`; last = c.cat; }
    const [cls, tip] = STAGE[c.stage] || ['k', c.stage];
    html += `<button type="button" class="pal-item ${i === palIdx ? 'first' : ''}" data-hit="${i}">
      <span class="g">${c.glyph}</span><span class="nm">${c.name}</span>
      ${c.stage ? `<i class="st ${cls}" title="${tip}">${c.stage}</i>` : ''}${c.key ? `<kbd>${c.key}</kbd>` : ''}</button>`;
  });
  d.querySelector('.pal-list').innerHTML = html || '<p class="empty">見つかりません。英語名（staccato、tuplet など）でも探せます。</p>';
  d.querySelector('.pal-item.first')?.scrollIntoView({ block: 'nearest' });
}
function runCommand(c) {
  document.getElementById('palette').close();
  if (c.run) { c.run(); return; }
  const why = { MS: 'MuseScore で開いて行う', '自動': '原譜の段組みから自動で決まる（編集譜は原譜と同じ段で組む）' }[c.stage] || `${c.stage || 'K05'} で入れる予定`;
  toast(`${c.name}：${why}`);
}
document.getElementById('palette').addEventListener('click', e => {
  const d = e.currentTarget;
  if (e.target === d) { d.close(); return; }
  const cat = e.target.closest('[data-cat]');
  if (cat) { s.palCat = cat.dataset.cat; palIdx = 0; paintPalette(); d.querySelector('input').focus(); return; }
  const it = e.target.closest('[data-hit]'); if (it) runCommand(palHits[+it.dataset.hit]);
});
document.getElementById('palette').addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); palIdx = Math.max(0, Math.min(palHits.length - 1, palIdx + (e.key === 'ArrowDown' ? 1 : -1))); paintPalette(); }
  if (e.key === 'Enter' && palHits[palIdx]) { e.preventDefault(); runCommand(palHits[palIdx]); }
});

let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(render, 120); });
addEventListener('hashchange', () => { applyPreset(); render(); });
applyPreset();
render();
