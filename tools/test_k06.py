"""Invoked with --jobs by test_cloud.mjs. Isolated browser, synthetic login and Yui venv."""
import json
import mimetypes
import os
from pathlib import Path
import subprocess
import tempfile
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from test_k01 import URL

CLOUD = os.environ["KANADE_CLOUD"] + "/"
DIST = Path(os.environ["KANADE_DIST"])
os.environ.pop("KANADE_RUNTIME", None)
assert os.environ["KANADE_TEST_PORT"] != '5178' and Path(os.environ["KANADE_PYTHON"]).is_file()
errors = []
renewals = []


def page(context, mobile=False):
    p = context.new_page()
    p.set_default_timeout(8000)
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("dialog", lambda d: d.accept())
    secret = os.environ["TEST_MOBILE" if mobile else "TEST_PC"]
    p.add_init_script("localStorage.setItem('kanade-device'," + json.dumps(secret) + ")")

    def intercept(route):
        url = route.request.url
        if url.startswith("https://identitytoolkit.googleapis.com/"):
            return route.fulfill(json={"idToken":os.environ["TEST_JWT"],"expiresIn":"30","refreshToken":"fixture"},
                                 headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"content-type"})
        if url.startswith("https://securetoken.googleapis.com/"):
            assert "refresh_token=fixture" in route.request.post_data
            renewals.append(mobile)
            return route.fulfill(json={"id_token":os.environ["TEST_JWT"],"expires_in":"3600","refresh_token":"rotated"},
                                 headers={"Access-Control-Allow-Origin":"*"})
        if mobile and url.startswith(CLOUD) and not url.startswith(CLOUD+"api/"):
            file = DIST / (urlsplit(url).path[1:] or "index.html")
            mime = "text/javascript" if file.suffix == ".mjs" else mimetypes.guess_type(file)[0]
            return route.fulfill(path=file, content_type=mime) if file.is_file() else route.abort()
        if url.startswith(CLOUD if mobile else URL):
            return route.continue_()
        return route.abort()

    p.route("**/*", intercept)
    p.goto(CLOUD if mobile else URL)
    p.locator(".song").wait_for()
    return p


def click(p, op):
    if op in ('sync','cloud'):
        p.locator('#top [data-do="preferences"]').tap()
        p.locator('#modal [data-do="syncList"]').tap()
        if op=='sync':
            p.locator('.sync-row.current [data-do^="sync:"]').tap()
            p.locator('#syncSong').wait_for()
            return
    scope = p.locator('#modal[open]')
    (scope if op in ('sync','cloud') or scope.count() else p).locator('[data-do="'+op+'"]:visible').first.tap()


def login(p):
    p.locator(".transport").wait_for()
    click(p,"sync")
    p.locator("#access summary").click()
    p.fill("#email","fixture@example.invalid")
    p.fill("#password","fixture")
    p.click("#login")
    p.locator("#logout").wait_for()


def capture(p, label):
    if os.environ.get('KANADE_JOB_SCREENS'):
        p.evaluate("document.fonts.ready")
        p.wait_for_timeout(350)
        p.screenshot(path="docs/design/K06-"+label+".png")


def score(p):
    click(p,"recent")
    click(p,"library")
    click(p,"new")
    xml = p.evaluate("""async()=>{const {study,xml}=await import('/score.mjs');
        return xml({title:'Spring',part:'vn',bass:false,bars:study()})}""")
    p.set_input_files("input[name=xml]",dict(name="Synthetic.musicxml",mimeType="application/xml",buffer=xml.encode()))
    p.click("#meta .prime")
    p.locator(".song").filter(has_text="Spring").wait_for()


