"""PC で仕上げた音をスマホへ渡し、圏外で聴いて指示を書き、MCP で直して返すまで。
node tools/test_cloud.mjs --listen から呼ぶ（先に npm run build:mobile）。Worker・R2・SQLite はローカル、
曲は合成音だけの合成データ、保存先は一時フォルダー。KANADE_SHOTS に場所を入れると画面を残す。"""
import json, mimetypes, os, pathlib, shutil, socket, subprocess, sys, tempfile, time, urllib.request
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
from nav import compose_shelf, open_piece

ROOT = pathlib.Path(__file__).resolve().parent.parent
CLOUD = os.environ['KANADE_CLOUD'] + '/'
SHOTS = os.environ.get('KANADE_SHOTS')
SCORE = """key Dm
tempo 1 120
section 1-4 静かな入り
section 5-8 頂点
part slead name=主旋律
part spad name=響き
part sbass name=低音
@slead 1 {p} d5:4 e5 f5 a5 | g5:2 f5 | e5:4 d5 c5 e5 | d5:1 | {f} a5:4 bb5 c6 a5 | g5:2 a5 | f5:4 e5 d5 e5 | d5:1
@spad 1 {p} [d4 f4 a4]:1 | [c4 e4 g4]:1 | [c4 e4 a4]:1 | [d4 f4 a4]:1 | {f} [f4 a4 c5]:1 | [e4 g4 c5]:1 | [d4 f4 a4]:1 | [d4 f4 a4]:1
@sbass 1 {p} d2:1 | c2:1 | a1:1 | d2:1 | {f} f2:1 | c2:1 | d2:1 | d2:1"""


