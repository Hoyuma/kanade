"""分けたパートの音量のつまみと、スコアの1ページの小節数。スマホ幅。合成の曲と音だけを使う。
npm run build:mobile の後に python tools/test_knob_bars.py。KANADE_SHOTS に場所を入れると画面を残す。"""
import json, os
from playwright.sync_api import sync_playwright
from test_playback import WAV, serve

SHOTS = os.environ.get('KANADE_SHOTS'); BARS = 34
line = lambda p, f: f'@{p} 1 {{mf}} ' + ' | '.join(f(b) for b in range(1, BARS + 1))
SCORE = '\n'.join(['title 合成のつまみ', 'key C', 'tempo 1 240', 'section 1-8 前半', 'section 9-34 後半', 'part fl', 'part hn', 'part vc', line('fl', lambda b: 'c6:8 d6 e6 f6 g6 f6 e6 d6' if b % 5 else 'r:1'), line('hn', lambda b: 'g4:2 c5' if b > 3 else 'r:1'), line('vc', lambda b: 'c3:4 e3 g3 c3' if b < 30 else 'c2:1')])
SEED = '''async()=>{const {openLibrary,io}=await import('./storage.mjs'),{pack}=await import('./sound-parcel.mjs'),{parse,clock}=await import('./engine-notation.mjs'),db=await openLibrary(),P=parse(window.score),s=clock(P)(P.end)+1;
 for(const k of ['p-0000000a','p-0000000b']){const file=await pack({piece:k,version:1,title:P.title,seconds:s,music:P,audio:wav(s,220),apart:{parts:['hn','fl'],tracks:[wav(s,220),wav(s,440),wav(s,660)]}});await io(db,(a,f,t)=>{f.put(file,['listen',k]);t.put({piece:k,id:'s'+k,version:1,title:P.title,seconds:s,size:file.size,at:new Date().toISOString(),words:'',older:null},['listen',k])})}
 window.L=await import('./listen.mjs');window.openIt=k=>L.openListen(db,()=>{},k)}'''
SPY = "window.sent=[];{const P=MessagePort.prototype.postMessage;MessagePort.prototype.postMessage=function(m,...a){if(m?.gains)sent.push(m.gains.map(g=>+g.toFixed(4)));return P.call(this,m,...a)}}"

