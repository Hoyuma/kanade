"""Exercise K04 with synthetic PDFs in an isolated loopback PC server.

Run after a build with KANADE_DIST and KANADE_TEST_PORT set for that server.
Uses an existing installation of PyMuPDF, Playwright and Microsoft Edge.
"""
import os
from pathlib import Path

import pymupdf as fitz
from playwright.sync_api import sync_playwright

from test_k01 import URL


def synthetic_pdf(title):
    doc = fitz.open()
    for number in range(1, 4):
        sheet = doc.new_page(width=600, height=800)
        sheet.insert_text((213, 58), f"{title}    /    {number}", fontname="tiro", fontsize=23)
        for row in range(4):
            top = 130 + 170 * row
            for k in range(5):
                sheet.draw_line((40, top + k * 8), (560, top + k * 8), width=.8)
            for x in (40, 300, 560):
                sheet.draw_line((x, top), (x, top+32), width=1.2)
            for k in range(8):
                x, y = 75 + k * 65, top + (row*4 + k*3) % 8 * 4
                sheet.draw_oval(fitz.Rect(x-5, y-3, x+5, y+3), fill=(0,0,0))
                sheet.draw_line((x+5, y), (x+5, y-24), width=1)
        sheet.insert_text((294, 760), str(number))
    return doc.tobytes()


