"""作曲した曲への書き込みを、PC とスマホで持ち寄る。クラウドは tools/travel_cloud.mjs（実際の処理を手元で動かす）。
npm run build と npm run build:mobile の後に python tools/test_ink_share.py。合成の曲と一時フォルダーだけを使う。"""
import json, os, pathlib, socket, subprocess, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright, expect
from test_playback import WAV, serve

ROOT = pathlib.Path(__file__).resolve().parent.parent; SHOTS = os.environ.get('KANADE_SHOTS'); PC, PHONE = 'a' * 64, 'c' * 64
SCORE = 'key C\ntempo 1 120\npart slead name=主旋律\npart sbass name=低音\n@slead 1 {mf} c5:4 d5 e5 g5 | c5 d5 e5 g5 | c5 d5 e5 g5 | c5 d5 e5 g5\n@sbass 1 {p} c3:1 | c3:1 | c3:1 | c3:1'
SEED = '''async([piece,score])=>{const {openLibrary,io}=await import('./storage.mjs'),{pack}=await import('./sound-parcel.mjs'),{parse,clock}=await import('./engine-notation.mjs'),db=await openLibrary(),P=parse(score),s=clock(P)(P.end)+1,file=await pack({piece,version:1,title:'合成の朝',seconds:s,music:P,audio:wav(s,220)});
 await io(db,(a,f,t)=>{f.put(file,['listen',piece]);t.put({piece,id:'s1',version:1,title:'合成の朝',seconds:s,size:file.size,at:new Date().toISOString(),words:'',older:null},['listen',piece])});db.close()}'''


def port():
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); return s.getsockname()[1]


def google(route):
    head = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST'}
    if route.request.method == 'OPTIONS': return route.fulfill(status=204, headers=head)
    route.fulfill(json=dict(idToken='owner', refreshToken='r', id_token='owner', refresh_token='r', expiresIn='3600', expires_in='3600'), headers=head)


