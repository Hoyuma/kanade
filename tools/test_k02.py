"""Invoked by node tools/test_cloud.mjs --browser. No real vault or sign-in."""
import os
import json
import subprocess
import tempfile
import mimetypes
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from test_k01 import URL, migration, pdf_restore, screen

cloud = os.environ["KANADE_CLOUD"] + "/"
errors = []


def client(browser, mobile, width, height):
    page = browser.new_page(viewport=dict(width=width, height=height), has_touch=True)
    page.set_default_timeout(7000)
    if os.environ.get("KANADE_TEST_DEBUG"):
        page.on('response', lambda r: print(r.status,urlsplit(r.url).path[:18]) if r.status>=400 else None)
        page.on("pageerror", lambda e: print(str(e)))
    page.on("pageerror", lambda e: errors.append(str(e)))
    secret = os.environ["TEST_MOBILE" if mobile else "TEST_PC"]
    page.add_init_script("localStorage.setItem('kanade-device'," + json.dumps(secret) + ")")

    def intercept(route):
        url = route.request.url
        if url.startswith("https://identitytoolkit.googleapis.com/"):
            return route.fulfill(json={"idToken": os.environ["TEST_JWT"]},
                                 headers={"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type"})
        if mobile and url.startswith(cloud) and not url.startswith(cloud+"api/"):
            file = Path("mobile") / (urlsplit(url).path[1:] or "index.html")
            mime = "text/javascript" if file.suffix == ".mjs" else mimetypes.guess_type(file)[0]
            return route.fulfill(path=file, content_type=mime) if file.is_file() else route.abort()
        if url.startswith(cloud if mobile else URL):
            return route.continue_()
        return route.abort()

    page.route("**/*", intercept)
    page.goto(cloud if mobile else URL)
    page.locator(".hit").first.wait_for()
    return page


def tap(page, op):
    if op in ('sync','cloud','vault'):
        page.locator('[data-do="preferences"]:visible').first.tap()
        page.locator('#modal [data-do="syncList"]').tap()
        if op=='sync':
            # The list names every score. Details of the open one come next.
            page.locator('.sync-row.current [data-do^="sync:"]').tap()
            page.locator('#syncSong').wait_for()
            return
    target = page.locator('#modal[open] [data-do="'+op+'"]:visible')
    if op not in ("sync", "cloud", "vault") and not target.count():
        target = page.locator('[data-do="'+op+'"]:visible')
    target.first.tap()


def library(page):
    tap(page, "library")


def login(page):
    page.locator("#access summary").click()
    page.fill("#email", "fixture@example.invalid")
    page.fill("#password", "synthetic")
    page.click("#login")
    page.locator("#logout").wait_for()


def attach(page, name, data, mime="application/pdf"):
    library(page)
    tap(page, "import")
    with page.expect_file_chooser() as chooser:
        tap(page, "pdf")
    chooser.value.set_files(dict(name=name, buffer=data, mimeType=mime))
    page.locator(".original").wait_for()


def capture(page, name):
    if os.environ.get("KANADE_SCREENS"):
        page.evaluate("document.fonts.ready")
        page.screenshot(path=f"docs/design/K02-{name}.png")


def ui(browser):
    for w, h, name in [(1440,900,"PC"),(820,1180,"TAB-V"),(1180,820,"TAB-H"),(390,844,"SP")]:
        p = client(browser, False, w, h)
        tap(p, "workspace:correct")
        tap(p, "view:overlay")
        tap(p, "select:1:1")
        p.keyboard.press("ArrowUp")
        p.keyboard.press("Control+z")
        p.keyboard.press("Control+Shift+k")
        p.fill("#query", "sharp")
        p.locator("#results [data-do='alt:1']").click()
        p.keyboard.press("Alt+Shift+1")
        assert p.locator('[data-do="workspace:practice"].on:visible').count()==1
        assert "第 2 小節" in p.inner_text(".song")
        p.keyboard.press("Alt+Shift+2")
        assert p.locator('[data-do="workspace:correct"].on:visible').count()==1
        assert p.evaluate("document.body.scrollWidth<=innerWidth")
        if w == 390:
            assert p.locator(".palette").bounding_box()["width"] >= w-2
        capture(p, name)
        # The display controls fold away on the correction screen.
        if not p.locator('[data-do="layout:page"]:visible').count():
            tap(p,"viewbar")
        tap(p,"layout:page")
        p.locator(".original-page.edit .hit").first.wait_for()
        tap(p,"layout:reflow")
        tap(p,"library")
        tap(p,"recent")
        assert p.locator(".mini").count()==3
        if name == "PC":
            capture(p,"recent")
        p.locator(".mini button:first-child").nth(1).click()
        p.locator(".song").filter(has_not_text="木漏れ日").wait_for()
        tap(p,"library")
        tap(p,"recent")
        p.locator(".mini button:first-child").nth(1).click()
        p.locator(".song").filter(has_text="第 2 小節").wait_for()
        p.close()


