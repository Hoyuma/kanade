"""Exercise K04 with synthetic PDFs in an isolated loopback PC server.

Run after a build with KANADE_DIST and KANADE_TEST_PORT set for that server.
Uses an existing installation of PyMuPDF, Playwright and Microsoft Edge.
"""
import os
from pathlib import Path

import pymupdf as fitz
from playwright.sync_api import sync_playwright

from test_k01 import URL


def synthetic_pdf(title):
    doc = fitz.open()
    for number in range(1, 4):
        sheet = doc.new_page(width=600, height=800)
        sheet.insert_text((213, 58), f"{title}    /    {number}", fontname="tiro", fontsize=23)
        for row in range(4):
            top = 130 + 170 * row
            for k in range(5):
                sheet.draw_line((40, top + k * 8), (560, top + k * 8), width=.8)
            for x in (40, 300, 560):
                sheet.draw_line((x, top), (x, top+32), width=1.2)
            for k in range(8):
                x, y = 75 + k * 65, top + (row*4 + k*3) % 8 * 4
                sheet.draw_oval(fitz.Rect(x-5, y-3, x+5, y+3), fill=(0,0,0))
                sheet.draw_line((x+5, y), (x+5, y-24), width=1)
        sheet.insert_text((294, 760), str(number))
    return doc.tobytes()


