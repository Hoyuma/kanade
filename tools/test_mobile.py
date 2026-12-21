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
        page.close()
        for offline in (False, True):
            context.set_offline(offline)
            page = context.new_page()
            response = page.goto(url)
            assert response.ok and response.from_service_worker
            page.locator(".hit").first.wait_for()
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
        browser = pw.chromium.launch(channel="msedge", headless=True)
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            url = f"http://127.0.0.1:{server.server_port}/"
            check(browser, url)
            upgrade(browser, url)
        finally:
            server.shutdown()
            browser.close()
