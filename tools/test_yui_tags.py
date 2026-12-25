"""結にタグを頼む画面。結の代わりに、決まった答えを返す小さなプログラムを使う（モデルは動かさない）。実際のサーバーで動かす。
npm run build の後に python tools/test_yui_tags.py。合成の曲と一時フォルダーだけを使う。"""
import json, os, pathlib, socket, subprocess, sys, tempfile, time, urllib.request, warnings
from playwright.sync_api import sync_playwright, expect
with warnings.catch_warnings(): warnings.simplefilter('ignore'); import fitz

ROOT = pathlib.Path(__file__).resolve().parent.parent; SHOTS = os.environ.get('KANADE_SHOTS')
FAKE = '''import json, pathlib, sys, time, threading
task = json.loads(sys.stdin.buffer.readline().decode('utf8')); here = pathlib.Path(__file__).parent; mode = (here / 'mode').read_text(); (here / 'got.json').write_text(json.dumps(task, ensure_ascii=False), encoding='utf8'); stop = threading.Event(); threading.Thread(target=lambda: (sys.stdin.buffer.read(1), stop.set()), daemon=True).start()
say = lambda **x: print(json.dumps(x, ensure_ascii=False), flush=True); say(note='結を起こしています')
if mode == 'error': say(error='結の GPU 使用許可を確認してください'); sys.exit(0)
for p in task['pieces']:
    say(at=p['id']); stop.wait(5 if mode == 'slow' else .4)
    if stop.is_set(): (here / 'stopped').write_text('1'); sys.exit(0)
    print('ゴミ行', flush=True); say(id=p['id'], tags=[dict(name='静かな曲', why='弱い音が多い'), dict(name='短調', why='暗い'), dict(name='新しい名前', why='')])
say(end=True)'''
home = pathlib.Path(tempfile.mkdtemp(prefix='kanade-yui-')); fake = home / 'fake.py'; fake.write_text(FAKE, encoding='utf8'); mode = lambda m: (home / 'mode').write_text(m); mode('ok')
with socket.socket() as s: s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
env = {k: v for k, v in os.environ.items() if not k.startswith('KANADE_')} | dict(KANADE_TEST_PORT=str(port), KANADE_VAULT=str(home / 'v'), KANADE_COMPOSE=str(home / 'p'), KANADE_SOUNDS=str(home / 's'), KANADE_BACKUP=str(home / 'b'), KANADE_DIST=str(ROOT / 'dist'), LOCALAPPDATA=str(home), KANADE_TAGGER=str(fake), KANADE_PYTHON=sys.executable); (home / 'v').mkdir()
origin = f'http://127.0.0.1:{port}/'; server = subprocess.Popen(['node', 'tools/serve.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL)
try:
    for _ in range(80):
        try: urllib.request.urlopen(origin).read(); break
        except OSError: time.sleep(.1)
    doc = fitz.open(); doc.new_page(width=600, height=800).insert_text((60, 90), 'SYNTHETIC', fontsize=50); (home / 'x.pdf').write_bytes(doc.tobytes()); lines = [dict(jsonrpc='2.0', id=0, method='initialize', params={})]
    for t, k in (('短い調の曲', 'Cm'), ('長い調の曲', 'C')): lines.append(dict(jsonrpc='2.0', id=len(lines), method='tools/call', params=dict(name='piece', arguments=dict(action='start', title=t, text=f'key {k}\ntempo 1 60\npart vln1\n@vln1 1 {{p}} c5:1'))))
    run = lambda: [json.loads(json.loads(x)['result']['content'][0]['text']) for x in subprocess.run(['node', 'tools/compose-mcp.mjs'], cwd=ROOT, env=env, input='\n'.join(map(json.dumps, lines)).encode() + b'\n', capture_output=True).stdout.splitlines()[1:]]
    minor, major = [r['piece'] for r in run()]; lines[1:] = [dict(jsonrpc='2.0', id=1, method='tools/call', params=dict(name='piece', arguments=dict(action='about', piece=minor, about=dict(pdf=str(home / 'x.pdf'))))) ]; run()
    with sync_playwright() as pw:
        edge = pw.chromium.launch(channel='msedge')
        for w, h in ((1440, 900), (390, 800)):
            ctx = edge.new_context(viewport=dict(width=w, height=h)); page = ctx.new_page(); page.set_default_timeout(9000); errors = []; page.on('pageerror', lambda e: errors.append(str(e))); page.goto(origin); page.wait_for_selector('.studio,.piece'); page.evaluate('()=>sessionStorage.clear()'); page.goto(origin); page.wait_for_selector('.piece')
            do = lambda op: page.locator(('#modal[open] ' if page.locator('#modal[open]').count() else '') + f'[data-do="{op}"]:visible').first.click(); shot = lambda n: SHOTS and page.screenshot(path=f'{SHOTS}/yui-{w}-{n}.png'); assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            if w > 500:
                page.evaluate("async()=>{const m=await import('./tags.mjs');m.book.make('静かな曲');m.book.make('短調');await m.changed()}"); mode('ok'); do('yuiTags'); page.wait_for_selector('#yuiPdf'); assert '2 曲' in page.locator('.yui-pick').inner_text(); shot('ask'); do('yuiGo'); page.wait_for_selector('.about-wait.yui'); shot('work'); assert not page.locator('[data-do=yuiTags]').count(), '動いている間に、もう一度頼める'; page.wait_for_function("()=>!document.querySelector('.about-wait.yui')&&document.querySelector('.about-wait')")
                got = json.loads((home / 'got.json').read_text(encoding='utf8')); by = {p['id']: p for p in got['pieces']}; assert set(got['tags']) == {'静かな曲', '短調'} and by[minor]['image'].startswith('data:image/jpeg') and 'image' not in by[major], got['tags']
                about = lambda i: json.loads((home / 'p' / i / 'piece.json').read_text(encoding='utf8'))['about']['tags']; assert set(about(minor)) == {'静かな曲', '短調', '新しい名前'} and set(about(major)) == {'静かな曲', '新しい名前'}, '長調の曲に短調の候補が出た'; assert about(major)['静かな曲'][3] == '結'
                do('pieceTags'); page.wait_for_selector('.about-cand'); assert page.locator('.cand[aria-pressed=true]').count() == 3 and page.locator('.cand.new[aria-pressed=true]').count() == 0; do('pieceTagsPut'); page.wait_for_function("()=>!document.querySelector('.about-wait')")
                do('yuiTags'); page.wait_for_selector('.yui-pick'); assert page.locator('[value=few]').is_disabled(); do('yuiGo'); page.wait_for_selector('.about-wait.yui'); page.wait_for_function("()=>!document.querySelector('.about-wait.yui')"); page.wait_for_timeout(300); assert not page.locator('.about-wait').count(), '決めたことをもう一度聞いた'
                # 途中でやめる。棚を開き直しても、進み具合が出る
                mode('slow'); do('yuiTags'); page.wait_for_selector('.yui-pick'); do('yuiGo'); page.wait_for_selector('.about-wait.yui'); page.wait_for_timeout(900); page.reload(); page.wait_for_selector('.about-wait.yui'); do('yuiStop'); page.wait_for_function("()=>!document.querySelector('.about-wait.yui')"); assert (home / 'stopped').exists(), '結が片付けずに終わった'
                mode('error'); do('yuiTags'); page.wait_for_selector('.yui-pick'); do('yuiGo'); page.wait_for_function("()=>document.querySelector('.about-wait.yui')?.textContent.includes('使用許可')"); shot('error'); do('yuiClose'); page.wait_for_function("()=>!document.querySelector('.about-wait.yui')"); page.wait_for_timeout(1800); page.reload(); page.wait_for_selector('.piece')
            else: shot('shelf')
            assert server.poll() is None and not errors, errors; print(w, 'OK'); ctx.close()
        edge.close()
finally:
    server.kill()
