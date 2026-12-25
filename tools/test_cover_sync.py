"""版を変えずに付けた表紙と情報が、音を送り直さずにスマホへ届く。PC のサーバーとクラウド（tools/travel_cloud.mjs）を実際に動かす。
npm run build と npm run build:mobile の後に python tools/test_cover_sync.py。合成の曲と一時フォルダーだけを使う。"""
import json, os, pathlib, socket, subprocess, tempfile, time, urllib.error, urllib.request, warnings
from playwright.sync_api import sync_playwright, expect
from test_playback import WAV, serve
with warnings.catch_warnings(): warnings.simplefilter('ignore'); import fitz

ROOT = pathlib.Path(__file__).resolve().parent.parent; SHOTS = os.environ.get('KANADE_SHOTS'); PC, PHONE = 'a' * 64, 'c' * 64; SCORE = 'key C\ntempo 1 120\npart slead\n@slead 1 {mf} c5:4 d5 e5 g5 | c5:1'
# 前の版のスマホが、音だけを受け取った状態（情報も表紙もない）
SEED = '''async([list,score])=>{const {openLibrary,io}=await import('./storage.mjs'),{pack}=await import('./sound-parcel.mjs'),{parse,clock}=await import('./engine-notation.mjs'),db=await openLibrary(),P=parse(score),s=clock(P)(P.end)+1;for(const [piece,title,gone] of list){const file=await pack({piece,version:1,title,seconds:s,music:P,audio:wav(s,220)});await io(db,(a,f,t)=>{if(!gone)f.put(file,['listen',piece]);t.put({piece,id:'s'+piece,version:1,title,seconds:s,size:gone?0:file.size,at:new Date().toISOString(),words:'',older:null,...(gone?{gone:true}:{})},['listen',piece])})}db.close()}'''


def port():
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); return s.getsockname()[1]


def google(route):
    head = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST'}
    route.fulfill(status=204, headers=head) if route.request.method == 'OPTIONS' else route.fulfill(json=dict(idToken='owner', refreshToken='r', id_token='owner', refresh_token='r', expiresIn='3600', expires_in='3600'), headers=head)


