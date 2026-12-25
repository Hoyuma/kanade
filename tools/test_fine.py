"""細かい音価の小窓（画面案19）。実際のサーバーと画面で、選ぶ・置く・動かす・保存して開き直す。
npm run build の後に python tools/test_fine.py [画面を残す場所]。合成の曲だけを使い、保存先は一時フォルダー。"""
import json, os, pathlib, re, shutil, socket, subprocess, sys, tempfile, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright
from nav import open_piece

ROOT = pathlib.Path(__file__).resolve().parent.parent; shots = sys.argv[1] if len(sys.argv) > 1 else None
home = pathlib.Path(tempfile.mkdtemp(prefix='kanade-fine-'))
with socket.socket() as s: s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
env = {**os.environ, 'KANADE_TEST_PORT': str(port), 'KANADE_VAULT': str(home / 'vault'), 'KANADE_COMPOSE': str(home / 'pieces'), 'KANADE_EXPORT': str(home / 'music'), 'KANADE_DIST': str(ROOT / 'dist'), 'CLAUDE_CONFIG_DIR': str(home / 'claude'), 'CODEX_HOME': str(home / 'codex')}
server = subprocess.Popen(['node', 'tools/serve.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL); origin = f'http://127.0.0.1:{port}'


def start(name):
    lines = [dict(jsonrpc='2.0', id=1, method='initialize', params=dict(clientInfo=dict(name='claude-code', title='Claude Code'))), dict(jsonrpc='2.0', id=2, method='tools/call', params=dict(name='start_piece', arguments=dict(text=f'title 小窓の試し {name}\nmeter 1 4/4\nbars 4\npart fl\n@fl 1 r:1 | r:1 | r:1 | {{mf}} c5:1')))]
    out = subprocess.run(['node', 'tools/compose-mcp.mjs'], cwd=ROOT, env=env, input='\n'.join(map(json.dumps, lines)).encode() + b'\n', capture_output=True).stdout
    return re.search(rb'p-[0-9a-f]{8}', out.splitlines()[-1])[0].decode()


def flow(size):
    name, w, h = size; piece = start(name)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge'); page = browser.new_context(viewport=dict(width=w, height=h)).new_page(); page.set_default_timeout(6000); errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
        state = lambda js: page.evaluate("async()=>{const S=(await import('./compose.mjs')).inspect(),p=S.piece.parts[0];return (" + js + ")}")
        press = lambda op: page.locator(f'#compose [data-c="{op}"]:visible').first.click()
        shot = lambda n: shots and page.screenshot(path=f'{shots}/fine-{name}-{n}.png')
        page.goto(origin); page.wait_for_selector('#top [data-do]'); open_piece(page, piece); press('view:roll'); press('set:span:1'); press('set:tool:draw')
        box = page.locator('#compose .cfine'); key = page.locator('#compose .tools [data-c="fine"]'); assert box.is_hidden() and key.inner_text().startswith('細かく')
        # 選んでも閉じない。ボタンに今の音価が出る
        press('fine'); assert state('S.step') == 5040, '開くだけでは変わらない'
        press('unit:value:1024'); assert state('S.step') == 39.375; press('unit:dots:4'); assert state('S.step') == 39.375 * 31 / 16; press('unit:tuplet:7'); assert state('S.step') == 22.5 and state('S.unit.dots') == 0
        press('unit:value:32'); press('unit:tuplet:7'); assert state('S.step') == 1260 and key.inner_text().startswith('32分'); press('unit:value:128'); assert box.is_visible() and state('S.step') == 315
        small = page.evaluate("()=>[...document.querySelectorAll('#compose .cfine button')].filter(e=>e.offsetHeight<44||e.offsetWidth<40||e.scrollWidth>e.clientWidth+1).map(e=>e.textContent)"); assert not small, (name, small)
        r = page.evaluate("()=>{const e=document.querySelector('#compose .cfine'),r=e.getBoundingClientRect();return [r.left>=0,r.right<=innerWidth,r.top>=0,r.bottom<=innerHeight,e.scrollHeight<=e.clientHeight+1]}"); assert all(r), (name, r); shot('open')
        # 開いたまま置ける。線は 6 px より詰まらないが、置ける位置は細かい
        roll = page.locator('#compose .rollscroll canvas'); b = roll.bounding_box(); kw = 48 if w <= 860 else 60; per = (b['width'] - kw) / 40320; view = page.locator('#compose .rollscroll').bounding_box(); y = view['y'] + 60
        x = lambda t: b['x'] + kw + t * per
        page.mouse.click(x(315 * 5 + 150), y); got = state('p.notes.filter(n=>n.at<40320).map(n=>[n.at,n.dur])'); assert got == [[1575, 315]], (name, got); assert box.is_visible()
        gaps = page.evaluate("async p=>{const {gridLines}=await import('./fine-values.mjs'),out=[];for(const [step,px] of [[39.375,p],[315,p],[3360,p],[7560,p],[5040,p/16]]){const l=gridLines(40320,step,px);out.push([Math.min(...l.slice(1).map((v,i)=>(v-l[i])*px)),[10080,20160,30240].every(t=>10080*px<6||l.includes(t))])}return out}", per)
        assert all(on for _, on in gaps) and gaps[0][0] >= 5.9 and gaps[1][0] >= 5.9 and gaps[4][0] >= 5.9, gaps
        # 動かしても長さは変わらない。Shift で伸び縮みする
        page.keyboard.press('ArrowRight'); assert state('p.notes.filter(n=>n.at<40320).map(n=>[n.at,n.dur])') == [[1890, 315]]; page.keyboard.press('Shift+ArrowRight'); assert state('p.notes[0].dur') == 630; page.keyboard.press('Shift+ArrowLeft'); page.keyboard.press('Shift+ArrowLeft'); assert state('p.notes[0].dur') == 315
        press('fine'); assert box.is_hidden() and key.inner_text().startswith('128分')
        # 保存して開き直しても同じ。スコアでも使え、今までのボタンで元に戻る
        page.wait_for_function("()=>document.querySelector('#compose .state')?.textContent.startsWith('保存済み')"); shot('roll'); page.reload(); page.wait_for_selector('#top [data-do]'); open_piece(page, piece); assert state('p.notes[0].at+":"+p.notes[0].dur') == '1890:315'
        press('view:score'); press('fine'); press('unit:value:64'); assert box.is_visible(); shot('score'); press('set:step:2520'); assert box.is_visible() and key.inner_text().startswith('細かく') and state('S.unit.value') == 16
        page.keyboard.press('Escape'); assert box.is_hidden(); press('fine'); press('view:form'); assert box.is_hidden(); browser.close(); assert not errors, errors; return name + ' OK'


try:
    for _ in range(80):
        try: urllib.request.urlopen(origin + '/').read(); break
        except OSError: time.sleep(.1)
    with ThreadPoolExecutor(4) as pool: print(*pool.map(flow, [('pc', 1440, 900), ('tall', 820, 1180), ('wide', 1180, 820), ('sp', 390, 844)]))
finally: server.kill(); server.wait(); shutil.rmtree(home, ignore_errors=True)
