"""同期の設定で送受信しても、その画面と読んでいた位置にとどまること。クラウドは、このファイルの中の代役。合成の譜面だけを使う。
npm run build の後、一時の保管庫で動かしたサーバーに対して python tools/test_sync_stay.py。"""
import hashlib, json, os, re, sys
from playwright.sync_api import sync_playwright
from test_k01 import URL
from test_k04 import synthetic_pdf

packed = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':'))


class Cloud:
    def __init__(self): self.rows, self.raw, self.meta, self.fail, self.calls = {}, {}, {}, False, []

    def row(self, i):
        e = json.loads(self.raw[i]); m = self.rows[e['version']]; parents = {p for r in self.raw.values() for p in json.loads(r)['parents']}
        return dict(id=i, song=e['song'], version=e['version'], hash=e['hash'], parents=e['parents'], deleted=e['deleted'], checksum=hashlib.sha256(self.raw[i].encode()).hexdigest(), head=i not in parents, saved=True, title=m['title'], part=m['part'], source=m)

    def newer(self, song):
        """ほかの端末からの編集：演奏会の名前に印を付けた、次の版。"""
        head = next(r['id'] for r in map(self.row, self.raw) if r['head'] and r['song'] == song); e = json.loads(self.raw[head]); e['parents'] = [head]; e['id'] = re.sub(r'.{4}$', f'{len(self.raw):04x}', e['id']); e['score']['concert'] += '改'; self.raw[e['id']] = packed(e)

    def __call__(self, route):
        path = route.request.url.split('/api/')[1].split('/'); op = path[0]; self.calls.append(op); ok = lambda x: route.fulfill(json=x)
        if op == 'config': return ok(dict(apiKey='synthetic'))
        if op == 'begin': self.rows[path[1]] = {k: v for k, v in json.loads(route.request.post_data).items() if k != 'chunks'}; return ok(dict(received=[], accepted=False))
        if op == 'part': return ok({})
        if op == 'finish': return ok({**self.rows[path[1]], 'saved': True})
        if op == 'list': return ok([{**m, 'saved': True} for m in self.rows.values()])
        if op == 'shelf': return ok([r for r in map(self.row, self.raw) if r['head']])
        if op == 'editions': return ok([self.row(i) for i in self.raw if json.loads(self.raw[i])['version'] == path[1]])
        if op == 'edition': return route.fulfill(body=self.raw[path[1]], content_type='application/json')
        if op == 'publish':
            if self.fail: return route.fulfill(status=425)
            e = json.loads(route.request.post_data); self.raw[e['id']] = route.request.post_data; return ok(self.row(e['id']))
        return route.fulfill(status=404)


