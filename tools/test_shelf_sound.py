"""棚の楽譜を新しい音で鳴らし、作曲へ写す流れを、実際の画面で通す。npm run build の後に実行。
保存先は一時フォルダー、楽譜は合成。録音素材がない環境では、今の音へ戻ることだけを確かめる。
KANADE_SHOTS に場所を入れると画面を残す。"""
import json, os, pathlib, shutil, socket, subprocess, sys, tempfile, time, traceback, urllib.request
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright, expect
from test_ensemble import sample

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = os.environ.get('KANADE_SHOTS')
READY = (pathlib.Path(os.environ.get('KANADE_SOUNDS', pathlib.Path.home() / 'KanadeSounds')) / 'ready' / 'index.json').exists()
expect.set_options(timeout=15000)  # Several suites may share the machine.
WATCH = """
window.osc=[];window.takes=[];window.said=[];
const O=OscillatorNode.prototype.start,B=AudioBufferSourceNode.prototype.start;
OscillatorNode.prototype.start=function(t,...a){osc.push([t,this.context.currentTime]);return O.call(this,t,...a)};
AudioBufferSourceNode.prototype.start=function(t,...a){takes.push([t,this.context.currentTime,this.playbackRate.value]);return B.call(this,t,...a)};
new MutationObserver(()=>{const n=document.querySelector('#notice');if(n&&!n.hidden&&said.at(-1)!==n.textContent)said.push(n.textContent)}).observe(document,{subtree:true,childList:true,attributes:true});
"""


