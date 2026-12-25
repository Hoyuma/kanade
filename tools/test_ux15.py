"""画面案15（タグ）の操作確認。python tools/test_ux15.py [画面を残す場所]"""
import functools, http.server, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]; shots = sys.argv[1] if len(sys.argv) > 1 else None


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(root))); threading.Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge')
    for name, w, h in (('pc', 1440, 860), ('sp', 402, 874), ('sps', 360, 640)):
        page = browser.new_context(viewport=dict(width=w, height=h), has_touch=name != 'pc').new_page(); page.set_default_timeout(5000); errors = []; page.on('pageerror', lambda e: errors.append(str(e))); page.goto(f'http://127.0.0.1:{server.server_port}/docs/design/UX15.html')
        shot = lambda k: shots and page.screenshot(path=f'{shots}/tag-{name}-{k}.png'); do = lambda op: page.locator(('#shade ' if page.locator('#shade:not([hidden])').count() else '') + f'[data-do="{op}"]:visible').first.click(); n = lambda: page.locator('.card').count(); ev = page.evaluate
        fits = lambda: ev("()=>document.querySelector('.bar').scrollWidth<=document.querySelector('.bar').clientWidth&&document.documentElement.scrollWidth<=innerWidth")
        shot('shelf'); all_ = n(); assert all_ == 16 and fits(); page.locator('#many').click(); assert fits() and ev('names().length') == 120; shot('many')
        # 絞り込み。2つ選ぶと両方を持つ曲。もう一度で「除く」
        do('filter'); shot('filter'); do('mark:練習中'); one = ev('seen().length'); do('mark:冬の演奏会') if page.locator('[data-do="mark:冬の演奏会"]:enabled').count() else None; assert 0 < ev('seen().length') <= one <= all_
        assert ev("()=>[...document.querySelectorAll('.cloud .chip')].filter(e=>e.querySelector('small')?.textContent==='0'&&!e.disabled).length") == 0, '0曲になるタグが押せる'
        do('mark:練習中'); assert ev("V.not.join()") == '練習中' and ev("seen().every(s=>!s.tags.includes('練習中'))"); do('clear'); page.fill('#q', 'きんかん'); assert page.locator('.cloud .chip').count() == 1; do('mark:金管が主役'); do('shut'); assert n() == ev("count('金管が主役')") and fits(); shot('filtered'); do('clear')
        do('filter'); do('link:off'); do('shut'); assert n() == ev("songs.filter(s=>s.kind===V.kind&&s.link==='off').length") and fits(); do('clear')
        # 1曲に付ける。無ければその場で作る
        page.locator('.edit').first.click(); shot('song'); page.fill('#q', 'ばら'); assert page.locator('[data-do="mark:バラード"]').count() == 1; page.fill('#q', '来週まで'); shot('make'); page.keyboard.press('Enter'); assert ev("songs[0].tags.includes('来週まで')&&recent[0]==='来週まで'"); do('mark:来週まで'); assert not ev("songs[0].tags.includes('来週まで')")
        # 整理
        do('manage'); shot('manage'); do('pin:完成') if page.locator('[data-do="pin:完成"]').count() else None; do('rename:作りかけ'); page.fill('#ren', '完成'); shot('rename'); do('renamed:作りかけ'); do('drop:初見用'); assert ev("yomi.has('初見用')"); do('drop:初見用'); assert ev("!yomi.has('初見用')"); assert ev("!yomi.has('作りかけ')&&songs.every(s=>new Set(s.tags).size===s.tags.length)"); do('shut'); do('shut')
        # まとめて
        do('pickMode'); page.locator('.card').nth(0).click(); page.locator('.card').nth(1).click(); shot('pick'); do('bulk'); page.fill('#q', 'マーチ'); do('mark:マーチ'); assert ev("songs.slice(0,2).every(s=>s.tags.includes('マーチ'))"); do('shut'); do('pickMode'); do('kind:score'); assert n() == 16
        small = ev("()=>[...document.querySelectorAll('button')].filter(e=>e.offsetWidth&&e.offsetHeight<38&&!e.closest('#kit')).map(e=>e.textContent)"); assert not small, small
        page.click('#ask'); shot('ask'); do('how:any'); do('shut'); assert not errors, errors; print(name, 'OK')
    browser.close()
