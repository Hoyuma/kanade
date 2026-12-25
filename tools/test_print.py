"""原譜と打ち込みの切り替え。合成の曲を奏の楽譜の書き出しで PDF にし、写しのように傷め、元の PDF として入れて、実際のサーバーと画面で確かめる。
npm run build の後に python tools/test_print.py。合成の曲と一時フォルダーだけを使う。"""
import base64, io, json, os, pathlib, random, socket, subprocess, sys, tempfile, time, urllib.request, warnings
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright, expect
with warnings.catch_warnings(): warnings.simplefilter('ignore'); import fitz

ROOT = pathlib.Path(__file__).resolve().parent.parent; SHOTS = os.environ.get('KANADE_SHOTS'); home = pathlib.Path(tempfile.mkdtemp(prefix='kanade-print-'))
with socket.socket() as s: s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
env = {k: v for k, v in os.environ.items() if not k.startswith('KANADE_')} | dict(KANADE_TEST_PORT=str(port), KANADE_VAULT=str(home / 'v'), KANADE_COMPOSE=str(home / 'p'), KANADE_SOUNDS=str(home / 's'), KANADE_BACKUP=str(home / 'b'), KANADE_EXPORT=str(home / 'out'), KANADE_DIST=str(ROOT / 'dist'), LOCALAPPDATA=str(home), KANADE_PYTHON=sys.executable, KANADE_NUMBERS=str(home / 'fake.py')); (home / 'v').mkdir()
FAKE = '''import json, pathlib, sys, threading
here = pathlib.Path(__file__).parent; task = json.loads(sys.stdin.buffer.readline().decode('utf8')); (here / 'heads.json').write_text(json.dumps(task), encoding='utf8'); say = lambda **x: print(json.dumps(x), flush=True); stop = threading.Event(); threading.Thread(target=lambda: (sys.stdin.buffer.read(1), stop.set()), daemon=True).start(); mode = (here / 'mode').read_text()
if mode == 'error': say(error='結の GPU 使用許可を確認してください'); sys.exit(0)
for h in task['heads']:
    stop.wait(9 if mode == 'slow' else .1)
    if stop.is_set(): sys.exit(0)
    print('ゴミ行'); say(s=h['s'], number=json.loads((here / 'numbers.json').read_text()).get(str(h['s']), 0))
say(end=True)'''
(home / 'fake.py').write_text(FAKE, encoding='utf8')
origin = f'http://127.0.0.1:{port}/'; server = subprocess.Popen(['node', 'tools/serve.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL)
BARS = 24; rnd = random.Random(7)


def tune(low):
    out = []
    for b in range(BARS):
        n = rnd.choice([1, 2, 4, 8, 4, 3]); names = [rnd.choice('cdefgab') + str(low + rnd.randint(0, 1)) for _ in range(n)]
        out.append(' '.join(f'{x}:{dict([(1, "1"), (2, "2"), (4, "4"), (8, "8"), (3, "4")])[n]}' for x in names) + (' r:4' if n == 3 else ''))
    return ' | '.join(out)


SCORE = f'key C\nmeter 1 4/4\ntempo 1 160\nbars {BARS}\n' + ''.join(f'part {p}\n@{p} 1 {{mf}} {tune(o)}\n' for p, o in (('pluck', 5), ('bell', 5), ('chip', 4), ('sbass', 2)))


def post(path, data, raw=None):
    r = urllib.request.Request(origin + path, data=raw if raw is not None else json.dumps(data).encode(), headers={'x-kanade': '1', 'origin': origin[:-1]}); return urllib.request.urlopen(r).read()


api = lambda action, **x: json.loads(post('vault/compose', dict(action=action, **x)))


def scan(pdf, tilt=.4, pages=None):
    """写しのように、少し傾け、紙に色と雑音を付けた PDF にする"""
    src = fitz.open(stream=pdf); out = fitz.open(); rng = np.random.default_rng(3)
    for i, p in enumerate(src):
        x = p.get_pixmap(dpi=200, colorspace=fitz.csGRAY); im = Image.frombytes('L', (x.width, x.height), x.samples).rotate(tilt * (-1) ** i, resample=Image.BICUBIC, fillcolor=255); a = np.asarray(im).astype(float) * .85 + 25 + rng.normal(0, 5, (x.height, x.width))
        b = io.BytesIO(); Image.fromarray(a.clip(0, 255).astype(np.uint8)).save(b, 'JPEG', quality=80); out.new_page(width=p.rect.width, height=p.rect.height).insert_image(p.rect, stream=b.getvalue())
    return out.tobytes()


def give(piece, data, name='合成.pdf'):
    line = json.dumps(dict(piece=piece, name=name)).encode(); post('vault/compose-pdf', None, len(line).to_bytes(4, 'big') + line + data)


try:
    for _ in range(80):
        try: urllib.request.urlopen(origin).read(); break
        except OSError: time.sleep(.1)
    lines = [dict(jsonrpc='2.0', id=0, method='initialize', params=dict(clientInfo=dict(name='claude-code')))] + [dict(jsonrpc='2.0', id=i + 1, method='tools/call', params=dict(name='piece', arguments=dict(action='start', title=t, text=SCORE))) for i, t in enumerate(('原譜のある曲', '原譜のない曲'))]
    got = [json.loads(o)['result'] for o in subprocess.run(['node', 'tools/compose-mcp.mjs'], cwd=ROOT, env=env, input='\n'.join(map(json.dumps, lines)).encode() + b'\n', capture_output=True).stdout.splitlines()[1:]]
    assert not any(r.get('isError') for r in got), got; one, none = [json.loads(r['content'][0]['text'])['piece'] for r in got]
    clean = base64.b64decode(api('paper', piece=one, options=dict(what='score', staff=7))['pdf']); pdf = scan(clean); give(one, pdf); folder = home / 'p' / one; before = {f.name: f.read_bytes() for f in folder.glob('source-*.pdf')}
    doc = fitz.open(stream=clean); PAGES = len(doc); assert PAGES > 1, PAGES
    with sync_playwright() as pw:
        edge = pw.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required']); ctx = edge.new_context(viewport=dict(width=1440, height=900)); page = ctx.new_page(); page.set_default_timeout(15000); errors = []; page.on('pageerror', lambda e: errors.append(str(e))); outside = []; page.on('request', lambda r: None if r.url.startswith((origin, 'blob:', 'data:')) else outside.append(r.url)); page.goto(origin); page.wait_for_selector('.studio,.piece')
        shot = lambda n: SHOTS and page.screenshot(path=f'{SHOTS}/print-{n}.png'); on = lambda: page.locator('.pbar1.on').get_attribute('data-bars'); state = lambda: page.evaluate("async()=>{const s=(await import('/compose.mjs')).inspect();return {at:s.at,free:!!s.free,face:s.face,print:s.print?.inspect()??null,starts:s.piece.starts}}"); press = lambda k: page.locator(f'#compose [data-c="{k}"]:visible').first.click()
        start = lambda i: page.evaluate("async([i])=>{const c=await import('/compose.mjs'),h=document.querySelector('#compose');await c.openCompose(h,()=>{},i)}", [i])
        # 原譜のない曲には、切り替えが出ない
        start(none); page.wait_for_selector('.cview canvas'); page.wait_for_timeout(400); assert page.locator('#compose .face').count() == 0
        start(one); page.wait_for_selector('#compose .face'); assert page.locator('.cview canvas').is_visible() and not (folder / 'print.json').exists()
        # 小節の場所を探す間も、原譜は読める
        press('face:print'); page.wait_for_selector('.pfolio canvas'); assert not page.locator('.cview').is_visible(); page.wait_for_selector('.pbar1.on', timeout=90000); shot('pc'); m = state()['print']['map']; assert len(m['bars']) == BARS and all(m['bars']), m['bars']; sure = sum(not b.get('doubt') for b in m['bars']); assert sure == BARS, f'確か {sure}/{BARS}'
        order = [(m['systems'][b['at']]['page'], b['at'], b['a']) for b in m['bars']]; assert order == sorted(order) and len(set(order)) == BARS; assert max(o[0] for o in order) == PAGES - 1
        # 五線の上に枠がある。書き出した PDF の、段の頭の番号の位置と比べる
        heads = {}
        for i, p in enumerate(doc):
            for w in p.get_text('words'):
                if w[4].isdigit() and 1 < int(w[4]) <= BARS: heads.setdefault(int(w[4]), []).append((i, w[0] / p.rect.width, w[3] / p.rect.height))
        firsts = [i + 1 for i, b in enumerate(m['bars']) if i and b['at'] != m['bars'][i - 1]['at']]; assert firsts, m['systems']
        for b in firsts: s = m['systems'][m['bars'][b - 1]['at']]; assert any(i == s['page'] and abs(x - s['left']) < .06 and -.05 < s['top'] - y < .06 for i, x, y in heads.get(b, [])), (b, s, heads.get(b))
        assert (folder / 'print.json').exists() and (folder / 'print-seen.json.gz').exists() and {f.name: f.read_bytes() for f in folder.glob('source-*.pdf')} == before, '原本が変わった'
        # 押すとその小節へ。ページを送っても音の位置は変わらず、戻れる
        page.locator('.pbar1').nth(3).click(); assert on() == '4' and state()['at'] == state()['starts'][4]; press('printTurn:1'); page.wait_for_selector('.pfolio[data-page="1"]'); assert state()['at'] == state()['starts'][4] and page.locator('.cback').is_visible(); press('return'); page.wait_for_selector('.pfolio[data-page="0"]'); assert on() == '4' and not page.locator('.cback').is_visible()
        # 鳴らすと、原譜の上を進み、ページも替わる
        first2 = next(i + 1 for i, b in enumerate(m['bars']) if m['systems'][b['at']]['page'] == 1); page.evaluate("async b=>{const {inspect}=await import('/compose.mjs'),s=inspect();s.at=s.piece.starts[b]}", first2 - 1); press('face:print'); assert on() == str(first2 - 1)
        page.evaluate("async()=>{(await import('/compose.mjs')).inspect().sounds=true}"); press('play'); page.wait_for_function("b=>document.querySelector('.pfolio')?.dataset.page==='1'&&+document.querySelector('.pbar1.on')?.dataset.bars>=b", arg=first2, timeout=60000); shot('playing')
        # 鳴っている間にめくると、そのページにとどまる
        press('printTurn:-1'); page.wait_for_selector('.pfolio[data-page="0"]'); page.wait_for_timeout(1800); assert page.locator('.pfolio').get_attribute('data-page') == '0' and state()['free']; press('play'); press('return'); page.wait_for_selector('.pfolio[data-page="1"]')
        # 打ち込みに替えても同じ小節。並べると両方に出る
        at = state()['at']; press('face:typed'); page.wait_for_selector('.cview canvas'); assert state()['at'] == at and not page.locator('.cprint').is_visible(); press('face:both'); page.wait_for_selector('.pbar1.on'); assert page.locator('.cview canvas').is_visible(); shot('both'); page.locator('.pbar1').first.click(); page.wait_for_timeout(200); s = state(); assert s['at'] == s['starts'][int(on())]
        # 作曲の側でも使え、構成やスコアを押すと打ち込みに戻る。書き込みは打ち込みの譜面へ
        press('face:print'); press('mode:compose'); page.wait_for_selector('.pbar1.on'); assert page.locator('.cside').is_visible(); shot('compose'); press('view:score'); page.wait_for_selector('.cview canvas'); assert state()['face'] == 'typed'; press('mode:practice'); press('face:print'); press('mode:ink'); page.wait_for_selector('.cwrite:visible'); assert page.locator('.cview canvas').is_visible(); press('mode:practice')
        # 全画面では中央で操作を出す
        press('face:print'); press('full'); page.wait_for_selector('.pbar1.on'); assert not page.locator('.ctop').is_visible(); box = page.locator('.psheets').bounding_box(); page.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2); assert page.locator('.ctop').is_visible(); press('full')
        # 小節を足すと、見つけてある線を使ってすぐ合わせ直す。足した小節は原譜にない
        v = api('load', piece=one); p = v['piece']; step = p['starts'][2] - p['starts'][1]; cut = p['starts'][11]
        for q in p['parts']:
            for n in q['notes']: n['at'] += step if n['at'] >= cut else 0
            for d in q['dynamics']: d['at'] += step if d['at'] >= cut else 0
        p['bars'] += 1; api('save', piece=one, base=v['meta']['version'], next=p, summary='小節を足す'); fitted = lambda: (lambda x: x['map'] and len(x['map']['bars']) == BARS + 1 and not x['job'])(page.evaluate("async()=>{const {map,job}=(await import('/compose.mjs')).inspect().print.inspect();return {map,job:!!job}}"))
        for _ in range(100):
            if fitted(): break
            page.wait_for_timeout(200)
        assert fitted()
        m = state()['print']['map']; empty = [i + 1 for i, b in enumerate(m['bars']) if not b]; assert empty == [11], (empty, [(i + 1, b['at'], b['a'], b['b'], b.get('doubt')) for i, b in enumerate(m['bars'])]); page.evaluate("async()=>{const {inspect}=await import('/compose.mjs'),s=inspect();s.at=s.piece.starts[11]}"); press('face:print'); expect(page.locator('.pstate')).to_contain_text('原譜に見つかっていません')
        # 点線の段を決める。練習から「見直す」を押すと作曲の側で並べて開き、1段ずつ聞く
        kept = lambda: (json.loads((folder / 'print-user.json').read_text(encoding='utf8'))['by'] or {}).popitem()[1]['pins'] if (folder / 'print-user.json').exists() else []; idle = lambda: page.wait_for_function("()=>!document.querySelector('.pstate [role=status]')", timeout=30000); dots = lambda: len({b['at'] for b in state()['print']['map']['bars'] if b and b.get('doubt')})
        idle(); had = dots(); assert had >= 2, had; press('fixOpen'); page.wait_for_selector('.pfix'); page.wait_for_selector('.psys'); shot('fix'); assert state()['face'] == 'both' and page.locator('.cview canvas').is_visible(), state()['face']; q = page.locator('.pfix p b').inner_text(); a, z = [int(x) for x in q.replace(' 小節', '').split('〜')]
        assert state()['at'] == state()['starts'][a], '問いの段の最初の小節へ移る'; press('fixYes'); page.wait_for_timeout(150); idle(); assert kept()[0]['bar'] == a and [len(c) for _, c in kept()[0]['runs']] == [z - a + 2] and kept()[0]['by'] == 'user' and dots() < had
        # 1つ前に戻すと、記録も点線も戻る
        press('fixUndo'); idle(); page.wait_for_timeout(150); assert kept() == [] and dots() == had and str(a) in page.locator('.pfix p b').inner_text()
        # わざと違う番号にしても、決めたとおりになり、取り消せる
        page.fill('#fixNumber', str(a + 2)); press('fixFirst'); page.wait_for_timeout(150); idle(); m = state()['print']['map']; r = state()['print']['review']; assert any(p['bar'] == a + 2 for p in kept()) and (not r or m['bars'][a + 1]['at'] is not None); page.fill('#fixNumber', '0') if page.locator('#fixNumber').count() else None
        page.locator('.psys.mine').first.click(); page.wait_for_selector('.pfix'); lines = len(m['systems'][page.evaluate("()=>+document.querySelector('.psys.on').dataset.c.split(':')[1]")]['even']) - 1; press('fixEven'); page.wait_for_timeout(150); idle(); assert [len(c) - 1 for _, c in kept()[-1]['runs']] == [lines], (lines, kept()); press('fixUndo'); page.wait_for_timeout(150); idle(); page.locator('.psys.mine').first.click(); expect(page.locator('.pfix')).to_contain_text('手で決めた段'); shot('fix-mine'); press('fixDrop'); page.wait_for_timeout(150); idle(); assert kept() == [] and dots() == had
        # 結に番号を読んでもらう。結の代わりの小さなプログラム（モデルは動かさない）。切り抜きには印刷の番号が入っている
        (home / 'mode').write_text('error'); press('fixAsk'); expect(page.locator('.toast')).to_contain_text('GPU 使用許可'); (home / 'mode').write_text('slow'); press('fixAsk'); page.wait_for_selector('[data-c="fixQuiet"]'); press('fixQuiet'); page.wait_for_selector('[data-c="fixAsk"]', timeout=20000); assert kept() == []
        m = state()['print']['map']; starts = {}
        for i, b in enumerate(m['bars']):
            if b: starts.setdefault(b['at'], i + 1 - (1 if i > 10 else 0))
        (home / 'numbers.json').write_text(json.dumps({str(k): v for k, v in starts.items() if k})); (home / 'mode').write_text('ok'); press('fixAsk'); page.wait_for_function("()=>/結が .* 段を確かめました/.test(document.querySelector('.toast').textContent)", timeout=30000); idle(); assert dots() == 0 and kept() and all(p['by'] == '結' for p in kept()), (dots(), kept())
        got = json.loads((home / 'heads.json').read_text(encoding='utf8'))['heads']; im = Image.open(io.BytesIO(base64.b64decode(got[1]['image'].split(',')[1]))); assert im.size == (390, 240) and np.asarray(im.convert('L')).min() < 60; SHOTS and im.save(f'{SHOTS}/head.png'); shot('yui')
        # 結が決めた段も取り消せる。利用者が決め直した段は、もう一度頼んでも変わらない
        press('fixOpen') if not page.locator('.pfix').count() else None; page.locator('.psys.mine').first.click(); expect(page.locator('.pfix')).to_contain_text('結が、印刷の番号で確かめた')
        while page.locator('.psys.mine').count(): page.locator('.psys.mine').first.click(); page.wait_for_selector('[data-c="fixDrop"]'); press('fixDrop'); page.wait_for_timeout(200); idle()
        assert kept() == [] and dots() == had
        # Claude Code・Codex に頼む。切り抜きと短い文を作り、AI の答えは同じ保存を通る
        def mcp(*calls, name='claude-code'):
            lines = [dict(jsonrpc='2.0', id=0, method='initialize', params=dict(clientInfo=dict(name=name)))] + [dict(jsonrpc='2.0', id=i + 1, method='tools/call', params=dict(name='see', arguments=dict(piece=one, kind='print', **a))) for i, a in enumerate(calls)]
            return [json.loads(o)['result'] for o in subprocess.run(['node', 'tools/compose-mcp.mjs'], cwd=ROOT, env=env, input='\n'.join(map(json.dumps, lines)).encode() + b'\n', capture_output=True).stdout.splitlines()[1:]]
        r = mcp(dict())[0]; assert r['isError'] and 'AI に頼む' in r['content'][0]['text']
        press('fixOpen') if not page.locator('.pfix').count() else None; press('fixAi'); expect(page.locator('.toast')).to_contain_text('奏の依頼を進めて', timeout=20000); expect(page.locator('.cside')).to_contain_text('原譜の点線の段')
        r = mcp(dict())[0]['content']; words = r[0]['text']; pics = [Image.open(io.BytesIO(base64.b64decode(c['data']))) for c in r[1:]]; assert len(pics) == had and all(p.width <= 1568 and p.height <= 1568 for p in pics) and len(words) < 1500, (len(words), [p.size for p in pics])
        if SHOTS: [p.save(f'{SHOTS}/ai-{i}.png') for i, p in enumerate(pics)]; pathlib.Path(f'{SHOTS}/ai.txt').write_text(words, encoding='utf8')
        # 期待する音の数は、曲の中身と合っている
        P = api('load', piece=one)['piece']; block = words.split('\nn=1')[1].split('\nn=2')[0].splitlines(); bars = [int(x) for x in block[1].split()[1:]]; row = block[2].split(); q = next(p for p in P['parts'] if p['id'] == row[0]); want = [len({n['at'] for n in q['notes'] if P['starts'][b] <= n['at'] < P['starts'][b + 1]}) for b in bars]; assert [0 if w in ('休', '伸') else int(w.replace('長', '')) for w in row[1:]] == want, (row, want)
        # 利用者が決めた段は動かない。名乗りを user にしても、利用者の決定にはならない
        page.locator('.psys').nth(1).click(); expect(page.locator('.pfix')).to_contain_text('2段目'); press('fixYes'); page.wait_for_timeout(200); idle(); mine = kept(); assert len(mine) == 1 and mine[0]['by'] == 'user'
        r = mcp(dict(answers=['1 first=3', '2 ok', '9 ok', '全部OK']), name='user')[0]['content'][0]['text']; assert '利用者が決めた段' in r and 'n=9 はありません' in r and '第12小節から' in r and '読めません' in r, r
        assert mine[0] in kept() and [p['by'] for p in kept() if p['by'] != 'user'] == ['AI']; page.wait_for_function("()=>/ほかで決められました/.test(document.querySelector('.toast').textContent)", timeout=20000); idle(); assert dots() == 0
        press('fixOpen') if not page.locator('.pfix').count() else None; page.locator('.psys.mine').last.click(); expect(page.locator('.pfix')).to_contain_text('AI が確かめた段'); r = mcp(dict(answers=['2 undo']))[0]['content'][0]['text']; assert '取り消し' in r; page.wait_for_timeout(3500); idle(); assert len(kept()) == 1
        while page.locator('.psys.mine').count(): page.locator('.psys.mine').first.click(); page.wait_for_selector('[data-c="fixDrop"]'); press('fixDrop'); page.wait_for_timeout(200); idle()
        assert kept() == [] and dots() == had
        # 全部「合っている」と答えると、点線がなくなり、開き直しても残る
        for _ in range(8):
            if not page.locator('.pfix').count() or not dots(): break
            press('fixYes'); page.wait_for_timeout(200); idle()
        assert dots() == 0, dots(); sure = kept(); assert len(sure) >= 2; page.wait_for_timeout(200); press('fixClose') if page.locator('.pfix').count() else None; assert page.locator('.psys').count() == 0
        # AI の案は、決めた段を動かさない（保存の側で断る）。作り直しても残る
        (folder / 'print.json').unlink(); start(none); page.wait_for_timeout(300); start(one); press('mode:practice') if page.locator('[data-c="mode:practice"]:visible').count() else None; press('face:print'); page.wait_for_selector('.pbar1.on', timeout=60000); idle(); assert dots() == 0 and kept() == sure
        page.evaluate("async()=>{const {inspect}=await import('/compose.mjs'),s=inspect();s.at=0}"); press('face:print')
        # 開き直すと、計算せずに出る
        page.reload(); page.wait_for_selector('.studio,.piece'); seen = []; page.on('request', lambda r: seen.append(json.loads(r.post_data)['action']) if r.url.endswith('/vault/compose') else None); start(one); page.wait_for_selector('.pbar1.on'); assert 'printSeen' not in seen and 'printKeep' not in seen, seen
        # 画面の幅ごと
        for n, w, h in (('note', 1180, 720), ('tablet', 820, 1100), ('land', 1180, 820), ('phone', 402, 800)):
            page.set_viewport_size(dict(width=w, height=h)); page.wait_for_timeout(500); page.wait_for_selector('.pbar1.on'); shot(n); assert page.evaluate("()=>document.documentElement.scrollWidth<=innerWidth"); r = page.evaluate("()=>[...document.querySelectorAll('#compose .face button,#compose .pline button')].filter(b=>b.offsetWidth).map(b=>{const r=b.getBoundingClientRect();return [b.textContent,r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&r.height>=32]})"); assert all(x[1] for x in r), (n, r)
        press('fixOpen'); page.wait_for_selector('.pfix button'); page.wait_for_timeout(300); shot('phone-fix'); assert page.evaluate("()=>{const s=document.querySelector('.psheets').getBoundingClientRect(),b=document.querySelector('.psys.on').getBoundingClientRect();return s.height>150&&b.top>=s.top-2&&b.top<s.bottom-60}"); box = page.locator('.pfix').bounding_box(); assert box['x'] >= 0 and box['x'] + box['width'] <= 402; r = page.evaluate("()=>[...document.querySelectorAll('.pfix button')].map(b=>{const r=b.getBoundingClientRect();return [b.textContent,r.right<=innerWidth,r.height>=44]})"); assert all(x[1] and x[2] for x in r), r; press('fixClose'); press('mode:practice'); press('face:print'); page.wait_for_selector('.pbar1.on')
        press('printFit'); page.wait_for_timeout(300); assert page.evaluate("()=>{const f=document.querySelector('.pfolio');return f.offsetWidth>=innerWidth-24}"); shot('phone-wide'); press('printFit'); page.set_viewport_size(dict(width=1440, height=900))
        # 壊れた表は使わず、作り直す。別の PDF に替えたら、前の表は使わない
        (folder / 'print.json').write_text('{"v":1,', encoding='utf8'); assert api('print', piece=one)['print'] is None; start(none); page.wait_for_timeout(300); start(one); page.wait_for_selector('.pbar1.on', timeout=60000); assert api('print', piece=one)['print']
        w = fitz.open(); w.new_page(width=600, height=800).insert_text((80, 90), 'SYNTHETIC', fontsize=30); give(one, w.tobytes(), '白紙.pdf'); assert api('print', piece=one)['print'] is None and api('printSeen', piece=one)['pages'] is None
        start(none); page.wait_for_timeout(300); start(one); expect(page.locator('.pstate')).to_contain_text('見つけられませんでした', timeout=30000); assert page.locator('.pfolio canvas').is_visible(); shot('blank')
        # PDF が消えた PC では、打ち込みだけになる
        for f in folder.glob('source-*.pdf'): f.unlink()
        start(none); page.wait_for_timeout(300); start(one); page.wait_for_selector('.cview canvas'); page.wait_for_timeout(300); assert page.locator('#compose .face').count() == 0
        assert not errors, errors; assert not outside, outside; assert server.poll() is None; print('OK'); edge.close()
finally:
    server.kill()
