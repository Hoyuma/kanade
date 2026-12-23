"""新しい演奏の切り替え・前の版を聴く・好みの聴き比べを、実際の画面で通す。npm run build の後に実行。
録音素材を使わない曲（電子音）で確かめるので、素材がなくても動く。"""
import json, os, pathlib, shutil, socket, subprocess, sys, tempfile, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = os.environ.get('KANADE_SHOTS')
TEXT = 'title 好みの試し\nsound 1\nkey C\ntempo 1 120\npart slead\npart spad\npart kitn\n@slead 1 {leg mf} c5:4 d5 e5 g5 | a5:2 g5 | f5:4 e5 d5 c5 | d5:1 | c5:4 d5 e5 g5 | a5:2 c6 | b5:4 g5 d5 b4 | c5:1\n@spad 1 {p} [c4 e4 g4]:1 | [f4 a4 c5]:1 | [d4 f4 a4]:1 | [g3 b3 d4]:1 | [c4 e4 g4]:1 | [f4 a4 c5]:1 | [g3 b3 d4]:1 | [c4 e4 g4]:1\n@kitn 1 (kick:4 hat snare hat |)*8'


def flow(size):
    name, w, h = size
    home = pathlib.Path(tempfile.mkdtemp(prefix='kanade-taste-'))
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
    env = {**os.environ, 'KANADE_TEST_PORT': str(port), 'KANADE_VAULT': str(home / 'vault'), 'KANADE_COMPOSE': str(home / 'pieces'), 'KANADE_SOUNDS': str(home / 'none'), 'KANADE_DIST': str(ROOT / 'dist')}
    origin = f'http://127.0.0.1:{port}'
    server = subprocess.Popen(['node', 'tools/serve.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL)
    try:
        for _ in range(80):
            try: urllib.request.urlopen(origin + '/').read(); break
            except OSError: time.sleep(.1)
        lines = [dict(jsonrpc='2.0', id=1, method='tools/call', params=dict(name='piece', arguments=dict(action='start', title='好みの試し', text=TEXT)))]
        out = subprocess.run(['node', 'tools/compose-mcp.mjs'], cwd=ROOT, env=env, input=(json.dumps(lines[0]) + '\n').encode(), capture_output=True).stdout
        piece = json.loads(json.loads(out)['result']['content'][0]['text'])['piece']
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required'])
            page = browser.new_context(viewport=dict(width=w, height=h), has_touch=name != 'pc').new_page(); page.set_default_timeout(20000)
            errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
            page.goto(origin); page.wait_for_selector('#top [data-do]'); page.evaluate("id=>localStorage.setItem('kanade-compose',id)", piece)
            page.wait_for_selector('#top [data-do="compose"]', state='attached'); page.evaluate("document.querySelector('#top [data-do=\"compose\"]').click()")
            page.wait_for_selector('#compose .cside .seg')
            if name != 'pc' and page.locator('#compose .cside.low').count(): page.locator('#compose [data-c="low"]').click()
            page.locator('#compose [data-c="side:ai"]').click()
            state = lambda js: page.evaluate("async()=>{const S=(await import('./compose.mjs')).inspect();return (" + js + ")}")
            assert state('S.piece.sound??1') == 1
            page.locator('#compose [data-c="sound:2"]').click(); assert state('S.piece.sound') == 2
            page.wait_for_function("()=>document.querySelector('#compose .state')?.textContent.startsWith('保存済み')") if False else page.wait_for_timeout(1500)
            assert state('S.version') == 2, state('S.version')
            page.locator('#compose [data-c="hear:1"]').first.click(); page.wait_for_timeout(1500); assert state('S.hear') == 1
            page.locator('#compose [data-c="hear:1"]').first.click(); page.wait_for_timeout(300)
            page.locator('#compose [data-c="taste"]').click()
            for n in range(3):
                page.wait_for_selector('.tasteTwo'); assert page.locator('.tastePick button').first.is_disabled()
                page.locator('[data-t="a"]').click(); page.wait_for_timeout(300); page.locator('[data-t="b"]').click(); page.wait_for_timeout(300)
                if SHOTS and not n: page.screenshot(path=f'{SHOTS}/taste-{name}-ask.png')
                page.locator('[data-t="pick:a"]').click(); page.wait_for_selector('.tasteTable')
                assert f'{n + 1} 回' in page.locator('.tasteBody').inner_text()
                if n < 2: page.locator('[data-t="next"]').click()
            if SHOTS: page.screenshot(path=f'{SHOTS}/taste-{name}-learned.png')
            box = page.locator('#compose dialog').bounding_box(); assert box['x'] >= 0 and box['x'] + box['width'] <= w + 1
            for b in page.locator('#compose dialog button:visible').all(): assert b.bounding_box()['height'] >= 32
            assert len(json.loads((home / 'pieces' / 'taste.json').read_text('utf8'))['answers']) == 3
            page.locator('[data-t="forget"]').click(); page.wait_for_selector('.tasteBody >> text=消しました'); assert not (home / 'pieces' / 'taste.json').exists()
            assert not errors, errors
            browser.close()
        return name + ' OK'
    finally:
        server.terminate(); server.wait(); shutil.rmtree(home, ignore_errors=True)


if __name__ == '__main__':
    sizes = [('pc', 1440, 900), ('tablet', 820, 1180), ('phone', 390, 844)]
    with ThreadPoolExecutor(3) as pool: print(list(pool.map(flow, sizes)))
