"""原譜の画像を、音と一緒にスマホへ。PC のサーバーとクラウド（tools/travel_cloud.mjs）を実際に動かし、音の生成と圧縮もそのまま通す。
npm run build と npm run build:mobile の後に python tools/test_print_phone.py。合成の曲と一時フォルダーだけを使う。"""
import base64, json, os, pathlib, random, socket, subprocess, tempfile, time, urllib.error, urllib.request
from playwright.sync_api import sync_playwright, expect
from test_playback import serve

ROOT = pathlib.Path(__file__).resolve().parent.parent; SHOTS = os.environ.get('KANADE_SHOTS'); PC, PHONE = 'a' * 64, 'c' * 64; BARS = 24; rnd = random.Random(7)


def port():
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); return s.getsockname()[1]


def tune(low): return ' | '.join(' '.join(f"{rnd.choice('cdefgab')}{low + rnd.randint(0, 1)}:{dict([(1, 1), (2, 2), (4, 4), (8, 8)])[n]}" for _ in range(n)) for n in (rnd.choice([1, 2, 4, 8, 4]) for _ in range(BARS)))


SCORE = f'key C\nmeter 1 4/4\ntempo 1 160\nbars {BARS}\n' + ''.join(f'part {p}\n@{p} 1 {{mf}} {tune(o)}\n' for p, o in (('pluck', 5), ('bell', 5), ('chip', 4), ('sbass', 2)))


def google(route):
    head = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST'}
    route.fulfill(status=204, headers=head) if route.request.method == 'OPTIONS' else route.fulfill(json=dict(idToken='owner', refreshToken='r', id_token='owner', refresh_token='r', expiresIn='3600', expires_in='3600'), headers=head)


