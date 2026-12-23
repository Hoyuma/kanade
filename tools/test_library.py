"""Shelf, previews, song details, the synchronisation list, windows that lead back,
sideways scans and Claude proposals. Synthetic data, a stand-in cloud in this
process and an isolated vault. Run after npm run build."""
import base64, hashlib, json, os, pathlib, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright

SHOTS = os.environ.get('KANADE_SHOTS')
HOOK = """
window.K={
 act:key=>{pending={op:key,trail:[]};act(key).catch(fail)},items:()=>items.map(x=>x.title),song:()=>c&&({title:c.title,info:c.info??null,bars:c.measures.length,first:c.bars[0].length,file:c.file?.name??null}),
 async scan(turn,title){
  const {printPlan,pdfDocument}=await import('./annotated-pdf.mjs');
  const bars=Array.from({length:24},(_,i)=>study(true)[(i*3)%8].map((n,k)=>({...n,p:n.p+(i*k)%4,a:0,finger:'',art:''})));
  const s=createScore({title:'Synthetic',part:'x',genre:'',concert:'',bass:true,bars,attributes:bars.map(()=>({fifths:-2}))});
  const img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(printPlan(s,{cols:4,rows:8}).svg(0));await img.decode();
  const cv=document.createElement('canvas'),side=turn%180;cv.width=side?2100:1485;cv.height=side?1485:2100;const x=cv.getContext('2d');
  x.fillStyle='#fff';x.fillRect(0,0,cv.width,cv.height);x.translate(cv.width/2,cv.height/2);x.rotate(turn*Math.PI/180);x.drawImage(img,-742,-1050,1485,2100);
  const pdf=pdfDocument();pdf.page(cv.width,cv.height,await new Promise(r=>cv.toBlob(r,'image/jpeg',.9)));
  await attach(0,true,false,new File([pdf.finish()],title+'.pdf',{type:'application/pdf'}));
 },
 size:()=>[paper.pageRatio(1)],
};
"""

STARTED = []


class Cloud:
    """Only what the client needs: immutable originals, editions and receipts."""

    def __init__(self):
        self.originals, self.parts, self.editions, self.saved = {}, {}, {}, set()

    def heads(self, rows):
        parents = {p for r in rows for p in r['parents']}
        return [dict(r, head=r['id'] not in parents, saved=r['id'] in self.saved) for r in rows]

    def answer(self, path, body):
        op, *rest = path.split('/')
        listing = lambda: [dict(m, saved=v in self.saved) for v, m in self.originals.items() if m.get('done')]
        clean = lambda m: {k: v for k, v in m.items() if k not in ('chunks', 'done')}
        if op == 'list':
            return [dict(clean(m), saved=v in self.saved) for v, m in self.originals.items() if m.get('done')]
        if op == 'shelf':
            rows = self.heads(list(self.editions.values()))
            return [{k: v for k, v in r.items() if k != 'body'} for r in rows if r['head']]
        if op == 'begin':
            self.originals.setdefault(rest[0], json.loads(body))
            return dict(received=[], accepted=bool(self.originals[rest[0]].get('done')))
        if op == 'part':
            self.parts[rest[0], int(rest[1])] = body
            return {}
        if op == 'finish':
            self.originals[rest[0]]['done'] = True
            return dict(clean(self.originals[rest[0]]), saved=rest[0] in self.saved)
        if op == 'get':
            return self.parts[rest[0], int(rest[1])]
        if op == 'ack':
            self.saved.add(rest[0])
            return dict(clean(self.originals[rest[0]]), saved=True)
        if op == 'confirm':
            self.saved.add(rest[0])
            return dict(id=rest[0], saved=True)
        if op == 'publish':
            e = json.loads(body)
            row = {k: e[k] for k in ('id', 'song', 'version', 'hash', 'parents', 'deleted')}
            row.update(checksum=hashlib.sha256(body).hexdigest(), size=len(body), title=e['score']['title'], concert=e['score']['concert'], part=e['score']['part'], body=body)
            self.editions[e['id']] = row
            return dict(id=e['id'], checksum=row['checksum'], saved=False)
        if op == 'editions':
            song = self.originals[rest[0]]['song']
            rows = [r for r in self.editions.values() if r['song'] == song]
            return [dict({k: v for k, v in r.items() if k != 'body'}, source=clean(self.originals[r['version']])) for r in self.heads(rows)]
        if op == 'edition':
            return self.editions[rest[0]]['body']
        if op in ('erased', 'joblist', 'jobs'):
            return []
        if op == 'config':
            return dict(apiKey='synthetic')
        raise KeyError(path)