def drafts(p,mobile):
    # Two simultaneous editors and queued input after a conflict.
    assert p.evaluate("""async()=>{
      const {openLibrary}=await import('/storage.mjs'),{draftsFor}=await import('/job-drafts.mjs');
      const db=await openLibrary(),song={id:crypto.randomUUID()};
      const a=await draftsFor(db,song),b=await draftsFor(db,song);
      a.state.context='saved';await a.save();
      const res=await Promise.allSettled([b.save(),b.save()]);
      res.push(...await Promise.allSettled([b.save()]));
      const {state}=await draftsFor(db,song);db.close();
      return res.every(r=>r.status==='rejected')&&state.context==='saved';
    }""")
    for index,request in enumerate(["2音目はソ","1音目はファ♯"]):
        click(p,"select:"+str(index)+":0")
        if not p.locator(".draft-editor").count():
            click(p,"family:13")
        p.locator(".draft-editor .draft-add").tap()
        p.fill(".draft-editor textarea",request)
    if mobile:
        p.locator(".draft-editor .draft-send").tap()
        scope=p.locator("#modal")
    else:
        scope=p.locator(".inspector")
        if not scope.locator("[data-side=requests]:visible").count():
            click(p,"sidebar")
        scope.locator("[data-side=requests]").tap()
        scope.locator(".draft-item").first.tap()
        p.locator(".focus").filter(has_text="第1小節").wait_for()
        p.locator(".draft-editor textarea").wait_for()
        assert p.input_value(".draft-editor textarea")=="2音目はソ"
        capture(p,"drafts")
    scope.locator(".draft-send").tap()
    cards=p.locator(".batch-layout .draft-card")
    cards.nth(1).wait_for()
    cards.first.get_by_text("臨時記号",exact=True).tap()
    cards.first.locator("textarea").fill("2音目はソ♯")
    p.fill("#context","1〜2 小節の音を確認してください。")
    assert p.evaluate("modal.scrollWidth===modal.clientWidth")
    if not mobile:
        capture(p,"batch")
    click(p,"close")
    if mobile:
        p.locator(".draft-editor .draft-send").tap()
    scope.locator(".draft-send").tap()
    cards.nth(1).wait_for()
    assert cards.first.locator("textarea").input_value()=="2音目はソ♯"
    assert p.input_value("#context").startswith("1〜2")
    cards.first.locator(".draft-remove").tap()
    p.fill("#context","")
    click(p,"close")
    if not mobile:
        p.locator(".inspector [data-side=reviews]").tap()
    click(p,"select:1:0")


def submit(p, mobile):
    click(p,"workspace:correct")
    drafts(p,mobile)
    click(p,"yui")
    p.fill("#targetText","1音目はファ♯")
    p.click("#addTarget")
    p.locator("#drafts button").wait_for()
    capture(p,"SP" if mobile else "PC")
    if mobile:
        p.context.set_offline(True)
        p.click("#sendBatch")
        p.locator("#pendingJobs button").first.wait_for()
        click(p,"close")
        click(p,"select:0:0")
        click(p,"semi:1")
        p.context.set_offline(False)
        p.reload()
        login(p)
        click(p,"close")
        click(p,"more")
        click(p,"yui")
        p.locator("#pendingJobs button").first.click()
    else:
        click(p,"close")
        p.locator(".inspector [data-side=requests]").tap()
        p.locator(".inspector .draft-send").tap()
        p.locator(".batch-layout #sendBatch").tap()
    try:
        p.locator("#jobList section").first.wait_for()
    except Exception:
        print(p.locator("#jobMessage").inner_text())
        raise


def decisions(p):
    p.get_by_text("結果を確認",exact=True).click(timeout=18000)
    try:
        p.get_by_text("確認リストに追加",exact=True).click()
        p.locator('#modal[open]').wait_for(state='hidden')
    except Exception:
        print(p.locator("#jobMessage").inner_text())
        raise
    capture(p,"review")
    if p.viewport_size["width"]<=680:
        # Phones decide in the compare window, not in the narrow strip.
        click(p,"checkup")
        p.locator('[data-check="accept"]').click()
        click(p,"close")
        click(p,"select:1:0")
        assert 'ファ♯4' in p.inner_text(".focus")
        click(p,"undo")
        click(p,"redo")
    else:
        # The card over the score holds the proposal and its answers.
        p.get_by_role("button",name="提案どおりに直す").click()
        p.locator(".focus").filter(has_text='ファ♯4').wait_for()
        click(p,"undo")
        p.get_by_role("button",name="提案どおりに直す").wait_for()
        click(p,"redo")
    assert 'ファ♯4' in p.inner_text(".focus")
    click(p,"hear")
    click(p,"loop")
    click(p,"semi:1")
    assert '1〜3' in p.inner_text('.transport')
    click(p,"play")
    click(p,"play")
    p.reload()
    click(p,"workspace:correct")
    click(p,'select:1:0')  # The submitted target was the second measure.
    p.locator('.palette').filter(has_text='採用済み').first.wait_for()
    practice(p)


