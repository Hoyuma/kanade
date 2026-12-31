"""タブレットの全画面。紙面の選び方、文字の書き込み、ペンのボタン。合成の曲だけを使う（Edge の模擬。実機の代わりにはならない）。
npm run build と npm run build:mobile の後に python tools/test_tablet.py [land|port|phone|fill-land|fill-port|fill-phone|space-land|space-port|space-phone|score]。KANADE_SHOTS に場所を入れると画面を残す。"""
import json, os, pathlib, sys
from playwright.sync_api import sync_playwright
from test_playback import WAV, serve
from test_view import HOOK

SHOTS = os.environ.get('KANADE_SHOTS'); SIZES = dict(land=(1280, 800), port=(800, 1280), phone=(390, 844))
bars = lambda n, f: ' | '.join(f(b) for b in range(1, n + 1))
SCORE = '\n'.join(['title 合成の四重奏', 'key D', 'tempo 1 120', 'section 1-8 はじめ', 'section 9-24 なか', 'section 25-40 おわり', 'part vln1', 'part vln2', 'part vla', 'part vc',
    '@vln1 1 {mf} ' + bars(40, lambda b: 'd5:8 e5 f#5 g5 a5:4 f#5' if b % 3 else 'a5:2 f#5'), '@vln2 1 {p} ' + bars(40, lambda b: 'f#4:2 a4' if b < 9 or b > 18 else 'r:1'),
    '@vla 1 {p} ' + bars(40, lambda b: 'a3:4 b3 c#4 d4'), '@vc 1 {p} ' + bars(40, lambda b: 'd3:1')])


SEED = '''async()=>{const {openLibrary,io}=await import('./storage.mjs'),{pack}=await import('./sound-parcel.mjs'),{parse,clock}=await import('./engine-notation.mjs'),db=await openLibrary(),P=parse(window.score),seconds=clock(P)(P.end)+1,file=await pack({piece:'p-0000000a',version:1,title:P.title,seconds,music:P,audio:wav(seconds,220)});
 await io(db,(s,f,t)=>{f.put(file,['listen','p-0000000a']);t.put({piece:'p-0000000a',id:'s1',version:1,title:P.title,seconds,size:file.size,at:new Date().toISOString(),words:'',older:null},['listen','p-0000000a'])});window.L=await import('./listen.mjs');await L.openListen(db,()=>{},'p-0000000a')}'''


def pen(cdp, points, buttons=1, button='left'):
    """ペンで書く。buttons=2 は側面のボタンを押しながら"""
    for k, (x, y) in enumerate(points): cdp.send('Input.dispatchMouseEvent', dict(type='mouseMoved' if k else 'mousePressed', x=x, y=y, button=button, buttons=buttons, clickCount=0 if k else 1, pointerType='pen'))
    cdp.send('Input.dispatchMouseEvent', dict(type='mouseReleased', x=points[-1][0], y=points[-1][1], button=button, buttons=0, clickCount=1, pointerType='pen'))