def exercise(browser, w, h):
    ctx = browser.new_context(viewport=dict(width=w, height=h), has_touch=True); page = ctx.new_page(); page.set_default_timeout(7000); errors = []; page.on('pageerror', lambda e: errors.append(str(e))); cloud = Cloud()
    page.route('**/api/**', cloud); page.route('https://identitytoolkit.googleapis.com/**', lambda r: r.fulfill(json=dict(idToken='synthetic', refreshToken='synthetic', expiresIn='3600'), headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type'}))
    page.goto(URL); page.locator('.hit').first.wait_for()
    do = lambda op: page.locator(('#modal[open] ' if page.locator('#modal[open]').count() else '') + f'[data-do="{op}"]:visible').first.click()
    for title in ('Ichi', 'Ni'):
        do('library'); do('import')
        with page.expect_file_chooser() as fc: do('pdf')
        fc.value.set_files(dict(name=title + '.pdf', mimeType='application/pdf', buffer=synthetic_pdf(title))); page.locator('.original[width]').first.wait_for()
    do('preferences'); do('syncList'); page.locator('#access summary').click(); page.fill('#email', 'fixture@example.invalid'); page.fill('#password', 'synthetic'); page.click('#login'); page.locator('#logout').wait_for()
    # 開いているのは後の Ni。両方を同期に加える
    for name in ('Ni', 'Ichi'):
        page.locator('.sync-row', has_text=name).locator('[data-do^="sync:"]').click(); page.locator('#send0').click(); page.locator('.sync-said', has_text='送りました').wait_for(); page.locator('#editSync').click(); page.locator('.sync-said', has_text='同じ内容').wait_for(); do('syncList'); page.locator('.sync-row').first.wait_for()
    songs = {m['title']: m['song'] for m in cloud.rows.values()}; do('close')
    # 後ろにある画面は「同期と保存」の一覧にしておく。そこから設定を開く
    do('library'); do('syncAll'); page.locator('[data-do="shelf:score"]:visible').first.click(); page.locator('.sync-song').first.wait_for()
    behind = lambda: page.evaluate("()=>({tab:sessionStorage.getItem('kanade-here'),list:!!document.querySelector('.sync-page'),y:scrollY})")
    where = lambda: page.evaluate("()=>{const m=document.querySelector('#modal'),s=m.querySelector('.sync-scroll');return {open:m.open,song:m.querySelector('#syncSong')?.value??'',at:Math.round(m.querySelector('#editSync').getBoundingClientRect().top),top:Math.round([m,s].find(e=>e.scrollHeight>e.clientHeight+1)?.scrollTop??0)}}")
    concert = lambda song: page.evaluate("async id=>{const {openLibrary,loadLibrary}=await import('/storage.mjs'),db=await openLibrary(),x=(await loadLibrary(db)).find(x=>x.id===id);db.close();return x.concert}", song); back = behind(); assert back['tab'] == 'sync', back

    def press(song, said):
        page.evaluate("()=>{for(const e of [document.querySelector('#modal'),document.querySelector('.sync-scroll')])e.scrollTop=Math.max(0,e.scrollHeight-e.clientHeight-150)}"); page.wait_for_timeout(60); before = where(); page.locator('#editSync').evaluate('el=>el.click()'); page.locator('.sync-said', has_text=said).wait_for(); page.locator('#editSync:enabled').wait_for(); after = where()
        assert after['open'] and after['song'] == song and abs(after['at'] - before['at']) <= 2, (said, before, after); assert behind() == back, (said, behind(), back); return before['top']
    for name in ('Ichi', 'Ni'):
        song = songs[name]; page.locator(f'.sync-song [data-do="sync:{song}"]').click(); page.locator('#editSync').wait_for(); tops = [press(song, '同じ内容')]
        cloud.newer(song); press(song, '新しい編集を受け取りました'); assert concert(song) == '未分類改', concert(song)
        # 送信待ちを作って失敗させる。直れば、同じ所からそのまま送れる
        page.evaluate("async id=>{const {openLibrary,io,transfers}=await import('/storage.mjs'),{draftKey}=await import('/editions.mjs'),db=await openLibrary(),m=(await transfers(db)).find(m=>m.song===id),d=await io(db,(s,f,t)=>t.get(draftKey(m)));await io(db,(s,f,t)=>t.put({...d,dirty:true,serial:d.serial+1},draftKey(m)));db.close()}", song)
        cloud.fail = True; press(song, '再試行待ち'); cloud.fail = False; press(song, '同じ内容'); do('close')
    assert max(tops) > 0 or h > 1000, tops
    # 一覧で「最新にする」を押しても移らない
    for s in songs.values(): cloud.newer(s)
    do('syncList'); page.locator('#renewAll').click(); page.locator('#renewAll').wait_for(state='detached'); assert page.locator('#modal[open] .sync-list').is_visible() and behind() == back, behind(); assert {concert(s) for s in songs.values()} == {'未分類改改'}, [concert(s) for s in songs.values()]
    if os.environ.get('KANADE_SHOTS'): page.screenshot(path=os.environ['KANADE_SHOTS'] + f'/stay-{w}.png')
    do('close')
    # 開いていた曲へ戻ると、受け取った内容になっていて、原譜も出る。同期しない編集も続けられる
    page.locator('[data-do="library"]:visible, [data-do="back"]:visible').first.click(); page.wait_for_timeout(200); page.evaluate("id=>document.querySelector('[data-do=\"open:'+id+'\"]')?.click()", songs['Ni']); page.locator('.original[width]').first.wait_for(); assert not page.locator('#modal[open]').count()
    assert not errors, errors; print(w, 'OK'); ctx.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='msedge')
        for size in ((390, 700), (1280, 720)):
            if not sys.argv[1:] or str(size[0]) in sys.argv[1:]: exercise(b, *size)
        b.close()
