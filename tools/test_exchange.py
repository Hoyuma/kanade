"""K05/K08 synthetic-only browser exercise. Uses existing Edge and MuseScore 4."""
import os
import io
import base64
import copy
import json
import subprocess
import tempfile
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET
from playwright.sync_api import sync_playwright


def source():
    attrs = "<divisions>12</divisions><key><fifths>2</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>"
    attrs += "<staves>2</staves><clef number='1'><sign>G</sign><line>2</line></clef><clef number='2'><sign>F</sign><line>4</line></clef>"
    attrs += "<transpose><chromatic>-2</chromatic></transpose>"

    def note(step, chord="", more="", voice=1, length=12):
        return (f"<note>{chord}<pitch><step>{step}</step><octave>4</octave></pitch><duration>{length}</duration>"
                f"<voice>{voice}</voice><staff>{voice}</staff>{more}</note>")

    body = note("G", more="<lyric><text>風</text></lyric><unknown kind='keep'/>")
    body += note("B", "<chord/>")
    for step in "ADE":
        body += note(step)
    body += "<backup><duration>48</duration></backup>" + note("C", voice=2, length=48)
    return ("<score-partwise version='4.0'><movement-title>風の小径</movement-title><part-list>"
            "<score-part id='P1'><part-name>Clarinet</part-name></score-part></part-list>"
            f"<part id='P1'><measure number='1'><attributes>{attrs}</attributes>{body}</measure></part></score-partwise>").encode()


def attach(p, raw, name="fixture.musicxml"):
    tap(p, "recent")
    tap(p, "library")
    tap(p, "new")
    p.set_input_files("input[name=xml]", dict(name=name, mimeType="application/xml", buffer=raw))


def tap(p, op):
    p.locator('[data-do="'+op+'"]:visible').first.tap()


def capture(p, name):
    if os.environ.get("KANADE_EXCHANGE_SCREEN"):
        p.evaluate("document.fonts.ready")
        p.screenshot(path=f"docs/design/K08-{name}.png")


def studio_route(p, double=False):
    raw = p.evaluate("""async double=>{
        const {study,xml}=await import('/score.mjs');
        const {createScore}=await import('/document.mjs');
        const c=createScore({bars:study(false),title:'Route',part:'Violin',genre:'test',concert:'test',bass:false});
        for(const [i,k] of ['segno','tocoda','dalsegno','coda'].entries())c.measures[4+i].signs={[k]:'1'};
        c.measures[6].jumpMode='coda';
        if(double){
          for(const [i,k] of ['segno','tocoda','dalsegno','coda'].entries())c.measures[i].signs={[k]:'A'};
          c.measures[2].jumpMode='coda';c.title='Two routes';
        }
        return xml(c);
    }""",double)
    attach(p,raw.encode())
    p.click("#meta .prime")
    p.locator(".song").filter(has_text="Two routes" if double else "Route").wait_for()
    tap(p,"more")
    tap(p,"muse")
    p.locator("#xmlActions").get_by_text(".mscz を生成").click()
    visits = 12 if double else 10
    checked = p.locator("#editions section").filter(has_text=f"生成時の小節位置を照合済み（{visits}小節分・発音未照合）")
    checked.wait_for(timeout=60000)
    assert "生成元が一致" in checked.inner_text()
    p.locator("#editions").get_by_text("保存済み .mscz から戻す").click()
    p.locator("#returnInfo p").wait_for(timeout=25000)
    info=p.inner_text("#returnInfo")
    assert "差分 0 件" in info and "保留" not in info, info
    p.locator("#returnInfo").get_by_text("差分を採用して戻る").click()
    p.locator("#modal").wait_for(state="hidden")
    print("T07: D.S. al Coda Studio timeline and linked-marker return OK")


