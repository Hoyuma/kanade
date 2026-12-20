// K00 の架空のパート譜。表示専用の図形で、製品の楽譜モデルとは独立。
const phrases = [
  [1, 3, 5, 7], [8, 7, 6, 5, 4, 3], [2, 4, 6, 5, 4], [3, 2, 1],
  [5, 7, 8, 9, 8, 7], [6, 5, 4, 2], [3, 5, 7, 6, 5], [4, 3, 2],
  [1, 2, 3, 5, 6], [7, 6, 5, 4, 3, 2], [1, 3, 2, 4], [5, 6, 7],
  [8, 7, 6, 4], [3, 2, 1, 2, 3], [4, 5, 6, 5, 4, 3], [2, 1, 0]
];
const tones = bar => phrases[(bar - 1) % 16];
const letter = bar => 'ABCD'[Math.floor((bar - 1) / 16)];
const stroke = (d, w = 1.3, color = 'currentColor') =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const label = (x, y, t, size = 20, extra = '') =>
  `<text x="${x}" y="${y}" font-size="${size}" ${extra}>${t}</text>`;
const clef = `<g transform="translate(10 28)">
  <path d="M19 86C-8 76 5 57 20 41C33 27 34 14 29 8C18 13 19 32 22 44L33 100C37 121 12 122 11 108C10 98 23 98 23 107Q23 114 15 112C20 119 33 116 31 101L19 43Q11 12 29 0C48 25 25 42 16 54C3 71 11 84 23 86C47 89 43 58 27 61C16 62 16 75 24 78Q9 75 16 61C25 45 49 55 44 74Q39 92 19 86Z"/>
</g>`;

