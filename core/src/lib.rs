//! 奏の音の核. A finished plan of voices goes in, sound comes out. It knows
//! nothing of scores, instruments or files, and gives the same samples as a
//! Windows program and as WebAssembly.
pub mod dsp;
pub mod math;
use dsp::*;
use math::*;

pub enum Source { Pcm(Vec<i16>), Float(Vec<f32>) }
impl Source {
    fn frames(&self) -> usize { match self { Source::Pcm(d) => d.len() / 2, Source::Float(d) => d.len() / 2 } }
    #[inline(always)]
    fn at(&self, i: usize) -> f64 { match self { Source::Pcm(d) => d[i] as f64 / 32768.0, Source::Float(d) => d[i] as f64 } }
    #[inline(always)]
    fn read(&self, pos: f64, table: &[f64]) -> (f64, f64) {
        let i = pos as usize; let mut w = [0.0; TAPS]; weights(table, pos - i as f64, &mut w);
        let first = i as isize - (TAPS / 2) as isize + 1; let (mut l, mut r) = (0.0, 0.0);
        if first >= 0 && first as usize + TAPS <= self.frames() {
            let a = first as usize * 2;
            match self {
                Source::Pcm(d) => { let d = &d[a..a + 2 * TAPS]; for k in 0..TAPS { l += w[k] * d[2 * k] as f64; r += w[k] * d[2 * k + 1] as f64; } (l / 32768.0, r / 32768.0) }
                Source::Float(d) => { let d = &d[a..a + 2 * TAPS]; for k in 0..TAPS { l += w[k] * d[2 * k] as f64; r += w[k] * d[2 * k + 1] as f64; } (l, r) }
            }
        } else {
            for k in 0..TAPS { let j = first + k as isize; if j >= 0 && (j as usize) < self.frames() { l += w[k] * self.at(j as usize * 2); r += w[k] * self.at(j as usize * 2 + 1); } }
            (l, r)
        }
    }
}
/// Numbers in the order they were written.
struct Reader<'a> { d: &'a [f64], i: usize }
impl<'a> Reader<'a> {
    fn n(&mut self) -> f64 { let v = self.d.get(self.i).copied().unwrap_or(0.0); self.i += 1; v }
    fn u(&mut self) -> usize { self.n().max(0.0) as usize }
    fn many(&mut self, n: usize) -> &'a [f64] { let a = self.i.min(self.d.len()); let b = (a + n).min(self.d.len()); self.i += n; &self.d[a..b] }
}
fn along(c: &[f64], x: f64) -> f64 {
    if c.len() < 2 { return c.first().copied().unwrap_or(0.0); }
    let p = x.max(0.0).min(1.0) * (c.len() - 1) as f64; let k = (p as usize).min(c.len() - 2); c[k] + (c[k + 1] - c[k]) * (p - k as f64)
}
fn smooth(x: f64) -> f64 { let x = x.max(0.0).min(1.0); x * x * (3.0 - 2.0 * x) }
pub const VOICE: usize = 33;
/// One take: pitch by speed, loudness along its curve, a seamless loop.
fn play(v: &[f64], curve: &[f64], src: &Source, sinc: &Sinc, out: &mut Pair) {
    let (rate, l0, l1, start, skip, ratio, hold, release, rise, joined) = (v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9].max(1e-4), v[10] > 0.0);
    let (glide, glide_t, prev_hz, vib, vib_hz, vib_in, c0, c1, spread, seed) = (v[11], v[12].max(1e-3), v[13], v[14], v[15], v[16], v[17], v[18], v[19], v[20]);
    let (gain, range, moving, sel, f1, f2, from, dur, tone, damp, out_joined) = (v[21], v[22], v[23] > 0.0, v[24], v[25], v[26], v[27], v[28].max(1e-3), v[29], v[30], v[31] > 0.0);
    let frames = src.frames() as f64; let n = out.l.len(); let first = (start * RATE + 0.5) as usize; let total = ((hold + release) * RATE).ceil() as usize;
    let looped = moving && l0 >= 0.0 && l1 > l0 + 64.0; let span = l1 - l0; let cross = if looped { (rate * 0.2).min(span * 0.35).min(l0 - 2.0).max(1.0) } else { 0.0 };
    let base = rate / RATE * ratio; let mut rnd = Random::new(seed); let wob = rnd.next() * 6.28; let slow = 0.35 + rnd.next() * 0.4;
    let (pl, pr) = ((1.0 - spread).max(0.0).sqrt(), (1.0 + spread).max(0.0).sqrt());
    let mut pos = skip * rate;
    if joined && prev_hz > 20.0 && first + 480 < n {
        // The new take starts at the old pitch. Begin it where its wave lies on
        // the wave that is still sounding, so the seam has no notch.
        let bend = pow2(glide / 12.0); let t = sinc.table(base * bend); let period = rate * ratio * bend / prev_hz; let mut best = (f64::MIN, 0.0);
        for k in 0..32 {
            let o = period * k as f64 / 32.0; let mut s = 0.0;
            for j in (0..480).step_by(4) { let p = pos + o + j as f64 * base * bend; if p + 40.0 < frames { let (a, b) = src.read(p, t); s += (a + b) * (out.l[first + j] + out.r[first + j]); } }
            if s > best.0 { best = (s, o); }
        }
        pos += best.1;
    }
    let mut table = sinc.table(base); let (mut g, mut g_step, mut inc, mut inc_step, mut c) = (0.0, 0.0, base, 0.0, 1.0); let (mut zl, mut zr) = (0.0, 0.0);
    let level = |t: f64| -> (f64, f64) {
        let lev = along(curve, (start + t - from) / dur); let mut a = amp(gain - range * (1.0 - lev));
        if sel >= 0.0 { let w = smooth((lev - f1) / (f2 - f1)) * std::f64::consts::FRAC_PI_2; a *= if sel > 0.0 { cos(w) } else { sin(w) }; }
        if moving { a *= 1.0 + 0.05 * sin(wob + t * slow * 6.28); }
        if damp > 0.0 { a *= exp(-t / damp); }
        (a, lev)
    };
    let speed = |t: f64| -> f64 {
        let mut cents = c0 + if c1 != c0 { let far = (c1 - c0).abs(); ((t - 0.12).max(0.0) * 4.7).min(far) * (c1 - c0).signum() } else { 0.0 };
        if glide != 0.0 { cents += glide * 100.0 * (1.0 - smooth(t / glide_t)); }
        if moving { cents += 1.9 * sin(wob * 2.0 + t * slow * 4.1); }
        if vib != 0.0 { cents += vib * smooth((t - vib_in * 0.5) / vib_in.max(0.05)) * sin(wob + t * vib_hz * 6.283185307179586); }
        base * pow2(cents / 1200.0)
    };
    const STEP: usize = 64;
    for i in 0..total {
        let at = first + i; if at >= n { break; }
        if i % STEP == 0 {
            let t = i as f64 / RATE; let next = t + STEP as f64 / RATE; let (a, lev) = level(t); let (b, _) = level(next); g = a; g_step = (b - a) / STEP as f64;
            inc = speed(t); inc_step = (speed(next) - inc) / STEP as f64; table = sinc.table(inc.max(speed(next)));
            c = 1.0 - exp(-2.0 * std::f64::consts::PI * (2600.0 * pow2(lev * 4.6 + tone)).min(21000.0) / RATE);
        }
        if looped { while pos >= l1 { pos -= span; } }
        if pos >= frames - 2.0 { break; }
        let (mut a, mut b) = src.read(pos, table);
        if looped && pos > l1 - cross {
            let w = (pos - l1 + cross) / cross; let m = 1.0 - w; let (x, y) = src.read(pos - span, table); let k = 1.0 / (w * w + m * m + 1.2 * w * m).sqrt();
            a = (a * m + x * w) * k; b = (b * m + y * w) * k;
        }
        pos += inc; inc += inc_step; let mut e = g; g += g_step; let t = i as f64 / RATE;
        if t < rise { let s = sin(std::f64::consts::FRAC_PI_2 * t / rise); e *= s; }
        if t > hold { let z = (t - hold) / release; e *= if out_joined { cos(std::f64::consts::FRAC_PI_2 * z.min(1.0)).max(0.0) } else { (1.0 - z) * (1.0 - z) }; }
        zl += c * (a - zl); zr += c * (b - zr);
        out.l[at] += zl * e * pl; out.r[at] += zr * e * pr;
    }
}
/// Where one note hands over to the next, a notch between two takes is lifted
/// to the line from the level before to the level after. Never by more than 5 dB.
fn level_seam(x: &mut Pair, start: f64, rise: f64) {
    let hop = 480usize; let first = ((start - 0.06).max(0.0) * RATE) as usize; let steps = ((rise + 0.2) * RATE) as usize / hop; if first + (steps + 4) * hop >= x.l.len() { return; }
    let env: Vec<f64> = (0..steps).map(|k| { let a = first + k * hop; let b = a + 3 * hop; let s: f64 = x.l[a..b].iter().chain(&x.r[a..b]).map(|v| v * v).sum(); (s / (6 * hop) as f64).sqrt().max(1e-7) }).collect();
    let mean = |v: &[f64]| exp(v.iter().map(|e| ln(*e)).sum::<f64>() / v.len() as f64); let (a, z) = (mean(&env[..3]), mean(&env[steps - 4..])); if a < 1e-5 || z < 1e-5 { return; }
    let g: Vec<f64> = (0..steps).map(|k| { let t = k as f64 / (steps - 1) as f64; let want = exp(ln(a) * (1.0 - t) + ln(z) * t); let edge = (t * 6.0).min((1.0 - t) * 6.0).min(1.0); 1.0 + ((want / env[k]).max(1.0).min(1.78) - 1.0) * edge }).collect();
    let s: Vec<f64> = (0..steps).map(|k| (g[k.saturating_sub(1)] + 2.0 * g[k] + g[(k + 1).min(steps - 1)]) / 4.0).collect();
    for i in 0..(steps - 1) * hop { let k = i / hop; let f = (i % hop) as f64 / hop as f64; let v = s[k] + (s[k + 1] - s[k]) * f; let j = first + i + 3 * hop / 2; x.l[j] *= v; x.r[j] *= v; }
}
struct Amp { cut: f64, push: (f64, f64), stages: &'static [f64], lean: f64, tone: &'static [(f64, f64, f64)], cab: usize }
const AMPS: [Amp; 5] = [
    Amp { cut: 80.0, push: (2200.0, 2.0), stages: &[1.6], lean: 0.05, tone: &[(350.0, -2.0, 0.8)], cab: 0 },
    Amp { cut: 110.0, push: (900.0, 3.0), stages: &[9.0], lean: 0.12, tone: &[(450.0, -1.5, 0.8), (2200.0, 2.0, 0.8)], cab: 1 },
    Amp { cut: 170.0, push: (850.0, 6.0), stages: &[14.0, 5.0], lean: 0.1, tone: &[(480.0, -4.0, 0.7), (2600.0, 2.5, 0.9), (110.0, 2.5, 0.9)], cab: 1 },
    Amp { cut: 180.0, push: (1000.0, 5.0), stages: &[11.0, 4.0], lean: 0.08, tone: &[(700.0, 2.0, 0.8), (3000.0, 1.0, 0.8)], cab: 1 },
    Amp { cut: 32.0, push: (700.0, 2.0), stages: &[2.4], lean: 0.06, tone: &[(300.0, -2.0, 0.8), (90.0, 2.0, 0.8)], cab: 2 },
];
/// A loudspeaker in a box with a microphone near it: resonance, a scooped
/// middle, a steep fall above the cone's range and small echoes off the box.
fn cabinet(kind: usize) -> Vec<f64> {
    let mut h = vec![0.0; 2048]; h[0] = 1.0; let mut rnd = Random::new(97.0 + kind as f64);
    for k in 1..9 { let at = 12.0 + k as f64 * (9.0 + rnd.next() * 8.0); h[at as usize] += (rnd.next() - 0.5) * 0.5 / k as f64; }
    let set: &[(Kind, f64, f64, f64)] = match kind {
        0 => &[(Kind::High, 75.0, 0.8, 0.0), (Kind::Peak, 120.0, 1.2, 3.0), (Kind::Peak, 420.0, 0.8, -2.5), (Kind::Peak, 2800.0, 1.1, 4.0), (Kind::Low, 6200.0, 0.8, 0.0), (Kind::Low, 7800.0, 0.6, 0.0)],
        1 => &[(Kind::High, 78.0, 1.0, 0.0), (Kind::Peak, 115.0, 1.4, 4.0), (Kind::Peak, 400.0, 0.9, -3.0), (Kind::Peak, 1500.0, 2.0, -1.5), (Kind::Peak, 2700.0, 1.4, 5.0), (Kind::Low, 4900.0, 1.0, 0.0), (Kind::Low, 5600.0, 0.6, 0.0)],
        _ => &[(Kind::High, 38.0, 0.9, 0.0), (Kind::Peak, 85.0, 1.0, 3.0), (Kind::Peak, 500.0, 0.8, -3.0), (Kind::Peak, 1800.0, 1.0, 2.0), (Kind::Low, 4600.0, 0.8, 0.0)],
    };
    for (k, hz, q, g) in set { filter(&mut h, biquad(*k, *hz, *q, *g)); }
    for i in 1536..2048 { h[i] *= (2048 - i) as f64 / 512.0; }
    h
}
fn power(x: &[f64]) -> f64 { let (mut s, mut c) = (0.0, 0usize); for v in x.iter().step_by(5) { if v.abs() > 1e-5 { s += v * v; c += 1; } } (s / c.max(1) as f64).sqrt() }
fn amplify(x: &mut Pair, kind: usize, grit: f64, half: &Half) {
    let a = &AMPS[kind.min(4)]; let before = power(&x.l).max(power(&x.r)).max(1e-6);
    let dig = pow2(grit);
    x.each(|v| {
        filter(v, biquad(Kind::High, a.cut, 0.7, 0.0)); filter(v, biquad(Kind::Peak, a.push.0, 0.7, a.push.1));
        for g in a.stages {
            let (k, lean) = (g * dig, a.lean); let zero = tanh(lean); shape_at(v, half, if k > 10.0 { 4 } else if k > 3.0 { 3 } else { 2 }, |s| (tanh(s * k + lean) - zero) * 0.7);
            filter(v, biquad(Kind::High, 25.0, 0.7, 0.0));
            // As between the valves of a real one: what is left up there would
            // beat against its own mirror image in the next stage.
            if a.stages.len() > 1 { filter(v, biquad(Kind::Low, 9500.0, 0.54, 0.0)); filter(v, biquad(Kind::Low, 9500.0, 1.31, 0.0)); }
        }
        for (hz, g, q) in a.tone { filter(v, biquad(Kind::Peak, *hz, *q, *g)); }
    });
    let h = cabinet(a.cab); *x = convolve(x, &h, &h);
    let after = power(&x.l).max(power(&x.r)).max(1e-6); x.scale(before / after);
}
/// Heavy compression mixed under the untouched sound, and a warm bend on top.
fn glue(x: &mut Pair, para: f64, sat: f64, half: &Half) {
    if para > 0.0 { let mut y = Pair { l: x.l.clone(), r: x.r.clone() }; compress(&mut y, -34.0, 8.0, 0.004, 0.12); let g = para * power(&x.l).max(1e-6) / power(&y.l).max(1e-6); for i in 0..x.l.len() { x.l[i] += y.l[i] * g; x.r[i] += y.r[i] * g; } x.scale(1.0 / (1.0 + para * 0.6)); }
    if sat > 0.0 { let k = 1.0 + sat * 3.0; x.each(|v| shape(v, half, |s| tanh(s * k) / k * (1.0 + sat * 0.25))); }
}
/// First echoes of a hall, from where the chair stands.
fn early(pan: f64, depth: f64) -> (Vec<f64>, Vec<f64>) {
    let n = (RATE * 0.11) as usize; let mut out = (vec![0.0; n], vec![0.0; n]); let (x, y) = (pan * 7.0, 4.0 + depth * 11.0); let (w, d, h) = (12.0, 30.0, 15.0); let near = (x * x + y * y).sqrt();
    for (sx, sy, sz, g) in [(2.0 * w - x, y, 0.0, 0.5), (-2.0 * w - x, y, 0.0, 0.5), (x, y, 2.0 * h, 0.42), (x, 2.0 * d - y, 0.0, 0.4), (x, -(y + 16.0), 0.0, 0.36), (2.0 * w - x, y, 2.0 * h, 0.3), (-2.0 * w - x, y, 2.0 * h, 0.3), (2.0 * w - x, 2.0 * d - y, 0.0, 0.28), (-2.0 * w - x, 2.0 * d - y, 0.0, 0.28)] {
        for (ear, o) in [(-0.09, &mut out.0), (0.09, &mut out.1)] {
            let far = ((sx - ear) * (sx - ear) + sy * sy + sz * sz).sqrt(); let i = ((far - near) / 343.0 * RATE + 0.5) as isize;
            let side = 0.5 + 0.5 * ((if ear < 0.0 { -1.0 } else { 1.0 }) * sx / far * 1.3f64).max(-1.0).min(1.0);
            if i > 8 && (i as usize) < n - 4 { for (k, t) in [0.08, 0.2, 0.42, 0.6, 0.42, 0.2, 0.08].iter().enumerate() { o[i as usize + k - 3] += g * near / far * (0.35 + 0.65 * side) * t; } }
        }
    }
    out
}
fn hall(seconds: f64) -> (Vec<f64>, Vec<f64>) {
    let n = (RATE * seconds * 1.25) as usize; let pre = (RATE * 0.021) as usize;
    let make = |s: f64| { let mut out = vec![0.0; n];
        for (lo, hi, mul, g) in [(40.0, 250.0, 1.18, 1.0), (250.0, 1000.0, 1.05, 0.9), (1000.0, 3500.0, 0.86, 0.62), (3500.0, 9000.0, 0.5, 0.34)] {
            let mut r = Random::new(s * 97.0 + lo); let mut x: Vec<f64> = (0..n).map(|i| if i < pre { 0.0 } else { r.next() + r.next() - 1.0 }).collect();
            filter(&mut x, biquad(Kind::High, lo, 0.707, 0.0)); filter(&mut x, biquad(Kind::Low, hi, 0.707, 0.0));
            let (fall, rise) = (exp(-6.91 / (seconds * mul * RATE)), exp(-1.0 / RATE / 0.028)); let (mut e, mut a) = (1.0, 1.0);
            for i in pre..n { out[i] += x[i] * g * e * (1.0 - a); e *= fall; a *= rise; }
        }
        let e: f64 = out.iter().map(|v| v * v).sum(); let g = 1.0 / e.sqrt(); for v in &mut out { *v *= g; } out };
    (make(7.0), make(8.0))
}
const BANDS: [(f64, f64); 6] = [(25.0, 60.0), (60.0, 250.0), (250.0, 800.0), (800.0, 2500.0), (2500.0, 7000.0), (7000.0, 16000.0)];
/// Power per bar in six bands, from spaced spectra.
fn bands(x: &Pair, bars: &[f64]) -> Vec<Vec<f64>> {
    let n = 4096; let fft = Fft::new(n); let win: Vec<f64> = (0..n).map(|i| 0.5 - 0.5 * cos(2.0 * std::f64::consts::PI * i as f64 / n as f64)).collect(); let mut out = vec![vec![0.0; bars.len().max(1) - 1]; 6];
    for b in 0..bars.len().max(1) - 1 {
        let (s, e) = (bars[b].max(0.0) as usize, (bars[b + 1].max(0.0) as usize).min(x.l.len())); if e <= s { continue; }
        let count = ((e - s) / n).max(1).min(40);
        for c in 0..count {
            let at = s + if count > 1 { (e - s).saturating_sub(n) * c / (count - 1) } else { 0 };
            let mut re: Vec<f64> = (0..n).map(|i| if at + i < x.l.len() { (x.l[at + i] + x.r[at + i]) / 2.0 * win[i] } else { 0.0 }).collect(); if re.iter().all(|v| v.abs() < 1e-9) { continue; }
            let mut im = vec![0.0; n]; fft.run(&mut re, &mut im, false);
            for (k, (lo, hi)) in BANDS.iter().enumerate() { let mut q = 0.0; for i in (lo * n as f64 / RATE).ceil() as usize..(hi * n as f64 / RATE) as usize { q += re[i] * re[i] + im[i] * im[i]; } out[k][b] += q / count as f64 / (n * n) as f64 * 5.3; }
        }
    }
    out
}
fn json_bands(b: &[Vec<f64>]) -> String {
    let names = ["sub", "low", "lowMid", "mid", "high", "air"];
    format!("{{{}}}", names.iter().zip(b).map(|(n, v)| format!("\"{}\":[{}]", n, v.iter().map(|x| format!("{:.4e}", x)).collect::<Vec<_>>().join(","))).collect::<Vec<_>>().join(","))
}
pub struct Out { pub meta: String, pub sound: Pair }
/// One part: all its voices, then its strip, its chair and the first echoes.
pub fn stem<'a>(job: &[f64], source: impl Fn(usize) -> &'a Source, sinc: &Sinc) -> Out {
    let mut r = Reader { d: job, i: 0 }; let n = r.u(); let nb = r.u(); let bars = r.many(nb).to_vec(); let p = r.many(28).to_vec(); let nd = r.u(); let ducks = r.many(nd).to_vec(); let nv = r.u();
    let mut x = Pair::new(n); let half = Half::new();
    let mut seams: Vec<(f64, f64)> = Vec::new();
    for _ in 0..nv { let v = r.many(VOICE); let c = r.many(v[32] as usize); play(v, c, source(v[0] as usize), sinc, &mut x); if v[10] > 0.0 && seams.last().map_or(true, |s| (v[4] - s.0).abs() > 0.03) { seams.push((v[4], v[9])); } }
    for (start, rise) in seams { level_seam(&mut x, start, rise); }
    if p[24] >= 0.0 { amplify(&mut x, p[24] as usize, p[25], &half); }
    if p[5] > 0.0 { x.each(|v| filter(v, biquad(Kind::High, p[5], 0.707, 0.0))); }
    if p[6] != 0.0 { x.each(|v| filter(v, biquad(Kind::LowShelf, p[7], 0.7, p[6]))); }
    if p[8] != 0.0 { x.each(|v| filter(v, biquad(Kind::Peak, p[9], p[10], p[8]))); }
    if p[11] != 0.0 { x.each(|v| filter(v, biquad(Kind::HighShelf, p[12], 0.7, p[11]))); }
    if p[13] < 0.0 { compress(&mut x, p[13], p[14], 0.02, 0.18); }
    if p[15] > 0.0 { x.each(|v| filter(v, biquad(Kind::Low, p[15], 0.8, 0.0))); }
    if p[16] > 0.0 { let q = pow2(12.0 - 9.0 * p[16]); let every = 1 + (p[16] * 12.0) as usize; x.each(|v| { let mut h = 0.0; for i in 0..v.len() { if i % every == 0 { h = (v[i] * q).round() / q; } v[i] = h; } }); }
    if p[17] > 0.0 { let d = 1.0 + p[17]; let k = 2.0 * d.sqrt(); x.each(|v| shape(v, &half, |s| tanh(s * d * 2.0) / k)); }
    if p[18] > 0.0 { let d = (p[19] * RATE) as usize; let g = p[18] * p[20] * 2.0; for i in d..n { let (a, b) = (x.l[i - d], x.r[i - d]); x.l[i] += b * g; x.r[i] += a * g; } }
    if p[21] > 0.0 { let (cl, cr) = (x.l.clone(), x.r.clone()); let at = |v: &[f64], q: f64| if q < 0.0 { 0.0 } else { let i = q as usize; let f = q - i as f64; v[i] + (v.get(i + 1).copied().unwrap_or(0.0) - v[i]) * f }; let m = p[21];
        for i in 0..n { let t = i as f64 / RATE; let a = (0.012 + 0.0035 * sin(t * 4.1)) * RATE; let b = (0.015 + 0.0035 * sin(t * 3.3 + 2.0)) * RATE; x.l[i] = cl[i] * (1.0 - 0.4 * m) + at(&cr, i as f64 - a) * 0.7 * m; x.r[i] = cr[i] * (1.0 - 0.4 * m) + at(&cl, i as f64 - b) * 0.7 * m; } }
    if p[22] > 0.0 && !ducks.is_empty() { let mut k = 0; for i in 0..n { let t = i as f64 / RATE + 0.004; while k + 1 < ducks.len() && ducks[k + 1] <= t { k += 1; } if ducks[k] > t { continue; } let q = (t - ducks[k]) / p[23]; if q >= 1.0 { continue; } let dip = if q < 0.03 { q / 0.03 } else { 1.0 - exp(1.6 * ln((q - 0.03) / 0.97)) }; let g = 1.0 - p[22] * dip; x.l[i] *= g; x.r[i] *= g; } }
    glue(&mut x, p[26], p[27], &half);
    let (pan, depth, wet, width) = (p[1], p[2], p[3], p[4]); let g = amp(p[0] - depth * 2.5); let turn = (pan * 0.8 + 1.0) * std::f64::consts::FRAC_PI_4; let (gl, gr) = (cos(turn) * 1.4142135623730951 * g, sin(turn) * 1.4142135623730951 * g);
    for i in 0..n { let m = (x.l[i] + x.r[i]) / 2.0; let s = (x.l[i] - x.r[i]) / 2.0 * width; x.l[i] = (m + s) * gl; x.r[i] = (m - s) * gr; }
    if depth > 0.3 { x.each(|v| filter(v, biquad(Kind::Low, 17000.0 - depth * 7000.0, 0.707, 0.0))); }
    if wet > 0.0 { let (l, rr) = early(pan, depth); let e = convolve(&x, &l, &rr); for i in 0..n { x.l[i] += e.l[i] * 0.55 * wet; x.r[i] += e.r[i] * 0.55 * wet; } }
    let loud = loudness(&x); let b = bands(&x, &bars);
    let (mut lr, mut ll, mut rr) = (0.0, 0.0, 0.0); for i in (0..n).step_by(3) { lr += x.l[i] * x.r[i]; ll += x.l[i] * x.l[i]; rr += x.r[i] * x.r[i]; }
    let width = lr / (ll * rr).sqrt().max(1e-12);
    Out { meta: format!("\"send\":{},\"voices\":{},\"lufs\":{:.3},\"phase\":{:.3},\"bands\":{}", (0.2 + 0.34 * depth) * wet, nv, if loud.integrated.is_finite() { loud.integrated } else { -99.0 }, width, json_bands(&b)), sound: x }
}
/// Everything together: groups, the shared hall and the last touches.
pub struct Mixer { n: usize, bars: Vec<f64>, p: Vec<f64>, buses: Vec<Vec<f64>>, stems: Vec<(usize, f64, bool)>, sums: Vec<Option<(Pair, Pair)>>, next: usize }
impl Mixer {
    pub fn new(job: &[f64]) -> Self {
        let mut r = Reader { d: job, i: 0 }; let n = r.u(); let nb = r.u(); let bars = r.many(nb).to_vec(); let p = r.many(11).to_vec(); let k = r.u(); let buses: Vec<Vec<f64>> = (0..k).map(|_| r.many(8).to_vec()).collect(); let s = r.u();
        let stems = (0..s).map(|_| (r.u(), r.n(), r.n() > 0.0)).collect(); Mixer { n, bars, p, sums: (0..=k).map(|_| None).collect(), buses, stems, next: 0 }
    }
    pub fn add(&mut self, at: impl Fn(usize) -> (f64, f64), len: usize) {
        let (bus, send, mute) = self.stems[self.next]; self.next += 1; if mute { return; } let n = self.n;
        let (d, w) = self.sums[bus.min(self.buses.len())].get_or_insert_with(|| (Pair::new(n), Pair::new(n)));
        for i in 0..n.min(len) { let (l, r) = at(i); d.l[i] += l; d.r[i] += r; w.l[i] += l * send; w.r[i] += r * send; }
    }
    pub fn finish(mut self) -> Out {
        let n = self.n; let half = Half::new(); let p = &self.p; let (mut x, mut w) = self.sums[0].take().unwrap_or_else(|| (Pair::new(n), Pair::new(n)));
        for (i, b) in self.buses.iter().enumerate() {
            let Some((mut d, s)) = self.sums[i + 1].take() else { continue };
            if b[6] != 0.0 { d.each(|v| filter(v, biquad(Kind::LowShelf, 140.0, 0.7, b[6]))); } if b[7] != 0.0 { d.each(|v| filter(v, biquad(Kind::HighShelf, 6000.0, 0.7, b[7]))); }
            if b[1] < 0.0 { compress(&mut d, b[1], b[2], 0.012, 0.15); } glue(&mut d, b[3], b[4], &half); let g = amp(b[0]);
            for k in 0..n { x.l[k] += d.l[k] * g; x.r[k] += d.r[k] * g; w.l[k] += s.l[k] * g * b[5]; w.r[k] += s.r[k] * g * b[5]; }
        }
        w.each(|v| filter(v, biquad(Kind::High, 90.0, 0.707, 0.0))); let (hl, hr) = hall(p[0]); let tail = convolve(&w, &hl, &hr); let wet = p[1] * 0.8; for i in 0..n { x.l[i] += tail.l[i] * wet; x.r[i] += tail.r[i] * wet; } drop(tail); drop(w);
        x.each(|v| filter(v, biquad(Kind::High, 24.0, 0.707, 0.0))); if p[2] != 0.0 { x.each(|v| filter(v, biquad(Kind::LowShelf, 140.0, 0.7, p[2]))); } if p[3] != 0.0 { x.each(|v| filter(v, biquad(Kind::Peak, p[4], 0.8, p[3]))); } if p[5] != 0.0 { x.each(|v| filter(v, biquad(Kind::HighShelf, 6000.0, 0.7, p[5]))); }
        // An excerpt is given the gain of the whole piece, so it is as loud as there.
        let target = p[6]; let fixed = p[9]; let first = loudness(&x).integrated; let mut given = [0.0, 0.0];
        if first > -70.0 {
            given[0] = if fixed > -900.0 { fixed } else { target - first }; x.scale(amp(given[0])); compress(&mut x, -14.0, 1.6, 0.03, 0.25);
            given[1] = if p[10] > -900.0 { p[10] } else { target - loudness(&x).integrated }; x.scale(amp(given[1]));
            if p[8] > 0.0 { let d = 1.0 + p[8] * 0.6; let t = tanh(d); x.each(|v| shape(v, &half, |s| tanh(s * d) / t)); let g = if fixed > -900.0 { 0.0 } else { target - loudness(&x).integrated }; x.scale(amp(g)); }
            limit(&mut x, amp(p[7]), &half);
        }
        let loud = loudness(&x); let b = bands(&x, &self.bars); let peak = db(true_peak(&x, &half));
        let (mut lr, mut ll, mut rr) = (0.0, 0.0, 0.0); for i in 0..n { lr += x.l[i] * x.r[i]; ll += x.l[i] * x.l[i]; rr += x.r[i] * x.r[i]; }
        Out { meta: format!("\"integrated\":{:.2},\"range\":{:.2},\"peak\":{:.2},\"stereo\":{:.3},\"gain\":[{},{}],\"momentary\":[{}],\"bands\":{}", if loud.integrated.is_finite() { loud.integrated } else { -99.0 }, loud.range, peak, lr / (ll * rr).sqrt().max(1e-12), given[0], given[1], loud.momentary.iter().map(|v| format!("{:.1}", v.max(-99.0))).collect::<Vec<_>>().join(","), json_bands(&b)), sound: x }
    }
}
/// How a stem is kept: a short description, then left and right as 32 bits.
pub fn pack(o: &Out) -> Vec<u8> {
    let head = format!("{{{},\"length\":{}}}", o.meta, o.sound.l.len()); let pad = (4 - (4 + head.len()) % 4) % 4; let mut b = Vec::with_capacity(8 + head.len() + o.sound.l.len() * 8);
    b.extend((head.len() as u32).to_le_bytes()); b.extend(head.as_bytes()); b.extend(vec![0u8; pad]);
    for v in [&o.sound.l, &o.sound.r] { for s in v.iter() { b.extend((*s as f32).to_le_bytes()); } } b
}
/// Where the sound starts in a kept stem, and how many frames it has.
pub fn unpack(b: &[u8]) -> Option<(usize, usize)> { let h = u32::from_le_bytes(b.get(..4)?.try_into().ok()?) as usize; let at = 4 + h + (4 - (4 + h) % 4) % 4; Some((at, b.len().checked_sub(at)? / 8)) }

