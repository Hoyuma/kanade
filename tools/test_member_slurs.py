"""T04. Run after a Kanade build. Local synthetic score, no Studio."""
import functools
import http.server
import os
from pathlib import Path
import threading

from playwright.sync_api import sync_playwright
from test_notation_touch import FIXTURE, Static

DIST = Path(os.environ.get("KANADE_DIST", "dist"))
SCRIPT = """
window.memberSlurFixture=()=>{
 replayFixture();tick=loop=false;
 c.measures=c.measures.slice(0,3);
 for(const [i,m] of c.measures.entries()){
   delete m.signs;delete m.jumpMode;delete m.repeatStart;delete m.repeatEnd;
   const chord=p=>({...tone(p,8),id:'n-'+crypto.randomUUID(),chord:[2,4].map(d=>({p:p+d,a:0,id:'n-'+crypto.randomUUID()}))});
   m.events=[chord(28+i)];
   m.layers={2:[chord(21+i)]};
 }
 c.measures[1].breakBefore='system';c.measures[2].breakBefore='page';
 goto(0,0);render();
};
window.memberSlurState=async()=>{
 const {record,readRecord}=await import('/document.mjs');
 const {indexMusic,projectVoices}=await import('/exchange.mjs');
 const raw=record(c),saved=readRecord(structuredClone(raw));
 const back=projectVoices(indexMusic(raw.musicxml)).music;
 const inspect=(b,ms)=>[spans(b),spans(ms.map(m=>m.layers[2]))];
 const ids=(b,ms)=>[b.flat(),ms.map(m=>m.layers[2][0])].flatMap(r=>r.flatMap(n=>[n,...n.chord].map(t=>t.id)));
 if(String(ids(saved.bars,saved.measures))!==String(ids(back.bars,back.attributes)))throw Error('member identity changed');
 return [inspect(saved.bars,saved.measures),inspect(back.bars,back.attributes)];
};
window.memberSlurXML=async()=>{
 const {record,createScore}=await import('/document.mjs');
 const {xml}=await import('/score.mjs');
 const {indexMusic,projectVoices,project,linkSource,preserve,compareReturn}=await import('/exchange.mjs');
 const {ensemble}=await import('/ensemble.mjs');
 const {ensemblePlan}=await import('/ensemble-play.mjs');
 const {ensembleGraphic}=await import('/ensemble-view.mjs');
 const check=(ok,message)=>{if(!ok)throw Error(message)};
 const raw=record(c).musicxml,read=text=>projectVoices(indexMusic(text));
 const create=music=>createScore({genre:'',concert:'',...music});
 const {studioRisks}=await import('/exchange-ui.mjs');
 check(studioRisks(raw).some(t=>t.includes('構成音')),'missing Studio member loss warning');
 const expected=read(raw),back=create(expected.music);
 const file=new Blob([raw]);
 await linkSource(back,file,expected);
 const kept=await preserve(back,file);
 const session=ensemble(kept);
 const plan=ensemblePlan(session,0,2,undefined,60);
 check(plan.sounds.length===18,'missing or extra attacks');
 check(plan.sounds.filter(s=>Math.abs(s[2]-4)<1e-7).length===2,'wrong number of legato tones');
 for(const i of [0,1,2]){
   const svg=ensembleGraphic(session,i);
   const dom=new DOMParser().parseFromString(svg,'image/svg+xml');
   check(dom.querySelectorAll('[data-members]').length===2&&!svg.includes('NaN'),'two slurs per system');
 }
 const first=project(indexMusic(raw)).music;
 const working=create(first);
 for(const m of working.measures)delete m.layers;
 const single=xml(working);
 const doc=new DOMParser().parseFromString(single,'application/xml');
 const start=doc.querySelector('slur[type="start"]');
 const notes=doc.querySelectorAll('note');
 check(notes[2].contains(start),'wrong starting member in XML');
 check(notes[7].querySelector('slur[type="stop"]'),'wrong ending member in XML');
 const serialize=()=>new XMLSerializer().serializeToString(doc);
 const revised=()=>{
   const incoming=project(indexMusic(serialize())).music;
   return compareReturn(working,incoming);
 };
 notes[0].before(notes[2]);notes[2].querySelector('chord').remove();
 notes[0].prepend(doc.createElement('chord'));
 notes.forEach(n=>n.removeAttribute('id'));
 const ordered=revised();
 check(!ordered.blocked.length&&!ordered.differences.length,'reordered equivalent member '+JSON.stringify(ordered.blocked));
 working.bars[0][0].manual=true;
 const alt=doc.createElement('notations');
 notes[1].append(alt);alt.append(start);
 const moved=revised();
 check(moved.blocked.some(s=>s.includes('手修正済み'))&&moved.differences.length===1,'silent relocation');
 for(const key of ['0','17','invalid','']){
   start.setAttribute('number',key);
   let held=false;
   try{revised()}catch{held=true}
   check(held,'invalid slur number '+key);
 }
 start.removeAttribute('number');
 const invalid=doc.createElement('technical');
 alt.append(invalid);invalid.append(start);
 let held=false;
 try{revised()}catch{held=true}
 check(held,'incorrect slur placement');
 const cross=createScore({title:'A04',part:'Piano',genre:'',concert:'',bass:false,
   bars:[0,1,2].map(i=>[{...tone(28+i,8),chord:[{p:30+i,a:0},{p:32+i,a:0}]}])});
 const {newMeasure}=await import('/document.mjs');
 for(const [i,m] of cross.measures.entries())m.layers={2:newMeasure([tone(35+i,8)],i+1,'4/4',false).events};
 const [a,b,d]=cross.bars.flat(),secondary=cross.measures.map(m=>m.layers[2]);
 setSlur(cross.bars,a,b,1,2);
 setSlur(cross.bars,b,d,0,1);
 setSlur(secondary,secondary[0][0],secondary[2][0]);
 const returned=read(xml(cross)).music;
 const edges=bars=>spans(bars).map(([i,j,,start=0,,end=0])=>[i,j,start,end]);
 check(String(edges(returned.bars))==='0,1,1,2,1,2,0,1','overlapping slurs remapped to different members');
 check(String(edges(returned.attributes.map(m=>m.layers[2])))==='0,2,0,0','secondary slur owner changed');
};
window.closeTriplet=()=>{
 stop();memberSlurFixture();
 const m=c.measures[0];delete m.layers;
 const row=m.events=[1,2,3].map(tri=>({...tone(28,4),tri,id:'n-'+crypto.randomUUID(),
   chord:[{p:32,a:0,id:'n-'+crypto.randomUUID()}]}));
 setSlur(c.bars,row[1],row[2],1,1);
 render();
};
window.tripletCheck=()=>[c.bars[0].length,spans(c.bars),undo.length];
"""


