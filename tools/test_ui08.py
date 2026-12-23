"""Exercise the UX08 correction screen after npm run build. Synthetic data only."""
import functools, json, pathlib, sys, threading
from concurrent.futures import ThreadPoolExecutor
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

HOOK = """
window.K={
 reset(){
  dlg.close();c=demo(0);items=[c];tab='desk';ready=false;view='edit';start=at=j=0;undo=[];redo=[];
  Object.assign(u,{workspace:'correct',layout:'reflow',mode:'select',lane:1,laneIndex:0,rangeId:null,from:null,laneSlur:null,
   route:false,insert:false,concert:false,palette:true,family:0,folded:false,soloVoice:false,tint:true,duration:2,stand:false,viewbar:null,expand:true});
  render(true);
 },
 state:()=>JSON.stringify([c.measures,c.notes]),
 five(lane){
  K.reset();const m=c.measures[0],rest=()=>({id:'n-'+crypto.randomUUID(),p:30,d:10,r:true,a:0,art:'',dyn:'',finger:''});
  delete m.sampleIndex;m.meter='5/4';m.events=[rest()];if(lane>1){m.layers={2:[rest()]};u.lane=2}render();
 },
 busy(){Object.assign(c.bars[0][1],{r:true});render()},
 deep(){c.measures[0].layers={2:[{...copy(c.bars[0][0]),id:'deep1',d:8}]};u.lane=2;u.laneIndex=0;u.soloVoice=true;render()},
 row:()=>c.bars[0].map(n=>[n.d,!!n.r]),
 look:()=>JSON.stringify([u,view,at,j,start]),
 note:()=>{const n=focusedEvent();return n&&{p:n.p,a:n.a,r:!!n.r,d:n.d,slot:!!n.slot}},
 at:()=>[at,j,u.lane,u.laneIndex||0],
 range(a,b){u.rangeId=c.bars[a][0].id;goto(a,b);render()},
 undo:()=>undo.length,
};
"""


