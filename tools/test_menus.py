"""The question card can be moved and stays where it was put. Menus of settings stay
open, the others close. Synthetic data only. Run after npm run build."""
import functools, os, pathlib, sys, threading
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright
from test_ui08 import Static, Server
from test_check import HOOK

SHOTS = os.environ.get('KANADE_SHOTS')
MORE = """
K.is=()=>({at,j,undo:undo.length,workspace:u.workspace,cols:u.cols,rows:u.rows,group:u.group,solo:u.solo,tablet:u.tablet,stylus:u.stylus,duration:u.duration,rate:u.rate,tone:u.tone?.name,viewbar:viewOpen(u),fixing:!!u.fixing,
 style:c.measures[0].events[0].ratio?JSON.stringify(c.measures[0].events[0]):null});
K.go=i=>{goto(i,0);u.card=true;render()};K.draw=()=>render();
K.plans=()=>practice.plans.length;
"""
CARD = """()=>{const q=s=>document.querySelector(s)?.getBoundingClientRect(),a=q('.issue-card.anchored'),p=q('.scorepane'),f=q('.folio'),n=q('.ask-box.now');if(!a)return null;
 const over=b=>a.left<b.right-2&&a.right>b.left+2&&a.top<b.bottom-2&&a.bottom>b.top+2;
 return {x:a.left,y:a.top,r:p.right-a.right,b:f.bottom-a.bottom,w:a.width,h:a.height,own:n?over(n):false,
  hides:[...document.querySelectorAll('.folio .line')].filter(e=>over(e.getBoundingClientRect())).length,
  inside:a.left>=p.left&&a.right<=p.right+1&&a.top>=p.top-1&&a.bottom<=f.bottom+1}}"""


def near(a, b, keys='xy', by=2):
    assert all(abs(a[k] - b[k]) <= by for k in keys), (a, b)


