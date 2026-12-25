"""画面案16（持ち出し用の PC）の操作確認。導入済みの Edge を使う。"""
import functools, http.server, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{server.server_port}/docs/design/UX16.html'
shots = sys.argv[1] if len(sys.argv) > 1 else None
# 1093x614 は 1366x768 のノート PC を 125% 表示にした広さ
sizes = [('pc', 1440, 860), ('note', 1093, 614), ('small', 900, 600)]
FIT = '''()=>[...document.querySelectorAll('#app *,#shade *')].filter(e=>{const r=e.getBoundingClientRect();
 return r.width&&(r.right>innerWidth+1||r.left<-1||(e.tagName==='BUTTON'&&e.scrollWidth>e.clientWidth+1))}).map(e=>e.outerHTML.slice(0,90))'''

with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge')
    for name, w, h in sizes:
        page = browser.new_page(viewport={'width': w, 'height': h})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(url)

        def do(op): page.locator(f'[data-do="{op}"]').first.click()

        def look(tag, *words):
            lost = page.evaluate(FIT)
            assert not lost, (name, tag, lost)
            text = page.locator('body').inner_text()
            for word in words: assert word in text, (name, tag, word)
            if shots: page.screenshot(path=f'{shots}/{name}-{tag}.png')

        look('role', '持ち出し用にする', 'ホストにする')
        do('role:host'); do('step:connect'); do('step:taken')
        look('taken', 'ホストはもうあります')
        do('move'); look('move', 'ホストを引っ越す'); do('shut')
        do('useTravel'); look('wait', 'K7P2-94')
        do('step:keep'); look('keep', '約3.0 GB')
        page.locator('[data-check=recordings]').click(); look('keep-less', 'ホストに頼みます')
        page.locator('[data-check=recordings]').click(); do('finish')
        for net, word in [('ok', 'ホストとつながっています'), ('off', '圏外です'), ('halt', '止まっています')]:
            do('go:shelf'); do('net:' + net); look('shelf-' + net, word)
            do('kind:score'); look('scores-' + net, '譜面'); do('kind:compose')
            do('go:sync'); look('sync-' + net, 'この PC で直した曲')
            do('go:ask'); look('ask-' + net, '結で楽譜を読み取る')
        do('go:sync'); do('both')
        assert page.locator('[data-do=solve]').is_disabled()
        do('pick:mine'); look('both', 'この PC の版'); do('solve')
        assert page.locator('[data-do=both]').count() == 0
        do('go:devices'); look('devices-travel', '一覧を見るだけ')
        assert page.locator('[data-do=cut]').count() == 0
        do('seat:host'); look('devices-host', '承認待ち')
        do('add'); look('add', 'PC を足す'); page.keyboard.press('Escape')
        do('approve'); do('cut'); look('cut', '離れた所からは消せません'); do('cutNow'); look('gone', '切り離し済み')
        assert not errors, (name, errors)
        print(name, w, h, 'OK')
        page.close()
    browser.close()