def sync_mark(p):
    """Move the cloud head while a request waits, without changing its music."""
    click(p,"workspace:ink")
    click(p,"mode:text")
    click(p,"select:0:0")
    p.fill("#memo","Practice")
    click(p,"memo")
    click(p,"sync")
    with p.expect_response(lambda r:"/api/publish/" in r.url and r.status==200):
        p.click("#editSync")
    p.locator("#editSync:enabled").wait_for()
    click(p,"close")


def practice(p):
    click(p,"practicePlan")
    form=p.locator("#practicePlan")
    for name,value in (("first","2"),("last","2"),("bpm","180"),("target","192"),("step","4")):
        form.locator("[name="+name+"]").fill(value)
    p.click("#faster")
    form.locator("[name=lead]").check()
    form.locator("[name=loop]").uncheck()
    form.locator(".prime").click()
    assert "184" in p.inner_text("#tempo")
    click(p,"play")
    click(p,"play")
    click(p,"play")
    p.locator('.transport [data-do="practicePlan"]').filter(has_text="1 回").wait_for()
    p.reload()
    click(p,"workspace:practice")
    assert "2〜2" in p.inner_text(".transport")
    assert "184" in p.inner_text("#tempo")
    click(p,"practicePlan")
    assert "1 回" in p.inner_text("#plans")
    assert form.locator("[name=lead]").is_checked()
    with p.expect_download() as download:
        p.click("#practiceCsv")
    assert '"2","2","184","192","4","1"' in download.value.path().read_text("utf8")
    click(p,"close")
    if p.viewport_size["width"]>1000:
        size=p.viewport_size
        for w,h in ((820,1180),(1180,820)):
            p.set_viewport_size({"width":w,"height":h})
            click(p,"more")
            click(p,"practicePlan")
            assert p.evaluate("document.documentElement.scrollWidth<=window.innerWidth")
            if w==820:
                capture(p,"practice")
            p.locator("#plans button").first.tap()
            assert "1 回" in p.inner_text(".transport")
        p.set_viewport_size(size)


def original(p):
    """Render eight synthetic measures. Do not use a file from the user's archive."""
    program = """
import sys,tempfile
from test_jobs import synthetic_pdf
from pathlib import Path
import pypdfium2 as pdf
with tempfile.TemporaryDirectory() as home:
    with pdf.PdfDocument(synthetic_pdf(Path(home))) as doc:
        doc[0].render(scale=3).to_pil().convert("RGB").save(sys.stdout.buffer, format="PNG")
"""
    png = subprocess.check_output([os.environ["KANADE_PYTHON"], "-c", program], cwd="tools")
    click(p,"recent")
    click(p,"library")
    click(p,"import")
    with p.expect_file_chooser() as chooser:
        click(p,"pdf")
    chooser.value.set_files(dict(name="Study.png",buffer=png,mimeType="image/png"))
    p.locator(".original").wait_for()
    click(p,"more")
    click(p,"yui")
    p.click("#sendScore")
    p.get_by_text("結果を確認",exact=True).click(timeout=90000)
    try:
        p.get_by_text("全小節を採用",exact=True).click()
        p.locator('#modal:not([open]),.coverage-confirm[open]').first.wait_for(state='attached')
        if p.locator('.coverage-confirm[open]').count():
            p.get_by_text('未確認を残して採用',exact=True).click()
        p.locator('#modal[open]').wait_for(state='hidden')
    except Exception:
        print(p.locator("#jobMessage").inner_text())
        raise
    click(p,"magnify")
    p.wait_for_function("document.getElementById('zoomBar')?.width>300")
    click(p,"close")
    p.locator(".draft-frame canvas").first.wait_for()
    click(p,"useFrame")
    click(p,"undo")
    p.locator(".draft-frame canvas").first.wait_for()
    click(p,"undo")
    click(p,"redo")
    p.locator(".inspector").filter(has_text="候補枠").wait_for()
    print("Image to Yui XML, proposed regions, magnifier, undo and redo OK")