def card_flows(page, ev, do, shot, w, h):
    card = page.locator('.issue-card.anchored')
    card.wait_for()
    page.wait_for_timeout(300)
    box = lambda: ev(CARD)
    first = box()
    assert first['inside'] and not first['own'], first
    shot('card-auto')
    cdp = page.context.new_cdp_session(page)

    def drag(x, y, touch=False, redraw=False):
        """By the head of the card, to a place in the window."""
        g = page.locator('.issue-head strong').bounding_box()
        a, b = g['x'] + g['width'] / 2, g['y'] + g['height'] / 2
        points = [(a + (x - a) * k / 8, b + (y - b) * k / 8) for k in range(9)]
        if touch:
            send = lambda kind, p=None: cdp.send('Input.dispatchTouchEvent', dict(type=kind, touchPoints=[dict(x=p[0], y=p[1])] if p else []))
            send('touchStart', points[0])
            for p in points[1:]:
                send('touchMove', p); page.wait_for_timeout(16)
            send('touchEnd')
        else:
            page.mouse.move(*points[0]); page.mouse.down()
            for k, p in enumerate(points[1:]):
                page.mouse.move(*p)
                if redraw and k == 3:
                    ev('K.draw()')
            page.mouse.up()
        page.wait_for_timeout(60)

    assert not page.locator('[data-home]').is_visible()
    look = lambda: {k: v for k, v in ev('K.is()').items() if k in ('at', 'undo')}
    before = look()
    drag(first['x'] + 260, 330)
    put = box()
    assert put['inside'] and abs(put['x'] - first['x']) + abs(put['y'] - first['y']) > 30, (first, put)
    assert look() == before and page.locator('[data-home]').is_visible()
    shot('card-moved')
    # The same place after a redraw and in the next measures, whatever the height is.
    ev('K.draw()'); near(box(), put)
    side = 'x' if put['x'] - 0 < put['r'] else 'r'
    page.locator('.issue-card [data-do="check:1"]').click()
    assert ev('K.is()')['at'] != before['at']
    now = box(); assert now['inside']; near(now, put, side)
    assert min(abs(now['y'] - put['y']), abs(now['b'] - put['b'])) <= 2, (now, put)
    page.locator('.issue-card [data-do="check:-1"]').click()
    near(box(), put)
    page.locator('.issue-card [data-do="fix:bars"]').click()
    page.locator('.issue-card .bar-ops').wait_for()
    assert box()['inside']
    page.locator('.issue-card [data-do="fix:bars"]').click()
    # Drawn anew in the middle of a drag, as when a picture arrives.
    drag(500, 420, redraw=True)
    assert abs(box()['y'] - put['y']) > 5 or abs(box()['x'] - put['x']) > 5
    # It cannot leave the score on any side.
    for x, y in ((-300, -300), (w + 300, h + 300), (w + 300, -300), (-300, h + 300)):
        drag(max(0, min(w - 1, x)), max(0, min(h - 1, y)))
        assert box()['inside'], ((x, y), box())
    if w < 1440:
        a = box(); drag(620, 300, touch=True); b = box()
        assert b['inside'] and abs(a['y'] - b['y']) > 30, (a, b)
    # A press on a button is no drag, even when the pointer slips.
    here = box(); at = ev('K.is()')['at']
    g = page.locator('.issue-card [data-do="check:1"]').bounding_box()
    page.mouse.move(g['x'] + 10, g['y'] + 10); page.mouse.down(); page.mouse.move(g['x'] + 20, g['y'] + 16); page.mouse.up()
    assert ev('K.is()')['at'] != at
    near(box(), here, 'x')
    # The window becomes smaller and larger again.
    drag(w - 500, 260)
    big = box()
    page.set_viewport_size(dict(width=1100, height=640)); page.wait_for_timeout(200)
    assert box()['inside'], box()
    page.set_viewport_size(dict(width=w, height=h)); page.wait_for_timeout(200)
    near(box(), big)
    page.set_viewport_size(dict(width=900, height=640)); page.wait_for_timeout(200)
    assert not card.count()
    page.set_viewport_size(dict(width=w, height=h)); page.wait_for_timeout(200)
    near(box(), big)
    # Keys on the handle move the card, not the note.
    note = ev('K.bar(K.is().at)')
    page.locator('.grip').focus()
    for key in ('ArrowDown', 'ArrowDown', 'ArrowLeft', 'Shift+ArrowLeft'):
        page.keyboard.press(key)
    moved = box()
    assert abs(moved['y'] - big['y'] - 48) <= 2 and abs(big['x'] - moved['x'] - 120) <= 2, (big, moved)
    assert ev('K.bar(K.is().at)') == note
    # Kept on this device.
    stored = ev("localStorage.getItem('kanade-card')")
    assert stored
    # And back to its own place, by the button, by a double press and by a key.
    page.locator('[data-home]').click()
    page.wait_for_timeout(60)
    assert box()['inside'] and not box()['own'] and ev("localStorage.getItem('kanade-card')") is None
    assert not page.locator('[data-home]').is_visible()
    drag(500, 420)
    page.locator('.issue-head strong').dblclick()
    assert ev("localStorage.getItem('kanade-card')") is None
    page.keyboard.press('ArrowLeft'); assert ev("localStorage.getItem('kanade-card')")
    page.keyboard.press('Home'); assert ev("localStorage.getItem('kanade-card')") is None
    page.locator('.issue-card [data-do="issueClose"]').click()
    assert not card.count()
    # Few measures in a row leave room beside the music.
    if w >= 1900:
        ev("K.act('cols:1')"); ev('K.go(0)')
        page.wait_for_timeout(400)
        free = box()
        assert free['hides'] == 0 and free['inside'], free
        shot('card-beside')
        ev("K.act('cols:4')")