def flows(w, h, port):
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as home, sync_playwright() as p:
        env = {**os.environ, 'KANADE_TEST_PORT': str(port), 'KANADE_VAULT': home, 'KANADE_DIST': 'dist'}
        for name in ('KANADE_BACKUP', 'KANADE_CLOUD', 'KANADE_DESKTOP'):
            env.pop(name, None)
        server = subprocess.Popen(['node', 'tools/serve.mjs'], env=env, stdout=subprocess.PIPE)
        # A failed check must not leave the server behind.
        STARTED.append(server)
        origin = server.stdout.readline().decode().strip() + '/'
        cloud = Cloud()
        b = p.chromium.launch(channel='msedge', headless=True)
        errors = []

        def client():
            ctx = b.new_context(viewport=dict(width=w, height=h), has_touch=True, service_workers='block')
            page = ctx.new_page()
            page.set_default_timeout(9000)
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('dialog', lambda d: d.accept())

            def route(r):
                url = r.request.url
                cors = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
                if url.startswith('https://identitytoolkit.googleapis.com/'):
                    return r.fulfill(json=dict(idToken='t', refreshToken='r', expiresIn='3600'), headers=cors)
                if url.startswith(origin + 'api/'):
                    reply = cloud.answer(url[len(origin) + 4:], r.request.post_data_buffer or b'')
                    return r.fulfill(body=reply if isinstance(reply, bytes) else json.dumps(reply), content_type='application/octet-stream')
                if url == origin + 'main.mjs':
                    return r.fulfill(content_type='text/javascript', body=pathlib.Path('dist/main.mjs').read_text(encoding='utf8') + HOOK)
                return r.continue_() if url.startswith((origin, 'blob:', 'data:')) else r.abort()

            page.route('**/*', route)
            page.goto(origin)
            page.locator('.hit').first.wait_for()
            return page

        def tools(page):
            click = lambda s: page.locator(s + ':visible').first.click()
            shot = lambda name: SHOTS and page.screenshot(path=f'{SHOTS}/{name}-{w}.png')
            act = lambda op: page.evaluate('op=>K.act(op)', op)

            def until(test, seconds=12):
                end = time.time() + seconds
                while time.time() < end:
                    if test():
                        return
                    page.wait_for_timeout(60)
                raise AssertionError('timeout; dialog: ' + ' '.join(page.inner_text('#modal').split())[-420:])
            return click, shot, act, until

        page = client()
        click, shot, act, until = tools(page)
        ev = page.evaluate
        title = lambda: page.locator('#modal[open] h2').first.inner_text()
        # Every window opened from a window leads back one step at a time.
        act('more')
        click('#modal [data-do="meta"]')
        assert title() == '楽曲情報'
        page.fill('[name="info-composer"]', '合成 太郎')
        page.fill('[name="info-memo"]', '2回目の合奏から')
        click('#meta .prime')
        until(lambda: title().startswith('この楽譜'))
        assert ev('K.song().info.composer') == '合成 太郎'
        click('#modal [data-do="bars"]')
        click('#modal [data-do="goBack"]')
        assert title().startswith('この楽譜')
        click('#modal [data-do="close"]')
        assert not page.locator('#modal[open]').count()
        act('preferences')
        click('#modal [data-do="pref:1"]')
        click('#modal [data-do="syncList"]')
        assert not page.locator('#modal [data-do="goBack"]').count()
        page.locator('.sync-row').first.wait_for()
        click('#modal .sync-row [data-do^="sync:"]')
        page.locator('#syncSong').wait_for()
        click('#modal [data-do="goBack"]')
        page.locator('.sync-row').first.wait_for()
        click('#modal [data-do="close"]')
        # The shelf shows a page, the preview turns pages, details are editable there.
        act('library')
        until(lambda: page.locator('.thumb .system').count() >= 3)
        assert '合成 太郎' in page.inner_text('.collection')
        page.wait_for_timeout(200)
        shot('shelf')
        click('.album .thumb')
        page.locator('.preview-sheet .system').first.wait_for()
        assert page.locator('.preview-sheet [data-do]').count() == 0
        shot('preview')
        click('#modal [data-do^="metadata:"]')
        assert title() == '楽曲情報'
        click('#modal [data-do="goBack"]')
        page.locator('.preview-sheet').wait_for()
        click('#modal [data-do="close"]')
        # A sideways scan becomes an upright score when a request is started.
        ev("K.scan(90,'横向きの合成譜')")
        until(lambda: ev('K.song().title') == '横向きの合成譜')
        until(lambda: (ev('K.size()')[0] or 0) > 1)
        act('yui')
        until(lambda: ev('K.song().title') == '横向きの合成譜（縦向き）', 25)
        until(lambda: page.locator('#modal[open]').count())
        until(lambda: 0 < (ev('K.size()')[0] or 9) < 1)
        assert '横向きの合成譜' in ev('K.items()')
        shot('upright')
        click('#modal [data-do="close"]')
        act('upright')
        page.locator('.upright-page canvas').wait_for()
        click('#modal [data-do="close"]')
        # Songs are switched on one by one. Nothing is sent before that.
        act('syncList')
        page.locator('#access summary').click()
        page.fill('#email', 'fixture@example.invalid')
        page.fill('#password', 'synthetic')
        page.click('#login')
        page.locator('#logout').wait_for()
        page.locator('.sync-row').first.wait_for()
        assert not cloud.originals
        row = lambda name: page.locator('.sync-row').filter(has=page.locator('strong', has_text=name).filter(has_not_text='（') if '（' not in name else page.locator('strong', has_text=name))
        row('横向きの合成譜（縦向き）').locator('input').check()
        until(lambda: '取得済み・最新' in row('横向きの合成譜（縦向き）').inner_text())
        assert len(cloud.originals) == 1 and len(cloud.editions) == 1
        shot('sync')
        click('[data-filter="on"]')
        until(lambda: page.locator('.sync-row').count() == 1)
        click('#modal [data-do="close"]')
        # Another device: missing, previewed without saving, fetched, then up to date.
        other = client()
        click2, shot2, act2, until2 = tools(other)
        act2('syncList')
        other.locator('#access summary').click()
        other.fill('#email', 'fixture@example.invalid')
        other.fill('#password', 'synthetic')
        other.click('#login')
        other.locator('.sync-badge.missing').wait_for()
        assert '未取得' in other.inner_text('.sync-list')
        before = other.evaluate('K.items().length')
        other.locator('.sync-row', has=other.locator('.missing')).locator('.look').click()
        other.locator('.preview-page canvas').wait_for()
        assert other.evaluate('K.items().length') == before
        click2('#modal [data-do="goBack"]')
        other.locator('.sync-badge.missing').wait_for()
        shot2('sync-missing')
        click2('.sync-row .get')
        until2(lambda: other.evaluate('K.items().length') == before + 1)
        until2(lambda: not other.locator('.sync-badge.missing').count() and other.locator('.sync-badge.current').count())
        click2('#modal [data-do="cloud"]')
        other.locator('.version-heading.current').wait_for()
        assert '取得済み' in other.inner_text('#versions') and 'まだ取得していません' not in other.inner_text('#versions')
        shot2('cloud')
        click2('#modal [data-do="close"]')
        # An edit made on the first device is announced as an update on the second.
        act('metadata:' + ev("(async()=>{const {openLibrary,loadLibrary}=await import('/storage.mjs');const db=await openLibrary(),x=(await loadLibrary(db)).find(x=>x.title.includes('（縦向き）'));db.close();return x.id})()"))
        page.fill('[name="info-arranger"]', '合成 花子')
        click('#meta .prime')
        page.wait_for_timeout(300)
        act('syncList')
        until(lambda: '送信待ち' in row('横向きの合成譜（縦向き）').inner_text())
        row('横向きの合成譜（縦向き）').locator('.renew').click()
        until(lambda: len(cloud.editions) == 2 and '取得済み・最新' in row('横向きの合成譜（縦向き）').inner_text())
        act2('syncList')
        other.locator('.sync-badge.update').wait_for()
        other.locator('.sync-row', has=other.locator('.sync-badge.update')).locator('.renew').click()
        until2(lambda: other.locator('.sync-badge.current').count() == 1 and not other.locator('.sync-badge.update').count())
        assert not other.locator('.sync-row input:checked').count()
        # Turning it off stops sending and keeps both copies.
        row('横向きの合成譜（縦向き）').locator('input').uncheck()
        until(lambda: '同期しない' in row('横向きの合成譜（縦向き）').inner_text())
        assert len(cloud.editions) == 2
        click('#modal [data-do="close"]')
        # Claude Code reads an opened score and its proposal waits for the user.
        act('library')
        click('.album:has(b:text-is("木漏れ日のエチュード")) [data-do^="open:"]')
        page.locator('.hit').first.wait_for()
        act('claude')
        page.locator('#claudeShare').wait_for()
        assert 'claude mcp add' in page.locator('.claude-command').text_content()
        click('#claudeShare')
        page.locator('#claudeStop').wait_for()
        mcp = subprocess.Popen(['node', 'tools/mcp.mjs'], env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE)

        def tool(name, **arguments):
            mcp.stdin.write((json.dumps(dict(jsonrpc='2.0', id=1, method='tools/call', params=dict(name=name, arguments=arguments))) + '\n').encode())
            mcp.stdin.flush()
            reply = json.loads(mcp.stdout.readline())['result']
            assert not reply.get('isError'), reply
            return json.loads(reply['content'][0]['text'])
        song = tool('list_scores')[0]['song']
        first = tool('read_score', song=song, **{'from': 1, 'to': 1})['measures'][0]['notes'][0]
        tool('propose_edits', song=song, summary='原譜では1音目が高いラです。', edits=[dict(op='set_note', note=first['id'], pitch='A5')])
        mcp.stdin.close()
        click('#claudeRefresh')
        page.locator('.claude-card .take').wait_for()
        shot('claude')
        note = "(async()=>{const {openLibrary,loadLibrary}=await import('/storage.mjs');const db=await openLibrary(),x=(await loadLibrary(db)).find(x=>x.title==='木漏れ日のエチュード');db.close();return x.bars[0][0].p})()"
        old = ev(note)
        click('.claude-card .take')
        until(lambda: ev(note) == 40)
        ev("K.act('undo')")
        until(lambda: ev(note) == old)
        act('claude')
        page.locator('#claudeStop').click()
        until(lambda: not page.locator('#claudeStop').count())
        assert not list(pathlib.Path(home, 'Claude').glob('*'))
        assert not errors, errors
        b.close(); server.kill(); server.wait()
    return f'{w}x{h} shelf, preview, details, way back, sync list, download state, upright scan, Claude OK'


if __name__ == '__main__':
    import atexit
    atexit.register(lambda: [s.kill() for s in STARTED])
    failed = 0
    with ThreadPoolExecutor(3) as pool:
        for size, f in [(s, pool.submit(flows, *s, 15330 + i)) for i, s in enumerate([(1440, 900), (820, 1180), (390, 844)])]:
            try:
                print(f.result(), flush=True)
            except Exception as e:
                failed += 1
                import traceback
                where = [t for t in traceback.extract_tb(e.__traceback__) if 'test_library' in t.filename and t.name != 'until'][-1]
                print('FAIL', size, f'line {where.lineno}: {where.line}', type(e).__name__, str(e)[:700], flush=True)
    sys.exit(bool(failed))