def send_pdf(p):
    program = """
import sys,tempfile
from test_jobs import synthetic_pdf
from pathlib import Path
with tempfile.TemporaryDirectory() as home:
    sys.stdout.buffer.write(synthetic_pdf(Path(home)))
"""
    pdf = subprocess.check_output([os.environ["KANADE_PYTHON"], "-c", program], cwd="tools")
    click(p,"recent")
    click(p,"library")
    click(p,"import")
    with p.expect_file_chooser() as chooser:
        click(p,"pdf")
    chooser.value.set_files(dict(name="Morning.pdf",buffer=pdf,mimeType="application/pdf"))
    p.locator(".original").wait_for()
    click(p,"sync")
    p.click("#send0")
    p.locator("#send0").filter(has_text="再送").wait_for()
    p.click("#editSync")
    p.locator("#editStop").wait_for()
    click(p,"close")
    click(p,"more")
    click(p,"yui")
    p.click("#sendScore")
    p.locator("#jobList").filter(has_text="PC 待ち").wait_for()
    p.close()


def shared_corrections(p, pc):
    # Local Worker with real R2 result and independent PC / mobile credentials.
    p.get_by_text("下書きで開く", exact=True).click()
    panel = p.locator(".repair")
    panel.locator(".repair-transfer summary").click()
    action = lambda key: panel.locator(f'[data-repair="{key}"]').click()
    msg = panel.locator(".repair-message")
    p.context.set_offline(True)
    action("step:1")
    msg.filter(has_text="この端末").wait_for()
    p.context.set_offline(False)
    with p.expect_response(lambda r: "/api/jobdraftput/" in r.url) as upload:
        action("share")
    assert upload.value.status == 200, msg.inner_text()
    job = upload.value.url.split("/")[-1]
    rev = upload.value.json()["rev"]
    payload = upload.value.request.post_data_json
    assert list(payload["draft"]) == ["format", "position", "history"]
    assert payload["draft"]["history"][0][2:] == ["step", 1]
    other = pc.evaluate("""async ([job,rev,body])=>{
      const {jobApi}=await import('/job-client.mjs');
      const {draft,...meta}=body;
      const read=async (op,data)=>jobApi(true,op,{...meta,...data},job);
      const previous=await read('draftget',{rev});
      if(JSON.stringify(previous.draft)!==JSON.stringify(draft))throw Error('wrong content');
      for(const data of [{attempt:0},{base:'0'.repeat(64)},{resultHash:'f'.repeat(64)},{reader:0},
         {draft:{...draft,history:[[0,0,'apply',0]]}}]){
        let rejected=false;
        try{await read('draftput',{draft,...data})}catch{rejected=true}
        if(!rejected)throw Error('stale or unsafe revision');
      }
      const duplicate=await read('draftput',{draft});
      if(duplicate.rev!==rev)throw Error('retry');
      draft.history[0][3]=-1;
      return (await read('draftput',{draft})).rev;
    }""", [job, rev, payload])
    assert other != rev
    action("list")
    buttons = panel.locator(".repair-revisions button")
    buttons.nth(1).wait_for()
    assert buttons.count() == 2
    panel.get_by_text("共有版 "+other[:10], exact=True).click()
    msg.filter(has_text="読み込みました").wait_for()
    get_state = """async ()=>{const {openLibrary,io}=await import('/storage.mjs');
      const db=await openLibrary();
      try{return (await io(db,(s,f,t)=>t.getAll(IDBKeyRange.bound(['recognition-draft'],['recognition-draft',[]]))))
        .map(row=>row.history.map(edit=>edit[3]))}finally{db.close()}}"""
    assert sorted(p.evaluate(get_state)) == [[-1], [1]]
    action("local")
    panel.locator(".repair-revisions button").filter(has_text="退避版").first.click()
    p.wait_for_function("async ()=> (await ("+get_state+")()).length===3")
    assert sorted(p.evaluate(get_state)) == [[-1], [1], [1]]
    action("undo")
    panel.locator('[data-repair="redo"]:enabled').wait_for()
    action("exit")
    p.get_by_text("下書きで開く", exact=True).click()
    panel.locator('[data-repair="redo"]:enabled').wait_for()
    action("redo")
    panel.locator('[data-repair="undo"]:enabled').wait_for()
    action("undo")
    panel.locator('[data-repair="redo"]:enabled').wait_for()
    action("exit")
    print("T10 offline correction, PC competing revision, stale refusal, retry, mobile restore and redo OK", flush=True)


