//! Filters, convolution, loudness and dynamics. Everything is stereo and f64
//! inside; stems are stored as f32.
use crate::math::*;
use std::f64::consts::PI;
pub const RATE: f64 = 48000.0;
#[derive(Clone, Copy)]
pub enum Kind { Low, High, Band, Peak, LowShelf, HighShelf }
pub fn biquad(kind: Kind, hz: f64, q: f64, gain: f64) -> [f64; 5] {
    let w = 2.0 * PI * hz.min(RATE * 0.49) / RATE;
    let (c, s) = (cos(w), sin(w));
    let al = s / 2.0 / q; let a = exp(gain / 40.0 * std::f64::consts::LN_10); let r = 2.0 * a.sqrt() * al;
    let (b0, b1, b2, a0, a1, a2) = match kind {
        Kind::Low => ((1.0 - c) / 2.0, 1.0 - c, (1.0 - c) / 2.0, 1.0 + al, -2.0 * c, 1.0 - al),
        Kind::High => ((1.0 + c) / 2.0, -1.0 - c, (1.0 + c) / 2.0, 1.0 + al, -2.0 * c, 1.0 - al),
        Kind::Band => (al, 0.0, -al, 1.0 + al, -2.0 * c, 1.0 - al),
        Kind::Peak => (1.0 + al * a, -2.0 * c, 1.0 - al * a, 1.0 + al / a, -2.0 * c, 1.0 - al / a),
        Kind::LowShelf => (a * ((a + 1.0) - (a - 1.0) * c + r), 2.0 * a * ((a - 1.0) - (a + 1.0) * c), a * ((a + 1.0) - (a - 1.0) * c - r), (a + 1.0) + (a - 1.0) * c + r, -2.0 * ((a - 1.0) + (a + 1.0) * c), (a + 1.0) + (a - 1.0) * c - r),
        Kind::HighShelf => (a * ((a + 1.0) + (a - 1.0) * c + r), -2.0 * a * ((a - 1.0) + (a + 1.0) * c), a * ((a + 1.0) + (a - 1.0) * c - r), (a + 1.0) - (a - 1.0) * c + r, 2.0 * ((a - 1.0) - (a + 1.0) * c), (a + 1.0) - (a - 1.0) * c - r),
    };
    [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0]
}
pub fn filter(x: &mut [f64], [b0, b1, b2, a1, a2]: [f64; 5]) {
    let (mut z1, mut z2) = (0.0f64, 0.0f64);
    for v in x.iter_mut() {
        let i = *v; let y = b0 * i + z1;
        z1 = b1 * i - a1 * y + z2; z2 = b2 * i - a2 * y;
        if z1.abs() < 1e-30 { z1 = 0.0; }
        *v = y;
    }
}
pub struct Pair { pub l: Vec<f64>, pub r: Vec<f64> }
impl Pair {
    pub fn new(n: usize) -> Self { Pair { l: vec![0.0; n], r: vec![0.0; n] } }
    /// The same work on both sides, at once where there are threads.
    #[cfg(not(target_arch = "wasm32"))]
    pub fn each(&mut self, f: impl Fn(&mut [f64]) + Sync) { let (l, r, f) = (&mut self.l, &mut self.r, &f); if l.len() < 100_000 { f(l); f(r); } else { std::thread::scope(|s| { s.spawn(move || f(l)); f(r); }); } }
    #[cfg(target_arch = "wasm32")]
    pub fn each(&mut self, f: impl Fn(&mut [f64]) + Sync) { f(&mut self.l); f(&mut self.r); }
    pub fn scale(&mut self, g: f64) { self.each(|x| for v in x { *v *= g }); }
}
/// Two real signals per transform, left in the real part and right in the
/// imaginary one. Silent blocks cost nothing.
pub fn convolve(x: &Pair, irl: &[f64], irr: &[f64]) -> Pair {
    let m = irl.len(); let n = x.l.len();
    let size = (m * 4).next_power_of_two().max(4096); let hop = size - m + 1;
    let fft = Fft::new(size);
    let spectrum = |ir: &[f64]| { let mut re = vec![0.0; size]; re[..ir.len()].copy_from_slice(ir); let mut im = vec![0.0; size]; fft.run(&mut re, &mut im, false); (re, im) };
    let (lr, li) = spectrum(irl); let (rr, ri) = spectrum(irr);
    let mut out = Pair::new(n);
    let block = |at: usize| -> Option<(Vec<f64>, Vec<f64>)> {
        let c = hop.min(n - at); let (l, r) = (&x.l[at..at + c], &x.r[at..at + c]);
        if !l.iter().chain(r).any(|v| v.abs() > 1e-9) { return None; }
        let (mut re, mut im, mut yr, mut yi) = (vec![0.0; size], vec![0.0; size], vec![0.0; size], vec![0.0; size]);
        re[..c].copy_from_slice(l); im[..c].copy_from_slice(r); fft.run(&mut re, &mut im, false);
        for k in 0..size {
            let j = (size - k) & (size - 1);
            let (ar, ai) = ((re[k] + re[j]) / 2.0, (im[k] - im[j]) / 2.0); let (br, bi) = ((im[k] + im[j]) / 2.0, (re[j] - re[k]) / 2.0);
            let (pr, pi) = (ar * lr[k] - ai * li[k], ar * li[k] + ai * lr[k]); let (qr, qi) = (br * rr[k] - bi * ri[k], br * ri[k] + bi * rr[k]);
            yr[k] = pr - qi; yi[k] = pi + qr;
        }
        fft.run(&mut yr, &mut yi, true); Some((yr, yi))
    };
    let starts: Vec<usize> = (0..n).step_by(hop).collect();
    for group in starts.chunks(8) {
        #[cfg(not(target_arch = "wasm32"))]
        let made: Vec<_> = std::thread::scope(|s| { let b = &block; let h: Vec<_> = group.iter().map(|at| s.spawn(move || b(*at))).collect(); h.into_iter().map(|j| j.join().unwrap()).collect() });
        #[cfg(target_arch = "wasm32")]
        let made: Vec<_> = group.iter().map(|at| block(*at)).collect();
        // Added in order, so the sums are the same however they were made.
        for (at, y) in group.iter().zip(made) { if let Some((yr, yi)) = y { for i in 0..size.min(n - at) { out.l[at + i] += yr[i]; out.r[at + i] += yi[i]; } } }
    }
    out
}
/// ITU-R BS.1770: K weighting, 400 ms blocks, absolute and relative gates.
pub struct Loud { pub integrated: f64, pub range: f64, pub momentary: Vec<f64> }
pub fn loudness(x: &Pair) -> Loud {
    // The standard's own coefficients, given for 48 kHz.
    let pre = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585];
    let rlb = [1.0, -2.0, 1.0, -1.99004745483398, 0.99007225036621];
    let k = |v: &[f64]| { let mut y = v.to_vec(); filter(&mut y, pre); filter(&mut y, rlb); y };
    let (l, r) = (k(&x.l), k(&x.r)); let hop = 4800;
    let e: Vec<f64> = l.chunks(hop).zip(r.chunks(hop)).map(|(a, b)| a.iter().chain(b).map(|v| v * v).sum::<f64>() / hop as f64).collect();
    let lufs = |p: f64| -0.691 + db(p.max(1e-12)) / 2.0;
    let window = |w: usize| -> Vec<f64> { if e.len() < w { return vec![e.iter().sum::<f64>() / e.len().max(1) as f64]; } (0..=e.len() - w).map(|i| e[i..i + w].iter().sum::<f64>() / w as f64).collect() };
    let m = window(4); let mean = |v: &[f64]| v.iter().sum::<f64>() / v.len().max(1) as f64;
    let loud: Vec<f64> = m.iter().copied().filter(|v| lufs(*v) > -70.0).collect();
    let gate = lufs(mean(&loud)) - 10.0;
    let kept: Vec<f64> = loud.into_iter().filter(|v| lufs(*v) > gate).collect();
    let mut s: Vec<f64> = window(30).into_iter().map(lufs).filter(|v| *v > -70.0).collect();
    s.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let range = if s.is_empty() { 0.0 } else { s[(s.len() as f64 * 0.95) as usize] - s[(s.len() as f64 * 0.1) as usize] };
    Loud { integrated: lufs(mean(&kept)), range, momentary: m.into_iter().map(lufs).collect() }
}
/// A windowed sinc with several cut-offs, so a take played faster never folds.
pub struct Sinc { tables: Vec<(f64, Vec<f64>)> }
pub const TAPS: usize = 32; const PHASES: usize = 512;
fn bessel(x: f64) -> f64 { let (mut s, mut t, mut k) = (1.0, 1.0, 1.0); while t > 1e-18 * s { t *= (x / 2.0 / k) * (x / 2.0 / k); s += t; k += 1.0; } s }
fn kernel(cut: f64) -> Vec<f64> {
    let mut t = vec![0.0; (PHASES + 1) * TAPS]; let beta = 9.0; let edge = bessel(beta);
    for p in 0..=PHASES {
        let mut sum = 0.0;
        for k in 0..TAPS {
            let x = k as f64 - (TAPS / 2) as f64 + 1.0 - p as f64 / PHASES as f64; let w = x / (TAPS / 2) as f64;
            let v = if w.abs() >= 1.0 { 0.0 } else { bessel(beta * (1.0 - w * w).sqrt()) / edge };
            let s = if x == 0.0 { cut } else { sin(PI * x * cut) / (PI * x) };
            t[p * TAPS + k] = s * v; sum += s * v;
        }
        for k in 0..TAPS { t[p * TAPS + k] /= sum; }
    }
    t
}
impl Sinc {
    pub fn new() -> Self { Sinc { tables: [1.0, 0.94, 0.88, 0.82, 0.76, 0.7, 0.62, 0.54, 0.46, 0.38, 0.3, 0.22, 0.14].iter().map(|c| (*c, kernel(*c))).collect() } }
    pub fn table(&self, step: f64) -> &[f64] { let want = (1.0 / step).min(1.0) + 1e-3; &self.tables.iter().find(|t| t.0 <= want).unwrap_or(self.tables.last().unwrap()).1 }
}
#[inline(always)]
pub fn weights(table: &[f64], f: f64, w: &mut [f64; TAPS]) {
    let p = f * PHASES as f64; let i = p as usize; let u = p - i as f64;
    let a = &table[i * TAPS..(i + 1) * TAPS]; let b = &table[(i + 1) * TAPS..(i + 2) * TAPS];
    for k in 0..TAPS { w[k] = a[k] + (b[k] - a[k]) * u; }
}
/// Twice the rate and back again, for anything that bends the wave. Every
/// second tap of a half-band filter is nothing, so only the others are kept.
pub struct Half { wide: Vec<f64>, short: Vec<f64> }
fn odd(m: usize, beta: f64) -> Vec<f64> {
    let edge = bessel(beta); let mid = (2 * m) as f64;
    let mut h: Vec<f64> = (0..2 * m).map(|i| { let x = 2.0 * i as f64 + 1.0 - mid; let w = x / mid; sin(PI * x / 2.0) / (PI * x / 2.0) * bessel(beta * (1.0 - w * w).sqrt()) / edge }).collect();
    let g: f64 = h.iter().sum(); for v in &mut h { *v /= g; } h
}
fn up(x: &[f64], h: &[f64]) -> Vec<f64> {
    let m = h.len() / 2; let mut p = vec![0.0; x.len() + 2 * m]; p[m - 1..m - 1 + x.len()].copy_from_slice(x); let mut y = Vec::with_capacity(x.len() * 2);
    for (i, v) in x.iter().enumerate() { y.push(*v); y.push(p[i..i + 2 * m].iter().zip(h).map(|(a, b)| a * b).sum()); }
    y
}
fn down(x: &[f64], h: &[f64]) -> Vec<f64> {
    let m = h.len() / 2; let n = x.len() / 2; let mut p = vec![0.0; n + 2 * m]; for i in 0..n { p[m + i] = x[2 * i + 1]; }
    (0..n).map(|i| 0.5 * (x[2 * i] + p[i..i + 2 * m].iter().zip(h).map(|(a, b)| a * b).sum::<f64>())).collect()
}
impl Half {
    pub fn new() -> Self { Half { wide: odd(16, 8.0), short: odd(6, 7.0) } }
    pub fn up4(&self, x: &[f64]) -> Vec<f64> { up(&up(x, &self.wide), &self.short) }
    /// Eight and sixteen times, for an amplifier turned up: its harmonics reach far.
    fn far(&self, x: &[f64], n: usize) -> Vec<f64> { let mut y = self.up4(x); for _ in 2..n { y = up(&y, &self.short); } y }
    fn near(&self, x: &[f64], n: usize) -> Vec<f64> { let mut y = x.to_vec(); for _ in 2..n { y = down(&y, &self.short); } self.down4(&y) }
    pub fn down4(&self, x: &[f64]) -> Vec<f64> { down(&down(x, &self.short), &self.wide) }
}
/// Work through a signal at four times its rate, in blocks that overlap enough
/// for the filters. `f` gets the first sample's index and four values for each.
fn quadruple(x: &[f64], half: &Half, above: f64, mut f: impl FnMut(usize, &[f64])) {
    const B: usize = 1 << 14; const E: usize = 96;
    for start in (0..x.len()).step_by(B) {
        let end = (start + B).min(x.len()); let a = start.saturating_sub(E); let b = (end + E).min(x.len());
        // Between two samples a wave rises at most a little above them.
        if x[a..b].iter().all(|v| v.abs() < above) { continue; }
        let up = half.up4(&x[a..b]); f(start, &up[(start - a) * 4..(end - a) * 4]);
    }
}
/// Bend a wave at 2^n times the rate, so what folds back stays inaudible.
pub fn shape(x: &mut [f64], half: &Half, f: impl Fn(f64) -> f64) { shape_at(x, half, 2, f) }
pub fn shape_at(x: &mut [f64], half: &Half, n: usize, f: impl Fn(f64) -> f64) {
    const B: usize = 1 << 14; const E: usize = 96; let src = x.to_vec(); let still = f(0.0) == 0.0;
    for start in (0..x.len()).step_by(B) {
        let end = (start + B).min(x.len()); let a = start.saturating_sub(E); let b = (end + E).min(x.len());
        if still && src[a..b].iter().all(|v| v.abs() < 1e-9) { x[start..end].fill(0.0); continue; }
        let bent: Vec<f64> = half.far(&src[a..b], n).into_iter().map(&f).collect();
        x[start..end].copy_from_slice(&half.near(&bent, n)[start - a..end - a]);
    }
}
pub fn compress(x: &mut Pair, threshold: f64, ratio: f64, attack: f64, release: f64) {
    let (a, r) = (exp(-1.0 / (attack * RATE)), exp(-1.0 / (release * RATE))); let knee = 6.0; let mut env = 0.0; let mut g = 1.0;
    for i in 0..x.l.len() {
        let v = x.l[i].abs().max(x.r[i].abs());
        env = if v > env { a * env + (1.0 - a) * v } else { r * env + (1.0 - r) * v };
        if i & 7 == 0 {
            let o = db(env) - threshold;
            let red = if o < -knee / 2.0 { 0.0 } else if o < knee / 2.0 { (o + knee / 2.0) * (o + knee / 2.0) / 2.0 / knee * (1.0 - 1.0 / ratio) } else { o * (1.0 - 1.0 / ratio) };
            g = if red == 0.0 { 1.0 } else { amp(-red) };
        }
        x.l[i] *= g; x.r[i] *= g;
    }
}
/// The highest point between the samples as well as on them.
pub fn true_peak(x: &Pair, half: &Half) -> f64 { let mut p = x.l.iter().chain(&x.r).fold(0.0f64, |m, v| m.max(v.abs())); let above = p * 0.6; for v in [&x.l, &x.r] { quadruple(v, half, above, |_, c| for s in c { p = p.max(s.abs()); }); } p }
pub fn limit(x: &mut Pair, ceiling: f64, half: &Half) {
    let n = x.l.len(); let look = (RATE * 0.004) as usize; let mut need = vec![1.0f64; n];
    for v in [&x.l, &x.r] { quadruple(v, half, ceiling * 0.6, |at, b| for (i, c) in b.chunks(4).enumerate() { let i = at + i; let p = c.iter().fold(0.0f64, |m, s| m.max(s.abs())); if p > ceiling { let g = ceiling / p; for j in i.saturating_sub(1)..(i + 2).min(n) { need[j] = need[j].min(g); } } }); }
    let mut gain = vec![1.0; n]; let mut dq: std::collections::VecDeque<usize> = Default::default();
    for i in (0..n).rev() {
        while dq.back().map_or(false, |b| need[*b] >= need[i]) { dq.pop_back(); }
        dq.push_back(i);
        while dq[0] > i + look { dq.pop_front(); }
        gain[i] = need[dq[0]];
    }
    let rel = 1.0 - exp(-1.0 / (RATE * 0.12)); let mut g = 1.0;
    for i in 0..n { g += (gain[i] - g) * if gain[i] < g { 0.03 } else { rel }; let h = g.min(need[i]); x.l[i] *= h; x.r[i] *= h; }
}
