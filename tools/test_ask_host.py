"""スマホから、ホストの PC の結にタグを頼む。PC のサーバーとクラウド（tools/travel_cloud.mjs）を実際に動かし、結だけ代わり（tools/fake_yui.py）を使う。
npm run build と npm run build:mobile の後に python tools/test_ask_host.py。持ち出し用 PC からは tools/test_travel.py。"""
import json, os, pathlib, socket, subprocess, sys, tempfile, time, urllib.error, urllib.request
from playwright.sync_api import sync_playwright, expect
from test_playback import WAV, serve

expect.set_options(timeout=16000)
ROOT = pathlib.Path(__file__).resolve().parent.parent; SHOTS = os.environ.get('KANADE_SHOTS'); PC, PHONE = 'a' * 64, 'c' * 64; SCORE = 'key C\ntempo 1 60\npart slead\n@slead 1 {p} c5:1 | c5:1'
SEED = '''async([list,score])=>{const {openLibrary,io}=await import('./storage.mjs'),{pack}=await import('./sound-parcel.mjs'),{parse,clock}=await import('./engine-notation.mjs'),db=await openLibrary(),P=parse(score),s=clock(P)(P.end)+1;for(const [piece,title] of list){const file=await pack({piece,version:1,title,seconds:s,music:P,audio:wav(s,220)});await io(db,(a,f,t)=>{f.put(file,['listen',piece]);t.put({piece,id:'s'+piece,version:1,title,seconds:s,size:file.size,at:new Date().toISOString(),words:'',older:null},['listen',piece])})}db.close()}'''


def port():
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); return s.getsockname()[1]


def google(route):
    head = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST'}
    route.fulfill(status=204, headers=head) if route.request.method == 'OPTIONS' else route.fulfill(json=dict(idToken='owner', refreshToken='r', id_token='owner', refresh_token='r', expiresIn='3600', expires_in='3600'), headers=head)


