"""AI proofreading from the chat to the accepted score, in the real app.
A synthetic scan, planted faults, the real MCP server and an isolated vault.
Run after npm run build. KANADE_SHOTS keeps pictures of the screens."""
import json, os, pathlib, queue, subprocess, sys, tempfile, threading, time
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright

SHOTS = os.environ.get('KANADE_SHOTS')
ROOT = pathlib.Path(__file__).resolve().parent.parent
HOOK = """
window.K={
 act:key=>{pending={op:key,trail:[]};act(key).catch(fail)},
 bars:()=>c.measures.map(m=>m.events.map(n=>(n.r?'r':n.p+(n.a?'/'+n.a:''))+':'+n.d).join(' ')),
 frames:()=>c.measures.map(m=>m.regions.map(r=>[r.page,Math.round(r.x*1000),Math.round(r.w*1000)]).join()),
 marks:()=>c.notes.map(a=>({text:a.text,at:c.measures.findIndex(m=>m.id===a.measureId)})),
 undo:()=>act('undo'),
 audit:()=>edit(()=>{c.measures[0].detachedAudit={source:'synthetic',revision:'r1',base:'0'.repeat(64),summary:'x',global:[],groups:[{reason:'原譜との比較は未完了です',ids:c.measures.map(m=>m.id)}],seen:[],unverified:true}},false),
 checks:()=>pendingChecks(c).length,
 slurs:()=>JSON.stringify(c.measures.map(m=>m.events.map(n=>n.slurs??n.slur??0))),
 jam:()=>{const real=edit;edit=()=>{editFault=Error('合成の失敗')};return ()=>edit=real},
 async build(){
  const f=await import('./ai-fixture.mjs'),{pdfDocument}=await import('./annotated-pdf.mjs'),t=f.truth(),img=f.drawPage(t);
  const cv=document.createElement('canvas');cv.width=img.w;cv.height=img.h;const x=cv.getContext('2d'),d=x.createImageData(img.w,img.h);
  for(let i=0;i<img.gray.length;i++){d.data[i*4]=d.data[i*4+1]=d.data[i*4+2]=img.gray[i];d.data[i*4+3]=255}
  x.putImageData(d,0,0);
  const pdf=pdfDocument();pdf.page(cv.width,cv.height,await new Promise(r=>cv.toBlob(r,'image/jpeg',.95)));
  await attach(0,true,false,new File([pdf.finish()],'合成校訂曲.pdf',{type:'application/pdf'}));
  const bad=f.faulty();
  edit(()=>{c.measures=bad.measures;c.notes=[{id:'a-memo',measureId:c.measures[5].id,layer:'source',color:0,bpm:80,text:'ここから強く',u:.75,v:1}]},false);
  window.truth=t.measures.map(m=>m.events.map(n=>(n.r?'r':n.p+(n.a?'/'+n.a:''))+':'+n.d).join(' '));
  window.spell=t.measures.map(m=>m.events.map(n=>n.r?{rest:true,value:'quarter'}:{pitch:'CDEFGAB'[n.p%7]+Math.floor(n.p/7),value:({1:'eighth',2:'quarter',4:'half',8:'whole'})[n.d]}));
 }
};
"""


class Mcp:
    def __init__(self, env):
        self.p = subprocess.Popen(['node', 'tools/mcp.mjs'], env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, cwd=ROOT)
        self.lines, self.n = queue.Queue(), 0
        threading.Thread(target=lambda: [self.lines.put(x) for x in self.p.stdout], daemon=True).start()
        self.ask('initialize', protocolVersion='2025-06-18', capabilities={}, clientInfo=dict(name='claude-code', version='1'))

    def send(self, method, **params):
        self.n += 1
        self.p.stdin.write((json.dumps(dict(jsonrpc='2.0', id=self.n, method=method, params=params)) + '\n').encode())
        self.p.stdin.flush()

    def ask(self, method, **params):
        self.send(method, **params)
        return json.loads(self.lines.get(timeout=30))['result']

    def tool(self, name, **args):
        r = self.ask('tools/call', name=name, arguments=args)
        assert not r.get('isError'), r
        t = r['content'][0]['text']
        return json.loads(t) if t[0] in '[{' else t


