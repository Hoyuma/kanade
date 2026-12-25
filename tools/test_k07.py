"""Practice controls and range picking with the built-in synthetic study only."""
import os
from playwright.sync_api import sync_playwright
from test_k01 import URL


def exercise(browser, width, height, label):
    p = browser.new_page(viewport=dict(width=width, height=height), has_touch=True)
    p.set_default_timeout(6500)
    errors = []
    p.on("pageerror", lambda error: errors.append(str(error)))
    p.goto(URL)
    p.locator(".hit").first.wait_for()
    p.context.set_offline(True)

    def tap(op):
        # The display controls fold away on the correction screen.
        opener = p.locator('[data-do="viewbar"]:visible')
        if not p.locator('#modal[open]').count() and opener.count() and not p.locator('[data-do="'+op+'"]:visible').count():
            opener.click()
        p.locator(f'[data-do="{op}"]:visible').first.tap()

    def selected():
        return p.locator(".range-highlight").evaluate_all("els=>els.map(el=>+el.dataset.range)")

    tap("workspace:practice")
    tap("view:edit")
    assert p.locator(".practice-panel").is_visible()==(width>740)
    tap("pick")
    tap("pickBar:5")
    tap("pickBar:4")
    assert selected()==[4,5]
    tap("pick")
    tap("pickBar:1")
    tap("pickBar:3")
    assert selected()==[1,2,3]
    tap("bpm:2")
    assert "78" in p.inner_text("#tempo")
    tap("bpm:-2")
    assert "76" in p.inner_text("#tempo")
    if width>740:
        tap("usePlan:1")
        assert selected()==[4,5]
        tap("usePlan:0")
        tap("tempo:80")
        assert "80" in p.inner_text("#tempo")
    else:
        tap("bpm:2")
        tap("bpm:2")
    tap("loop")
    if os.environ.get("KANADE_READER_SCREENS"):
        p.locator(".viewbar").evaluate("el=>el.scrollLeft=0")
        p.locator(".transport").evaluate("el=>el.scrollLeft=0")
        p.locator(".playerbar").evaluate("el=>el.scrollLeft=0")
        p.locator(".folio").evaluate("el=>el.scrollTo(0,0)")
        p.locator("#notice").wait_for(state="hidden")
        p.screenshot(path="docs/design/K07-"+label+".png")
    tap("view:source")
    tap("layout:page")
    p.locator(".original[width]").first.wait_for()
    assert selected()==[1,2,3]
    tap("layout:reflow")
    tap("view:edit")
    tap("workspace:correct")
    assert not selected()
    tap("select:5:0")
    tap("hear")
    p.locator(".play").filter(has_text="停止").wait_for()
    assert not p.locator(".transport").count() or "2〜4" in p.inner_text(".transport")
    tap("play")
    tap("workspace:practice")
    assert selected()==[1,2,3]
    p.context.set_offline(False)
    p.reload()
    p.locator(".hit").first.wait_for()
    tap("workspace:practice")
    assert selected()==[1,2,3]
    assert "80" in p.inner_text("#tempo")
    assert "0 回" in p.inner_text(".transport")
    tap("unpin")
    assert not selected()
    assert not errors, errors
    print(label, "practice selection, highlighted reflow and source, tempo steps, preview, restore OK")
    p.close()


if __name__=="__main__":
    assert os.getenv("KANADE_TEST_PORT") and int(os.environ["KANADE_TEST_PORT"]) not in (5178,5179)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge", headless=True)
        for width,height,label in [(1440,900,"PC"),(390,844,"SP"),(820,1180,"TAB-V"),(1180,820,"TAB-H")]:
            exercise(browser,width,height,label)
        browser.close()
