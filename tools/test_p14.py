"""Run after build:mobile. The P14 study must not open the personal library."""
from threading import Thread
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from test_mobile import Assets


def check(browser):
    with ThreadingHTTPServer(("127.0.0.1", 0), Assets) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            for width, height in [(390, 844), (844, 390), (820, 1180),
                                  (1180, 820), (1440, 900), (667, 302)]:
                run(browser, width, height, f"http://127.0.0.1:{server.server_port}/p14/")
        finally:
            server.shutdown()


def run(browser, w, h, url):
    p = browser.new_page(viewport={"width": w, "height": h}, has_touch=True)
    p.set_default_timeout(4000)
    requests, errors = [], []
    p.on("request", lambda r: requests.append(r.url))
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(url)
    assert p.locator("dialog").is_visible()
    assert p.locator("dialog").evaluate("e=>e.scrollWidth <= e.clientWidth + 1")
    for angle in range(3):
        p.locator("#angle button").nth(angle).tap()
        for mode in range(3):
            p.locator("#view button").nth(mode).tap()
            b = p.locator("#paper").bounding_box()
            assert min(b["x"], b["y"]) >= -1, b
            assert b["width"] <= w + 1 and b["height"] <= h + 1, b
    p.tap("#start")
    for n in [21, 41, 61, 81, 101, 101]:
        p.touchscreen.tap(int(w * .8), h // 2)
        assert f"第 {n} 小節" in p.locator("#paper").get_attribute("aria-label")
    p.touchscreen.tap(int(w * .2), h // 2)
    assert "第 81 小節" in p.locator("#paper").get_attribute("aria-label")
    p.touchscreen.tap(w // 2, h // 2)
    assert p.locator("dialog").is_visible()
    assert requests == [url, url + "UX04.js"], requests
    assert not errors, errors
    print(w, h, "rotation, fit, navigation and isolation OK")
    p.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge")
        check(browser)
        browser.close()
