fn main() {
    // Wrap the existing 32px PNG as a one-icon Windows resource.
    let png = include_bytes!("../app/kanade-32.png");
    let mut ico = vec![0, 0, 1, 0, 1, 0, 32, 32, 0, 0, 1, 0, 32, 0];
    ico.extend((png.len() as u32).to_le_bytes());
    ico.extend(22u32.to_le_bytes());
    ico.extend(png);
    std::fs::write("icon.ico", ico).unwrap();
    tauri_build::build()
}