home = pathlib.Path(tempfile.mkdtemp(prefix='kanade-ink-')); cp, sp = port(), port(); cloud = f'http://127.0.0.1:{cp}'; origin = f'http://127.0.0.1:{sp}/'; env = {k: v for k, v in os.environ.items() if not k.startswith('KANADE_')}
env |= dict(KANADE_TEST_PORT=str(sp), KANADE_VAULT=str(home / 'v'), KANADE_COMPOSE=str(home / 'p'), KANADE_SOUNDS=str(home / 's'), KANADE_BACKUP=str(home / 'b'), KANADE_DIST=str(ROOT / 'dist'), KANADE_CLOUD=cloud, LOCALAPPDATA=str(home)); (home / 'v').mkdir()
running = [subprocess.Popen(['node', 'tools/travel_cloud.mjs', str(cp), PC, PHONE], cwd=ROOT, env=env, stdout=subprocess.DEVNULL), subprocess.Popen(['node', 'tools/serve.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL)]
post = lambda path, body=b'': urllib.request.urlopen(urllib.request.Request(cloud + path, data=body, method='POST'), timeout=5).read(); down = lambda on: post('/test/down', b'1' if on else b'0')


def forward(route):   # スマホ版は同じ入れ物から配られるので、/api だけをクラウドへ渡す
    q = route.request; h = {k: v for k, v in q.headers.items() if k in ('authorization', 'x-device', 'x-kanade', 'content-type')}
    try:
        with urllib.request.urlopen(urllib.request.Request(cloud + q.url[q.url.index('/api/'):], data=q.post_data_buffer or b'', headers=h, method='POST'), timeout=8) as r: route.fulfill(status=r.status, body=r.read(), content_type='application/json')
    except urllib.error.HTTPError as e: route.fulfill(status=e.code, body=e.read())
    except Exception: route.abort()


try:
    for u in (cloud + '/api/config', origin):
        for _ in range(80):
            try: urllib.request.urlopen(u, data=b'' if 'api' in u else None).read(); break
            except OSError: time.sleep(.1)
    lines = [dict(jsonrpc='2.0', id=1, method='initialize', params=dict(clientInfo=dict(name='claude-code'))), dict(jsonrpc='2.0', id=2, method='tools/call', params=dict(name='start_piece', arguments=dict(title='合成の朝', text=SCORE)))]
    piece = json.loads(json.loads(subprocess.run(['node', 'tools/compose-mcp.mjs'], cwd=ROOT, env=env, input='\n'.join(map(json.dumps, lines)).encode() + b'\n', capture_output=True).stdout.splitlines()[-1])['result']['content'][0]['text'])['piece']
    with sync_playwright() as pw:
        edge = pw.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required']); errors = []
        def window(url, key, **ctx):
            c = edge.new_context(**ctx); c.add_init_script(WAV + f"localStorage.setItem('kanade-device','{key}')"); c.route('https://*.googleapis.com/**', google); p = c.new_page(); p.set_default_timeout(8000); p.on('pageerror', lambda e: errors.append(str(e))); p.on('dialog', lambda d: d.accept())
            if key == PHONE: c.route('**/api/**', forward)
            p.goto(url); p.wait_for_selector('.studio,.piece,.shelf-head'); p.evaluate('()=>sessionStorage.clear()'); p.goto(url); p.wait_for_selector('.shelf-head'); return p
        # 前の版で書いた、共有の印のない書き込みが PC に残っている
        pc = window(origin, PC, viewport=dict(width=1280, height=820)); ph = window(serve('mobile').replace('bench', 'index.html'), PHONE, viewport=dict(width=402, height=800), has_touch=True, is_mobile=True)
        pc.evaluate("async piece=>{const {openLibrary,io}=await import('./storage.mjs'),db=await openLibrary();await io(db,(s,f,t)=>t.put({piece,marks:[{id:'k-old',kind:'text',part:'slead',staff:0,bar:1,u:.3,v:-1.2,text:'前から',color:0,at:'2026-12-01T00:00:00.000Z'}]},['piece-ink',piece]));db.close()}", piece)
        ph.evaluate(SEED, [piece, SCORE])
        login = lambda p: p.evaluate("async()=>{await (await import('./sync.mjs')).login('fixture@example.invalid','synthetic')}"); sync = lambda p: (p.evaluate("async()=>{const m=await import('./ink-share.mjs');await m.syncInk()}"), p.wait_for_timeout(150)); c = lambda op: pc.locator(f'#compose [data-c="{op}"]:visible').first.click(); l = lambda op: ph.locator(f'#listen [data-l="{op}"]:visible').first.click()
        texts = lambda p: sorted(p.locator('text[data-mark]').all_text_contents()); lines_ = lambda p: p.locator('path[data-mark]').count(); state = lambda p: p.locator('.ink-state').inner_text(); shot = lambda p, n: SHOTS and p.screenshot(path=f'{SHOTS}/ink-{n}.png')
        login(pc); login(ph); pc.reload(); pc.wait_for_selector(f'[data-do="piece:{piece}"]'); login(pc); pc.locator(f'[data-do="piece:{piece}"]').click(); pc.wait_for_selector('#compose .cpaper'); c('mode:ink'); ph.reload(); login(ph); ph.locator(f'[data-do="piece:{piece}"]').click(); ph.wait_for_selector('#listen .lview canvas'); l('ink')

        # 選んである道具をもう一度押すと外れるので、外れているときだけ押す
        pick = lambda p, k: p.locator(f'[data-{"c" if p is pc else "l"}="inkTool:{k}"]:visible').get_attribute('aria-pressed') == 'true' or (c if p is pc else l)('inkTool:' + k)

        def write(p, x, y, text):
            pick(p, 'text'); b = p.locator('#compose .cpaper canvas' if p is pc else '#listen .lview canvas').bounding_box(); (p.mouse.click if p is pc else p.touchscreen.tap)(b['x'] + x, b['y'] + y); p.fill('#inkText', text); (c if p is pc else l)('inkPut'); p.wait_for_timeout(150)
        # 連携していない曲の書き込みは、端末から出ない
        assert texts(pc) == ['前から']; write(pc, 500, 130, 'PCだけ'); sync(pc); sync(ph); assert texts(ph) == [] and 'この端末だけ' in state(pc), state(pc); shot(pc, 'pc-own')
        # 連携すると、前からの分も届く。スマホは曲を開いたまま
        pc.evaluate("async piece=>(await import('./sound-send.mjs')).compose('phoneSet',{piece,on:true})", piece); sync(pc); assert state(pc) == 'ほかの端末と共有中', state(pc); sync(ph); assert texts(ph) == ['PCだけ', '前から'], texts(ph); shot(ph, 'phone-got')
        # スマホで書いた分が PC に出る。PC の「取消」は自分の分だけ
        write(ph, 220, 120, '息'); pick(ph, 'pen'); cdp = ph.context.new_cdp_session(ph); b = ph.locator('#listen .lview canvas').bounding_box()
        for k in range(8): cdp.send('Input.dispatchTouchEvent', dict(type='touchMove' if k else 'touchStart', touchPoints=[dict(x=b['x'] + 120 + k * 10, y=b['y'] + 150 + k % 2 * 6)]))
        cdp.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[])); ph.wait_for_timeout(200); assert '送ります' in state(ph); sync(ph); sync(pc); assert texts(pc) == ['PCだけ', '前から', '息'] and lines_(pc) == 1; shot(pc, 'pc-got')
        c('inkUndo'); pc.wait_for_timeout(200); assert texts(pc) == ['前から', '息'] and lines_(pc) == 1; sync(pc); sync(ph); assert texts(ph) == ['前から', '息']
        # 文字を打っている間に届いても、打ちかけは消えない
        pick(pc, 'text'); b = pc.locator('#compose .cpaper canvas').bounding_box(); pc.mouse.click(b['x'] + 700, b['y'] + 130); pc.fill('#inkText', '打ちかけ'); write(ph, 300, 120, '途中'); sync(ph); sync(pc); assert pc.input_value('#inkText') == '打ちかけ' and '途中' in texts(pc); c('inkPut'); pc.wait_for_timeout(200)
        # つながらない間に両方で書いても、つながれば全部そろう。消した分も
        down(True); write(ph, 250, 120, 'スマホ圏外'); write(pc, 400, 130, 'PC圏外'); sync(ph); sync(pc); assert 'あとで' in state(pc) and 'この端末に保存済み' in state(pc), state(pc); shot(ph, 'phone-off')
        pick(ph, 'erase'); r = ph.locator('text[data-mark]', has_text='前から').bounding_box(); ph.touchscreen.tap(r['x'] + r['width'] / 2, r['y'] + r['height'] / 2); ph.wait_for_timeout(200); assert '前から' not in texts(ph); down(False)
        for p in (ph, pc, ph): sync(p)
        want = sorted(['PC圏外', 'スマホ圏外', '息', '打ちかけ', '途中']); assert texts(pc) == want and texts(ph) == want, (texts(pc), texts(ph)); assert lines_(pc) == lines_(ph) == 1
        # 書いてから少し待つだけで送られ、開き直しても残る
        write(ph, 200, 160, '自動'); ph.wait_for_function("()=>document.querySelector('.ink-state').textContent==='ほかの端末と共有中'"); sync(pc); assert '自動' in texts(pc)
        ph.reload(); ph.wait_for_selector('.piece'); ph.locator(f'[data-do="piece:{piece}"]').click(); ph.wait_for_selector('text[data-mark]'); assert texts(ph) == sorted(want + ['自動'])
        # 曲の情報と AI の表紙も、音と一緒にスマホへ届く。候補のタグは PC に残る。知らない形の表紙は捨てて、冒頭の譜面を出す
        SEND = '''async([piece,version,about,score])=>{const {pack,chunkSize}=await import('./sound-parcel.mjs'),{cloud}=await import('./sync.mjs'),{digest}=await import('./document.mjs'),{parse}=await import('./engine-notation.mjs'),music={...parse(score),about,...(about.pdf&&about.share?.[0]?{pdf:{name:about.pdf[0].name,data:about.data}}:{})},audio=new Blob([new Uint8Array(4000)]),b=await pack({piece,version,title:'合成の朝',seconds:9,music,audio});
         const id='s-'+crypto.randomUUID(),chunks=[await digest(b)],m={id,piece,version,title:'合成の朝',seconds:9,size:b.size,hash:await digest(b),chunks};await cloud('soundbegin/'+id,JSON.stringify(m));await cloud('soundpart/'+id+'/0',b);await cloud('soundfinish/'+id,'{}')}'''
        now = int(time.time() * 1000); fact = lambda v: [v, now, 'user']; art = '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#1b2550"/></svg>'; ph.evaluate("()=>localStorage.setItem('kanade-listen-auto','on')")
        login(ph)
        for version, cover, kind in ((2, art, 'data:image/svg+xml'), (3, '<svg viewBox="0 0 1 1"><script>1</script></svg>', 'data:image/png')):
            pc.evaluate(SEND, [piece, version, dict(facts=dict(composer=fact('架空 一郎'), level=fact(4)), cover=[cover, now, 'Claude'], use=None, tags={'秘密': ['new', '', now, 'Claude']}), SCORE])
            if ph.locator('#listen:not([hidden])').count(): l('close')
            ph.evaluate("async()=>{const {openLibrary}=await import('./storage.mjs');await (await import('./listen-store.mjs')).sync(await openLibrary())}"); ph.wait_for_function("([v,k])=>{const c=document.querySelector('.piece');return c.textContent.includes('第'+v+'版')&&c.querySelector('img')?.src.startsWith(k)}", arg=[version, kind]); assert '架空 一郎' in ph.locator('.piece').inner_text() and '★★★★☆' in ph.locator('.piece').inner_text() and not ph.locator('.about-wait').count(); shot(ph, f'phone-cover{version}')
        # 許した曲の PDF だけがスマホで開ける。1ページ目の絵は、許さなくても届く
        import base64, io, warnings
        with warnings.catch_warnings(): warnings.simplefilter('ignore'); import fitz
        doc = fitz.open(); [doc.new_page(width=600, height=800).insert_text((60, 90), f'PAGE {i}', fontsize=50) for i in (1, 2)]; raw = doc.tobytes(); page1 = 'data:image/jpeg;base64,' + base64.b64encode(doc[0].get_pixmap(dpi=30).tobytes('jpg')).decode(); info = dict(name='架空の楽譜.pdf', size=len(raw), hash='a' * 64)
        for version, share in ((4, False), (5, True)):
            pc.evaluate(SEND, [piece, version, dict(facts={}, pdf=[info, now, 'user'], page=[page1, now + 1, 'user'], share=[share, now, 'user'], data=base64.b64encode(raw).decode()), SCORE]); ph.evaluate("async()=>{const {openLibrary}=await import('./storage.mjs');await (await import('./listen-store.mjs')).sync(await openLibrary())}"); ph.wait_for_function("v=>{const c=document.querySelector('.piece');return c.textContent.includes('第'+v+'版')&&c.querySelector('.paper img')?.src.startsWith('data:image/jpeg')}", arg=version); shot(ph, f'phone-pdf{version}')
            ph.locator(f'[data-do="pieceMenu:{piece}"]').click(); ph.wait_for_selector('#modal[open] .tagpick'); see = ph.locator('#modal [data-do^="piecePdf:"]'); assert see.count() == int(share), (share, see.count())
            if share: see.click(); ph.wait_for_selector('.preview-page canvas'); assert ph.locator('.preview output').inner_text() == '1 / 2'; shot(ph, 'phone-pdf-open')
            ph.locator('#modal [data-do=close]').click()
        pc.evaluate(SEND, [piece, 6, dict(facts=dict(composer=fact('架空 一郎'), level=fact(4))), SCORE]); ph.evaluate("async()=>{const {openLibrary}=await import('./storage.mjs');await (await import('./listen-store.mjs')).sync(await openLibrary())}"); ph.wait_for_function("()=>document.querySelector('.piece').textContent.includes('第6版')")
        ph.locator(f'[data-do="pieceMenu:{piece}"]').click(); ph.wait_for_selector('#modal .about-list'); assert '架空 一郎' in ph.locator('.about-list').inner_text(); ph.locator('#modal [data-do=close]').click()
        assert ph.evaluate("document.documentElement.scrollWidth<=innerWidth"); assert not errors, errors; print('OK'); edge.close()
finally:
    for p in running: p.kill()