def flows(w, h, port):
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as home, sync_playwright() as p:
        user = pathlib.Path(home, 'user')
        (user / '.codex').mkdir(parents=True)
        (user / '.claude.json').write_text('{"numStartups":1}', encoding='utf8')
        (user / '.codex/config.toml').write_text('model = "m"\n', encoding='utf8')
        env = {**os.environ, 'KANADE_TEST_PORT': str(port), 'KANADE_VAULT': str(pathlib.Path(home, 'vault')), 'KANADE_DIST': 'dist',
               'USERPROFILE': str(user), 'HOME': str(user), 'CODEX_HOME': str(user / '.codex')}
        for name in ('KANADE_BACKUP', 'KANADE_CLOUD', 'KANADE_DESKTOP', 'CLAUDE_CONFIG_DIR'):
            env.pop(name, None)
        server = subprocess.Popen(['node', 'tools/serve.mjs'], env=env, stdout=subprocess.PIPE, cwd=ROOT)
        mcp = None
        try:
            origin = server.stdout.readline().decode().strip() + '/'
            b = p.chromium.launch(channel='msedge', headless=True)
            page = b.new_context(viewport=dict(width=w, height=h), service_workers='block').new_page()
            page.set_default_timeout(12000)
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('dialog', lambda d: d.accept())

            def route(r):
                url = r.request.url
                if url == origin + 'main.mjs':
                    return r.fulfill(content_type='text/javascript', body=(ROOT / 'dist/main.mjs').read_text(encoding='utf8') + HOOK)
                if url == origin + 'ai-fixture.mjs':
                    return r.fulfill(content_type='text/javascript', body=(ROOT / 'tests/ai-fixture.mjs').read_text(encoding='utf8').replace('../app/', './'))
                return r.continue_() if url.startswith((origin, 'blob:', 'data:')) else r.abort()

            page.route('**/*', route)
            page.goto(origin)
            page.locator('.hit').first.wait_for()
            ev = page.evaluate
            shot = lambda name: SHOTS and page.screenshot(path=f'{SHOTS}/{name}-{w}.png')
            act = lambda op: ev('op=>K.act(op)', op)

            def until(test, seconds=15):
                end = time.time() + seconds
                while time.time() < end:
                    if test():
                        return
                    page.wait_for_timeout(60)
                raise AssertionError('timeout; ' + ' '.join(page.inner_text('body').split())[-500:])

            ev('K.build()')
            until(lambda: len(ev('K.bars()')) == 15)
            bad, truth, spell = ev('K.bars()'), ev('truth'), ev('spell')
            # Setup: one button for each app, everything else in the files stays.
            act('ai')
            page.locator('[data-app="codex"]').click()
            until(lambda: 'Codex に追加しました' in page.inner_text('#aiSetup'))
            page.locator('[data-app="claude"]').click()
            until(lambda: not page.locator('[data-app]').count())
            assert '[mcp_servers.kanade]' in (user / '.codex/config.toml').read_text(encoding='utf8')
            assert set(json.loads((user / '.claude.json').read_text(encoding='utf8'))) == {'numStartups', 'mcpServers'}
            page.locator('.ai-setup').scroll_into_view_if_needed()
            shot('ai-setup')
            page.locator('#modal [data-do="close"]').click()
            # The chat asks by title. The user sees who asks and opens this score only.
            mcp = Mcp(env)
            mcp.send('tools/call', name='open_score', arguments=dict(title='校訂曲'))
            page.locator('#aiAsk button').wait_for()
            assert 'Claude Code' in page.inner_text('#aiAsk')
            shot('ai-banner')
            page.locator('#aiAsk button').click()
            page.locator('#aiRequest').wait_for()
            assert '合成校訂曲' in page.locator('#aiRequest select option:checked').inner_text()
            shot('ai-request')
            page.locator('#aiRequest button.prime').click()
            until(lambda: not page.locator('#aiRequest').count(), 25)
            reply = json.loads(mcp.lines.get(timeout=20))['result']
            assert reply['content'][0]['text'][0] == '{', reply
            opened = json.loads(reply['content'][0]['text'])
            song = opened['song']
            assert opened['pages'] == [1] and len(mcp.tool('list_scores')) == 1
            until(lambda: not page.locator('#aiAsk:visible').count())
            seen = mcp.ask('tools/call', name='see_page', arguments=dict(song=song, page=1))
            hints = [bool(r['hints']) for r in json.loads(seen['content'][0]['text'])['rows']]
            assert hints == [False, True, True, True], hints
            for row in ('p1r1', 'p1r2', 'p1r3', 'p1r4'):
                mcp.tool('see_row', song=song, row=row)
            mcp.tool('mark_checked', song=song, stage='bars', rows=['p1r1'], unsure=[dict(measure=3, note='小節線がかすれている')])
            at = lambda n: mcp.tool('read_score', song=song, **{'from': n, 'to': n})['measures'][0]
            put = lambda why, *edits: mcp.tool('propose_edits', song=song, summary=why, edits=list(edits))
            put('原譜では枠の中央に小節線があり、2小節に分かれる', dict(op='split_measure', measure=at(6)['measure'], at=499, first=spell[5], second=spell[6]))
            put('符幹を小節線と読んでいる。次と合わせて1小節', dict(op='merge_measures', measure=at(10)['measure'], notes=spell[9]))
            put('段の右端の小節に枠がない', dict(op='insert_measures', after=at(15)['measure'], frames=[dict(x=709, w=210)], notes=[spell[15]]))
            second = at(2)
            k = next(k for k, n in enumerate(bad[1].split()) if n != truth[1].split()[k])
            put('原譜の音は1つ下', dict(op='set_note', note=second['notes'][k]['id'], pitch=spell[1][k]['pitch']))
            seventh = at(7)
            put('原譜の頭に f がある', dict(op='set_note', note=seventh['notes'][0]['id'], dynamic='f'))
            assert ev('K.bars()') == bad
            act('ai')
            until(lambda: page.locator('.ai-row').count() == 4)
            assert '小節線がかすれている' in page.inner_text('.ai-unsure')
            until(lambda: page.locator('.ai-source canvas').count() and ev("document.querySelector('.ai-source canvas').width") > 300)
            page.locator('.ai-tools').scroll_into_view_if_needed()
            page.wait_for_timeout(300)
            shot('ai-review')
            page.locator('.ai-row').nth(1).scroll_into_view_if_needed()
            page.wait_for_timeout(300)
            shot('ai-row')
            assert page.locator('.ai-row').nth(1).locator('.ai-source path').count() >= 7
            # Choosing only the sign brings along the split it was written on.
            page.locator('[data-kind="signs"]').click()
            until(lambda: page.locator('.ai-row').count() == 1)
            page.locator('#aiTake').click()
            until(lambda: page.locator('#aiUndo').count())
            assert '2 件を採用' in page.inner_text('.ai-done')
            assert len(ev('K.bars()')) == 16 and ev('K.marks()')[0]['at'] == 6
            page.locator('#aiUndo').click()
            until(lambda: ev('K.bars()') == bad)
            until(lambda: '確認待ちに戻しました' in page.inner_text('#aiPane'))
            assert ev('K.marks()')[0]['at'] == 5
            # One system, then everything at once, and one undo for that.
            page.locator('[data-kind="all"]').click()
            until(lambda: page.locator('.ai-row').count() == 4)
            page.locator('.ai-row').nth(0).locator('.take').click()
            until(lambda: page.locator('.ai-row').count() == 3)
            page.locator('#aiTake').click()
            until(lambda: 'の提案はありません' in page.inner_text('.ai-list'))
            assert ev('K.bars()') == truth
            assert mcp.tool('review_status', song=song)['proposals'] == dict(waiting=0, accepted=5, declined=0)
            page.locator('#modal [data-do="close"]').first.click()
            ev('K.undo()')
            until(lambda: len(ev('K.bars()')) == 15)
            ev('K.undo()')
            until(lambda: ev('K.bars()') == bad)
            # An edit made by hand reaches the AI without opening the score again.
            until(lambda: mcp.tool('review_status', song=song)['totalMeasures'] == 15, 30)
            # A slur taken off and put back elsewhere by two proposals, accepted at once.
            notes = next(x for x in ([n['id'] for n in at(k)['notes'] if not n.get('rest')] for k in range(1, 16)) if len(x) > 2)
            put('スラー', dict(op='slur', **{'from': notes[0], 'to': notes[1]}))
            act('ai')
            page.locator('#aiTake').click()
            until(lambda: 'の提案はありません' in page.inner_text('.ai-list'))
            page.locator('#modal [data-do="close"]').first.click()
            one = ev('K.slurs()')
            put('いったん外す', dict(op='slur', remove=True, **{'from': notes[0], 'to': notes[1]}))
            put('付け直す', dict(op='slur', **{'from': notes[0], 'to': notes[2]}))
            act('ai')
            until(lambda: '2 件を採用' in page.inner_text('#aiTake'))
            # A refusal says why, beside the button that was pressed.
            ev('()=>{window.unjam=K.jam()}')
            page.locator('#aiTake').click()
            until(lambda: '合成の失敗' in page.inner_text('.ai-fault'))
            assert page.locator('.ai-fault').is_visible() and ev('K.slurs()') == one
            shot('ai-fault')
            ev('()=>{window.unjam()}')
            page.locator('#aiTake').click()
            until(lambda: 'の提案はありません' in page.inner_text('.ai-list'))
            assert ev('K.slurs()') != one
            page.locator('#aiUndo').click()
            until(lambda: ev('K.slurs()') == one)
            page.locator('#aiSkip').click()
            until(lambda: 'の提案はありません' in page.inner_text('.ai-list'))
            page.locator('#modal [data-do="close"]').first.click()
            # What the AI compared leaves the list of checks in one go.
            ev('K.audit()')
            total = ev('K.checks()')
            for row in ('p1r1', 'p1r2', 'p1r3', 'p1r4'):
                for part in ('all', 'left', 'right'):
                    mcp.tool('see_row', song=song, row=row, part=part)
            for stage in ('bars', 'meter', 'notes', 'signs'):
                mcp.tool('mark_checked', song=song, stage=stage, rows=['p1r1', 'p1r2', 'p1r3', 'p1r4'], unsure=[dict(measure=3, note='かすれている')] if stage == 'notes' else [])
            act('ai')
            page.locator('#aiSettle').click()
            until(lambda: '確認済みにしました' in page.inner_text('.ai-done'))
            assert total == 15 and ev('K.checks()') == 1, (total, ev('K.checks()'))
            shot('ai-settled')
            page.locator('#modal [data-do="close"]').first.click()
            ev('K.undo()')
            until(lambda: ev('K.checks()') == total)
            act('ai')
            page.locator('#aiSettle').scroll_into_view_if_needed()
            shot('ai-settle')
            page.locator('#aiPane summary', has_text='この楽譜を開く').click()
            page.locator('#aiStop').click()
            until(lambda: not page.locator('#aiStop').count())
            assert not list(pathlib.Path(home, 'vault/AI/songs').glob('*'))
            assert not errors, errors
            b.close()
        finally:
            for child in (mcp and mcp.p, server):
                if child:
                    child.kill()
                    child.wait()
    return f'{w}x{h} setup, request, review, accept with foundations, undo, close OK'


if __name__ == '__main__':
    sizes = [(1440, 900), (1024, 768), (768, 1024)]
    with ThreadPoolExecutor(3) as pool:
        for line in pool.map(lambda x: flows(*x[1], 5391 + x[0]), enumerate(sizes)):
            print(line)
