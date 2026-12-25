"""曲の元の PDF と、選んだ画像を表紙にする。PC の画面と AI の道具を、実際のサーバーで動かす。縦・横・見開き・大きい画像。
npm run build の後に python tools/test_piece_pdf.py。合成の PDF と一時フォルダーだけを使う。"""
import hashlib, io, json, os, pathlib, socket, subprocess, tempfile, time, urllib.error, urllib.request, warnings
from PIL import Image
from playwright.sync_api import sync_playwright, expect
with warnings.catch_warnings(): warnings.simplefilter('ignore'); import fitz

ROOT = pathlib.Path(__file__).resolve().parent.parent; SHOTS = os.environ.get('KANADE_SHOTS'); SCORE = 'key C\ntempo 1 90\npart vln1\n@vln1 1 {mf} c5:4 d5 e5 f5 | g5:1'
home = pathlib.Path(tempfile.mkdtemp(prefix='kanade-pdf-'))
with socket.socket() as s: s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
env = {k: v for k, v in os.environ.items() if not k.startswith('KANADE_')} | dict(KANADE_TEST_PORT=str(port), KANADE_VAULT=str(home / 'v'), KANADE_COMPOSE=str(home / 'p'), KANADE_SOUNDS=str(home / 's'), KANADE_BACKUP=str(home / 'b'), KANADE_DIST=str(ROOT / 'dist'), LOCALAPPDATA=str(home)); (home / 'v').mkdir()
origin = f'http://127.0.0.1:{port}/'; server = subprocess.Popen(['node', 'tools/serve.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL)


def sheet(w, h, pages=2):
    """端まで題名があり、四隅に色の印がある合成の楽譜。切れれば印がなくなる"""
    doc = fitz.open()
    for n in range(pages):
        p = doc.new_page(width=w, height=h)
        for x, y, c in ((0, 0, (1, 0, 0)), (w - 40, 0, (0, 1, 0)), (0, h - 40, (0, 0, 1)), (w - 40, h - 40, (1, 0, 1))): p.draw_rect(fitz.Rect(x, y, x + 40, y + 40), color=c, fill=c)
        p.insert_text((60, 80), f'SYNTHETIC {n + 1}', fontsize=w / 14)
        for k in range(5): p.draw_line((60, 160 + k * 9), (w - 60, 160 + k * 9))
    return doc.tobytes()


def ai(*calls):
    lines = [dict(jsonrpc='2.0', id=0, method='initialize', params=dict(clientInfo=dict(name='claude-code')))] + [dict(jsonrpc='2.0', id=i + 1, method='tools/call', params=dict(name='piece', arguments=a)) for i, a in enumerate(calls)]
    res = [json.loads(o)['result'] for o in subprocess.run(['node', 'tools/compose-mcp.mjs'], cwd=ROOT, env=env, input='\n'.join(map(json.dumps, lines)).encode() + b'\n', capture_output=True).stdout.splitlines()[1:]]
    return [dict(error=r['content'][0]['text']) if r.get('isError') else json.loads(r['content'][0]['text']) for r in res]


CORNERS = '''async s=>{const e=document.querySelector(s),c=document.createElement('canvas');c.width=e.naturalWidth;c.height=e.naturalHeight;const g=c.getContext('2d');g.drawImage(e,0,0);const at=(x,y)=>{const d=g.getImageData(x,y,1,1).data;return (d[0]>150?'R':'')+(d[1]>150?'G':'')+(d[2]>150?'B':'')},w=c.width,h=c.height;return [w,h,at(4,4),at(w-5,4),at(4,h-5),at(w-5,h-5)]}'''
try:
    for _ in range(80):
        try: urllib.request.urlopen(origin).read(); break
        except OSError: time.sleep(.1)
    shapes = dict(縦=(595, 842), 横=(842, 595), 見開き=(1190, 842)); files = {k: sheet(*v) for k, v in shapes.items()}; paths = {k: home / f'{k}の楽譜.pdf' for k in files}
    for k, b in files.items(): paths[k].write_bytes(b)
    (home / 'にせもの.pdf').write_bytes(b'hello'); (home / 'memo.txt').write_bytes(files['縦'])
    ids = dict(zip(files, [r['piece'] for r in ai(*[dict(action='start', title=f'{k}の曲', text=SCORE) for k in files])]))
    # AI は、この PC の PDF だけを渡せる。同じものを渡しても増えない
    r = ai(dict(action='about', piece=ids['横'], about=dict(pdf=str(paths['横']))), dict(action='about', piece=ids['横'], about=dict(pdf=str(paths['横']))), dict(action='about', piece=ids['横'], about=dict(pdf=str(home / 'にせもの.pdf'))), dict(action='about', piece=ids['横'], about=dict(pdf=str(home / 'memo.txt'))), dict(action='about', piece=ids['横'], about=dict(pdf=str(home / 'ない.pdf'))))
    assert r[0]['sourcePdf'] == '横の楽譜.pdf' and all('error' in x for x in r[2:]), r; kept = lambda k: sorted((home / 'p' / ids[k]).glob('source-*.pdf')); assert len(kept('横')) == 1 and kept('横')[0].read_bytes() == files['横']
    with sync_playwright() as pw:
        edge = pw.chromium.launch(channel='msedge'); ctx = edge.new_context(viewport=dict(width=1440, height=900)); page = ctx.new_page(); page.set_default_timeout(9000); errors = []; page.on('pageerror', lambda e: errors.append(str(e))); page.goto(origin); page.wait_for_selector('.studio,.piece'); page.evaluate('()=>sessionStorage.clear()'); page.goto(origin); page.wait_for_selector('.piece')
        shot = lambda n: SHOTS and page.screenshot(path=f'{SHOTS}/pdf-{n}.png'); do = lambda op: page.locator(('#modal[open] ' if page.locator('#modal[open]').count() else '') + f'[data-do="{op}"]:visible').first.click(); img = lambda k: f".piece[data-piece={ids[k]}] .paper img"

        def give(op, name, data, mime):
            with page.expect_file_chooser() as fc: do(op)
            fc.value.set_files(dict(name=name, mimeType=mime, buffer=data))
        for k in ('縦', '見開き'):
            do(f'pieceMenu:{ids[k]}'); page.wait_for_selector('.about-form'); give(f'pieceFile:{ids[k]}:pdf', f'{k}の楽譜.pdf', files[k], 'application/pdf'); page.wait_for_selector('.about-pdf'); got = page.locator('.about-pdf').inner_text(); assert f'{k}の楽譜.pdf' in got, got; assert not page.locator('[data-share]').is_checked(); page.wait_for_function("()=>document.querySelector('.about-covers [aria-pressed=true]')?.textContent.includes('PDF')"); do('close')
        for k, (w, h) in shapes.items():   # 切らずに全体が入る。四隅の印が残り、比も同じ
            page.wait_for_selector(img(k)); page.wait_for_function('s=>document.querySelector(s)?.naturalWidth>0', arg=img(k)); got = page.evaluate(CORNERS, img(k)); assert abs(got[0] / got[1] - w / h) < .02 and got[2:] == ['R', 'G', 'B', 'RB'], (k, got)
            box = page.evaluate("s=>{const e=document.querySelector(s),r=e.getBoundingClientRect(),b=e.parentElement.getBoundingClientRect();return [getComputedStyle(e).objectFit,r.top>=b.top-1&&r.bottom<=b.bottom+1]}", img(k)); assert box == ['contain', True], box
        shot('shelf'); assert kept('縦')[0].read_bytes() == files['縦'], '受け取った PDF が変わった'
        # 開いてページを送れる。別の PDF にすると表紙も替わり、前の PDF は残る
        do(f"pieceMenu:{ids['縦']}"); page.wait_for_selector('.about-form'); shot('menu'); do(f"piecePdf:{ids['縦']}"); page.wait_for_selector('.preview-page canvas'); assert page.locator('.preview output').inner_text() == '1 / 2'; page.locator('[data-go="1"]').click(); page.wait_for_function("()=>document.querySelector('.preview output').textContent==='2 / 2'"); shot('open'); do('close')
        was = page.get_attribute(img('縦'), 'src'); do(f"pieceMenu:{ids['縦']}"); page.wait_for_selector('.about-form'); give(f"pieceFile:{ids['縦']}:pdf", '別の楽譜.pdf', sheet(700, 500, 1), 'application/pdf'); page.wait_for_function("()=>document.querySelector('.about-pdf')?.textContent.includes('別の楽譜')"); do('close'); page.wait_for_function("([s,w])=>{const e=document.querySelector(s);return e&&e.src!==w&&e.naturalWidth>e.naturalHeight}", arg=[img('縦'), was]); assert len(kept('縦')) == 2
        # 選んだ画像。とても大きくても小さくして、切らない。画像でないものは断る
        big = io.BytesIO(); im = Image.effect_noise((3000, 4200), 90).convert('RGB'); im.paste((255, 0, 0), (0, 0, 300, 300)); im.paste((255, 0, 255), (2700, 3900, 3000, 4200)); im.save(big, 'PNG'); do(f"pieceMenu:{ids['横']}"); page.wait_for_selector('.about-form'); give(f"pieceFile:{ids['横']}:image", 'photo.png', big.getvalue(), 'image/png'); page.wait_for_function("()=>document.querySelector('.about-covers [aria-pressed=true]')?.textContent.includes('選んだ画像')"); do('close'); s = f".piece[data-piece={ids['横']}] .piece-art:not(.paper) img"; page.wait_for_selector(s); page.wait_for_function('s=>document.querySelector(s).naturalWidth>0', arg=s); got = page.evaluate(CORNERS, s); assert abs(got[0] / got[1] - 3000 / 4200) < .02 and got[2] == 'R' and got[5] == 'RB', got
        do(f"pieceMenu:{ids['横']}"); page.wait_for_selector('.about-form'); give(f"pieceFile:{ids['横']}:image", 'x.png', b'not an image', 'image/png'); expect(page.locator('.about-told')).to_contain_text('開けません'); assert page.locator('#modal[open]').count(); give(f"pieceFile:{ids['横']}:pdf", 'x.pdf', b'not a pdf', 'application/pdf'); expect(page.locator('.about-told')).to_contain_text('PDF ではない')
        page.locator('[data-share]').check(); expect(page.locator('#aboutSaid')).to_contain_text('PDF も届きます'); do('close'); m = json.loads((home / 'p' / ids['横'] / 'piece.json').read_text(encoding='utf8')); assert m['about']['share'][0] is True and len(m['versions']) == 1 and all(len(m['about'][k][0]) <= 64000 for k in ('own', 'page')); page.reload(); page.wait_for_selector(s)
        assert server.poll() is None, 'サーバーが落ちた'
        # 壊れたファイルは、開かずに知らせる
        kept('見開き')[0].write_bytes(files['見開き'][:-9] + b'x' * 9); do(f"pieceMenu:{ids['見開き']}"); page.wait_for_selector('.about-form'); do(f"piecePdf:{ids['見開き']}"); expect(page.locator('#notice')).to_contain_text('壊れています'); assert server.poll() is None, 'サーバーが落ちた'; assert not errors, errors; print('OK'); edge.close()
finally:
    server.kill()