home = pathlib.Path(tempfile.mkdtemp(prefix='kanade-ask-')); cp, sp = port(), port(); cloud = f'http://127.0.0.1:{cp}'; origin = f'http://127.0.0.1:{sp}/'; mode = lambda m: (home / 'mode').write_text(m); mode('ok')
env = {k: v for k, v in os.environ.items() if not k.startswith('KANADE_')} | dict(KANADE_TEST_PORT=str(sp), KANADE_VAULT=str(home / 'v'), KANADE_COMPOSE=str(home / 'p'), KANADE_SOUNDS=str(home / 's'), KANADE_BACKUP=str(home / 'b'), KANADE_DIST=str(ROOT / 'dist'), KANADE_CLOUD=cloud, LOCALAPPDATA=str(home), KANADE_TAGGER=str(ROOT / 'tools/fake_yui.py'), KANADE_FAKE_YUI=str(home), KANADE_PYTHON=sys.executable); (home / 'v').mkdir()
running = [subprocess.Popen(['node', 'tools/travel_cloud.mjs', str(cp), PC, PHONE], cwd=ROOT, env=env, stdout=subprocess.DEVNULL), subprocess.Popen(['node', 'tools/serve.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL)]
bodies, old_cloud = [], [False]; runs = lambda: [json.loads(x) for x in (home / 'runs').read_text(encoding='utf8').splitlines()] if (home / 'runs').exists() else []


def forward(route):
    q = route.request; h = {k: v for k, v in q.headers.items() if k in ('authorization', 'x-device', 'x-kanade', 'content-type')}
    if '/api/tagask' in q.url:
        bodies.append(q.post_data)
        if old_cloud[0]: return route.fulfill(status=404)
    try:
        with urllib.request.urlopen(urllib.request.Request(cloud + q.url[q.url.index('/api/'):], data=q.post_data_buffer or b'', headers=h, method='POST'), timeout=8) as r: route.fulfill(status=r.status, body=r.read(), content_type='application/json')
    except urllib.error.HTTPError as e: route.fulfill(status=e.code, body=e.read())
    except Exception: route.abort()


try:
    for u in (cloud + '/api/config', origin):
        for _ in range(80):
            try: urllib.request.urlopen(u, data=b'' if 'api' in u else None).read(); break
            except OSError: time.sleep(.1)
    lines = [dict(jsonrpc='2.0', id=0, method='initialize', params={})] + [dict(jsonrpc='2.0', id=i + 1, method='tools/call', params=dict(name='piece', arguments=dict(action='start', title=t, text=SCORE))) for i, t in enumerate(('一つ目の曲', '二つ目の曲'))]
    one, two = [json.loads(json.loads(o)['result']['content'][0]['text'])['piece'] for o in subprocess.run(['node', 'tools/compose-mcp.mjs'], cwd=ROOT, env=env, input='\n'.join(map(json.dumps, lines)).encode() + b'\n', capture_output=True).stdout.splitlines()[1:]]
    with sync_playwright() as pw:
        edge = pw.chromium.launch(channel='msedge'); errors = []

        def window(url, key, **ctx):
            c = edge.new_context(**ctx); c.add_init_script(WAV + f"localStorage.setItem('kanade-device','{key}')"); c.route('https://*.googleapis.com/**', google)
            if key == PHONE: c.route('**/api/**', forward)
            return c
        def page_of(c, url):
            p = c.new_page(); p.set_default_timeout(15000); p.on('pageerror', lambda e: errors.append(str(e))); p.on('dialog', lambda d: d.accept()); p.goto(url); p.wait_for_selector('.studio,.piece,.shelf-head'); p.evaluate('()=>sessionStorage.clear()'); return p
        hc = window(origin, PC, viewport=dict(width=1280, height=820)); pc = page_of(hc, origin); purl = serve('mobile').replace('bench', 'index.html'); ph = page_of(window(purl, PHONE, viewport=dict(width=402, height=800), has_touch=True, is_mobile=True), purl); ph.evaluate(SEED, [[[one, '一つ目の曲'], [two, '二つ目の曲']], SCORE])
        login = lambda p: p.evaluate("async()=>{await (await import('./sync.mjs')).login('fixture@example.invalid','synthetic')}"); api = lambda p, **x: p.evaluate("async x=>{const {action,...r}=x;return (await import('./sound-send.mjs')).compose(action,r)}", x); serve_now = lambda: pc.evaluate("async()=>(await import('./tag-asks.mjs')).serveAsks()"); look = lambda: ph.evaluate("async()=>(await import('./tag-asks.mjs')).look()")
        for p in (pc, ph): p.reload(); p.wait_for_selector('.piece')
        do = lambda op: ph.locator(('#modal[open] ' if ph.locator('#modal[open]').count() else '') + f'[data-do="{op}"]:visible').first.click(); note = lambda t: expect(ph.locator('.about-wait.yui')).to_contain_text(t); shot = lambda n: SHOTS and ph.screenshot(path=f'{SHOTS}/ask-{n}.png')
        api(pc, action='phoneSet', piece=one, on=True); api(pc, action='phoneSet', piece=two, on=True)
        assert not ph.locator('[data-do=yuiTags]').count(), 'ログインしていないのに頼める'; login(ph); ph.wait_for_timeout(300); ph.reload(); ph.wait_for_selector('.piece'); login(ph); ph.evaluate("()=>dispatchEvent(new Event('online'))"); ph.locator('[data-shelf=turn]').click()
        # ホストが閉じている間に頼む。預かっていることと、待つ理由が出る。続けて押しても1つ
        pc.close(); do('yuiTags'); ph.wait_for_selector('.yui-pick'); t = ph.locator('#modal').inner_text(); assert '重くなります' in t and '2 曲' in t and 'およそ 1 分' in t, t; shot('ask'); ph.locator('#modal [data-do=yuiGo]').dblclick(); note('預かっています'); note('閉じているよう'); assert not ph.locator('[data-do=yuiTags]').count(); shot('wait'); assert ph.evaluate('document.documentElement.scrollWidth<=innerWidth')
        sent = [json.loads(b) for b in bodies if '"ask"' in b]; assert len(sent) == 1 and set(sent[0]['ask']) == {'id', 'pieces', 'pdf'} and sorted(sent[0]['ask']['pieces']) == sorted([one, two]), sent
        ph.reload(); ph.wait_for_selector('.piece'); login(ph); look(); note('預かっています'); do('yuiStop'); ph.wait_for_function("()=>!document.querySelector('.about-wait.yui')"); do('yuiTags'); ph.wait_for_selector('.yui-pick'); do('yuiGo'); note('預かっています')
        # ホストが開くと始まり、候補がスマホに届く
        mode('paced'); pc = page_of(hc, origin); pc.reload(); pc.wait_for_selector('.piece'); login(pc); note('考えています'); shot('work'); expect(pc.locator('.about-wait.yui')).to_contain_text('ほかの端末の頼みで'); note('候補ができました　2 曲'); expect(ph.locator('.about-wait:not(.yui)')).to_contain_text('2 曲にあります'); shot('done'); assert len(runs()) == 1, runs()
        do('yuiClose'); ph.wait_for_function("()=>!document.querySelector('.about-wait.yui')"); do('pieceTags'); ph.wait_for_selector('.about-cand'); assert ph.locator('.cand').count() == 4; ph.locator('.cand', has_text='静かな曲').first.click(); shot('cands'); do('pieceTagsPut'); ph.wait_for_function("()=>!document.querySelector('.about-wait')")
        # スマホで決めたことがホストに戻り、ホストでも二度聞かない。タグもそろう
        serve_now(); pc.wait_for_function("()=>!document.querySelector('.about-wait')"); state = lambda i: {k: v[0] for k, v in json.loads((home / 'p' / i / 'piece.json').read_text(encoding='utf8'))['about']['tags'].items()}; assert sorted(sum([list(state(i).values()) for i in (one, two)], [])) == ['no', 'no', 'no', 'yes'], (state(one), state(two))
        ph.evaluate("async()=>(await import('./tags.mjs')).syncTags()"); pc.evaluate("async()=>(await import('./tags.mjs')).syncTags()"); assert pc.evaluate("async()=>[...(await import('./tags.mjs')).book.songs('静かな曲')].length") == 1
        mode('ok')
        # 同じ曲をもう一度頼んでも、決めたことは聞かれない
        do('yuiTags'); ph.wait_for_selector('.yui-pick'); ph.locator('[value=all]').check(); do('yuiGo'); note('預かっています'); serve_now(); note('新しい候補はありません'); do('yuiClose'); ph.wait_for_function("()=>!document.querySelector('.about-wait')")
        # 動いている途中でやめる。ホストの結が片付く
        mode('slow'); do('yuiTags'); ph.wait_for_selector('.yui-pick'); ph.locator('[value=all]').check(); do('yuiGo'); note('預かっています'); serve_now(); look(); note('考えています'); do('yuiStop'); note('やめています'); ph.wait_for_function("()=>!document.querySelector('.about-wait.yui')", timeout=25000); assert (home / 'stopped').exists()
        # 失敗は理由と一緒に出る
        mode('error'); do('yuiTags'); ph.wait_for_selector('.yui-pick'); ph.locator('[value=all]').check(); do('yuiGo'); note('預かっています'); serve_now(); note('使用許可'); shot('error'); do('yuiClose'); ph.wait_for_function("()=>!document.querySelector('.about-wait.yui')")
        # 連携をやめた曲だけの頼みは、理由を付けて断る
        for i in (one, two): api(pc, action='phoneSet', piece=i, on=False)
        mode('ok'); n = len(runs()); do('yuiTags'); ph.wait_for_selector('.yui-pick'); ph.locator('[value=all]').check(); do('yuiGo'); note('預かっています'); serve_now(); note('連携している曲がありません'); assert len(runs()) == n; do('yuiClose'); ph.wait_for_function("()=>!document.querySelector('.about-wait.yui')")
        # クラウドが古いときは、分かる言葉で知らせ、棚は使える
        old_cloud[0] = True; do('yuiTags'); ph.wait_for_selector('.yui-pick'); ph.locator('[value=all]').check(); do('yuiGo'); note('まだ新しくなっていません'); assert ph.locator('.piece').count() == 2
        assert all(p.poll() is None for p in running) and not errors, errors; print('OK'); edge.close()
finally:
    for p in running: p.kill()