home = pathlib.Path(tempfile.mkdtemp(prefix='kanade-paper-')); cp, sp = port(), port(); cloud = f'http://127.0.0.1:{cp}'; origin = f'http://127.0.0.1:{sp}/'
env = {k: v for k, v in os.environ.items() if not k.startswith('KANADE_')} | dict(KANADE_TEST_PORT=str(sp), KANADE_VAULT=str(home / 'v'), KANADE_COMPOSE=str(home / 'p'), KANADE_SOUNDS=str(home / 's'), KANADE_BACKUP=str(home / 'b'), KANADE_DIST=str(ROOT / 'dist'), KANADE_CLOUD=cloud, LOCALAPPDATA=str(home)); (home / 'v').mkdir()
running = [subprocess.Popen(['node', 'tools/travel_cloud.mjs', str(cp), PC, PHONE], cwd=ROOT, env=env, stdout=subprocess.DEVNULL), subprocess.Popen(['node', 'tools/serve.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL)]
post = lambda path, body=b'': urllib.request.urlopen(urllib.request.Request(cloud + path, data=body, method='POST'), timeout=5).read(); down = lambda on: post('/test/down', b'1' if on else b'0')


def forward(route):
    q = route.request; h = {k: v for k, v in q.headers.items() if k in ('authorization', 'x-device', 'x-kanade', 'content-type')}
    try:
        with urllib.request.urlopen(urllib.request.Request(cloud + q.url[q.url.index('/api/'):], data=q.post_data_buffer or b'', headers=h, method='POST'), timeout=8) as r: route.fulfill(status=r.status, body=r.read(), content_type=r.headers.get('content-type') or 'application/octet-stream')
    except urllib.error.HTTPError as e: route.fulfill(status=e.code, body=e.read())
    except Exception: route.abort()


def local(path, data): return urllib.request.urlopen(urllib.request.Request(origin + path, data=data, headers={'x-kanade': '1', 'origin': origin[:-1]})).read()


try:
    for u in (cloud + '/api/config', origin):
        for _ in range(80):
            try: urllib.request.urlopen(u, data=b'' if 'api' in u else None).read(); break
            except OSError: time.sleep(.1)
    lines = [dict(jsonrpc='2.0', id=0, method='initialize', params=dict(clientInfo=dict(name='claude-code'))), dict(jsonrpc='2.0', id=1, method='tools/call', params=dict(name='piece', arguments=dict(action='start', title='原譜を送る曲', text=SCORE)))]
    one = json.loads(json.loads(subprocess.run(['node', 'tools/compose-mcp.mjs'], cwd=ROOT, env=env, input='\n'.join(map(json.dumps, lines)).encode() + b'\n', capture_output=True).stdout.splitlines()[1])['result']['content'][0]['text'])['piece']
    pdf = base64.b64decode(json.loads(local('vault/compose', json.dumps(dict(action='paper', piece=one, options=dict(what='score', staff=7))).encode()))['pdf']); head = json.dumps(dict(piece=one, name='合成.pdf')).encode(); local('vault/compose-pdf', len(head).to_bytes(4, 'big') + head + pdf)
    with sync_playwright() as pw:
        edge = pw.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required']); errors = []

        def window(url, key, **ctx):
            c = edge.new_context(**ctx); c.add_init_script(f"localStorage.setItem('kanade-device','{key}')"); c.route('https://*.googleapis.com/**', google); p = c.new_page(); p.set_default_timeout(15000); p.on('pageerror', lambda e: errors.append(str(e)))
            if key == PHONE: c.route('**/api/**', forward)
            p.goto(url); p.wait_for_selector('.studio,.piece,.shelf-head'); p.evaluate('()=>sessionStorage.clear()'); return p
        pc = window(origin, PC, viewport=dict(width=1280, height=820)); ph = window(serve('mobile').replace('bench', 'index.html'), PHONE, viewport=dict(width=402, height=800), has_touch=True, is_mobile=True, device_scale_factor=2)
        login = lambda p: p.evaluate("async()=>{await (await import('./sync.mjs')).login('fixture@example.invalid','synthetic')}"); api = lambda **x: pc.evaluate("async x=>{const {action,...r}=x;return (await import('./sound-send.mjs')).compose(action,r)}", x)
        relay = lambda force=None: pc.evaluate("async f=>{const m=await import('./sound-send.mjs');await m.relay(f??undefined);return m.work.get(f)?.error??null}", force); there = lambda: [s for s in pc.evaluate("async()=>(await (await import('./sound-send.mjs')).cloudSounds()).sounds") if s['piece'] == one and s['state'] != 'taken']
        def sent(version, pictures):   # 裏の定期の送信と重なることがあるので、終わるまで待つ
            for _ in range(60):
                relay(); q = api(action='phones')['pieces'][0]; l = there()
                if q['sent']['version'] == version and q['sent']['pictures'] is pictures and not q['want'] and not q['purge'] and l and l[0]['state'] == 'ready' and l[0]['id'] == q['sent']['id']: return l
                pc.wait_for_timeout(500)
            raise AssertionError((q, l, pc.evaluate("async()=>[...(await import('./sound-send.mjs')).work]")))
        def fetch():
            for _ in range(3): ph.evaluate("async()=>{const {openLibrary}=await import('./storage.mjs'),db=await openLibrary();await (await import('./listen-store.mjs')).sync(db);await (await import('./about-share.mjs')).syncAbout(db,true);await new Promise(r=>setTimeout(r,250))}")
            e = ph.evaluate("async()=>(await import('./listen-store.mjs')).status.error"); assert not e, e
        kept = lambda: ph.evaluate("""async i=>{const {openLibrary,io}=await import('./storage.mjs'),db=await openLibrary(),{openSound}=await import('./listen-store.mjs'),row=await io(db,(s,f,t)=>t.get(['listen',i])),print=await io(db,(s,f,t)=>t.get(['print',i])),n=await io(db,(s,f)=>f.count(IDBKeyRange.bound(['print-page',i],['print-page',i,[]]))),x=await openSound(db,i).catch(()=>null);return {version:row?.version,older:row?.older?.version??null,gone:!!row?.gone,size:row?.size,print:print&&{form:print.form,pages:print.pages,bars:print.map?.bars.length,size:print.size},pictures:n,inside:!!x?.music.print,notes:x?.music.parts?.length??0,seconds:x?.seconds??0}}""", one)
        shot = lambda p, n: SHOTS and p.screenshot(path=f'{SHOTS}/paper-{n}.png'); login(pc); login(ph)
        # 印のない曲は、連携していても、PDF を許していても、画像を送らない
        api(action='about', piece=one, share=True); api(action='phoneSet', piece=one, on=True, want=True); sent(1, False); fetch(); k = kept(); assert k['version'] == 1 and not k['print'] and k['pictures'] == 0 and not k['inside'], k; assert not (home / 'p' / one / 'print.json').exists(); api(action='about', piece=one, share=False)
        # 許すと、小節の場所もその場で探し、原譜の画像が音と一緒に届く。元の PDF は届かない
        pc.reload(); pc.wait_for_selector('.piece'); login(pc); pc.locator(f'[data-do="pieceMenu:{one}"]').click(); pc.wait_for_selector('[data-paper]'); assert not pc.locator('[data-paper]').is_checked(); shot(pc, 'menu-first'); pc.locator('[data-paper]').check(); expect(pc.locator('#aboutSaid')).to_contain_text('原譜の画像も届きます'); pc.locator('#modal [data-do=close]').click()
        api(action='phoneSet', piece=one, want=True); sent(1, True); l = there(); assert len(l) == 1 and api(action='phones')['pieces'][0]['sent']['pictures'] is True, l
        assert (home / 'p' / one / 'print.json').exists(); big = l[0]['size']; fetch(); k = kept(); assert k['version'] == 1 and k['notes'] == 4 and k['seconds'] > 30 and not k['inside'] and k['print']['bars'] == BARS and k['pictures'] == 2 * len(k['print']['pages']) >= 4, k
        assert not any(b'%PDF' in f.read_bytes() for f in home.rglob('*') if f.is_file() and 'p' not in f.relative_to(home).parts[:1]); assert ph.evaluate("async i=>{const {openLibrary}=await import('./storage.mjs');return (await import('./listen-store.mjs')).pdfOf(await openLibrary(),i).then(()=>true,()=>false)}", one) is False
        # スマホから頼む。いったん PC の許しを外し、圏外で押しても残り、つながると届く。頼んでいない間は送らない
        api(action='about', piece=one, paper=False); api(action='phoneSet', piece=one, again=1); sent(1, False); pc.evaluate("async()=>(await import('./about-share.mjs')).syncAbout(undefined,true)"); fetch(); assert kept()['pictures'] == 0
        opened = lambda: (ph.locator(f'[data-do^="piece:{one}"]:visible').first.click(), ph.wait_for_selector('#listen .lview canvas')); paper = lambda: ph.locator('.lpaper').inner_text(); mark = lambda: api(action='load', piece=one)['meta']['about'].get('paper', [None])[0]
        ph.reload(); ph.wait_for_selector('.piece'); login(ph); opened(); ph.locator('[data-l=paper]').click(); assert '頼んだ曲だけ' in paper(); shot(ph, 'wish'); down(True); ph.locator('[data-l=paperYes]').click(); expect(ph.locator('.lpaper')).to_contain_text('頼みました'); expect(ph.locator('.lpaper')).to_contain_text('圏外'); down(False)
        # 取り消せて、PC には何も残らない。頼み直す
        ph.locator('[data-l^=paperBack]').click(); expect(ph.locator('.lpaper')).to_contain_text('この曲の原譜を頼む'); fetch(); relay(); pc.wait_for_timeout(300); assert mark() is False; ph.locator('[data-l=paperYes]').click(); fetch(); expect(ph.locator('.lpaper')).to_contain_text('ホストの PC で奏が開くと')
        sent(1, True); assert mark() is True; pc.evaluate("async()=>(await import('./about-share.mjs')).syncAbout(undefined,true)"); fetch(); expect(ph.locator('.lnew')).to_contain_text('原譜が届きました'); ph.locator('[data-l=swap]').click(); ph.wait_for_selector('.paper .pfolio img'); assert kept()['pictures'] >= 4; ph.locator('[data-l=face]').click(); ph.wait_for_selector('#listen .lview canvas'); ph.locator('[data-l=close]').click()
        # スマホで開く。原譜に替え、押した所から鳴り、ページも追う
        ph.reload(); ph.wait_for_selector('.piece'); login(ph); ph.locator(f'[data-do^="piece:{one}"]:visible').first.click(); ph.wait_for_selector('#listen .lview canvas'); ph.locator('[data-l=face]').click(); ph.wait_for_selector('.paper .pfolio img'); shot(ph, 'phone'); on = lambda: ph.locator('.pbar1.on').get_attribute('data-bars'); assert on() == '1'
        S = "async()=>{const {inspect}=await import('./listen.mjs'),{S,out}=inspect();return {at:S.at,starts:S.piece.starts,free:S.free,time:out.time}}"; ph.locator('.pbar1').nth(3).click(); s = ph.evaluate(S); assert on() == '4', (on(), s['at'] / 40320, s['time'], ph.locator('.lsheet').is_visible()); assert s['starts'][4] <= s['at'] < s['starts'][5], s
        first = ph.evaluate("async()=>{const m=(await import('./listen.mjs')).inspect().S.paper;return m.pages}"); assert first[1] >= 2; last = int(ph.locator('.pbar1').last.get_attribute('data-bars')); ph.evaluate("async b=>{const {inspect}=await import('./listen.mjs'),{S,out}=inspect();out.time=S.sec(S.piece.starts[b])}", last); ph.wait_for_timeout(200)
        ph.locator('[data-l=play]').click(); ph.wait_for_function("b=>document.querySelector('.pfolio')?.dataset.page==='1'&&+document.querySelector('.pbar1.on')?.dataset.bars>b", arg=last, timeout=20000)
        # 送っても音は続き、戻るボタンで追い直す
        ph.evaluate("async()=>{const v=document.querySelector('.lview'),t=(x)=>new Touch({identifier:1,target:v,clientX:x,clientY:300});v.dispatchEvent(new TouchEvent('touchstart',{touches:[t(100)],changedTouches:[t(100)],bubbles:true}));v.dispatchEvent(new TouchEvent('touchend',{touches:[],changedTouches:[t(300)],bubbles:true}))}"); ph.wait_for_function("()=>document.querySelector('.pfolio')?.dataset.page==='0'"); a = ph.evaluate(S)['time']; ph.wait_for_timeout(700); assert ph.evaluate(S)['time'] > a + .3 and ph.locator('.pfolio').get_attribute('data-page') == '0'; ph.locator('[data-l=play]').click(); ph.locator('.lback').click(); ph.wait_for_function("()=>document.querySelector('.pfolio')?.dataset.page==='1'")
        # 拡大すると幅が広がり、鳴る小節が見える所へ来る。書き込みは打ち込みの譜面へ
        w = ph.locator('.pfolio').bounding_box()['width']; ph.locator('[data-l=larger]').click(); ph.wait_for_timeout(300); assert ph.locator('.pfolio').bounding_box()['width'] > w * 1.6; shot(ph, 'larger'); b = ph.locator('.pbar1.on').bounding_box(); assert b['x'] + b['width'] > 0 and b['x'] < 402
        r = ph.evaluate("()=>[...document.querySelectorAll('.ltop button')].filter(b=>b.offsetWidth).map(b=>{const r=b.getBoundingClientRect();return [b.textContent,r.left>=0,r.right<=innerWidth,r.height>=36]})"); assert all(all(x[1:]) for x in r), r; assert ph.evaluate('()=>document.documentElement.scrollWidth<=innerWidth')
        ph.locator('[data-l=ink]').click(); ph.wait_for_selector('#listen .lview canvas'); ph.locator('[data-l=practice]').click(); ph.locator('[data-l=face]').click(); ph.wait_for_selector('.paper .pfolio img'); ph.locator('[data-l=close]').click()
        # 新しい版。前の版は比べるために残り、原譜は新しい版の分だけ
        v = api(action='load', piece=one); v['piece']['title'] = '原譜を送る曲 改'; api(action='save', piece=one, base=1, next=v['piece'], summary='題名'); api(action='phoneSet', piece=one, want=True); sent(2, True); fetch(); k = kept(); assert k['version'] == 2 and k['older'] == 1 and k['print'], k
        # 受け取る前に止める。クラウドから先に消え、作りかけの新しい版ではなく、同じ版を画像なしで送り直す。圏外でも、つながれば行う
        v = api(action='load', piece=one); v['piece']['title'] = '第3版'; api(action='save', piece=one, base=2, next=v['piece'], summary='3'); api(action='phoneSet', piece=one, want=True); sent(3, True); assert there()[0]['version'] == 3 and there()[0]['size'] > big * .6; v = api(action='load', piece=one); v['piece']['title'] = '作りかけ'; api(action='save', piece=one, base=3, next=v['piece'], summary='途中')
        pc.reload(); pc.wait_for_selector('.piece'); login(pc); pc.locator(f'[data-do="pieceMenu:{one}"]').click(); pc.wait_for_selector('[data-paper]'); assert pc.locator('[data-paper]').is_checked() and not pc.locator('[data-share]').is_checked(); shot(pc, 'menu'); down(True); pc.locator('[data-paper]').uncheck(); expect(pc.locator('#aboutSaid')).to_contain_text('消し'); pc.wait_for_timeout(1500); assert api(action='phones')['pieces'][0]['purge'] is True; down(False)
        l = sent(3, False)
        assert len(l) == 1 and l[0]['version'] == 3 and l[0]['size'] < big, l; p = api(action='phones')['pieces'][0]; assert p['sent']['pictures'] is False and p['again'] is None and p['sent']['version'] == 3, p
        # スマホからも消える。音と、比べる前の版は残る
        pc.evaluate("async()=>(await import('./about-share.mjs')).syncAbout(undefined,true)"); fetch(); k = kept(); assert k['version'] == 3 and k['older'] == 2 and not k['print'] and k['pictures'] == 0 and k['seconds'] > 30, k
        ph.reload(); ph.wait_for_selector('.piece'); login(ph); ph.locator(f'[data-do^="piece:{one}"]:visible').first.click(); ph.wait_for_selector('#listen .lview canvas'); assert ph.locator('[data-l=face]').count() == 0; ph.locator('[data-l=close]').click()
        # もう一度送るようにして、同じ版を受け直しても、前の版は残る。連携をやめれば何も送らない
        api(action='about', piece=one, paper=True); api(action='phoneSet', piece=one, again=3); sent(3, True); fetch(); k = kept(); assert k['version'] == 3 and k['older'] == 2 and k['print'] and k['pictures'], k
        # スマホからやめる。この端末の画像はその場で消え、PC の許しも外れる。音と前の版は残る
        ph.locator(f'[data-do^="piece:{one}"]:visible').first.click(); ph.wait_for_selector('.paper .pfolio img'); shot(ph, 'again'); ph.locator('[data-l=paper]').click(); assert '受け取っています' in paper(); ph.locator('[data-l=paperNo]').click(); ph.wait_for_selector('#listen .lview canvas'); k = kept(); assert k['version'] == 3 and k['older'] == 2 and not k['print'] and k['pictures'] == 0 and k['seconds'] > 30, k
        ph.locator('[data-l=close]').click(); fetch()
        for _ in range(20):
            relay()
            if mark() is False and not api(action='phones')['pieces'][0]['purge']: break
            pc.wait_for_timeout(300)
        assert mark() is False and not any(s['size'] >= big for s in there()); fetch(); assert kept()['pictures'] == 0
        # スマホで曲を消すと、画像も残らない
        api(action='about', piece=one, paper=True); api(action='phoneSet', piece=one, again=3); sent(3, True); fetch(); assert kept()['pictures']; ph.evaluate("async i=>{const {openLibrary}=await import('./storage.mjs');await (await import('./listen-store.mjs')).forget(await openLibrary(),i)}", one); k = kept(); assert k['gone'] and k['pictures'] == 0 and not k['print'], k
        api(action='phoneSet', piece=one, on=False, want=False); n = len(there()); relay(); assert len(there()) == n
        assert all(p.poll() is None for p in running) and not errors, errors; print('OK 荷物', round(big / 1e6, 2), 'MB'); edge.close()
finally:
    for p in running: p.kill()
