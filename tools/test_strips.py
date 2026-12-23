"""Every tab of a sideways strip answers to its own press, stays in view and does
not jump, however far the strip was scrolled. Synthetic data. Run after npm run build."""
import functools, os, pathlib, sys, threading
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright
from test_ui08 import Static, Server
from test_check import HOOK

STATE = "()=>({fix:u.fix??'check',family:u.family??0,range:!!u.rangeId,from:!!u.from})"


def flows(origin, w, h):
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge', headless=True)
        page = b.new_context(viewport=dict(width=w, height=h), has_touch=True, is_mobile=w < 700, service_workers='block').new_page()
        page.set_default_timeout(6000)
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith((origin, 'blob:', 'data:')) else r.abort())
        page.route(origin + 'main.mjs', lambda r: r.fulfill(content_type='text/javascript',
                   body=pathlib.Path('dist/main.mjs').read_text(encoding='utf8') + HOOK + 'K.tabs=' + STATE + ";K.sides=async()=>{const {parse,xml}=await import('./score.mjs'),b=parse(xml(c)).bars.flat();return [b.filter(n=>n.artSide==='below').length,b.filter(n=>n.slurSide==='above').length]};K.slurs=()=>c.measures.map(m=>m.events.map(n=>n.slur||'.').join(''));"))
        page.goto(origin)
        page.locator('.hit').first.wait_for()
        ev = page.evaluate
        ev('K.recognised()')
        bad = []

        def walk(strip, tabs, chosen):
            """Press each tab where it is seen, as a finger does."""
            for op in tabs:
                box = ev("""([s,op])=>{const el=document.querySelector(s),b=el.querySelector(`[data-do="${op}"]`);if(!b)return null;
                  const r=el.getBoundingClientRect(),q=b.getBoundingClientRect();
                  if(q.right>r.right-2)el.scrollLeft+=q.right-r.right+6;else if(q.left<r.left+2)el.scrollLeft-=r.left-q.left+6;
                  const t=b.getBoundingClientRect();return [t.left+t.width/2,t.top+t.height/2,t.left,innerWidth]}""", [strip, op])
                if box is None:
                    bad.append((strip, op, 'missing'))
                    continue
                page.touchscreen.tap(box[0], box[1])
                page.wait_for_timeout(60)
                now = ev("""([s,op])=>{const el=document.querySelector(s),b=el?.querySelector(`[data-do="${op}"]`);if(!b)return null;const r=el.getBoundingClientRect(),q=b.getBoundingClientRect();return [q.left,q.left>=r.left-2&&q.right<=r.right+2]}""", [strip, op])
                if not chosen(op):
                    bad.append((strip, op, 'other', ev('K.tabs()')))
                elif now is None or not now[1]:
                    bad.append((strip, op, 'out of view'))
                elif abs(now[0] - box[2]) > 60:
                    bad.append((strip, op, 'jumped', round(now[0] - box[2])))

        families = [f'family:{k}' for k in range(14)]
        family = lambda op: ev('K.tabs()')['family'] == int(op.split(':')[1])
        # The ordinary view, there and back.
        walk('.families', families + families[::-1], family)
        # As on a phone whose letters are wider than the ones here.
        page.add_style_tag(content='#screen .fix-tabs button{letter-spacing:.22em;padding:4px 16px}')
        ev("K.act('fixView')")
        page.locator('.fix-view').wait_for()
        tabs = ['fix:check', 'fix:bars', 'fix:notes', 'fix:signs']
        walk('.fix-tabs', tabs + tabs[::-1], lambda op: ev('K.tabs()')['fix'] == op[4:])
        ev("K.act('fix:signs')")
        walk('.fix-families', families + families[::-1], family)
        assert not bad, bad
        assert '音符・休符' in page.inner_text('.fix-families .on')
        # A slur: pick from the signs, and the next step stays on screen.
        page.locator('.line.edit rect.hit[data-do="select:0:1"]').click()
        ev("K.act('family:2')")
        page.locator('.fix-body [data-do="slur"]').first.click()
        page.locator('.fix-step').filter(has_text='終わりの音').wait_for()
        page.wait_for_timeout(2700)
        assert page.locator('.fix-step').is_visible()
        page.locator('.fix-top [data-do="next"]').click()
        assert ev('K.tabs()')['from']
        first = ev("()=>+document.querySelector('.line.edit rect.hit').dataset.do.split(':')[1]")
        page.locator(f'.line.edit rect.hit[data-do="select:{first}:0"]').click()
        assert ev('K.slurs()')[0][1:6] == 'start' and ev('K.slurs()')[first].startswith('stop'), ev('K.slurs()')
        assert not page.locator('.fix-step').count()
        # A range from the same place, also over the edge of the view.
        page.locator('.fix-body [data-do="rangeSelect"]').first.click()
        page.locator('.fix-step').filter(has_text='音を選択中').wait_for()
        page.locator('.fix-step [data-do="clearRange"]').click()
        assert not ev('K.tabs()')['range']
        # The side of a mark, and of the slur over it.
        page.locator('.fix-top [data-do="prev"]').click()
        page.locator('.line.edit rect.hit[data-do="select:0:2"]').click()
        ev("K.act('family:6')")
        page.locator('.fix-body [data-do="art:staccato"]').click()
        spot = lambda s: ev("s=>{const m=document.querySelector('.line.edit '+s).getBoundingClientRect(),h=document.querySelector('.line.edit rect.hit[data-chosen]').getBoundingClientRect();return m.top+m.height/2-h.top}", s)
        page.locator('.fix-body [data-do="side:art:above"]').click()
        high = spot('[data-art="staccato"]')
        page.locator('.fix-body [data-do="side:art:below"]').click()
        assert spot('[data-art="staccato"]') > high + 12
        assert page.locator('.fix-body [data-do="side:art:below"].on').count() == 1
        if os.environ.get('KANADE_SHOTS'):
            page.wait_for_timeout(300); page.screenshot(path=f"{os.environ['KANADE_SHOTS']}/side-{w}.png")
        ev("K.act('family:2')")
        page.locator('.fix-body [data-do="side:slur:below"]').click()
        assert page.locator('.line.edit [data-link="1-slur"][data-side="below"]').count() >= 1
        page.locator('.fix-body [data-do="side:slur:above"]').click()
        assert page.locator('.line.edit [data-link="1-slur"][data-side="above"]').count() >= 1
        sides = ev('K.sides()')
        assert sides == [1, 1], sides
        # Approving moves on to the next measure with the same tools open.
        for tab in ('notes', 'signs', 'bars'):
            ev(f"K.act('fix:{tab}')")
            spot_ = ev("()=>K.left().length")
            page.locator('.fix-panel [data-do="settle:keep"]').click()
            page.wait_for_function('n=>K.left().length===n-1', arg=spot_)
            assert ev('K.tabs()')['fix'] == tab, tab
            assert page.locator('.fix-why').is_visible()
        # Other rows that are drawn again: settings and the list of requests.
        ev("K.act('fixView')")
        for op in ('pref:0', 'pref:2', 'pref:1'):
            ev(f"K.act('{op}')")
            seen = ev("()=>{const el=document.querySelector('.pref-columns nav'),r=el.getBoundingClientRect(),q=el.querySelector('.on').getBoundingClientRect();return q.left>=r.left-2&&q.right<=r.right+2}")
            assert seen, op
            page.locator('#modal [data-do="close"]').click()
        b.close()
        return f'{w}x{h} strips, slur, range OK'


if __name__ == '__main__':
    Server.handle_error = lambda *a: None
    server = Server(('127.0.0.1', 0), functools.partial(Static, directory=os.environ.get('KANADE_DIST', 'dist')))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_port}/'
    failed = False
    with ThreadPoolExecutor(4) as pool:
        sizes = [(390, 844), (430, 932), (820, 1180), (844, 390)]
        for size, job in [(s, pool.submit(flows, origin, *s)) for s in sizes]:
            try:
                print(job.result(), flush=True)
            except Exception as e:
                failed = True
                print(size, 'FAILED', str(e)[:1500], flush=True)
    server.shutdown()
    sys.exit(failed)
