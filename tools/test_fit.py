"""長い名前でも文字が枠で切れず、省いた所は全文が読めること。作曲と譜面の棚、表紙と一覧、広い画面からスマホまで、文字を大きくした表示も。
npm run build の後に python tools/test_fit.py [幅…]。合成の題名と一時フォルダーだけを使う。KANADE_SHOTS に場所を入れると画面を残す。"""
import json, os, pathlib, socket, subprocess, sys, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent; SHOTS = os.environ.get('KANADE_SHOTS')
SCORE = 'key C\ntempo 1 90\nsection 1-3 とても長い区間の名前がここに入ります\npart vln1 name=とても長い名前の第一ヴァイオリン独奏\npart vc\n@vln1 1 {mf} c5:8 d5 e5 f5 g5 f5 e5 d5 | e6:4 g6 c7 g6 | c5:1\n@vc 1 {p} c3:2 g3 | c2:1 | c3:1'
# 曲名の全角の空きは、保存のときに半角になる
LONG = ['交響的幻想曲「架空の海辺に寄せる七つの小さな情景」より 終楽章（改訂版・演奏会用の抜粋）', 'Pneumonoultramicroscopicsilicovolcanoconiosis', '组曲《ぎゃぐゅぴ》op.12-3 [jgypq] ～副題：とても静かな夜～', '短い']
WHO = dict(composer='架空　長五郎左衛門之助 / Maximilian Overlonglastname-Example', arranger='編曲者　山川谷野 仮名子（架空楽団専属）', band='大編成の管弦楽と混声合唱、児童合唱、電子オルガン', level=4, event='第3回', memo='x')
TAGS = ['とても長いタグの名前がここに入っていて三十字に届きそうなもの', '第3回演奏会', '練習中', 'ぎゃjgy']
home = pathlib.Path(tempfile.mkdtemp(prefix='kanade-fit-'))
with socket.socket() as s: s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
env = {k: v for k, v in os.environ.items() if not k.startswith('KANADE_')} | dict(KANADE_TEST_PORT=str(port), KANADE_VAULT=str(home / 'v'), KANADE_COMPOSE=str(home / 'p'), KANADE_SOUNDS=str(home / 's'), KANADE_BACKUP=str(home / 'b'), KANADE_DIST=str(ROOT / 'dist'), LOCALAPPDATA=str(home)); (home / 'v').mkdir()
origin = f'http://127.0.0.1:{port}/'; server = subprocess.Popen(['node', 'tools/serve.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL)
# 文字の実際の範囲が、切り落とす枠（overflow）の中にあるか。「…」にする枠は横だけ許す
CLIP = '''()=>{const bad=[],walk=document.createTreeWalker(document.querySelector('.tagsheet[open]')??document.querySelector('#modal[open]')??document.querySelector('#screen'),NodeFilter.SHOW_TEXT);
 for(let n;n=walk.nextNode();){if(!n.data.trim()||n.parentElement.closest('option,select,svg,script,style'))continue;const e=n.parentElement;if(!e.offsetWidth||getComputedStyle(e).visibility==='hidden'||getComputedStyle(e).color==='rgba(0, 0, 0, 0)')continue;const g=document.createRange();g.selectNodeContents(n);const size=parseFloat(getComputedStyle(e).fontSize);
  for(const r of g.getClientRects())for(let a=e;a&&a.id!=='screen'&&a!==document.body;a=a.parentElement){const s=getComputedStyle(a);if(s.overflowX==='visible'&&s.overflowY==='visible')continue;const b=a.getBoundingClientRect(),clamp=s.webkitLineClamp!=='none',dots=s.textOverflow==='ellipsis'&&s.whiteSpace==='nowrap'&&(s.display!=='flex'&&s.display!=='inline-flex');
   if(/auto|scroll/.test(s.overflowX+s.overflowY))break;const slack=(r.height-size)/2;   // 行の余白は切れてもよい。字の高さは切れてはいけない
   if(!clamp&&(r.top+slack<b.top-.6||r.bottom-slack>b.bottom+.6))bad.push(['縦',n.data.slice(0,14),a.className]);if(clamp&&r.top+slack>=b.bottom-.6)break;if(clamp&&r.bottom-slack>b.bottom+.6)bad.push(['行の途中',n.data.slice(0,14),a.className]);if(clamp&&r.bottom>b.bottom-size*1.7)break;   // 省かれる最後の行は、ブラウザーが「…」に替える
   if(!dots&&(r.left<b.left-1||r.right>b.right+1))bad.push(['横',n.data.slice(0,14),a.className]);if(dots||clamp)break}}
 return bad.slice(0,6)}'''
CUT = "async s=>{const m=await import('./full-text.mjs');return [...document.querySelectorAll(s)].filter(e=>m.cut(e)).length}"
try:
    for _ in range(80):
        try: urllib.request.urlopen(origin).read(); break
        except OSError: time.sleep(.1)
    lines = [dict(jsonrpc='2.0', id=0, method='initialize', params=dict(clientInfo=dict(name='t')))]; call = lambda n, a: lines.append(dict(jsonrpc='2.0', id=len(lines), method='tools/call', params=dict(name=n, arguments=a))); run = lambda: [json.loads(json.loads(x)['result']['content'][0]['text']) for x in subprocess.run(['node', 'tools/compose-mcp.mjs'], cwd=ROOT, env=env, input='\n'.join(map(json.dumps, lines)).encode() + b'\n', capture_output=True).stdout.splitlines()[1:]]
    for t in LONG: call('piece', dict(action='start', title=t, text=SCORE))
    ids = [r['piece'] for r in run()]; del lines[1:]
    for i in ids[:3]: call('piece', dict(action='about', piece=i, about={**WHO, **(dict(cover='<svg viewBox="0 0 100 160"><rect width="100" height="160" fill="#246"/><circle cx="50" cy="8" r="8" fill="#fc3"/><circle cx="50" cy="152" r="8" fill="#fc3"/></svg>') if i == ids[2] else {})}))
    assert '余白' in run()[2]['cover']
    with sync_playwright() as pw:
        edge = pw.chromium.launch(channel='msedge')
        for w, h in ((1920, 1000), (1093, 614), (390, 800), (360, 640)):
            if sys.argv[1:] and str(w) not in sys.argv[1:]: continue
            touch = w < 500; ctx = edge.new_context(viewport=dict(width=w, height=h), has_touch=touch, is_mobile=touch); page = ctx.new_page(); page.set_default_timeout(8000); errors = []; page.on('pageerror', lambda e: errors.append(str(e))); page.goto(origin); page.wait_for_selector('.studio,.piece'); page.evaluate('()=>sessionStorage.clear()'); page.goto(origin); page.wait_for_selector('.piece')
            page.evaluate("async([ids,tags,long])=>{const m=await import('./tags.mjs'),{openLibrary,io}=await import('./storage.mjs');for(const t of tags){m.book.make(t);for(const i of ids.slice(0,3))m.book.add(i,t)}const db=await openLibrary();const l=await io(db,s=>s.getAll());for(const [k,x] of l.entries()){x.title=long[k%3];x.concert=long[(k+1)%3].slice(0,80);x.part=long[1];x.info={composer:long[0].slice(0,100),arranger:long[1]};await io(db,s=>s.put(x,x.id));for(const t of tags)m.book.add(x.id,t)}await m.changed();db.close()}", [ids, TAGS, LONG]); page.reload(); page.wait_for_selector('.piece')
            shot = lambda n: SHOTS and page.screenshot(path=f'{SHOTS}/fit-{w}-{n}.png'); view = lambda k: (page.locator(f'.shelf-look [data-shelf={k}]').click(), page.wait_for_timeout(200))
            for big in (False, True):
                if big: page.add_style_tag(content='html{font-size:21px!important}.piece small,.tagline,.tagline .tags>span,.r-who,.r-band,.r-ver,.link,.tagchip{font-size:17px!important}')
                for kind in ('compose', 'score'):
                    page.locator(f'[data-do="shelf:{kind}"]:visible').first.click(); page.wait_for_selector('.piece' if kind == 'compose' else '.scores .album')
                    for v in ('cover', 'rows'):
                        view(v)
                        if kind == 'compose' and v == 'rows' and w > 1000: gap = page.evaluate("()=>[...document.querySelectorAll('.prow')].flatMap(r=>{const l=['.r-title','.r-who','.r-band','.r-ver','.tagline','.r-link'].map(s=>r.querySelector(s).getBoundingClientRect());return l.slice(1).map((b,i)=>b.left-l[i].right)})"); assert min(gap) >= 12, (w, '列の間が空いていない', gap)
                        bad = page.evaluate(CLIP); shot(f'{kind}-{v}{"-big" if big else ""}'); assert not bad, (w, kind, v, big, bad); assert page.evaluate("()=>[...document.querySelectorAll('.tagline .tags')].every(b=>{if(!b.clientWidth)return true;const l=[...b.querySelectorAll(':scope>span')].filter(e=>!e.hidden),r=b.querySelector('.rest');return !r||l.length>0&&l.every(e=>e.clientWidth>=Math.min(e.scrollWidth,34))&&l.length+(r.hidden?0:+r.textContent.slice(1))===+r.dataset.all})"), (w, kind, v, big, 'タグの数が合わない'); assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), (w, kind, v, big, 'はみ出し')
            page.reload(); page.wait_for_selector('.album'); page.locator('[data-do="shelf:compose"]:visible').first.click(); page.wait_for_selector('.piece'); view('rows'); title = '.prow .r-title b'; assert page.evaluate(CUT, title) >= 1; tip = lambda: page.evaluate("()=>{const e=document.querySelector('.full-text');return e?.matches(':popover-open')?e.innerText:''}"); inside = lambda: page.evaluate("()=>{const r=document.querySelector('.full-text').getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight}")
            row = lambda i: page.locator(f'.prow[data-piece={ids[i]}]'); b = row(0).locator('b').bounding_box(); x, y = b['x'] + 30, b['y'] + b['height'] / 2; opened = lambda: page.evaluate("()=>!document.querySelector('#compose').hidden")
            if not touch:   # カーソルと、キーボード。短い名前には出ない
                page.mouse.move(x, y); page.wait_for_timeout(250); assert not tip(); page.wait_for_timeout(450); assert tip() == LONG[0] and inside(), tip(); shot('tip'); page.keyboard.press('Escape'); assert not tip()
                s = row(3).locator('b').bounding_box(); page.mouse.move(s['x'] + 5, s['y'] + 5); page.wait_for_timeout(700); assert not tip(), tip(); page.mouse.move(2, 2); row(0).locator('.piece-open').focus(); page.keyboard.press('Shift+Tab'); page.keyboard.press('Tab'); page.wait_for_timeout(600); assert LONG[0] in tip() and '編 ' in tip() and inside(), tip(); page.keyboard.press('Tab'); page.wait_for_timeout(50); assert LONG[0] not in tip(); page.mouse.move(x, y); page.wait_for_timeout(700); assert tip(); page.mouse.click(x, y); page.wait_for_timeout(500); assert opened() and not tip(), '押しても曲が開かない'
            else:           # 長押しで全文。押せば開く。送っている間は出ない
                cdp = ctx.new_cdp_session(page); send = lambda t, px=x, py=y: cdp.send('Input.dispatchTouchEvent', dict(type=t, touchPoints=[] if t == 'touchEnd' else [dict(x=px, y=py)]))
                send('touchStart'); page.wait_for_timeout(700); assert tip() == LONG[0] and inside(), tip(); shot('tip'); send('touchEnd'); page.wait_for_timeout(250); assert not opened() and tip(), '長押しで曲が開いた'; send('touchStart', 5, h - 5); send('touchEnd'); page.wait_for_timeout(80) ; assert not tip()
                send('touchStart'); page.wait_for_timeout(100); send('touchMove', x, y - 40); page.wait_for_timeout(600); assert not tip(), '送っている間に出た'; send('touchEnd'); page.wait_for_timeout(300); page.evaluate('scrollTo(0,0)'); page.wait_for_timeout(150); assert not opened()
                b = row(0).locator('b').bounding_box(); page.touchscreen.tap(b['x'] + 30, b['y'] + 8); page.wait_for_timeout(500); assert opened(), '押しても曲が開かない'
            assert not errors, errors; print(w, 'OK'); ctx.close()
        edge.close()
finally:
    server.kill()
