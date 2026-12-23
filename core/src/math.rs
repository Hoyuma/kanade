//! The same digits on every machine: no system maths library, no fused steps.
use std::f64::consts::{FRAC_PI_2, LN_2, PI};
const INV: [f64; 14] = [1.0, 0.5, 0.3333333333333333, 0.25, 0.2, 0.16666666666666666, 0.14285714285714285, 0.125, 0.1111111111111111, 0.1, 0.09090909090909091, 0.08333333333333333, 0.07692307692307693, 0.07142857142857142];
pub fn exp(x: f64) -> f64 {
    if x < -745.0 { return 0.0; }
    if x > 709.0 { return f64::INFINITY; }
    let k = (x / LN_2 + if x < 0.0 { -0.5 } else { 0.5 }) as i64;
    // ln 2 in two parts keeps the remainder exact.
    let r = (x - k as f64 * 6.931471803691238e-1) - k as f64 * 1.9082149292705877e-10;
    let mut s = 1.0;
    for i in (0..14).rev() { s = 1.0 + s * r * INV[i]; }
    let half = k / 2;
    s * f64::from_bits(((1023 + half) as u64) << 52) * f64::from_bits(((1023 + k - half) as u64) << 52)
}
pub fn ln(x: f64) -> f64 {
    if x <= 0.0 { return f64::NEG_INFINITY; }
    let bits = x.to_bits();
    let mut e = ((bits >> 52) & 0x7ff) as i64 - 1023;
    let mut m = f64::from_bits((bits & 0x000f_ffff_ffff_ffff) | (1023u64 << 52));
    if m > 1.4142135623730951 { m *= 0.5; e += 1; }
    let t = (m - 1.0) / (m + 1.0);
    let q = t * t;
    let mut s = 0.0;
    for i in (0..=11).rev() { s = s * q + 1.0 / (2 * i + 1) as f64; }
    2.0 * t * s + e as f64 * LN_2
}
const TURN: [(f64, f64); 9] = [(0.16666666666666666, 0.5), (0.05, 0.08333333333333333), (0.023809523809523808, 0.03333333333333333), (0.013888888888888888, 0.017857142857142856), (0.00909090909090909, 0.011111111111111112), (0.00641025641025641, 0.007575757575757576), (0.004761904761904762, 0.005494505494505495), (0.003676470588235294, 0.004166666666666667), (0.0029239766081871343, 0.0032679738562091504)];
pub fn sin(x: f64) -> f64 {
    let k = (x / FRAC_PI_2 + if x < 0.0 { -0.5 } else { 0.5 }) as i64;
    let r = (x - k as f64 * 1.5707963267341256) - k as f64 * 6.077100506506192e-11;
    let q = r * r;
    let (mut s, mut c) = (0.0, 0.0);
    for (a, b) in TURN.iter().rev() {
        s = (s + 1.0) * -q * a;
        c = (c + 1.0) * -q * b;
    }
    match k & 3 { 0 => r * (1.0 + s), 1 => 1.0 + c, 2 => -r * (1.0 + s), _ => -1.0 - c }
}
pub fn cos(x: f64) -> f64 { sin(x + FRAC_PI_2) }
pub fn tanh(x: f64) -> f64 {
    if x > 20.0 { return 1.0; }
    if x < -20.0 { return -1.0; }
    if x.abs() < 1e-5 { return x; }
    let e = exp(2.0 * x);
    (e - 1.0) / (e + 1.0)
}
pub fn pow2(x: f64) -> f64 { exp(x * LN_2) }
pub fn amp(db: f64) -> f64 { exp(db * 0.11512925464970228) }
pub fn db(a: f64) -> f64 { 8.685889638065035 * ln(a.max(1e-9)) }
pub struct Random(u32);
impl Random {
    pub fn new(seed: f64) -> Self { let s = seed as u32; Random(if s == 0 { 1 } else { s }) }
    pub fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x6D2B79F5);
        let mut t = (self.0 ^ (self.0 >> 15)).wrapping_mul(1 | self.0);
        t = t.wrapping_add((t ^ (t >> 7)).wrapping_mul(61 | t)) ^ t;
        (t ^ (t >> 14)) as f64 / 4294967296.0
    }
}
/// Radix-2 transform with its table, reused for every block of one size.
pub struct Fft { n: usize, tw: Vec<(f64, f64)> }
impl Fft {
    pub fn new(n: usize) -> Self { Fft { n, tw: (0..n / 2).map(|k| { let a = -2.0 * PI * k as f64 / n as f64; (cos(a), sin(a)) }).collect() } }
    pub fn run(&self, re: &mut [f64], im: &mut [f64], inverse: bool) {
        let n = self.n;
        let mut j = 0;
        for i in 1..n {
            let mut b = n >> 1;
            while j & b != 0 { j ^= b; b >>= 1; }
            j ^= b;
            if i < j { re.swap(i, j); im.swap(i, j); }
        }
        let mut len = 2;
        while len <= n {
            let h = len / 2; let step = n / len;
            for i in (0..n).step_by(len) {
                let (ra, rb) = re[i..i + len].split_at_mut(h);
                let (ia, ib) = im[i..i + len].split_at_mut(h);
                for k in 0..h {
                    let (c, s0) = self.tw[k * step]; let s = if inverse { -s0 } else { s0 };
                    let xr = rb[k] * c - ib[k] * s; let xi = rb[k] * s + ib[k] * c;
                    rb[k] = ra[k] - xr; ib[k] = ia[k] - xi; ra[k] += xr; ia[k] += xi;
                }
            }
            len <<= 1;
        }
        if inverse { let g = 1.0 / n as f64; for v in re.iter_mut() { *v *= g; } for v in im.iter_mut() { *v *= g; } }
    }
}
