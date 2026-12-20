'use strict';
// K00 案 02 の合成譜。架空の曲を図形で描く表示専用コード。製品の楽譜モデルではない。
//
// 3 層を同じ座標で重ねるための約束（docs/DATA.md と同じ）:
//  - 原譜層  : ページ単位の画像。ここでは架空の印刷譜を SVG で描き、<use> で参照する。
//  - 楽譜層  : 音楽の内容（MusicXML 相当）。小節 ID・音 ID を持つ。
//  - 対応層  : 小節 ID → 原譜の版・ページ・正規化矩形、五線の位置。音 ID → 小節内の横位置 u。
//  - 書き込み: 小節 ID に紐づけ、小節内の横位置 u（0〜1）と五線上端からの縦位置 v（五線間隔単位）で持つ。
// どの表示でも「小節の箱」さえ決まれば、原譜の切り抜き・楽譜・書き込みが同じ位置に来る。

const SP = 10;               // 原譜ページ上の五線間隔（ページ座標）
const PW = 1000, PH = 1414;  // 原譜ページの大きさ（A4 縦比）
const ABOVE = 5, BOXH = 14;  // 小節の箱は五線上端の 5 間隔上から高さ 14 間隔
const NBARS = 40;
const CLEF_PATH = 'M19 86C-8 76 5 57 20 41C33 27 34 14 29 8C18 13 19 32 22 44L33 100C37 121 12 122 11 108C10 98 23 98 23 107Q23 114 15 112C20 119 33 116 31 101L19 43Q11 12 29 0C48 25 25 42 16 54C3 71 11 84 23 86C47 89 43 58 27 61C16 62 16 75 24 78Q9 75 16 61C25 45 49 55 44 74Q39 92 19 86Z';

const PATS = [
  [1, 1, 1, 1], [.5, .5, 1, 1, 1], [2, 1, 1], [.5, .5, .5, .5, 1, 1], [1.5, .5, 1, 1],
  [1, 1, 2], [.5, .5, .5, .5, .5, .5, 1], [4], [1, -1, 1, 1], [2, 2]
];
const SEQ = [0,1,3,4,0,2,1,5, 3,6,1,2,0,4,5,7, 0,1,3,4,0,2,1,5, 3,6,1,2,0,4,9,7, 1,3,0,4,6,2,5,7];
const SYSTEMS_PER_PAGE = [[4, 5, 4, 3, 4, 4], [4, 5, 4, 3]];
const SYS_TOP = { 1: 300, 2: 170 }, SYS_GAP = 172;

function stepOf(m, j) {
  if (m === 17 && j === 0) return 1;
  const v = Math.round(4 + 3.2 * Math.sin(m * .9 + j * .75) + 1.5 * Math.sin(m * .31));
  return Math.max(-1, Math.min(10, v));
}

// 原譜に印刷されている内容（＝正解）。
function buildOriginal() {
  const bars = [];
  for (let m = 1; m <= NBARS; m++) {
    const notes = PATS[SEQ[m - 1]].map((d, j) => ({
      id: `m${m}n${j}`, dur: Math.abs(d), rest: d < 0, step: d < 0 ? 4 : stepOf(m, j), acc: null, art: []
    }));
    bars.push({ n: m, notes, dyn: null, mark: null, slur: false });
  }
  const b = n => bars[n - 1];
  b(17).notes[0].acc = 'natural';
  b(30).notes[1].acc = 'sharp';
  b(1).dyn = 'mp'; b(9).dyn = 'f'; b(17).dyn = 'mp'; b(25).dyn = 'p'; b(33).dyn = 'mf';
  b(9).mark = 'A'; b(17).mark = 'B'; b(25).mark = 'C'; b(33).mark = 'D';
  [1, 5, 9, 13, 17, 21, 25, 29, 33, 37].forEach(n => {
    if (b(n).notes.length >= 3 && !b(n).notes.some(x => x.rest)) b(n).slur = true;
  });
  b(4).notes[0].art = ['staccato']; b(4).notes[1].art = ['staccato'];
  b(20).notes[2].art = ['accent'];
  return bars;
}

// 結（Yui）の認識結果を模した編集譜。原譜との差を 3 か所わざと入れる。
function buildEdit(original) {
  const edit = JSON.parse(JSON.stringify(original));
  edit[5].notes[1].step -= 1;          // 第6小節 2音目の音高
  edit[10].notes.splice(1, 1);         // 第11小節 8分音符の脱落（拍不足）
  edit[16].notes[0].acc = null;        // 第17小節 1音目の ♮ 落ち
  return edit;
}

