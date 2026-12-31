"""MCP で仕上げた曲を、画面なしの奏が送り、終わると閉じること。合成の曲と、手元で動かす合成のクラウドだけを使う。
npm run build の後に python tools/test_quiet.py [実行ファイル]。実行ファイルを渡すと、起動・終了・引き継ぎも本物で確かめる。"""
import json, os, pathlib, socket, subprocess, sys, tempfile, threading, time, urllib.request
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent; PC, PHONE = 'a' * 64, 'c' * 64
SCORE = 'key C\ntempo 1 120\npart slead name=主旋律\n@slead 1 {mf} c5:4 d5 e5 g5 | c5:1'


def port():
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); return s.getsockname()[1]


def google(route):
    head = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST'}
    if route.request.method == 'OPTIONS': return route.fulfill(status=204, headers=head)
    route.fulfill(json=dict(idToken='owner', refreshToken='r', id_token='owner', refresh_token='r', expiresIn='3600', expires_in='3600'), headers=head)


def room(cloud=None):
    home, p = pathlib.Path(tempfile.mkdtemp(prefix='kanade-quiet-')), port(); (home / 'v').mkdir()
    env = {k: v for k, v in os.environ.items() if not k.startswith('KANADE_')} | dict(KANADE_TEST_PORT=str(p), KANADE_APP_PORT=str(p), KANADE_VAULT=str(home / 'v'), KANADE_COMPOSE=str(home / 'p'), KANADE_SOUNDS=str(home / 's'), KANADE_BACKUP=str(home / 'b'), KANADE_DIST=str(ROOT / 'dist'), LOCALAPPDATA=str(home), WEBVIEW2_USER_DATA_FOLDER=str(home / 'w'))
    if cloud: env['KANADE_CLOUD'] = cloud
    return home, p, env


def tool(env, name, **args):
    lines = [dict(jsonrpc='2.0', id=1, method='initialize', params=dict(clientInfo=dict(name='claude-code'))), dict(jsonrpc='2.0', id=2, method='tools/call', params=dict(name=name, arguments=args))]
    out = subprocess.run(['node', 'tools/compose-mcp.mjs'], cwd=ROOT, env=env, input='\n'.join(map(json.dumps, lines)).encode() + b'\n', capture_output=True, timeout=70).stdout.splitlines()
    r = json.loads(out[-1])['result']; assert not r.get('isError'), r; return [c['text'] for c in r['content']]


def ask(p, path):
    o = f'http://127.0.0.1:{p}'
    try: return json.loads(urllib.request.urlopen(urllib.request.Request(o + path, data=b'{}', headers={'origin': o, 'x-kanade': '1'}), timeout=3).read())
    except OSError: return None


def until(f, seconds=25):
    end = time.time() + seconds
    while time.time() < end:
        r = f()
        if r: return r
        time.sleep(.15)
    raise AssertionError('待っても変わらない')


