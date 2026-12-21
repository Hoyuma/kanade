"""Run after cargo build and npm run build. Only a temporary, hidden WebView2 profile."""
import ctypes
from ctypes import wintypes
import socket
import os
import sqlite3
import subprocess
from pathlib import Path
import tempfile
import time

from playwright.sync_api import sync_playwright

def wait_stopped():
    deadline=time.monotonic()+8
    while True:
        with socket.socket() as sock:
            try:
                sock.bind(("127.0.0.1",15182))
                return
            except OSError:
                if time.monotonic()>=deadline:
                    raise AssertionError("The desktop Node server still owns its test port")
        time.sleep(.1)


def wait_ready(process):
    deadline=time.monotonic()+20
    while time.monotonic()<deadline:
        assert process.poll() is None, "Tauri stopped at startup"
        with socket.socket() as sock:
            sock.settimeout(.3)
            if sock.connect_ex(("127.0.0.1",15182))==0:
                return
        time.sleep(.1)
    raise AssertionError("Desktop server did not start")


def close_window(process):
    user=ctypes.WinDLL("user32",use_last_error=True)
    found=[]
    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def collect(hwnd, _):
        pid=wintypes.DWORD()
        user.GetWindowThreadProcessId(wintypes.HWND(hwnd),ctypes.byref(pid))
        if pid.value==process.pid:
            title=ctypes.create_unicode_buffer(256)
            user.GetWindowTextW(wintypes.HWND(hwnd),title,len(title))
            if title.value=="奏":
                found.append(hwnd)
        return True
    user.EnumWindows(collect,0)
    assert len(found)==1, found
    assert user.PostMessageW(wintypes.HWND(found[0]),0x0010,0,0)
    assert process.wait(timeout=12)==0
    wait_stopped()


exe = Path(os.environ.get("KANADE_TEST_EXE","desktop/target/debug/kanade-desktop.exe")).resolve()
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
        p.click('[data-do="pcSettings"]')
        p.locator('#pcVault').filter(has_text='件を確認').wait_for()
        assert len(p.inner_text('#pcId')) == 64
        assert p.is_disabled('#pcListen')
        p.click('[data-do="close"]')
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
        close_window(process)
        process = subprocess.Popen([exe], env=env, creationflags=subprocess.CREATE_NO_WINDOW)
        wait_ready(process)
        # Terminate the GUI alone, bypassing Drop and the Tauri exit event.
        process.kill()
        process.wait(timeout=8)
        wait_stopped()
        process = subprocess.Popen([exe], env=env, creationflags=subprocess.CREATE_NO_WINDOW)
        wait_ready(process)
        time.sleep(1)
        close_window(process)
        print("Windows Tauri 2 + WebView2: edit, SQLite, backup, close, forced termination, same-port restarts OK")
    finally:
        if process.poll() is None:
            # Terminate only this disposable process tree, including the loopback server.
            subprocess.run(["taskkill","/T","/F","/PID",str(process.pid)],stdout=subprocess.DEVNULL)
        process.wait(timeout=8)
        time.sleep(.5)