// The same drawing is used for a page, a reading strip and the comparison.
function systemArt(first, count, opts = {}) {
  const { compare, edited, plain, margin, showInk, current, note, changes, lines } = opts;
  const w = 66 + 220 * count, pad = compare ? -5 : margin ? 23 : 0;
  let music = clef, tint = '', targets = '', ink = '';
  for (let i = 0; i <= count; i++) music += stroke(`M${i ? 64 + i * 220 : 2} 58v48`, 1.45);
  for (let i = 0; i < 5; i++) music += stroke(`M2 ${58 + i * 12}H${w - 2}`, 1.13);
  for (let i = 0; i < count; i++) {
    const bar = first + i, x = 64 + i * 220, active = current === bar;
    const group = (bar - 1) % 16;
    if (!plain && active && !compare) {
      tint += `<rect x="${x}" y="15" width="220" height="134" rx="9" fill="#eeebff"/>
        <rect x="${x}" y="15" width="4" height="134" rx="2" fill="#6b57c7"/>`;
    }
    if (!plain || i === 0) {
      music += label(x + 9, 40, bar, 19,
        `font-family="Segoe UI,sans-serif" font-weight="600" fill="${active && !plain ? '#5641b4' : '#74747d'}"`);
    }
    const vals = tones(bar);
    const beam = vals.length >= 5;
    const offsets = beam ? (vals.length === 5 ? [36,63,100,149,195] : [36,63,100,127,161,201])
                         : (vals.length === 3 ? [36,94,150] : [36,89,143,196]);
    if (!plain && !compare && !opts.notation) {
      targets += `<rect data-act="bar:${bar}" aria-label="第${bar}小節" role="button" tabindex="0"
        x="${x}" y="8" width="220" height="148" fill="transparent"/>`;
    }
    vals.forEach((pitch, j) => {
      const id = bar + '-' + j, change = edited && changes[id];
      const sharp = change ? change.sharp : group === 0 && j === 0 && !(edited && bar === 17);
      const level = pitch + (change?.delta || 0);
      const nx = x + offsets[j], ny = 106 - 6 * level;
      const pair = beam && (j < 2 || (vals.length === 6 && j < 4));
      const down = (pair ? vals[j - j % 2] : level) >= 4;
      const sign = down ? -1 : 1, tx = nx + 6.6 * sign;
      const end = ny - 39 * sign;
      const selected = (compare || opts.notation) && active && j === note;
      if (selected) {
        tint += `<rect x="${nx - 26}" y="32" width="49" height="99" rx="8" fill="${edited ? '#e7e2ff' : '#ffebd8'}"/>`;
        music += `<g fill="${edited ? '#593dc0' : '#ac5021'}" color="${edited ? '#593dc0' : '#ac5021'}">`;
      }
      if (change?.rest) {
        music += stroke(`M${nx - 4} 61l9 13 -10 12 10 9q-18 -6 -5 9`, 4);
      } else {
        if (sharp || change?.flat || change?.natural) music += label(nx - 26, ny + 10, sharp?'♯':change.flat?'♭':'♮', 31);
        if (change?.accent || change?.tenuto) music += label(nx-6,ny+sign*15+5,change.accent?'&gt;':'−',21);
        if (change?.bow) music += stroke(`M${nx-5} 20l5 15 5 -15`,2.4);
        if (change?.dynamic) music += label(nx-7,139,change.dynamic,23,'font-style="italic" font-weight="bold"');
        if (level < -1 || level > 9) music += stroke(`M${nx-11} ${level < 0 ? 118 : 46}h22`, 1.7);
        music += `<ellipse cx="${nx}" cy="${ny}" rx="7.6" ry="5.1" transform="rotate(-22 ${nx} ${ny})" stroke="currentColor" stroke-width="1.7" ${vals.length === 3 && j === 2 ? 'fill="white"' : ''}/>`;
        music += stroke(`M${tx} ${ny}V${end}`, 1.8);
        if (pair && j % 2 === 0) music += stroke(`M${tx} ${end}l27 ${6 * (pitch - vals[j+1])}`, 5);
        if (change?.short) {
          music += stroke(`M${tx} ${end}q${16*sign} ${13*sign} ${8*sign} ${21*sign}`, 3);
          music += stroke(`M${nx+17} 76q6 5 11 -1l-7 21`, 2.4);
          music += `<circle cx="${nx+18}" cy="75" r="3"/>`;
        }
        if (change?.dot || (group === 5 && j < 3)) music += `<circle cx="${nx}" cy="${ny+sign*12}" r="2.6"/>`;
      }
      if (selected) music += '</g>';
      if (opts.notation || (compare && edited && active)) {
        // Split at the midpoints so adjacent eighth notes never steal each other's taps.
        const left = j ? (offsets[j-1]+offsets[j])/2 : 0;
        const right = j+1 < offsets.length ? (offsets[j]+offsets[j+1])/2 : 220;
        targets += `<rect data-act="${opts.notation?`pick:${bar}-${j}`:`note:${j}`}" role="button" aria-label="第${bar}小節 ${j+1}音目" tabindex="0"
          x="${x+left}" y="25" width="${right-left}" height="114" fill="transparent"/>`;
      }
    });
    if (group % 4 === 0) {
      if (!edited || !changes[bar+"-0"]?.dynamic) music += label(x + 29, 139, ['mp','f','p','mf'][group / 4], 27, 'font-style="italic" font-weight="bold"');
      music += `<path d="M${x+54} 43q72 -44 146 -7q-74 -30 -146 7"/>`;
    } else if (group % 4 === 1) {
      music += stroke(`M${x+195} 122l-156 9 156 9`, 1.6);
    } else if (group % 4 === 2) {
      music += stroke(`M${x+42} 122l150 9 -150 9`, 1.6);
      music += stroke(`M${x+140} 29l6 16 6 -16`, 2.5);
    } else {
      music += label(x + 108, 138, group === 15 ? 'rit.' : 'dolce', 22, 'font-style="italic"');
    }
    if (bar === 17 && !opts.imported && showInk && !edited) {
      ink += stroke(`M${x+49} 78c-27 -15 -55 10 -39 32s59 4 48 -21q-5 -12 -19 -14`, 3, '#df584b');
      ink += stroke(`M${x+179} 11q10 -9 12 -4t-9 10q15 -8 11 2t-15 6`, 2.8, '#df584b');
    }
    if (showInk && !edited) for (const line of lines.filter(l => l.bar === bar)) {
      ink += `<g transform="translate(${x} 0)">${stroke(line.path, 3, '#df584b')}</g>`;
    }
  }
  return `<svg class="system" data-first="${first}" viewBox="0 ${-pad} ${w} ${164+2*pad}" fill="currentColor" aria-label="第${first}〜${first+count-1}小節">
    ${tint + music}<g pointer-events="none" class="ink">${ink}</g>${targets}</svg>`;
}
