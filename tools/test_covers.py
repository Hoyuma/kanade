"""作曲の棚の表紙・一覧・並び替え・曲の情報・タグの候補。PC の画面と、AI の道具（MCP）を実際に動かす。
npm run build の後に python tools/test_covers.py。合成の曲と一時フォルダーだけを使う。"""
import json, os, pathlib, socket, subprocess, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright, expect

ROOT = pathlib.Path(__file__).resolve().parent.parent; SHOTS = os.environ.get('KANADE_SHOTS')
SCORE = 'key {k}\ntempo 1 {t}\npart vln1\npart vc\npart tp\n@vln1 1 {{mf}} c5:8 d5 e5 f5 g5 f5 e5 d5 | e5:4 g5 c6 g5 | a5:2 g5 | c5:1\n@vc 1 {{p}} c3:2 g3 | a2:1 | f2:2 g2 | c3:1\n@tp 3 {{f}} c5:4 e5 g5 c6 | c5:1'
COVER = '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#1b2550"/><circle cx="112" cy="40" r="14" fill="#ffe9bd"/><path d="M0 72L60 50L160 80V100H0z" fill="#33466b"/></svg>'
home = pathlib.Path(tempfile.mkdtemp(prefix='kanade-covers-'))
with socket.socket() as s: s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
env = {k: v for k, v in os.environ.items() if not k.startswith('KANADE_')} | dict(KANADE_TEST_PORT=str(port), KANADE_VAULT=str(home / 'v'), KANADE_COMPOSE=str(home / 'p'), KANADE_SOUNDS=str(home / 's'), KANADE_BACKUP=str(home / 'b'), KANADE_DIST=str(ROOT / 'dist'), LOCALAPPDATA=str(home)); (home / 'v').mkdir()
origin = f'http://127.0.0.1:{port}/'; server = subprocess.Popen(['node', 'tools/serve.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL)


def ai(*calls):
    """AI の道具を、本物と同じ口（標準入出力）で呼ぶ"""
    lines = [dict(jsonrpc='2.0', id=0, method='initialize', params=dict(clientInfo=dict(name='claude-code')))] + [dict(jsonrpc='2.0', id=i + 1, method='tools/call', params=dict(name='piece', arguments=a)) for i, a in enumerate(calls)]
    out = subprocess.run(['node', 'tools/compose-mcp.mjs'], cwd=ROOT, env=env, input='\n'.join(map(json.dumps, lines)).encode() + b'\n', capture_output=True).stdout.splitlines()[1:]; res = [json.loads(o)['result'] for o in out]
    return [dict(error=r['content'][0]['text']) if r.get('isError') else json.loads(r['content'][0]['text']) for r in res]


try:
    for _ in range(80):
        try: urllib.request.urlopen(origin).read(); break
        except OSError: time.sleep(.1)
    ids = {}
    for i, t in enumerate(['い　夜の港', 'ろ　朝の丘', 'は　雨の庭', 'に　星の道']): ids[t[0]] = ai(dict(action='start', title=t, text=SCORE.format(k=['C', 'G', 'F', 'D'][i], t=80 + i * 10)))[0]['piece']; time.sleep(.02)
    r = ai(dict(action='about', piece=ids['い'], about=dict(composer='架空 一郎', band='弦楽', level=4, cover=COVER, tags=[dict(name='静かな曲', why='弱い音'), dict(name='新しい名前')])), dict(action='about', piece=ids['ろ'], about=dict(composer='阿部 仮', level=2)), dict(action='about', piece=ids['は'], about=dict(cover='<svg viewBox="0 0 1 1"><script>x</script></svg>')), dict(action='about', piece=ids['は'], about=dict(colour='x')))
    assert r[0]['written'] == ['composer', 'band', 'level'] and r[0]['hasCover'] and 'script' in r[2]['error'] and 'colour' in r[3]['error'], r
    with sync_playwright() as pw:
        edge = pw.chromium.launch(channel='msedge')
        for w, h in ((1440, 900), (390, 800)):
            ctx = edge.new_context(viewport=dict(width=w, height=h), has_touch=w < 500); errors = []; page = ctx.new_page(); page.set_default_timeout(9000); page.on('pageerror', lambda e: errors.append(str(e))); page.goto(origin); page.wait_for_selector('.studio,.piece'); page.evaluate('()=>sessionStorage.clear()'); page.goto(origin); page.wait_for_selector('.piece')
            shot = lambda n: SHOTS and page.screenshot(path=f'{SHOTS}/covers-{w}-{n}.png'); do = lambda op: page.locator(('#modal[open] ' if page.locator('#modal[open]').count() else '') + f'[data-do="{op}"]:visible').first.click(); titles = lambda: [t[0] for t in page.locator('.piece b').all_inner_texts()]; press = lambda k: (page.locator(f'.shelf-look [data-shelf={k}]').click(), page.wait_for_timeout(80)); sort = lambda k: (page.select_option('#pieceSort', k), page.wait_for_timeout(80))
            # どの曲にも表紙が出る。AI の表紙と、冒頭の譜面
            page.wait_for_function("()=>{const l=[...document.querySelectorAll('.piece .piece-art')];return l.length===4&&l.every(e=>e.firstChild?.naturalWidth>0)}"); src = page.locator('.piece img').evaluate_all('l=>l.map(e=>e.src.slice(0,18))'); assert sorted(src).count('data:image/svg+xml') == 1 and sum(s.startswith('data:image/png') for s in src) == 3, src
            assert page.evaluate("async()=>{const e=[...document.querySelectorAll('.piece img')].find(e=>e.src.startsWith('data:image/png')),c=document.createElement('canvas');c.width=e.naturalWidth;c.height=e.naturalHeight;const g=c.getContext('2d');g.drawImage(e,0,0);const d=g.getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]<120)n++;return n>2000}"), '表紙が白紙'
            big = "k=>[...document.querySelectorAll('.piece')].every(e=>{const c=e.getBoundingClientRect(),a=e.querySelector('.piece-art').getBoundingClientRect(),b=e.querySelector('b').getBoundingClientRect();return Math.abs(a.width/a.height-1.6)<.1&&a.width>=k&&b.height>14&&b.bottom<=c.bottom&&c.height>=a.height})"; assert page.evaluate(big, 150), '表紙かカードがつぶれている'
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'); shot('shelf')
            sort('title'); assert titles() == ['い', 'に', 'は', 'ろ'], titles(); press('turn'); assert titles() == ['ろ', 'は', 'に', 'い']; sort('level'); assert titles()[:2] == ['い', 'ろ'], titles(); press('turn'); assert titles()[:2] == ['ろ', 'い'], titles(); sort('created'); assert titles() == ['に', 'は', 'ろ', 'い'], titles(); press('rows'); high = page.locator('.prow').first.bounding_box()['height']; assert high <= 72 and page.locator('.prow').count() == 4, high; shot('rows')
            cell = "()=>[...document.querySelectorAll('.prow')].every(e=>{const r=e.getBoundingClientRect(),a=e.querySelector('.piece-art').getBoundingClientRect(),b=e.querySelector('b').getBoundingClientRect();return a.width>=60&&a.height>=50&&b.height>14&&b.left>=a.right&&b.bottom<=r.bottom+1&&[...e.querySelectorAll('button')].every(x=>!x.offsetWidth||x.offsetHeight>=38)})"; assert page.evaluate(cell), '一覧がつぶれている'
            if w > 1200:   # 見出しと列がそろい、見出しで並び替わる
                assert page.evaluate("()=>{const h=[...document.querySelectorAll('.prow-head>*')].map(e=>e.getBoundingClientRect().left),r=document.querySelector('.prow'),x=s=>r.querySelector(s).getBoundingClientRect().left;return [['.r-title',1],['.r-who',2],['.r-band',3],['.r-ver',4],['.tagline',5],['.r-link',6]].every(([s,i])=>Math.abs(x(s)-h[i])<9)}"), '列がずれている'
                gap = page.evaluate("()=>[...document.querySelectorAll('.prow')].flatMap(r=>{const l=['.r-title','.r-who','.r-band','.r-ver','.tagline','.r-link'].map(s=>r.querySelector(s).getBoundingClientRect());return l.slice(1).map((b,i)=>b.left-l[i].right)})"); assert min(gap) >= 12, ('列の間が空いていない', gap)
                page.locator('[data-shelf="by:title"]').click(); page.wait_for_timeout(80); assert titles() == ['い', 'に', 'は', 'ろ'] and page.input_value('#pieceSort') == 'title'; page.locator('[data-shelf="by:title"]').click(); page.wait_for_timeout(80); assert titles() == ['ろ', 'は', 'に', 'い']; sort('created')
            # 切り替えても、検索・並び・選んだ曲は消えない
            page.fill('#findPiece', '丘'); assert titles() == ['ろ']; press('cover'); assert titles() == ['ろ']; page.fill('#findPiece', ''); page.locator('[data-tag=pick]').click(); page.locator('.piece b').first.click(); press('rows'); assert page.locator('.prow.picked').count() == 1 and page.locator('.pickbar').is_visible(); page.locator('[data-tag=pick]').click(); assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            page.reload(); page.wait_for_selector('.pieces.as-rows .piece'); assert titles() == ['に', 'は', 'ろ', 'い'], '並びを覚えていない'; press('cover'); page.fill('#findPiece', '架空'); assert titles() == ['い']; page.fill('#findPiece', '')
            # 曲の情報。書いた所から保存し、窓は閉じない。AI は上書きせず、案を出す
            memo = f'終わりは静かに{w}'; do(f"pieceMenu:{ids['い']}"); page.wait_for_selector('.about-form'); page.fill('[data-about=memo]', memo); page.keyboard.press('Tab'); expect(page.locator('#aboutSaid')).to_have_text('保存しました'); page.wait_for_function("()=>[...document.querySelectorAll('[data-own]')].every(e=>e.firstChild)"); shot('info')
            said = ai(dict(action='about', piece=ids['い'], about=dict(memo=f'冒頭は低音から{w}', event='春の会')))[0]; assert said['ideas'] == ['memo'] and said['about']['memo'] == memo, said; do('close'); page.reload(); page.wait_for_selector('.piece'); do(f"pieceMenu:{ids['い']}"); page.wait_for_selector('.about-idea'); shot('idea'); do('pieceIdea:memo:1'); page.wait_for_function("()=>!document.querySelector('.about-idea')"); assert page.locator('#modal[open]').count() and page.input_value('[data-about=memo]') == f'{memo}\n冒頭は低音から{w}'
            do(f"pieceCover:{ids['い']}:auto"); page.wait_for_function("()=>document.querySelector('.about-covers [aria-pressed=true]')?.textContent.includes('自動')"); do(f"pieceCover:{ids['い']}:ai"); page.wait_for_function("()=>document.querySelector('.about-covers [aria-pressed=true]')?.textContent.includes('AI')"); do('close')
            # タグの候補。新しい名前は初めは選ばれない。選んだものだけ付き、同じことを二度聞かない
            if w > 500:
                do('pieceTags'); page.wait_for_selector('.about-cand'); assert page.locator('.cand[aria-pressed=true]').count() == 0; page.locator('.cand', has_text='静かな曲').click(); shot('cand'); do('pieceTagsPut'); page.wait_for_function("()=>!document.querySelector('.about-wait')"); assert '静かな曲' in page.locator(f".piece[data-piece={ids['い']}]").locator('.tagline').get_attribute('data-words')
                page.wait_for_timeout(300); again = ai(dict(action='about', piece=ids['い'], about=dict(tags=['静かな曲', '新しい名前'])), dict(action='about', piece=ids['ろ'], about=dict(tags=[dict(name='静かな曲', why='同じ感じ')]))); assert 'suggested' not in again[0] and '静かな曲' in again[1]['existingTags'], again
                page.reload(); page.wait_for_selector('.about-wait'); do('pieceTags'); page.wait_for_selector('.about-cand'); assert page.locator('.cand[aria-pressed=true]').count() == 1, 'すでにある名前は選んである'; do('pieceTagsNone'); page.wait_for_function("()=>!document.querySelector('.about-wait')")
                # 両方を持つ曲がないタグも残り、0件と次の手が分かる
                tag = lambda op, name=None: (page.locator(('.tagsheet[open] ' if page.locator('.tagsheet[open]').count() else '') + f'[data-tag="{op}"]' + (f'[data-name="{name}"]' if name else '') + ':visible').first.click(), page.wait_for_timeout(150)); page.locator(f".piece[data-piece={ids['ろ']}]").locator('[data-tag=song]').click(); page.fill('#tagWord', '吹奏楽'); page.keyboard.press('Enter'); tag('shut')
                tag('toggle', '静かな曲'); assert titles() == ['い']; zero = page.locator('.tagbar .zero', has_text='吹奏楽'); assert zero.count() == 1 and '0' in zero.inner_text(); shot('one'); zero.click(); page.wait_for_timeout(150); assert not titles() and '両方を持つ曲は' in page.locator('.tagnone').inner_text() and 'かつ' in page.locator('.tagbar').inner_text(); shot('zero'); tag('only', '吹奏楽'); assert titles() == ['ろ']; tag('clear'); assert len(titles()) == 4
            assert not errors, errors; print(w, 'OK'); ctx.close()
        edge.close()
    kept = json.loads((home / 'p' / ids['い'] / 'piece.json').read_text(encoding='utf8')); assert len(kept['versions']) == 1, '情報で版が増えた'
finally:
    server.kill()