def round_trip(pc,mobile,home):
    p = page(mobile,True)
    login(p)
    click(p,"close")
    click(p,"more")
    click(p,"yui")
    p.get_by_text("結果を確認",exact=True).click()
    shared_corrections(p, pc)
    try:
        p.get_by_text("全小節を採用",exact=True).click()
        p.locator('#modal:not([open]),.coverage-confirm[open]').first.wait_for(state='attached')
        if p.locator('.coverage-confirm[open]').count():
            p.get_by_text('未確認を残して採用',exact=True).click()
        p.locator('#modal[open]').wait_for(state='hidden')
    except Exception:
        print(p.locator("#jobMessage").inner_text())
        raise
    click(p,"magnify")
    p.wait_for_function("document.getElementById('zoomBar')?.width>300")
    click(p,"close")
    # Reopen the local fixture without access to the sync API.
    p.context.set_offline(True)
    p.reload()
    p.locator(".transport").wait_for()
    click(p,"more")
    click(p,"yui")
    with p.expect_download() as original:
        p.get_by_text("採用した認識原文を保存",exact=True).click()
    contents=original.value.path().read_text("utf8")
    assert "<score-partwise" in contents and "<source>" not in contents and "kanade-task-" not in contents
    click(p,"close")
    click(p,"workspace:correct")
    click(p,"layout:reflow")
    click(p,"view:edit")
    click(p,"select:0:0")
    click(p,"hear")
    click(p,"loop")
    click(p,"semi:1")
    click(p,"play")
    click(p,"play")
    click(p,"workspace:ink")
    click(p,"mode:pen")
    box=p.locator('[data-do="select:0:0"]').first.bounding_box()
    x=box["x"]+box["width"]*.5
    y=box["y"]+box["height"]*.5
    p.mouse.move(x,y)
    p.mouse.down()
    p.mouse.move(x+30,y+5,steps=6)
    p.mouse.up()
    p.locator(".marks path").first.wait_for()
    p.context.set_offline(False)
    login(p)
    try:
        with p.expect_response(lambda r:"/api/publish/" in r.url and r.status==200,timeout=30000):
            p.click("#editSync")
        p.locator("#editSync:enabled").wait_for()
    except Exception:
        print(p.locator("#editStatus").inner_text(),p.locator("#notice").inner_text(),errors)
        raise
    click(p,"close")
    click(pc,"close")
    click(pc,"recent")
    click(pc,"library")
    click(pc,"cloud")
    sent=[]
    def missing_archive(route):
        data=route.request.post_data_json
        if any(m.get("recognition") for m in (data["revision"]["score"] or {}).get("measures",[])):
            sent.append(data.get("recognized"))
            if len(sent)==1:
                return route.fulfill(status=424,json={})
        return route.continue_()
    pc.route("**/vault/edition",missing_archive)
    pc.locator("#versions button").filter(has_text="Morning").filter(has_text="取得").click()
    pc.locator(".song").filter(has_text="Morning").wait_for()
    pc.unroute("**/vault/edition",missing_archive)
    assert sent[:2]==[None,contents]
    click(pc,"workspace:correct")
    click(pc,"layout:reflow")
    click(pc,"view:edit")
    pc.locator(".inspector").filter(has_text="候補枠").wait_for()
    score = next(s for s in (json.loads(path.read_text("utf8"))["score"] for path in Path(home,"Editions").rglob("edition.json"))
                 if s and s["title"]=="Morning" and s["measures"][0]["candidates"])
    assert "<pitch>" in score["musicxml"]
    assert score["measures"][0]["recognition"]["remote"]
    assert score["notes"][0]["points"] and score["measures"][0]["events"][0]["manual"]
    for folder in ("Editions","Backup"):
        assert any(path.read_text("utf8")==contents for path in Path(home,folder).rglob("recognized.musicxml")), folder
    click(pc,"more")
    click(pc,"yui")
    with pc.expect_response(lambda r:r.url.endswith("/vault/recognition") and r.status==200):
        with pc.expect_download() as recovered:
            pc.get_by_text("採用した認識原文を保存",exact=True).click()
    assert recovered.value.path().read_text("utf8")==contents
    click(pc,"close")
    # Rescue can recover the adopted XML from this PC browser without
    # accessing the network when the normal job and archive are missing.
    sent.clear()
    pc.route("**/vault/rescue",missing_archive)
    await_rescue = pc.evaluate("""async()=>{
       const {openLibrary,loadLibrary,transfers}=await import('/storage.mjs');
       const {edition}=await import('/edition.mjs');
       const {rescuePC}=await import('/editions.mjs');
       const db=await openLibrary(),x=(await loadLibrary(db)).find(x=>x.title==='Morning');
       const m=(await transfers(db)).find(m=>m.version===x.sourceId);
       db.close();return (await rescuePC(edition(m,x))).local;
    }""")
    pc.unroute("**/vault/rescue",missing_archive)
    assert await_rescue and sent==[None,contents]
    assert next(Path(home,"Rescue","Backup").rglob("recognized.musicxml")).read_text("utf8")==contents
    print("Mobile PDF → PC OMR → mobile approval, offline edits and ink → PC MusicXML with",len(score["measures"]),"measures and region candidates")


