"""Synthetic score and a disposable Edge context. Run against a test server."""
import os
from playwright.sync_api import sync_playwright
from test_k01 import URL
from test_k04 import synthetic_pdf


def check_mobile(browser):
    # No live authentication, production origin or existing browser profile.
    from pathlib import Path
    import json
    import re
    p = browser.new_page(viewport=dict(width=390,height=844), has_touch=True)
    p.set_default_timeout(6500)
    base = "https://score.invalid/"
    def fake(route):
        url = route.request.url
        path = url.removeprefix(base)
        if url.startswith(base) and re.fullmatch(r"[a-z0-9_-]+[.]mjs", path):
            return route.fulfill(path=Path("dist") / path,content_type="text/javascript")
        if url == base:
            return route.fulfill(body="<title>Test</title>",content_type="text/html")
        headers={"access-control-allow-origin":base[:-1],"content-type":"application/json"}
        if path == "api/config":
            data = dict(apiKey="fixture")
        elif url.startswith("https://identitytoolkit.googleapis.com/"):
            data = dict(idToken="short",refreshToken="fixture",expiresIn=3600)
        elif url.startswith("https://securetoken.googleapis.com/"):
            data = dict(id_token="next",refresh_token="rotated",expires_in=3600)
        else:
            return route.abort()
        route.fulfill(body=json.dumps(data),headers=headers)
    p.route("**/*", fake)
    p.goto(base)
    init = """async action=>{
      const s=await import('./sync.mjs'), db=await (await import('./storage.mjs')).openLibrary();
      await s.mobileProfile(db);
      if(action==='login')await s.login('test@example.invalid','synthetic',true);
      if(action==='logout')s.logout();
      const row=await (await import('./remember.mjs')).load(db);
      if(action!=='restore')db.close();
      return [s.signedIn(),row?.cipher.extractable??null];
    }"""
    assert p.evaluate(init, "login") == [True, False]
    p.reload()
    assert p.evaluate(init, "restore") == [True, False]
    assert p.evaluate(init, "logout") == [False, None]
    p.reload()
    assert p.evaluate(init, "restore") == [False, None]
    p.close()


def exercise(browser, width, height, label):
    p = browser.new_page(viewport=dict(width=width, height=height), has_touch=True)
    p.set_default_timeout(6500)
    errors = []
    p.on("pageerror", lambda err: errors.append(str(err)))
    p.on("dialog", lambda dlg: dlg.accept())
    p.goto(URL)
    if label == "SP":
        check_mobile(browser)

    def tap(action):
        p.locator(f'[data-do="{action}"]:visible').first.tap()

    def snapshot():
        return p.evaluate("""async()=>{
          const {openLibrary,loadLibrary}=await import('/storage.mjs');
          const db=await openLibrary(),song=(await loadLibrary(db)).find(x=>x.title==='Fixture');
          db.close();
          return [song.measures.map(m=>[m.id,m.events]),song.notes,song.measures[0].xmlLink];
        }""")

    def inside():
        p.wait_for_function("""()=>{
          const pane=document.querySelector('.folio'), sheet=pane?.querySelector('.sheet');
          if(!sheet?.style.transform)return false;
          const a=pane.getBoundingClientRect(),b=sheet.getBoundingClientRect();
          return b.width>20&&b.height>10&&b.left>=a.left-1&&b.right<=a.right+1&&b.top>=a.top-1&&b.bottom<=a.bottom+1
        }""")

    tap("library")
    tap("new")
    bars = "".join(f'<measure number="{n}"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure>' for n in range(1, 25))
    xml = '<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1">'+bars+'</part></score-partwise>'
    p.fill('[name=title]', 'Fixture')
    p.set_input_files('[name=xml]', dict(name='fixture.musicxml',mimeType='text/xml',buffer=xml.encode()))
    p.click('#meta .prime')
    p.locator('.song').filter(has_text='Fixture').wait_for()
    tap("preferences")
    shell = p.locator("#modal")
    bounds = shell.bounding_box()
    close = shell.locator('[data-do=close]').bounding_box()
    for choice in ["pref:1", "pref:2", "pref:0", "syncList"]:
        tap(choice)
        if choice == "syncList":
            p.locator(".sync-scroll").wait_for()
        assert shell.bounding_box() == bounds
        assert shell.locator('[data-do=close]').bounding_box() == close
    tap("close")
    p.keyboard.press("Control+Shift+k")
    p.fill("#query", "2小節休み")
    tap("restGroup")
    assert p.input_value("#restCount") == "2"
    p.click("#restGroup [value=add]")
    p.locator('[data-rest-count="2"]').first.wait_for()
    p.wait_for_function("()=>document.querySelector('.hit')")
    p.keyboard.press("Control+z")
    assert p.locator('[data-rest-count]').count() == 0
    tap("workspace:ink")
    tap("mode:text")
    tap("select:1:0")
    p.fill("#memo", "Test")
    tap("memo")
    tap("workspace:practice")
    before = snapshot()
    assert len(before[0]) == 24 and before[1] and before[2]
    tap("pagination")
    p.fill('#columns','4')
    p.click('button[value=whole]')
    tap("close")
    inside()
    assert p.locator('.hit').count() == 24
    tap("stand")
    inside()
    size = p.viewport_size
    p.mouse.click(size["width"] / 2, size["height"] / 2)   # 中央を押すと操作が出る
    tap("unlock")
    tap("leaveStand")
    tap("pagination")
    p.fill('#columns','1')
    p.fill('#lines','1')
    p.click('button[value=paged]')
    tap("close")
    tap("playSettings")
    assert p.locator('#voice option').count() > 90
    p.select_option('#voice',label='エレキベース')
    p.fill('#bound0','1')
    p.fill('#bound1','3')
    p.click('#playOptions .prime')
    tap("play")
    p.locator('[data-play="0-0"].sounding').first.wait_for()
    p.locator('[data-play="1-0"].sounding').first.wait_for()
    tap("play")
    assert p.locator('.sounding').count() == 0
    tap("more")
    with p.expect_file_chooser() as fc:
        tap("file")
    fc.value.set_files(dict(name="scan.pdf",mimeType="application/pdf",buffer=synthetic_pdf("Synthetic")))
    p.locator('.original[width]').first.wait_for()
    tap('scan')
    p.click('button[value=bind]')
    p.locator('[data-cut]').first.wait_for()
    assert before == snapshot()
    p.reload()
    p.locator('.song').filter(has_text='Fixture').wait_for()
    assert before == snapshot()
    tap("library")
    p.locator('.album').filter(has_text="Fixture").locator('[data-do^="organize:"]').tap()
    p.locator('[data-do^="delete:"]').tap()
    p.locator('.album').filter(has_text='Fixture').wait_for(state='detached')
    tap("trash")
    p.locator('[data-do^="recover:"]').tap()
    p.locator('.album').filter(has_text="Fixture").wait_for()
    assert before == snapshot()
    assert not errors, errors
    p.close()
    print(label, "XML, ink, fit, playback, attach, reload, trash OK")


if __name__ == '__main__':
    assert os.environ.get('KANADE_TEST_PORT') not in (None, '5178', '5179')
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge')
        for args in [(390,844,'SP'),(820,1180,'TAB-V'),(1180,820,'TAB-H'),(1440,900,'PC')]:
            exercise(browser,*args)
        browser.close()