def menu_flows(page, ev, do, shot, w, h):
    dlg = page.locator('#modal')
    shown = lambda: dlg.evaluate('d=>d.open')
    press = lambda op: page.locator(f'#modal [data-do="{op}"]:visible').first.click()
    focus = lambda: ev("document.activeElement?.dataset?.do??document.activeElement?.id??null")

    def outside():
        """A point of the window that the menu does not cover."""
        x, y = ev("""()=>{const r=document.querySelector('#modal').getBoundingClientRect();
          for(const [x,y] of [[4,4],[innerWidth-4,4],[4,innerHeight-4],[innerWidth-4,innerHeight-4]])if(x<r.left||x>r.right||y<r.top||y>r.bottom)return [x,y];return [-1,-1]}""")
        assert x >= 0, 'no room outside'
        page.mouse.click(x, y)

    def closes(op, opened=None):
        """Escape and a press outside; the button lies outside as well."""
        for way in (lambda: page.keyboard.press('Escape'), outside):
            ev(f"K.act('{op}')"); assert shown(), op
            way(); page.wait_for_timeout(30)
            assert not shown(), op
        ev(f"K.act('{op}')")

    # Settings of this device: each press stays, with its new state, place and focus.
    closes('preferences')
    dlg.evaluate("d=>{d.style.maxHeight='330px';d.scrollTop=90}")
    top = dlg.evaluate('d=>d.scrollTop')
    for op, key in (('tablet', 'tablet'), ('stylus', 'stylus')):
        was = ev('K.is()')[key]; press(op); page.wait_for_timeout(60)
        assert shown() and ev('K.is()')[key] != was and focus() == op, (op, focus())
        assert ev(f"""document.querySelector('#modal [data-do="{op}"]').classList.contains('on')""") == (not was)
        press(op); page.wait_for_timeout(60)
        assert shown() and ev('K.is()')[key] == was
    dlg.evaluate("d=>{d.scrollTop=70}")
    top = dlg.evaluate('d=>d.scrollTop')
    cols = ev('K.is()')['cols']
    dlg.locator('[data-do="size:cols:1"]').evaluate('b=>{b.focus({preventScroll:true});b.click()}'); page.wait_for_timeout(60)
    dlg.locator('[data-do="size:cols:1"]').evaluate('b=>b.click()'); page.wait_for_timeout(60)
    assert ev('K.is()')['cols'] == cols + 2 and dlg.evaluate('d=>d.scrollTop') == top and focus() == 'size:cols:1', (top, focus())
    press('size:cols:-1'); press('size:cols:-1')
    # Its pages take each other's place, and a window from it leads back.
    for op in ('pref:2', 'pref:1'):
        press(op); page.wait_for_timeout(60)
        assert shown() and focus() == op and not dlg.locator('[data-do="goBack"]').count()
    dlg.evaluate("d=>{d.style.maxHeight=''}")
    press('storage')
    assert not shown()
    ev("K.act('back')")
    # The group of the ink.
    ev("K.act('workspace:ink')")
    closes('inkGroup')
    press('group:lesson'); page.wait_for_timeout(60)
    assert shown() and ev('K.is()')['group'] == 'lesson' and dlg.locator('.on').inner_text() == 'レッスン' and focus() == 'group:lesson'
    press('solo'); page.wait_for_timeout(60)
    assert shown() and ev('K.is()')['solo'] and 'すべて表示' in dlg.inner_text()
    shot('menu-ink')
    press('solo'); press('group:self')
    assert shown()
    # Pressing the same button again closes it.
    page.keyboard.press('Escape')
    button = page.locator('.inktools [data-do="inkGroup"]')
    button.scroll_into_view_if_needed()
    button.click(); assert shown()
    r, m = button.bounding_box(), dlg.bounding_box()
    page.mouse.click(r['x'] + r['width'] / 2, r['y'] + r['height'] / 2); page.wait_for_timeout(40)
    assert not shown()
    if w > 640:
        assert m['y'] >= r['y'] + r['height'] or m['y'] + m['height'] <= r['y'], (r, m)
    # A sign is placed at once, so the choice closes.
    closes('stamps'); press('stamp:∨'); assert not shown()
    ev("K.act('workspace:correct')")
    # Measures in a row, and rows on a page.
    closes('chooseCols')
    for n in (3, 2):
        press(f'cols:{n}'); page.wait_for_timeout(60)
        assert shown() and ev('K.is()')['cols'] == n and focus() == f'cols:{n}'
    page.keyboard.press('Escape')
    closes('pagination')
    page.fill('#columns', '3'); page.fill('#lines', '2'); page.click('#pagesForm [value=paged]'); page.wait_for_timeout(80)
    assert shown() and ev('K.is()')['cols'] == 3 and page.input_value('#columns') == '3'
    page.fill('#lines', '1'); page.click('#pagesForm [value=paged]'); page.wait_for_timeout(80)
    assert shown() and ev('K.is()')['rows'] == 1
    outside(); assert not shown()
    # Sound and speed answer at once, the range closes.
    closes('playSettings')
    page.select_option('#practiceRate', '75'); page.select_option('#voice', label='ピアノ'); page.wait_for_timeout(60)
    assert shown() and ev('K.is()')['rate'] == 75 and ev('K.is()')['tone'] == 'ピアノ'
    page.keyboard.press('Escape'); assert ev('K.is()')['rate'] == 75
    ev("K.act('playSettings')"); assert page.input_value('#practiceRate') == '75'
    page.click('#playOptions .prime'); assert not shown()
    ev("K.act('unpin')")
    # One saved range is removed, the list stays.
    ev("K.act('practicePlan')"); page.click('#practicePlan .prime'); assert not shown()
    n = ev('K.plans()')
    ev("K.act('practicePlan')"); page.locator('#plans button', has_text='削除').first.click()
    assert shown() and ev('K.plans()') == n - 1
    page.keyboard.press('Escape')
    # The length of the next note, a family and a command are chosen once.
    closes('nextUnit'); press('unitLength:1'); assert not shown() and ev('K.is()')['duration'] == 1
    closes('families'); press('family:5'); assert not shown()
    closes('more'); press('checks'); assert shown(); press('goBack'); assert shown(); page.keyboard.press('Escape')
    closes('commands'); page.fill('#query', '編集譜だけ表示'); outside(); assert not shown()
    ev("K.act('commands')"); page.fill('#query', '編集譜だけ表示'); press('view:edit'); assert not shown()
    # The length form closes, the look of a tuplet stays.
    ev("K.go(0)"); ev("K.act('rhythm:3')")
    page.locator('#rhythm [value=group]').click(); assert not shown()
    ev("K.act('rhythm')")
    for look in ('no', 'yes'):
        page.select_option('#rhythm [name=bracket]', look); page.locator('#rhythm [value=style]').click(); page.wait_for_timeout(80)
        assert shown() and page.input_value('#rhythm [name=bracket]') == look
    page.locator('#rhythm [value=length]').click(); page.wait_for_timeout(40)
    assert not shown()
    # A form with typed words is not thrown away by a press beside it.
    ev("K.act('meta')"); outside(); assert shown(); page.keyboard.press('Escape'); assert not shown()
    # The row of the display stays through its own changes and closes by Escape.
    if not ev('K.is()')['viewbar']:
        ev("K.act('viewbar')")
    for op in ('visible', 'visible', 'cols:auto', 'flow:scroll', 'flow:page', 'layout:page', 'layout:reflow'):
        page.locator(f'.viewbar [data-do="{op}"]').click()
        page.wait_for_timeout(40)
        assert page.locator('.viewbar').is_visible(), op
    # With the keyboard the focus stays on the button.
    page.locator('.viewbar [data-do="visible"]').focus(); page.keyboard.press('Enter'); page.wait_for_timeout(60)
    assert focus() == 'visible'
    page.keyboard.press('Enter')
    page.keyboard.press('Escape')
    assert not ev('K.is()')['viewbar']


