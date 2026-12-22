"""A06. Run after a Kanade build. Local synthetic score, no Studio."""
import functools
import http.server
import os
from pathlib import Path
import threading

from playwright.sync_api import sync_playwright
from test_notation_touch import FIXTURE, Static

DIST = Path(os.environ.get("KANADE_DIST", "dist"))
SCRIPT = """
window.octaveFixture=()=>{
 replayFixture();tick=loop=false;
 c.measures=c.measures.slice(0,3);
 for(const [i,m] of c.measures.entries()){
   delete m.signs;delete m.jumpMode;delete m.repeatStart;delete m.repeatEnd;
   m.chromatic=-2;m.clefShift=1;
   m.events=[{...tone(28+i,8),id:'n-'+crypto.randomUUID()}];
   m.layers={2:[{...tone(32+i,8),id:'n-'+crypto.randomUUID()}]};
 }
 c.measures[1].breakBefore='system';c.measures[2].breakBefore='page';
 goto(0,0);render();
};
window.octaveState=async()=>{
 const {record,readRecord}=await import('/document.mjs');
 const {indexMusic,projectVoices}=await import('/exchange.mjs');
 const raw=record(c),saved=readRecord(structuredClone(raw));
 const back=projectVoices(indexMusic(raw.musicxml)).music;
 const status=n=>[n.p,n.octave,n.octavePhase];
 const inspect=(b,ms)=>b.map((row,i)=>[status(row[0]),status(ms[i].layers[2][0])]);
 return [inspect(saved.bars,saved.measures),inspect(back.bars,back.attributes)];
};
window.octaveXML=async()=>{
 const {record,createScore,newMeasure}=await import('/document.mjs');
 const {xml,parse}=await import('/score.mjs');
 const {indexMusic,projectVoices,project,linkSource,preserve}=await import('/exchange.mjs');
 const {ensemble}=await import('/ensemble.mjs');
 const {ensemblePlan}=await import('/ensemble-play.mjs');
 const {ensembleGraphic}=await import('/ensemble-view.mjs');
 const {setOctave}=await import('/octaves.mjs');
 const check=(ok,message)=>{if(!ok)throw Error(message)};
 const raw=record(c).musicxml,read=text=>projectVoices(indexMusic(text));
 const {studioRisks}=await import('/exchange-ui.mjs');
 check(studioRisks(raw).some(s=>s.includes('オクターブ線')),'voice loss not warned');
 const create=music=>createScore({genre:'',concert:'',...music});
 const expected=read(raw),back=create(expected.music);
 const pitches=t=>ensemblePlan(ensemble(t),0,2).sounds.map(e=>Math.round(69+12*Math.log2(e[1]/440)));
 check(String(pitches(raw))==='82,53,84,55,86,57','actual pitches');
 check(String(pitches(xml(back)))===String(pitches(raw)),'second import');
 const doc=new DOMParser().parseFromString(raw,'application/xml');
 const marks=[...doc.querySelectorAll('octave-shift')];
 check(marks.length===4,'octave shift count');
 const file=new Blob([raw]);
 await linkSource(back,file,expected);
 check(String(pitches(await preserve(back,file)))===String(pitches(raw)),'original preservation');
 for(const i of [0,1,2]){
   const svg=ensembleGraphic(ensemble(raw),i);
   const dom=new DOMParser().parseFromString(svg,'image/svg+xml');
   check(dom.querySelectorAll('[data-octave]').length===2&&!svg.includes('NaN'),'two printed rows');
 }
 const broken=[
   raw.replace('stop" size="15" number="1"','stop" size="15" number="3"'),
   raw.replace('stop" size="15"','stop" size="8"'),
   raw.replace('down" size="15"','stop" size="15"'),
   raw.replace('down" size="15"','up" size="22"'),
   raw.replace('down" size="15" number="1"','down" size="15" number="0"'),
   raw.replace('<octave-shift type="stop" size="15" number="1"/>',''),
   raw.replace('</direction-type><voice>1','</direction-type><offset>1</offset><voice>1')
 ];
 for(const [i,bad] of broken.entries()){
   let held=false;
   try{read(bad)}catch{held=true}
   check(held&&bad!==raw,'unprotected malformed line '+i);
 }
 const one=createScore({title:'A06',part:'Piano',genre:'',concert:'',bass:false,
    bars:[[tone(28,2),tone(29,2),tone(30,2),tone(31,2)]]});
 const row=one.bars[0];
 setOctave(row.slice(1,3),1);
 row[1].chord=[{id:'third',p:31,a:0}];
 row[1].grace=1;
 const single=xml(one);
 check(!studioRisks(single).length,'unexpected hold on a single voice');
 const grace=project(indexMusic(single)).music.bars[0][1];
 check(grace.chord[0].p===31&&grace.grace===1&&grace.p===29&&grace.octave===1,'shifted grace / chord');
 const plain=()=>[tone(35,2),tone(36,2),tone(37,2),tone(38,2)];
 one.measures[0].layers={2:newMeasure(plain(),1,'4/4',false).events};
 const shared=xml(one).replaceAll('</direction-type><voice>1</voice>','</direction-type>');
 const both=create(read(shared).music);
 check(both.measures[0].layers[2].map(n=>n.p).join()==='35,29,30,38','unvoiced direction after backup');
 one.measures[0].layers[2]=newMeasure([tone(35,8)],1,'4/4',false).events;
 const held=xml(one).replaceAll('</direction-type><voice>1</voice>','</direction-type>');
 let blocked=false;
 try{ensemble(held)}catch{blocked=true}
 check(blocked,'line touches middle of a held note');
 const displaced=new DOMParser().parseFromString(single,'application/xml');
 const ornament=displaced.querySelector('grace').parentElement;
 ornament.after(displaced.querySelector('octave-shift').parentElement.parentElement);
 let lost=false;
 try{project(indexMusic(new XMLSerializer().serializeToString(displaced)))}catch{lost=true}
 check(lost,'unanchored mark between grace and principal');
 const trailing=createScore({title:'A06',part:'Piano',genre:'',concert:'',bass:false,
    bars:[[{...tone(28,8),octave:1,grace:1,afterGrace:true}]]});
 const ended=new DOMParser().parseFromString(xml(trailing),'application/xml');
 const after=ended.querySelector('grace').parentElement;
 after.before(ended.querySelector('octave-shift[type="stop"]').parentElement.parentElement);
 after.before(ended.createElement('direction'));
 let split=false;
 try{project(indexMusic(new XMLSerializer().serializeToString(ended)))}catch{split=true}
 check(split,'unanchored mark between principal and delayed grace');
 const leg=createScore({title:'A06',part:'Piano',genre:'',concert:'',bass:false,
    bars:[[tone(28,8)],[tone(30,8)],[tone(32,8)]]});
 setOctave(leg.bars.flat(),2);
 const input=xml(leg),mark='<direction><direction-type><octave-shift type="continue" number="1" size="15"/></direction-type></direction>';
 const withMark=input.replace(/(<measure [^>]*number="2"[^>]*>)/,'$1'+mark);
 check(withMark!==input&&parse(withMark).bars.flat().map(n=>n.p).join()==='28,30,32','continue shifted twice');
 leg.measures[1].layers={2:newMeasure([tone(34,8)],2,'4/4',false).events};
 const sparse=xml(leg);
 check(create(read(sparse).music).measures[1].layers[2][0].p===34,'voice-specific shift leaked');
 let ambiguous=false;
 try{ensemble(sparse.replaceAll('</direction-type><voice>1</voice>','</direction-type>'))}catch{ambiguous=true}
 check(ambiguous,'unvoiced span lost around a sparse secondary voice');
};
"""