def main():
    home = pathlib.Path(tempfile.mkdtemp(prefix='kanade-listen-'))
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
    env = {**os.environ, 'KANADE_TEST_PORT': str(port), 'KANADE_VAULT': str(home / 'v'), 'KANADE_COMPOSE': str(home / 'p'), 'KANADE_SOUNDS': str(home / 's'), 'KANADE_DIST': str(ROOT / 'dist'), 'KANADE_CLOUD': CLOUD[:-1]}
    server = subprocess.Popen(['node', 'tools/serve.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL); origin = f'http://127.0.0.1:{port}'

    def mcp(tool, **args):
        lines = [dict(jsonrpc='2.0', id=1, method='initialize', params=dict(clientInfo=dict(name='claude-code'))), dict(jsonrpc='2.0', id=2, method='tools/call', params=dict(name=tool, arguments=args))]
        out = subprocess.run(['node', 'tools/compose-mcp.mjs'], cwd=ROOT, env=env, input='\n'.join(map(json.dumps, lines)).encode() + b'\n', capture_output=True).stdout.splitlines()
        r = json.loads(out[-1])['result']; assert not r.get('isError'), r
        return json.loads(r['content'][0]['text']) if r['content'][0]['text'][0] in '[{' else r['content'][0]['text']
    try:
        for _ in range(80):
            try: urllib.request.urlopen(origin + '/').read(); break
            except OSError: time.sleep(.1)
        with sync_playwright() as pw:
            edge = pw.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required']); errors = []

            def client(mobile, w, h):
                page = edge.new_context(viewport=dict(width=w, height=h), has_touch=mobile, service_workers='block').new_page(); page.set_default_timeout(12000); base = CLOUD if mobile else origin + '/'
                page.on('pageerror', lambda e: errors.append(str(e))); page.add_init_script("localStorage.setItem('kanade-device'," + json.dumps(os.environ['TEST_MOBILE' if mobile else 'TEST_PC']) + ')')
                page.lose = []

                def intercept(route):
                    url = route.request.url
                    if url.startswith('https://identitytoolkit'): return route.fulfill(json={'idToken': os.environ['TEST_JWT']}, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type'})
                    for rule in page.lose:
                        if rule[0] in url and rule[1] > 0:
                            rule[1] -= 1
                            if rule[2]: route.fetch()  # It arrived; only the answer is lost.
                            return route.abort()
                    if mobile and url.startswith(CLOUD) and '/api/' not in url:
                        f = ROOT / 'mobile' / (urlsplit(url).path[1:] or 'index.html'); return route.fulfill(path=f, content_type='text/javascript' if f.suffix == '.mjs' else mimetypes.guess_type(f)[0]) if f.is_file() else route.abort()
                    return route.continue_() if url.startswith((base, 'blob:', 'data:')) else route.abort()
                page.route('**/*', intercept); page.goto(base); page.wait_for_selector('#top [data-do]'); return page
            signin = lambda p: p.evaluate("async()=>{const m=await import('./sync.mjs');await m.login('fixture@example.invalid','synthetic')}")

            def until(page, js, seconds=25, what=''):
                end = time.time() + seconds
                while time.time() < end:
                    r = page.evaluate(js)
                    if r: return r
                    page.wait_for_timeout(120)
                raise AssertionError('待っても変わらない ' + (what or js[:140]))
            piece = mcp('start_piece', title='合成の夜明け', text=SCORE)['piece']
            pc = client(False, 1440, 900); signin(pc); relay = lambda force='undefined': pc.evaluate("async f=>{const m=await import('./sound-send.mjs');m.relay.quiet=0;await m.relay(f??undefined);return [...m.work.values()].map(w=>w.error??w.text)}", None if force == 'undefined' else force)
            shot = lambda page, n: SHOTS and page.screenshot(path=f'{SHOTS}/c4-{n}.png')
            # ---- PC → cloud: the line breaks on a part, then the last answer is lost.
            open_piece(pc, piece)
            pc.lose = [['/api/soundpart/', 1, False], ['/api/soundfinish/', 1, True]]
            pc.click('#compose [data-c=phone]'); pc.wait_for_selector('#phonePanel [data-p=send]:enabled'); pc.click('#phonePanel [data-p=send]')
            pc.wait_for_selector('#phonePanel .bad', timeout=30000); relay(); relay()
            expect(pc.locator('#phonePanel')).to_contain_text('スマホの受け取り待ち', timeout=15000); shot(pc, 'pc-send')
            sounds = pc.evaluate("async()=>(await import('./sound-send.mjs')).cloudSounds({fresh:true})"); assert len(sounds['sounds']) == 1 and sounds['phones'] == 1, sounds
            # ---- The phone fetches it. The first try breaks off, the acknowledgement is lost once.
            ph = client(True, 390, 844); ph.lose = [['/api/soundget/', 1, False], ['/api/soundgot/', 1, True]]; signin(ph)
            compose_shelf(ph); store = "(await import('./listen-store.mjs'))"
            sync = lambda: ph.evaluate("async()=>{const {openLibrary}=await import('./storage.mjs'),m=await import('./listen-store.mjs'),db=await openLibrary();await m.sync(db);await m.sync(db);db.close();return m.status.error}")
            sync(); sync(); ph.wait_for_selector('.piece [data-do^="piece:"]'); expect(ph.locator('.piece')).to_contain_text('第1版'); assert sync() == ''
            sounds = pc.evaluate("async()=>(await import('./sound-send.mjs')).cloudSounds({fresh:true})"); assert sounds['sounds'][0]['state'] == 'taken' and sounds['used'] == 0, sounds; shot(ph, 'home')
            # ---- Out of range: listen with the score, write in two places without stopping.
            ph.context.set_offline(True); ph.click('.piece [data-do^="piece:"]'); ph.wait_for_selector('.lview canvas'); ph.click('[data-l="sound:final"]'); S = "async()=>{const {S,audio}=(await import('./listen.mjs')).inspect();return "
            d = ph.evaluate(S + 'audio.duration}'); assert abs(d - 20.5) < .6, d; ph.click('[data-l=play]'); until(ph, S + 'audio.currentTime>.6}'); shot(ph, 'score')
            ph.click('[data-l="bar:5"]'); until(ph, S + 'audio.currentTime>=7.98&&S.bar===5}')
            (ph.click('[data-l=list]') if ph.locator('.lnotes[hidden]').count() else None, ph.click('[data-l=write]')); expect(ph.locator('.lsheet b').first).to_contain_text('第5小節'); ph.click('.lsheet [data-l="to:1"]'); ph.click('.lsheet [data-l="quick:0"]'); ph.click('.lsheet summary'); ph.click('.lsheet [data-l="who:slead"]'); assert ph.input_value('.lsheet textarea') == 'もっと静かに'
            assert not ph.evaluate(S + 'audio.paused}'), '書いている間も止まらない'; shot(ph, 'write'); ph.click('.lsheet [data-l=save]')
            (ph.click('[data-l=list]') if ph.locator('.lnotes[hidden]').count() else None, ph.click('[data-l=write]')); ph.fill('.lsheet textarea', '最後はもう少し長く'); ph.click('.lsheet [data-l^="sect:"]'); ph.click('.lsheet [data-l=save]'); ph.wait_for_selector('.lsheet', state='hidden')
            (ph.click('[data-l=list]') if ph.locator('.lnotes[hidden]').count() else None, ph.click('[data-l=write]')); ph.fill('.lsheet textarea', '書きかけの言葉')
            # ---- A tap on the staves goes to that bar; a part's own sheet turns by itself.
            ph.click('.lsheet [data-l=hide]'); box = ph.locator('.lview canvas').bounding_box(); ph.touchscreen.tap(box['x'] + box['width'] * .8, box['y'] + 120); assert ph.evaluate(S + 'audio.currentTime}') >= 9.9
            ph.click('[data-l=layout]'); ph.select_option('[data-l=part]', 'spad'); assert ph.evaluate(S + "[S.layout,S.part].join()}") == 'part,spad'; ph.click('[data-l=dark]'); shot(ph, 'part-dark')
            assert ph.evaluate("()=>document.body.scrollWidth<=innerWidth&&[...document.querySelectorAll('#listen .lkeys button')].every(b=>b.getBoundingClientRect().right<=innerWidth&&b.offsetHeight>=44)")
            ph.reload(); ph.wait_for_selector('#top [data-do]'); compose_shelf(ph); ph.click('.piece [data-do^="piece:"]'); ph.wait_for_selector('.lview canvas')
            (ph.click('[data-l=list]') if ph.locator('.lnotes[hidden]').count() else None, ph.click('[data-l=write]')); assert ph.input_value('.lsheet textarea') == '書きかけの言葉'; ph.click('.lsheet [data-l=hide]'); ph.click('[data-l=list]'); assert ph.locator('.lnote.device').count() == 2; shot(ph, 'notes-offline')
            # ---- Back in range: the first answer is lost, so the same words are sent twice.
            ph.context.set_offline(False); ph.lose = [['/api/soundnote/', 1, True]]; signin(ph); sync(); sync(); expect(ph.locator('.lnote.cloud')).to_have_count(2)
            relay(); relay(); sync(); expect(ph.locator('.lnote.pc')).to_have_count(2)
            asked = [r for p in mcp('list_pieces') for r in p['requests']]; assert len(asked) == 2, asked
            one, two = asked; assert (one['text'], one['from'], one['to'], one['parts'], one['heardVersion']) == ('もっと静かに', 5, 6, ['slead'], 1), one; assert two['section'] == '頂点' and (two['from'], two['to']) == (5, 8), two
            pc.click('#compose dialog [data-c=shut]'); pc.evaluate("()=>document.querySelector('#compose [data-c=\"side:ai\"]')?.click()"); until(pc, "()=>document.querySelectorAll('#compose .cside .hint').length===2", what='PC の一覧'); shot(pc, 'pc-asks')
            # ---- Written again after it reached the PC; one more written and taken back.
            ph.locator('.lnote [data-l^=edit]').last.click(); ph.fill('.lsheet textarea', 'もっと静かに。弱音器で'); ph.click('.lsheet [data-l=save]'); sync(); relay(); asked = mcp('list_pieces')[0]['requests']; assert [r['text'] for r in asked if r['id'] == one['id']] == ['もっと静かに。弱音器で'] and len(asked) == 2, asked
            # ---- Claude works through MCP and answers; the answer and the new sound come back.
            base = mcp('read', piece=piece, outline=True)['version']; v = mcp('transform', piece=piece, base=base, op='louder', select=dict(parts=['slead'], **{'from': 5, 'to': 6}), args=dict(by=-20), summary='主旋律を静かに')
            for r in asked: mcp('finish_request', piece=piece, request=r['id'], reply='主旋律を2段階下げました' if r['id'] == one['id'] else '終わりを保ちました')
            relay(); sync(); ph.wait_for_selector('.lnew:not([hidden])'); expect(ph.locator('.lnote.done')).to_have_count(0) if ph.locator('.lnotes[hidden]').count() else None
            ph.click('[data-l=list]'); expect(ph.locator('.lnote.done')).to_have_count(2); expect(ph.locator('.lnotes')).to_contain_text('主旋律を2段階下げました'); expect(ph.locator('.lnotes')).to_contain_text('この端末で聴けます'); shot(ph, 'answers'); ph.locator('[data-l=list]:visible').first.click()
            ph.click('.lnew [data-l=swap]'); until(ph, S + 'S.version===2}'); ph.click('[data-l=compare]'); until(ph, S + 'S.version===1&&S.older}'); shot(ph, 'before')
            assert pc.evaluate("async()=>(await import('./sound-send.mjs')).cloudSounds({fresh:true})")['used'] == 0
            left = ph.evaluate("async()=>{const r=await (await import('./sync.mjs')).cloud('soundnotes','{}');return (await r.json()).length}"); assert left == 0, left
            # ---- 「PC で仕上げて送って」, and removing it from the phone.
            ph.on('dialog', lambda d: d.accept()); ph.click('[data-l=close]'); ph.click('[data-do^=pieceMenu]'); ph.click('[data-do^=pieceForget]'); ph.wait_for_selector('[data-do^=pieceAsk]'); sync()
            ph.click('[data-do^=pieceAsk]'); sync(); relay(); relay(); expect(ph.locator('.piece-open:disabled')).to_be_visible(); sync(); ph.wait_for_selector('[data-do^=pieceGet],.piece [data-do^="piece:"]'); shot(ph, 'again')
            assert not errors, errors
            print('PC → スマホ → 圏外の試聴と指示 → MCP → 返事と新しい音　OK')
    finally:
        server.kill(); server.wait(); shutil.rmtree(home, ignore_errors=True)


if __name__ == '__main__': main()