def exercise(browser, folder):
    phone = client(browser, True, 390, 844)
    temp = browser.new_page()
    temp.set_content('<svg viewBox="0 0 300 100"><path stroke="black" d="M10 30h280 M10 40h280 M10 50h280 M10 60h280 M10 70h280"/></svg>')
    pdf = temp.pdf()
    png = temp.screenshot()
    temp.close()
    attach(phone, "外出先の合成譜.pdf", pdf)
    tap(phone, "sync")
    login(phone)
    # A failed first attempt must retain the grant and original for a later retry.
    phone.route(cloud+"api/begin/*", lambda route: route.abort())
    phone.click("#send0")
    phone.locator("#receiptMsg").filter(has_text="失敗").wait_for()
    phone.unroute(cloud+"api/begin/*")
    phone.reload()
    phone.locator(".state").filter(has_text="送信待ち").wait_for()
    tap(phone, "sync")
    login(phone)
    phone.click("#send0")
    phone.locator("#modal").get_by_text("クラウド受付済み・PC 未反映", exact=True).wait_for()
    assert phone.locator(".state").evaluate("el=>el.scrollHeight<=el.clientHeight && el.scrollWidth<=el.clientWidth")
    capture(phone,"receipt")
    tap(phone, "close")
    phone.reload()
    phone.locator(".state").filter(has_text="PC 未反映").wait_for()
    print("Mobile cloud receipt while PC server stopped OK")
    server = subprocess.Popen(["node","tools/serve.mjs"], stdout=subprocess.PIPE,
                              env=dict(os.environ, KANADE_VAULT=folder))
    try:
        assert server.stdout.readline().decode().strip().startswith(URL.rstrip("/"))
        pc = client(browser, False, 1440, 900)
        forbidden = pc.request.post(URL+"vault/list", headers={"Origin":"https://example.invalid","X-Kanade":"1"})
        assert forbidden.status == 403
        requests = []
        pc.on("request", lambda r: requests.append(r.url) if "/api/" in r.url else None)
        attach(pc, "ローカル限定.png", png, "image/png")
        pc.locator(".state").filter(has_text="PC 保存済み").wait_for()
        library(pc)
        tap(pc,"new")
        xml = pc.evaluate("""async()=>{const {study,xml}=await import('/score.mjs');
          return xml({title:'Synthetic',part:'vn',bars:study(),bass:false})}""").encode()
        pc.set_input_files("input[name=xml]",dict(name="test.musicxml",mimeType="application/xml",buffer=xml))
        pc.click("#meta .prime")
        pc.locator(".song").filter(has_text="Synthetic").wait_for()
        assert not requests, requests
        assert next(Path(folder).rglob("original.png")).read_bytes()==png
        assert next(Path(folder).rglob("original.musicxml")).read_bytes()==xml
        library(pc)
        tap(pc,"cloud")
        login(pc)
        pc.locator("#versions button").filter(has_text="外出先の合成譜").click()
        pc.locator(".state").filter(has_text="PC 保存済み").wait_for()
        assert next(Path(folder).rglob("original.pdf")).read_bytes()==pdf
        library(pc)
        assert pc.locator(".album").count()==6
        pc.fill("#filterText", "外出先")
        assert pc.locator(".album:visible").count()==1
        pc.fill("#filterText", "")
        tap(pc,"sync")
        value=pc.locator('#syncSong option').filter(has_text='Synthetic').first.get_attribute('value')
        pc.select_option('#syncSong',value)
        pc.locator('.pref-row .panel').filter(has_text="Synthetic").wait_for()
        pc.click("#send0")
        pc.locator("#send0").filter(has_text="再送").wait_for()
        library(phone)
        tap(phone,"cloud")
        login(phone)
        phone.locator("#versions button").filter(has_text="外出先の合成譜").filter(has_text="PC 保存済み").wait_for()
        assert "ローカル限定" not in phone.inner_text("#versions")
        phone.locator("#versions button").filter(has_text="musicxml").filter(has_text="Synthetic").click()
        phone.locator(".song").filter(has_text="Synthetic").wait_for()
        assert not errors, errors
        # Fresh browser, no IndexedDB. Verify the offline PC vault restores the original.
        restored = client(browser, False, 1440, 900)
        library(restored)
        tap(restored, "vault")
        restored.locator("#versions button").filter(has_text="ローカル限定").click()
        restored.locator(".original").wait_for()
        restored.close()
        pc.close()
        phone.close()
        print("S02 + S03 browser handoff, independent originals and local-only import OK")
        ui(browser)
        assert not errors, errors
        if os.environ.get("KANADE_REGRESSION"):
            migration(browser)
            pdf_restore(browser)
            for w,h in [(1440,900),(820,1180),(1180,820),(390,844)]:
                screen(browser,w,h)
    finally:
        server.terminate()
        server.wait()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        exercise(browser, folder)
        browser.close()