def studio_order(p, folder):
    """Studio normalizes articulation and chord order and omits trailing dynamics."""
    for first in (0, 1):
        raw = p.evaluate("""async first=>{
            const {study,xml}=await import('/score.mjs');
            const {createScore}=await import('/document.mjs');
            const c=createScore({bars:study(false,false,4),title:'Ordering '+first,
                part:'Violin',genre:'test',concert:'test',bass:false});
            c.measures.forEach((m,i)=>m.number=String(i+first));
            for(const [i,len] of [[0,1],[3,3]]){
              c.measures[i].pickup=len*12;
              c.measures[i].events.length=len;
            }
            const bar=c.measures[1],n=bar.events[0];
            bar.endDynamics=['p'];
            n.art='accent';n.extraArts=['staccato'];
            n.chord=[{id:'low',p:30,a:0}];
            return xml(c);
        }""",first)
        assert "implicit" not in ET.fromstring(raw).findall(".//measure")[-1].attrib
        before=set(folder.rglob("baseline.musicxml"))
        attach(p,raw.replace('encoding="UTF-8"','encoding="UTF-16"').encode("utf-16") if first==0 else raw.encode())
        p.click("#meta .prime")
        p.locator(".song").filter(has_text=f"Ordering {first}").wait_for()
        tap(p, "more")
        tap(p, "muse")
        p.locator("#xmlActions").get_by_text(".mscz を生成").click()
        p.locator("#editions").get_by_text("保存済み .mscz から戻す").click(timeout=25000)
        baseline, = set(folder.rglob("baseline.musicxml"))-before
        exported=baseline.with_name("score.musicxml").read_bytes()
        assert b'utf-16' not in exported.lower()
        ET.fromstring(exported)
        doc=ET.parse(baseline)
        bars=doc.findall(".//measure")
        assert bars[-1].get("number")==str(first+3)
        assert bars[1].findtext("note/pitch/step")=="E"
        assert not bars[1].findall(".//dynamics")
        p.locator("#returnInfo p").wait_for(timeout=25000)
        info=p.inner_text("#returnInfo")
        assert "差分 0 件" in info and "保留" not in info, info
        accept=p.locator("#returnInfo").get_by_text("差分を採用して戻る")
        assert accept.is_enabled()
        if first==0:
            bars[0].find("note/pitch/step").text="G"
            p.set_input_files("#returned",dict(name="one.musicxml",mimeType="application/xml",buffer=ET.tostring(doc.getroot())))
            check=p.locator("#returnInfo input[type=checkbox]")
            check.wait_for()
            assert not accept.is_enabled()
            check.check()
            assert accept.is_enabled()
        accept.click()
        p.locator("#modal").wait_for(state="hidden")
        tap(p,"more")
        tap(p,"muse")
        regenerate=p.locator("#xmlActions").get_by_text("戻りの組版で .mscz を再生成")
        regenerate.wait_for()
        if first==1:
            assert bars[0].get("number")=="X1"
            before=set(folder.rglob("baseline.musicxml"))
            regenerate.click()
            p.locator("#editions section").nth(1).wait_for(timeout=25000)
            second, = set(folder.rglob("baseline.musicxml"))-before
            assert ET.parse(second).find(".//measure").get("number")=="0"
            p.locator("#editions").get_by_text("保存済み .mscz から戻す").first.click()
            p.locator("#returnInfo p").wait_for(timeout=25000)
            info=p.inner_text("#returnInfo")
            assert "差分 0 件" in info and "保留" not in info, info
            accept.click()
            p.locator("#modal").wait_for(state="hidden")
            tap(p,"more")
            tap(p,"muse")
            regenerate.wait_for()
            print("K08: leading pickup 1 -> X1 -> 0 accepted twice and re-exported OK")
        tap(p,"close")
    print("K08: real .mscz chord and articulation order, trailing dynamics, short numbered endings and single-note confirmation OK")


