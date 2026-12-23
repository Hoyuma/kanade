"""Run after cargo build and npm run build. Only a temporary, hidden WebView2 profile."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
import ctypes
from xml.etree import ElementTree as ET

class Cloud(BaseHTTPRequestHandler):
    polls = 0

    def log_message(self, *args):
        pass

    def do_POST(self):
        self.rfile.read(int(self.headers.get('Content-Length', 0)))
        if self.path == '/api/config':
            response = b'{"apiKey":"synthetic"}'
        elif self.path == '/api/who':
            response = b'{"uid":"fixture","id":"registered-PC","admin":true,"role":"pc","allowed":true}'
        elif self.path == '/api/devices':
            response = b'{"users":[],"rows":[{"id":"other","uid":"fixture","kind":"mobile","approved":0}]}'
        elif self.path == '/api/joblist' and self.headers.get('authorization') == 'Bearer fixture':
            if self.headers.get('x-kanade-receiving') == '1':
                Cloud.polls += 1
            response = b'[]'
        else:
            return self.send_error(400)
        self.send_response(200)
        self.end_headers()
        self.wfile.write(response)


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
    cloud = ThreadingHTTPServer(('127.0.0.1',0),Cloud)
    Thread(target=cloud.serve_forever,daemon=True).start()
    home = Path(tmp)
    profile = home/"webview"
    vault = home/"vault"
    env = dict(os.environ, KANADE_TEST_PORT="15182", KANADE_VAULT=str(vault),
               KANADE_DIST=str(Path(os.environ.get("KANADE_DIST", "dist")).resolve()),
               KANADE_CLOUD="http://127.0.0.1:"+str(cloud.server_port), KANADE_BACKUP=str(home/"backup"),
               WEBVIEW2_USER_DATA_FOLDER=str(profile),
               WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--mute-audio --remote-debugging-port=0 --remote-debugging-address=127.0.0.1")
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
        p.locator('[data-do="preferences"]:visible').first.click()
        p.click('[data-do="syncList"]')
        p.click('[data-do="pcSettings"]')
        p.locator('#pcVault').filter(has_text='件を確認').wait_for()
        assert len(p.inner_text('#pcId')) == 64
        assert p.is_disabled('#pcListen')
        def auth(route):
            if route.request.method == "OPTIONS":
                return route.fulfill(status=204,headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"content-type","Access-Control-Allow-Methods":"POST"})
            return route.fulfill(json={"idToken":"fixture","refreshToken":"test-refresh","id_token":"fixture","refresh_token":"test-refresh"},headers={"Access-Control-Allow-Origin":"*"})
        p.route("https://identitytoolkit.googleapis.com/**",auth)
        p.route("https://securetoken.googleapis.com/**",auth)
        p.click('#access summary')
        p.fill('#email','fixture@example.org')
        p.fill('#password','test')
        p.check('#rememberPC')
        with p.expect_response(lambda r:r.url.endswith("/api/joblisten") and r.ok):
            p.click('#login')
        assert Cloud.polls == 1
        with p.expect_response(lambda r:r.url.endswith("/api/joblisten") and r.ok):
            p.reload()
        assert Cloud.polls == 2
        p.locator('[data-do="preferences"]:visible').first.click()
        p.click('[data-do="syncList"]')
        p.click('[data-do="pcSettings"]')
        p.locator('#pcListen').filter(has_text='受信を停止').wait_for()
        p.click('#manageDevices')
        p.locator('#directory').filter(has_text='照合して承認').wait_for()
        assert 'registered-PC' in p.inner_text('#directory')
        p.click('[data-do="close"]')
        p.locator('[data-do="preferences"]:visible').first.click()
        p.click('[data-do="syncList"]')
        p.click('[data-do="pcSettings"]')
        p.click('#logout')
        p.locator('#access summary').wait_for()
        assert p.locator('#manageDevices').count()==0
        assert p.evaluate("""async()=>{const {openLibrary}=await import('/storage.mjs');
            const {load}=await import('/remember.mjs');const db=await openLibrary();
            const r=await load(db);db.close();return !r}""")
        p.click('[data-do="close"]')
        p.locator('[data-do="recent"]:visible').first.click()
        p.locator('[data-do="library"]').click()
        p.locator('[data-do="new"]').click()
        xml = p.evaluate("""async()=>{const {study,xml}=await import('/score.mjs');
            const {createScore}=await import('/document.mjs');
            const score=createScore({title:'Tauri',genre:'',concert:'',part:'vn',bass:false,bars:study()});
            score.measures[2].repeatStart=true;
            score.measures[3].repeatEnd=8;
            return xml(score)}""")
        p.set_input_files('input[name="xml"]',dict(name="synthetic.musicxml",mimeType="application/xml",buffer=xml.encode()))
        p.click("#meta .prime")
        p.locator(".song").filter(has_text="Tauri").wait_for()
        p.locator('[data-do="route"]:visible').first.click()
        repeated = p.locator('.visit').filter(has_text="反復 × 8")
        repeated.get_by_label("開始小節").fill("4")
        repeated.get_by_label("開始回").fill("6")
        p.evaluate("""() => {
            const observer = new MutationObserver(() => {
                const marker = document.querySelector('.sounding[data-play]');
                if (!marker) return;
                observer.disconnect();
                window.firstHeard = [marker.dataset.play, document.querySelector('.route-now').textContent];
            });
            observer.observe(document.body, {subtree:true, attributes:true, attributeFilter:['class']});
        }""")
        repeated.locator("button").click()
        p.locator(".sounding").first.wait_for(state="attached")
        assert p.evaluate("window.firstHeard") == ["3-0", "第4小節 6/8回 → 3"], p.evaluate("window.firstHeard")
        p.locator(".play:visible").first.click()
        p.locator('.route-panel [data-do="route"]').click()
        p.locator('[data-do="select:1:1"]').first.click()
        p.keyboard.press("ArrowUp")
        p.locator('[data-do="preferences"]:visible').first.click()
        p.click('[data-do="syncList"]')
        p.click('.sync-row.current [data-do^="sync:"]')
        p.click("#editSave")
        p.locator("#editStatus").filter(has_text="PC 保存済み").wait_for()
        with sqlite3.connect(vault/"Editions"/"index.sqlite") as db:
            latest = db.execute("SELECT id FROM generations WHERE local=1 ORDER BY rowid DESC LIMIT 1").fetchone()
            assert latest
        db.close()
        saved = home/"backup"/latest[0]/"edited.musicxml"
        measures = ET.parse(saved).findall("part/measure")
        assert len(measures) == 8
        pitch = measures[1].findall("note")[1].find("pitch")
        assert [pitch.findtext(k) for k in ("step", "alter", "octave")] == ["D", "1", "5"]
        assert measures[2].find("barline/repeat[@direction='forward']") is not None
        assert measures[3].find("barline/repeat[@direction='backward']").get("times") == "8"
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
        print("Windows Tauri 2 + WebView2: play 6/8, edit, SQLite, backup, close, forced termination, same-port restarts OK")
    finally:
        cloud.shutdown(); cloud.server_close()
        if process.poll() is None:
            # Terminate only this disposable process tree, including the loopback server.
            process.kill()
        process.wait(timeout=8)
        time.sleep(.5)
