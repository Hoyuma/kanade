"""I05. Real UI and audio on the generated meter score with a missing transpose."""
import functools
import http.server
import json
import math
import os
from pathlib import Path
import threading
import time
import xml.etree.ElementTree as ET

from playwright.sync_api import sync_playwright
from test_notation_touch import FIXTURE, Static
from verify_notation_matrix import fixtures, observations, compare

DIST = Path(os.environ.get("KANADE_DIST", "dist"))
SETUP = """
window.useMeter=async text=>{
 stop();const {indexMusic,projectVoices}=await import('/exchange.mjs');
 const source=projectVoices(indexMusic(text)),music=source.music;
 const x=createScore({...music,title:'I05',part:'Test',genre:'',concert:''});
 const {linkSource}=await import('/exchange.mjs');
 await linkSource(x,new Blob([text]),source);
 x.bars[0][0].manual=true;
 await io(s=>s.put(record(x),x.id));items=[x];await activate(x);
 start=at=j=0;tick=loop=false;bpm=240;
 Object.assign(u,{rate:200,workspace:'correct',layout:'reflow',lane:1,expand:true,afterJump:false,route:false});
 render();
};
window.instruments=()=>act('ambitus');
window.changeAgain=key=>act(key);
window.meterState=()=>[c.measures.map(m=>m.chromatic||0),c.bars[0][0].manual,undo.length];
window.meterXML=()=>record(c).musicxml;
window.meterSource=async text=>(await import('/exchange.mjs')).preserve(c,new Blob([text]));
window.meterRecorded=async()=>{const x=await io(s=>s.get(c.id));return x?.musicxml===meterXML()};
window.meterStart=()=>{window.turnAudio=[]};
window.meterStop=()=>stop();
window.useLayer=()=>{
 for(const m of c.measures)m.layers={2:m.events.map(n=>({...n,id:'n-'+crypto.randomUUID()}))};
 u.lane=2;u.laneIndex=0;start=at=j=0;render();
};
window.layerOK=()=>!c.measures[0].voicesEdited&&!c.measures[0].routeEdited&&c.measures[1].routeEdited;
"""


def check(browser, origin, width, height, xml, reference):
    touch = width < 1440
    context = browser.new_context(viewport=dict(width=width, height=height), has_touch=touch, service_workers='block')
    try:
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
        page.route(origin+'/main.mjs', lambda r: r.fulfill(content_type='text/javascript',
                   body=(DIST/'main.mjs').read_text(encoding='utf8')+FIXTURE+SETUP))
        page.goto(origin)
        page.wait_for_selector('[data-do="commands"]')
        page.evaluate('text=>useMeter(text)', xml)

        def click(key):
            el = page.locator(key).first
            el.tap() if touch else el.click()

        def change(first):
            page.evaluate('instruments()')
            form = page.locator('#instrumentRange')
            form.locator('[name=first]').fill(str(first))
            form.locator('[name=last]').fill('8')
            form.locator('select').select_option('1')
            assert form.locator('button').is_disabled()
            assert '-2 半音' in form.locator('[role=status]').inner_text()
            click('#instrumentRange [name=confirm]')
            click('#instrumentRange button')

        assert page.evaluate('meterState()') == [[0]*8, True, 0]
        change(1)
        assert page.evaluate('meterState()') == [[-2]*8, True, 1], page.evaluate('meterState()')
        page.evaluate("changeAgain('undo')")
        assert page.evaluate('meterState()') == [[0]*8, True, 0]
        page.evaluate("changeAgain('redo')")
        assert page.evaluate('meterState()') == [[-2]*8, True, 1]
        result = page.evaluate('meterXML()')
        delta = compare(observations(reference,transposed=True), observations(result,transposed=True))
        assert len(delta)==28 and all(r[-1]=='correct' for r in delta), [r for r in delta if r[-1]!='correct'][:3]
        deadline = time.monotonic()+10
        while not page.evaluate('meterRecorded()'):
            assert time.monotonic()<deadline, errors
            page.wait_for_timeout(50)
        page.reload()
        page.wait_for_selector('[data-do="commands"]')
        assert page.evaluate('meterXML()') == result
        linked = page.evaluate("text=>meterSource(text)", xml)
        restored = compare(observations(reference,transposed=True), observations(linked,transposed=True))
        assert len(restored)==28 and all(r[-1]=='correct' for r in restored), restored[:3]
        if width==1440:
            page.evaluate('meterStart();true')
            click('.play')
            deadline = time.monotonic()+32
            while page.evaluate("turnAudio.length")<28:
                assert time.monotonic()<deadline, (page.evaluate('turnAudio.length'),errors)
                page.wait_for_timeout(60)
            actual = [round(69+12*math.log2(f/440)) for _,f in page.evaluate('turnAudio') if f]
            page.evaluate('meterStop()')
            expected = [12*(1+int(t.findtext("octave")))+(0,2,4,5,7,9,11)["CDEFGAB".index(t.findtext("step"))]
                        +int(t.findtext("alter","0"))-2 for t in ET.fromstring(reference).findall(".//pitch")]
            assert actual == expected, actual
        page.evaluate("text=>useMeter(text)", xml)
        page.evaluate("useLayer()")
        change(2)
        assert page.evaluate('layerOK()')
        assert not errors, errors
        print(width, 'I05 28 XML pitches, undo, redo, reload and voice isolation OK', '28 Web Audio' if width==1440 else '', flush=True)
    finally:
        context.close()


if __name__=='__main__':
    reference = next(truth for name, truth, _ in fixtures() if name=='meter')
    root = ET.fromstring(reference)
    attrs = root.find('.//attributes')
    attrs.remove(attrs.find('transpose'))
    xml = ET.tostring(root,encoding='unicode')
    with http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Static,directory=DIST)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as client:
                browser = client.chromium.launch(channel='chrome',headless=True)
                for size in [(1440,960),(1180,820),(820,1180),(390,844),(320,700)]:
                    check(browser, 'http://127.0.0.1:'+str(server.server_port), *size, xml, reference)
                browser.close()
        finally:
            server.shutdown()
