"""画面案19（細かい音価の選び方）の操作確認。python tools/test_ux19.py [画面を残す場所]"""
import functools, http.server, sys, threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]; shots = sys.argv[1] if len(sys.argv) > 1 else None


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(root))); threading.Thread(target=server.serve_forever, daemon=True).start()


def look(size):
    name, w, h = size
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge'); page = browser.new_context(viewport=dict(width=w, height=h), has_touch=w < 1300).new_page(); page.set_default_timeout(5000)
        errors = []; page.on('pageerror', lambda e: errors.append(str(e))); page.goto(f'http://127.0.0.1:{server.server_port}/docs/design/UX19.html'); page.wait_for_timeout(300); ev = page.evaluate
        page.locator('#more').click(); page.locator('[data-value2="1024"]').click(); page.locator('[data-value2="128"]').click(); page.locator('#pop [data-tuplet="5"]').click()
        assert ev("()=>!pop.hidden&&label()") == '128分・5連' and ev("()=>step()") == 252, name
        if shots: page.screenshot(path=f'{shots}/ux19-{name}-a.png')
        page.locator('#pop [data-dots="1"]').click(); assert ev("()=>[V.tuplet,step()].join()") == '0,472.5', name
        small = ev("()=>[...document.querySelectorAll('button')].filter(e=>e.offsetWidth&&(e.offsetHeight<44||e.offsetWidth<44)).map(e=>e.textContent)"); assert not small, (name, small)
        lost = ev("()=>[...document.querySelectorAll('#pop,#pop *')].filter(e=>{const r=e.getBoundingClientRect();return r.left<-1||r.right>innerWidth+1||r.bottom>innerHeight+1||e.tagName==='BUTTON'&&e.scrollWidth>e.clientWidth+1}).map(e=>e.textContent)"); assert not lost, (name, lost)
        page.locator('#shut').click(); n = ev("()=>V.notes.length"); page.locator('#roll').click(position=dict(x=200, y=200)); assert ev("()=>V.notes.length") == n + 1 and ev("()=>V.notes.at(-1).dur") == 472.5
        page.locator('[data-kit="b"]').click(); page.locator('#top [data-value="1024"]').click(); assert ev("()=>step()") == 39.375
        if shots: page.screenshot(path=f'{shots}/ux19-{name}-b.png')
        browser.close(); assert not errors, errors; return name + ' OK'


with ThreadPoolExecutor(4) as pool: print(*pool.map(look, [('pc', 1440, 900), ('tall', 820, 1180), ('wide', 1180, 820), ('sp', 390, 844)]))
