#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use std::{
    io::{BufRead, BufReader, Read, Write},
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

struct Server(Child);
impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// The composing tools ask for a start without a window by a file beside the
/// pieces (tools/quiet.mjs). It counts once, and only while it is fresh: a start
/// by the user must not be hidden because of an old one.
fn asked_quiet() -> bool {
    let home = std::env::var_os("KANADE_COMPOSE")
        .map(std::path::PathBuf::from)
        .or_else(|| {
            std::env::var_os("USERPROFILE")
                .map(|p| std::path::Path::new(&p).join("KanadeCompose"))
        });
    let Some(file) = home.map(|h| h.join("quiet-start")) else {
        return false;
    };
    let fresh = std::fs::metadata(&file)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.elapsed().ok())
        .is_some_and(|age| age.as_secs() < 30);
    std::fs::remove_file(&file).is_ok() && fresh
}

/// Another 奏 of this user has the port. Ask it to come to the front, which also
/// turns one without a window into an ordinary one.
fn show_other(port: u16) -> bool {
    let Ok(mut line) = std::net::TcpStream::connect(("127.0.0.1", port)) else {
        return false;
    };
    let _ = line.set_read_timeout(Some(std::time::Duration::from_secs(5)));
    let host = format!("127.0.0.1:{port}");
    let ask = format!(
        "POST /vault/show HTTP/1.1\r\nHost: {host}\r\nOrigin: http://{host}\r\nX-Kanade: 1\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{{}}"
    );
    let mut reply = String::new();
    line.write_all(ask.as_bytes()).is_ok()
        && line.read_to_string(&mut reply).is_ok()
        && reply.starts_with("HTTP/1.1 200")
}

fn port() -> Result<u16, std::num::ParseIntError> {
    std::env::var("KANADE_TEST_PORT")
        .unwrap_or_else(|_| "5179".into())
        .parse()
}

fn main() {
    let quiet = asked_quiet();
    if let Err(error) = start(quiet) {
        if quiet || port().is_ok_and(show_other) {
            return;
        }
        eprintln!("Kanade: {error}");
        #[cfg(windows)]
        if std::env::var_os("KANADE_TEST_PORT").is_none() {
            #[link(name = "user32")]
            extern "system" {
                fn MessageBoxW(
                    hwnd: isize,
                    text: *const u16,
                    caption: *const u16,
                    flags: u32,
                ) -> i32;
            }
            let title: Vec<_> = "奏".encode_utf16().chain([0]).collect();
            let message: Vec<_> = "奏を起動できません。別の奏が開いていれば終了してください。解消しない場合は、ポート 5179 の使用状況とインストール先を確認してください。".encode_utf16().chain([0]).collect();
            unsafe {
                MessageBoxW(0, message.as_ptr(), title.as_ptr(), 16);
            }
        }
        std::process::exit(1);
    }
}

fn start(quiet: bool) -> Result<(), Box<dyn std::error::Error>> {
    // Only open a server we started. Other processes on the loopback port
    // may have different vaults or be unrelated to Kanade.
    #[cfg(debug_assertions)]
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .to_owned();
    #[cfg(not(debug_assertions))]
    let root = std::env::current_exe()?
        .parent()
        .ok_or("missing app folder")?
        .join("runtime");
    #[cfg(debug_assertions)]
    let mut command = Command::new("node");
    #[cfg(not(debug_assertions))]
    let mut command = Command::new(root.join("node.exe"));
    #[cfg(not(debug_assertions))]
    command
        .env("KANADE_DIST", root.join("app"))
        .env_remove("NODE_OPTIONS")
        .env_remove("NODE_PATH")
        .env("KANADE_PACKAGED", "1");
    // Trust what Windows trusts, as the browsers do. A company network that
    // inspects traffic hands out its own certificate, known only to Windows.
    // Certificates are still checked. The setting reaches every child process.
    if std::env::var_os("NODE_USE_SYSTEM_CA").is_none() {
        command.env("NODE_USE_SYSTEM_CA", "1");
    }
    if quiet {
        command.env("KANADE_QUIET", "1");
    } else {
        command.env_remove("KANADE_QUIET");
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let mut server = Server(
        command
            .env("KANADE_DESKTOP", "1")
            .arg("tools/serve.mjs")
            .current_dir(root)
            // Keep the only writer in Child. Windows closes it on process
            // termination even if the Tauri exit callback never runs.
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()?,
    );
    let port = port()?;
    let origin = format!("http://127.0.0.1:{port}");
    let mut ready = vec![0u8; origin.len()];
    let mut reader = BufReader::new(server.0.stdout.take().unwrap());
    reader.read_exact(&mut ready)?;
    if ready != origin.as_bytes() {
        return Err("PC server did not start".into());
    }
    let busy = Arc::new(AtomicBool::new(false));
    let flag = busy.clone();
    let home: tauri::Url = origin.parse()?;
    let url = if quiet {
        home.join("quiet.html")?
    } else {
        home.clone()
    };
    tauri::Builder::default()
        .setup(move |app| {
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                .title("奏")
                .visible(!quiet && std::env::var_os("KANADE_TEST_PORT").is_none())
                .inner_size(1320., 850.)
                .min_inner_size(390., 510.)
                .on_navigation(move |url| url.origin().ascii_serialization() == origin)
                .build()?;
            window.on_window_event(move |event| {
                #[cfg(windows)]
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    if busy.load(Ordering::Acquire) {
                        #[link(name = "user32")]
                        extern "system" {fn MessageBoxW(hwnd:isize,text:*const u16,caption:*const u16,flags:u32)->i32;}
                        let title:Vec<_>="奏".encode_utf16().chain([0]).collect();
                        let message:Vec<_>="結が処理中です。終了すると処理が中断し、再試行が必要になります。終了しますか？".encode_utf16().chain([0]).collect();
                        if unsafe {MessageBoxW(0,message.as_ptr(),title.as_ptr(),0x134)} != 6 {api.prevent_close()}
                    }
                }
            });
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                // Without a window it is ours to end. Once the user has opened it, it is theirs.
                let mut ours = quiet;
                for line in reader.lines().map_while(Result::ok) {
                    match line.as_str() {
                        "processing" => flag.store(true, Ordering::Release),
                        "idle" => flag.store(false, Ordering::Release),
                        // An update is ready and its helper waits for us. The
                        // page has saved and the user was asked about work.
                        "closing" => handle.exit(0),
                        "quiet-done" if ours => handle.exit(0),
                        "show" => {
                            if let Some(window) = handle.get_webview_window("main") {
                                if ours {
                                    ours = false;
                                    let _ = window.navigate(home.clone());
                                }
                                let _ = window.show();
                                let _ = window.unminimize();
                                let _ = window.set_focus();
                            }
                        }
                        _ => {}
                    }
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())?
        .run(move |_, event| {
            // Tauri may terminate the process without unwinding main.
            if matches!(event, tauri::RunEvent::Exit) {
                let _ = server.0.kill();
                let _ = server.0.wait();
            }
        });
    Ok(())
}
