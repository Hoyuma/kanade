"""Local browser / Worker / PC exercise with a generated score, no production sign-in."""
from pathlib import Path
from xml.etree import ElementTree
import os
import json
import subprocess
import tempfile

from playwright.sync_api import sync_playwright
from test_k02 import URL, attach, client, cloud, errors, library, login, tap


def capture(p, title):
    if os.environ.get("KANADE_EDIT_SCREENS"):
        p.evaluate("document.fonts.ready")
        p.screenshot(path="docs/design/K03-"+title+".png")


def status(p, label):
    try:
        p.locator("#editStatus").filter(has_text=label).wait_for()
    except Exception:
        print(p.inner_text("#modal"))
        raise


def sync(p, label):
    p.click("#editSync")
    status(p, label)


def read(p):
    return p.evaluate("""async()=>{
        const {openLibrary,loadLibrary}=await import('/storage.mjs');
        const db=await openLibrary(),x=(await loadLibrary(db)).find(x=>x.title==='夜の合奏');
        db.close();return [x.concert,x.measures[0].events[0].d,x.measures[0].events[0].a,x.measures[0].id];
    }""")


def receive(p):
    library(p)
    tap(p, "cloud")
    login(p)
    p.locator("#versions button").filter(has_text="夜の合奏").wait_for()
    capture(p, "shelf")
    p.locator("#versions button").filter(has_text="夜の合奏").click()
    p.locator(".original").first.wait_for()


def revise(p, duration):
    tap(p, "layout:reflow")
    tap(p, "view:edit")
    tap(p, "workspace:correct")
    tap(p, "select:0:0")
    p.keyboard.press("4" if duration == 1 else "6")
    assert read(p)[1] == duration