with sync_playwright() as pw:
    edge = pw.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required']); ctx = edge.new_context(viewport=dict(width=402, height=800), device_scale_factor=3, has_touch=True, is_mobile=True); page = ctx.new_page(); page.set_default_timeout(9000); errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script(WAV + SPY + 'window.score=' + json.dumps(SCORE)); page.goto(serve('mobile')); page.evaluate(SEED); cdp = ctx.new_cdp_session(page)
    shot = lambda n: SHOTS and page.screenshot(path=f'{SHOTS}/knob-{n}.png'); l = lambda op: page.locator(f'#listen [data-l="{op}"]:visible').first.click(); st = lambda: page.evaluate("()=>{const {S,out}=L.inspect();return {on:!out.paused,time:out.time,bar:S.bar,span:S.span,now:S.at,rows:S.leaf.rows,levels:S.levels,trims:S.trims}}"); gains = lambda: page.evaluate('()=>sent.at(-1)')
    go = lambda k: (page.evaluate('k=>openIt(k)', k), page.wait_for_selector('.lkeys'))

    def touch(points):
        for k, (x, y) in enumerate(points): cdp.send('Input.dispatchTouchEvent', dict(type='touchMove' if k else 'touchStart', touchPoints=[dict(x=x, y=y)])); page.wait_for_timeout(16)
        cdp.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[])); page.wait_for_timeout(80)

    # ---- つまみ
    go('p-0000000a'); l('play'); page.wait_for_timeout(700); assert st()['on']; l('level:0'); auto = gains(); assert auto[1] > auto[0]; l('mix'); shot('panel'); was = st(); r = page.locator('[data-trim="0"]').bounding_box(); mid = r['y'] + r['height'] / 2; assert r['height'] >= 44
    n = page.evaluate('()=>sent.length'); touch([(r['x'] + r['width'] / 2 + d, mid) for d in range(0, 120, 8)]); new = st(); assert new['trims']['hn'] >= 5 and page.evaluate('()=>sent.length') > n + 3, new['trims']; assert gains()[1] / gains()[0] > auto[1] / auto[0] * 1.7
    assert new['on'] and new['bar'] in (was['bar'], was['bar'] + 2) and 0 < new['time'] - was['time'] < 3, (was['time'], new['time'])      # 音は続き、ページ送りにも再生位置にもならない
    touch([(r['x'] + 60, mid + 8 - d) for d in range(0, 60, 6)]); assert st()['trims'] == new['trims'], '縦に送っただけで、つまみが動いた'
    # 「ふつう」のパートを動かすと「大きく」になる
    page.locator('[data-trim="1"]').scroll_into_view_if_needed(); r = page.locator('[data-trim="1"]').bounding_box(); touch([(r['x'] + r['width'] / 2 - d, r['y'] + 22) for d in range(0, 90, 8)]); assert st()['levels'] == dict(hn='up', fl='up') and st()['trims']['fl'] < 0; shot('moved'); kept = st()['trims']
    l('auto:1'); assert st()['trims']['fl'] == 0 and page.locator('[data-l="auto:1"]').is_disabled(); touch([(r['x'] + r['width'] / 2 + d, r['y'] + 22) for d in range(0, 60, 8)]); last = st()['trims']['fl']; assert last > 0; l('mix'); assert not page.locator('.lmix').is_visible(); l('play'); l('close')
    # 動かした曲では自分の値、ほかの曲では最後の値から始まる。「大きく」を押すとすぐ効く
    go('p-0000000b'); assert st()['trims'] == dict(hn=last, fl=last); l('close'); go('p-0000000a'); assert st()['trims'] == dict(hn=kept['hn'], fl=last)
    # ---- 小節数
    assert st()['span'] == 2; page.locator('[data-l="bar:9"]').click(); page.select_option('.lsec [data-l=span]', '4'); assert (st()['span'], st()['bar']) == (4, 9); l('play'); page.wait_for_timeout(400); sizes = {}
    for n in (1, 2, 4, 8, 16):
        page.select_option('.lsec [data-l=span]', str(n)); a = st(); page.wait_for_timeout(150); b = st(); assert a['on'] and b['on'] and b['time'] > a['time'], n; assert a['span'] == n and a['bar'] <= page.evaluate('async t=>{const {barOf}=await import("./engine-notation.mjs");return barOf(L.inspect().S.piece,t)}', a['now']) + 0 and (a['bar'] - 1) % n == 0, (n, a)
    l('play')
    for n in (1, 2, 4, 8, 16):
        page.select_option('.lsec [data-l=span]', str(n)); l('prev'); page.locator('[data-l="bar:1"]').click(); page.wait_for_timeout(80); rows = {json.dumps(st()['rows'])}; bars = [st()['bar']]; step = n * page.evaluate('()=>L.inspect().sheet.info.rows')   # 行数は自動。小さい譜面は1ページに2行入る
        for _ in range((BARS - 1) // step): touch([(340 - 50 * k, 200) for k in range(6)]); rows.add(json.dumps(st()['rows'])); bars.append(st()['bar'])
        assert len(rows) == 1 and bars == list(range(1, BARS + 1, step)), (n, bars, rows); c = page.evaluate("()=>{const c=document.querySelector('.lview canvas');return [c.width,c.height]}"); assert c[0] * c[1] < 5.2e6; sizes[n] = c
        if n in (4, 8, 16): l('return') if page.locator('.lback').is_visible() else None; page.locator('[data-l="bar:1"]').click(); page.wait_for_timeout(80); shot(f'bars{n}')
    # 音符はどの小節数でも左から時間の順に並ぶ
    # 書き込みは、小節数を変えても同じ小節の同じパートに付いてくる
    page.select_option('.lsec [data-l=span]', '2'); l('ink'); b = page.locator('.lview canvas').bounding_box(); touch([(b['x'] + 270 + k * 4, b['y'] + 150) for k in range(8)]); page.wait_for_function("()=>document.querySelectorAll('[data-mark]').length===1"); l('practice')
    spot = "()=>{const {S}=L.inspect(),m=S.ink.marks[0],b=document.querySelector('[data-mark]').getBBox(),c=S.leaf.map.place(m);return {bar:m.bar,in:b.x>=c.x-3&&b.x+b.width<=c.x+c.w+3}}"; first = page.evaluate(spot); assert first['in']
    for n in ('8', '16', '1'):
        page.select_option('.lsec [data-l=span]', n); page.locator('[data-l="bar:1"]').click()
        if n == '1': touch([(340 - 50 * k, 200) for k in range(6)])
        assert page.evaluate(spot) == first, n
    # 全画面でも変えられる。曲ごとに覚え、パート譜との行き来でも保つ
    page.select_option('.lsec [data-l=span]', '8'); page.wait_for_timeout(400); l('full'); page.touchscreen.tap(200, 300); page.wait_for_timeout(400); shot('hud'); page.select_option('.lextra [data-l=span]', '4'); assert st()['span'] == 4; shot('full')
    if not page.locator('[data-l=full]').is_visible(): page.touchscreen.tap(200, 300)
    l('full'); l('layout'); assert not page.locator('.lsec [data-l=span]').count(); l('layout'); assert st()['span'] == 4; l('close'); go('p-0000000b'); assert st()['span'] == 2; l('close'); go('p-0000000a'); assert st()['span'] == 4; l('close')
    assert not errors, errors; print('OK', sizes); edge.close()