def tablet(edge, name):
    w, h = SIZES[name]; ctx = edge.new_context(viewport=dict(width=w, height=h), device_scale_factor=1, has_touch=True, is_mobile=True); p = ctx.new_page(); p.set_default_timeout(5000); errors = []; p.on('pageerror', lambda e: errors.append(str(e)))
    p.add_init_script(WAV + 'window.score=' + json.dumps(SCORE)); p.goto(serve('mobile')); p.evaluate(SEED); p.wait_for_selector('.lview canvas'); cdp = ctx.new_cdp_session(p)
    l = lambda op: p.locator(f'#listen [data-l="{op}"]:visible').first.tap(); ss = lambda op: p.locator(f'[data-ss="{op}"]').tap(); info = lambda: p.evaluate('()=>L.inspect().sheet.info'); shot = lambda n: SHOTS and p.screenshot(path=f'{SHOTS}/tablet-{name}-{n}.png')
    marks = lambda: p.evaluate("()=>L.inspect().S.ink.marks.map(m=>[m.kind,m.text??''])"); tool = lambda: p.evaluate('()=>L.inspect().S.writing?.tool??null'); full = lambda: p.locator('#listen.full').count()

    def swipe(a, b, y=200):
        for k in range(6): cdp.send('Input.dispatchTouchEvent', dict(type='touchMove' if k else 'touchStart', touchPoints=[dict(x=w * (a + (b - a) * k / 5), y=y)]))
        cdp.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[])); p.wait_for_timeout(400)   # 払った直後の0.35秒は、押したことにしない
    # ---- 紙面。どの選び方でも、すべての小節がちょうど1回ずつ出る
    l('full'); assert full() and info()['span'][0] == 1; p.touchscreen.tap(w * .92, h * .2); second = info()['span']; assert second[0] > 1; swipe(.2, .8); assert info()['span'][0] == 1; swipe(.8, .2); assert info()['span'] == second
    p.touchscreen.tap(w * .5, h * .5); assert p.locator('#listen.hud .lmodes').is_visible(); shot('hud'); l('layoutset')
    ss('bars:how:fixed'); ss('bars:n:-1'); assert info()['starts'][:3] == [1, 4, 7]; ss('rows:how:fixed'); ss('rows:n:1'); assert info()['sheetStarts'][:3] == [1, 10, 19], info(); shot('fixed')
    ss('flow:scroll'); assert not info()['span']; p.wait_for_timeout(150); seen = set()
    for _ in range(60):
        got = p.evaluate("()=>{const v=document.querySelector('.lview'),t=[...v.querySelectorAll('.lleaf')].map(b=>+b.dataset.unit);v.scrollTop+=v.clientHeight*.8;return [t,v.scrollTop+v.clientHeight>=v.scrollHeight-2]}"); seen |= set(got[0]); p.wait_for_timeout(40)
        if got[1]: break
    p.wait_for_timeout(80); seen |= set(p.evaluate("()=>[...document.querySelectorAll('.lleaf')].map(b=>+b.dataset.unit)")); assert seen == set(range(info()['lines'])), (seen, info()['lines']); shot('scroll')
    # 全部を続けて見ているときも、手元に持つ絵は近くの分だけ
    assert p.locator('.lleaf').count() < 14; ss('flow:page'); ss('bars:how:auto'); before = info()['starts']
    # 行ごと・ページごと。今の区切りから始め、押した小節で切れ、もう一度押すと戻る
    ss('rows:how:manual'); first = info()['sheetStarts']; p.evaluate("()=>document.querySelector('.lview').scrollTop=0"); p.wait_for_timeout(120); p.locator('[data-cut-bar="4"]').tap(); cut = info()['sheetStarts']; assert cut == sorted({*first, 4}), (first, cut); shot('cut')
    p.locator('[data-cut-bar="4"]').tap(); assert info()['sheetStarts'] == first; p.locator('[data-cut-bar="2"]').tap(); p.locator('[data-cb=bars]').tap(); p.locator('[data-cut-bar="3"]').tap(); assert {2, 3} <= set(info()['starts']); p.locator('[data-cb=done]').tap()
    assert info()['span'] is not None and info()['sheetStarts'][1] == 2 and p.evaluate("()=>JSON.parse(localStorage.getItem('kanade-sheet:p-0000000a')).rows.how") == 'manual'
    l('pen'); assert full() and p.locator('.lwrite').is_visible() and tool() == 'pen'
    # ---- 文字。離した所に欄が開き、キーボードで画面が縮んでも、打った字と欄は残る
    l('inkTool:text'); p.touchscreen.tap(w * .4, h * .62); p.wait_for_selector('.text-box'); assert p.evaluate('()=>document.activeElement.id') == 'inkText'; p.keyboard.type('ここから'); p.set_viewport_size(dict(width=w, height=h // 2)); p.wait_for_timeout(350)
    assert p.input_value('#inkText') == 'ここから' and p.evaluate('()=>document.activeElement.id') == 'inkText'; shot('keyboard'); box = p.locator('.text-box').bounding_box(); assert box['y'] >= 0 and box['y'] + box['height'] < h * .5
    p.set_viewport_size(dict(width=w, height=h)); p.wait_for_timeout(150); was = p.evaluate('()=>({...L.inspect().S.writing.text})'); p.touchscreen.tap(w * .55, h * .55); now = p.evaluate('()=>({...L.inspect().S.writing.text})'); assert now['text'] == 'ここから' and [now['bar'], now['u'], now['v']] != [was['bar'], was['u'], was['v']]
    p.locator('[data-t="size:3"]').tap(); p.locator('.tb-words button').first.tap(); p.locator('[data-t=put]').tap(); p.wait_for_timeout(400); assert marks() == [['text', 'ここから息']], marks(); shot('text')
    t = p.locator('text[data-mark]').bounding_box(); p.touchscreen.tap(t['x'] + t['width'] / 2, t['y'] + t['height'] / 2); assert p.input_value('#inkText') == 'ここから息'; p.fill('#inkText', '弱く'); p.keyboard.press('Enter'); p.wait_for_timeout(300); assert marks() == [['text', '弱く']] and not p.locator('.text-box').count()
    p.touchscreen.tap(w * .3, h * .3); p.locator('[data-t=drop]').tap(); assert marks() == [['text', '弱く']] and not p.locator('.text-box').count()
    # ---- ペン。書いている間もボタンで持ち替えられ、指は紙面を送る
    l('inkTool:pen'); c = p.locator('.lview canvas').bounding_box(); y = c['y'] + 150; pen(cdp, [(w * .3 + 8 * k, y + k % 3 * 6) for k in range(9)]); p.wait_for_timeout(120); assert [m[0] for m in marks()] == ['text', 'pen']
    page = info()['span']; swipe(.75, .2); assert info()['span'] != page and [m[0] for m in marks()] == ['text', 'pen'], '指で送れ、線は増えない'; swipe(.2, .75); assert info()['span'] == page
    p.keyboard.press('PageDown'); assert tool() == 'erase' and info()['span'] == page; p.keyboard.press('PageDown'); assert tool() == 'pen'
    pen(cdp, [(w * .3, y + 60), (w * .3 + 60, y + 60)]); p.wait_for_timeout(100); assert len(marks()) == 3; p.keyboard.press('PageUp'); p.wait_for_timeout(100); assert len(marks()) == 2, '取り消し'
    pen(cdp, [(w * .3 + 8 * k, y + 4) for k in range(9)], buttons=2, button='right'); p.wait_for_timeout(120); assert [m[0] for m in marks()] == ['text'], ('側面のボタンで消す', marks()); assert tool() == 'pen'
    l('practice'); assert full() and not p.locator('.lwrite').is_visible(); p.keyboard.press('PageDown'); assert tool() == 'pen', 'ペンが近くにあれば、書き込みが始まる'; l('inkPen'); p.keyboard.press('PageUp'); assert 'ボタン2' in p.inner_text('.pen-try'); shot('pen'); p.locator('.pen-box [data-x]').tap()
    # 指示の一覧は、×・譜面・もう一度「作曲」の、どれでも閉じる
    for how in ('x', 'score', 'tab'):
        if how == 'x': p.locator('.fold').tap()
        if not p.locator('#listen.hud').count(): p.touchscreen.tap(w * .5, h * .4)
        l('list'); assert full() and p.locator('.lnotes').is_visible() and not p.locator('.lwrite').is_visible()
        if how == 'x': l('unlist')
        elif how == 'score': p.touchscreen.tap(w * .5, h * .2)
        else: p.evaluate("()=>document.querySelector('[data-l=list]').click()")
        p.wait_for_timeout(120); assert full() and not p.locator('.lnotes').is_visible() and p.evaluate('()=>!L.inspect().S.writing'), how
    l('pen')
    # 作曲（指示）も全画面のまま。閉じると元に戻る
    p.locator('.fold').tap(); p.touchscreen.tap(w * .5, h * .5); l('list'); assert full() and p.locator('.lnotes').is_visible(); shot('notes'); p.touchscreen.tap(w * .5, h * .2); p.wait_for_timeout(60); p.touchscreen.tap(w * .5, h * .5) if not p.locator('#listen.hud').count() else None; l('full'); assert not full()
    assert p.evaluate('()=>document.documentElement.scrollWidth<=innerWidth'); assert not errors, errors; ctx.close(); print(name, 'OK')


def fill(edge, name):
    """全画面の下端まで使うこと。上に重なる帯に隠れた段は、送れば見えること。書き込みの道具は音符に重ならないこと"""
    w, h = SIZES[name]; ctx = edge.new_context(viewport=dict(width=w, height=h - 90), device_scale_factor=1, has_touch=True, is_mobile=True); p = ctx.new_page(); p.set_default_timeout(5000); errors = []; p.on('pageerror', lambda e: errors.append(str(e)))
    p.add_init_script(WAV + 'window.score=' + json.dumps(SCORE) + ";localStorage.setItem('kanade-flow:part','\"page\"')"); p.goto(serve('mobile')); p.evaluate(SEED); p.wait_for_selector('.lview canvas')
    l = lambda op: p.locator(f'#listen [data-l="{op}"]:visible').first.tap(); info = lambda: p.evaluate('()=>L.inspect().sheet.info'); shot = lambda n: SHOTS and p.screenshot(path=f'{SHOTS}/fill-{name}-{n}.png')
    see = lambda: p.evaluate("()=>{const v=document.querySelector('.lview'),c=v.querySelector('canvas').getBoundingClientRect(),t=s=>{const r=document.querySelector(s).getBoundingClientRect();return r.height?r:null};return {y:v.scrollTop,most:v.scrollHeight-v.clientHeight,top:c.top,bottom:c.bottom,right:c.right,head:t('.ltop')?.bottom??0,foot:t('.lplay')?.top??innerHeight,tray:t('.lwrite')?.left??innerWidth}}")
    for kind in ('full', 'part'):
        if kind == 'part': p.touchscreen.tap(w * .5, h * .5); l('layout'); p.touchscreen.tap(w * .5, h * .5) if p.locator('#listen.hud').count() else None
        else:
            small = info(); l('full'); p.set_viewport_size(dict(width=w, height=h))   # ブラウザーの帯が消えて、高さだけが増える
        p.wait_for_function('h=>L.inspect().sheet.info.room===h', arg=h); p.wait_for_timeout(150); i = info(); g = see(); assert g['most'] <= 1 and h - 24 <= g['bottom'] <= h + 1 or i['pages'] == 1, (kind, g, i); shot(kind)
        # 帯を出しても譜面は動かない。最初の段も最後の段も、送れば帯の外に出る
        p.touchscreen.tap(w * .5, h * .5); p.wait_for_timeout(120); a = see(); assert abs(a['top'] - g['top']) <= 1 and info()['span'] == i['span'], (g, a); assert a['foot'] < h and a['head'] > 0; shot(kind + '-hud')
        p.evaluate("()=>document.querySelector('.lview').scrollTop=0"); assert see()['top'] >= see()['head'] - 1, see(); p.evaluate("()=>{const v=document.querySelector('.lview');v.scrollTop=v.scrollHeight}"); b = see(); assert b['bottom'] <= b['foot'] + 1, b; shot(kind + '-hud-end')
        p.touchscreen.tap(w * .5, h * .5); p.wait_for_timeout(120); assert abs(see()['top'] - g['top']) <= 1, (g, see())
        # 道具を出しても、行とページの区切りは変わらない
        l('pen'); p.wait_for_timeout(120); t = see(); assert info()['starts'] == i['starts'] and info()['sheetStarts'] == i['sheetStarts']; assert w < 600 or t['right'] <= t['tray'] + 1, t; assert t['most'] <= 1 or i['pages'] == 1, t; shot(kind + '-pen'); p.locator('.fold').tap(); p.wait_for_timeout(120); assert see()['right'] == g['right']
        for _ in range(i['pages'] - 1): p.touchscreen.tap(w * .92, h * .5); p.wait_for_timeout(60); q = info(); assert see()['most'] <= 1 and (q['page'] == q['pages'] or see()['bottom'] >= h - 24), (q, see())
        assert info()['page'] == i['pages']; shot(kind + '-last'); print(name, kind, 'rows', i['rows'], 'pages', i['pages'])
        for _ in range(i['pages'] - 1): p.touchscreen.tap(w * .05, h * .5); p.wait_for_timeout(40)
    assert not errors, errors; ctx.close(); print('fill', name, 'OK')


def space(edge, name):
    """行間。押すたびに見た目が変わり、自動ではページの行数も変わること。書き込みは同じ小節に残り、所属を選び直せること"""
    w, h = SIZES[name]; ctx = edge.new_context(viewport=dict(width=w, height=h), device_scale_factor=1, has_touch=True, is_mobile=True); p = ctx.new_page(); p.set_default_timeout(5000); errors = []; p.on('pageerror', lambda e: errors.append(str(e)))
    p.add_init_script(WAV + 'window.score=' + json.dumps(SCORE) + ";localStorage.setItem('kanade-flow:part','\"page\"');localStorage.setItem('kanade-listen:layout','\"part\"')"); p.goto(serve('mobile')); p.evaluate(SEED); p.wait_for_selector('.lview canvas'); cdp = ctx.new_cdp_session(p)
    l = lambda op: p.locator(f'#listen [data-l="{op}"]:visible').first.tap(); ss = lambda op: (p.locator(f'[data-ss="{op}"]').tap(), p.wait_for_timeout(60)); info = lambda: p.evaluate('()=>L.inspect().sheet.info'); shot = lambda n: SHOTS and p.screenshot(path=f'{SHOTS}/space-{name}-{n}.png'); can = lambda op: p.locator(f'[data-ss="{op}"]').is_enabled()
    mid = lambda: p.touchscreen.tap(w * .5, h * .5); marks = lambda: p.evaluate('()=>L.inspect().S.ink.marks'); kept = lambda: p.evaluate("()=>Object.entries(localStorage).filter(([k])=>k.startsWith('kanade-sheet:')).map(([,v])=>JSON.parse(v).space)")
    end = lambda: p.evaluate("()=>document.querySelector('.lview canvas').getBoundingClientRect().bottom")
    l('full')
    if p.evaluate("()=>L.inspect().S.layout") != 'part': mid(); l('layout'); p.wait_for_timeout(100)
    if not p.locator('#listen.hud').count(): mid()
    l('layoutset'); first = info(); seen = [first['rows']]
    for d in (-1, 1):
        while can(f'space:{d}'):
            was = info(); ss(f'space:{d}'); now = info(); assert (now['rows'] - was['rows']) * d <= 0 and (now['rows'] != was['rows'] or was['pages'] == 1 or now['pages'] == 1), (was, now); assert h - 24 <= end() <= h + 1 or now['rows'] < 3 and d > 0 or now['pages'] == 1, ('下端まで', end(), now); seen.append(now['rows'])
        shot('tight' if d < 0 else 'wide')
    assert min(seen) < first['rows'] < max(seen), seen; ss('space:0'); assert info()['sheetStarts'] == first['sheetStarts'] and not can('space:0'); assert kept()[-1] == 100
    # 固定と全スクロールでは、行数はそのままで間だけが変わる
    ss('rows:how:fixed'); a = info(); ss('space:-1'); b = info(); assert a['rows'] == b['rows'] and b['height'] < a['height'], (a, b); ss('space:1'); ss('space:1'); assert info()['height'] > a['height'] and info()['rows'] == a['rows']; ss('space:0'); ss('rows:how:auto')
    ss('flow:scroll'); tall = p.evaluate("()=>document.querySelector('.lstack').offsetHeight"); ss('space:1'); assert p.evaluate("()=>document.querySelector('.lstack').offsetHeight") > tall; ss('space:0'); ss('flow:page')
    # 端末の帯を残す選び方
    if p.locator('[data-ss="bars-on:true"]').count(): ss('bars-on:true'); assert not p.evaluate('()=>!!document.fullscreenElement'); assert p.evaluate("()=>localStorage.getItem('kanade-keep-bars')") == '1'; ss('bars-on:false')
    ss('close'); l('pen')
    # 複数の小節にまたがる線は、小節の幅と折り返しが変わっても同じ小節をたどる
    bar = lambda b: p.evaluate("b=>{const s=L.inspect().sheet,l=s.leaf,c=l.map.place({part:L.inspect().S.part,staff:0,bar:b}),r=l.box.getBoundingClientRect();return c&&{x:c.x+r.left,y:c.y+r.top,w:c.w,sp:c.sp}}", b)
    starts = info()['starts']; head, last = next((s, t - 1) for s, t in zip(starts, starts[1:]) if t - s > 1); a, z = bar(head), bar(last); n = 30; x0, x1 = a['x'] + a['w'] * .5, z['x'] + z['w'] * .5
    pen(cdp, [(x0 + (x1 - x0) * k / n, a['y'] - 12) for k in range(n + 1)]); p.wait_for_timeout(200); m = marks()[-1]; assert m['bar'] == head and m['span'] == last - head, m; shot('line')
    boxes = lambda: p.evaluate("id=>{const e=document.querySelector('[data-mark=\"'+id+'\"]');return e?e.getAttribute('d').split('M').length-1:0}", m['id']); assert boxes() == 1
    l('practice'); mid(); l('layoutset'); ss('bars:how:fixed')
    while info()['starts'][1] > 2: ss('bars:n:-1')
    assert boxes() == min(last, info()['rows']) - head + 1, (boxes(), last, info()); shot('line-split'); ss('bars:how:auto'); assert boxes() == 1
    # 詰めても、書き込みは同じ小節に付く
    while can('space:-1'): ss('space:-1')
    ss('close'); l('pen'); row = info()['starts'][1]; c = bar(row); pen(cdp, [(c['x'] + 8 + 3 * k, c['y'] - c['sp'] * 1.6 + k % 3) for k in range(9)]); p.wait_for_timeout(200); assert marks()[-1]['bar'] == row and 'span' not in marks()[-1], marks()[-1]
    # 所属を選び直す。囲んで選び、正しい小節を押す。1回で戻せる
    l('inkTool:pick'); pen(cdp, [(c['x'] + 2 + 6 * k, c['y'] - c['sp'] * 2.6 + 4 * k) for k in range(7)]); p.wait_for_timeout(120); picked = p.evaluate('()=>L.inspect().S.writing.picked'); assert picked == [marks()[-1]['id']] and p.locator('.phome').count() == 1, picked; shot('pick')
    t = bar(1); y = t['y'] + t['sp'] * 2; pen(cdp, [(t['x'] + t['w'] * .5, y), (t['x'] + t['w'] * .5 + 1, y)]); p.wait_for_timeout(200); assert marks()[-1]['bar'] == 1 or any(q['id'] == picked[0] and q['bar'] == 1 for q in marks()), marks(); shot('picked')
    # 押した小節の中に収まり、囲みをつかんで微調整できる。どちらも1回で戻せる
    it = lambda: next(q for q in marks() if q['id'] == picked[0]); frame = lambda: p.evaluate("()=>{const r=document.querySelector('.pbox').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}")
    g = frame(); assert t['x'] <= g[0] <= t['x'] + t['w'], (g, t); was = it(); assert 'ドラッグ' in p.inner_text('.pick-band'); drop = lambda dx, dy, wait=200: (pen(cdp, [(g[0] + dx * k / 6, g[1] + dy * k / 6) for k in range(7)]), p.wait_for_timeout(wait))
    drop(14, 8); q = frame(); assert abs(q[0] - g[0] - 14) < 2 and abs(q[1] - g[1] - 8) < 2 and it()['bar'] == 1, (g, q); shot('dragged'); p.locator('[data-pk=undo]').tap(); p.wait_for_timeout(200); assert it() == was
    # 指でもつかめ、ページは動かない
    page = info()['span']; x, y = frame()
    for k in range(7): cdp.send('Input.dispatchTouchEvent', dict(type='touchMove' if k else 'touchStart', touchPoints=[dict(x=x + 10 * k, y=y)]))
    cdp.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[])); p.wait_for_timeout(250); assert info()['span'] == page and abs(frame()[0] - x - 60) < 3, (x, frame()); p.locator('[data-pk=undo]').tap(); p.wait_for_timeout(200); assert it() == was, ('運んだ直後の押下も効く', was, it())
    # 別の段まで運ぶと、そこの小節に付く
    c = bar(row); drop(c['x'] + c['w'] * .5 - g[0], c['y'] - c['sp'] * 1.5 - g[1]); assert it()['bar'] == row, it(); p.locator('[data-pk=undo]').tap(); p.wait_for_timeout(200)
    p.locator('[data-pk=undo]').tap(); p.wait_for_timeout(200); assert next(q for q in marks() if q['id'] == picked[0])['bar'] == row; p.locator('[data-pk=done]').tap(); assert not p.locator('.pick-band').count()
    assert p.evaluate('()=>document.documentElement.scrollWidth<=innerWidth') and not errors, errors; ctx.close(); print('space', name, 'OK', seen)


