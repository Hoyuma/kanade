use std::{
    io::Read,
    process::{Child, Command, Stdio},
};
use tauri::{WebviewUrl, WebviewWindowBuilder};

struct Server(Child);
impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Only open a server we started. Other processes on the loopback port
    // may have different vaults or be unrelated to Kanade.
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap();
    let mut command = Command::new("node");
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
    server.0.stdout.take().unwrap().read_exact(&mut ready)?;
    if ready != origin.as_bytes() {
        return Err("PC server did not start".into());
    }
    let url = origin.parse()?;
    tauri::Builder::default()
        .setup(move |app| {
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                .title("奏")
                .visible(std::env::var_os("KANADE_TEST_PORT").is_none())
                .inner_size(1320., 850.)
                .min_inner_size(390., 510.)
                .on_navigation(move |url| url.origin().ascii_serialization() == origin)
                .build()?;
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