home = pathlib.Path(tempfile.mkdtemp(prefix='kanade-cover-')); cp, sp = port(), port(); cloud = f'http://127.0.0.1:{cp}'; origin = f'http://127.0.0.1:{sp}/'
env = {k: v for k, v in os.environ.items() if not k.startswith('KANADE_')} | dict(KANADE_TEST_PORT=str(sp), KANADE_VAULT=str(home / 'v'), KANADE_COMPOSE=str(home / 'p'), KANADE_SOUNDS=str(home / 's'), KANADE_BACKUP=str(home / 'b'), KANADE_DIST=str(ROOT / 'dist'), KANADE_CLOUD=cloud, LOCALAPPDATA=str(home)); (home / 'v').mkdir()
running = [subprocess.Popen(['node', 'tools/travel_cloud.mjs', str(cp), PC, PHONE], cwd=ROOT, env=env, stdout=subprocess.DEVNULL), subprocess.Popen(['node', 'tools/serve.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL)]
post = lambda path, body=b'': urllib.request.urlopen(urllib.request.Request(cloud + path, data=body, method='POST'), timeout=5).read(); down = lambda on: post('/test/down', b'1' if on else b'0'); calls = lambda: json.loads(post('/test/calls')); old_cloud = [False]


def forward(route):
    q = route.request; h = {k: v for k, v in q.headers.items() if k in ('authorization', 'x-device', 'x-kanade', 'content-type')}
    if old_cloud[0] and '/api/about' in q.url: return route.fulfill(status=404)
    try:
        with urllib.request.urlopen(urllib.request.Request(cloud + q.url[q.url.index('/api/'):], data=q.post_data_buffer or b'', headers=h, method='POST'), timeout=8) as r: route.fulfill(status=r.status, body=r.read(), content_type='application/json')
    except urllib.error.HTTPError as e: route.fulfill(status=e.code, body=e.read())
    except Exception: route.abort()


def ai(*args):
    lines = [dict(jsonrpc='2.0', id=0, method='initialize', params=dict(clientInfo=dict(name='claude-code')))] + [dict(jsonrpc='2.0', id=i + 1, method='tools/call', params=dict(name='piece', arguments=a)) for i, a in enumerate(args)]
    return [json.loads(json.loads(o)['result']['content'][0]['text']) for o in subprocess.run(['node', 'tools/compose-mcp.mjs'], cwd=ROOT, env=env, input='\n'.join(map(json.dumps, lines)).encode() + b'\n', capture_output=True).stdout.splitlines()[1:]]


svg = lambda c: f'<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#{c}"/></svg>'
try:
    for u in (cloud + '/api/config', origin):
        for _ in range(80):
            try: urllib.request.urlopen(u, data=b'' if 'api' in u else None).read(); break
            except OSError: time.sleep(.1)
    one, two, lost, alone = [r['piece'] for r in ai(*[dict(action='start', title=t, text=SCORE) for t in ('表紙の曲', 'PDF の曲', '消した曲', '連携しない曲')])]
    doc = fitz.open(); doc.new_page(width=600, height=800).insert_text((60, 90), 'SYNTHETIC', fontsize=50); (home / 'x.pdf').write_bytes(doc.tobytes())
    with sync_playwright() as pw:
        edge = pw.chromium.launch(channel='msedge'); errors = []

        def window(url, key, **ctx):
            c = edge.new_context(**ctx); c.add_init_script(WAV + f"localStorage.setItem('kanade-device','{key}')"); c.route('https://*.googleapis.com/**', google); p = c.new_page(); p.set_default_timeout(9000); p.on('pageerror', lambda e: errors.append(str(e))); p.on('dialog', lambda d: d.accept())
            if key == PHONE: c.route('**/api/**', forward)
            p.goto(url); p.wait_for_selector('.studio,.piece,.shelf-head'); p.evaluate('()=>sessionStorage.clear()'); return p
        pc = window(origin, PC, viewport=dict(width=1280, height=820)); ph = window(serve('mobile').replace('bench', 'index.html'), PHONE, viewport=dict(width=402, height=800), has_touch=True, is_mobile=True); ph.evaluate(SEED, [[[one, '表紙の曲', False], [two, 'PDF の曲', False], [lost, '消した曲', True]], SCORE])
        for p in (pc, ph): p.reload(); p.wait_for_selector('.piece')
        login = lambda p: p.evaluate("async()=>{await (await import('./sync.mjs')).login('fixture@example.invalid','synthetic')}"); sync = lambda p: (p.evaluate("async()=>{const {openLibrary}=await import('./storage.mjs');await (await import('./about-share.mjs')).syncAbout(await openLibrary(),true)}"), p.wait_for_timeout(200)); api = lambda **x: pc.evaluate("async x=>{const {action,...r}=x;return (await import('./sound-send.mjs')).compose(action,r)}", x)
        card = lambda i: ph.locator(f'.piece[data-piece={i}]'); has = lambda i, k: ph.wait_for_function("([i,k])=>document.querySelector('.piece[data-piece='+i+'] img')?.src.startsWith(k)", arg=[i, k]); shot = lambda p, n: SHOTS and p.screenshot(path=f'{SHOTS}/coversync-{n}.png'); mark = lambda c: '%23' + c
        for i in (one, two, lost): api(action='phoneSet', piece=i, on=True); api(action='phoneSent', piece=i, version=1, parcel='x')
        login(pc); login(ph); sync(pc); sync(ph); has(one, 'data:image/png')
        # 版を変えずに、表紙・情報・PDF を付ける。音は送り直されない
        ai(dict(action='about', piece=one, about=dict(composer='架空 一郎', level=3, cover=svg('112233'), tags=['内緒の候補'])), dict(action='about', piece=two, about=dict(pdf=str(home / 'x.pdf'))), dict(action='about', piece=lost, about=dict(cover=svg('445566'))), dict(action='about', piece=alone, about=dict(memo='外へ出ない')))
        pc.reload(); pc.wait_for_selector(f'.piece[data-piece={two}] .paper img'); login(pc); sync(pc); sync(ph); has(one, 'data:image/svg+xml'); has(two, 'data:image/jpeg'); assert '架空 一郎' in card(one).inner_text() and '★★★☆☆' in card(one).inner_text(); shot(ph, 'phone')
        assert not any(op.startswith('soundbegin') for _, op in calls()), '音を送り直した'; assert not card(lost).count() or not card(lost).locator('.piece-open:enabled').count(), '消した曲が戻った'
        assert ph.evaluate("async i=>{const {openLibrary,io}=await import('./storage.mjs');return (await io(await openLibrary(),(s,f,t)=>t.get(['listen',i]))).gone}", lost) is True; ph.locator(f'[data-do="pieceMenu:{two}"]').click(); ph.wait_for_selector('#modal[open] .tagpick'); assert not ph.locator('#modal [data-do^="piecePdf:"]').count(), '許していない PDF が開ける'; ph.locator('#modal [data-do=close]').click()
        # 「同期と保存」に、届いたかが出る
        sync(pc); pc.locator('[data-do="syncAll"]:visible').first.click(); row = lambda t: pc.locator('.sync-song', has_text=t); expect(row('表紙の曲')).to_contain_text('表紙と情報　スマホに届いた'); assert '表紙と情報' not in row('連携しない曲').inner_text(); shot(pc, 'page')
        # つながらない間に何度も変えても、つながれば最後のものだけが届く
        down(True)
        for c in ('aa0000', '00aa00', '0000aa'): ai(dict(action='about', piece=one, about=dict(cover=svg(c))))
        sync(pc); sync(ph); expect(row('表紙の曲')).to_contain_text('あとで送ります'); down(False); n = len([1 for _, op in calls() if op == 'about']); sync(pc); sync(ph); has(one, 'data:image/svg+xml'); assert mark('0000aa') in card(one).locator('img').get_attribute('src'); sync(pc); expect(row('表紙の曲')).to_contain_text('スマホに届いた')
        # 画面で変えたときは、少し待つだけで送られる
        pc.locator('[data-do="library"]:visible').first.click(); pc.wait_for_selector('.piece'); pc.locator(f'[data-do="pieceMenu:{one}"]').click(); pc.wait_for_selector('.about-form'); pc.fill('[data-about=composer]', '架空 二郎'); pc.keyboard.press('Tab'); pc.wait_for_timeout(3600); sync(ph); expect(card(one)).to_contain_text('架空 二郎'); pc.locator('#modal [data-do=close]').click()
        # 連携をやめると、クラウドから消える。スマホにある分は残る。クラウドが古くても壊れない
        api(action='phoneSet', piece=one, on=False); sync(pc); left = json.loads(urllib.request.urlopen(urllib.request.Request(cloud + '/api/about', data=b'{"since":0}', headers={'authorization': 'Bearer owner', 'x-device': PHONE}, method='POST')).read())['rows']; assert {r['piece'] for r in left} == {two, lost} and '内緒' not in json.dumps(left, ensure_ascii=False) and '外へ出ない' not in json.dumps(left, ensure_ascii=False); sync(ph); has(one, 'data:image/svg+xml')
        old_cloud[0] = True; sync(ph); has(two, 'data:image/jpeg'); ph.reload(); ph.wait_for_selector('.piece'); has(one, 'data:image/svg+xml'); assert '架空 二郎' in card(one).inner_text()
        assert all(p.poll() is None for p in running) and not errors, errors; print('OK'); edge.close()
finally:
    for p in running: p.kill()