#[cfg(target_arch = "wasm32")]
mod web {
    use super::*;
    static mut SOURCES: Vec<Source> = Vec::new(); static mut RESULT: Vec<u8> = Vec::new(); static mut MIX: Option<Mixer> = None; static mut SINC: Option<Sinc> = None;
    #[no_mangle] pub extern "C" fn room(bytes: usize) -> *mut u8 { let v = vec![0f64; bytes / 8 + 1].into_boxed_slice(); Box::into_raw(v) as *mut u8 }
    unsafe fn taken(p: *mut u8, bytes: usize) -> Box<[f64]> { Box::from_raw(std::ptr::slice_from_raw_parts_mut(p as *mut f64, bytes / 8 + 1)) }
    #[no_mangle] #[allow(static_mut_refs)] pub unsafe extern "C" fn source(kind: usize, p: *mut u8, bytes: usize) { let b = taken(p, bytes); let q = b.as_ptr() as *const u8; SOURCES.push(if kind == 0 { Source::Pcm(std::slice::from_raw_parts(q as *const i16, bytes / 2).to_vec()) } else { Source::Float(std::slice::from_raw_parts(q as *const f32, bytes / 4).to_vec()) }); }
    #[no_mangle] #[allow(static_mut_refs)] pub unsafe extern "C" fn clear() { SOURCES.clear(); RESULT = Vec::new(); }
    #[no_mangle] #[allow(static_mut_refs)] pub unsafe extern "C" fn stem(p: *mut u8, bytes: usize) -> usize { let b = taken(p, bytes); let s = SINC.get_or_insert_with(Sinc::new); RESULT = pack(&super::stem(&b[..bytes / 8], |i| &SOURCES[i], s)); RESULT.len() }
    #[no_mangle] #[allow(static_mut_refs)] pub unsafe extern "C" fn result() -> *const u8 { RESULT.as_ptr() }
    #[no_mangle] #[allow(static_mut_refs)] pub unsafe extern "C" fn mix(p: *mut u8, bytes: usize) { let b = taken(p, bytes); MIX = Some(Mixer::new(&b[..bytes / 8])); }
    #[no_mangle] #[allow(static_mut_refs)] pub unsafe extern "C" fn add(p: *mut u8, bytes: usize) { let b = taken(p, bytes); let n = bytes / 8; let f = std::slice::from_raw_parts(b.as_ptr() as *const f32, n * 2); if let Some(m) = MIX.as_mut() { m.add(|i| (f[i] as f64, f[n + i] as f64), n); } }
    #[no_mangle] #[allow(static_mut_refs)] pub unsafe extern "C" fn finish() -> usize { RESULT = MIX.take().map(|m| pack(&m.finish())).unwrap_or_default(); RESULT.len() }
}