// 原譜ページ上の段組みと、小節の箱・音の横位置（対応層）を作る。
function layoutOriginal(bars) {
  const systems = [], regions = {}, anchors = {};
  let m = 1, seed = 7;
  const jitter = () => { seed = (seed * 9301 + 49297) % 233280; return (seed / 233280 - .5) * 4; };
  SYSTEMS_PER_PAGE.forEach((counts, pi) => counts.forEach((count, si) => {
    const page = pi + 1, top = SYS_TOP[page] + si * SYS_GAP, first = m === 1;
    const left = 64, right = 936, prefix = first ? 116 : 76;
    const list = bars.slice(m - 1, m - 1 + count);
    const weights = list.map(b => 36 + b.notes.reduce((a, n) => a + 20 + 26 * Math.sqrt(n.dur), 0));
    const total = weights.reduce((a, c) => a + c, 0), avail = right - left - prefix;
    let x = left + prefix;
    list.forEach((b, i) => {
      const w = avail * weights[i] / total;
      regions[b.n] = { page, x, y: top - ABOVE * SP, w, h: BOXH * SP, top, sys: systems.length, sysFirst: i === 0, sysLast: i === count - 1 };
      let pos = 30;
      b.notes.forEach(n => {
        anchors[n.id] = (pos + jitter() * .4) / weights[i];
        pos += 20 + 26 * Math.sqrt(n.dur);
      });
      x += w;
    });
    systems.push({ page, top, left, right, prefix, first, bars: list.map(b => b.n) });
    m += count;
  }));
  return { systems, regions, anchors };
}

