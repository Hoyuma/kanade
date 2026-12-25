"""Optional local smoke test. Run npm run build and npm start first.
Uses an existing Playwright + Edge installation and disposable browser contexts.
"""
from pathlib import Path

import os
URL = "http://127.0.0.1:" + os.environ.get("KANADE_TEST_PORT","5178") + "/"


def migration(browser):
    page = browser.new_page()
    page.goto(URL + "style.css")
    page.evaluate("""async () => {
      const {study}=await import('/score.mjs');
      const {loadLibrary,openLibrary}=await import('/storage.mjs');
      const old={title:'Synthetic',bass:false,concert:'A',part:'vn',genre:'test',
        bars:study(),boxes:{},notes:[{at:1,j:0,bpm:66,text:'memo'}]};
      await new Promise((ok,fail)=>{
        const req=indexedDB.open('kanade-01',1);
        req.onupgradeneeded=()=>{
          const s=req.result.createObjectStore('items');
          req.result.createObjectStore('files');
          for(const id of ['one','two'])s.add({...old,id},id);
        };
        req.onsuccess=()=>{req.result.close();ok()};req.onerror=fail;
      });
      const db=await openLibrary();
      const read=(key)=>new Promise(ok=>{
        db.transaction(key).objectStore(key).getAll().onsuccess=e=>ok(e.target.result)
      });
      const add=IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add=function(...args){
        const r=add.apply(this,args);
        if(this.name==='scores' && args[1]==='two') this.transaction.abort();
        return r;
      };
      let aborted=false;
      try {await loadLibrary(db)} catch {aborted=true}
      finally {IDBObjectStore.prototype.add=add}
      if(!aborted || (await read('scores')).length || (await read('state')).length ||
        (await read('items')).length!==2)throw Error('rollback');
      const first=await loadLibrary(db),second=await loadLibrary(db);
      if(first.length!==2 || JSON.stringify(first)!==JSON.stringify(second) ||
        first[0].notes[0].noteId!==first[0].bars[1][0].id)throw Error('migration');
      db.close();
    }""")
    page.goto(URL)
    page.locator('[data-do="shelf:score"]').click()
    page.locator('.album [data-do^="open:"]').first.click()
    page.locator(".marks text").first.wait_for()
    page.close()
    print("IDB abort, retry and reload OK")


def screen(browser, width, height):
    page = browser.new_page(viewport={"width": width, "height": height}, has_touch=True)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(4000)
    page.goto(URL)
    page.locator(".hit").first.wait_for()
    page.context.set_offline(True)

    def tap(op):
        # The display controls fold away on the correction screen.
        opener=page.locator('[data-do="viewbar"]:visible')
        if opener.count() and not page.locator('[data-do="'+op+'"]:visible').count() and not page.locator('#modal[open]').count():
            opener.click()
        page.locator(f'[data-do="{op}"]:visible').first.tap()

    tap("workspace:correct")
    hit = page.locator('[data-do="select:1:1"]').first
    hit.tap()
    size = hit.bounding_box()
    tap("alt:1")
    tap("workspace:ink")
    tap("mode:text")
    hit.tap()
    page.fill("#memo", "Synthetic")
    tap("memo")
    tap("mode:pen")
    first = page.locator('[data-do="select:0:3"]').first.bounding_box()
    second = page.locator('[data-do="select:1:0"]').first.bounding_box()
    page.mouse.move(first["x"]+first["width"]*.5, first["y"]+first["height"]*.5)
    page.mouse.down()
    page.mouse.move(second["x"]+second["width"]*.5, second["y"]+second["height"]*.4, steps=9)
    page.mouse.up()
    assert page.locator(".marks path").count() == 2
    tap("undo")
    assert page.locator(".marks path").count() == 0
    tap("redo")
    tap("mode:select")
    hit.tap(position={"x": 8, "y": 12})
    tap("map:1")
    page.locator("#bind:enabled").wait_for()
    corner = page.locator('[data-h="ne"]').bounding_box()
    page.locator("#pad").tap()
    page.locator("#bind").tap()
    tap("view:both")
    page.locator("canvas[data-cut]").first.wait_for()
    assert page.locator(".marks text").count() == 2
    tap("undo")
    assert not page.locator("canvas[data-cut]").count()
    tap("redo")
    assert page.locator("canvas[data-cut]").count()
    page.set_viewport_size({"width": height, "height": width})
    assert page.locator(".marks path").count() == 4
    page.set_viewport_size({"width": width, "height": height})
    tap("preferences")
    for _ in range(3):
        page.locator('#modal [data-do="size:cols:-1"]').tap()
    for _ in range(6):
        page.locator('#modal [data-do="size:rows:1"]').tap()
    tap("close")
    scroll = page.locator(".folio").evaluate("""el=>{
      el.scrollLeft=50; el.scrollTop=50;
      document.scrollingElement.scrollTop=50;
      return [el.scrollLeft,el.scrollTop,document.scrollingElement.scrollTop];
    }""")
    assert any(scroll)
    page.context.set_offline(False)
    page.reload()
    page.locator(".marks text").first.wait_for()
    assert page.locator(".marks path").count() == 4
    tap("view:edit")
    assert page.locator(".marks path").count() == 2
    tap("view:both")
    page.locator("canvas[data-cut]").first.wait_for()
    assert page.locator(".marks text").count() == 2
    page.evaluate("""async()=>{
      const {parse,xml}=await import('/score.mjs');
      const {openLibrary,loadLibrary}=await import('/storage.mjs');
      const db=await openLibrary();
      const c=(await loadLibrary(db)).find(x=>x.notes.length);
      const p=parse(xml(c));
      if(!p || p.measureIds[1]!==c.measures[1].id || p.bars[1][1].id!==c.notes[0].noteId ||
        p.bars[1][1].a!==1 || !c.measures[1].regions[0].manual)throw Error('reload');
      db.close();
    }""")
    page.locator("#jump").fill("3")
    page.locator("#jump").press("Tab")
    page.locator('[data-do="select:2:2"]').tap()
    page.reload()
    page.locator('[data-do="select:2:2"]').wait_for()
    assert page.locator("#jump").input_value() == "3"
    assert not errors, errors
    print(width, height, "hit", round(size["width"],1), round(size["height"],1),
          "handle", corner["width"], "scroll", scroll)
    page.close()