def exercise(browser):
    mobile = browser.new_context(viewport={"width":390,"height":844},has_touch=True)
    phone = page(mobile, True)
    score(phone)
    login(phone)
    phone.click("#send0")
    phone.locator("#send0").filter(has_text="再送").wait_for()
    phone.click("#editSync")
    phone.locator("#editStop").wait_for()
    click(phone,"close")
    submit(phone,True)
    assert "PC 待ち" in phone.inner_text("#jobList")
    click(phone,"close")
    sync_mark(phone)
    if os.environ.get("KANADE_JOB_OMR"):
        send_pdf(phone)
    else:
        phone.close()
    with tempfile.TemporaryDirectory(prefix="kanade-k06-") as home:
        server = subprocess.Popen(["node","tools/serve.mjs"], stdout=subprocess.PIPE, env=dict(os.environ,KANADE_VAULT=home))
        try:
            assert server.stdout.readline().decode().strip().startswith(URL.rstrip("/"))
            pc = page(browser.new_context(viewport={"width":1440,"height":900},has_touch=True))
            requests=[]
            pc.on("request", lambda r:requests.append(r.url) if "/api/" in r.url else None)
            score(pc)
            submit(pc,False)
            decisions(pc)
            assert not requests
            login(pc)
            click(pc,"close")
            click(pc,"more")
            click(pc,"yui")
            with pc.expect_response(lambda r:"/api/jobsubmit/" in r.url or "/vault/jobsubmit" in r.url, timeout=15000):
                pc.click("#listenJobs")
            expected=3 if os.environ.get("KANADE_JOB_OMR") else 2
            for _ in range(expected-1):
                with pc.expect_response(lambda r:"/api/jobdone/" in r.url and r.status == 200, timeout=90000):
                    pass
            assert len(list(Path(home).rglob("result.musicxml")))==expected
            assert not list(Path(home).rglob("*.png"))
            if os.environ.get("KANADE_JOB_OMR"):
                pc.click("#listenJobs")
                round_trip(pc,mobile,home)
            phone = page(mobile,True)
            login(phone)
            click(phone,"close")
            if os.environ.get("KANADE_JOB_OMR"):
                click(phone,"recent")
                phone.locator(".mini button:first-child").filter(has_text="Spring").click()
            click(phone,"more")
            click(phone,"yui")
            decisions(phone)
            if os.environ.get("KANADE_JOB_OMR"):
                original(pc)
            print("K06 + K07: local and remote real pitch corrections, offline queue, closed phone, PC recovery, review, undo and playback OK")
            assert not errors, errors
            assert True in renewals and False in renewals
        finally:
            server.terminate()
            server.wait()


if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge",headless=True)
        exercise(browser)
        browser.close()