def check(browser, origin, width, height):
    touch = width < 1440
    context = browser.new_context(viewport=dict(width=width, height=height), has_touch=touch,
                                  service_workers="block")
    try:
        page = context.new_page()
        page.set_default_timeout(18000)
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
        page.evaluate('memberSlurFixture()')

        def click(key):
            family = {'memberSlur': 2, 'triplet': 1, 'step': 0}.get(key.split(':')[0])
            if family is not None:
                tab = page.locator(f'.families [data-do="family:{family}"]')
                tab.tap() if touch else tab.click()
            item = page.locator('[data-do="'+key+'"]:visible').first
            item.tap() if touch else item.click()

        def connect(start, end):
            click("memberSlur")
            page.select_option("#memberSlur [name=from]", str(start))
            page.select_option("#memberSlur [name=to]", str(end))
            page.locator("#memberSlur button").tap() if touch else page.locator("#memberSlur button").click()

        def select(direction):
            if touch:
                click('rangeSelect')
                for _ in range(2):
                    click('step:'+str(direction))
            else:
                for _ in range(2):
                    page.keyboard.press("Shift+ArrowRight" if direction > 0 else "Shift+ArrowLeft")

        def inspect(primary, secondary):
            expected = [[[0, 2, 'slur', 2, 1, 1]] if primary else [],
                        [[0, 2, 'slur', 1, 2, 0]] if secondary else []]
            status = page.evaluate('memberSlurState()')
            assert status == [expected, expected], (status, errors, page.inner_text("#notice"))

        select(1)
        connect(2, 1)
        inspect(True, False)
        connect(2, 1)
        inspect(False, False)
        click("undo")
        inspect(True, False)
        click('lane:2')
        select(-1)
        connect(1, 0)
        inspect(True, True)
        click("undo")
        inspect(True, False)
        click("redo")
        inspect(True, True)
        page.evaluate('memberSlurXML()')
        page.evaluate("window.turnAudio=[]")
        click("play")
        page.evaluate("""()=>new Promise(resolve=>{
          const until=performance.now()+4500;
          function poll(){if(turnAudio.length>=18||performance.now()>until)resolve();else requestAnimationFrame(poll)}
          poll();
        })""")
        starts = page.evaluate("turnAudio")
        assert len(starts) == 18, (starts, errors)
        pitches = [48, 52, 55, 60, 64, 67, 50, 53, 57, 62, 65, 69, 52, 55, 59, 64, 67, 71]
        for i, (at, hz) in enumerate(starts):
            assert abs(at-starts[0][0]-(i//6)*.5)<.001 and abs(hz-440*2**((pitches[i]-69)/12))<.001, starts
        page.evaluate('closeTriplet()')
        page.on("dialog", lambda d: d.accept())
        click('triplet')
        assert page.evaluate('tripletCheck()') == [3, [[1, 2, 'slur', 1, 1, 1]], 0]
        assert 'スラー' in page.inner_text('#notice')
        assert not errors, errors
        print(width, "T04 member slurs, save, undo/redo, XML, wraps, Web Audio OK", flush=True)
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
                    check(browser, "http://127.0.0.1:"+str(server.server_port), width, height)
                browser.close()
        finally:
            server.shutdown()