def flow(size):
    name, w, h = size
    home = pathlib.Path(tempfile.mkdtemp(prefix='kanade-shelf-'))
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
    env = {**os.environ, 'KANADE_TEST_PORT': str(port), 'KANADE_VAULT': str(home / 'vault'), 'KANADE_COMPOSE': str(home / 'pieces'), 'KANADE_DIST': os.environ.get('KANADE_DIST', str(ROOT / 'dist'))}
    server = subprocess.Popen(['node', 'tools/serve.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL)
    origin = f'http://127.0.0.1:{port}'
    try:
        for _ in range(80):
            try: urllib.request.urlopen(origin + '/').read(); break
            except OSError: time.sleep(.1)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required'])
            page = browser.new_context(viewport=dict(width=w, height=h), has_touch=name != 'pc').new_page()
            page.set_default_timeout(9000); page.add_init_script(WATCH)
            errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
            shot = lambda n: SHOTS and page.screenshot(path=f'{SHOTS}/c5-{name}-{n}.png')
            do = lambda op: page.evaluate("op=>{const b=[...document.querySelectorAll('[data-do=\"'+op+'\"]')];(b.find(x=>x.offsetParent)??b[0]).click()}", op)
            page.goto(origin); page.wait_for_selector('#top [data-do]')
            if not page.locator('[data-do="new"]:visible').count():
                page.locator('[data-do="recent"]:visible').first.click(); page.locator('dialog [data-do="import"]').first.click()
            page.locator('[data-do="new"]:visible').first.click()
            page.locator('#meta [name=title]').fill('合成の合奏')
            page.locator('#meta [name=xml]').set_input_files({'name': 's.mxl', 'mimeType': 'application/vnd.recordare.musicxml', 'buffer': sample()})
            expect(page.locator('#xmlRange')).to_contain_text('2 パート'); page.locator('#meta button.prime').first.click()
            expect(page.locator('.song strong')).to_have_text('合成の合奏')
            if name != 'pc': do('workspace:practice')
            clear = lambda: page.evaluate('()=>{osc.length=takes.length=said.length=0}')
            playing = lambda: page.locator('.play').first.inner_text()
            def play(wait=True):
                page.locator('.play').first.click()
                if wait: page.wait_for_function("()=>document.querySelector('.play')?.textContent.includes('停止')"); page.wait_for_function("()=>document.querySelector('.play')?.textContent.includes('再生')", timeout=20000)
            # ---- The same attacks in the old and in the new sound.
            page.evaluate("()=>localStorage.setItem('kanade-sound','old')"); clear(); play()
            old = page.evaluate('osc.map(x=>x[0])'); assert len(old) >= 6 and not page.evaluate('takes.length'), old
            page.evaluate("()=>localStorage.removeItem('kanade-sound')"); clear(); play()
            if not READY:
                assert page.evaluate('osc.length') == len(old) and '今までの音' in page.evaluate('said.join()')
                print('OK', name, '録音なし　今までの音へ戻る'); return True
            new = page.evaluate('takes'); assert not page.evaluate('osc.length') and new, page.evaluate('said')
            starts = sorted({round(t - new[0][0], 1) for t, _, _ in new}); want = sorted({round(t - old[0], 1) for t in old})
            for a in want: assert min(abs(a - b) for b in starts) <= .11, (want, starts)
            assert all(now <= t + .06 for t, now, _ in new), '間に合わない発音がある'
            # ---- The switch and the names of the instruments.
            do('playSettings'); expect(page.locator('.sound-map li').first).to_contain_text('グランドピアノ'); shot('choice')
            page.locator('#voice').select_option('マリンバ'); expect(page.locator('.sound-map .instead')).to_have_text('マリンバ → ヴィブラフォンで代用')
            page.locator('#voice').select_option('ピアノ')
            page.locator('.sound-pick [value=old]').check(); assert page.evaluate("localStorage.getItem('kanade-sound')") == 'old'
            page.locator('.sound-pick [value=new]').check(); expect(page.locator('.sound-map li').first).to_be_visible(); page.locator('dialog [data-do=close]').first.click()
            # ---- A loop, and a tempo change while it plays, start without delay.
            page.evaluate("()=>{const l=[...document.querySelectorAll('.transport input[type=checkbox],.transport [data-do=loop]')];window.loopButton=l.length}"); clear()
            page.locator('.play').first.click(); page.wait_for_function('()=>takes.length>2')
            clear(); began = time.time(); page.evaluate("()=>{const t=document.querySelector('.transport input[type=range]');if(t){t.value=+t.value+20;t.dispatchEvent(new Event('input',{bubbles:true}));t.dispatchEvent(new Event('change',{bubbles:true}))}}")
            page.wait_for_function('()=>takes.length>0'); delay = time.time() - began; assert delay < 1, delay
            page.locator('.play').first.click(); page.wait_for_function("()=>document.querySelector('.play')?.textContent.includes('再生')")
            # ---- When the recordings cannot be read, the old sound plays.
            page.reload(); page.wait_for_selector('.play', state='attached')
            page.route('**/vault/compose-kit', lambda r: r.fulfill(status=400, content_type='application/json', body='{"error":"読めません"}'))
            if name != 'pc': do('workspace:practice')
            clear(); play(); assert page.evaluate('osc.length') == len(old) and '今までの音で再生します' in page.evaluate('said.join()'), page.evaluate('said')
            page.unroute('**/vault/compose-kit')
            # ---- The ensemble, with one part silenced.
            do('commands'); page.locator('#query').fill('パート譜'); page.locator('#results [data-do="parts"]').first.click()
            page.get_by_role('button', name='合奏・大譜表を開く').click(); expect(page.locator('[data-part]')).to_have_count(3)
            expect(page.locator('#partSource .sound-map li')).to_have_count(2); page.locator('[data-part="2"]').uncheck(); expect(page.locator('#partSource .sound-map li')).to_have_count(1); page.locator('[data-part="2"]').check()
            clear(); page.locator('[data-ensemble=play]').click(); status = page.locator('#partSource [name=status]'); expect(status).to_contain_text('再生を終了', timeout=15000)
            assert '発音指示 18件' in status.inner_text() and '未送信' not in status.inner_text(), status.inner_text()
            assert not page.evaluate('osc.length') and page.evaluate('takes.length') >= 18; page.locator('[data-ensemble=play]').scroll_into_view_if_needed(); shot('ensemble')
            page.locator('dialog [data-do=close]').first.click()
            # ---- 作曲で開く: the whole band, repeats written out.
            do('more'); page.locator('dialog [data-do=arrange]').click(); expect(page.locator('#wholeBand')).to_be_visible()
            page.locator('#wholeBand input').check(); expect(page.locator('#arrangeNotes')).to_contain_text('2 パート・4 小節'); shot('arrange')
            page.locator('#arrange .prime').click(); page.wait_for_selector('#compose .cbody'); page.wait_for_timeout(400)
            piece = page.evaluate("async()=>{const S=(await import('./compose.mjs')).inspect();return [S.piece.title,S.piece.parts.map(p=>p.inst+p.notes.length).join(),S.piece.bars,S.meta.versions[0].summary]}")
            assert piece == ['合成の合奏', 'piano14,fl4', 4, '棚の「合成の合奏」から写す'], piece; shot('compose')
            page.evaluate("()=>document.querySelector('#compose [data-c=\"leave:practice\"]')?.click()"); page.wait_for_function("()=>document.querySelector('#compose').hidden")
            expect(page.locator('.song strong')).to_have_text('合成の合奏')
            assert not errors, errors
            print('OK', name, w, h, f'発音 {len(new)}　テンポ変更から {delay:.2f}秒'); return True
    except Exception:
        print('失敗', name, traceback.format_exc(limit=1)[-900:]); return False
    finally:
        server.kill(); server.wait(); shutil.rmtree(home, ignore_errors=True)


if __name__ == '__main__':
    sizes = [('pc', 1440, 900), ('tablet', 820, 1180), ('phone', 390, 844)]
    with ThreadPoolExecutor(3) as pool: done = list(pool.map(flow, sizes))
    sys.exit(not all(done))