// ---------- 描画の部品（座標はすべて呼び出し側の SVG 単位） ----------
const f = n => Math.round(n * 10) / 10;
const line = (x1, y1, x2, y2, w, c = 'currentColor') =>
  `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
const yOf = (top, step, sp) => top + (8 - step) * sp / 2;

function staffLines(x0, x1, top, sp, w = .9) {
  let s = '';
  for (let i = 0; i < 5; i++) s += line(x0, top + i * sp, x1, top + i * sp, w * sp / 10);
  return s;
}
function clef(x, top, sp) {
  const k = sp / 12;
  return `<path transform="translate(${f(x)} ${f(top - 30 * k)}) scale(${f(k * 100) / 100})" d="${CLEF_PATH}" fill="currentColor"/>`;
}
function accGlyph(kind, cx, cy, sp) {
  const u = sp, p = (a, b) => `${f(cx + a * u)} ${f(cy + b * u)}`;
  const thin = f(.13 * u), thick = f(.34 * u);
  if (kind === 'sharp') return `<g stroke="currentColor" stroke-linecap="butt" fill="none">
    <path d="M${p(-.28, -1.35)}L${p(-.28, 1.25)}M${p(.28, -1.25)}L${p(.28, 1.35)}" stroke-width="${thin}"/>
    <path d="M${p(-.62, -.22)}L${p(.62, -.52)}M${p(-.62, .55)}L${p(.62, .25)}" stroke-width="${thick}"/></g>`;
  if (kind === 'flat') return `<g stroke="currentColor" fill="none" stroke-width="${thin}">
    <path d="M${p(-.38, -1.9)}L${p(-.38, .55)}"/><path d="M${p(-.38, .55)}C${p(.75, -.1)} ${p(.55, -.95)} ${p(-.38, -.2)}" stroke-width="${f(.2 * u)}"/></g>`;
  return `<g stroke="currentColor" fill="none" stroke-linecap="butt">
    <path d="M${p(-.34, -1.35)}L${p(-.34, .62)}M${p(.34, -.62)}L${p(.34, 1.35)}" stroke-width="${thin}"/>
    <path d="M${p(-.34, -.32)}L${p(.34, -.55)}M${p(-.34, .55)}L${p(.34, .32)}" stroke-width="${thick}"/></g>`;
}
function keySig(x, top, sp) { return accGlyph('sharp', x, yOf(top, 8, sp), sp); }
function timeSig(x, top, sp) {
  const st = `font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="${f(2.3 * sp)}" text-anchor="middle" fill="currentColor"`;
  return `<text x="${f(x)}" y="${f(top + 1.82 * sp)}" ${st}>4</text><text x="${f(x)}" y="${f(top + 3.82 * sp)}" ${st}>4</text>`;
}
function prefixArt(x, top, sp, withTime) {
  return clef(x + .4 * sp, top, sp) + keySig(x + 5.4 * sp, top, sp) + (withTime ? timeSig(x + 8.2 * sp, top, sp) : '');
}
function rest(dur, x, top, sp) {
  const y = top + 2 * sp;
  if (dur >= 4) return `<rect x="${f(x - .6 * sp)}" y="${f(top + sp)}" width="${f(1.2 * sp)}" height="${f(.5 * sp)}" fill="currentColor"/>`;
  if (dur >= 2) return `<rect x="${f(x - .6 * sp)}" y="${f(top + 1.5 * sp)}" width="${f(1.2 * sp)}" height="${f(.5 * sp)}" fill="currentColor"/>`;
  if (dur >= 1) return `<path d="M${f(x - .3 * sp)} ${f(y - 1.5 * sp)}l${f(.7 * sp)} ${f(.9 * sp)}-${f(.6 * sp)} ${f(.8 * sp)} ${f(.6 * sp)} ${f(.8 * sp)}q-${f(1.1 * sp)}-${f(.4 * sp)}-${f(.3 * sp)} ${f(.9 * sp)}" fill="none" stroke="currentColor" stroke-width="${f(.28 * sp)}" stroke-linejoin="round"/>`;
  return `<g fill="currentColor"><circle cx="${f(x - .2 * sp)}" cy="${f(y - .5 * sp)}" r="${f(.3 * sp)}"/>${line(x - .2 * sp, y - .35 * sp, x + .45 * sp, y - .7 * sp, f(.16 * sp))}${line(x + .45 * sp, y - .7 * sp, x - .1 * sp, y + 1.2 * sp, f(.14 * sp))}</g>`;
}
function effectiveAcc(n) { return n.acc || (((n.step % 7) + 7) % 7 === 1 ? 'key-sharp' : null); }

// 1 小節の音符を描く。g = { x, w, top, sp }。anchors で音の横位置を決めるので、原譜の切り抜きと必ず揃う。
function barArt(bar, g, anchors, o = {}) {
  const { x, w, top, sp } = g;
  const notes = bar.notes;
  let s = '', onset = 0;
  const info = notes.map(n => {
    const nx = x + (anchors[n.id] ?? .5) * w, ny = yOf(top, n.step, sp);
    const r = { n, nx, ny, onset, up: n.step < 4 };
    onset += n.dur; return r;
  });
  // 拍内の 8・16 分を連桁にまとめる
  const groups = []; let cur = [];
  info.forEach(r => {
    const beamable = !r.n.rest && r.n.dur <= .5;
    if (beamable && cur.length && Math.floor(cur[0].onset + 1e-6) === Math.floor(r.onset + 1e-6)) cur.push(r);
    else { if (cur.length) groups.push(cur); cur = beamable ? [r] : []; }
  });
  if (cur.length) groups.push(cur);
  const inGroup = new Map();
  groups.filter(gr => gr.length > 1).forEach(gr => {
    const avg = gr.reduce((a, r) => a + r.n.step, 0) / gr.length, up = avg < 4;
    const ends = gr.map(r => r.ny + (up ? -3.4 : 3.4) * sp);
    let y1 = ends[0], y2 = ends[ends.length - 1];
    const slope = Math.max(-.8 * sp, Math.min(.8 * sp, y2 - y1));
    y2 = y1 + slope;
    const x1 = gr[0].nx + (up ? .62 : -.62) * sp, x2 = gr[gr.length - 1].nx + (up ? .62 : -.62) * sp;
    const at = xx => y1 + (y2 - y1) * ((xx - x1) / ((x2 - x1) || 1));
    let shift = 0;
    gr.forEach(r => {
      const sx = r.nx + (up ? .62 : -.62) * sp, need = r.ny + (up ? -2.6 : 2.6) * sp;
      const d = up ? at(sx) - need : need - at(sx);
      if (d > 0) shift = Math.max(shift, d);
    });
    y1 += up ? -shift : shift; y2 += up ? -shift : shift;
    s += `<path d="M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}" stroke="currentColor" stroke-width="${f(.48 * sp)}"/>`;
    gr.forEach(r => { r.up = up; r.stemEnd = at(r.nx + (up ? .62 : -.62) * sp); inGroup.set(r.n.id, true); });
  });
  info.forEach(r => {
    const { n, nx, ny } = r;
    const sel = o.selected === n.id;
    if (sel) s += `<circle cx="${f(nx)}" cy="${f(ny)}" r="${f(1.6 * sp)}" class="sel-ring"/>`;
    if (n.rest) { s += rest(n.dur, nx, top, sp); return; }
    if (n.step <= -2) for (let k = -2; k >= n.step; k -= 2) s += line(nx - 1.1 * sp, yOf(top, k, sp), nx + 1.1 * sp, yOf(top, k, sp), f(.12 * sp));
    if (n.step >= 10) for (let k = 10; k <= n.step; k += 2) s += line(nx - 1.1 * sp, yOf(top, k, sp), nx + 1.1 * sp, yOf(top, k, sp), f(.12 * sp));
    if (n.acc) s += accGlyph(n.acc, nx - 1.75 * sp, ny, sp);
    const hollow = n.dur >= 2;
    s += `<ellipse cx="${f(nx)}" cy="${f(ny)}" rx="${f(.66 * sp)}" ry="${f(.46 * sp)}" transform="rotate(-20 ${f(nx)} ${f(ny)})" ${hollow ? `fill="none" stroke="currentColor" stroke-width="${f(.17 * sp)}"` : 'fill="currentColor"'}/>`;
    const dotted = Math.abs(n.dur - 1.5) < 1e-6 || Math.abs(n.dur - 3) < 1e-6 || Math.abs(n.dur - .75) < 1e-6;
    if (dotted) s += `<circle cx="${f(nx + 1.15 * sp)}" cy="${f(ny - (n.step % 2 === 0 ? .45 * sp : 0))}" r="${f(.2 * sp)}" fill="currentColor"/>`;
    if (n.dur < 4) {
      const sx = nx + (r.up ? .62 : -.62) * sp;
      const end = r.stemEnd ?? (ny + (r.up ? -3.4 : 3.4) * sp);
      s += line(sx, ny, sx, end, f(.13 * sp));
      if (!inGroup.has(n.id) && n.dur <= .5) {
        const flags = n.dur <= .0625 ? 4 : n.dur <= .125 ? 3 : n.dur <= .25 ? 2 : 1;
        for (let k = 0; k < flags; k++) {
          const fy = end + (r.up ? 1 : -1) * k * .8 * sp, d = r.up ? 1 : -1;
          s += `<path d="M${f(sx)} ${f(fy)}q${f(.9 * sp)} ${f(d * .9 * sp)} ${f(.8 * sp)} ${f(d * 2.4 * sp)}" fill="none" stroke="currentColor" stroke-width="${f(.2 * sp)}"/>`;
        }
      }
    }
    (n.art || []).forEach(a => {
      const ay = ny + (r.up ? 1.3 : -1.3) * sp;
      if (a === 'staccato') s += `<circle cx="${f(nx)}" cy="${f(ay)}" r="${f(.2 * sp)}" fill="currentColor"/>`;
      if (a === 'accent') s += `<path d="M${f(nx - .7 * sp)} ${f(ay - .4 * sp)}l${f(1.4 * sp)} ${f(.4 * sp)}-${f(1.4 * sp)} ${f(.4 * sp)}" fill="none" stroke="currentColor" stroke-width="${f(.14 * sp)}"/>`;
      if (a === 'tenuto') s += line(nx - .6 * sp, ay, nx + .6 * sp, ay, f(.16 * sp));
      if (a === 'upbow') s += `<path d="M${f(nx - .55 * sp)} ${f(top - 2.8 * sp)}l${f(.55 * sp)} ${f(1.5 * sp)} ${f(.55 * sp)}-${f(1.5 * sp)}" fill="none" stroke="currentColor" stroke-width="${f(.14 * sp)}"/>`;
      if (a === 'downbow') s += `<path d="M${f(nx - .6 * sp)} ${f(top - 1.4 * sp)}v-${f(1.1 * sp)}h${f(1.2 * sp)}v${f(1.1 * sp)}" fill="none" stroke="currentColor" stroke-width="${f(.16 * sp)}"/>`;
    });
  });
  if (o.marks !== false) {
    if (bar.dyn) s += `<text x="${f(info[0].nx - .8 * sp)}" y="${f(top + 7.2 * sp)}" font-family="Georgia,'Times New Roman',serif" font-style="italic" font-weight="700" font-size="${f(2.2 * sp)}" fill="currentColor">${bar.dyn}</text>`;
    if (bar.slur) {
      const a = info[0], b = info[info.length - 1];
      const hi = Math.min(...info.map(r => r.ny)) - 2.4 * sp;
      s += `<path d="M${f(a.nx)} ${f(a.ny - 1.4 * sp)}Q${f((a.nx + b.nx) / 2)} ${f(hi - 1.6 * sp)} ${f(b.nx)} ${f(b.ny - 1.4 * sp)}" fill="none" stroke="currentColor" stroke-width="${f(.16 * sp)}"/>`;
    }
    if (bar.mark && o.rehearsal !== false) s += `<g><rect x="${f(x + .2 * sp)}" y="${f(top - 4.6 * sp)}" width="${f(2 * sp)}" height="${f(2 * sp)}" fill="none" stroke="currentColor" stroke-width="${f(.14 * sp)}"/><text x="${f(x + 1.2 * sp)}" y="${f(top - 3 * sp)}" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="${f(1.6 * sp)}" fill="currentColor">${bar.mark}</text></g>`;
  }
  return s;
}

// 原譜の 1 ページ（架空の印刷譜を「スキャン画像」風に描く）。
function originalPage(page, bars, lay) {
  let s = `<g id="orig-${page}"><rect width="${PW}" height="${PH}" fill="#f7f2e7"/>
    <rect width="${PW}" height="${PH}" filter="url(#grain)" opacity=".55"/>
    <g color="#26221d" fill="#26221d" filter="url(#bleed)">`;
  if (page === 1) {
    s += `<text x="500" y="128" text-anchor="middle" font-family="'Yu Mincho','Hiragino Mincho ProN',serif" font-size="40" letter-spacing="6">風の小径</text>
      <text x="64" y="196" font-family="Georgia,serif" font-weight="700" font-size="21">Violin I</text>
      <text x="936" y="196" text-anchor="end" font-family="'Yu Mincho',serif" font-size="16">作曲　架空</text>
      <text x="64" y="244" font-family="Georgia,serif" font-style="italic" font-weight="700" font-size="22">Andante cantabile</text>`;
  } else {
    s += `<text x="64" y="84" font-family="Georgia,serif" font-size="15">Violin I　—　風の小径</text>`;
  }
  lay.systems.filter(sy => sy.page === page).forEach(sy => {
    const lastBar = sy.bars[sy.bars.length - 1];
    s += staffLines(sy.left, sy.right, sy.top, SP, 1.05);
    s += prefixArt(sy.left, sy.top, SP, sy.first);
    s += line(sy.left, sy.top, sy.left, sy.top + 4 * SP, 1.3);
    if (!sy.first) s += `<text x="${sy.left}" y="${sy.top - 14}" font-family="Georgia,serif" font-style="italic" font-size="13">${sy.bars[0]}</text>`;
    sy.bars.forEach(n => {
      const r = lay.regions[n];
      s += barArt(bars[n - 1], { x: r.x, w: r.w, top: r.top, sp: SP }, lay.anchors);
      s += line(r.x + r.w, r.top, r.x + r.w, r.top + 4 * SP, 1.3);
    });
    if (lastBar === NBARS) { const r = lay.regions[NBARS]; s += `<rect x="${f(r.x + r.w - 4)}" y="${r.top}" width="4" height="${4 * SP}"/>`; }
  });
  s += `<text x="500" y="1372" text-anchor="middle" font-family="Georgia,serif" font-size="14">${page}</text>`;
  s += `</g></g>`;
  return s;
}

function defsArt(bars, lay) {
  return `<defs>
    <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 .42  0 0 0 0 .36  0 0 0 0 .25  0 0 0 .22 0"/></filter>
    <filter id="bleed"><feGaussianBlur stdDeviation=".35"/></filter>
    ${originalPage(1, bars, lay)}${originalPage(2, bars, lay)}
  </defs>`;
}

const NAMES = ['ミ', 'ファ', 'ソ', 'ラ', 'シ', 'ド', 'レ'];
const LETTERS = ['E', 'F', 'G', 'A', 'B', 'C', 'D'];
function pitchName(n) {
  if (n.rest) return '休符';
  const i = ((n.step % 7) + 7) % 7, oct = 4 + Math.floor((n.step - 5) / 7) + 1;
  const acc = effectiveAcc(n);
  const mark = acc === 'sharp' || acc === 'key-sharp' ? '♯' : acc === 'flat' ? '♭' : acc === 'natural' ? '♮' : '';
  return { ja: NAMES[i] + mark, en: LETTERS[i] + (mark === '♮' ? '' : mark) + oct };
}
const DUR_LABEL = { .0625: '64分', .09375: '付点64分', .125: '32分', .1875: '付点32分', .25: '16分', .5: '8分', .75: '付点8分', 1: '4分', 1.5: '付点4分', 2: '2分', 3: '付点2分', 4: '全', 6: '付点全' };
function prefixWidth(withTime) { return withTime ? 100 : 74; }
