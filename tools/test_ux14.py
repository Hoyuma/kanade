"""画面案14（音楽棚と曲の画面の統合）の操作確認。導入済みの Edge を使う。"""
import functools, http.server, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{server.server_port}/docs/design/UX14.html'
shots = sys.argv[1] if len(sys.argv) > 1 else None
sizes = [('pc', 1440, 860), ('tab', 820, 1180), ('tabh', 1180, 820), ('sp', 390, 844), ('sps', 360, 640)]

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required'])
    for name, w, h in sizes:
        page = browser.new_context(viewport={'width': w, 'height': h}, has_touch=name != 'pc').new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        shot = lambda k: page.wait_for_timeout(250) or (shots and page.screenshot(path=f'{shots}/{name}-{k}.png'))
        do = lambda op: page.locator(f'[data-do="{op}"]:visible').first.click()
        fits = lambda: page.evaluate("[...document.querySelectorAll('#body .top>*,#body .keys>*,#body .main>*,#body .song')].filter(e=>e.offsetWidth&&(e.getBoundingClientRect().right>innerWidth+1)&&!e.matches('.folders')).map(e=>e.className+e.textContent.slice(0,20))")
        page.goto(url)
        shot('shelf'); assert not fits(), (name, fits())
        assert page.locator('.card').count() == 5
        do('filter:off'); assert page.locator('.card').count() == 2
        do('filter:all'); do('folder:バンド'); assert page.locator('.card').count() == 2
        do('folder:all'); do('card:c5'); shot('card')
        do('move:c5:吹奏楽'); assert page.locator('.sheet').is_visible(), '選んだら閉じた'
        do('shut'); do('kind:score'); assert page.locator('.card').count() == 4; shot('scores')
        do('kind:compose'); do('sync'); shot('sync'); assert not fits(), (name, fits())
        do('finish'); page.wait_for_timeout(5200)
        assert '第13版' in page.locator('.song').first.inner_text()
        do('kind:score')
        do('shelf'); do('open:s1'); shot('song'); assert not fits(), (name, fits())
        # 押した小節へ。止まっているときは鳴らない
        page.evaluate("V.part='vln1';draw()")
        box = page.locator('.leaf>div').first.bounding_box()
        spot = page.evaluate('(()=>{const q=P.list[0].p[2];return [(q[2]+q[3])/2*P.k,(q[4]+q[5])/2*P.k,q[0]]})()')
        page.mouse.click(box['x'] + spot[0], box['y'] + spot[1])
        assert page.evaluate('[T.on,barAt(secTick(T.at+.001))]') == [False, spot[2]], (name, '小節を選べない')
        # 送る
        if page.evaluate('P.leaves.length') > 1:
            page.evaluate('turn(1)'); page.wait_for_timeout(700)
            assert page.evaluate('P.at') == 1, (name, 'めくれない')
            # 再生中に自分でめくると追従を止め、戻れる
            do('play'); page.wait_for_timeout(500); page.evaluate('turn(1)'); page.wait_for_timeout(700)
            assert page.locator('.back').is_visible(); do('return'); page.wait_for_timeout(700)
            assert page.evaluate('P.at===find(secTick(now())).i'); do('play')
        # 素早い連打の後は、最後の操作の状態になる
        page.evaluate("for(let i=0;i<41;i++){acts.play();acts.jump(i%3?1:-1);acts.sect(i%2?1:-1)}")
        assert page.evaluate('T.on&&!!T.run'); page.evaluate('acts.play()')
        a = page.evaluate('now()'); page.wait_for_timeout(300)
        assert page.evaluate('[T.on,T.run,now()]') == [False, None, a], (name, '止まらない')
        do('sound:final'); do('play'); page.wait_for_timeout(3400)
        assert page.locator('.keys').is_hidden(), (name, '操作が隠れない'); shot('calm')
        page.mouse.click(w / 2, h / 2); page.wait_for_timeout(100); assert page.locator('.keys').is_visible()
        do('play'); do('sound:light')
        do('mode:write'); shot('write'); do('mode:practice')
        do('full'); shot('full'); do('unfull')
        do('shelf'); do('kind:compose'); do('open:c1'); do('mode:compose'); shot('compose')
        do('mode:practice'); page.select_option('#part', 'score'); shot('score')
        page.click('#ask'); shot('ask'); do('pick:tabs:bottom'); do('pick:mix:parts'); do('shut'); do('shelf'); shot('bottom')
        assert not errors, (name, errors)
        print(name, 'OK')
    browser.close()
