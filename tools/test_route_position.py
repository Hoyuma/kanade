"""T07/T13 exercise the live list, keyboard and reload on an isolated Chrome profile."""
import functools
import http.server
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright
from test_notation_touch import Static

HOOK = """
window.largeRoute=async()=>{
 stop();
 const x=createScore({title:'Synthetic 320',part:'vn',concert:'',genre:'',bass:false,
   bars:Array.from({length:320},(_,i)=>[tone(28+i%6,8)])});
 for(const m of x.measures){m.repeatStart=true;m.repeatEnd=8}
 await io(s=>s.put(record(x),x.id));items=[x];await activate(x);
 u.auto=true;u.expand=true;u.route=true;render();
};
window.routeState=()=>[c.measures.length,u.routeGroup,!!u.routePaused,currentVisit?.offset,c.bars[0][0].p,undo.length];
window.openList=()=>{u.auto=true;u.route=true;render()};
window.closeList=()=>act('route');
window.invalidateVisit=()=>{stop();c.measures[0].repeatEnd=7;render()};
window.routeStep=i=>page.querySelector('.route-panel').track(i,'再生位置 '+i);
window.stopList=()=>stop();
"""


def check(browser, origin, width, height):
    touch = width < 1440
    context = browser.new_context(viewport=dict(width=width, height=height), has_touch=touch, service_workers="block")
    try:
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.set_default_timeout(12000)
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
        page.route(origin+'/main.mjs', lambda r: r.fulfill(content_type='text/javascript',
                   body=Path('dist/main.mjs').read_text(encoding='utf8')+HOOK))
        page.goto(origin)
        page.wait_for_selector('[data-do="commands"]')
        page.evaluate('largeRoute()')
        panel = page.locator('.route-panel')
        last = panel.locator('[data-offset="2552"]')
        chosen = last.locator('[aria-label="開始回"]')

        def click(locator):
            locator.tap() if touch else locator.click()

        def await_state(condition):
            for _ in range(120):
                if page.evaluate(condition):
                    return
                page.wait_for_timeout(50)
            raise AssertionError((condition, page.evaluate('routeState()'), errors))

        def sixth():
            assert page.evaluate('routeState()') == [320, 9, True, None, 28, 0], page.evaluate('routeState()')
            assert chosen.input_value() == '6'
            assert panel.locator('[aria-label="通過回数"]').input_value() == '6'
            assert panel.locator('.visit').count() == 32

        click(panel.locator('[data-shift="1"]').first)
        assert panel.evaluate('p=>p.contains(document.activeElement)')
        page.keyboard.press('ArrowDown')
        assert page.evaluate('routeState()') == [320, 1, True, None, 28, 0]
        panel.locator('[aria-label="検索小節"]').fill('320')
        panel.locator('[aria-label="通過回数"]').fill('6')
        click(panel.locator('.route-seek button'))
        sixth()
        assert last.locator('button').evaluate("""e=>{
            const p=e.closest('aside'),r=e.getBoundingClientRect();
            return r.top>=p.querySelector('.route-heading').getBoundingClientRect().bottom-1 &&
                r.bottom<=p.getBoundingClientRect().bottom+1;
        }""")
        assert last.locator('button').evaluate('e=>e===document.activeElement')
        for key in ('ArrowDown', 'ArrowUp', 'PageUp'):
            page.keyboard.press(key)
            sixth()
        page.set_viewport_size(dict(width=height, height=width))
        page.wait_for_timeout(250)
        assert panel.evaluate('p=>p.contains(document.activeElement)')
        page.keyboard.press('ArrowDown')
        sixth()
        page.evaluate('closeList()')
        page.evaluate('openList()')
        sixth()
        page.reload()
        page.wait_for_selector('[data-do="commands"]')
        page.evaluate('openList()')
        sixth()
        last.locator('button').focus()
        page.keyboard.press('Space')
        await_state('routeState()[3]===2557')
        assert chosen.input_value() == '6'
        page.evaluate('stopList()')
        page.evaluate('routeStep(2557)')
        page.wait_for_timeout(150)
        assert page.evaluate('!routeState()[2]'), page.evaluate('routeState()')
        assert panel.evaluate('p=>p.scrollTop>100')
        panel.evaluate('p=>p.scrollTop=100')
        await_state('routeState()[2]')
        page.evaluate('routeStep(2)')
        assert panel.evaluate('p=>p.scrollTop===100')
        assert page.evaluate('routeState()[1]===9')
        click(panel.locator('[data-follow]'))
        page.wait_for_timeout(100)
        assert page.evaluate('routeState().slice(1,3)') == [0, False], page.evaluate('routeState()')
        selected = panel.locator('[aria-current="step"]')
        assert selected.locator('[aria-label="開始回"]').input_value() == '3'
        assert selected.locator('button').evaluate("""e=>{
          const p=e.closest('aside'),b=e.getBoundingClientRect();
          return b.top>=p.querySelector('.route-heading').getBoundingClientRect().bottom-1 &&
            b.bottom<=p.getBoundingClientRect().bottom+1;
        }""")
        click(selected.locator('button'))
        await_state('routeState()[3]===2')
        page.evaluate('stopList()')
        selected.locator('button').focus()
        page.evaluate('routeStep(256)')
        assert panel.evaluate('p=>p.contains(document.activeElement)')
        page.keyboard.press('ArrowDown')
        assert page.evaluate('routeState().slice(4)') == [28, 0]
        page.evaluate('invalidateVisit()')
        assert page.evaluate('routeState()[1]===0')
        assert panel.locator('.visit').first.locator('[aria-label="開始回"]').input_value() == '1'
        assert not errors, errors
        print(width, '320 bars, keyboard, rotation, reopen, reload, visit 2557, scroll, resume at 2, invalidate OK', flush=True)
    finally:
        context.close()


if __name__ == '__main__':
    with http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Static, directory='dist')) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as client:
                browser = client.chromium.launch(channel='chrome', headless=True)
                for size in [(1440, 960), (1180, 820), (820, 1180), (390, 844), (320, 700)]:
                    check(browser, 'http://127.0.0.1:'+str(server.server_port), *size)
                browser.close()
        finally:
            server.shutdown()
