"""画面案13（作曲モード）の操作確認。導入済みの Edge を使う。"""
import functools, http.server, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{server.server_port}/docs/design/UX13.html'
shots = sys.argv[1] if len(sys.argv) > 1 else None
sizes = [('pc', 1440, 860), ('tab', 820, 1180), ('tabh', 1180, 820), ('sp', 390, 844)]

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required'])
    for name, w, h in sizes:
        page = browser.new_context(viewport={'width': w, 'height': h}, has_touch=name != 'pc').new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(url)
        page.wait_for_timeout(300)
        for view in ['form', 'score', 'roll', 'mix']:
            page.click(('#tabs' if w <= 860 else '#views') + f' [data-view={view}]')
            page.evaluate('seek(100)')
            page.wait_for_timeout(80)
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), (name, view, '横にはみ出す')
            box = page.locator('#view').bounding_box()
            assert box['height'] > h * .4, (name, view, '主画面が狭い', box)
            if shots: page.screenshot(path=f'{shots}/ux-{name}-{view}.png')
        # 置く → 奏法 → 戻す
        page.evaluate("S.part='vln1';S.low=true;go('roll')")
        count = 'part().notes.length'
        before = page.evaluate(count)
        c = page.locator('#view canvas').first.bounding_box()
        page.mouse.click(c['x'] + c['width'] * .72, c['y'] + 32)
        assert page.evaluate(count) == before + 1, (name, '音を置けない')
        page.evaluate("S.low=false;sideDraw()")
        page.click('[data-art=pizz]')
        assert page.evaluate('S.sel.art') == 'pizz'
        page.evaluate("S.low=true;sideDraw()")
        page.evaluate('undo();undo()')
        assert page.evaluate(count) == before, (name, '戻せない')
        # 強弱の曲線
        lane = page.locator('#view canvas').nth(1).bounding_box()
        page.mouse.move(lane['x'] + lane['width'] * .3, lane['y'] + lane['height'] * .8)
        page.mouse.down(); page.mouse.move(lane['x'] + lane['width'] * .6, lane['y'] + lane['height'] * .8, steps=8); page.mouse.up()
        assert page.evaluate('Math.min(...part().dyn.slice(S.bar*4,(S.bar+S.span)*4))') < 40, (name, '曲線を描けない')
        page.evaluate('undo()')
        # 固定したパートは変わらない
        page.evaluate("S.part='vnsolo';S.bar=32;draw()")
        before = page.evaluate(count)
        c = page.locator('#view canvas').first.bounding_box()
        page.mouse.click(c['x'] + c['width'] * .72, c['y'] + 32)
        assert page.evaluate(count) == before, (name, '固定が効かない')
        # 再生で位置が進む（音の見本がない環境でも画面は動く）
        page.evaluate('seek(0)')
        page.click('#go'); page.wait_for_timeout(1500)
        moved = page.evaluate('S.beat'); page.click('#go')
        assert moved > .5, (name, '再生が進まない', moved)
        assert not errors, (name, errors)
        print(name, 'OK', '音声あり' if not page.evaluate('failed') else '音声なし')
    browser.close()
