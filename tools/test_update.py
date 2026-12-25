"""One-press update in the real window: download, check, save, close, set up, open again.

Needs `npm run package:windows` and a release build of desktop/ (KANADE_TEST_EXE).
Works on a disposable copy. GitHub and the setup program are stand-ins, so the
installed Kanade, its registry entries and its vault are never touched. The real
setup is checked by tools/check-installer.ps1 on a disposable machine only.
"""
import json
import os
import shutil
import socket
import subprocess
import tempfile
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

PORT = "15182"
URL = "http://127.0.0.1:" + PORT
SCREENS = os.environ.get("KANADE_UPDATE_SCREENS")
exe = Path(os.environ.get("KANADE_TEST_EXE", "desktop/target/release/kanade-desktop.exe")).resolve()
runtime = Path("desktop/runtime").resolve()
current = json.loads((runtime/"package.json").read_text("utf8"))["version"]
new = "999.0.0"

# Stands in for GitHub in the server, and for the setup program: a copy of
# node.exe under the setup's name runs this file first and never goes further.
FAKE = r"""
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const mode=()=>fs.readFileSync(process.env.FAKE_MODE,'utf8');
if(/-setup\.exe$/.test(process.execPath)){
 const root=process.argv.slice(1).join(' ').split('/D=')[1]??process.env.FAKE_ROOT,run=path.join(root,'runtime');
 fs.writeFileSync(process.env.FAKE_MODE+'.args',JSON.stringify(process.argv.slice(1)));
 const node=path.join(run,'node.exe'),pack=path.join(run,'package.json'),page=path.join(run,'app','index.html');
 const old=node+'.'+Date.now()+'.kanade-old';fs.renameSync(node,old);fs.copyFileSync(old,node);
 const text=fs.readFileSync(pack,'utf8').replace(process.env.FAKE_FROM,process.env.FAKE_NEW);fs.writeFileSync(pack,text);
 if(mode()==='setup'){fs.unlinkSync(page);process.exit(2)}
 fs.writeFileSync(page,fs.readFileSync(page,'utf8').replace(process.env.FAKE_FROM,process.env.FAKE_NEW));
 const list=JSON.parse(fs.readFileSync(path.join(run,'files.json')));
 for(const n of ['package.json','app/index.html','tools/serve.mjs'])list[n]=crypto.createHash('sha256').update(fs.readFileSync(path.join(run,n))).digest('hex');
 fs.writeFileSync(path.join(run,'files.json'),JSON.stringify(list));
 process.exit(0);
}
if(process.argv[1]?.endsWith('serve.mjs')){
 const bytes=fs.readFileSync(process.execPath),hash=crypto.createHash('sha256').update(bytes).digest('hex');
 const v=process.env.FAKE_NEW,name='Kanade_'+v+'_x64-setup.exe',at='https://github.com/Hoyuma/kanade/releases/download/v'+v+'/'+name,real=fetch;
 globalThis.fetch=async(url,o)=>{
   url=String(url);if(!url.includes('github'))return real(url,o);
   if(url.startsWith('https://api.'))return Response.json([{tag_name:'v'+v,assets:['','.sha256'].map(s=>({name:name+s,state:'uploaded',browser_download_url:at+s,size:bytes.length,digest:'sha256:'+hash}))}]);
   if(url.endsWith('.sha256'))return new Response(hash+'  '+name);
   let i=0;const step=8e6,m=mode();
   return new Response(new ReadableStream({async pull(c){
     await new Promise(r=>setTimeout(r,60));
     if(m==='line'&&i>3*step)return c.error(new TypeError('terminated'));
     const part=Buffer.from(bytes.subarray(i,i+=step));if(m==='hash'&&i===step)part[100]^=1;
     if(part.length)c.enqueue(part);if(i>=bytes.length)c.close();
   }}));
 };
}
"""


def serving():
    with socket.socket() as sock:
        sock.settimeout(.3)
        return sock.connect_ex(("127.0.0.1", int(PORT))) == 0


def until(ok, text, limit=45):
    end = time.monotonic()+limit
    while not ok():
        assert time.monotonic() < end, text
        time.sleep(.1)


def owned(root):
    """Processes of the disposable copy only, by the path of their program."""
    found = subprocess.run(["pwsh", "-NoProfile", "-Command",
        "Get-Process kanade-desktop,node -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($env:OWNED) } | ForEach-Object { \"$($_.Id) $($_.ProcessName)\" }"],
        env=dict(os.environ, OWNED=str(root)), capture_output=True, text=True).stdout
    return [line.split() for line in found.splitlines()]


def attach(pw, profile):
    dev = []
    def ready():
        dev[:] = [p for p in profile.rglob("DevToolsActivePort") if p.stat().st_size]
        return dev and serving()
    until(ready, "The window did not open")
    for _ in range(40):
        try:
            browser = pw.chromium.connect_over_cdp("http://127.0.0.1:"+dev[0].read_text().splitlines()[0])
            break
        except Exception:
            time.sleep(.25)
    ctx = browser.contexts[0]
    page = ctx.pages[0] if ctx.pages else ctx.wait_for_event("page")
    page.wait_for_url(URL+"/**")
    page.set_default_timeout(20000)
    return page


