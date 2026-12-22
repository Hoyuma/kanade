"""R04. Synthetic score and private browser storage, with real Web Audio."""
import functools
import http.server
import os
from pathlib import Path
import time
import threading
from playwright.sync_api import sync_playwright
from test_notation_touch import FIXTURE, Static

DIST = Path(os.environ.get('KANADE_DIST', 'dist'))
SETUP = """
window.preparePass=async()=>{
 notationFixture();replayFixture();practice=plans();pin(null);
 delete c.ref;
 for(const m of c.measures){delete m.sampleIndex;delete m.layers}
 u.workspace='practice';start=at=j=0;
 await io(s=>s.put(record(c),c.id));render();
};
window.restorePass=async()=>{
 const id=c.id;
 const raw=await io(s=>s.get(id));
 const {readRecord}=await import('/document.mjs');
 const x=readRecord(raw);items=[x];
 practice=plans();pin(null);
 if(!await activate(x))throw Error('cannot reload');
 window.turnAudio=[];
 return [u.rehearse?.pass,u.rate,u.expand,u.afterJump,loop,bpm,practice.plans.length];
};
window.checkPass=async()=>{await act('expand');return [u.expand,u.rehearse.pass]};
window.passCount=()=>u.rehearse.completed;
window.passDialog=()=>act('practicePlan');
window.reselect=async()=>{await act('unpin');await act('playSettings')};
window.passState=()=>[u.rehearse.pass,u.rate,u.afterJump,u.rehearse.lead,u.rehearse.step,u.rehearse.target];
window.playVisit=()=>currentVisit?.offset;
window.endPass=()=>stop();
window.fromHistory=async()=>{
 u.rate=50;u.afterJump=false;loop=false;
 openStudy(1);
};
window.historyPass=()=>[u.rehearse?.pass,u.rate,u.afterJump,loop,!!u.rehearse?.id,practice.plans[0].pass];
"""


def check(browser, origin, width, height):
    touch = width < 1440
    context = browser.new_context(viewport=dict(width=width, height=height), has_touch=touch,
                                  service_workers="block")
    try:
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
        page.route(origin+'/main.mjs', lambda r: r.fulfill(content_type='text/javascript',
                   body=(DIST/'main.mjs').read_text(encoding='utf8')+FIXTURE+SETUP))
        page.goto(origin)
        page.wait_for_selector('[data-do="commands"]')
        page.evaluate('preparePass()')
        page.evaluate('passDialog()')

        def click(selector):
            item = page.locator(selector).first
            item.tap() if touch else item.click()
        for name, value in dict(first=1, last=3, bpm=180, target=192, **{'pass': 4}).items():
            page.fill('#practicePlan [name='+name+']', str(value))
        page.select_option('#practicePlan [name=rate]', '200')
        click('#practicePlan [name=loop]')
        click('#practicePlan .prime')
        assert '開始回' in page.inner_text('#planState')
        click('#practicePlan [name=afterJump]')
        page.fill('#practicePlan [name=step]', '7')
        click('#practicePlan .prime')
        page.wait_for_selector('#practicePlan', state='hidden')
        assert page.evaluate('restorePass()') == [4, 200, True, True, True, 180, 1]
        assert page.evaluate('checkPass()') == [True, 4]
        page.evaluate('reselect()')
        page.fill('#bound0', '1')
        page.fill('#bound1', '3')
        page.select_option('#practiceRate', '175')
        click('#playOptions .prime')
        assert page.evaluate('passState()') == [4, 175, True, False, 7, 192]
        page.evaluate('reselect()')
        page.fill('#bound0', '1')
        page.fill('#bound1', '3')
        assert page.input_value('#practiceRate') == '175'
        page.select_option('#practiceRate', '200')
        click('#playOptions .prime')
        assert page.evaluate('passState()') == [4, 200, True, False, 7, 192]
        click('.play')
        deadline = time.monotonic()+15
        while page.evaluate("playVisit()") is None:
            assert time.monotonic() < deadline, errors
            page.wait_for_timeout(20)
        assert page.evaluate("playVisit()") == 8
        while not page.evaluate('passCount()>=1 && turnAudio.length>=6'):
            if time.monotonic() > deadline:
                raise AssertionError((width, page.evaluate('[turnAudio.length,passCount()]'), errors))
            page.wait_for_timeout(50)
        audio = page.evaluate('turnAudio')
        page.evaluate('endPass()')
        import math
        starts = [(t, round(69+12*math.log2(f/440))) for t, f in audio if f]
        assert [p for _, p in starts[:6]] == [60, 62, 64, 60, 62, 64], starts[:8]
        for base in (0, 3):
            for i in (1, 2):
                assert abs(starts[base+i][0]-starts[base][0]-i*2/3) < .002, starts[:6]
        assert 1.99 <= starts[3][0]-starts[0][0] < 2.3, starts[:6]
        page.evaluate('fromHistory()')
        item = page.locator('.study-history > div').filter(has_text='完走').first
        assert '200%' in item.inner_text() and '4回目から' in item.inner_text()
        button = item.locator('button')
        button.tap() if touch else button.click()
        assert page.evaluate('historyPass()') == [4, 200, True, True, False, 4]
        assert not errors, errors
        print(width, 'saved visit, repeat after D.C., rate and next loop OK', flush=True)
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