def sending():
    """前にログインした奏の設定のまま、画面なしの頁だけが開き、仕上げの音を送って終わりの合図を出す"""
    cp = port(); cloud = f'http://127.0.0.1:{cp}'; home, p, env = room(cloud); running = [subprocess.Popen(['node', 'tools/travel_cloud.mjs', str(cp), PC, PHONE], cwd=ROOT, env=env, stdout=subprocess.DEVNULL)]
    try:
        server = lambda **more: running.append(subprocess.Popen(['node', 'tools/serve.mjs'], cwd=ROOT, env=env | more, stdout=subprocess.PIPE)) or until(lambda: ask(p, '/vault/quiet-state'))
        server()
        with sync_playwright() as pw:
            edge = pw.chromium.launch(channel='msedge'); c = edge.new_context(); c.add_init_script(f"localStorage.setItem('kanade-device','{PC}')"); c.route('https://*.googleapis.com/**', google); errors = []
            page = c.new_page(); page.on('pageerror', lambda e: errors.append(str(e))); page.goto(f'http://127.0.0.1:{p}/'); page.wait_for_selector('#top [data-do]')
            page.evaluate("async o=>{const s=await import('./sync.mjs'),{openLibrary}=await import('./storage.mjs');await s.windowsProfile(await openLibrary(),o);await s.login('fixture@example.invalid','synthetic',true)}", cloud); page.wait_for_timeout(800); page.close()
            assert ask(p, '/vault/quiet-state')['state'] == 'open'; running.pop().kill(); until(lambda: ask(p, '/vault/quiet-state') is None)
            # MCP が曲を書き、完成の印を付ける。前の版の道具と同じく、起動するファイルがなければ印だけが付く
            piece = json.loads(tool(env, 'piece', action='start', title='合成の夕べ', text=SCORE)[0])['piece']; said = tool(env, 'piece', action='done', piece=piece); assert json.loads(said[1])['sending'] == 'closed', said
            server(KANADE_QUIET='1'); page = c.new_page(); page.on('pageerror', lambda e: errors.append(str(e))); page.goto(f'http://127.0.0.1:{p}/quiet.html')
            heard = []; threading.Thread(target=lambda: [heard.append(l.decode()) for l in running[-1].stdout], daemon=True).start()
            for _ in range(200):   # 通信の代役はこの処理の中で動くので、待つ間も回す
                page.wait_for_timeout(150)
                if any('quiet-done' in l for l in heard): break
            else: raise AssertionError('終わりの合図がない')
            last = json.loads((home / 'p' / 'quiet-state.json').read_text('utf8')); assert last['state'] == 'done' and last['sent'][0]['title'] == '合成の夕べ', last
            calls = json.loads(urllib.request.urlopen(cloud + '/test/calls').read()); assert sum(op == 'soundfinish' for _, op in calls) == 1, calls; assert not errors, errors; edge.close()
        listed = json.loads(tool(env, 'piece', action='list')[0]); assert [p['piece'] for p in listed] == [piece]; kept = ' '.join(x.read_text('utf8') for x in (home / 'p' / piece).glob('*.json')); assert '"sent"' in kept, kept[:300]
        print('OK 画面なしで送り、済んだら終わりの合図を出す　', last['text'])
    finally:
        for r in running: r.kill()


def program(exe):
    """本物の実行ファイル。ログインがなければ理由を残して閉じる。途中で利用者が開けば、普通の奏として残る"""
    home, p, env = room('https://kanade.invalid'); env |= dict(KANADE_APP=exe); env.pop('KANADE_DIST'); env['KANADE_DIST'] = str(ROOT / 'dist')
    piece = json.loads(tool(env, 'piece', action='start', title='合成の夕べ', text=SCORE)[0])['piece']; begun = time.time(); first = json.loads(tool(env, 'piece', action='done', piece=piece)[1]); assert first['sending'] in ('starting', 'working', 'login', 'idle', 'error'), first; said = json.loads(tool(env, 'piece', action='send')[0])
    assert said['sending'] in ('login', 'error', 'idle'), said; until(lambda: ask(p, '/vault/quiet-state') is None); print('OK 起動して', round(time.time() - begun, 1), '秒で自動的に閉じた　', said['note'])
    # 利用者が先に開いている奏は、MCP から閉じない
    mine = subprocess.Popen([exe], env=env); until(lambda: ask(p, '/vault/quiet-state')); time.sleep(1)
    said = json.loads(tool(env, 'piece', action='send')[0]); assert said['sending'] == 'open', said; time.sleep(2); assert mine.poll() is None and ask(p, '/vault/quiet-state')['state'] == 'open'
    # 2つ目を開くと、エラーを出さずに、開いている奏を前に出して終わる
    second = subprocess.Popen([exe], env=env); assert second.wait(20) == 0 and mine.poll() is None; mine.kill(); until(lambda: ask(p, '/vault/quiet-state') is None); print('OK 開いていた奏は閉じない')
    # 画面なしで動いている間に利用者が開くと、普通の奏になる
    (home / 'p' / 'quiet-start').write_text('x'); hidden = subprocess.Popen([exe], env=env); until(lambda: (ask(p, '/vault/quiet-state') or {}).get('quiet')); second = subprocess.Popen([exe], env=env); assert second.wait(20) == 0
    assert ask(p, '/vault/quiet-state') == {'quiet': False, 'state': 'open'}; time.sleep(4); assert hidden.poll() is None; hidden.kill(); print('OK 途中で開くと、そのまま使える')


if __name__ == '__main__':
    sending()
    if len(sys.argv) > 1: program(sys.argv[1])