def exercise(browser, width, height, label):
    errors = []
    p = browser.new_page(viewport=dict(width=width, height=height), has_touch=True)
    p.set_default_timeout(7000)
    p.on("pageerror", lambda err: errors.append(str(err)))
    p.goto(URL)

    def tap(action):
        # The display controls fold away on the correction screen.
        opener = p.locator('[data-do="viewbar"]:visible')
        if not p.locator('#modal[open]').count() and opener.count() and not p.locator('[data-do="'+action+'"]:visible').count():
            opener.click()
        scope = p.locator('#modal[open]')
        (scope if scope.count() else p).locator('[data-do="'+action+'"]:visible').first.tap()

    def choose(action, title):
        with p.expect_file_chooser() as fc:
            tap(action)
        fc.value.set_files(dict(name=title+".pdf", mimeType="application/pdf", buffer=synthetic_pdf(title)))
        p.locator(".original[width]").first.wait_for()
        assert p.locator(".original").first.evaluate("el=>el.width>1000")

    def capture(suffix):
        if os.environ.get("KANADE_READER_SCREENS"):
            p.evaluate("document.fonts.ready")
            p.locator("#notice").wait_for(state="hidden")
            p.screenshot(path=f"docs/design/K04-{suffix}.png")

    def mark(x, y):
        el = p.locator(".original").first
        rect = el.bounding_box()
        p.locator(".page-ink").first.tap(position={"x":x*rect["width"], "y":y*rect["height"]})

    tap("library")
    tap("import")
    choose("pdf", "Spring Study")
    tap("workspace:ink")
    tap("mode:text")
    if label.startswith("TAB"):
        small = p.locator(".studio button:visible, #top button:visible").evaluate_all("""buttons=>buttons
          .filter(b=>b.offsetWidth<43||b.offsetHeight<43).map(b=>[b.dataset.do,b.offsetWidth,b.offsetHeight])""")
        assert not small, small
    assert p.evaluate("""async()=>{
      const paper=await import('/paper.mjs'), one=await paper.load(1), two=await paper.load(2);
      return one===document.querySelector('.original') && await paper.load(1)===one && await paper.load(2)===two;
    }""")
    mark(.24,.09)
    p.fill("#memo", "合奏はここから")
    tap("memo")
    assert p.locator(".page-ink text").count()==1
    tap("scan")
    assert p.locator(".scan span").count()==8, p.inner_text("#modal")
    if label=="TAB-V":
        capture("scan")
    p.locator("button[value=bind]").tap()
    p.locator("canvas[data-cut]").first.wait_for()
    tap("cols:2")
    # Source and overlay share one undistorted staff scale across rows.
    p.wait_for_function('''()=>[...document.querySelectorAll("canvas[data-cut]")].every(c=>c.width!==300)''')
    assert p.evaluate('''()=>{
      const cuts=[...document.querySelectorAll("canvas[data-cut]")];
      const ratios=cuts.map(c=>{const r=c.getBoundingClientRect();return r.width/r.height/(c.width/c.height)});
      const units=[...document.querySelectorAll(".raw .system")].map(s=>s.getBoundingClientRect().width/s.viewBox.baseVal.width);
      return cuts.length>=2&&ratios.every(n=>Math.abs(n-1)<.015)&&Math.max(...units)-Math.min(...units)<.01;
    }''')
    tap("margin")
    tap("workspace:ink")
    tap("inkGroup")
    tap("group:ensemble")
    tap("close")
    tap("stamps")
    tap("stamp:∨")
    p.locator(".overlay").first.tap(position={"x":123,"y":53})
    p.locator(".marks text").filter(has_text="∨").first.wait_for()
    tap("mode:pen")
    target=p.locator(".overlay").first.bounding_box()
    x=target["x"]+target["width"]*.5
    y=target["y"]+target["height"]*.64
    p.mouse.move(x,y)
    p.mouse.down()
    p.mouse.move(x+32,y+8,steps=6)
    p.mouse.up()
    p.locator(".marks path").first.wait_for()
    tap("undo")
    assert p.locator(".marks path").count()==0
    tap("redo")
    for tool, opacity in [("marker","0.42"),("pencil","0.8")]:
        tap("tool:"+tool)
        p.mouse.move(x,y)
        p.mouse.down()
        p.mouse.move(x+30,y+4,steps=3)
        p.mouse.up()
        assert float(p.locator(".marks path").last.get_attribute("stroke-opacity"))==float(opacity)
        tap("undo")
    tap("mode:pen")
    tap("inkGroup")
    tap("solo")
    tap("group:self")
    tap("close")
    assert p.locator(".marks path").count()==0
    tap("inkGroup")
    tap("solo")
    tap("close")
    if label=="TAB-V":
        p.locator(".viewbar").evaluate("el=>el.scrollLeft=0")
        p.locator(".inktools").evaluate("el=>el.scrollLeft=0")
        capture("reflow")
    tap("layout:page")
    p.locator(".page-ink text").filter(has_text="∨").wait_for()
    assert p.locator(".page-ink text").count()==2
    def center():
        return p.locator(".folio").evaluate("""el=>{
          const page=el.querySelector('.original-page').getBoundingClientRect(),rect=el.getBoundingClientRect();
          return [(rect.left+el.clientWidth/2-page.left)/page.width,(rect.top+el.clientHeight/2-page.top)/page.height]
        }""")
    p.locator(".folio").evaluate("el=>el.scrollTop=(el.scrollHeight-el.clientHeight)/2")
    initial=center()
    tap("zoom:1")
    p.locator(".page-ink path").first.wait_for()
    after=center()
    assert abs(initial[0]-after[0]) < .004,(initial,after)
    if label in ("PC","TAB-H"):
        assert abs(initial[1]-after[1]) < .004,(initial,after)
    assert p.locator(".folio").evaluate("el=>el.scrollWidth>el.clientWidth")
    tap("zoom:0")
    p.set_viewport_size({"width":height,"height":width})
    p.set_viewport_size({"width":width,"height":height})
    p.reload()
    p.locator(".page-ink path").first.wait_for()
    assert p.locator(".page-ink text").count()==2
    tap("navigator")
    p.locator("#overview canvas").first.wait_for()
    p.fill("#letter input","A")
    p.locator("#letter button").tap()
    tap("commands")
    p.fill("#query","第3小節")
    tap("jumpTo:2")
    p.locator(".song").filter(has_text="第 3 小節").wait_for()
    tap("navigator")
    if label=="PC":
        capture("nav")
    p.fill("#locate","A")
    tap("jumpTo:0")
    p.locator(".song").filter(has_text="第 1 小節").wait_for()
    tap("workspace:ink")
    tap("mode:pen")
    tap("stylus")
    tap("zoom:1")
    p.locator(".page-ink path").first.wait_for()
    pane=p.locator(".folio")
    pane.evaluate("el=>el.scrollTo(0,0)")
    p.locator('[data-do="zoom:0"]').click()
    assert p.inner_text('[data-do="zoom:0"]')=="100%"
    if label in ("SP","TAB-V"):
        p.locator(".viewbar").evaluate("el=>el.scrollLeft=0")
        p.locator(".inktools").evaluate("el=>el.scrollLeft=0")
        pane.evaluate("el=>el.scrollTo(0,0)")
        capture(label)
    tap("more")
    tap("travel")
    with p.expect_download(timeout=10000) as pdf:
        p.get_by_role("button",name="書き込み付き原譜 PDF").click()
    data = Path(pdf.value.path()).read_bytes()
    output = fitz.open(stream=data, filetype="pdf")
    assert len(output)==3 and not output.is_repaired
    def red(page):
        pix=page.get_pixmap(matrix=fitz.Matrix(.6,.6))
        rgb=pix.samples
        return sum(r>g+50 for r,g in zip(rgb[::3],rgb[1::3]))
    assert red(output[0])>10 and red(output[1])==red(output[2])==0
    tap("close")
    p.evaluate("""()=>{
      window.locks=[];
      Object.defineProperty(navigator,'wakeLock',{value:{async request(){
        const lock={released:false,async release(){this.released=true}};
        locks.push(lock);
        return lock;
      }}});
    }""")
    tap("more")
    tap("stand")
    middle=lambda:p.touchscreen.tap(p.viewport_size["width"]/2,p.viewport_size["height"]/2)
    assert not p.locator(".standbar:visible").count()
    middle()
    p.locator(".standbar").wait_for()
    marker="1–2 / 3" if width>height else "1 / 3"
    assert marker in p.inner_text(".standbar small")
    assert p.evaluate("locks.length") == 1
    p.evaluate("""async()=>{
      await locks[0].release();
      document.dispatchEvent(new Event('visibilitychange'));
    }""")
    p.wait_for_function("()=>locks.length===2")
    assert not p.locator(".inktools:visible").count()
    p.keyboard.press("Control+z")
    p.locator(".page-ink path").first.wait_for()
    if width>height:
        if label=="PC":
            p.set_viewport_size(dict(width=2048,height=1105))
        p.wait_for_function('''()=>document.querySelectorAll(".spread canvas.original[width]").length===2''')
        assert p.evaluate('''()=>{
          const [a,b]=[...document.querySelectorAll(".spread canvas.original")].map(c=>c.getBoundingClientRect());
          const gap=b.left-a.right;
          return gap>=0&&gap<=5&&a.left>=-1&&b.right<=innerWidth+1&&Math.abs(a.width/a.height-.75)<.01;
        }''')
    if label in ("PC","TAB-H"):
        if label=="PC":
            p.set_viewport_size(dict(width=width,height=height))
        capture(label)
    p.keyboard.press("PageDown")
    num=3 if width>height else 2
    p.locator(f'.original[data-page-number="{num}"]').wait_for()
    assert f"{num} / 3" in p.inner_text(".standbar small")
    p.touchscreen.tap(40,100)
    p.locator('.original[data-page-number="1"]').wait_for()
    full=p.evaluate("!!document.fullscreenElement")
    tap("unlock")
    p.keyboard.press("Enter")
    p.locator(".stand-confirm[open]").wait_for()
    assert p.evaluate("!!document.fullscreenElement")==full
    tap("keepStand")
    p.locator(".standbar").wait_for()
    tap("unlock")
    tap("leaveStand")
    p.wait_for_function("()=>locks[1].released")
    if label=="SP":
        tap("preferences")
        tap("tablet")
        tap("close")
        p.reload()
        p.locator("body.tablet").wait_for()
        tap("workspace:correct")
        assert p.locator(".palette").bounding_box()["width"] < width/2
        tap("preferences")
        tap("tablet")
        tap("close")
    tap("turn:1")
    tap("scan")
    assert p.input_value("input[name=first]")=="9"
    p.locator("button[value=bind]").tap()
    p.locator("canvas[data-cut]").first.wait_for()
    assert "第 9 小節" in p.inner_text(".song")
    tap("undo")
    tap("layout:page")
    p.locator(".page-ink path").first.wait_for()
    p.once("dialog", lambda d:d.accept())
    tap("more")
    choose("replaceSource","New Study")
    p.locator(".song").filter(has_text="別版").wait_for()
    assert p.locator(".page-ink text,.page-ink path").count()==0
    tap("library")
    tap("recent")
    p.locator(".mini button:first-child").filter(has_text="Spring Study").filter(has_not_text="別版").tap()
    p.locator(".page-ink path").first.wait_for()
    assert p.locator(".page-ink text").count()==2
    if label=="PC":
        verify_switch(p,tap,choose)
    tap("workspace:ink")
    tap("mode:pen")
    tap("zoom:1")
    verify_palm(p)
    assert not errors,errors
    print(label,"scan, page + reflow ink, margin, PDF, lock, S09 OK")
    p.close()


