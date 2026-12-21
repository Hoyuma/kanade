"""Exercise the generated offline app with the production-style HTML redirect."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


class Assets(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript"}
    legacy = False

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory="mobile", **kwargs)

    def do_GET(self):
        if self.legacy and self.path == "/sw.js":
            # Model the pre-fix worker: it saved the redirected index.html.
            script = b"""
              const name = "kanade-shell-" + self.registration.scope + "-legacy";
              self.oninstall = e => e.waitUntil(caches.open(name).then(c => c.add("index.html")));
              self.onactivate = e => e.waitUntil(self.clients.claim());
              self.onfetch = e => {
                if (e.request.url === self.registration.scope)
                  e.respondWith(caches.open(name).then(c => c.match("index.html")));
              };
            """
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(script)
            return
        if urlsplit(self.path).path == "/index.html":
            self.send_response(307)
            self.send_header("Location", "/")
            self.end_headers()
            return
        super().do_GET()

    def log_message(self, *args):
        pass


def check(browser, url):
    context = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True)
    try:
        page = context.new_page()
        page.set_default_timeout(9500)
        page.goto(url)
        page.locator(".hit").first.wait_for()
        page.locator("#offlineStatus").filter(has_text="保存済み").wait_for(state="attached")
        assert page.locator('link[rel="apple-touch-icon"]').get_attribute("href") == "./kanade-180.png"
        assert page.locator('link[rel="icon"]').get_attribute("href") == "./kanade-32.png"
        manifest = context.request.get(url + "app.webmanifest").json()
        assert {icon["sizes"] for icon in manifest["icons"]} == {"192x192", "512x512"}
        for size in (32, 180, 192, 512):
            icon = context.request.get(f"{url}kanade-{size}.png")
            assert icon.ok and icon.headers["content-type"].startswith("image/png")
            assert icon.body()[16:24] == size.to_bytes(4, "big") * 2
        sheet = browser.new_page()
        sheet.set_content('<svg width="600" height="300"><path stroke="black" d="M20 70h550 M20 80h550 M20 90h550 M20 100h550 M20 110h550"/></svg>')
        pdf = sheet.pdf()
        sheet.close()
        page.locator('[data-do="recent"]:visible').first.tap()
        page.locator('[data-do="import"]:visible').first.tap()
        with page.expect_file_chooser() as chooser:
            page.locator('#modal [data-do="pdf"]').tap()
        chooser.value.set_files(dict(name="Offline.pdf",buffer=pdf,mimeType="application/pdf"))
        page.locator(".original").wait_for()
        page.close()
        for offline in (False, True):
            context.set_offline(offline)
            page = context.new_page()
            page.set_default_timeout(9500)
            response = page.goto(url)
            assert response.ok and response.from_service_worker
            page.locator(".song").filter(has_text="Offline").wait_for()
            page.locator(".original").first.wait_for()
            if offline:
                page.locator('[data-do="layout:reflow"]:visible').first.tap()
                page.locator('[data-do="view:edit"]:visible').first.tap()
                page.locator('[data-do="workspace:correct"]:visible').first.tap()
                page.locator('[data-do="select:1:1"]').first.tap()
                page.keyboard.press("+")
                page.locator('[data-do="play"]:visible').first.tap()
                page.locator(".play").filter(has_text="停止").wait_for()
                page.locator(".play").first.tap()
                page.reload()
                page.locator(".hit").first.wait_for()
                assert page.evaluate("""async()=>{
                  const {openLibrary,loadLibrary}=await import('/storage.mjs');
                  const db=await openLibrary();
                  return (await loadLibrary(db)).some(x=>x.title==='Offline'&&x.measures[1].events[1].a===1);
                }""")
                page.locator('[data-do="workspace:practice"]:visible').first.tap()
                page.locator('[data-do="study:0"]:visible').first.tap()
                page.tap('[data-study="2"]')
                assert not page.locator("#pcJournal").count()
                page.tap("#recordTake")
                page.locator(".record-bar strong").filter(has_text="録音中").wait_for()
                page.wait_for_timeout(600)
                page.locator(".record-bar button").first.tap()
                page.locator("audio").wait_for()
                page.reload()
                page.locator(".hit").first.wait_for()
                page.locator('[data-do="study:0"]:visible').first.tap()
                page.tap('[data-study="1"]')
                assert not page.locator("#pcJournal").count()
                assert "録音" in page.inner_text(".study-history")
                page.tap('[data-study="2"]')
                page.locator("audio").evaluate("x=>x.play()")
                print("Mobile offline recording, reload and playback OK")
            page.close()
            print("Mobile reopen", "offline" if offline else "online", "OK")
    finally:
        context.close()


def upgrade(browser, url):
    context = browser.new_context()
    try:
        Assets.legacy = True
        old = context.new_page()
        old.goto(url)
        old.locator("#offlineStatus").filter(has_text="保存済み").wait_for(state="attached")
        old.evaluate("localStorage.setItem('fixture', 'keep')")
        Assets.legacy = False
        retry = context.new_page()
        retry.goto(url + "?reopen=1")
        retry.evaluate("async () => (await navigator.serviceWorker.ready).update()")
        # A suspended tab should not keep the broken navigation handler active.
        retry.evaluate("""async () => {
          for (let i=0; i<100; i++) {
            if (!(await caches.keys()).some(name=>name.endsWith('-legacy'))) return;
            await new Promise(resolve=>setTimeout(resolve,100));
          }
          throw Error('legacy cache still active');
        }""")
        retry.goto(url)
        retry.locator(".hit").first.wait_for()
        assert retry.evaluate("localStorage.getItem('fixture')") == "keep"
        print("Mobile upgrade with existing tab OK")
    finally:
        Assets.legacy = False
        context.close()


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), Assets) as server, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True, args=[
            "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            url = f"http://127.0.0.1:{server.server_port}/"
            check(browser, url)
            upgrade(browser, url)
        finally:
            server.shutdown()
            browser.close()
