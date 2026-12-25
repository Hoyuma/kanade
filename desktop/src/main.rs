#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use std::{
    io::{BufRead, BufReader, Read},
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
};
use tauri::{WebviewUrl, WebviewWindowBuilder};

struct Server(Child);
impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn main() {
    if let Err(error) = start() {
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

fn start() -> Result<(), Box<dyn std::error::Error>> {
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
    let port = std::env::var("KANADE_TEST_PORT")
        .unwrap_or_else(|_| "5179".into())
        .parse::<u16>()?;
    let origin = format!("http://127.0.0.1:{port}");
    let mut ready = vec![0u8; origin.len()];
    let mut reader = BufReader::new(server.0.stdout.take().unwrap());
    reader.read_exact(&mut ready)?;
    if ready != origin.as_bytes() {
        return Err("PC server did not start".into());
    }
    let busy = Arc::new(AtomicBool::new(false));
    let flag = busy.clone();
    let url = origin.parse()?;
    tauri::Builder::default()
        .setup(move |app| {
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                .title("奏")
                .visible(std::env::var_os("KANADE_TEST_PORT").is_none())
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
                for line in reader.lines().map_while(Result::ok) {
                    match line.as_str() {
                        "processing" => flag.store(true, Ordering::Release),
                        "idle" => flag.store(false, Ordering::Release),
                        // An update is ready and its helper waits for us. The
                        // page has saved and the user was asked about work.
                        "closing" => handle.exit(0),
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
