"""画面案20（音楽プレイヤー）の操作確認。python tools/test_ux20.py [画面を残す場所]"""
import functools, http.server, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]; shots = sys.argv[1] if len(sys.argv) > 1 else None


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(root))); threading.Thread(target=server.serve_forever, daemon=True).start()
SMALL = "()=>[...document.querySelectorAll('#app button')].filter(e=>e.offsetWidth&&!e.closest('.seg,.bar')&&(e.offsetHeight<38||e.offsetWidth<40)).map(e=>e.outerHTML.slice(0,90))"
LOST = "()=>{const a=document.querySelector('#app').getBoundingClientRect();return [...document.querySelectorAll('#app button')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&!e.closest('.signs')&&(r.left<a.left-1||r.right>a.right+1||e.scrollWidth>e.clientWidth+2)}).map(e=>e.outerHTML.slice(0,90))}"

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge')
    for name, w, h in [('pc', 1440, 900), ('tall', 820, 1180), ('wide', 1180, 820), ('sp', 402, 874), ('small', 360, 640)]:
        page = browser.new_context(viewport=dict(width=w, height=h), has_touch=w < 1300).new_page(); page.set_default_timeout(5000)
        errors = []; page.on('pageerror', lambda e: errors.append(str(e))); page.goto(f'http://127.0.0.1:{server.server_port}/docs/design/UX20.html'); page.wait_for_timeout(300); ev = page.evaluate

        def shot(tag):
            for what in (SMALL, LOST): assert not ev(what), (name, tag, ev(what))
            assert ev('()=>document.documentElement.scrollWidth<=innerWidth'), (name, tag)
            if shots: page.screenshot(path=f'{shots}/ux20-{name}-{tag}.png')

        # 絞り込んだ範囲を、棚の並びのまま流す
        ev("()=>acts.tag('吹奏楽')"); page.locator('[data-do=flow]').click()
        assert ev("()=>P.on&&P.queue.join()===seen().map(s=>s.id).join()&&P.queue.length===4"), name
        shot('shelf'); page.locator('.mini .name').click(); ev("()=>{P.pos=cur().bar*41+.5;live()}"); shot('player')
        # 棚を変えても、流している列は変わらない
        keep = ev('()=>P.queue.join()'); ev("()=>{acts.go('shelf');acts.clear()}"); assert ev('()=>P.queue.join()') == keep, name
        # 位置を渡して楽譜へ。前の練習位置は残る
        ev("()=>acts.go('player')"); drill = ev('()=>cur().drill'); page.locator('.jump').click()
        assert ev('()=>[V.practice.at,P.on].join()') == '42,false' and ev('()=>cur().drill') == drill, name
        shot('practice'); page.locator('[data-do=drill]').click(); assert ev('()=>V.practice.at') == drill
        pos = ev('()=>P.pos'); page.locator('[data-do=resume]').click(); assert ev('()=>P.on') and abs(ev('()=>P.pos') - pos) < 1, name
        # 練習番号へ移る
        page.locator('.player [data-do^="sign:"]').nth(2).click(); assert ev('()=>barAt(cur(),P.pos)===cur().marks[2]'), name
        # シャッフルは、いまの曲を切らず、各曲を1回ずつ。戻すと元の並び
        now = ev('()=>cur().id'); page.locator('[data-do=shuffle]').click(); assert ev('()=>cur().id') == now and ev('()=>[...P.queue].sort().join()===[...P.base].sort().join()')
        page.locator('[data-do=shuffle]').click(); assert ev('()=>P.queue.join()') == keep and ev('()=>cur().id') == now
        # 終わると次の曲へ。最後で止まる。1曲のくり返し
        ev("()=>{P.gap=0;P.at=0;P.pos=cur().len-.1}"); page.wait_for_timeout(700); assert ev('()=>P.at') == 1, name
        ev("()=>{P.at=P.queue.length-1;P.pos=cur().len-.1}"); page.wait_for_timeout(700); assert not ev('()=>P.on'), name
        ev("()=>{P.at=1;P.repeat='one';P.on=true;P.pos=cur().len-.1}"); page.wait_for_timeout(700); assert ev('()=>P.at') == 1 and ev('()=>P.on'), name
        # 範囲のくり返し。端で戻り、曲は替わらない。だんだん速く。覚えて、曲をまたいで流す
        ev("()=>{P.repeat='off';acts.jump(0)}"); page.locator('[data-do=loop]').click(); page.locator('[data-do^="take:"]').last.click(); page.locator('[data-do=ramp]').click(); shot('loop')
        a, z = ev('()=>P.loop'); at = ev('()=>P.at'); ev('()=>{P.pos=P.loop[1]*cur().bar-.05}'); page.wait_for_timeout(700)
        assert ev('()=>barAt(cur(),P.pos)') == a and ev('()=>[P.at,P.count,P.speed].join()') == f'{at},1,0.75', name
        n = ev('()=>cur().ranges.length'); ev('()=>{P.loop=[2,3];again()}'); page.locator('[data-do=keep]').click(); assert ev('()=>cur().ranges.length') == n + 1
        page.locator('[data-do=shut]').click(); ev("()=>{acts.unloop();acts.part()}"); page.locator('[data-do="level:up"]').click(); shot('part'); page.locator('[data-do=shut]').click()
        ev("()=>{P.times=2;acts.only('range');P.pos=cur().ranges[P.seg][1]*cur().bar-.05}"); s0 = ev('()=>P.seg'); page.wait_for_timeout(700); assert ev('()=>[P.seg,P.rep].join()') == f'{s0},1', name
        ev('()=>{P.pos=cur().ranges[P.seg][1]*cur().bar-.05}'); page.wait_for_timeout(700); assert ev('()=>P.seg') != s0 or ev('()=>P.at') != at, name
        ev("()=>acts.only('mine')"); assert ev('()=>segs(cur()).length>0'), name; shot('mine'); ev("()=>{acts.only('all');P.gap=0}")
        # 音のない曲は飛ばす。欄は選んでも閉じない
        ev("()=>{P.repeat='off';acts.end();acts.go('player')}"); shot('idle'); page.locator('[data-do=range]').click(); page.locator('[data-do="rfrom:tag"]').click(); shot('range')
        page.locator('[data-do="rfrom:all"]').click(); page.locator('[data-do=rplay]').click(); assert ev('()=>P.queue.some(i=>!can(song(i)))&&can(cur())')
        ev("()=>{for(let i=0;i<40;i++){step(1,true);if(!can(cur()))throw Error('音のない曲')}}")
        page.locator('[data-do=mark]').click(); page.locator('[data-do=set]').click(); page.locator('[data-do="sleep:30"]').click(); assert ev('()=>!shade.hidden&&P.left>1700'), name; shot('set')
        page.locator('[data-do=shut]').click(); page.wait_for_timeout(3300)
        if w <= 860: page.locator('[data-do=queue]').click(); shot('queue'); page.locator('[data-do=shut]').click()
        shot('player2'); page.locator('[data-do=lock]').click(); shot('lock'); page.locator('[data-do=unlock]').click()
        page.locator('#kit [data-do=ask]').click(); page.locator('[data-do="choose:score:both"]').click(); page.locator('[data-do="choose:link:follow"]').click(); shot('ask'); page.locator('[data-do=shut]').click()
        ev("()=>{acts.go('shelf');acts.tab('score')}"); assert ev("()=>P.label") == '譜面のすべて', name; shot('score')
        assert not errors, (name, errors); print(name, 'OK')
    browser.close()