def linked_sources(browser, pdf, folder):
    pc = client(browser,False,1440,900)
    phone = client(browser,True,390,844)
    for page in [pc,phone]:
        page.on("dialog",lambda d:d.accept())
    library(pc)
    tap(pc,"new")
    xml = pc.evaluate("""async()=>{const {xml,study}=await import('/score.mjs');
       return xml({title:'Dual',part:'vn',bars:study(),bass:false})}""").encode()
    pc.set_input_files("input[name=xml]",dict(name="dual.musicxml",mimeType="application/xml",buffer=xml))
    pc.click("#meta .prime")
    pc.locator(".song").filter(has_text="Dual").wait_for()
    tap(pc,"sync")
    # The initial voice selection was checkpointed and is still cached in
    # this browser. Corrupt the PC export only, preserving the other copy.
    def editions():
        return {p.parent for p in Path(folder,"Editions").glob("e-*/edition.json")
                if json.loads(p.read_text("utf8"))["score"] and json.loads(p.read_text("utf8"))["score"]["title"]=="Dual"}
    original, = editions()
    broken = original/"edited.musicxml"
    broken.write_text("corrupt",encoding="utf8")
    with pc.expect_response("**/vault/edition") as saved:
        pc.click("#editSave")
    assert saved.value.ok
    pc.locator("#editSave:enabled").wait_for()
    new, = editions()-{original}
    assert broken.read_text("utf8")=="corrupt"
    assert ElementTree.parse(new/"edited.musicxml").getroot().tag=="score-partwise"
    pc.click("#editSave")
    pc.locator("#editSave:enabled").wait_for()
    assert len(editions())==2
    print("N4: damaged cached generation retained, fresh save and dedup OK")
    tap(pc,"close")

    def open_band(page):
        tap(page,"commands")
        page.fill("#query","パート譜")
        page.locator("#results [data-do=parts]").first.tap()
        page.get_by_role("button",name="合奏・大譜表を開く").tap()
        page.locator("#partSource [name=pitch]").wait_for()

    def band(page,op):
        page.locator("[data-ensemble="+op+"]").tap()

    open_band(pc)
    pitch = "#partSource [name=pitch]"
    before = pc.input_value(pitch)
    after = "34" if before!="34" else "35"
    pc.select_option(pitch, after)
    band(pc,"change")
    pc.locator("#partSource [name=status]").filter(has_text="端末に保存済み").wait_for()
    band(pc,"attach")
    pc.locator("[data-ensemble=local]").wait_for()
    tap(pc,"close")
    tap(pc,"sync")
    login(pc)
    pc.click("#send0")
    pc.locator("#send0").filter(has_text="再送").wait_for()
    sync(pc,"PC 保存済み")
    tap(pc,"close")
    library(phone)
    tap(phone,"cloud")
    login(phone)
    phone.locator("#versions button").filter(has_text="Dual").click()
    phone.locator(".song").filter(has_text="Dual").wait_for()
    open_band(phone)
    assert phone.input_value(pitch)==after
    phone.context.set_offline(True)
    band(phone,"undo")
    phone.locator("#partSource [name=status]").filter(has_text="編集版を端末に保存済み").wait_for()
    assert phone.input_value(pitch)==before
    tap(phone,"close")
    phone.context.set_offline(False)
    tap(pc,"more")
    with pc.expect_file_chooser() as picker:
        tap(pc,"file")
    picker.value.set_files(dict(name="dual.pdf",mimeType="application/pdf",buffer=pdf))
    pc.locator("#top:not([inert]) .song").wait_for()
    tap(pc,"sync")
    pc.click("#send1")
    pc.locator("#send1").filter(has_text="再送").wait_for()
    sync(pc,"PC 保存済み")
    tap(pc,"close")
    tap(phone,"workspace:ink")
    tap(phone,"mode:text")
    tap(phone,"select:1:1")
    phone.fill("#memo","Old branch")
    tap(phone,"memo")
    tap(phone,"sync")
    sync(phone,"競合")
    tap(phone,"close")
    # Even requesting the XML row on the PC must mirror the late annotation.
    for page,kind in [(pc,"musicxml"),(phone,"pdf")]:
        library(page)
        tap(page,"cloud")
        row=page.locator("#versions button").filter(has_text="Dual").filter(has_text=kind)
        if page==pc:
            row.filter(has_text="編集 競合・PC 未反映").wait_for()
        row.click()
        page.locator(".state").filter(has_text="編集の競合").wait_for()
    assert any("Old branch" in f.read_text("utf8") for f in Path(folder,"Editions").rglob("edition.json"))
    tap(pc,"sync")
    pc.click("#editHistory")
    rows=pc.locator("#historyRows section")
    rows.first.wait_for()
    assert rows.count()==3, rows.all_inner_texts()
    rows.first.filter(has_text="MUSICXML").get_by_text("差分・復元").click()
    pc.get_by_text("合奏譜の履歴が異なります", exact=False).first.wait_for()
    pc.get_by_text("この版を採用").click()
    pc.locator("#modal").wait_for(state="hidden")
    pc.locator(".song").filter(has_text="Dual").wait_for()
    tap(phone,"sync")
    sync(phone,"PC 保存済み")
    tap(phone,"close")
    for page in [pc,phone]:
        assert page.evaluate("""async()=>{
            const {openLibrary,loadLibrary}=await import('/storage.mjs');
            const db=await openLibrary(),x=(await loadLibrary(db)).find(x=>x.title==='Dual');
            db.close();return !!x.sourceId&&x.notes.some(n=>n.text==='Old branch')&&x.ensemble?.draft.undo.length===0&&x.ensemble.draft.redo.length===1;
        }""")
    for page in [pc,phone]:
        open_band(page)
        assert page.input_value(pitch)==before
        assert page.locator("[data-ensemble=redo]").is_enabled()
        tap(page,"close")
    print("T10: PC ensemble, offline phone undo, PDF and XML conflict, chosen redo retained on both clients")
    # Exercise autosave through the actual timer callback, without waiting
    # a minute. The notice and rescue option must survive reopening the dialog.
    pc.route("**/vault/edition",lambda r:r.fulfill(status=507))
    pc.evaluate("""async()=>{
        const {openLibrary,loadLibrary,transfers}=await import('/storage.mjs');
        const {journal}=await import('/editions.mjs');
        const db=await openLibrary(),m=(await transfers(db)).find(m=>m.title==='Dual'&&m.kind==='pdf');
        const x=(await loadLibrary(db)).find(x=>x.id===m.song);
        let run;
        const timeout=window.setTimeout;
        window.setTimeout=(fn,n,...args)=>n===60000?(run=fn,0):timeout(fn,n,...args);
        try{
          let done;
          const finished=new Promise(resolve=>done=resolve);
          const j=journal(()=>db,done);
          j.remember(x);await j.write(m,x);run();
          await finished;
          if(!(await j.state(m)).backupFailed)throw Error('missing backup status');
        }finally{window.setTimeout=timeout;db.close()}
    }""")
    pc.unroute("**/vault/edition")
    pc.reload()
    pc.locator(".song").filter(has_text="Dual").wait_for()
    pc.locator(".state").filter(has_text="バックアップ失敗").wait_for()
    tap(pc,"sync")
    status(pc,"バックアップ失敗")
    if os.environ.get("KANADE_RESCUE_SCREEN"):
        pc.locator("#emergency").scroll_into_view_if_needed()
        pc.screenshot(path="docs/design/K03-rescue.png")
    with pc.expect_response("**/vault/rescue") as rescued:
        pc.click("#emergency")
    assert rescued.value.ok
    pc.click("#editSave")
    pc.locator("#editSave:enabled").wait_for()
    assert not pc.locator("#emergency").count()
    tap(pc,"close")
    # Open just the local snapshot in a fresh browser. It must retain the
    # actual source revision and never inherit the other browser's grant.
    other=client(browser,False,1440,900)
    library(other)
    assert other.evaluate("""async()=>{
        const {openLibrary,io}=await import('/storage.mjs');
        const {journal,localHistory}=await import('/editions.mjs');
        const {localList}=await import('/sync.mjs');
        const {readRecord}=await import('/document.mjs');
        const db=await openLibrary(),m=(await localList()).versions.find(m=>m.title==='Dual'&&m.kind==='pdf');
        const rows=await localHistory({version:m.version}),last=rows.at(-1);
        const e=await localHistory({id:last.id}),x=readRecord(e.score);
        await io(db,s=>s.put(e.score,m.song));
        const j=journal(()=>db);j.remember(x);
        await j.receive(m,x,true,true);
        const d=await j.state(m);
        db.close();return last.local&&d.base===rows.find(r=>r.head).id&&d.dirty&&!d.grant;
    }""")
    other.close()
    print("M5: autosave backup failure, rescue, retry and PC-only sync ancestor OK")
    # Simulate a missing parent after the outbound snapshot was queued.
    tap(phone,"workspace:correct")
    tap(phone,"select:0:0")
    phone.keyboard.press("ArrowUp")
    phone.route(cloud+"api/publish/*",lambda r:r.fulfill(status=425))
    tap(phone,"sync")
    phone.click("#editSync")
    phone.locator("#receiptMsg").filter(has_text="原本の受付").wait_for()
    assert not phone.locator("#rescue").count()
    phone.unroute(cloud+"api/publish/*")
    phone.route(cloud+"api/publish/*",lambda r:r.fulfill(status=409))
    phone.click("#editSync")
    phone.locator("#rescue").wait_for()
    with phone.expect_download() as saved:
        phone.click("#rescue")
    assert saved.value.suggested_filename.endswith(".kanade")
    phone.locator("#rescue").wait_for(state="hidden")
    assert phone.evaluate("""async()=>{
       const {openLibrary,transfers,io}=await import('/storage.mjs');
       const {draftKey}=await import('/editions.mjs');
       const db=await openLibrary(),m=(await transfers(db)).find(m=>m.kind==='pdf');
       const d=await io(db,(s,f,t)=>t.get(draftKey(m)));
       db.close();return !d.pending&&!d.grant&&d.dirty&&d.archivedSerial===d.serial;
    }""")
    pc.close()
    phone.close()
    print("M3: export of rejected edition before clearing the blocked queue OK")
    print("C1: XML → PDF parent, late XML memo, PC mirror, both heads and resolution OK")


