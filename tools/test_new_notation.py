"""R03/X01/X02. Real UI for multi-voice figures, portamento and a new ossia.

Run after npm run build. Synthetic scores only; touch is emulated below 1440px.
"""
import functools
import http.server
import math
import os
from pathlib import Path
import threading
import time

from playwright.sync_api import sync_playwright
from test_notation_touch import FIXTURE, Static

DIST = Path(os.environ.get("KANADE_DIST", "dist"))
SETUP = """
window.newScore=async()=>{
 stop();
 const rows=[[tone(30),tone(31),tone(30,4,true)],[tone(32,4),tone(33,4)],[tone(34,8)]];
 const x=createScore({title:'New',part:'Vn',genre:'',concert:'',bass:false,bars:rows});
 x.measures[0].layers={2:[tone(21,4),tone(21,4,true)].map(n=>({...n,id:'n-'+crypto.randomUUID()}))};
 await io(s=>s.put(record(x),x.id));items=[x];await activate(x);
 start=at=j=0;tick=loop=false;bpm=240;
 Object.assign(u,{rate:200,workspace:'correct',layout:'reflow',lane:1,expand:false,afterJump:false,route:false,rangeId:null});
 render();window.keepId=x.id;
};
window.pick=(i,k)=>{start=0;at=i;j=k;u.lane=1;u.rangeId=null;render()};
window.pickRange=()=>{pick(0,0);u.rangeId=c.bars[0][0].id;j=1;render()};
window.run=key=>act(key);
window.openRoute=()=>{u.route=true;render()};
window.marks=()=>[c.measures[0].events[2]?.motif??0,c.measures[0].layers[2][1].motif??0,c.measures[0].events.length];
window.line=()=>[c.bars[1][0].delivery??'',c.bars[1][0].words??''];
window.look=()=>({count:items.length,id:c.id,title:c.title,xml:record(c).musicxml});
window.original=()=>record(items.find(x=>x.id===keepId)).musicxml;
window.saved=async()=>{const x=await io(s=>s.get(c.id));return x?.musicxml===record(c).musicxml};
window.listen=()=>{window.turnAudio=[]};
window.stopNow=()=>stop();
"""


def check(browser, origin, width, height):
    touch = width < 1440
    context = browser.new_context(viewport=dict(width=width, height=height), has_touch=touch, service_workers='block')
    try:
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("dialog", lambda d: d.accept())
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
        page.route(origin+'/main.mjs', lambda r: r.fulfill(content_type='text/javascript',
                   body=(DIST/'main.mjs').read_text(encoding='utf8')+FIXTURE+SETUP))
        page.goto(origin)
        page.wait_for_selector('[data-do="commands"]')
        page.evaluate('newScore()')

        def click(key):
            el = page.locator(key).first
            el.scroll_into_view_if_needed()
            el.tap() if touch else el.click()

        def until(script, message):
            deadline = time.monotonic()+12
            while not page.evaluate(script):
                assert time.monotonic() < deadline, (message, errors)
                page.wait_for_timeout(50)

        def command(query, op):
            page.evaluate("run('commands')")
            page.locator('dialog input[type=search], dialog input').first.fill(query)
            click(f'dialog [data-do="{op}"]')

        # Two voices, one time range, from the visible route panel.
        page.evaluate('pickRange();openRoute()')
        if not page.locator('.route-edit[open]').count():
            click('.route-edit summary')
        click('[data-do="figureRepeat:all"]')
        assert page.evaluate('marks()') == [2, 1, 4], page.evaluate('marks()')
        page.evaluate("run('undo')")
        assert page.evaluate('marks()') == [0, 0, 3]
        page.evaluate("run('redo')")
        assert page.evaluate('marks()') == [2, 1, 4]

        # Portamento through the command search.
        page.evaluate('pick(1,0)')
        command('ポルタメント', 'portamento')
        assert page.evaluate('line()') == ['slide', 'port.'], (page.evaluate('line()'), errors)
        page.evaluate("run('undo')")
        assert page.evaluate('line()') == ['', '']
        page.evaluate("run('redo')")
        until('saved()', 'saving')
        before = page.evaluate('look()')
        page.reload()
        page.wait_for_selector('[data-do="commands"]')
        assert page.evaluate('look()')['xml'] == before['xml']
        page.evaluate("window.keepId="+repr(before['id']))

        # The new alternative staff opens as another song; the source is intact.
        page.evaluate('pick(1,0)')
        command('ossia', 'ossia')
        assert page.locator('#ossia [name=first]').input_value() == '2'
        click('#ossia .prime')
        until('look().id!==keepId', 'new song')
        made = page.evaluate('look()')
        assert '代替譜付き' in made['title'] and page.evaluate('original()') == before['xml']
        page.evaluate("run('parts')")
        page.get_by_text('合奏・大譜表を開く').first.click()
        page.wait_for_selector('[data-ossia]')
        assert page.locator('[data-part]').count() == 1
        page.locator('[data-ossia]').select_option('0')
        page.evaluate('listen();true')
        page.locator('[data-ensemble=play]').click()
        until('turnAudio.length>=8', 'ensemble audio')
        notes = [round(69+12*math.log2(f/440)) for _, f in page.evaluate('turnAudio') if f]
        page.locator('[data-ensemble=stop]').click()
        assert 67 in notes or 69 in notes, notes
        assert not errors, errors
        print(width, 'R03 two voices, X01 portamento, X02 new ossia, undo/redo and reload OK', flush=True)
    finally:
        context.close()


if __name__ == '__main__':
    with http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Static, directory=DIST)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as client:
                browser = client.chromium.launch(channel='chrome', headless=True)
                for size in [(1440, 960), (1180, 820), (820, 1180), (390, 844), (320, 700)]:
                    check(browser, 'http://127.0.0.1:'+str(server.server_port), *size)
                browser.close()
        finally:
            server.shutdown()