def real_part(p, raw, folder):
    """Ask the installed MuseScore to create a violin part and printable score."""
    binary = os.getenv("KANADE_MUSESCORE", r"C:\Program Files\MuseScore 4\bin\MuseScore4.exe")
    def convert(*args):
        subprocess.run([binary, *args], cwd=folder, check=True, capture_output=True, timeout=60)

    # Studio renumbers short split bars and can move a lone second-staff voice 2 to voice 5.
    split = p.evaluate("""async()=>{
       const {study,xml}=await import('/score.mjs');
       const {createScore}=await import('/document.mjs');
       const {splitBar}=await import('/bar-repair.mjs');
       const score=createScore({bars:study(false,false,4),bass:false,part:'Violin',title:'Split',genre:'test',concert:'test'});
       splitBar(score,1,1,{fill:false});
       return xml(score);
    }""")
    for stem, text, lane in [("split", split, 0), ("voice", source().decode(), 1)]:
        (folder/(stem+".musicxml")).write_text(text, encoding="utf-8")
        convert("-o",stem+".mscz",stem+".musicxml")
        convert("-o",stem+"-back.musicxml",stem+".mscz")
        back = (folder/(stem+"-back.musicxml")).read_text(encoding="utf-8")
        result = p.evaluate("""async ([text,lane,back])=>{
           const {createScore}=await import('/document.mjs');
           const {project,indexMusic,matchingLane,compareReturn}=await import('/exchange.mjs');
           const input=indexMusic(text),key=[...input.lanes.keys()][lane],part=project(input,key);
           const score=createScore({...part.music,genre:'test',concert:'test'});
           const returned=indexMusic(back),target=matchingLane(returned,key,input);
           const {differences,blocked}=compareReturn(score,project(returned,target).music);
           return {target,differences,blocked};
        }""", [text, lane, back])
        assert not result["differences"] and not result["blocked"], result
        if lane:
            assert json.loads(result["target"]) == [0,"2","5"]
        else:
            assert 'number="X1"' in back and 'number="X2"' in back
    print("K08: split X1, X2 and second staff renumbered voice 5 via CLI OK")

    # Verify that a hand-corrected pitch and text anchor survive ID loss.
    tap(p, "select:0:0")
    p.keyboard.press("ArrowDown")
    tap(p, "workspace:ink")
    tap(p, "mode:text")
    p.locator(".hit").first.tap()
    p.fill("#memo", "弓")
    tap(p, "memo")
    tap(p, "workspace:correct")
    p.locator(".marks text").first.wait_for()
    def state():
        return p.evaluate("""async()=>{
          const {openLibrary,loadLibrary}=await import('/storage.mjs');
          const db=await openLibrary(),items=await loadLibrary(db);db.close();
          const c=items.find(s=>s.title==='春のデュオ'),note=c.measures[0].events[0];
          return [note.id,note.manual,note.a,c.notes[0].noteId,c.measures[0].id,c.measures[0].returnHash];
        }""")
    before=state()
    assert before[0]==before[3] and before[1] and before[2]==0
    score=ET.fromstring(raw)
    score.find(".//note/pitch/alter").text="0"
    viola=copy.deepcopy(score.find("part"))
    viola.set("id","P2")
    for octave in viola.findall(".//octave"):
        octave.text="3"
    score.append(viola)
    desc=copy.deepcopy(score.find("part-list/score-part"))
    desc.set("id","P2")
    desc.find("part-name").text="Viola"
    score.find("part-list").append(desc)
    ET.ElementTree(score).write(folder/"duo.musicxml",encoding="utf-8")
    convert("--score-parts","-o","parts.json","duo.musicxml")
    parts=json.loads((folder/"parts.json").read_bytes())
    assert len(parts["partsBin"])==2 and parts["parts"][0]=="Violin"
    (folder/"violin.mscz").write_bytes(base64.b64decode(parts["partsBin"][0]))
    convert("-o","violin.pdf","violin.mscz")
    assert (folder/"violin.pdf").read_bytes().startswith(b"%PDF-")
    convert("-o","violin.musicxml","violin.mscz")
    result=ET.parse(folder/"violin.musicxml")
    assert not result.find(".//note").get("id")
    tap(p,"more")
    tap(p,"muse")
    p.set_input_files("#returned",folder/"violin.musicxml")
    p.locator("#returnInfo").get_by_text("差分を採用して戻る").click()
    p.locator("#modal").wait_for(state="hidden")
    after=state()
    assert before[:5]==after[:5] and after[5]!=before[5]
    p.reload()
    p.locator(".marks text").first.wait_for()
    assert state()==after
    print("K08: extracted violin part and PDF via CLI, manual note and memo ID intact after reload")