def flows(origin, w, h):
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge', headless=True)
        page = b.new_context(viewport=dict(width=w, height=h), has_touch=w < 1440, service_workers='block').new_page()
        page.set_default_timeout(7000)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('dialog', lambda d: d.accept())
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith((origin, 'blob:', 'data:')) else r.abort())
        page.route(origin + 'main.mjs', lambda r: r.fulfill(content_type='text/javascript',
                   body=pathlib.Path('dist/main.mjs').read_text(encoding='utf8') + HOOK + MORE))
        page.goto(origin)
        page.locator('.hit').first.wait_for()
        ev = page.evaluate
        shot = lambda name: SHOTS and page.screenshot(path=f'{SHOTS}/{name}-{w}.png')
        do = lambda op: page.locator(f'#screen [data-do="{op}"]:visible').first.click()
        ev('K.recognised()')
        page.locator('.draft-frame canvas').first.wait_for()
        big = w > 1080 and h > 600
        if big:
            card_flows(page, ev, do, shot, w, h)
        else:
            assert not page.locator('.issue-card.anchored').count()
            ev("K.act('fixView')"); page.locator('.fix-view').wait_for()
            assert not page.locator('.grip,[data-home]').count()
            ev("K.act('fixView')")
        # A command that leads to another mode ends the focus view.
        for op, mode in (('pick', 'practice'), ('tool:pen', 'ink')):
            ev("K.act('fixView')"); page.locator('.fix-view').wait_for()
            ev(f"K.act('{op}')")
            assert ev('K.is()')['workspace'] == mode and not page.locator('.fix-view').count(), op
            ev("K.act('workspace:correct')")
        menu_flows(page, ev, do, shot, w, h)
        assert not errors, errors
        b.close()
        return f'{w}x{h} ' + ('card, ' if big else '') + 'menus OK'


if __name__ == '__main__':
    Server.handle_error = lambda *a: None
    server = Server(('127.0.0.1', 0), functools.partial(Static, directory=os.environ.get('KANADE_DIST', 'dist')))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_port}/'
    failed = False
    with ThreadPoolExecutor(4) as pool:
        sizes = [(1920, 1080), (1180, 820), (820, 1180), (390, 844)]
        if len(sys.argv) > 1:
            sizes = [s for s in sizes if str(s[0]) in sys.argv[1:]]
        for size, job in [(s, pool.submit(flows, origin, *s)) for s in sizes]:
            try:
                print(job.result(), flush=True)
            except Exception as e:
                failed = True
                import traceback
                print(size, 'FAILED', traceback.format_exc()[-1800:], flush=True)
    server.shutdown()
    sys.exit(failed)
