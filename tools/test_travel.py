"""ホストの PC と持ち出し用の PC を2台分動かし、合成のクラウドでつなぐ試験。

保存先・役割・ログインはすべて一時的なもの。利用者の奏と実データには触れない。
KANADE_DIST=<場所> node tools/build.mjs の後に、同じ KANADE_DIST を付けて動かす。
"""
import hashlib, json, os, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
dist = str(Path(os.environ.get('KANADE_DIST', 'dist')).resolve())
shots = Path(sys.argv[1]) if len(sys.argv) > 1 else None
CLOUD, HOME, AWAY = 15390, 15391, 15392
PC, PHONE = 'a' * 64, 'c' * 64
cloud = f'http://127.0.0.1:{CLOUD}'
errors, running = [], []


def ask(path, body=b''):
    return urllib.request.urlopen(urllib.request.Request(cloud + path, data=body, method='POST'), timeout=5).read()


def songs(): return json.loads(ask('/test/songs'))


def until(what, test, seconds=12, page=None):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if test(): return
        if page: nudge(page)
        time.sleep(.3)
    if page: print('棚　', page.locator('.album').all_inner_texts(), '／', page.locator('#notice').text_content())
    raise AssertionError('待っても変わらない　' + what)


def start(home, port, **more):
    env = {k: v for k, v in os.environ.items() if not k.startswith('KANADE_')}
    env |= dict(KANADE_TEST_PORT=str(port), KANADE_VAULT=str(home / 'vault'), KANADE_DIST=dist, KANADE_COMPOSE=str(home / 'pieces'), KANADE_SOUNDS=str(home / 'sounds'),
                KANADE_BACKUP=str(home / 'backup'), KANADE_CLOUD=cloud, KANADE_DESKTOP='1', LOCALAPPDATA=str(home), **more)
    (home / 'vault').mkdir(parents=True, exist_ok=True)
    p = subprocess.Popen(['node', 'tools/serve.mjs'], cwd=root, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    running.append(p)
    p.stdout.read(10)
    return p


def window(browser, port, key=None):
    ctx = browser.new_context(viewport=dict(width=1093, height=614))
    if key: ctx.add_init_script(f"if(!localStorage.getItem('kanade-device'))localStorage.setItem('kanade-device','{key}')")

    def login(route):
        head = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST'}
        if route.request.method == 'OPTIONS': return route.fulfill(status=204, headers=head)
        route.fulfill(json=dict(idToken='owner', refreshToken='r', id_token='owner', refresh_token='r', expiresIn='3600', expires_in='3600'), headers=head)

    ctx.route('https://*.googleapis.com/**', login)
    page = ctx.new_page()
    page.set_default_timeout(6000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(f'http://127.0.0.1:{port}/')
    return page


def shot(page, name):
    wide = page.evaluate("document.documentElement.scrollWidth-innerWidth")
    assert wide <= 1, (name, 'はみ出し', wide)
    if shots: shots.mkdir(parents=True, exist_ok=True); page.screenshot(path=shots / (name + '.png'))


def settings(page):
    if page.locator('#modal[open]').count(): page.keyboard.press('Escape')
    page.locator('#top [data-do="preferences"]').click()
    page.locator('#modal [data-do="syncList"]').click()


def shelf(page):
    if not page.locator('[data-do="shelf:score"]').count(): page.locator('#top [data-do="library"]').click()
    page.locator('[data-do="shelf:score"]').first.click()


def nudge(page):
    """30秒ごとの確認を待たずに、通信が戻ったことにする"""
    page.evaluate("dispatchEvent(new Event('online'))")


PASS = "async()=>{const m=await import('./piece-sync.mjs');await m.passPieces();return m.pieceState.error}"
API = "async x=>{const r=await fetch('/vault/compose',{method:'POST',headers:{'x-kanade':'1'},body:JSON.stringify(x)});const j=await r.json();if(!r.ok)throw Error(j.error);return j}"
# 1つのパートの最初の音を変える。画面の打ち込みと同じ保存を通す
EDIT = "async([piece,part,midi])=>{const api=" + API + ",l=await api({action:'load',piece});l.piece.parts.find(p=>p.id===part).notes[0].midi=midi;return api({action:'save',piece,base:l.meta.version,next:l.piece,summary:part+' '+midi})}"


def sound_of(page, piece, part): return page.evaluate(API, dict(action='load', piece=piece))['piece']['parts'][[p['id'] for p in page.evaluate(API, dict(action='load', piece=piece))['piece']['parts']].index(part)]['notes'][0]['midi']


def swap(home, away, times=3):
    for _ in range(times):
        for p in (away, home): assert not p.evaluate(PASS), p.evaluate(PASS)
    assert not away.evaluate(PASS)


def compose_shelf(page):
    if page.locator('#modal[open]').count(): page.keyboard.press('Escape')
    page.locator('#top [data-do="library"]').click()
    page.locator('[data-do="shelf:compose"]').first.click()


def composing(home, away):
    """作曲した曲が2台を行き来する"""
    text = dict(title='合成の曲', key=dict(name='C'), bars=2, keys=[], meters=[dict(bar=1, meter='4/4')], tempos=[dict(bar=1, end=1, **{'from': 100, 'to': 100})], sections=[], motifs={}, mix={}, master={},
                parts=[dict(id=i, inst=i, name=n, notes=[dict(at=0, dur=40320, midi=m, art='leg')], dynamics=[]) for i, n, m in (('vln1', 'ヴァイオリン', 72), ('hn', 'ホルン', 60), ('vc', 'チェロ', 48))])
    piece = home.evaluate(API, dict(action='create', next=text))['piece']
    swap(home, away, 1); compose_shelf(away)
    card = away.locator(f'[data-piece="{piece}"]'); card.wait_for(); until('届いた曲の状態', lambda: 'ホストに保存済み' in card.inner_text()); assert '第1版' in card.inner_text()
    print('OK 作曲した曲が届く')
    TAG = "async([song,name])=>{const m=await import('./tags.mjs');if(name){m.book.make(name);m.book.add(song,name);await m.changed()}await m.syncTags();return m.book.of(song)}"
    home.evaluate(TAG, [piece, '本番']); until('タグが届く', lambda: away.evaluate(TAG, [piece, '']) == ['本番']); away.evaluate(TAG, [piece, '外で']); until('外で付けたタグも届く', lambda: sorted(home.evaluate(TAG, [piece, ''])) == sorted(['本番', '外で']))
    until('棚にも出る', lambda: '本番' in card.inner_text()); print('OK タグが両方の PC でそろう')
    ask('/test/down', b'1'); away.evaluate(EDIT, [piece, 'vc', 50]); home.evaluate(EDIT, [piece, 'vln1', 74]); away.evaluate(PASS)
    until('圏外で直した印', lambda: '未送信' in card.inner_text()); assert '手元の1' in card.inner_text(); shot(away, 'piece-off')
    ask('/test/down', b'0'); swap(home, away)
    for p in (home, away): assert (sound_of(p, piece, 'vc'), sound_of(p, piece, 'vln1')) == (50, 74)
    until('合わさった', lambda: 'ホストに保存済み' in card.inner_text() and '第3版' in card.inner_text())
    print('OK 別々のパートは自動で合う')
    away.evaluate(EDIT, [piece, 'hn', 62]); home.evaluate(EDIT, [piece, 'hn', 64]); swap(home, away)
    until('両方で直した印', lambda: '両方で直しました' in card.inner_text()); shot(away, 'piece-both'); assert sound_of(home, piece, 'hn') == 64
    card.locator('[data-do^="pieceClash"]').click(); away.locator('.clash-pick').wait_for(); assert 'ホルン' in away.locator('.clash-pick').inner_text() and away.locator('.clash-pick').count() == 1
    shot(away, 'piece-choose'); assert away.locator('#clashDone').is_disabled(); away.locator('.clash-pick label', has_text='この PC').click(); away.click('#clashDone')
    until('窓が閉じる', lambda: not away.locator('.clash-pick').count() or not away.locator('.clash-pick').is_visible()); swap(home, away)
    assert sound_of(home, piece, 'hn') == sound_of(away, piece, 'hn') == 62; m = home.evaluate(API, dict(action='load', piece=piece))['meta']; assert [v['version'] for v in m['versions']] == [1, 2, 3, 4, 5], m['versions']
    away.locator('#top [data-do="syncAll"]').last.click(); away.locator('.sync-song li').nth(2).wait_for(); shot(away, 'piece-sync'); assert '第5版 保存済み' in away.locator('.sync-song').first.inner_text(), away.locator('.sync-song').first.inner_text()
    compose_shelf(away); card.locator('.piece-open').click(); away.locator('#compose .state').wait_for(); until('画面の版', lambda: '第5版' in away.locator('#compose .state').text_content())
    home.evaluate(EDIT, [piece, 'vc', 43]); swap(home, away, 1); until('開いている画面にも届く', lambda: '第6版' in away.locator('#compose .state').text_content()); shot(away, 'piece-open')
    away.locator('#compose [data-c="leave:shelf"]').click()
    print('OK 同じパートは選ぶまで止まり、選ぶと両方の PC で同じになる')
    return piece


def bring(page, pdf, name):
    """楽譜を取り込む"""
    page.evaluate("document.querySelector('#modal').open&&document.querySelector('#modal').close()")
    shelf(page)
    page.locator('[data-do="import"]:visible').first.click()
    with page.expect_file_chooser() as c: page.locator('#modal [data-do="pdf"]').click()
    c.value.set_files(dict(name=name, mimeType='application/pdf', buffer=pdf))
    page.locator('.original').wait_for()


with sync_playwright() as pw, tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
    tmp = Path(tmp)
    try:
        relay = subprocess.Popen(['node', 'tools/travel_cloud.mjs', str(CLOUD), PC, PHONE], cwd=root, stdout=subprocess.PIPE)
        running.append(relay); relay.stdout.readline()
        (tmp / 'mode').write_text('paced'); start(tmp / 'home', HOME, KANADE_TAGGER=str(root / 'tools/fake_yui.py'), KANADE_FAKE_YUI=str(tmp), KANADE_PYTHON=sys.executable); start(tmp / 'away', AWAY, KANADE_ROLE_ASK='1')
        browser = pw.chromium.launch(channel='msedge')
        maker = browser.new_page(); maker.set_content('<h1>Synthetic</h1>'); pdf = maker.pdf(); maker.set_content('<h1>Second</h1>'); second = maker.pdf(); maker.close()

        # 今のホストは、選ばされずに今までどおり使える
        home = window(browser, HOME, PC)
        home.locator('#top .seal, #top').first.wait_for(); home.wait_for_timeout(500)
        assert not home.locator('#firstRun').count(), 'ホストに役割を尋ねている'
        assert not home.locator('.host-chip').count()
        settings(home); home.locator('#access summary').click()
        home.fill('#email', 'fixture@example.invalid'); home.fill('#password', 'synthetic'); home.click('#login'); home.locator('#logout').wait_for()
        bring(home, pdf, 'synthetic.pdf'); title = home.locator('#top .song strong').inner_text()
        settings(home); home.locator('.sync-row').filter(has_text=title).locator('input').check()
        until('ホストの原本が保存済みになる', lambda: songs()['uploads'] and all(u['saved'] for u in songs()['uploads']) and songs()['edits'] and all(e['saved'] for e in songs()['edits']))
        print('OK ホストは登録し直さずに同期できる')

        # 2台目
        away = window(browser, AWAY)
        away.locator('#firstRun h1').filter(has_text='役割').wait_for(); shot(away, 'role')
        away.locator('[data-role="host"]').click(); away.click('#frNext'); shot(away, 'connect')
        away.fill('#frName', 'ノート'); away.fill('#frMail', 'fixture@example.invalid'); away.fill('#frPass', 'synthetic'); away.click('#frLogin')
        away.locator('#firstRun h1').filter(has_text='ホストはもうあります').wait_for(); shot(away, 'taken')
        away.click('#frTravel'); away.locator('.fr-code').wait_for(); shot(away, 'wait'); code = away.locator('.fr-code').inner_text()
        assert len(songs()['uploads']) == 1

        home.keyboard.press('Escape'); settings(home); home.locator('#manageDevices').click()
        asked = home.locator('#directory section').filter(has_text='照合して承認'); asked.wait_for()
        assert code in asked.inner_text() and 'ノート' in asked.inner_text() and '持ち出し用' in asked.inner_text(), asked.inner_text()
        shot(home, 'devices'); words = []
        home.once('dialog', lambda d: (words.append(d.message), d.accept())); asked.locator('button', has_text='照合して承認').click()
        until('承認の確認が出る', lambda: words); assert code in words[0]
        away.locator('#frSounds').wait_for(); shot(away, 'keep'); away.locator('#frSounds').uncheck(); away.click('#frDone')
        print('OK 2台目はホストになれず、符号で承認される')

        # 許可した楽譜が自動で届き、圏外でも残る
        away.locator('.host-chip').wait_for(); shelf(away)
        away.locator('.album').filter(has_text=title).wait_for(timeout=15000)
        until('ホストの状態が出る', lambda: 'ホストと' in away.locator('.host-chip').inner_text() or '止まって' in away.locator('.host-chip').inner_text(), page=away)
        shot(away, 'shelf')
        print('OK 楽譜が届いた', '／', away.locator('.host-chip').inner_text().replace('\n', ' '))

        ask('/test/down', b'1')
        bring(away, second, 'second.pdf'); own = away.locator('#top .song strong').inner_text()
        away.locator('#top [data-do="library"]').click()
        away.reload(); shelf(away); away.locator('.album').filter(has_text=own).wait_for()
        until('圏外の表示', lambda: '圏外' in away.locator('.host-chip').inner_text(), page=away); shot(away, 'off')
        print('OK 圏外で取り込み、開き直しても残る')

        # つながると1回だけ届く。確認を出すのはホストだけ
        home.keyboard.press('Escape'); n = len(songs()['uploads']); ask('/test/down', b'0')
        until('つながると送る', lambda: len(songs()['uploads']) == n + 1 and len(songs()['edits']) == 2, page=away)
        fresh = [u for u in songs()['uploads'] if not u['saved']]; assert len(fresh) == 1, songs()
        time.sleep(3); assert len([u for u in songs()['uploads'] if not u['saved']]) == 1, '持ち出し用が保存済みにした'
        calls = json.loads(ask('/test/calls')); mine = {op for role, op in calls if role == 'travel'}
        assert not mine & {'ack', 'confirm', 'jobclaim', 'joblist', 'jobshare', 'soundbegin'}, mine
        settings(home); row = home.locator('.sync-row').filter(has_text=own); row.locator('.get').click()
        until('ホストが受け取ると保存済み', lambda: all(u['saved'] for u in songs()['uploads']) and all(e['saved'] for e in songs()['edits']))
        assert len(songs()['uploads']) == 2 and len(songs()['edits']) == 2, songs()
        until('持ち出し用にも伝わる', lambda: 'ホストに保存済み' in away.locator('.album').filter(has_text=own).inner_text(), page=away); shot(away, 'saved')
        print('OK つながると1回だけ届き、ホストが保存してから「ホストに保存済み」になる')

        away.locator('#top [data-do="syncAll"]').last.click(); line = away.locator('.sync-song').filter(has_text=own); line.locator('li').nth(2).wait_for()
        assert [x.split('\n') for x in line.locator('li').all_inner_texts()] == [['この PC', '保存済み'], ['クラウド', '受付済み'], ['ホスト', '保存済み']], line.inner_text()
        shot(away, 'sync'); away.locator('#top [data-do="library"]').click(); shelf(away)

        piece = composing(home, away)
        # 持ち出し用から、ホストの結にタグを頼む。候補は両方に出て、外で決めるとホストでも聞かれない
        compose_shelf(home); compose_shelf(away); LOOK = "async()=>(await import('./tag-asks.mjs')).look()"; SERVE = "async()=>(await import('./tag-asks.mjs')).serveAsks()"; note = lambda: away.locator('.about-wait.yui').inner_text() if away.locator('.about-wait.yui').count() else ''
        away.locator('[data-do="yuiTags"]').click(); away.locator('.yui-pick').wait_for(); assert 'ホストの PC は重くなります' in away.locator('#modal').inner_text(); away.locator('[value=all]').check(); away.locator('#modal [data-do="yuiGo"]').click(); until('頼みを預かる', lambda: '預かっています' in note()); shot(away, 'ask-wait'); home.evaluate(SERVE); away.evaluate(LOOK); until('ホストで動く', lambda: '考えています' in note(), 15); shot(away, 'ask-work'); until('候補ができる', lambda: '候補ができました' in note(), 30)
        swap(home, away, 1); away.locator('[data-do="yuiClose"]').click(); until('候補が棚に出る', lambda: away.locator('[data-do="pieceTags"]').count() == 1, 25); away.locator('[data-do="pieceTags"]').click(); away.locator('.about-cand').first.wait_for(); away.locator('.cand', has_text='静かな曲').first.click(); away.locator('[data-do="pieceTagsPut"]').click(); until('決めると消える', lambda: not away.locator('.about-wait').count(), 15); swap(home, away, 2)
        about = json.loads((tmp / 'home/pieces' / piece / 'piece.json').read_text(encoding='utf8'))['about']['tags']; assert {k: v[0] for k, v in about.items()} == {'静かな曲': 'yes', '夜の曲': 'no'}, about; assert len((tmp / 'runs').read_text(encoding='utf8').splitlines()) == 1; print('OK 持ち出し用から、ホストの結にタグを頼める')
        shelf(away)

        # 切り離す
        home.keyboard.press('Escape'); settings(home); home.locator('#manageDevices').click()
        box = home.locator('#directory section').filter(has_text='ノート').filter(has_text='登録済み'); box.wait_for()
        home.once('dialog', lambda d: d.accept()); box.locator('button', has_text='切り離す').click()
        until('切り離しが伝わる', lambda: 'ログインしていません' in away.locator('.host-chip').inner_text(), page=away)
        assert away.locator('.album').filter(has_text=own).count() == 1
        print('OK 切り離すと、すぐに通信できなくなる')
        assert not errors, errors
        print('OK')
    finally:
        for p in running: p.kill()
