//! cargo run --release --example bench — where the time goes, on two minutes of noise.
use kanade_core::{dsp::*, math::*};
use std::time::Instant;
fn main() {
    let n = 48000 * 125; let mut r = Random::new(3.0); let mut x = Pair::new(n); for i in 0..n { x.l[i] = (r.next() - 0.5) * 0.2; x.r[i] = (r.next() - 0.5) * 0.2; }
    let half = Half::new(); let t = |name: &str, s: Instant| println!("{:<12}{:>6} ms", name, s.elapsed().as_millis());
    let s = Instant::now(); let l = loudness(&x); t("loudness", s); let s = Instant::now(); let p = true_peak(&x, &half); t("true peak", s);
    let ir: Vec<f64> = (0..138000).map(|i| exp(-(i as f64) / 20000.0)).collect(); let s = Instant::now(); let y = convolve(&x, &ir, &ir); t("hall", s);
    let s = Instant::now(); let z = convolve(&x, &ir[..5280], &ir[..5280]); t("early", s);
    let s = Instant::now(); x.each(|v| filter(v, biquad(Kind::High, 90.0, 0.7, 0.0))); t("filter", s); let s = Instant::now(); compress(&mut x, -14.0, 1.6, 0.03, 0.25); t("compress", s); let s = Instant::now(); limit(&mut x, 0.05, &half); t("limit", s);
    let s = Instant::now(); x.each(|v| shape(v, &half, |a| tanh(a * 3.0))); t("shape", s);
    println!("{} {} {} {}", l.integrated, p, y.l[99], z.l[99]);
}