def score(edge):
    """譜面の曲。同じ操作で、同じように動くこと"""
    origin = serve('dist').rsplit('/', 1)[0] + '/'; w, h = SIZES['land']; ctx = edge.new_context(viewport=dict(width=w, height=h), device_scale_factor=1, has_touch=True, is_mobile=True); p = ctx.new_page(); p.set_default_timeout(5000); errors = []; p.on('pageerror', lambda e: errors.append(str(e)))
    p.route(origin + 'main.mjs', lambda r: r.fulfill(content_type='text/javascript', body=(pathlib.Path('dist/main.mjs').read_text('utf8') + HOOK).replace('get:()=>({', 'get:()=>({cols:u.cols,where:c.measures.findIndex(m=>m.id===c.notes.at(-1)?.measureId),rowsNow:u.rowsNow,tool:u.tool,hud:!!u.hud,cutting:u.cutting,texts:c.notes.map(n=>n.text??n.tool),own:u.own&&{bars:u.own.bars&&[...u.own.bars],pages:u.own.pages&&[...u.own.pages]},')))
    p.goto(origin + 'index.html'); p.wait_for_function('()=>window.K'); cdp = ctx.new_cdp_session(p); ev = p.evaluate; get = lambda: ev('()=>K.get()'); do = lambda op: (ev("op=>document.querySelector('[data-do=\"'+op+'\"]').click()", op), p.wait_for_timeout(120)); shot = lambda n: SHOTS and p.screenshot(path=f'{SHOTS}/tablet-score-{n}.png'); ss = lambda op: (p.locator(f'[data-ss="{op}"]').tap(), p.wait_for_timeout(120))
    tap = lambda x, y: (p.touchscreen.tap(w * x, h * y), p.wait_for_timeout(150)); ev('()=>K.load(48)'); do('workspace:practice'); do('stand'); g = get(); assert g['stand'] and not p.locator('.standbar').is_visible() and g['rowsNow'] and len(ev('()=>K.rows()')) == g['rowsNow'], g; shot('full')
    # 段は画面の下端まで広がり、帯の下の段も送れば見える
    use = lambda: ev("()=>{const f=document.querySelector('.folio'),r=[...f.querySelectorAll('.pair')].map(x=>x.getBoundingClientRect()),b=document.querySelector('.standbar').getBoundingClientRect(),t=document.querySelector('.stand-ink')?.getBoundingClientRect();return {end:r.at(-1).bottom,right:Math.max(...r.map(x=>x.right)),tall:r[0].height,foot:b.height?b.top:innerHeight,tray:t?.left??innerWidth}}")
    a = use(); assert a['end'] <= h + 1 and h - a['end'] < a['tall'] * .5, a; tap(.5, .5); ev("()=>{const f=document.querySelector('.folio');f.scrollTop=f.scrollHeight}"); b = use(); assert b['end'] <= b['foot'] + 1, b; shot('hud-end'); tap(.5, .4); assert abs(use()['end'] - a['end']) <= 1, (a, use())
    do('standInk'); b = use(); assert b['right'] <= b['tray'] + 1 and get()['rowsNow'] == g['rowsNow'], b; shot('pen'); do('standInk')
    tap(.95, .3); assert get()['start'] == g['rowsNow'] * g['cols'], (get(), g); tap(.05, .3); assert get()['start'] == 0; tap(.5, .5); assert p.locator('.standbar').is_visible(); shot('hud')
    # 行間。自動では1ページの行数が変わり、段どうしは重ならない
    apart = lambda: ev("()=>{const f=document.querySelector('.folio'),r=[...f.querySelectorAll('.pair')].map(q=>{let a=1e9,b=-1e9;for(const x of q.querySelectorAll('svg.system :is(path,text,ellipse,circle)'))if(!x.closest('.marks')){const t=x.getBoundingClientRect();if(t.height||t.width){a=Math.min(a,t.top);b=Math.max(b,t.bottom)}}return [a,b]});return {n:r.length,least:Math.min(...r.slice(1).map((x,i)=>x[0]-r[i][1])),end:r.at(-1)[1]}}")
    do('sheetSet'); usual = apart()
    for d in (-1, 1):
        while p.locator(f'[data-ss="space:{d}"]').is_enabled(): had = apart(); ss(f'space:{d}'); now = apart(); assert (now['n'] - had['n']) * d < 0 and now['end'] <= h + 1 and (now['n'] == 1 or now['least'] >= 0), (had, now)
        shot('space-tight' if d < 0 else 'space-wide'); assert (now['n'] - usual['n']) * d < 0, (usual, now)
    ss('space:0'); assert apart()['n'] == usual['n']; ss('rows:how:fixed'); had = apart(); ss('space:-1'); assert apart()['n'] == had['n'] and apart()['least'] < had['least'], (had, apart()); ss('space:0'); ss('close')
    do('sheetSet'); ss('rows:how:fixed'); n = len(ev('()=>K.rows()')); ss('rows:n:-1' if n > 1 else 'rows:n:1'); assert abs(len(ev('()=>K.rows()')) - n) == 1; ss('flow:scroll'); assert len(ev('()=>K.rows()')) == -(-48 // get()['cols']); shot('scroll'); ss('flow:page')
    ss('rows:how:manual'); assert get()['cutting'] == 'rows'; do('cutBar:4'); assert 4 in get()['own']['pages']; shot('cut'); p.locator('[data-cb=bars]').tap(); do('cutBar:2'); assert 2 in get()['own']['bars']; p.locator('[data-cb=done]').tap(); p.wait_for_timeout(150); assert not get()['cutting'] and get()['start'] == 0
    tap(.95, .3); assert get()['start'] == 4, get(); tap(.05, .3); assert get()['start'] == 0
    # 書き込み。欄は画面の高さが変わっても残り、離した所に置く
    do('standInk'); assert get()['mode'] == 'pen'; do('mode:text'); r = p.locator('.stand rect.hit').nth(2).bounding_box(); x, y = r['x'] + r['width'] / 2, r['y'] + r['height'] / 2; p.touchscreen.tap(x, y); p.wait_for_selector('.text-box'); p.keyboard.type('待つ'); p.set_viewport_size(dict(width=w, height=h // 2)); p.wait_for_timeout(300); assert p.input_value('#memo') == '待つ'; shot('text'); p.set_viewport_size(dict(width=w, height=h)); p.locator('[data-t=put]').tap(); p.wait_for_timeout(200); assert get()['texts'] == ['待つ'], get()['texts']
    do('mode:stamp') if p.locator('[data-do="mode:stamp"]').count() else (do('stamps'), p.locator('#modal [data-do^="stamp:"]').first.tap()); p.wait_for_timeout(200); r = p.locator('.stand rect.hit').nth(5).bounding_box(); p.touchscreen.tap(r['x'] + r['width'] / 2, r['y'] + r['height'] / 2); p.wait_for_timeout(900); assert len(get()['texts']) == 2, ('記号は1つだけ', get()['texts'])
    do('tool:pen'); r = p.locator('.stand .system').first.bounding_box(); y = r['y'] + r['height'] * .75; line = [(r['x'] + r['width'] * .1 + 8 * k, y) for k in range(9)]; pen(cdp, line); p.wait_for_timeout(250); assert get()['notes'] >= 3, get()['texts']; had = get()['notes']
    # 段の間に書いても、近いほうの段の小節に付く。広げても詰めても同じ
    for d in (1, -1):
        do('standInk'); tap(.5, .5) if not p.locator('.standbar').is_visible() else None; do('sheetSet'); ss('space:0') if p.locator('[data-ss="space:0"]').is_enabled() else None; ss(f'space:{d}'); ss('close'); do('standInk'); had = get()['notes']
        rows = ev("()=>[...document.querySelectorAll('.stand .pair svg.system')].slice(0,2).map(s=>{const r=s.getBoundingClientRect(),k=r.height/s.viewBox.baseVal.height;return [r.top+59*k,r.top+99*k,r.left+r.width*.12]})"); lo, hi = rows[0][1], rows[1][0]
        for part, want in ((.25, 0), (.75, 2)):
            y1 = lo + (hi - lo) * part; pen(cdp, [(rows[0][2] + 3 * k, y1 + k % 2) for k in range(6)]); p.wait_for_timeout(250); assert get()['notes'] == had + 1 and get()['where'] == want, (d, part, get()); p.keyboard.press('PageUp'); p.wait_for_timeout(200); assert get()['notes'] == had
    do('standInk'); do('sheetSet'); ss('space:0'); ss('close'); do('standInk'); had = get()['notes']; r = p.locator('.stand .system').first.bounding_box(); y = r['y'] + r['height'] * .75
    pen(cdp, line := [(r['x'] + r['width'] * .1 + 8 * k, y) for k in range(9)]); p.wait_for_timeout(250); had = get()['notes']
    p.keyboard.press('PageDown'); p.wait_for_timeout(150); assert get()['mode'] == 'erase' and get()['start'] == 0; p.keyboard.press('PageDown'); p.wait_for_timeout(150); assert get()['mode'] == 'pen'
    pen(cdp, [(x, y + 1) for x, _ in line], buttons=2, button='right'); p.wait_for_timeout(250); assert get()['notes'] < had, ('側面のボタンで消す', get()['texts']); p.keyboard.press('PageUp'); p.wait_for_timeout(200); assert get()['notes'] == had, '1回で戻る'
    before = get()['start']; tap(.95, .1); assert get()['start'] != before, '書き込み中も、指で送れる'; tap(.05, .1); tap(.5, .05); do('standTab:practice'); assert get()['stand'] and not get()['ink']; tap(.5, .5); do('unlock'); do('leaveStand'); assert not get()['stand'] and not errors, errors; ctx.close(); print('score OK')


if __name__ == '__main__':
    with sync_playwright() as pw:
        edge = pw.chromium.launch(channel='msedge')
        for k in sys.argv[1:] or [*SIZES, *(f + k for f in ('fill-', 'space-') for k in SIZES), 'score']: score(edge) if k == 'score' else space(edge, k[6:]) if k.startswith('space-') else fill(edge, k[5:]) if k.startswith('fill-') else tablet(edge, k)
        edge.close()