def exercise(browser, width, height, label):
    errors = []
    p = browser.new_page(viewport=dict(width=width, height=height), has_touch=True)
    p.set_default_timeout(7000)
    p.on("pageerror", lambda err: errors.append(str(err)))
    p.goto(URL)

    def tap(action):
        scope = p.locator('#modal[open]')
        (scope if scope.count() else p).locator('[data-do="'+action+'"]:visible').first.tap()

    def choose(action, title):
        with p.expect_file_chooser() as fc:
            tap(action)
        fc.value.set_files(dict(name=title+".pdf", mimeType="application/pdf", buffer=synthetic_pdf(title)))
        p.locator(".original").first.wait_for()
        p.wait_for_function("document.querySelector('.original')?.width > 1000")

    def capture(suffix):
        if os.environ.get("KANADE_READER_SCREENS"):
            p.evaluate("document.fonts.ready")
            p.locator("#notice").wait_for(state="hidden")
            p.screenshot(path=f"docs/design/K04-{suffix}.png")

    def mark(x, y):
        el = p.locator(".original").first
        rect = el.bounding_box()
        p.locator(".page-ink").first.tap(position={"x":x*rect["width"], "y":y*rect["height"]})

    tap("recent")
    tap("library")
    tap("import")
    choose("pdf", "Spring Study")
    tap("workspace:ink")
    tap("mode:text")
    mark(.24,.09)
    p.fill("#memo", "合奏はここから")
    tap("memo")
    assert p.locator(".page-ink text").count()==1
    tap("scan")
    assert p.locator(".scan span").count()==8, p.inner_text("#modal")
    if label=="TAB-V":
        capture("scan")
    p.locator("button[value=bind]").tap()
    p.locator("canvas[data-cut]").first.wait_for()
    tap("cols:2")
    tap("margin")
    tap("workspace:ink")
    tap("inkGroup")
    tap("group:ensemble")
    tap("stamps")
    tap("stamp:∨")
    p.locator(".overlay").first.tap(position={"x":123,"y":53})
    p.locator(".marks text").filter(has_text="∨").first.wait_for()
    tap("mode:pen")
    target=p.locator(".overlay").first.bounding_box()
    x=target["x"]+target["width"]*.5
    y=target["y"]+target["height"]*.64
    p.mouse.move(x,y)
    p.mouse.down()
    p.mouse.move(x+32,y+8,steps=6)
    p.mouse.up()
    p.locator(".marks path").first.wait_for()
    tap("undo")
    assert p.locator(".marks path").count()==0
    tap("redo")
    for tool, opacity in [("marker","0.42"),("pencil","0.8")]:
        tap("tool:"+tool)
        p.mouse.move(x,y)
        p.mouse.down()
        p.mouse.move(x+30,y+4,steps=3)
        p.mouse.up()
        assert float(p.locator(".marks path").last.get_attribute("stroke-opacity"))==float(opacity)
        tap("undo")
    tap("mode:pen")
    tap("inkGroup")
    tap("solo")
    tap("inkGroup")
    tap("group:self")
    assert p.locator(".marks path").count()==0
    tap("inkGroup")
    tap("solo")
    if label=="TAB-V":
        p.locator(".viewbar").evaluate("el=>el.scrollLeft=0")
        p.locator(".inktools").evaluate("el=>el.scrollLeft=0")
        capture("reflow")
    tap("layout:page")
    p.locator(".page-ink text").filter(has_text="∨").wait_for()
    assert p.locator(".page-ink text").count()==2
    tap("zoom:1")
    assert p.locator(".folio").evaluate("el=>el.scrollWidth>el.clientWidth")
    tap("zoom:0")
    p.set_viewport_size({"width":height,"height":width})
    p.set_viewport_size({"width":width,"height":height})
    p.reload()
    p.locator(".page-ink path").first.wait_for()
    assert p.locator(".page-ink text").count()==2
    tap("navigator")
    p.locator("#overview canvas").first.wait_for()
    p.fill("#letter input","A")
    p.locator("#letter button").tap()
    tap("commands")
    p.fill("#query","第3小節")
    tap("jumpTo:2")
    p.locator(".song").filter(has_text="第 3 小節").wait_for()
    tap("navigator")
    if label=="PC":
        capture("nav")
    p.fill("#locate","A")
    tap("jumpTo:0")
    p.locator(".song").filter(has_text="第 1 小節").wait_for()
    tap("workspace:ink")
    tap("mode:pen")
    tap("stylus")
    tap("zoom:1")
    p.locator(".page-ink path").first.wait_for()
    before=p.locator(".page-ink path").count()
    pane=p.locator(".folio")
    pane.evaluate("el=>el.scrollTo(0,0)")
    session=p.context.new_cdp_session(p)
    for event,x in [("touchStart",220),("touchMove",180),("touchMove",110),("touchEnd",None)]:
        points=[dict(x=x,y=350)] if x else []
        session.send("Input.dispatchTouchEvent",dict(type=event,touchPoints=points))
    session.detach()
    assert pane.evaluate("el=>el.scrollLeft>0")
    assert p.locator(".page-ink path").count()==before
    tap("zoom:0")
    if label in ("SP","TAB-V"):
        capture(label)
    tap("more")
    tap("travel")
    with p.expect_download(timeout=10000) as pdf:
        p.get_by_role("button",name="書き込み付き原譜 PDF").click()
    data = Path(pdf.value.path()).read_bytes()
    output = fitz.open(stream=data, filetype="pdf")
    assert len(output)==3 and not output.is_repaired
    def red(page):
        pix=page.get_pixmap(matrix=fitz.Matrix(.6,.6))
        rgb=pix.samples
        return sum(r>g+50 for r,g in zip(rgb[::3],rgb[1::3]))
    assert red(output[0])>10 and red(output[1])==red(output[2])==0
    tap("close")
    tap("more")
    tap("stand")
    p.locator(".standbar").wait_for()
    assert not p.locator(".inktools:visible").count()
    p.keyboard.press("Control+z")
    p.locator(".page-ink path").first.wait_for()
    if label in ("PC","TAB-H"):
        capture(label)
    p.keyboard.press("PageDown")
    num=3 if width>height else 2
    p.locator(f'.original[data-page-number="{num}"]').wait_for()
    p.touchscreen.tap(40,100)
    p.locator('.original[data-page-number="1"]').wait_for()
    tap("unlock")
    if label=="SP":
        tap("more")
        tap("tablet")
        p.reload()
        p.locator("body.tablet").wait_for()
        tap("workspace:correct")
        assert p.locator(".palette").bounding_box()["width"] < width/2
        tap("more")
        tap("tablet")
    tap("turn:1")
    tap("scan")
    assert p.input_value("input[name=first]")=="9"
    p.locator("button[value=bind]").tap()
    p.locator("canvas[data-cut]").first.wait_for()
    assert p.locator("#jump").input_value()=="9"
    tap("undo")
    tap("layout:page")
    p.locator(".page-ink path").first.wait_for()
    p.once("dialog", lambda d:d.accept())
    tap("more")
    choose("replaceSource","New Study")
    p.locator(".song").filter(has_text="別版").wait_for()
    assert p.locator(".page-ink text,.page-ink path").count()==0
    tap("recent")
    p.locator(".mini button:first-child").filter(has_text="Spring Study").filter(has_not_text="別版").tap()
    p.locator(".page-ink path").first.wait_for()
    assert p.locator(".page-ink text").count()==2
    assert not errors,errors
    print(label,"scan, page + reflow ink, margin, PDF, lock, S09 OK")
    p.close()


if __name__=="__main__":
    assert os.getenv("KANADE_TEST_PORT") and int(os.environ["KANADE_TEST_PORT"])!=5178
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge", headless=True)
        for width,height,label in [(390,844,"SP"),(820,1180,"TAB-V"),(1180,820,"TAB-H"),(1440,900,"PC")]:
            exercise(browser,width,height,label)
        browser.close()
