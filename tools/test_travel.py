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
        start(tmp / 'home', HOME); start(tmp / 'away', AWAY, KANADE_ROLE_ASK='1')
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