# The first note of the open song, as it is stored.
LENGTH = """async()=>{const {openLibrary,loadLibrary}=await import('/storage.mjs');
  await new Promise(r=>setTimeout(r,250));const db=await openLibrary(),items=await loadLibrary(db);db.close();
  return items.find(s=>s.title==='春のデュオ').measures[0].events[0].d}"""


def correction(p):
    for key, value in [("4","1.5"),("3","0.75")]:
        p.keyboard.press(key)
        p.keyboard.press(".")
        p.locator('.palette [data-do="dot"].on').wait_for()
        assert p.evaluate(LENGTH) == float(value)
        p.keyboard.press("Control+z")
        p.keyboard.press("Control+z")
    p.keyboard.press("1")
    assert p.locator(".hit").count() > 8
    p.keyboard.press("Control+z")
    p.keyboard.press("Alt+3")
    tap(p,"family:3")
    tap(p,"repeat:start")
    p.locator('[data-do="repeat:start"].on').wait_for()
    tap(p,"family:9")
    tap(p,"key:2")
    p.locator('[data-do="key:2"].on').scroll_into_view_if_needed()
    capture(p,"notation")
    for _ in range(3):
        p.keyboard.press("Control+z")
    tap(p,"select:0:1")
    tap(p,"more")
    tap(p,"bars")
    capture(p,"bars")
    tap(p,"split")
    p.locator('[data-pick$=":1"]').last.click()
    p.locator('[data-bar="apply"]').click()
    assert p.locator(".bar-number").count() == 3
    tap(p,"select:0:0")
    tap(p,"more")
    tap(p,"bars")
    tap(p,"join")
    p.locator('[data-bar="mode:notes"]').click()
    p.locator('[data-bar="apply"]').click()
    assert p.locator(".bar-number").count() == 2
    p.keyboard.press("Control+z")
    p.keyboard.press("Control+z")
    print("K05: duration, chord, repeat, key, split, join and undo OK")