def verify_palm(p):
    p.locator(".page-ink.draw").first.wait_for()
    pane=p.locator(".folio")
    pane.evaluate("el=>el.scrollTo(0,0)")
    session=p.context.new_cdp_session(p)
    def drag_finger():
        for event,x in [("touchStart",220),("touchMove",180),("touchMove",110),("touchEnd",None)]:
            points=[dict(x=x,y=350)] if x else []
            session.send("Input.dispatchTouchEvent",dict(type=event,touchPoints=points))
    session.send("Input.dispatchMouseEvent",dict(type="mousePressed",pointerType="pen",button="left",buttons=1,x=155,y=310,clickCount=1))
    p.locator(".folio.inking").wait_for()
    drag_finger()
    assert pane.evaluate("el=>el.scrollLeft===0")
    session.send("Input.dispatchMouseEvent",dict(type="mouseReleased",pointerType="pen",button="left",buttons=0,x=180,y=315,clickCount=1))
    p.locator(".folio.inking").wait_for(state="hidden")
    p.locator(".page-ink path").first.wait_for()
    before=p.locator(".page-ink path").count()
    drag_finger()
    session.detach()
    assert pane.evaluate("el=>el.scrollLeft>0")
    assert p.locator(".page-ink path").count()==before


def verify_switch(p,tap,choose):
    # Stall file verification, open a second score, then let the first finish.
    p.evaluate("window.originalPage=document.querySelector('.original').toDataURL()")
    tap("library")
    p.evaluate("""()=>{
      const digest=crypto.subtle.digest.bind(crypto.subtle);
      crypto.subtle.digest=async(...args)=>{
        crypto.subtle.digest=digest;
        await new Promise(ok=>window.resumeA=ok);
        const value=await digest(...args);
        window.doneA=true;
        return value;
      };
    }""")
    def open_score(replacement):
        album=p.locator(".album").filter(has_text="Spring Study")
        album=album.filter(has_text="別版") if replacement else album.filter(has_not_text="別版")
        album.locator('[data-do^="open:"]').tap()
    open_score(True)
    p.wait_for_function("()=>Boolean(window.resumeA)")
    open_score(False)
    p.locator(".page-ink path").first.wait_for()
    p.evaluate("resumeA()")
    p.wait_for_function("()=>window.doneA")
    p.locator(".original[width]").first.wait_for()
    assert "別版" not in p.inner_text(".song")
    assert p.evaluate("document.querySelector('.original').toDataURL()===window.originalPage")
    assert p.locator(".page-ink text").count()==2
    # A failed overlay should not be reported as a missing source image.
    p.evaluate("""()=>{
      const descriptor=Object.getOwnPropertyDescriptor(Element.prototype,'innerHTML');
      Object.defineProperty(SVGSVGElement.prototype,'innerHTML',{configurable:true,get:descriptor.get,set(v){
        if(this.classList.contains('page-ink')){
          delete SVGSVGElement.prototype.innerHTML;
          throw Error('synthetic ink failure');
        }
        descriptor.set.call(this,v);
      }});
    }""")
    tap("visible")
    p.locator(".ink-error").filter(has_text="synthetic ink failure").wait_for()
    assert "書き込み" in p.inner_text(".ink-error")
    tap("visible")
    p.locator(".page-ink path").first.wait_for()
    # Unexpected exceptions during activation must leave the shelf usable.
    tap("library")
    tap("recent")
    p.evaluate("""()=>{
      const toggle=DOMTokenList.prototype.toggle;
      DOMTokenList.prototype.toggle=function(name,...args){
        if(name==='editing'){
          DOMTokenList.prototype.toggle=toggle;
          throw Error('synthetic opening failure');
        }
        return toggle.call(this,name,...args);
      };
    }""")
    p.locator(".mini button:first-child").filter(has_text="別版").first.tap()
    p.locator("#notice").filter(has_text="synthetic opening failure").wait_for()
    open_score(False)
    p.locator(".page-ink path").first.wait_for()
    tap("workspace:practice")
    tap("practicePlan")
    p.fill('#practicePlan [name="bpm"]','112')
    p.locator("#practicePlan .prime").tap()
    tap("practicePlan")
    p.once("dialog", lambda d:d.accept())
    p.locator("#plans button").filter(has_text="削除").tap()
    tap("close")
    # 音のない原譜には再生の帯がないので、テンポは範囲の窓で確かめる
    tap("practicePlan");assert p.input_value('#practicePlan [name="bpm"]')=="112";tap("close")
    tap("library")
    p.locator(".album").filter(has_text="低音のエチュード").locator('[data-do^="open:"]').tap()
    p.locator(".song").filter(has_text="低音のエチュード").wait_for()
    p.once("dialog", lambda d:d.accept())
    tap("more")
    choose("replaceSource","Bass")
    p.locator(".song").filter(has_text="低音のエチュード（別版）").wait_for()
    assert p.evaluate("""async()=>{
      const {openLibrary,loadLibrary}=await import('/storage.mjs');
      const db=await openLibrary();
      const score=(await loadLibrary(db)).find(x=>x.title==='低音のエチュード（別版）');
      db.close();
      return score.bass&&score.measures.every(m=>m.clef);
    }""")


if __name__=="__main__":
    assert os.getenv("KANADE_TEST_PORT") and int(os.environ["KANADE_TEST_PORT"])!=5178
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge", headless=True)
        for width,height,label in [(390,844,"SP"),(820,1180,"TAB-V"),(1180,820,"TAB-H"),(1440,900,"PC")]:
            exercise(browser,width,height,label)
        browser.close()