class Static(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript', '.woff2': 'font/woff2'}

    def log_message(self, *a):
        pass


class Server(ThreadingHTTPServer):
    request_queue_size = 128


def open_page(b, origin, w, h):
    ctx = b.new_context(viewport=dict(width=w, height=h), has_touch=w < 1440, service_workers='block')
    page = ctx.new_page()
    page.set_default_timeout(9000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('dialog', lambda d: d.dismiss())
    page.route('**/*', lambda r: r.continue_() if r.request.url.startswith((origin, 'blob:', 'data:')) else r.abort())
    page.route(origin + 'main.mjs', lambda r: r.fulfill(content_type='text/javascript',
               body=pathlib.Path('dist/main.mjs').read_text(encoding='utf8') + HOOK))
    page.goto(origin)
    page.locator('.hit').first.wait_for()
    page.wait_for_function("window.K&&document.fonts.check('40px Bravura','\\ue0a4')")
    page.evaluate('K.reset()')
    return ctx, page, errors


def flows(origin, w, h):
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge', headless=True)
        ctx, page, errors = open_page(b, origin, w, h)
        ev = page.evaluate
        click = lambda s: page.locator(s + ':visible').first.click()
        # Nothing may spill out of the page, and touch targets stay usable.
        assert ev('document.documentElement.scrollWidth<=innerWidth')
        small = ev("""()=>[...document.querySelectorAll('.palette button,.keybar button,.families button')].filter(e=>{
          const r=e.getBoundingClientRect();return r.width&&(r.height<30||r.width<26)}).map(e=>e.dataset.do)""")
        assert not small, small
        assert ev("document.querySelector('.folio').clientHeight") > (150 if h < 700 else 240)
        # Pitch: buttons, then a vertical drag that is one undo step.
        first = ev('K.note()')
        click('.palette [data-do="semi:1"]')
        assert ev('K.note()') != first
        click('[data-do="undo"]')
        assert ev('K.note()') == first
        r = page.locator('rect.hit[data-chosen]').first.bounding_box()
        x, y = r['x'] + r['width'] / 2, r['y'] + min(r['height'] / 2, 60)
        steps = ev('K.undo()')
        page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x, y - 30); page.mouse.move(x, y - 50)
        assert '＋2 半音' in page.inner_text('#signHint')
        page.mouse.up()
        assert ev('K.note()') != first and ev('K.undo()') == steps + 1 and page.locator('#signHint').is_hidden()
        click('[data-do="undo"]')
        assert ev('K.note()') == first
        # Escape abandons a drag without an edit.
        page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x, y + 60); page.keyboard.press('Escape'); page.mouse.up()
        assert ev('K.note()') == first
        # A finger drags an already selected note; the page must not scroll instead.
        if w < 1440:
            ev('K.reset()')
            r = page.locator('rect.hit[data-chosen]').first.bounding_box()
            x, y = r['x'] + r['width'] / 2, r['y'] + min(r['height'] / 2, 60)
            cdp = ctx.new_cdp_session(page)
            touch = lambda kind, dy=0: cdp.send('Input.dispatchTouchEvent', dict(
                type=kind, touchPoints=[] if kind == 'touchEnd' else [dict(x=x, y=y + dy)]))
            touch('touchStart')
            for dy in (-12, -26, -40, -50):
                touch('touchMove', dy)
                page.wait_for_timeout(20)
            touch('touchEnd')
            page.wait_for_timeout(60)
            assert ev('K.note()') != first and ev('K.undo()') == 1, ('touch', ev('K.note()'))
            page.wait_for_timeout(400)
        # An entry that needs more than the free time keeps every later note.
        ev('K.reset()'); ev('K.busy()')
        rows = ev('K.row()')
        click('.palette [data-do="nextUnit"]')
        click('dialog [data-do="unitLength:4"]')
        click('.palette [data-do="addNext"]')
        assert ev('K.row()') == rows and '空いている長さ' in page.inner_text('#notice')
        # The rest of a whole 5/4 bar becomes a note in every voice.
        for lane in (1, 2):
            for op in ('kind:note', 'putName:2'):
                ev(f'K.five({lane})')
                click(f'.palette [data-do="{op}"]')
                assert ev('K.note()')['d'] == 2 and not ev('K.note()')['r'], (lane, op, ev('K.note()'))
        # Showing one voice also empties systems where it never plays.
        ev('K.deep()')
        assert ev("[...document.querySelectorAll('.system .event')].filter(e=>e.getClientRects().length&&!e.closest('[data-voice]')).length") == 0
        # The display row keeps its place while its controls are used.
        ev('K.reset()')
        click('[data-do="viewbar"]')
        if ev("(()=>{const e=document.querySelector('.viewbar');e.scrollLeft=200;return e.scrollLeft})()"):
            old = ev("document.querySelector('.viewbar').scrollLeft")
            ev("document.querySelector('.viewbar [data-do=\"visible\"]').click()")
            assert ev("document.querySelector('.viewbar').scrollLeft") == old
        # Kind, next length and entering the next note.
        click('.palette [data-do="kind:rest"]')
        assert ev('K.note()')['r']
        click('.palette [data-do="kind:note"]')
        assert not ev('K.note()')['r']
        ev('K.reset()')
        click('.palette [data-do="dur:1"]') if page.locator('.palette [data-do="dur:1"]:visible').count() else click('.keybar [data-do="dur:1"]')
        assert ev('K.note()')['d'] == 1
        click('.palette [data-do="nextUnit"]')
        click('dialog [data-do="unitLength:1"]')
        click('.palette [data-do="addNext"]')
        n = ev('K.note()')
        assert ev('K.at()')[1] == 1 and not n['r'] and n['d'] == 1, n
        # Another voice: enter, select in the score, show alone.
        click('[data-do="lane:2"]')
        assert ev('K.note()') is None or ev('K.note()')['slot']
        click('.palette [data-do="addNext"]')
        assert ev('K.at()')[2] == 2 and not ev('K.note()')['r']
        click('.palette [data-do="addNext"]')
        assert ev('K.at()')[3] == 1 and not ev('K.note()')['r'], ev('K.at()')
        page.locator('[data-do="laneAt:0:0"]').first.click()
        assert ev('K.at()')[3] == 0
        click('.palette [data-do="soloVoice"]')
        assert ev("getComputedStyle(document.querySelector('.first-voice')).display") == 'none'
        click('.palette [data-do="soloVoice"]')
        assert ev("getComputedStyle(document.querySelector('.first-voice')).display") != 'none'
        # Every family is reachable and keeps its place.
        for k in range(14):
            click(f'.families [data-do="family:{k}"]')
            assert ev('document.querySelectorAll(".palette .sign").length') > 2
        click('[data-do="families"]')
        click('dialog [data-do="family:5"]')
        assert page.inner_text('.details h3') == '強弱'
        if page.locator('[data-do="foldPane"]:visible').count():
            click('[data-do="foldPane"]')
            assert page.locator('.details').is_hidden()
            click('[data-do="foldPane"]')
        click('[data-do="viewbar"]')
        assert page.locator('.viewbar').is_visible()
        click('[data-do="viewbar"]')
        assert not errors, errors
        ctx.close(); b.close()
    return f'{w}x{h} layout, drag, entry, voices, families OK'


