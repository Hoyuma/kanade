"""I05. Local-only Chrome tests, synthetic MXL and native Web Audio."""
import functools
import http.server
import io
import os
from pathlib import Path
import threading
from xml.etree import ElementTree as ET
import zipfile

from playwright.sync_api import sync_playwright, expect
from test_ensemble import sample
from test_notation_touch import Static, FIXTURE

DIST = Path(os.environ.get("KANADE_DIST", "dist"))
SCRIPT = """
window.cueFixture=()=>{
 replayFixture();
 c.measures=c.measures.slice(0,2);
 for(const [i,m] of c.measures.entries()){
   delete m.repeatStart;delete m.repeatEnd;
   const chord=p=>({...tone(p,8),id:'n-'+crypto.randomUUID(),chord:[2,4].map(d=>({p:p+d,a:0,id:'n-'+crypto.randomUUID()}))});
   m.events=[chord(28+i)];
   m.layers={2:[chord(21+i)]};
 }
 goto(0,0);render();
};
window.cueState=async()=>{
 const {record,readRecord,createScore}=await import('/document.mjs');
 const {indexMusic,projectVoices}=await import('/exchange.mjs');
 const {xml}=await import('/score.mjs');
 const {originalCounts,writtenCounts}=await import('/ensemble-counts.mjs');
 const {ensemblePlan}=await import('/ensemble-play.mjs');
 const {ensemble}=await import('/ensemble.mjs');
 const saved=record(c);
 const back=readRecord(structuredClone(saved)),index=indexMusic(saved.musicxml);
 const again=createScore({genre:'',concert:'',...projectVoices(index).music});
 const all=[writtenCounts(back.measures),originalCounts(index).total,writtenCounts(again.measures),
     originalCounts(indexMusic(xml(again))).total];
 const play=raw=>ensemblePlan(ensemble(raw),0,1).sounds.map(([,hz])=>Math.round(69+12*Math.log2(hz/440)));
 return [all.map(n=>[n.player,n.guide,n.written]),play(saved.musicxml),play(xml(again))];
};
window.cueGrace=async()=>{
 const {tone,xml,parse}=await import('/score.mjs');
 const {indexMusic,project}=await import('/exchange.mjs');
 const {createScore}=await import('/document.mjs');
 const {originalCounts}=await import('/ensemble-counts.mjs');
 const one=createScore({title:'I05',part:'Piano',genre:'',concert:'',bass:false,
    bars:[[{...tone(28,8),cue:true,graces:[false,true].map(after=>({after,p:29,a:0,type:'eighth',long:false}))}]]});
 const raw=xml(one),read=text=>project(indexMusic(text)).music;
 const check=(ok,message)=>{if(!ok)throw Error(message)};
 check(originalCounts(indexMusic(raw)).total.guide===3,'grace count');
 check(read(raw).bars[0][0].graces.length===2,'grace roundtrip');
 const plain=raw.replaceAll('<cue/>','');
 const staff=plain.replace('</attributes>','<staff-details><staff-type>cue</staff-type></staff-details></attributes>');
 check(parse(staff).bars[0][0].cue&&read(staff).bars[0][0].cue,'cue staff');
 const chord=createScore({title:'I05',part:'Piano',genre:'',concert:'',bass:false,
   bars:[[{...tone(28,8),chord:[{p:30,a:0}],cue:true}]]});
 const group=xml(chord);
 check(read(group).bars[0][0].cue,'whole chord cue');
 for(const bad of [group.replace('<cue/><chord/>','<chord/>'),
     raw.replaceAll('/><cue/><pitch>','/><pitch>'),raw.replace('previous="18" slash="yes"/><cue/>','previous="18" slash="yes"/>'),
     plain.replace('/><pitch>','/><cue/><pitch>'),plain.replace('previous="18" slash="yes"/>','previous="18" slash="yes"/><cue/>')]){
   let held=false;try{read(bad)}catch{held=true}
   check(bad!==plain&&held,'isolated grace cue accepted');
 }
};
"""


def cue_mxl(guides=False):
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(sample())) as source, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as target:
        for key in source.namelist():
            buf = source.read(key)
            if key == "work.musicxml":
                score = ET.fromstring(buf)
                piano, flute = score.findall("part")
                upper = piano.find("measure")
                for measure, num, role in [(upper, "2", "ossia"), (flute.find("measure"), "1", "cue")]:
                    if guides and role == "ossia":
                        continue
                    staff = ET.SubElement(measure.find("attributes"), "staff-details", number=num)
                    ET.SubElement(staff, "staff-type").text = role
                root = upper.find("note")
                member = ET.fromstring(ET.tostring(root))
                member.find("pitch/step").text = "G"
                member.remove(member.find("beam"))
                member.insert(0, ET.Element("chord"))
                member.insert(0, ET.Element("cue"))
                upper.insert(list(upper).index(root)+1, member)
                buf = ET.tostring(score, encoding="utf-8", xml_declaration=True)
            target.writestr(key, buf)
    return out.getvalue()


