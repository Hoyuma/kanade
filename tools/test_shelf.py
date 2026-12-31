"""音楽棚の「作曲／譜面」と、曲を開いたときの画面の切り替え。合成の曲と一時フォルダーだけを使う。
npm run build と npm run build:mobile の後に、python tools/test_shelf.py [pc|phone]。KANADE_SHOTS に場所を入れると画面を残す。"""
import functools, http.server, json, os, pathlib, re, shutil, socket, subprocess, sys, tempfile, threading, time, urllib.request
from playwright.sync_api import sync_playwright, expect
from test_playback import WAV

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = os.environ.get('KANADE_SHOTS')
SCORE = 'key C\ntempo 1 120\nsection 1-4 前半\npart slead name=主旋律\npart sbass name=低音\npart spad name=響き\n@spad 7 {p} c7:1 | c7:1\n@slead 1 {mf} ' + ' | '.join(['c5:4 d5 e5 g5'] * 8) + '\n@sbass 1 {p} ' + ' | '.join(['c2:1'] * 8)
on = lambda page: page.evaluate("()=>[...document.querySelectorAll('.kinds .on')].map(e=>e.textContent).join()")
fits = lambda page: page.evaluate("()=>document.documentElement.scrollWidth<=innerWidth")


def pc(pw):
    home = pathlib.Path(tempfile.mkdtemp(prefix='kanade-music-shelf-'))
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
    env = {**os.environ, 'KANADE_TEST_PORT': str(port), 'KANADE_VAULT': str(home / 'v'), 'KANADE_COMPOSE': str(home / 'p'), 'KANADE_SOUNDS': str(home / 's'), 'KANADE_DIST': str(ROOT / 'dist')}
    server = subprocess.Popen(['node', 'tools/serve.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL); origin = f'http://127.0.0.1:{port}'

    def start(title):
        lines = [dict(jsonrpc='2.0', id=1, method='initialize', params=dict(clientInfo=dict(name='claude-code'))), dict(jsonrpc='2.0', id=2, method='tools/call', params=dict(name='start_piece', arguments=dict(title=title, text=SCORE)))]
        r = json.loads(subprocess.run(['node', 'tools/compose-mcp.mjs'], cwd=ROOT, env=env, input='\n'.join(map(json.dumps, lines)).encode() + b'\n', capture_output=True).stdout.splitlines()[-1])['result']; return json.loads(r['content'][0]['text'])['piece']
    try:
        for _ in range(80):
            try: urllib.request.urlopen(origin + '/').read(); break
            except OSError: time.sleep(.1)
        one, two = start('合成の朝'), start('合成の夜')
        ctx = pw.new_context(viewport=dict(width=1440, height=860)); page = ctx.new_page(); page.set_default_timeout(8000); errors = []; page.on('pageerror', lambda e: errors.append(str(e))); page.on('dialog', lambda d: d.accept())
        shot = lambda n: SHOTS and page.screenshot(path=f'{SHOTS}/shelf-pc-{n}.png'); do = lambda op: page.locator(f'[data-do="{op}"]:visible').first.click(); c = lambda op: page.locator(f'#compose [data-c="{op}"]:visible').first.click()
        # 初めての起動は見本の譜面。次からは作曲の棚
        page.goto(origin); page.wait_for_selector('.studio'); page.close(); page = ctx.new_page(); page.set_default_timeout(8000); page.on('pageerror', lambda e: errors.append(str(e))); ask = {}; page.on('dialog', lambda d: d.accept(ask['name']) if d.type == 'prompt' else d.accept())
        page.goto(origin); page.wait_for_selector(f'[data-do="piece:{one}"]'); assert on(page) == '作曲'; shot('compose')
        page.fill('#findPiece', '夜'); assert page.locator('.piece').count() == 1; page.fill('#findPiece', '')
        # タグを作って付ける。曲の窓は閉じない。作曲と譜面で同じタグを使う
        tag = lambda op, name=None: (page.locator(('.tagsheet[open] ' if page.locator('.tagsheet[open]').count() else '#modal ' if page.locator('#modal[open]').count() else '') + f'[data-tag="{op}"]' + (f'[data-name="{name}"]' if name else '') + ':visible').first.click(), page.wait_for_timeout(120))
        do(f'pieceMenu:{one}'); page.wait_for_selector('#modal[open] .tagpick'); tag('song')
        for name in ('演奏会', '練習用'): page.fill('#tagWord', name); page.keyboard.press('Enter')
        tag('shut'); assert sorted(page.locator('#modal[open] .tagpick .tagchip').all_inner_texts()) == sorted(['演奏会', '練習用']); do('close')
        tag('toggle', '演奏会'); page.wait_for_function("()=>document.querySelectorAll('.piece').length===1"); shot('tag'); tag('filter'); tag('mark', '演奏会'); tag('shut'); page.wait_for_function("()=>document.querySelector('.piece b')?.textContent==='合成の夜'"); tag('clear'); page.wait_for_function("()=>document.querySelectorAll('.piece').length===2")
        tag('filter'); tag('link', 'on'); tag('shut'); page.wait_for_function("()=>!document.querySelector('.piece')"); tag('filter'); tag('link', 'off'); tag('shut'); page.wait_for_function("()=>document.querySelectorAll('.piece').length===2"); tag('clear')
        do(f'piece:{two}'); page.wait_for_selector('#compose .cbody'); shot('practice')
        assert page.locator('#compose .modes button:visible').all_inner_texts() == ['練習', '作曲', '書き込み'], page.locator('#compose .modes button').all_inner_texts()
        assert not page.locator('#compose .cside').is_visible() and page.locator('#compose .cview canvas').is_visible()
        # 練習では、譜面を押しても音が変わらない
        S = "async()=>JSON.stringify((await import('./compose.mjs')).inspect().piece.parts.map(p=>p.notes))"; was = page.evaluate(S); b = page.locator('#compose .cview canvas').bounding_box()
        for x in (.3, .5, .8): page.mouse.click(b['x'] + b['width'] * x, b['y'] + 130)
        page.keyboard.press('Delete'); page.keyboard.press('ArrowUp'); assert page.evaluate(S) == was
        page.locator('#compose .cshow').select_option('sbass'); expect(page.locator('#compose .cview canvas')).to_have_attribute('aria-label', re.compile('低音のパート譜'))
        # ページを送っても、鳴っている所は変わらない。戻るボタンで戻れる
        page.locator('#compose .cshow').select_option(''); T = "async()=>{const S=(await import('./compose.mjs')).inspect();return [S.bar,S.at]}"; at = page.evaluate(T)
        c('layoutset'); page.locator('[data-ss="rows:how:fixed"]').click(); page.locator('[data-ss="rows:n:-1"]').click(); page.locator('[data-ss=close]').click(); at = page.evaluate(T)   # 短い曲は自動だと1ページに収まる
        page.keyboard.press('ArrowRight'); now = page.evaluate(T); assert now == [5 if at[0] == 1 else 1, at[1]] and page.locator('.cback').is_visible(), (at, now); c('return'); assert page.evaluate(T) == at and page.locator('.cback').is_hidden()
        # 行を固定。休みの楽器も同じ所に残る。鳴る楽器だけにも切り替えられ、選んだ方を覚える
        R = "async()=>(await import('./compose.mjs')).inspect().rows"; rows = page.evaluate(R); assert len(rows) == 3; page.keyboard.press('ArrowRight'); assert page.evaluate(R) == rows; c('return')
        page.locator('#compose .cshow').select_option(':sounding'); assert len(page.evaluate(R)) == 2; page.locator('#compose .cshow').select_option(''); assert page.evaluate(R) == rows
        # 1ページの小節数。どの数でも行は動かず、曲ごとに覚え、パート譜との行き来でも保つ
        for n in ('1', '2', '8', '16', '4'):
            page.locator('#compose .cspan').select_option(n); assert page.evaluate(T)[1] == at[1]; many = page.evaluate(R); page.keyboard.press('ArrowRight'); assert page.evaluate(R) == many; page.keyboard.press('ArrowLeft')
        page.locator('#compose .cspan').select_option('8'); page.locator('#compose .cshow').select_option('sbass'); assert not page.locator('#compose .cspan').count(); page.locator('#compose .cshow').select_option(''); assert page.locator('#compose .cspan').input_value() == '8'
        c('leave:shelf'); do(f'piece:{two}'); page.wait_for_selector('#compose .cspan'); assert page.locator('#compose .cspan').input_value() == '8'; page.locator('#compose .cspan').select_option('4')
        c('full'); assert not page.locator('#compose .ctop').is_visible() and not page.locator('#compose .cplay').is_visible(); shot('full'); b = page.locator('#compose .cview').bounding_box(); assert b['height'] > 840; page.wait_for_timeout(200)
        # 全画面の下端まで使い、上に重なる帯の分は送れる。書き込みの道具は譜面の横に場所を取る
        V = "()=>{const v=document.querySelector('#compose .cview'),r=v.querySelector('canvas').getBoundingClientRect(),q=s=>{const b=document.querySelector(s).getBoundingClientRect();return b.height?b:null};return {top:r.top,bottom:r.bottom,right:r.right,most:v.scrollHeight-v.clientHeight,foot:q('#compose .cplay')?.top,tray:q('#compose .cwrite')?.left}}"
        f = page.evaluate(V); assert f['most'] <= 1 and f['bottom'] <= b['height'] + 1, f; page.mouse.click(b['width'] / 2, b['height'] / 2); page.wait_for_timeout(150); g = page.evaluate(V); assert abs(g['top'] - f['top']) <= 1 and g['foot'], (f, g)
        page.evaluate("()=>{const v=document.querySelector('#compose .cview');v.scrollTop=v.scrollHeight}"); g = page.evaluate(V); assert g['bottom'] <= g['foot'] + 1, g; page.mouse.click(b['width'] / 2, b['height'] / 2); page.wait_for_timeout(150); assert abs(page.evaluate(V)['top'] - f['top']) <= 1
        page.locator('#compose .cpen').click(); page.wait_for_timeout(200); g = page.evaluate(V); assert g['right'] <= g['tray'] + 1, g; shot('full-pen'); page.locator('#compose .fold').click(); page.wait_for_timeout(150); assert page.evaluate(V)['right'] == f['right']
        page.mouse.click(b['width'] * .9, 300); assert page.evaluate(T) == [5, at[1]], page.evaluate(T); page.mouse.click(b['width'] * .1, 300); page.mouse.click(b['width'] * .5, 300); assert page.locator('#compose .cplay').is_visible(); shot('hud')
        page.keyboard.press('Escape'); assert page.locator('#compose .ctop').is_visible()
        # 書き込み。描いても音は変わらず、位置も動かない。パート譜にも同じ所に出て、開き直しても残る
        c('mode:ink'); b = page.locator('#compose .cpaper canvas').bounding_box(); at = page.evaluate(T); page.mouse.move(b['x'] + 500, b['y'] + 140); page.mouse.down(); page.mouse.move(b['x'] + 560, b['y'] + 160, steps=5); page.mouse.move(b['x'] + 620, b['y'] + 135, steps=5); page.mouse.up()
        page.wait_for_function("()=>document.querySelectorAll('#compose [data-mark]').length===1"); c('inkTool:text'); page.mouse.click(b['x'] + 700, b['y'] + 130); page.fill('#inkText', 'やさしく'); c('inkPut'); page.wait_for_function("()=>document.querySelector('#compose text[data-mark]')?.textContent==='やさしく'"); shot('ink'); assert page.evaluate(T) == at and page.evaluate(S) == was
        c('inkUndo'); page.wait_for_function("()=>!document.querySelector('#compose text[data-mark]')"); c('mode:practice'); page.locator('#compose .cshow').select_option('slead'); assert page.locator('#compose [data-mark]').count() == 1; page.locator('#compose .cshow').select_option('sbass'); assert not page.locator('#compose [data-mark]').count(); page.locator('#compose .cshow').select_option('')
        c('leave:shelf'); do(f'piece:{two}'); page.wait_for_selector('#compose [data-mark]')
        c('mode:compose'); assert page.locator('#compose .cside').is_visible(); shot('edit'); c('view:score'); assert page.locator('#compose [data-c="rows:steady"].on').count() == 1; c('rows:sounding'); assert page.locator('#compose [data-c="rows:sounding"].on').count() == 1; c('rows:steady'); c('mode:practice'); assert not page.locator('#compose .cside').is_visible()
        c('leave:shelf'); page.wait_for_selector('.piece'); assert on(page) == '作曲'
        # 別の曲は、別の曲として開く
        do(f'piece:{one}'); expect(page.locator('#compose .csong b')).to_have_text('合成の朝'); c('leave:shelf')
        do('newPiece'); page.wait_for_selector('#compose .home'); assert '作った曲' not in page.locator('#compose .home').inner_text(); c('leave:shelf')
        # 譜面
        do('shelf:score'); assert on(page) == '譜面'; shot('score'); page.locator('.album [data-do^="open:"]').first.click(); page.wait_for_selector('.studio')
        assert page.locator('#top .modes button:visible').all_inner_texts() == ['練習', '校訂', '書き込み'] and not page.locator('[data-do=listen],[data-do=compose]').count(); shot('song'); do('workspace:correct'); do('panel:check'); shot('correct'); assert page.locator('.studio>.familybar').count() == 1 and page.locator('.playerbar').count() == 1; do('workspace:practice')
        page.reload(); page.wait_for_selector('.studio')   # 同じタブの読み直しは、開いていた譜面へ
        do('library'); assert on(page) == '譜面'; do('shelf:compose'); do(f'pieceMenu:{two}'); shot('menu'); do(f'pieceTrash:{two}'); page.wait_for_function("()=>document.querySelectorAll('.piece').length===1")
        do('syncAll'); page.wait_for_selector('.sync-song'); assert page.locator('.way li').all_inner_texts()[0].startswith('PC') and page.locator('.sync-song').count() == 1; page.locator('[data-sync^="on:"]').check(); page.wait_for_function("()=>document.querySelector('.sync-song .way').textContent.includes('ログインが必要')"); shot('sync'); do('shelf:score'); page.wait_for_selector('[data-do^="sync:"]'); assert page.locator('.sync-song').count() == 3 and on(page) == '譜面'; shot('sync-score'); assert fits(page); assert not errors, errors; print('PC OK')
    finally:
        server.kill(); server.wait(); shutil.rmtree(home, ignore_errors=True)


SEED = '''async()=>{const {openLibrary,io}=await import('./storage.mjs'),{pack}=await import('./sound-parcel.mjs'),{parse,clock}=await import('./engine-notation.mjs'),db=await openLibrary();
 for(const [k,title] of [['p-0000000a','合成の朝'],['p-0000000b','合成の夜']]){const P=parse('title '+title+'\\n'+window.score),seconds=clock(P)(P.end)+1,file=await pack({piece:k,version:3,title,seconds,music:P,audio:wav(seconds,k.endsWith('a')?220:440)});
  await io(db,(s,f,t)=>{f.put(file,['listen',k]);f.put(file,['listen',k,'before']);t.put({piece:k,id:'s-'+k,version:3,title,seconds,size:file.size,at:new Date().toISOString(),words:'仕上げ',fresh:k.endsWith('b'),older:{version:2,size:file.size}},['listen',k])})}db.close()}'''


def phone(pw):
    class Quiet(http.server.SimpleHTTPRequestHandler):
        extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript'}

        def log_message(self, *a): pass
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT / 'mobile'))); threading.Thread(target=server.serve_forever, daemon=True).start(); origin = f'http://127.0.0.1:{server.server_port}/'
    sheet = pw.new_page(); sheet.set_content('<svg width=600 height=300><path stroke=black d="M20 70h550M20 80h550M20 90h550M20 100h550M20 110h550"/></svg>'); pdf = sheet.pdf(); sheet.close()
    for w, h in ((402, 874), (360, 640)):
        ctx = pw.new_context(viewport=dict(width=w, height=h), has_touch=True, is_mobile=True, device_scale_factor=2, service_workers='block'); page = ctx.new_page(); errors = []
        ready = lambda p: (p.set_default_timeout(8000), p.on('pageerror', lambda e: errors.append(str(e))), p.on('dialog', lambda d: d.accept()), p.add_init_script(WAV + 'window.score=' + json.dumps(SCORE)))
        ready(page); page.goto(origin); page.wait_for_selector('.studio'); page.evaluate(SEED); page.close(); page = ctx.new_page(); ready(page)
        shot = lambda n: SHOTS and page.screenshot(path=f'{SHOTS}/shelf-{w}-{n}.png'); do = lambda op: page.locator(f'[data-do="{op}"]:visible').first.click(); l = lambda op: page.locator(f'#listen [data-l="{op}"]:visible').first.click()
        page.goto(origin); page.wait_for_selector('.piece'); assert on(page) == '作曲' and page.locator('.shelf-nav button').all_inner_texts() == ['音楽棚', 'プレイヤー', '同期と保存', '設定']; assert fits(page); shot('compose')
        do('piece:p-0000000b'); page.wait_for_selector('#listen .lview canvas'); expect(page.locator('#listen .lname b')).to_have_text('合成の夜'); shot('practice')
        assert page.locator('#listen .lmodes button').all_inner_texts() == ['練習', '作曲', '書き込み']; l('play'); assert not page.locator('[data-l=write]:visible').count(), '練習に指示のボタンがある'; page.wait_for_timeout(500); l('list'); assert page.locator('[data-l=write]:visible').count() == 1; expect(page.locator('#listen .lnotes')).to_be_visible(); shot('notes')
        l('practice'); expect(page.locator('#listen .lnotes')).to_be_hidden()
        # 指で横に払ってページを送る。音の位置は動かない
        T = "async()=>{const {S,audio}=(await import('./listen.mjs')).inspect();return [S.bar,audio.paused,S.layout]}"; l('play'); page.evaluate("async()=>{(await import('./listen.mjs')).inspect().audio.currentTime=0}"); page.wait_for_timeout(150); cdp = ctx.new_cdp_session(page)

        def swipe(a, b):
            for k in range(7): cdp.send('Input.dispatchTouchEvent', dict(type='touchStart' if not k else 'touchMove', touchPoints=[dict(x=w * (a + (b - a) * k / 6), y=200)]))
            cdp.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[])); page.wait_for_timeout(250)
        swipe(.85, .15); assert page.evaluate(T) == [3, True, 'full'], page.evaluate(T); expect(page.locator('.lback')).to_be_visible(); swipe(.85, .15); assert page.evaluate(T)[0] == 5; l('return'); assert page.evaluate(T)[0] == 1
        l('play'); swipe(.85, .15); page.wait_for_timeout(400); assert page.evaluate(T)[0] == 3, '自分で送ったページから勝手に戻った'; l('return'); l('play')
        # 書き込み。描いている間はページも位置も動かない。消す・取り消す・残る
        l('ink'); at = page.evaluate("async()=>(await import('./listen.mjs')).inspect().out.time"); b = page.locator('.lview canvas').bounding_box(); marks = lambda: page.locator('#listen [data-mark]').count()

        def draw(points):
            for k, (x, y) in enumerate(points): cdp.send('Input.dispatchTouchEvent', dict(type='touchMove' if k else 'touchStart', touchPoints=[dict(x=b['x'] + x, y=b['y'] + y)]))
            cdp.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[])); page.wait_for_timeout(200)
        draw([(120 + k * 12, 120 + (k % 2) * 8) for k in range(10)]); assert marks() == 1 and page.evaluate(T)[0] == 1 and page.evaluate("async()=>(await import('./listen.mjs')).inspect().out.time") == at; l('inkTool:marker'); l('inkColor:1'); draw([(90, 190), (200, 190)]); assert marks() == 2; l('inkTool:text'); page.touchscreen.tap(b['x'] + 220, b['y'] + 110); page.fill('#inkText', '息'); l('inkPut'); page.wait_for_timeout(150); assert marks() == 3; shot('ink')
        l('inkTool:erase'); page.touchscreen.tap(b['x'] + 150, b['y'] + 190); page.wait_for_timeout(150); assert marks() == 2, marks(); l('inkUndo'); page.wait_for_timeout(150); assert marks() == 3; l('inkTool:erase'); swipe(.85, .15); assert page.evaluate(T)[0] == 3; l('return'); l('practice'); assert not page.locator('.lwrite').is_visible(); l('layout'); assert marks() >= 1; shot('ink-part'); l('layout')
        l('full'); assert not page.locator('.lplay').is_visible(); shot('full'); next_page = page.evaluate("async()=>(await import('./listen.mjs')).inspect().sheet.info.sheetStarts[1]"); assert next_page >= 3; page.touchscreen.tap(w * .9, 250); page.wait_for_timeout(60); assert page.evaluate(T)[0] == next_page; page.touchscreen.tap(w * .5, 250); assert page.locator('.lplay').is_visible() and page.evaluate(T)[1]; shot('hud'); l('full'); assert page.locator('.lmodes').is_visible(); l('close'); page.wait_for_selector('.piece'); assert on(page) == '作曲'
        assert page.evaluate("async()=>(await import('./listen.mjs')).inspect().audio.paused"), '棚へ戻っても鳴っている'
        do('piece:p-0000000a'); expect(page.locator('#listen .lname b')).to_have_text('合成の朝'); l('close')
        # 譜面を開くと、下はその譜面の切り替えだけ。別の曲へ飛ぶものはない
        do('shelf:score'); shot('score'); assert fits(page)
        # 曲だけが動き、「作曲／譜面」・検索・絞り込みは残る
        where = "()=>['#top .kinds','#filterText','.sift'].map(s=>Math.round(document.querySelector(s).getBoundingClientRect().top))"; before = page.evaluate(where); page.evaluate('()=>scrollTo(0,700)'); page.wait_for_timeout(100); assert page.evaluate('()=>scrollY') > 300 and page.evaluate(where) == before, (before, page.evaluate(where)); shot('scrolled'); page.evaluate('()=>scrollTo(0,0)'); page.locator('.album [data-do^="open:"]').first.click(); page.wait_for_selector('.studio')
        assert page.locator('.studio .bottom button:visible').all_inner_texts() == ['練習', '校訂', '書き込み']; shot('song'); do('workspace:correct')
        # 校訂の欄。5つのタブと、欄の中の分類。再生は上の帯から
        assert page.locator('.panel-tabs button').all_inner_texts()[0].startswith('確認') and page.locator('.palette .families button').count() == 14 and not page.locator('.playerbar').count(); shot('correct')
        do('panel:check'); expect(page.locator('.side-check')).to_contain_text('確認リスト'); shot('correct-check'); do('panel:bars'); expect(page.locator('.side-bars')).to_contain_text('2つに分ける'); do('panel:signs'); assert page.locator('.panel-tabs .on').inner_text() == '記号'; do('panel:notes'); assert page.locator('.panel-tabs .on').inner_text() == '音'
        do('palette'); assert not page.locator('.palette').count() and page.locator('.familybar').count() == 1; do('family:5'); assert page.locator('.palette .familybar').count() == 1; do('workspace:ink'); do('library'); assert on(page) == '譜面'
        # 原譜だけの楽譜は、再生の代わりに「音を用意する」。見る・書くはできる
        do('library'); do('import')
        with page.expect_file_chooser() as f: page.locator('#modal [data-do="pdf"]').tap()
        f.value.set_files(dict(name='合成の原譜.pdf', buffer=pdf, mimeType='application/pdf')); page.wait_for_selector('.original')
        assert not page.locator('[data-do=play]').count() and page.locator('.quiet [data-do^="request:"]').inner_text() == '音を用意する'; shot('quiet'); page.keyboard.press('Space'); page.wait_for_timeout(150); assert not page.locator('#notice:visible').count() or '再生' not in page.locator('#notice').inner_text()
        do('workspace:ink'); assert not page.locator('[data-do=play]').count(); do('library'); assert page.locator('.album .ready.none').count() == 1 and page.locator('.album .ready').count() == 4; shot('ready')
        
        pick = lambda k: (page.locator('.tagbar [data-tag=filter]').click(), page.locator(f'.tagsheet [data-tag=link][data-name={k}]').click(), page.locator('.tagsheet header [data-tag=shut]').click(), page.wait_for_timeout(120))
        pick('off'); assert page.locator('.album:visible').count() == 4; pick('on'); assert not page.locator('.album:visible').count(); page.locator('.tagbar [data-tag=clear]').click(); assert fits(page)
        do('syncAll'); page.wait_for_selector('.sync-song'); shot('sync-score'); do('shelf:compose'); page.wait_for_function("()=>document.querySelectorAll('.sync-song').length===2&&document.querySelector('.way').textContent.includes('この端末')"); shot('sync'); assert fits(page); page.locator('[data-sync=take]').uncheck(); assert page.evaluate("()=>localStorage.getItem('kanade-listen-auto')") == 'off'; do('library')
        do('pieceMenu:p-0000000a'); shot('menu'); do('pieceForget:p-0000000a'); page.wait_for_function("()=>document.querySelectorAll('.piece [data-do^=\"piece:\"]').length===1")
        small = page.evaluate("()=>[...document.querySelectorAll('.shelf-nav button,.kinds button,.piece button')].filter(e=>e.offsetHeight<38).map(e=>e.textContent)"); assert not small, small
        assert not errors, errors; ctx.close(); print('スマホ幅', w, 'OK')


if __name__ == '__main__':
    with sync_playwright() as p:
        edge = p.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required'])
        for k in [a for a in sys.argv[1:]] or ['pc', 'phone']: {'pc': pc, 'phone': phone}[k](edge)
        edge.close()