def every_sign(origin, families):
    """Each sign must edit, open something, change the view or explain itself."""
    silent, seen = [], 0
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge', headless=True)
        ctx, page, errors = open_page(b, origin, 1440, 900)
        ev = page.evaluate
        for k in families:
            ev('K.reset()')
            page.locator(f'.families [data-do="family:{k}"]').click()
            for op in ev("[...document.querySelectorAll('.palette .sign')].map(e=>e.dataset.do)"):
                ev('K.reset()')
                if op.startswith(('beam:', 'figureRepeat')):
                    ev('K.range(0,1)')
                page.locator(f'.families [data-do="family:{k}"]').click()
                ev("document.querySelector('#notice').textContent=''")
                before = ev("[K.state(),K.look()]")
                prompts = []
                note = lambda d: prompts.append(d.type)
                page.on('dialog', note)
                page.locator(f'.palette .sign[data-do="{op}"]').first.click()
                page.wait_for_timeout(30)
                page.remove_listener('dialog', note)
                after = ev("[K.state(),K.look()]")
                told = ev("document.querySelector('#notice').textContent") or ev("!!document.querySelector('dialog[open]')") or prompts
                seen += 1
                # Already in effect, or nothing to act on in this score.
                if before == after and not told and op not in ('hear', 'step:-1', 'format:reset', 'clearChord', 'check:1', 'check:-1', 'dur:2', 'alt:0', 'clef:0', 'meter:4/4', 'key:0', 'barline:regular', 'head:normal', 'side:art:auto'):
                    silent.append(op)
        ctx.close(); b.close()
    assert not errors, errors
    assert not silent, silent
    return f'families {families}: {seen} signs act'


if __name__ == '__main__':
    server = Server(('127.0.0.1', 0), functools.partial(Static, directory='dist'))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_port}/'
    jobs = [(flows, w, h) for w, h in [(1440, 900), (1180, 820), (820, 1180), (390, 844), (320, 640), (844, 390)]]
    jobs += [(every_sign, list(range(a, 14, 3))) for a in range(3)]
    failed = 0
    with ThreadPoolExecutor(4) as pool:
        for job, f in [(j, pool.submit(j[0], origin, *j[1:])) for j in jobs]:
            try:
                print(f.result(), flush=True)
            except Exception as e:
                failed += 1
                print('FAIL', job[1:], type(e).__name__, str(e)[:900], flush=True)
    server.shutdown()
    sys.exit(bool(failed))
