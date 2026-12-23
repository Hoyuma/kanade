//! kanade-core <list>. The list names takes, stems to make and one mix:
//!   TAKE kind path offset bytes / STEM job out / MIX job out stem…
//! Fields are separated by tabs. Progress goes to stdout, one line per stem.
use kanade_core::{dsp::Sinc, pack, stem, unpack, Mixer, Source};
use std::{fs, io::{Read, Seek, SeekFrom, Write}, sync::{atomic::{AtomicUsize, Ordering}, Mutex}};
type Fail = Box<dyn std::error::Error + Send + Sync>;
fn numbers(path: &str) -> Result<Vec<f64>, Fail> { Ok(fs::read(path)?.chunks_exact(8).map(|c| f64::from_le_bytes(c.try_into().unwrap())).collect()) }
fn save(path: &str, bytes: &[u8]) -> Result<(), Fail> { let t = format!("{}.{}.part", path, std::process::id()); fs::write(&t, bytes)?; fs::rename(&t, path)?; Ok(()) }
fn take(f: &[&str]) -> Result<Source, Fail> {
    let mut file = fs::File::open(f[2])?; file.seek(SeekFrom::Start(f[3].parse()?))?; let mut b = vec![0; f[4].parse()?]; file.read_exact(&mut b)?;
    Ok(if f[1] == "0" { Source::Pcm(b.chunks_exact(2).map(|c| i16::from_le_bytes([c[0], c[1]])).collect()) } else { Source::Float(b.chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap())).collect()) })
}
fn run() -> Result<(), Fail> {
    let list = fs::read_to_string(std::env::args().nth(1).ok_or("list")?)?; let lines: Vec<Vec<&str>> = list.lines().map(|l| l.split('\t').collect()).collect();
    let of = |k: &str| -> Vec<&Vec<&str>> { lines.iter().filter(|l| l[0] == k).collect() }; let (takes, stems) = (of("TAKE"), of("STEM"));
    let threads = std::thread::available_parallelism().map_or(4, |n| n.get()).saturating_sub(4).clamp(1, 12); let failed: Mutex<Option<String>> = Mutex::new(None);
    let slots: Vec<Mutex<Option<Source>>> = takes.iter().map(|_| Mutex::new(None)).collect(); let next = AtomicUsize::new(0);
    std::thread::scope(|s| for _ in 0..threads { s.spawn(|| loop { let i = next.fetch_add(1, Ordering::Relaxed); if i >= takes.len() { break; } match take(takes[i]) { Ok(d) => *slots[i].lock().unwrap() = Some(d), Err(e) => *failed.lock().unwrap() = Some(format!("{} {}", takes[i][2], e)) } }); });
    if let Some(e) = failed.lock().unwrap().take() { return Err(e.into()); }
    let clock = std::time::Instant::now(); let trace = std::env::var_os("KANADE_TRACE").is_some(); let note = |w: &str| if trace { eprintln!("{} {}", w, clock.elapsed().as_millis()); };
    let sources: Vec<Source> = slots.into_iter().map(|m| m.into_inner().unwrap().unwrap()).collect(); let sinc = Sinc::new(); note("tables"); let next = AtomicUsize::new(0);
    std::thread::scope(|s| for _ in 0..threads { s.spawn(|| loop {
        let i = next.fetch_add(1, Ordering::Relaxed); if i >= stems.len() { break; }
        let r = numbers(stems[i][1]).and_then(|j| save(stems[i][2], &pack(&stem(&j, |k| &sources[k], &sinc))));
        if let Err(e) = r { *failed.lock().unwrap() = Some(e.to_string()); } let mut o = std::io::stdout().lock(); let _ = writeln!(o, "stem {}", i); let _ = o.flush();
    }); });
    if let Some(e) = failed.lock().unwrap().take() { return Err(e.into()); }
    drop(sources); note("stems");
    for m in of("MIX") {
        let mut mix = Mixer::new(&numbers(m[1])?);
        for p in &m[3..] { let b = fs::read(p)?; let (at, n) = unpack(&b).ok_or("stem")?; let v = |i: usize| f32::from_le_bytes(b[at + 4 * i..at + 4 * i + 4].try_into().unwrap()) as f64; mix.add(|i| (v(i), v(n + i)), n); }
        note("read"); let o = mix.finish(); note("mixed"); save(m[2], &pack(&o))?; note("saved"); println!("mix");
    }
    Ok(())
}
fn main() { if let Err(e) = run() { eprintln!("{}", e); std::process::exit(1); } }