def check(browser, origin, width, height):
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
        try:
            page.wait_for_selector('[data-do="commands"]')
        except Exception:
            print(width, errors, page.inner_text("body")[:400], flush=True)
            raise
        page.evaluate('octaveFixture()')

        def click(key):
            item = page.locator('[data-do="'+key+'"]:visible').first
            item.tap() if touch else item.click()

        def line(sign, label, direction):
            if touch:
                click('rangeSelect')
                for _ in range(2):
                    click('step:'+str(direction))
            else:
                for _ in range(2):
                    page.keyboard.press("Shift+ArrowRight" if direction > 0 else "Shift+ArrowLeft")
            click("commands")
            page.fill("#query", label)
            click("detail:octave:"+str(sign))

        def expect_lines(first, second):
            expected = [[[28+i, first, edge if first else None],
                         [32+i, second, edge if second else None]]
                        for i, edge in enumerate(("start", "continue", "stop"))]
            status = page.evaluate('octaveState()')
            assert status == [expected, expected], (status, errors, page.inner_text("#notice"))

        line(2, "15ma", 1)
        expect_lines(2, None)
        click('lane:2')
        line(-1, '8vb', -1)
        expect_lines(2, -1)
        click("undo")
        expect_lines(2, None)
        click("redo")
        expect_lines(2, -1)
        page.evaluate('octaveXML()')
        page.evaluate("window.turnAudio=[]")
        click("play")
        page.evaluate("""()=>new Promise(resolve=>{
          const until=performance.now()+4500;
          function poll(){if(turnAudio.length>=6||performance.now()>until)resolve();else requestAnimationFrame(poll)}
          poll();
        })""")
        starts = page.evaluate("turnAudio")
        assert len(starts) == 6, (starts, errors)
        for i, (at, hz) in enumerate(starts):
            pitch = [53, 82, 55, 84, 57, 86][i]
            assert abs(at-starts[0][0]-(i//2)*.5) < .001 and abs(hz-440*2**((pitch-69)/12)) < .001, starts
        assert not errors, errors
        print(width, "A06 two voices, save, undo, XML, printed wraps, Web Audio OK", flush=True)
    finally:
        context.close()


if __name__ == "__main__":
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Static, directory=DIST)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as client:
                browser = client.chromium.launch(channel="chrome", headless=True)
                for width, height in [(1440, 960), (1180, 820), (820, 1180), (390, 844), (320, 700)]:
                    check(browser, "http://127.0.0.1:"+str(server.server_port), width, height)
                browser.close()
        finally:
            server.shutdown()
