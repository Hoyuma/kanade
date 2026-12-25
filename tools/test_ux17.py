"""画面案17（曲の表紙と情報）の操作確認。python tools/test_ux17.py [画面を残す場所]"""
import functools, http.server, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]; shots = sys.argv[1] if len(sys.argv) > 1 else None


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(root))); threading.Thread(target=server.serve_forever, daemon=True).start()
FIT = "()=>[...document.querySelectorAll('#app *')].filter(e=>{if(e.closest('.bar'))return false;const r=e.getBoundingClientRect();return r.width&&(r.right>innerWidth+1||r.left<-1||e.tagName==='BUTTON'&&!e.closest('.chip')&&e.scrollWidth>e.clientWidth+1)}).map(e=>e.outerHTML.slice(0,90))"
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge')
    for name, w, h in (('wide', 1920, 1000), ('note', 1093, 614), ('sp', 402, 874), ('sps', 360, 640)):
        page = browser.new_context(viewport=dict(width=w, height=h), has_touch=w < 500).new_page(); page.set_default_timeout(5000); errors = []; page.on('pageerror', lambda e: errors.append(str(e))); page.goto(f'http://127.0.0.1:{server.server_port}/docs/design/UX17.html'); ev = page.evaluate
        do = lambda op: page.locator(('#shade ' if page.locator('#shade:not([hidden])').count() else '') + f'[data-do="{op}"]:visible').first.click(); n = lambda: page.locator('.card').count()

        def look(k):
            lost = ev(FIT); assert not lost, (name, k, lost); assert ev("()=>{const b=document.querySelector('.bar');return V.on.length>0||b.scrollWidth<=b.clientWidth}"), (name, k, '帯')
            if shots: page.screenshot(path=f'{shots}/ux17-{name}-{k}.png')
        # どの曲にも表紙が出る
        assert n() == 18 and ev("()=>[...document.querySelectorAll('.card .art')].every(a=>a.querySelector('svg')||a.querySelector('img')?.naturalWidth>0)"); look('shelf'); do('auto:shape'); look('shape'); do('auto:score')
        do('view:rows'); look('rows'); do('view:cover'); page.select_option('#sort', 'level'); assert ev("()=>seen().every((s,i,l)=>!i||l[i-1].level>=s.level)"); do('turn'); assert ev("()=>seen()[0].level") == 1; page.select_option('#sort', 'title'); assert ev("()=>!V.down&&seen().every((s,i,l)=>!i||l[i-1].title.localeCompare(s.title,'ja')<=0)"); page.select_option('#sort', 'changed')
        # 2つのタグで絞る。両方を持つ曲がないタグも残り、押すと0件と、次の手が分かる
        ev("()=>acts.tag('第3回演奏会')"); assert n() == 4; look('one'); ev("()=>acts.tag('オーケストラ')"); assert n() == 2; look('both'); ev("()=>acts.tag('オーケストラ')"); ev("()=>acts.tag('室内楽')"); assert n() == 0 and '両方を持つ曲は、まだありません' in page.locator('.list').inner_text(); look('zero'); do('any'); assert n() == 6, n(); do('clear'); assert n() == 18
        # 曲の情報。AI の案は、選ぶまで入らない。自分で直した欄からは印が消える
        do('info:s0'); look('info'); assert ev("()=>songs[0].memo") == '終わりのホルンは前へ。'; do('take:memo'); assert ev("()=>songs[0].memo.startsWith('終わりのホルンは前へ。')&&songs[0].memo.includes('チェロ')"); do('cover:auto'); assert ev("()=>songs[0].src") == 'auto'; page.fill('[data-f=band]', '管弦楽（2管）'); page.keyboard.press('Tab'); assert ev("()=>!songs[0].by.band"); do('shut')
        # 候補は、選んだものだけが付く
        do('cands'); look('cands'); do('pick:s10:静かな曲'); do('apply'); assert ev("()=>songs[10].tags.includes('静かな曲')") is False and ev("()=>songs[17].tags.includes('第4回演奏会')"); do('yui'); look('yui'); do('shut')
        do('ask'); look('ask'); do('choose:view:rows'); do('shut'); assert page.locator('.rows .card').count() == 18; assert not errors, errors; small = ev("()=>[...document.querySelectorAll('#app button')].filter(e=>e.offsetWidth&&e.offsetHeight<36).map(e=>e.textContent)"); assert not small, small; print(name, 'OK')
    browser.close()
