"""S09 on synthetic originals. Run via node tools/test_cloud.mjs --reader."""
import os
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from test_k02 import URL, client, attach, errors, library, login, tap
from test_k04 import synthetic_pdf


def revisions(page):
    return page.evaluate("""async()=>{
      const {openLibrary,loadLibrary}=await import('/storage.mjs');
      const db=await openLibrary();
      const data=(await loadLibrary(db)).filter(s=>s.title.startsWith('S09'));
      db.close();
      return data.map(s=>({id:s.id,source:s.sourceId,hash:s.sourceHash,
        marks:s.notes.map(a=>[a.sourceId,a.page,a.id])})).sort((a,b)=>a.id.localeCompare(b.id));
    }""")


def publish(pc, first=False):
    tap(pc,"sync")
    if first:
        login(pc)
    pc.click("#send0")
    pc.locator("#send0").filter(has_text="再送").wait_for()
    pc.click("#editSync")
    pc.locator("#editSync:enabled").wait_for()
    pc.locator("#editStatus").filter(has_text="PC 保存済み").wait_for()
    tap(pc,"close")


def receive(phone, first=False):
    library(phone)
    tap(phone,"cloud")
    if first:
        login(phone)
    phone.locator("#versions button").filter(has_text="S09" if first else "別版").click()
    phone.locator(".original").first.wait_for()


def exercise(browser, folder):
    pc=client(browser,False,1440,900)
    phone=client(browser,True,390,844)
    for p in [pc,phone]:
        p.on("dialog",lambda d:d.accept())
    old,new=synthetic_pdf("Spring"),synthetic_pdf("Autumn")
    attach(pc,"S09.pdf",old)
    publish(pc,True)
    receive(phone,True)
    before=revisions(phone)
    assert len(before)==1 and before==revisions(pc)
    phone.context.set_offline(True)
    tap(phone,"workspace:ink")
    tap(phone,"mode:pen")
    phone.locator(".page-ink.draw").wait_for()
    rect=phone.locator(".page-ink").bounding_box()
    x,y=rect["x"]+100,rect["y"]+150
    phone.mouse.move(x,y)
    phone.mouse.down()
    phone.mouse.move(x+50,y+12,steps=6)
    phone.mouse.up()
    phone.locator(".page-ink path").wait_for()
    edited=revisions(phone)
    assert len(edited[0]["marks"])==1 and edited[0]["marks"][0][:2]==[before[0]["source"],1]
    tap(pc,"more")
    with pc.expect_file_chooser() as fc:
        tap(pc,"replaceSource")
    fc.value.set_files(dict(name="S09.pdf",mimeType="application/pdf",buffer=new))
    pc.locator(".song").filter(has_text="別版").wait_for()
    publish(pc)
    phone.context.set_offline(False)
    tap(phone,"sync")
    phone.click("#editSync")
    phone.locator("#editSync:enabled").wait_for()
    phone.locator("#editStatus").filter(has_text="クラウド受付済み").wait_for()
    tap(phone,"close")
    receive(phone)
    assert phone.locator(".page-ink path").count()==0
    tap(pc,"library")
    tap(pc,"recent")
    pc.locator(".mini button:first-child").filter(has_text="S09").filter(has_not_text="別版").tap()
    pc.locator("#top .song strong").filter(has_text="S09").wait_for(); pc.locator(".original").first.wait_for()
    tap(pc,"sync")
    pc.click("#editSync")
    pc.locator("#editSync:enabled").wait_for()
    tap(pc,"close")
    pc.locator(".page-ink path").wait_for()
    current=revisions(pc)
    assert current==revisions(phone) and len(current)==2 and edited[0] in current
    other=next(item for item in current if item!=edited[0])
    assert not other["marks"] and other["source"]!=edited[0]["source"] and other["hash"]!=edited[0]["hash"]
    assert {old,new}=={f.read_bytes() for f in Path(folder).rglob("original.pdf")}
    assert not errors,errors
    pc.close()
    phone.close()
    print("S09: offline phone ink reaches old PC edition only, both original files verified")


if __name__=="__main__":
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
        server=subprocess.Popen(["node","tools/serve.mjs"],stdout=subprocess.PIPE,env=dict(os.environ,KANADE_VAULT=folder,KANADE_BACKUP=""))
        try:
            assert server.stdout.readline().decode().strip().startswith(URL.rstrip("/"))
            browser=pw.chromium.launch(channel="msedge",headless=True)
            exercise(browser,folder)
            browser.close()
        finally:
            server.terminate()
            server.wait()
