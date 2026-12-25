"""Exercise the generated offline app with the production-style HTML redirect."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


class Assets(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript"}
    legacy = False
    release = 1

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory="mobile", **kwargs)

    def do_GET(self):
        if self.legacy and self.path == "/sw.js":
            # Model the pre-fix worker: it saved the redirected index.html.
            script = b"""
              const name = "kanade-shell-" + self.registration.scope + "-legacy";
              self.oninstall = e => e.waitUntil(caches.open(name).then(c => c.add("index.html")));
              self.onactivate = e => e.waitUntil(self.clients.claim());
              self.onfetch = e => {
                if (e.request.url === self.registration.scope)
                  e.respondWith(caches.open(name).then(c => c.match("index.html")));
              };
            """
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(script)
            return
        if self.path == "/sw.js" and self.release != 1:
            from pathlib import Path
            script = Path("mobile/sw.js").read_text(encoding="utf8").replace("const cacheName=prefix+", "const cacheName=prefix+'next-'+").encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(script)
            return
        if urlsplit(self.path).path == "/index.html":
            self.send_response(307)
            self.send_header("Location", "/")
            self.end_headers()
            return
        super().do_GET()

    def log_message(self, *args):
        pass


def check(browser, url):
    context = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True)
    try:
        page = context.new_page()
        page.set_default_timeout(9500)
        page.goto(url)
        page.locator(".hit").first.wait_for()
        page.locator("#offlineStatus").filter(has_text="保存済み").wait_for(state="attached")
        assert page.locator('link[rel="apple-touch-icon"]').get_attribute("href") == "./kanade-180.png"
        assert page.locator('link[rel="icon"]').get_attribute("href") == "./kanade-32.png"
        manifest = context.request.get(url + "app.webmanifest").json()
        assert {icon["sizes"] for icon in manifest["icons"]} == {"192x192", "512x512"}
        for size in (32, 180, 192, 512):
            icon = context.request.get(f"{url}kanade-{size}.png")
            assert icon.ok and icon.headers["content-type"].startswith("image/png")
            assert icon.body()[16:24] == size.to_bytes(4, "big") * 2
        sheet = browser.new_page()
        sheet.set_content('<svg width="600" height="300"><path stroke="black" d="M20 70h550 M20 80h550 M20 90h550 M20 100h550 M20 110h550"/></svg>')
        pdf = sheet.pdf()
        sheet.close()
        page.locator('[data-do="library"]:visible').first.tap()
        page.locator('[data-do="import"]:visible').first.tap()
        with page.expect_file_chooser() as chooser:
            page.locator('#modal [data-do="pdf"]').tap()
        chooser.value.set_files(dict(name="Offline.pdf",buffer=pdf,mimeType="application/pdf"))
        page.locator(".original").wait_for()
        page.close()
        for offline in (False, True):
            context.set_offline(offline)
            page = context.new_page()
            page.set_default_timeout(9500)
            response = page.goto(url)
            assert response.ok and response.from_service_worker
            page.locator('[data-do="shelf:score"]').tap()
            page.locator(".album").filter(has_text="Offline").locator('[data-do^="open:"]').tap()
            page.locator(".song").filter(has_text="Offline").wait_for()
            page.locator(".original").first.wait_for()
            if offline:
                page.locator('[data-do="layout:reflow"]:visible').first.tap()
                page.locator('[data-do="view:edit"]:visible').first.tap()
                page.locator('[data-do="workspace:correct"]:visible').first.tap()
                page.locator('[data-do="select:1:1"]').first.tap()
                page.keyboard.press("+")
                page.locator('[data-do="play"]:visible').first.tap()
                page.locator(".play").filter(has_text="停止").wait_for()
                page.locator(".play").first.tap()
                page.reload()
                page.locator(".hit").first.wait_for()
                assert page.evaluate("""async()=>{
                  const {openLibrary,loadLibrary}=await import('/storage.mjs');
                  const db=await openLibrary();
                  return (await loadLibrary(db)).some(x=>x.title==='Offline'&&x.measures[1].events[1].a===1);
                }""")
                page.locator('[data-do="workspace:practice"]:visible').first.tap()
                page.locator('[data-do="study:0"]:visible').first.tap()
                page.tap('[data-study="2"]')
                assert not page.locator("#pcJournal").count()
                page.tap("#recordTake")
                page.locator(".record-bar strong").filter(has_text="録音中").wait_for()
                page.wait_for_timeout(600)
                page.locator(".record-bar button").first.tap()
                page.locator("audio").wait_for()
                page.reload()
                page.locator(".hit").first.wait_for()
                page.locator('[data-do="study:0"]:visible').first.tap()
                page.tap('[data-study="1"]')
                assert not page.locator("#pcJournal").count()
                assert "録音" in page.inner_text(".study-history")
                page.tap('[data-study="2"]')
                page.locator("audio").evaluate("x=>x.play()")
                print("Mobile offline recording, reload and playback OK")
            page.close()
            print("Mobile reopen", "offline" if offline else "online", "OK")
    finally:
        context.close()


def upgrade(browser, url):
    context = browser.new_context()
    try:
        Assets.legacy = True
        old = context.new_page()
        old.goto(url)
        old.locator("#offlineStatus").filter(has_text="保存済み").wait_for(state="attached")
        old.evaluate("localStorage.setItem('fixture', 'keep')")
        Assets.legacy = False
        retry = context.new_page()
        retry.goto(url + "?reopen=1")
        retry.evaluate("async () => (await navigator.serviceWorker.ready).update()")
        # A suspended tab should not keep the broken navigation handler active.
        retry.evaluate("""async () => {
          for (let i=0; i<100; i++) {
            if (!(await caches.keys()).some(name=>name.endsWith('-legacy'))) return;
            await new Promise(resolve=>setTimeout(resolve,100));
          }
          throw Error('legacy cache still active');
        }""")
        retry.goto(url)
        retry.locator('[data-do="shelf:score"]').wait_for()
        assert retry.evaluate("localStorage.getItem('fixture')") == "keep"
        print("Mobile upgrade with existing tab OK")
    finally:
        Assets.legacy = False
        context.close()



def apply_update(browser,url):
    ctx=browser.new_context(viewport=dict(width=390,height=844),has_touch=True)
    try:
        page=ctx.new_page()
        page.set_default_timeout(9000)
        page.on('dialog',lambda d:d.accept())
        page.goto(url)
        page.evaluate("async()=>{await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(r=>navigator.serviceWorker.addEventListener('controllerchange',r,{once:true}))}")
        page.evaluate("localStorage.setItem('fixture','keep')")
        page.locator('[data-do="preferences"]:visible').first.tap()
        page.locator('[data-do="pref:2"]').tap()
        second=ctx.new_page()
        second.goto(url)
        second.locator('[data-do="shelf:score"]').wait_for()
        Assets.release=2
        page.locator('.update-tools button').tap()
        go=page.get_by_text('更新して再読み込み',exact=True)
        go.tap()
        page.locator('.update-tools small').filter(has_text='別のタブ').wait_for()
        second.close()
        with page.expect_navigation():
            go.tap()
        page.locator(".hit").first.wait_for()
        assert page.evaluate("localStorage.getItem('fixture')")=='keep'
        assert page.evaluate("async()=> (await caches.keys()).some(k=>k.includes('next-'))")
        ctx.set_offline(True)
        page.reload()
        page.locator(".hit").first.wait_for()
        print('Explicit mobile upgrade, multiple tabs, offline restart OK')
    finally:
        Assets.release=1
        ctx.close()


def review(browser,url):
    for width,height in [(390,844),(820,1180),(1180,820),(1440,900)]:
        ctx=browser.new_context(viewport=dict(width=width,height=height),has_touch=True)
        try:
            page=ctx.new_page()
            page.set_default_timeout(6000)
            page.goto(url)
            page.locator(".hit").first.wait_for()
            page.evaluate("""async()=>{
              const {jobDialog}=await import('/job-ui.mjs');
              const {login}=await import('/sync.mjs');
              const {jobBase}=await import('/jobs.mjs');
              const {createScore}=await import('/document.mjs');
              const {study}=await import('/score.mjs');
              const {openLibrary,io,transferKey}=await import('/storage.mjs');
              const {draftKey}=await import('/editions.mjs');
              const db=await openLibrary();
              const x=createScore({title:'Synthetic',genre:'Test',part:'Vn',concert:'Test',bass:false,bars:study(false,true,3)});
              x.sourceId='s-test';x.sourceHash='f'.repeat(64);x.file={name:'fixture.png',size:10};
              const version={song:x.id,version:x.sourceId,hash:x.sourceHash,kind:'png'};
              await io(db,(s,f,t)=>{t.put({allowed:true},transferKey(version));t.put({grant:true},draftKey(version))});
              const spec={...version,id:'job-'+crypto.randomUUID(),op:'transcribe',targets:[],pages:'',revision:'r-test',base:await jobBase(x)};
              const modal=document.getElementById('modal');
              const attrs='<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef><measure-style><multiple-rest>2</multiple-rest></measure-style></attributes>';
              const rest='<note><rest measure="yes"/><duration>4</duration></note>';
              const start='<score-partwise><part id="P1"><measure number="1">'+attrs+rest+'</measure><measure number="2">'+rest+'</measure><measure number="3">';
              const end='</measure></part></score-partwise>';
              const note='<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration></note>';
              const img=document.createElement('canvas');img.width=200;img.height=90;
              img.getContext('2d').fillRect(0,0,100,8);
              await (await import('/paper.mjs')).openFile(await new Promise(resolve=>img.toBlob(resolve)));
              window.mode='bad';
              window.fetch=async path=>{
                if(path==='/api/config')return Response.json({apiKey:'fixture'});
                if(path.startsWith('https://identitytoolkit.'))return Response.json({idToken:'fixture'});
                if(path.startsWith('/api/joblist/'))return Response.json([{spec,state:'done',attempt:1}]);
                if(path.startsWith('/api/editions/'))return Response.json(mode==='stale'?[]:[{...version,head:true,id:spec.revision}]);
                if(path.startsWith('/api/jobresult/')&&(mode==='chord'||mode==='voice')){
                  const plain=attrs.replace(/<measure-style>.*<[/]measure-style>/,'');
                  const add=note.replace('<note>','<note><chord/>').replace('<step>C','<step>E');
                  const other=mode==='voice'?'<backup><duration>4</duration></backup>'+note.replace('</note>','<voice>2</voice></note>'):'';
                  const box={page:1,x:0,y:0,w:.8,h:.6};
                  return Response.json({xml:'<score-partwise><part id="P1"><measure number="1">'+plain+note+add+'</measure><measure number="2">'+note+add+other+'</measure><measure number="3">'+note+end,
                    report:[],holds:[],boxes:{0:box,1:box,2:box},assessment:{version:2,revision:'r0',mapped:true,uncertainFrom:null,
                    intervals:[[0,1,'checked'],[1,1,'checked'],[2,1,'checked']],reasons:[],findings:[]}});
                }
                if(path.startsWith('/api/jobresult/')&&mode==='v2')return Response.json({
                  xml:start+note+end,report:[],holds:[0,1,2],boxes:{},assessment:{version:2,revision:'r0',mapped:true,
                  uncertainFrom:1,intervals:[[0,2,'checked'],[2,1,'failed']],reasons:['休みを照合','原譜が判読不能'],
                  findings:[[0,0],[1,1]]}});
                if(path.startsWith('/api/jobresult/'))return Response.json({
                  xml:(mode==='rest'?start.replace('>2</multiple-rest>', '>3</multiple-rest>'):start)+note+(mode==='bad'?note:'')+end,report:['第1小節 長休符の小節数','第3小節 拍数を確認'],holds:[0,2],
                  boxes:{0:{page:1,x:0,y:0,w:.8,h:.6}}});
                throw Error('unexpected request');
              };
              await login('test@example.invalid','fixture');
              await jobDialog({x,index:0,source:true,db,originals:{list:()=>[version],current:async()=>{}},redraw(){},notice(){},
                dialog(title,body){modal.innerHTML=body;modal.showModal()},adopt(next){window.adopted=next;window.receipt=next.measures[0].recognition;modal.dataset.adopted=next.measures.length}});
            }""")
            show=page.get_by_text('結果を確認',exact=True)
            show.tap()
            page.locator('.job-result [role=status]').filter(has_text='そのままでは採用できません').wait_for()
            assert '2 小節休み' in page.inner_text('.long-rest')
            page.locator('.result-review canvas[width="320"]').wait_for()
            page.get_by_text('次の要確認',exact=True).tap()
            assert '第 3 小節' in page.inner_text('.result-review h4')
            assert 'ド4' in page.inner_text('.review-notes')
            page.get_by_text('原譜と見比べる',exact=True).tap()
            page.locator('.review-page canvas').wait_for()
            assert page.locator('#modal').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
            assert not page.get_by_text('全小節を採用',exact=True).count()
            page.on('dialog', lambda d:d.accept())
            page.get_by_text('下書きで開く',exact=True).tap()
            page.locator('.repair-grid .issue').first.wait_for()
            assert page.is_disabled('[data-repair="apply"]')
            page.locator('[data-repair="exit"]').tap()
            page.evaluate("window.mode='rest'")
            show.tap()
            page.get_by_text('下書きで開く',exact=True).tap()
            page.locator('.repair-grid button').first.wait_for()
            assert page.locator('.repair-grid button').count()==3
            assert page.locator('.repair-grid .issue').count()==2
            assert page.is_disabled('[data-repair="apply"]')
            assert page.locator('#modal').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
            page.locator('[data-repair="pick:0"]').tap()
            page.fill('.repair-count input','2')
            page.locator('[data-repair="count"]').tap()
            page.locator('[data-repair="apply"]:enabled').wait_for()
            page.locator('[data-repair="undo"]').tap()
            page.locator('[data-repair="apply"]:disabled').wait_for()
            page.locator('[data-repair="redo"]').tap()
            page.locator('[data-repair="apply"]:enabled').wait_for()
            page.locator('[data-repair="pick:2"]').tap()
            page.locator('[data-repair="step:1"]').tap()
            page.locator('.repair-panel strong').filter(has_text='レ4').wait_for()
            page.locator('[data-repair="play"]').tap()
            page.get_by_text('停止',exact=True).first.tap()
            page.locator('[data-repair="exit"]').tap()
            page.get_by_text('下書きで開く',exact=True).tap()
            page.locator('[data-repair="pick:0"]').tap()
            page.locator('.repair-count input').wait_for()
            assert page.input_value('.repair-count input')=='2'
            page.locator('[data-repair="pick:2"]').tap()
            page.locator('.repair-panel strong').filter(has_text='レ4').wait_for()
            page.evaluate("window.mode='stale'")
            page.locator('[data-repair="apply"]').tap()
            page.locator('.repair-message').filter(has_text='一致しません').wait_for()
            assert not page.locator('#modal[data-adopted]').count()
            page.evaluate("window.mode='rest'")
            page.locator('[data-repair="apply"]').tap()
            page.get_by_text('未確認を残して採用',exact=True).tap()
            page.locator('#modal[data-adopted="3"]').wait_for()
            assert page.evaluate("receipt.audit.unverified && receipt.audit.groups.length>0")
            page.evaluate("delete document.querySelector('#modal').dataset.adopted")
            page.locator('[data-repair="exit"]').tap()
            page.evaluate("window.mode='stale'")
            show.tap()
            page.locator('.job-result [role=status]').filter(has_text='一致しません').wait_for()
            assert page.locator('.result-review').count()==1
            assert not page.get_by_text('全小節を採用',exact=True).count()
            page.evaluate("window.mode='good'")
            show.tap()
            page.get_by_text('全小節を採用',exact=True).tap()
            page.locator('.coverage-confirm').filter(has_text='照合範囲は不明').wait_for()
            page.locator('.coverage-confirm button').first.tap()
            assert not page.locator('#modal[data-adopted]').count()
            page.get_by_text('全小節を採用',exact=True).tap()
            page.get_by_text('未確認を残して採用',exact=True).tap()
            page.locator('#modal[data-adopted="3"]').wait_for()
            assert page.evaluate("receipt.audit.unverified && receipt.audit.groups.length>0")
            page.evaluate("delete document.querySelector('#modal').dataset.adopted; window.mode='v2'")
            show.tap()
            page.locator('.result-review summary').filter(has_text='比較成立 1 / 2').wait_for()
            assert '3 小節 ・ 1 音' in page.inner_text('.result-review strong')
            assert '第 3 小節' in page.inner_text('.result-review h4')
            page.get_by_text('全小節を採用',exact=True).tap()
            page.locator('.coverage-confirm').filter(has_text='第 1〜2 小節').wait_for()
            page.evaluate("window.mode='good'")
            page.get_by_text('未確認を残して採用',exact=True).tap()
            page.locator('#jobMessage').filter(has_text='一致しません').wait_for()
            assert not page.locator('#modal[data-adopted]').count()
            page.evaluate("window.mode='v2'")
            show.tap()
            page.locator('.result-review summary').filter(has_text='比較成立 1 / 2').wait_for()
            assert '3 小節 ・ 1 音' in page.inner_text('.result-review strong')
            page.get_by_text('全小節を採用',exact=True).tap()
            page.get_by_text('未確認を残して採用',exact=True).tap()
            page.locator('#modal[data-adopted="3"]').wait_for()
            assert page.evaluate("receipt.audit.groups.some(g=>g.reason==='休みを照合'&&g.ids.length===2)")
            # A chord kept in full needs neither a warning nor consent.
            page.evaluate("delete document.querySelector('#modal').dataset.adopted; window.mode='chord'")
            show.tap()
            page.locator('.result-review summary').filter(has_text='比較成立 3 / 3').wait_for()
            assert '要確認' not in page.inner_text('.result-review')
            assert '省略される可能性' not in page.inner_text('.job-result')
            page.get_by_text('全小節を採用',exact=True).tap()
            page.locator('#modal[data-adopted="3"]').wait_for()
            assert not page.locator('.coverage-confirm').count()
            assert page.evaluate("!receipt.audit.unverified && adopted.measures[0].events[0].chord.length===1")
            # A voice left in the original is still reported for its own bar.
            page.evaluate("delete document.querySelector('#modal').dataset.adopted; window.mode='voice'")
            show.tap()
            page.get_by_text('全小節を採用',exact=True).tap()
            text=page.locator('.coverage-confirm').inner_text()
            assert '第 2 小節' in text and '声部 2' in text and '第 1' not in text
            page.locator('.coverage-confirm button').first.tap()
            print(width,'remote result, source, rhythm mismatch, stale, legacy, v2, chord and second voice adoption OK')
        finally:
            ctx.close()

if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), Assets) as server, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True, args=[
            "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            url = f"http://127.0.0.1:{server.server_port}/"
            check(browser, url)
            upgrade(browser, url)
            apply_update(browser, url)
            review(browser, url)
        finally:
            server.shutdown()
            browser.close()