def exercise(browser, url, folder):
    errors = []
    p = browser.new_page(viewport={"width": 1440, "height": 900}, has_touch=True)
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.set_default_timeout(6000)
    p.goto(url)
    p.locator(".hit").first.wait_for()
    attach(p, source())
    p.locator("#xmlLane").wait_for()
    assert p.locator("#xmlLane option").count() == 2
    capture(p, "XML")
    p.click("#meta .prime")
    p.locator(".song").filter(has_text="風の小径").wait_for()
    p.keyboard.press("ArrowUp")
    p.reload()
    p.locator(".song").filter(has_text="風の小径").wait_for()
    tap(p, "more")
    with p.expect_download() as download:
        tap(p, "export")
    data = ET.parse(download.value.path()).getroot()
    notes = data.findall("part/measure/note")
    assert len(notes) == 6 and notes[0].findtext("pitch/alter") == "1"
    assert data.find(".//unknown").get("kind") == "keep"
    assert data.findtext(".//lyric/text") == "風"
    assert notes[-1].findtext("voice") == "2" and notes[1].find("chord") is not None
    assert data.findtext(".//transpose/chromatic") == "-2"
    assert any(path.read_bytes() == source() for path in folder.rglob("original.musicxml"))
    marks = p.evaluate("""async text=>{
        const {indexMusic,project,linkSource,preserve}=await import('/exchange.mjs');
        const {createScore,readRecord,record}=await import('/document.mjs');
        const raw=new Blob([text]), part=project(indexMusic(text));
        const song=createScore({...part.music,genre:'未分類',concert:'未分類'});
        await linkSource(song,raw,part);
        song.measures[0].events[0].a=-2;
        const restored=readRecord(structuredClone(record(song)));
        const xml=await preserve(restored,raw);
        try{await preserve(restored,new Blob([text,' ']));return ''}catch{}
        restored.measures[0].events[0].d=1;
        try{await preserve(restored,raw);return ''}catch{}
        return xml;
    }""", source().decode().replace("<staff>1", "<accidental parentheses='yes'>natural</accidental><staff>1", 1))
    first = ET.fromstring(marks).find("part/measure/note")
    assert first.findtext("pitch/alter") == "-2" and first.findtext("accidental") == "flat-flat"
    assert first.find("accidental").get("parentheses") == "yes"
    print("K05: voice, chord, key, transpose, unknown tags, pitch edit and original OK")

    compressed = io.BytesIO()
    with zipfile.ZipFile(compressed, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("META-INF/container.xml", '<container><rootfiles><rootfile full-path="score.xml"/></rootfiles></container>'.encode("utf-16"))
        z.writestr("score.xml", b"\xfe\xff"+source().decode().replace("風の小径", "夕陽の小径").encode("utf-16be"))
    attach(p, compressed.getvalue(), "example.mxl")
    p.locator("#xmlLane").wait_for()
    p.select_option("#xmlLane", index=1)
    p.click("#meta .prime")
    p.locator(".song").filter(has_text="夕陽の小径").wait_for()
    assert next(folder.rglob("original.mxl")).read_bytes() == compressed.getvalue()
    restored = browser.new_page(viewport={"width": 1440, "height": 900}, has_touch=True)
    restored.set_default_timeout(6000)
    restored.goto(url)
    restored.locator(".hit").first.wait_for()
    for op in ("recent", "library", "preferences", "syncList", "vault"):
        scope = restored.locator("#modal[open]" if op in ("library", "syncList", "vault") else "body")
        scope.locator('[data-do="'+op+'"]:visible').first.tap()
    restored.locator("#versions button").filter(has_text="夕陽の小径").first.click()
    restored.locator(".song").filter(has_text="夕陽の小径").wait_for()
    assert restored.locator(".hit").count() == 1
    restored.close()
    damaged = bytearray(compressed.getvalue())
    damaged[damaged.rfind(b"PK\x01\x02") + 16] ^= 1
    assert p.evaluate("""async bytes=>{
      const {musicText}=await import('/mxl.mjs');
      try{await musicText(new Blob([Uint8Array.from(bytes)]));return false}catch{return true}
    }""", list(damaged))
    p.keyboard.press("ArrowUp")
    tap(p, "more")
    with p.expect_download() as download:
        tap(p, "export")
    data = ET.parse(download.value.path()).getroot()
    notes = data.findall("part/measure/note")
    assert notes[-1].findtext("pitch/alter") == "1" and notes[0].find("pitch/alter") is None
    assert next(folder.rglob("original.mxl")).read_bytes() == compressed.getvalue()
    print("K05: MXL unchanged, second staff and voice selected, first voice intact OK")

    attach(p, b"<score-partwise>" + b" " * 4194304 + b"</score-partwise>")
    p.click("#archiveXml")
    p.locator("#xmlArchive button").first.wait_for()
    p.click("#meta .prime")
    p.locator("#warn").filter(has_text="4 MiB").wait_for()
    tap(p, "close")
    tap(p, "back")
    raw = p.evaluate("""async()=>{const {study,xml}=await import('/score.mjs');
          return xml({title:'春のデュオ',part:'Violin',bars:study(false,false,2),bass:false})}""").encode()
    attach(p, raw)
    p.click("#meta .prime")
    p.locator(".song").filter(has_text="春のデュオ").wait_for()
    correction(p)
    tap(p, "more")
    tap(p, "muse")
    p.locator("#xmlActions").get_by_text("編集版を PC に保存").click()
    p.locator("#xmlStatus").filter(has_text="保存しました").wait_for()
    p.locator("#xmlActions").get_by_text(".mscz を生成").click()
    p.locator("#editions").get_by_text("保存済み .mscz から戻す").click(timeout=25000)
    p.locator("#returnInfo").get_by_text("差分を採用して戻る").wait_for(timeout=25000)
    assert "差分 0 件" in p.inner_text("#returnInfo")
    p.locator("#returnInfo").get_by_text("差分を採用して戻る").click()
    p.locator("#modal").wait_for(state="hidden")
    assert next(folder.rglob("score.mscz")).stat().st_size
    tap(p, "more")
    tap(p, "muse")
    assert not list(folder.rglob("return-*"))
    returned = next(folder.rglob("baseline.musicxml"))
    tree = ET.parse(returned)
    tree.getroot().findall(".//note/pitch/step")[1].text = "D"
    layout = tree.find(".//page-layout/page-width")
    assert layout is not None
    layout.text = "1820"
    changed = ET.tostring(tree.getroot(), encoding="utf-8")
    p.set_input_files("#returned", dict(name="back.musicxml", mimeType="application/xml", buffer=changed))
    p.locator("#returnInfo").get_by_text("差分を採用して戻る").wait_for()
    assert "差分 1 件" in p.inner_text("#returnInfo")
    capture(p, "PC")
    before = p.locator(".hit").nth(1).get_attribute("aria-label")
    p.locator("#returnInfo").get_by_text("差分を採用して戻る").click()
    p.locator("#modal").wait_for(state="hidden")
    assert p.locator(".hit").nth(1).get_attribute("aria-label") != before
    tap(p, "more")
    tap(p, "muse")
    p.locator("#editions").filter(has_text="古い版").wait_for()
    tap(p, "close")
    p.keyboard.press("ArrowUp")
    tap(p, "more")
    tap(p, "muse")
    p.locator("#xmlActions").get_by_text("戻りの組版で .mscz を再生成").click()
    p.locator("#editions").filter(has_text="生成元が一致").wait_for(timeout=25000)
    layouts = [f for f in folder.rglob("score.musicxml") if ET.parse(f).findtext(".//page-layout/page-width") == "1820"]
    assert len(layouts) == 1
    assert ET.parse(layouts[0]).findall(".//note")[1].findtext("pitch/alter") == "1"
    assert abs(float(ET.parse(layouts[0].with_name("baseline.musicxml")).findtext(".//page-layout/page-width"))-1820)<1
    tap(p, "close")
    p.keyboard.press("Control+z")
    p.keyboard.press("Control+z")
    assert p.locator(".hit").nth(1).get_attribute("aria-label") == before
    for w, h in [(820,1180),(1180,820),(390,844)]:
        p.set_viewport_size(dict(width=w,height=h))
        tap(p, "more")
        tap(p, "muse")
        p.locator("#editions").filter(has_text="生成元が一致").wait_for()
        assert p.locator("#modal").evaluate("el=>el.scrollWidth<=el.clientWidth")
        if w == 390:
            capture(p, "SP")
        tap(p, "close")
    p.set_viewport_size(dict(width=1440,height=900))
    real_part(p,raw,folder)
    studio_order(p,folder)
    studio_route(p)
    studio_route(p, True)
    assert not errors, errors
    p.close()
    print("K08: MuseScore CLI, file return, pitch diff, adoption, stale score, undo, four viewports OK")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        root = Path(tmp)
        folder = root / "vault"
        env = dict(os.environ, KANADE_TEST_PORT="15180", KANADE_VAULT=str(folder),
                   KANADE_DIST=str(root / "dist"), KANADE_BACKUP=str(root / "backup"))
        env.pop("KANADE_CLOUD", None)
        subprocess.run(["node", "tools/build.mjs"], env=env, check=True)
        server = subprocess.Popen(["node","tools/serve.mjs"], stdout=subprocess.PIPE, env=env)
        try:
            assert server.stdout.readline().decode().strip() == "http://127.0.0.1:15180"
            browser = pw.chromium.launch(channel="msedge", headless=True)
            try:
                exercise(browser, "http://127.0.0.1:15180/", folder)
            finally:
                browser.close()
        finally:
            server.terminate()
            server.wait()
