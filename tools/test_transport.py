"""止める・動かす・また鳴らすを、実際の「作曲」の画面で何度も行う。合成音だけの合成曲と、一時フォルダーの保存先を使う。
npm run build の後に python tools/test_transport.py。--measure は数字だけを出す。"""
import json, os, pathlib, random, shutil, socket, subprocess, sys, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright
from nav import new_piece, open_piece

ROOT = pathlib.Path(__file__).resolve().parent.parent
BARS = 40
SCORE = 'key C\ntempo 1 120\nsection 1-20 前半\nsection 21-40 後半\npart slead\npart spad\npart sbass\n@slead 1 {mf} ' + ' | '.join(['c5:4 d5 e5 g5'] * BARS) + '\n@spad 1 {p} ' + ' | '.join(['[c4 e4 g4]:1'] * BARS) + '\n@sbass 1 {p} ' + ' | '.join(['c2:1'] * BARS)


def main():
    home = pathlib.Path(tempfile.mkdtemp(prefix='kanade-transport-')); measure = '--measure' in sys.argv; out = {}
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
    env = {**os.environ, 'KANADE_TEST_PORT': str(port), 'KANADE_VAULT': str(home / 'v'), 'KANADE_COMPOSE': str(home / 'p'), 'KANADE_SOUNDS': str(home / 's'), 'KANADE_EXPORT': str(home / 'm'), 'KANADE_DIST': str(ROOT / 'dist'), 'CLAUDE_CONFIG_DIR': str(home / 'c'), 'CODEX_HOME': str(home / 'x')}
    server = subprocess.Popen(['node', 'tools/serve.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL); origin = f'http://127.0.0.1:{port}'

    def mcp(tool, **args):
        lines = [dict(jsonrpc='2.0', id=1, method='initialize', params=dict(clientInfo=dict(name='claude-code'))), dict(jsonrpc='2.0', id=2, method='tools/call', params=dict(name=tool, arguments=args))]
        r = json.loads(subprocess.run(['node', 'tools/compose-mcp.mjs'], cwd=ROOT, env=env, input='\n'.join(map(json.dumps, lines)).encode() + b'\n', capture_output=True).stdout.splitlines()[-1])['result']; assert not r.get('isError'), r
        return json.loads(r['content'][0]['text'])
    try:
        for _ in range(80):
            try: urllib.request.urlopen(origin + '/').read(); break
            except OSError: time.sleep(.1)
        piece = mcp('start_piece', title='合成の往復', text=SCORE)['piece']
        with sync_playwright() as pw:
            edge = pw.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required']); page = edge.new_context(viewport=dict(width=1440, height=860)).new_page(); page.set_default_timeout(8000)
            errors = []; page.on('pageerror', lambda e: errors.append(str(e))); hold = {'ms': 0}

            def slow(route):
                if hold['ms']: time.sleep(hold['ms'] / 1000)
                route.continue_()
            page.route('**/vault/compose-sound', slow)
            page.goto(origin); open_piece(page, piece)
            at = lambda: page.evaluate("async()=>{const m=await import('./compose.mjs');return m.playing()}")   # {kind, position} 音の側の本当の位置（秒）
            play = lambda: page.locator('#compose [data-c=play]').click()

            def until(test, seconds=12):
                end = time.time() + seconds
                while time.time() < end:
                    r = at()
                    if test(r): return r
                    page.wait_for_timeout(40)
                raise AssertionError(('待っても変わらない', at()))
            play(); until(lambda r: r['kind'] == 'final', 40); play(); assert not at()['kind']   # 仕上げの音を用意しておく

            def drag(share, steps=12):
                b = page.locator('#compose .seek').bounding_box(); x = lambda k: b['x'] + 8 + (b['width'] - 16) * k; now = page.evaluate("()=>{const e=document.querySelector('#compose .seek');return e.value/e.max}")
                page.mouse.move(x(now), b['y'] + b['height'] / 2); page.mouse.down()
                for i in range(steps): page.mouse.move(x(now + (share - now) * (i + 1) / steps), b['y'] + b['height'] / 2); page.wait_for_timeout(20)
                page.wait_for_timeout(150); page.mouse.up()
            seconds = BARS * 2
            # 0　練習の軽い音。速さを変えて鳴らし、動かし、止める
            page.locator('#compose .modes [data-c="mode:practice"]').click(); wrong = []; play(); until(lambda r: r['kind'] == 'light', 20)
            for share in (.55, .15, .8):
                drag(share); page.wait_for_timeout(350); r = at(); wrong.append(round((r['position'] or -99) - share * BARS * 2, 1))
            page.locator('#compose [data-c=speed]').click(); page.locator('#compose [data-c=speed]').click(); a = at()['position']; page.wait_for_timeout(2000); out['practice_speed'] = round((at()['position'] - a) / 2, 2)
            play(); assert not at()['kind']; page.locator('#compose [data-c="way:final"]').click(); play(); until(lambda r: r['kind'] == 'final', 20); play(); out['practice'] = wrong; page.locator('#compose .modes [data-c="mode:compose"]').click()
            # 1　鳴らしたまま、つまみを動かして離す
            wrong = []
            play(); until(lambda r: r['kind'])
            for share in (.6, .2, .85, .4):
                drag(share); page.wait_for_timeout(350); r = at(); wrong.append(round((r['position'] or -99) - share * seconds, 1))
            play(); out['drag_playing'] = wrong
            # 2　止めて、動かして、また鳴らす
            wrong = []
            for share in (.5, .1, .75, .3):
                drag(share); play(); until(lambda r: r['kind']); page.wait_for_timeout(250); wrong.append(round(at()['position'] - share * seconds, 1)); play(); assert not at()['kind']
            out['drag_stopped'] = wrong
            # 3　音の準備中に動かす。準備を0.6秒かけさせる
            wrong = []; page.evaluate("()=>document.querySelector('#compose [data-c=\"mute:spad\"]').click()"); 
            for k, (share, ms, steps) in enumerate(((.7, 600, 4), (.25, 600, 4), (.8, 150, 30), (.35, 150, 30))):
                hold['ms'] = ms   # 後の2回は、つまみを持っている間に準備が終わる
                page.evaluate("p=>document.querySelector('#compose [data-c=\"mute:'+p+'\"]').click()", ('sbass', 'slead', 'spad', 'sbass')[k]); play(); page.wait_for_timeout(60); drag(share, steps); page.wait_for_timeout(200); until(lambda r: r['kind'], 30); page.wait_for_timeout(1500); r = at(); wrong.append(None if r['position'] is None else round(r['position'] - share * seconds, 1)); at()['kind'] and play()
            hold['ms'] = 0; out['drag_opening'] = wrong
            # 4　でたらめな操作を続けても、最後の操作のとおりになる
            rnd = random.Random(7); bad = 0
            for _ in range(5):
                for _ in range(14):
                    k = rnd.random()
                    if k < .5: page.evaluate("()=>document.querySelector('#compose [data-c=play]').click()")
                    else: page.evaluate("v=>{const e=document.querySelector('#compose .seek');e.value=v*e.max;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}))}", rnd.random() * .9)
                    page.wait_for_timeout(rnd.randint(0, 70))
                page.wait_for_timeout(700)
                if page.evaluate("()=>document.querySelector('#compose [data-c=play]').getAttribute('aria-label')") == '停止': page.evaluate("()=>document.querySelector('#compose [data-c=play]').click()")
                page.wait_for_timeout(500); bad += bool(at()['kind'])
            out['storm'] = bad
            # 5　直した直後（仮の音）に止めて鳴らし直すまでの時間
            out['errors'] = errors; print(json.dumps(out, ensure_ascii=False)); edge.close()
            if not measure:
                near = lambda l, a, b: all(x is not None and a <= x <= b for x in l)
                assert near(out['drag_playing'], -.8, 1.6) and near(out['drag_stopped'], -.8, 1.6) and near(out['drag_opening'], -.8, 4) and near(out['practice'], -.8, 1.6) and .72 < out['practice_speed'] < .88 and not out['storm'] and not errors, out
                print('OK')
    finally:
        server.kill(); server.wait(); shutil.rmtree(home, ignore_errors=True)


if __name__ == '__main__': main()
