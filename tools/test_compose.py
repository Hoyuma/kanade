"""作曲モードを実際の画面で通す。隔離した保存先を使う。npm run build の後に実行。
KANADE_SHOTS に場所を入れると画面を残す。録音素材がないときは音の確認を省く。"""
import json, os, pathlib, shutil, socket, subprocess, sys, tempfile, time, traceback, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright

# KANADE_TEST_ROOT で、配布物の runtime フォルダーをそのまま試せる。
ROOT = pathlib.Path(os.environ.get('KANADE_TEST_ROOT', pathlib.Path(__file__).resolve().parent.parent))
SHOTS = os.environ.get('KANADE_SHOTS')
SOUNDS = pathlib.Path(os.environ.get('KANADE_SOUNDS', pathlib.Path.home() / 'KanadeSounds'))


def flow(size):
    name, w, h = size
    home = pathlib.Path(tempfile.mkdtemp(prefix='kanade-compose-'))
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
    env = {**os.environ, 'KANADE_TEST_PORT': str(port), 'KANADE_VAULT': str(home / 'vault'), 'KANADE_COMPOSE': str(home / 'pieces'), 'KANADE_EXPORT': str(home / 'music'),
           'KANADE_DIST': os.environ.get('KANADE_DIST', str(ROOT / 'dist')), 'CLAUDE_CONFIG_DIR': str(home / 'claude'), 'CODEX_HOME': str(home / 'codex')}
    server = subprocess.Popen(['node', 'tools/serve.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL)
    said = []
    origin = f'http://127.0.0.1:{port}'

    def api(**body):
        r = urllib.request.Request(origin + '/vault/compose', json.dumps(body).encode(), {'x-kanade': '1', 'origin': origin})
        return json.loads(urllib.request.urlopen(r).read())

    def mcp(tool, **args):
        lines = [dict(jsonrpc='2.0', id=1, method='initialize', params=dict(clientInfo=dict(name='claude-code', title='Claude Code'))), dict(jsonrpc='2.0', id=2, method='tools/call', params=dict(name=tool, arguments=args))]
        out = subprocess.run(['node', 'tools/compose-mcp.mjs'], cwd=ROOT, env=env, input='\n'.join(map(json.dumps, lines)).encode() + b'\n', capture_output=True).stdout.splitlines()
        return json.loads(out[-1])['result']
    try:
        for _ in range(80):
            try: urllib.request.urlopen(origin + '/').read(); break
            except OSError: time.sleep(.1)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required'])
            page = browser.new_context(viewport=dict(width=w, height=h), has_touch=name != 'pc').new_page()
            page.set_default_timeout(8000)
            errors = []; page.expose_function('told', said.append); page.add_init_script("new MutationObserver(l=>{for(const m of l)if(m.target.classList?.contains('toast'))told(m.target.textContent)}).observe(document,{subtree:true,childList:true})")
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and '404' not in m.text else None)
            shot = lambda n: SHOTS and page.screenshot(path=f'{SHOTS}/c2-{name}-{n}.png')
            state = lambda js: page.evaluate("async()=>{const S=(await import('./compose.mjs')).inspect();return (" + js + ")}")
            def press(op):
                try: page.locator(f'#compose [data-c="{op}"]:visible').first.click(timeout=4000)
                except Exception: shot('failed'); raise
            def until(js, seconds=8):
                """The page forbids eval, so look again from here instead."""
                end = time.time() + seconds
                while time.time() < end:
                    r = page.evaluate(js)
                    if r: return r
                    page.wait_for_timeout(60)
                raise AssertionError('待っても変わらない ' + js[:120])
            saved = lambda: until("document.querySelector('#compose .state')?.textContent.startsWith('保存済み')")
            page.goto(origin); page.wait_for_selector('#top [data-do]')
            enter = lambda: (page.wait_for_selector('#top [data-do="compose"]', state='attached'), page.evaluate("document.querySelector('#top [data-do=\"compose\"]').click()"))
            enter()
            page.wait_for_selector('#compose .home'); shot('home')
            page.fill('#nTitle', 'まっさらの曲'); page.select_option('#nKey', 'Dm'); page.select_option('#nMeter', '3/4'); page.fill('#nBars', '9')
            press('band:弦楽四重奏'); press('create')
            page.wait_for_selector('#compose .rollbox'); saved()
            assert state('[S.piece.title,S.piece.parts.length,S.piece.bars,S.piece.key.fifths].join()') == 'まっさらの曲,4,9,-1'
            piece = state('S.id')
            # Place three notes with the pointer, one of them drawn longer.
            roll = page.locator('#compose .rollscroll canvas')
            def spot(beat, midi):
                """Screen position of a beat of the first bars and a pitch."""
                box = roll.bounding_box(); kw = 48 if w <= 860 else 60
                span = state('(S.piece.starts[Math.min(S.piece.bars,S.bar+S.span-1)+1]-S.piece.starts[S.bar])/10080')
                hi = 103; rh = (box['height'] - 20) / (103 - 55 + 1)
                return box['x'] + kw + (beat + .1) / span * (box['width'] - kw), box['y'] + 20 + (hi - midi + .5) * rh
            def drag(a, b):
                page.mouse.move(*a); page.mouse.down(); page.mouse.move(*b, steps=6); page.mouse.up()
            page.evaluate("()=>{document.querySelector('#compose .rollscroll').scrollTop=20+(103-80)*0}")
            view = page.locator('#compose .rollscroll').bounding_box()
            page.evaluate("y=>{const e=document.querySelector('#compose .rollscroll');e.scrollTop=y}", (103 - 82) * ((roll.bounding_box()['height'] - 20) / 49))
            page.mouse.click(*spot(0, 74)); page.mouse.click(*spot(.5, 76)); a, b = spot(1, 77), spot(2.4, 77); drag(a, b)
            assert state('S.piece.parts[0].notes.map(n=>[n.midi,n.at/10080,n.dur/10080].join(":")).join(" ")') == '74:0:0.5 76:0.5:0.5 77:1:1.5', state('JSON.stringify(S.piece.parts[0].notes)')
            # Move by dragging, then undo and redo.
            drag(spot(0, 74), spot(0, 72)); assert state('S.piece.parts[0].notes[0].midi') == 72
            page.keyboard.press('Control+z'); assert state('S.piece.parts[0].notes[0].midi') == 74
            page.keyboard.press('Control+y'); assert state('S.piece.parts[0].notes[0].midi') == 72
            # A curve of loudness, an articulation, a mark.
            lane = page.locator('#compose .lane').bounding_box(); y = lambda v: lane['y'] + lane['height'] * v
            drag((lane['x'] + 70, y(.85)), (lane['x'] + lane['width'] - 8, y(.15)))
            assert state('S.piece.parts[0].dynamics.length') >= 3
            page.mouse.click(*spot(1.2, 77))
            if w <= 860 and page.locator('#compose .cside.low').count(): press('low')
            press('art:pizz'); press('sign:accent')
            assert state('S.piece.parts[0].notes[2].art+S.piece.parts[0].notes[2].accent') == 'pizz1'
            shot('roll'); saved()
            # Step entry from the computer keyboard into another part.
            press('part:vc'); press('record'); press('recStep')
            state('S.at=0'); state('S.octave=48')
            for k in 'adg': page.keyboard.press(k)
            page.keyboard.press('Space'); page.keyboard.press('k'); page.keyboard.press('Escape')
            assert state('S.piece.parts.find(p=>p.id==="vc").notes.map(n=>[n.midi,n.at/10080].join(":")).join(" ")') == '48:0 52:0.5 55:1 60:2', state('JSON.stringify(S.piece.parts[3].notes)')
            saved()
            # Someone else writes another part meanwhile; both stay, and undo takes back only ours.
            v = state('S.version')
            r = mcp('write', piece=piece, base=v, text='@vla 1 {leg p} a3:2. | bb3:2.\nmix vla gain=2', summary='内声を足す'); assert not r.get('isError'), r
            page.locator('#compose .cview').click(position=dict(x=w * .3, y=8)) if False else None
            until("async()=>{const S=(await import('./compose.mjs')).inspect();return S.piece.parts.find(p=>p.id==='vla').notes.length===2}", 9)
            page.keyboard.press('Control+z'); saved()
            assert state('S.piece.parts.find(p=>p.id==="vc").notes.length') == 3 and state('S.piece.parts.find(p=>p.id==="vla").notes.length') == 2
            # The same part from both sides: the user is asked, nothing is lost.
            state('clearTimeout(S.timer)'); v = state('S.version')
            mcp('write', piece=piece, base=v, text='@vc 1 c3:2.', summary='低音を書き直す')
            page.evaluate("async()=>{const m=await import('./compose.mjs');m.inspect().timer=0}")
            press('part:vc'); state('S.sel=new Set(S.piece.parts.find(p=>p.id==="vc").notes.slice(0,1).map(n=>n.id))'); page.locator('#compose .cview').focus(); page.keyboard.press('ArrowUp')
            got = until("async()=>{const S=(await import('./compose.mjs')).inspect();return S.clash?'clash':S.version>%d&&!S.dirty?'joined':''}" % v, 10)
            if got == 'clash': press('keepMine'); saved(); assert state('S.piece.parts.find(p=>p.id==="vc").notes[0].midi') == 49
            # A locked part is refused to the AI and to the hand.
            if w > 860:
                press('lock:vln1'); until("document.querySelector('[data-c=\"lock:vln1\"]').getAttribute('aria-pressed')==='true'")
                r = mcp('write', piece=piece, base=state('S.version'), text='@vln1 1 d5:2.', summary='x'); assert r.get('isError') and '固定' in r['content'][0]['text']
                n = state('S.piece.parts[0].notes.length'); press('part:vln1'); press('view:roll'); page.mouse.click(*spot(3.2, 79)); assert state('S.piece.parts[0].notes.length') == n
                press('lock:vln1')
            # A sound sent by the AI: heard, kept, played as a part, and protected while in use.
            r = mcp('make_sound', name='硝子の鐘', patch=dict(osc=[dict(wave='sine')], fm=[dict(to=0, ratio=3, index=2, decay=.4)], amp=dict(a=.001, d=1, s=0, r=.4)), range=[48, 96]); assert not r.get('isError'), r
            made = json.loads(r['content'][0]['text'])['inst']
            if w > 860:
                press('add'); page.wait_for_selector(f'[data-c="tryIt:{made}"]'); shot('sounds'); press('tryIt:' + made); press('keepIt:' + made); page.wait_for_selector(f'[data-c="keepIt:{made}"]', state='detached')
                press('addYes:' + made); assert state('S.piece.parts.at(-1).inst') == made or state('S.piece.parts.some(p=>p.inst==="' + made + '")'); saved()
                try: api(action='dropSound', sound=made); raise AssertionError('使っている音を片付けられた')
                except urllib.error.HTTPError: pass
                press('jump:6'); press('addYes:saws'); press('addYes:kitr'); page.locator('#compose dialog .added').nth(2).wait_for(); shot('added'); press('shut'); saved()
                for view in ('roll', 'score', 'mix'): press('view:' + view)
                shot('electro')
            # Request to Claude, answered through the tools.
            press('view:form'); 
            if w <= 860 and page.locator('#compose .cside.low').count(): press('low')
            page.fill('#say', '最後をもっと静かに'); press('ask'); page.wait_for_selector('#compose .hint')
            req = json.loads(mcp('read', piece=piece, outline=True)['content'][0]['text'])['userRequests'][0]
            assert req['text'] == '最後をもっと静かに'; mcp('finish_request', piece=piece, request=req['id'], reply='最後の2小節を弱くしました。')
            page.wait_for_selector('#compose .hint.done', timeout=8000); shot('form')
            # Both readings of the score.
            press('view:score'); assert page.locator('#compose .cview canvas').get_attribute('aria-label').startswith('スコア譜'); shot('full')
            press('set:layout:part'); assert 'パート譜' in page.locator('#compose .cview canvas').get_attribute('aria-label'); shot('part')
            before = state('S.part'); press('turn:1'); assert state('S.part') != before
            press('set:pitch:concert'); assert state('S.pitch') == 'concert'; press('set:pitch:written')
            # The page to be printed: shown as it will be saved, then saved.
            sounds_same = state('JSON.stringify(S.piece.parts.map(p=>p.notes))'); press('paper'); ready = "document.querySelector('.psheet canvas')&&!document.querySelector('.psheet.wait')"
            until(ready, 20); shot('paper-score')
            page.click('[data-p="what:one"]'); until("document.querySelector('.psheet canvas')?.getAttribute('aria-label')?.startsWith('総譜')===false&&!document.querySelector('.psheet.wait')", 20)
            page.select_option('[data-w="part"]', 'vla'); page.select_option('[data-w="own.pitch"]', 'F'); page.wait_for_timeout(400); until(ready, 20)
            assert state('S.piece.parts.find(p=>p.id==="vla").pitch') == 'F' and state('JSON.stringify(S.piece.parts.map(p=>p.notes))') == sounds_same
            page.click('[data-p="real:1"]'); page.wait_for_timeout(300); until(ready, 20); wide_mm = page.locator('.psheet canvas').bounding_box()['width'] / 96 * 25.4; assert abs(wide_mm - 210) < 1, wide_mm; shot('paper-part')
            page.click('[data-p="real:0"]'); page.wait_for_timeout(300); until(ready, 20)
            page.click('[data-p="what:all"]'); page.wait_for_timeout(300); until(ready, 20); page.click('[data-p="pdf"]'); until("document.querySelector('.pdone').textContent.startsWith('保存しました')", 30)
            page.click('[data-p="xml"]'); until("document.querySelector('.pdone').textContent.includes('.musicxml')", 20)
            made_files = list((home / 'music').rglob('*')); pdfs = [f for f in made_files if f.suffix == '.pdf']; assert pdfs and pdfs[0].read_bytes()[:5] == b'%PDF-' and any(f.suffix == '.musicxml' for f in made_files), made_files
            press('shut'); saved()
            press('view:mix'); shot('mix')
            for view in ('form', 'score', 'roll', 'mix'):
                press('view:' + view); assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), (name, view)
                assert page.locator('#compose .cview').bounding_box()['height'] > h * .3, (name, view)
            # Settings, then everything again after a reload.
            if w > 860:
                press('settings'); page.fill('#sTitle', '改めた曲'); page.fill('#sectionRows input' if page.locator('#sectionRows input').count() else '#sBars', '12' if not page.locator('#sectionRows input').count() else '1')
                press('row:section'); press('settingsYes'); assert state('S.piece.title+S.piece.bars') == '改めた曲12'
            saved(); whole = state('JSON.stringify(S.piece)')
            page.wait_for_timeout(100); page.on('dialog', lambda d: d.accept()); page.reload(); enter(); page.wait_for_selector('#compose .cbody')
            assert state('JSON.stringify(S.piece)') == whole
            if (SOUNDS / 'ready' / 'index.json').exists():
                press('play'); until("['final','draft'].some(k=>document.querySelector('.ckind')?.classList.contains(k))", 16)
                until("document.querySelector('.ckind').classList.contains('final')||document.querySelector('.ckind').textContent==='停止中'", 41)
                r = api(action='render', piece=piece, version=state('S.version'), mute=[]); assert r['state'] == 'ready', r
                if page.locator('.ckind.final').count(): press('play')
            # Back to the older modes, unchanged.
            if w > 860: press('leave:practice'); page.wait_for_selector('#compose', state='hidden'); assert page.locator('#top .modes .on').inner_text() == '練習'
            assert not errors, errors
            browser.close()
        return name + ' OK'
    except Exception as e:
        raise RuntimeError(f'{name}: {said[-1:]} {e}'.splitlines()[0] + f' 行 {traceback.extract_tb(e.__traceback__)[0].lineno}') from None
    finally:
        server.kill(); server.wait(); shutil.rmtree(home, ignore_errors=True)


if __name__ == '__main__':
    with ThreadPoolExecutor(3) as pool:
        failed = False
        for job in [pool.submit(flow, size) for size in [('pc', 1440, 860), ('tab', 820, 1180), ('sp', 390, 844)]]:
            try: print(job.result())
            except Exception: failed = True; print('✖', sys.exc_info()[1])
    sys.exit(failed)