def settings(page):
    page.locator('[data-do="preferences"]:visible').first.click()
    page.locator('#modal [data-do="pref:2"]').click()
    return page.locator('.update-tools')


assert not serving(), "Port in use"
with tempfile.TemporaryDirectory(prefix="kanade-update-window-", ignore_cleanup_errors=True) as tmp, sync_playwright() as pw:
    home = Path(tmp).resolve()
    root = home/"奏 copy"
    shutil.copytree(runtime, root/"runtime")
    shutil.copy(exe, root/"kanade-desktop.exe")
    (home/"fake.cjs").write_text(FAKE, "utf8")
    mode = home/"mode"
    # The launcher clears NODE_OPTIONS. Put the stand-in back for the server and what it starts.
    serve = root/"runtime/tools/serve.mjs"
    (root/"runtime/tools/stand-in.mjs").write_text(
        "import {createRequire} from 'node:module';\ncreateRequire(import.meta.url)(process.env.FAKE_FILE);\nprocess.env.NODE_OPTIONS='--require \"'+process.env.FAKE_FILE.replaceAll('\\\\','/')+'\"';\n", "utf8")
    serve.write_text("import './stand-in.mjs';\n"+serve.read_text("utf8"), "utf8")
    env = {k: v for k, v in os.environ.items() if not k.startswith("KANADE_")}
    env |= dict(KANADE_TEST_PORT=PORT, KANADE_VAULT=str(home/"vault"), KANADE_BACKUP=str(home/"backup"), KANADE_COMPOSE=str(home/"compose"),
                FAKE_FILE=str(home/"fake.cjs"), FAKE_MODE=str(mode), FAKE_ROOT=str(root), FAKE_FROM=current, FAKE_NEW=new,
                WEBVIEW2_USER_DATA_FOLDER=str(home/"webview"),
                WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--mute-audio --remote-debugging-port=0 --remote-debugging-address=127.0.0.1")
    # As an AI app does: the bundled node.exe, held open for the whole session.
    server = subprocess.Popen([root/"runtime/node.exe", root/"runtime/tools/mcp.mjs"], stdin=subprocess.PIPE,
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=env, creationflags=subprocess.CREATE_NO_WINDOW)
    first = subprocess.Popen([root/"kanade-desktop.exe"], env=env, creationflags=subprocess.CREATE_NO_WINDOW)
    try:
        page = attach(pw, home/"webview")
        # ---- Nothing is run when the file is wrong or the line breaks.
        for kind, words in dict(hash="公式の配布物と一致しない", line="通信を確認").items():
            mode.write_text(kind)
            tools = settings(page)
            tools.locator("button").filter(has_text="奏 "+new+" に更新する").click()
            tools.locator("small").filter(has_text=words).wait_for()
            assert "今の版のまま使えます" in tools.locator("small").inner_text()
            assert tools.locator("button").is_enabled()
            assert first.poll() is None
            page.locator('#modal [data-do="close"]').first.click()
        # ---- The setup breaks off half way: the old version is put back and opens.
        def update():
            pid = [i for i, name in owned(root) if name == "kanade-desktop"]
            tools = settings(page)
            tools.locator("button").filter(has_text="に更新する").click()
            tools.locator("small").filter(has_text="MB").wait_for()
            if SCREENS:
                page.screenshot(path=SCREENS+"/window-download.png")
            for f in (home/"webview").rglob("DevToolsActivePort"):
                f.unlink()
            until(lambda: (now := [i for i, name in owned(root) if name == "kanade-desktop"]) and now != pid, "奏 did not open again", 60)
            return attach(pw, home/"webview")
        mode.write_text("setup")
        page = update()
        note = page.locator(".update-note")
        note.filter(has_text="更新できませんでした").wait_for()
        assert "番号 2" in note.inner_text() and "今の版のまま使えます" in note.inner_text()
        if SCREENS:
            page.screenshot(path=SCREENS+"/window-failed.png")
        note.click()
        assert current in page.locator('meta[name="kanade-version"]').get_attribute("content")
        # ---- And one that goes through.
        mode.write_text("ok")
        page = update()
        page.locator(".update-note").wait_for()
        text = page.locator(".update-note").inner_text()
        assert "奏 "+new+" に更新しました" in text, text
        assert page.locator('meta[name="kanade-version"]').get_attribute("content") == new
        if SCREENS:
            page.screenshot(path=SCREENS+"/window-done.png")
        assert " ".join(json.loads(Path(str(mode)+".args").read_text("utf8"))).endswith("/UPDATE /D="+str(root))
        assert server.poll() is None, "The AI app's server was ended"
        until(lambda: [p.name for p in (home/"vault/Update").iterdir()] == [], "Left-overs of the update", 20)
        print("Window: wrong file, broken line, failed setup put back, update and reopen, MCP server kept OK")
    finally:
        server.kill()
        server.wait(8)
        for pid, name in sorted(owned(root), key=lambda x: x[1]):
            subprocess.run(["taskkill", "/PID", pid, "/F"], capture_output=True)
        time.sleep(1)