def exercise(browser, folder):
    phone = client(browser, True, 390, 844)
    phone.on("dialog", lambda d: d.accept())
    sheet = browser.new_page()
    sheet.set_content('<svg width="600" height="300"><path stroke="black" d="M20 70h550 M20 80h550 M20 90h550 M20 100h550 M20 110h550"/></svg>')
    pdf = sheet.pdf()
    sheet.close()
    phone.context.set_offline(True)
    attach(phone, "夜の合奏.pdf", pdf)
    tap(phone, "more")
    phone.locator('#modal [data-do="meta"]').click()
    phone.fill('[name="concert"]', "冬の演奏会")
    phone.click("#meta .prime")
    # Saving goes back to the menu it was opened from.
    phone.locator("#modal.song-tools").wait_for()
    tap(phone, "close")
    phone.context.set_offline(False)
    tap(phone, "sync")
    login(phone)
    phone.click("#send0")
    phone.locator("#send0").filter(has_text="再送").wait_for()

    def lost(route):
        result = route.fetch()
        assert result.ok, result.status
        route.abort()

    phone.route(cloud+"api/publish/*", lost)
    phone.click("#editSync")
    phone.locator("#receiptMsg").filter(has_text="再試行").wait_for()
    phone.unroute(cloud+"api/publish/*")
    phone.reload()
    phone.locator(".original").first.wait_for()
    tap(phone, "sync")
    login(phone)
    status(phone, "送信待ち")
    sync(phone, "クラウド受付済み")
    capture(phone, "phone")
    tap(phone, "close")
    tablet = client(browser, True, 820, 1180)
    library(tablet)
    tap(tablet,"cloud")
    login(tablet)
    tablet.locator("#concerts button").filter(has_text="冬の演奏会").click()
    tablet.locator("#versions button").filter(has_text="端末に保存済み").wait_for()
    assert read(tablet) == read(phone)
    # A failed transaction and another tab with stale state cannot clobber the
    # last saved draft. Both journal instances use the same real IndexedDB.
    tablet.evaluate("""async()=>{
        const {openLibrary,loadLibrary,transfers}=await import('/storage.mjs');
        const {journal}=await import('/editions.mjs');
        const db=await openLibrary(),[m]=await transfers(db);
        const open=async()=> (await loadLibrary(db)).find(x=>x.id===m.song);
        const x=await open(),y=await open(),a=journal(()=>db),b=journal(()=>db);
        a.remember(x);b.remember(y);
        x.concert='Local edit';await a.write(m,x);
        const prior=await a.state(m);
        const put=IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put=function(...args){
          const request=put.apply(this,args);
          if(this.name==='scores')request.onsuccess=()=>this.transaction.abort();
          return request;
        };
        x.concert='Uncommitted';
        try{await a.write(m,x);throw Error('should abort')}catch(e){if(e.message==='should abort')throw e}
        finally{IDBObjectStore.prototype.put=put}
        y.concert='Stale';
        try{await b.write(m,y);throw Error('stale tab')}catch(e){if(!e.message.includes('別タブ'))throw e}
        if((await open()).concert!=='Local edit'||(await a.state(m)).serial!==prior.serial)throw Error('lost draft');
        x.concert='First retry';
        const pending=a.write(m,x);
        x.concert='Newer edit';
        await Promise.all([pending,a.write(m,x)]);
        if((await open()).concert!=='Newer edit'||a.failures.size)throw Error('retry lost');
        db.close();
    }""")
    tablet.close()
    print("S04: offline PDF and edit, lost receipt, replay, second browser OK")
    server = subprocess.Popen(["node", "tools/serve.mjs"], stdout=subprocess.PIPE,
                              env=dict(os.environ, KANADE_VAULT=folder))
    try:
        assert server.stdout.readline().decode().strip().startswith(URL.rstrip("/"))
        pc = client(browser, False, 1440, 900)
        pc.on("dialog", lambda d: d.accept())
        receive(pc)
        assert read(pc) == read(phone)
        base = Path(folder)/"Editions"
        assert len(list(base.glob("e-*/edition.json"))) == 1
        assert ElementTree.parse(next(base.glob("e-*/edited.musicxml"))).getroot().tag == "score-partwise"
        assert next(Path(folder).rglob("original.pdf")).read_bytes() == pdf
        # An externally edited export must neither block sync nor be lost.
        edited = next(base.glob("e-*/edited.musicxml"))
        expected = edited.read_bytes()
        edited.write_bytes(b"external score")
        copy = Path(folder,"Backup",edited.parent.name,"edition.json")
        intact = copy.read_bytes()
        copy.write_bytes(b"invalid")
        revise(pc, 4)
        tap(pc, "sync")
        pc.click("#editSync")
        pc.locator("#receiptMsg").filter(has_text="PC の編集版が破損").wait_for()
        if os.environ.get("KANADE_RECOVERY_SCREEN"):
            pc.locator("#receiptMsg").scroll_into_view_if_needed()
            pc.screenshot(path="docs/design/K03-recovery.png")
        assert edited.read_bytes()==b"external score"
        copy.write_bytes(intact)
        sync(pc, "PC 保存済み")
        assert edited.read_bytes()==expected
        assert next(edited.parent.glob("external-*-edited.musicxml")).read_bytes()==b"external score"
        print("N15: failed verification protected the external edit, retry archived it and repaired sync")
        # Submitting a job against the visible, older edition must not replace
        # the score behind the open dialog or invalidate the current selection.
        prior=read(phone)
        phone.evaluate("""async()=>{
            const {openLibrary,loadLibrary,transfers}=await import('/storage.mjs');
            const {journal}=await import('/editions.mjs');
            const db=await openLibrary(),[m]=await transfers(db);
            const x=(await loadLibrary(db)).find(x=>x.id===m.song);
            try{
                await journal(()=>db).synchronize(m,x,{forJob:true});
                throw Error('accepted obsolete score');
            }catch(e){if(!e.message.includes('同期先に別の編集'))throw e}
            finally{db.close()}
        }""")
        assert read(phone)==prior
        revise(phone, 1)
        tap(phone, "sync")
        phone.click("#editSync")
        status(phone, "競合")
        phone.click("#editHistory")
        phone.locator("#historyRows section").first.wait_for()
        assert phone.locator("#historyRows section").count() == 3
        phone.locator("#historyRows section").first.get_by_text("差分・復元").click()
        phone.get_by_text("この版を採用").wait_for()
        capture(phone,"conflict")
        phone.get_by_text("この版を採用").click()
        phone.locator("#modal").wait_for(state="hidden")
        pc.click("#editSync")
        pc.locator('#editSync:enabled').wait_for()
        assert read(pc) == read(phone)
        print("S05/S06: verified generation, divergent durations, resolution, convergence OK")
        pc.click("#editHistory")
        pc.get_by_text("同期先で編集を削除").click()
        pc.locator("#modal").wait_for(state="hidden")
        tap(phone, "workspace:correct")
        tap(phone, "select:0:0")
        phone.keyboard.press("5")
        assert read(phone)[1] == 2
        tap(phone, "sync")
        sync(phone, "競合")
        phone.click("#editHistory")
        phone.locator("#historyRows section").filter(has_text="削除記録").wait_for()
        phone.locator("#historyRows section").first.get_by_text("差分・復元").click()
        phone.get_by_text("この版を採用").click()
        phone.locator("#modal").wait_for(state="hidden")
        tap(pc, "sync")
        pc.click("#editSync")
        pc.locator('#editSync:enabled').wait_for()
        assert read(pc) == read(phone)
        pc.click("#pcHistory")
        pc.locator("#historyRows section").first.get_by_text("差分・復元").click()
        pc.get_by_text("端末に復元").wait_for()
        capture(pc, "backup")
        pc.get_by_text("端末に復元").click()
        pc.locator("#modal").wait_for(state="hidden")
        assert read(pc) == read(phone)
        assert not errors, errors
        print("S07/S08: deletion vs pending edit, restore from independent PC copy OK")
        pc.locator(".hit").first.wait_for()
        linked_sources(browser,pdf,folder)
        # Switch only the disposable PC relay to a second, entirely empty DO + R2.
        tap(pc, "sync")
        pc.click("#pcHistory")
        rebuild = pc.get_by_text("PC 保存版で同期先を再構築")
        rebuild.wait_for()
        before = pc.evaluate("""async()=>{const {cloud}=await import('/sync.mjs');
            const m=(await (await cloud('list')).json()).find(m=>m.title==='夜の合奏');
            return (await (await cloud('editions/'+m.version)).json()).map(e=>e.checksum)}""")
        server.terminate()
        server.wait()
        server = subprocess.Popen(["node","tools/serve.mjs"],stdout=subprocess.PIPE,
                                  env=dict(os.environ,KANADE_VAULT=folder,KANADE_CLOUD=os.environ["TEST_REBUILD"]))
        assert server.stdout.readline().decode().strip().startswith(URL.rstrip("/"))
        assert pc.evaluate("async()=> (await (await (await import('/sync.mjs')).cloud('list')).json()).length") == 0
        rebuild.click()
        pc.locator("#modal").wait_for(state="hidden")
        after = pc.evaluate("""async()=>{const {cloud}=await import('/sync.mjs');
            const [m]=await (await cloud('list')).json();
            return (await (await cloud('editions/'+m.version)).json()).map(e=>e.checksum)}""")
        assert sorted(before) == sorted(after) and len(before)>=6
        print("S08: rebuilt an empty DO + R2, identical edition checksums, private backups excluded")
        phone.close()
        pc.close()
    finally:
        server.terminate()
        server.wait()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        exercise(browser, folder)
        browser.close()