def pdf_restore(browser):
    page=browser.new_page()
    page.set_default_timeout(4000)
    errors = []
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.set_content('<svg viewBox="0 0 300 100"><path stroke="black" d="M10 30h280 M10 40h280 M10 50h280 M10 60h280 M10 70h280"/></svg>')
    pdf=page.pdf()
    page.goto(URL)
    page.locator('.hit').first.wait_for()
    page.locator('[data-do=library]').click()
    def choose(op,name,data):
        with page.expect_file_chooser() as fc: page.locator('[data-do="'+op+'"]').click()
        fc.value.set_files(dict(name=name,mimeType="application/pdf" if name.endswith("pdf") else "application/octet-stream",buffer=data))
    page.locator('#screen [data-do=import]').click()
    choose("pdf","test.pdf",pdf)
    page.locator('.original').wait_for()
    if not page.locator('.viewbar').count():
        page.locator('[data-do="viewbar"]').click()
    page.locator('.viewbar [data-do="layout:reflow"]').click()
    page.locator('[data-do="map:0"]').first.click()
    page.locator("#bind:enabled").wait_for()
    page.locator("#bind").click()
    page.locator('canvas[data-cut]').first.wait_for()
    page.locator('[data-do=more]').click()
    page.locator('[data-do=travel]').click()
    with page.expect_download() as dl:page.locator('#take').click()
    backup=Path(dl.value.path()).read_bytes()
    assert b'%PDF' not in backup and b'test.pdf' not in backup
    page.locator('[data-do=library]').click()
    choose('receive','bad.kanade',backup[:-1])
    page.locator("#notice").filter(has_text="形式").wait_for()
    assert page.locator(".album").count()==4
    choose('receive','test.kanade',backup)
    page.locator('[data-do=more]').click()
    choose('file','test.pdf',pdf+b' ')
    page.locator("#notice").filter(has_text="一致").wait_for()
    page.locator('[data-do=more]').click()
    choose('file','test.pdf',pdf)
    page.locator('canvas[data-cut]').first.wait_for()
    page.reload()
    if not page.locator('.viewbar').count():
        page.locator('[data-do="viewbar"]').click()
    page.locator('[data-do="view:both"]').click()
    page.locator('canvas[data-cut]').first.wait_for()
    assert not errors, errors
    page.close()
    print("PDF import + hash mismatch/rebind OK")


if __name__ == "__main__":
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        migration(browser)
        pdf_restore(browser)
        for w, h in [(1440,900), (820,1180), (1180,820), (390,844)]:
            screen(browser,w,h)
        browser.close()