def check(browser, origin, width, height, guides=False):
    touch = width < 1440
    context = browser.new_context(viewport=dict(width=width, height=height), has_touch=touch,
                                  service_workers="block")
    try:
        page = context.new_page()
        page.set_default_timeout(12000)
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin+"/") else r.abort())
        page.route(origin+"/main.mjs", lambda r: r.fulfill(content_type="text/javascript",
                   body=(DIST/"main.mjs").read_text(encoding="utf8")+FIXTURE+SCRIPT))
        page.goto(origin)
        page.wait_for_selector('[data-do="commands"]')

        def act(el):
            el.tap() if touch else el.click()

        def click(key):
            act(page.locator('[data-do="'+key+'"]:visible').first)

        def parts():
            click("commands")
            page.locator("#query").fill("パート譜")
            click("parts")

        if not page.locator('[data-do="new"]:visible').count():
            click("recent")
            click("import")
        click("new")
        page.locator("#meta [name=title]").fill("I05")
        page.locator("#meta [name=xml]").set_input_files(
            dict(name="I05.mxl", mimeType="application/vnd.recordare.musicxml", buffer=cue_mxl(guides)))
        expect(page.locator("#xmlRange")).to_contain_text("2 パート")
        act(page.locator("#meta button.prime"))
        expect(page.locator(".song strong")).to_have_text("I05")
        click("commands")
        page.locator("#query").fill("MuseScore")
        click("muse")
        expect(page.locator("#xmlInfo")).to_be_visible()
        expect(page.locator("#xmlLimit")).not_to_contain_text("is not defined")
        act(page.locator("#xmlInfo summary"))
        expect(page.locator("#xmlInfo pre")).not_to_be_empty()
        expect(page.locator("#studioWarning")).to_contain_text("合図譜の指定")
        save = page.get_by_role("button", name="合図譜の発音確認用 MusicXML を保存")
        if guides:
            with page.expect_download() as pending:
                act(save)
            download = pending.value
            assert download.suggested_filename.endswith("-cue-check.musicxml")
            piano, flute = ET.parse(download.path()).getroot().findall("part")
            assert len(flute.findall(".//note/cue")) == 2 and len(piano.findall(".//note/cue")) == 1
            assert flute.findtext(".//staff-type") == "cue" and not errors
            print(width, "cue listening copy downloaded and parsed", flush=True)
            return
        expect(save).to_have_count(0)
        click("close")
        parts()
        original = page.locator("#scoreCounts summary")
        expect(original).to_contain_text("通常譜の奏者 5音 ／ 記譜 10音（キュー・合図譜 3・参照譜 2）")
        act(original)
        expect(page.locator("#scoreCounts details")).to_contain_text("P2 Flute　通常譜の奏者 0音 ／ 記譜 2音")
        act(page.get_by_role("button", name="合奏・大譜表を開く"))
        selected = page.locator("#partSource [name=countSelected]")
        expect(selected).to_contain_text("奏者 5音 ／ 記譜 6音")
        page.locator("[data-ossia]").select_option("0")
        expect(selected).to_contain_text("奏者 2音 ／ 記譜 2音")
        page.evaluate("window.turnAudio=[]")
        act(page.locator("[data-ensemble=play]"))
        expect(page.locator("#partSource [name=status]")).to_contain_text("発音指示 4件")
        assert [round(hz) for _, hz in page.evaluate('turnAudio')] == [98, 110, 98, 110]
        click("close")
        page.evaluate("cueFixture()")
        click("memberCue:1")
        expect(page.locator("[data-cue=member]").first).to_be_visible()
        click("undo")
        assert page.evaluate("cueState()")[0] == [[12, 0, 12]]*4
        click("redo")
        clicks = page.evaluate("cueState()")
        assert clicks[0] == [[11, 1, 12]]*4, clicks
        click("lane:2")
        click("rangeSelect")
        click("step:1")
        act(page.locator("summary:visible").filter(has_text="演奏指示・奏法").first)
        click("cue")
        counts, first, second = page.evaluate("cueState()")
        assert counts == [[5, 7, 12]]*4, counts
        assert first == second == [60, 67, 62, 65, 69], (first, second)
        parts()
        page.locator("[name=countFrom]").fill("1")
        page.locator("[name=countTo]").fill("2")
        page.locator("[name=countVoice]").select_option("2")
        expect(page.locator("[name=countRange]")).to_contain_text("奏者 0音 ／ 記譜 6音")
        click("close")
        page.evaluate("cueGrace()")
        assert not errors, errors
        print(width, "I05 XML, MXL, counts, ossia, Web Audio, undo/redo OK", flush=True)
    finally:
        context.close()


if __name__ == "__main__":
    class Server(http.server.ThreadingHTTPServer):
        request_queue_size = 128

    with Server(("127.0.0.1", 0), functools.partial(Static, directory=DIST)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as client:
                browser = client.chromium.launch(channel="chrome", headless=True)
                for width, height in [(1440, 960), (1180, 820), (820, 1180), (390, 844), (320, 700)]:
                    for guides in (False, True):
                        check(browser, "http://127.0.0.1:"+str(server.server_port), width, height, guides)
                browser.close()
        finally:
            server.shutdown()
