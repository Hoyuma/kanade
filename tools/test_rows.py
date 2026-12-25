"""スコアのページを送っても、各パートの行が動かないこと。休んでいるパートと、音域の広いページがある合成曲を使う。
npm run build と npm run build:mobile の後に python tools/test_rows.py。KANADE_SHOTS に場所を入れると画面を残す。"""
import json, os
from playwright.sync_api import sync_playwright, expect
from test_playback import WAV, serve

SHOTS = os.environ.get('KANADE_SHOTS'); BARS = 13   # 最後のページは1小節だけ
rest = 'r:1'


def part(name, bars): return f'@{name} 1 {{mf}} ' + ' | '.join(bars.get(b, rest) for b in range(1, BARS + 1))


# fl は初めだけ、tp は途中だけ、vln1 は1ページだけ極端に高く、vc は1ページだけ極端に低い。hn はほとんど休み
SCORE = '\n'.join(['title 合成の行', 'key C', 'tempo 1 240', 'section 1-6 前半', 'section 7-13 後半'] + [f'part {p}' for p in ('fl', 'ob', 'hn', 'tp', 'vln1', 'vc', 'piano')] + [
    part('fl', {1: 'c6:1', 2: 'd6:1'}), part('ob', {b: 'a4:1' for b in range(3, 14)}), part('hn', {11: 'c4:1'}), part('tp', {5: 'g4:1', 6: 'c5:1'}),
    part('vln1', {**{b: 'a4:4 b4 c5 d5' for b in range(1, 14)}, 7: 'e7:1', 8: 'g7:1'}), part('vc', {**{b: 'c3:1' for b in range(1, 14)}, 9: 'c2:1'}), part('piano', {b: '[c4 e4 g4]:1' for b in range(1, 14, 3)})])
SEED = '''async()=>{const {openLibrary,io}=await import('./storage.mjs'),{pack}=await import('./sound-parcel.mjs'),{parse,clock}=await import('./engine-notation.mjs'),db=await openLibrary(),P=parse(window.score),seconds=clock(P)(P.end)+1,file=await pack({piece:'p-0000000a',version:1,title:P.title,seconds,music:P,audio:wav(seconds,220)});
 await io(db,(s,f,t)=>{f.put(file,['listen','p-0000000a']);t.put({piece:'p-0000000a',id:'s1',version:1,title:P.title,seconds,size:file.size,at:new Date().toISOString(),words:'',older:null},['listen','p-0000000a'])});window.L=await import('./listen.mjs');await L.openListen(db,()=>{},'p-0000000a')}'''
# 左端の楽器名の列を絵として比べる。選んでいるパートの色も含めて、同じ所に同じ物があるはず
NAMES = "(sel,w)=>{const c=document.querySelector(sel),r=c.width/c.clientWidth,d=c.getContext('2d').getImageData(0,Math.round(70*r),Math.round(w*r),c.height-Math.round(70*r)).data;let h=0;for(let i=0;i<d.length;i+=4)h=(h*31+d[i]+d[i+1]*3+d[i+2]*7)|0;return [c.clientHeight,h]}"

with sync_playwright() as pw:
    edge = pw.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required'])
    for w, h in ((402, 700), (360, 560)):
        ctx = edge.new_context(viewport=dict(width=w, height=h), device_scale_factor=2, has_touch=True, is_mobile=True); page = ctx.new_page(); page.set_default_timeout(9000); errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script(WAV + 'window.score=' + json.dumps(SCORE)); page.goto(serve('mobile')); page.evaluate(SEED); page.wait_for_selector('.lview canvas'); cdp = ctx.new_cdp_session(page)
        shot = lambda n: SHOTS and page.screenshot(path=f'{SHOTS}/rows-{w}-{n}.png'); now = lambda: page.evaluate("()=>{const {S}=L.inspect();return {bar:S.bar,rows:S.leaf.rows,top:document.querySelector('.lview').scrollTop}}"); l = lambda op: page.locator(f'#listen [data-l="{op}"]:visible').first.click()

        def swipe(a, b):
            for k in range(6): cdp.send('Input.dispatchTouchEvent', dict(type='touchMove' if k else 'touchStart', touchPoints=[dict(x=w * (a + (b - a) * k / 5), y=200)]))
            cdp.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[])); page.wait_for_timeout(120)

        def walk():
            seen = {now()['bar']: (now(), page.evaluate('([a,b])=>(' + NAMES + ')(a,b)', ['.lview canvas', 34]))}
            for _ in range(6): swipe(.85, .15); seen[now()['bar']] = (now(), page.evaluate('([a,b])=>(' + NAMES + ')(a,b)', ['.lview canvas', 34]))
            return seen
        page.evaluate("()=>document.querySelector('.lview').scrollTop=150"); pages = walk(); assert sorted(pages) == [1, 3, 5, 7, 9, 11, 13], sorted(pages); shot('last')
        assert len({json.dumps(p['rows']) for p, _ in pages.values()}) == 1 and len(pages[1][0]['rows']) == 8, [p['rows'] for p, _ in pages.values()]   # 7パート。ピアノは2段
        assert len({tuple(n) for _, n in pages.values()}) == 1, {b: n for b, (_, n) in pages.items()}; assert {p['top'] for p, _ in pages.values()} == {150}, {b: p['top'] for b, (p, _) in pages.items()}
        # 再生中に自動でめくれても、操作が隠れても、全画面でも、見ている高さは同じ
        l('return'); page.evaluate("()=>{const v=document.querySelector('.lview');v.scrollTop=v.scrollHeight}"); low = now()['top']; l('sound:final'); l('play'); tops = set(); bars = set()
        for _ in range(48): page.wait_for_timeout(120); n = now(); tops.add(n['top']); bars.add(n['bar'])
        assert len(bars) >= 3 and tops == {low}, (bars, tops, low); assert page.locator('#listen.calm').count(); shot('calm'); page.touchscreen.tap(w / 2, 200); page.wait_for_timeout(100); l('play') if page.locator('.big[aria-label=一時停止]').count() else None
        l('full'); assert now()['top'] == low; page.touchscreen.tap(w * .5, 300); l('full'); assert now()['top'] == low
        # 今までの表示にも切り替えられ、選んだ方を覚える
        page.select_option('[data-l=rows]', 'sounding'); page.evaluate("()=>document.querySelector('[data-l=\"bar:1\"]').click()"); page.wait_for_timeout(100); loose = walk(); moved = max(max(abs(a[2] - b[2]) for a in p['rows'] for q, _ in loose.values() for b in q['rows'] if a[:2] == b[:2]) for p, _ in loose.values()); assert len({len(p['rows']) for p, _ in loose.values()}) > 1 and moved > 20
        assert page.evaluate("()=>localStorage.getItem('kanade-rows')") == 'sounding'; page.select_option('[data-l=rows]', 'steady'); assert len(now()['rows']) == 8; page.evaluate("()=>document.querySelector('[data-l=\"bar:1\"]').click()"); page.wait_for_timeout(100); shot('first'); assert not errors, errors; print(w, 'OK　固定しないと最大', round(moved), 'px 動く'); ctx.close()
    edge.close()
