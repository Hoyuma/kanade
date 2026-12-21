"""Run after cargo build and npm run build. Only a temporary, hidden WebView2 profile."""
import os
import sqlite3
import subprocess
from pathlib import Path
import tempfile
import time

from playwright.sync_api import sync_playwright

exe = Path("desktop/target/debug/kanade-desktop.exe").resolve()
with tempfile.TemporaryDirectory(prefix="kanade-webview-") as tmp, sync_playwright() as pw:
    home = Path(tmp)
    profile = home/"webview"
    vault = home/"vault"
    env = dict(os.environ, KANADE_TEST_PORT="15182", KANADE_VAULT=str(vault),
               KANADE_DIST=str(Path(os.environ.get("KANADE_DIST", "dist")).resolve()),
               KANADE_CLOUD="", KANADE_BACKUP=str(home/"backup"),
               WEBVIEW2_USER_DATA_FOLDER=str(profile),
               WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=0 --remote-debugging-address=127.0.0.1")
    process = subprocess.Popen([exe], env=env, creationflags=subprocess.CREATE_NO_WINDOW)
    try:
        deadline = time.monotonic() + 20
        while time.monotonic() < deadline:
            assert process.poll() is None, "Tauri stopped at startup"
            dev = next(profile.rglob("DevToolsActivePort"), None)
            if dev and dev.stat().st_size:
                break
            time.sleep(.1)
        port = int(dev.read_text().splitlines()[0])
        browser = pw.chromium.connect_over_cdp("http://127.0.0.1:"+str(port))
        ctx = browser.contexts[0]
        p = ctx.pages[0] if ctx.pages else ctx.wait_for_event("page", timeout=8000)
        p.wait_for_url("http://127.0.0.1:15182/**", timeout=6000)
        p.set_default_timeout(8000)
        p.locator(".hit").first.wait_for()
        p.locator('[data-do="recent"]:visible').first.click()
        p.locator('[data-do="library"]').click()
        p.locator('[data-do="new"]').click()
        xml = p.evaluate("""async()=>{const {study,xml}=await import('/score.mjs');
            return xml({title:'Tauri',part:'vn',bass:false,bars:study()})}""")
        p.set_input_files('input[name="xml"]',dict(name="synthetic.musicxml",mimeType="application/xml",buffer=xml.encode()))
        p.click("#meta .prime")
        p.locator(".song").filter(has_text="Tauri").wait_for()
        p.locator('[data-do="select:1:1"]').first.click()
        p.keyboard.press("ArrowUp")
        p.click(".state")
        p.click("#editSave")
        p.locator("#editStatus").filter(has_text="PC 保存済み").wait_for()
        with sqlite3.connect(vault/"Editions"/"index.sqlite") as db:
            assert db.execute("SELECT count(*) FROM generations").fetchone()[0] >= 1
        db.close()
        assert next((home/"backup").glob("e-*/edited.musicxml")).is_file()
        print("Windows Tauri 2 + WebView2: XML import, note edit, PC SQLite + backup OK")
    finally:
        if process.poll() is None:
            # Terminate only this disposable process tree, including the loopback server.
            subprocess.run(["taskkill","/T","/F","/PID",str(process.pid)],stdout=subprocess.DEVNULL)
        process.wait(timeout=8)
        time.sleep(.5)
