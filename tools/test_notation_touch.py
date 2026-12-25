"""Chrome touch / mouse regression for a long route and a cross-bar chord.
Run after npm run build. Only an isolated browser receives this fixture.
"""
import functools
import http.server
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

FIXTURE = """
window.notationFixture=()=>{
 stop();c=demo(0);items=[c];ready=false;tab='desk';view='edit';start=at=j=0;undo=[];redo=[];
 Object.assign(u,{workspace:'correct',layout:'reflow',mode:'select',lane:1,laneIndex:0,
     route:false,expand:true,afterJump:false,palette:true,rehearse:null,rate:100});
 for(const m of c.measures.slice(0,2)){
   const e={...tone(30,8),id:'n-'+crypto.randomUUID(),chord:[{p:34,a:0,id:'n-'+crypto.randomUUID()}]};
   m.layers={2:[e]};
 }
 c.measures[0].repeatStart=true;c.measures[5].repeatEnd=10000;
 c.measures[3].signs={segno:'A'};c.measures[6].signs={dalsegno:'A'};
 render();
};
// Observe the oscillator's actual frequency automation, without replacing synthesis.
const freqs=new WeakMap(),setHz=AudioParam.prototype.setValueAtTime;
AudioParam.prototype.setValueAtTime=function(value,when){
 freqs.set(this,value);return setHz.call(this,value,when);
};
const startOsc=OscillatorNode.prototype.start;
OscillatorNode.prototype.start=function(when){
 const r=startOsc.call(this,when);
 if(window.turnAudio)turnAudio.push([when,freqs.get(this.frequency)]);
 return r;
};
window.replayFixture=()=>{
 stop();c=demo(0);items=[c];start=at=j=0;undo=[];redo=[];bpm=240;tick=loop=false;
 Object.assign(u,{workspace:'correct',layout:'reflow',mode:'select',lane:1,laneIndex:0,route:false,expand:true,rangeId:null,palette:true,rehearse:null,rate:200,afterJump:false});
 c.measures=c.measures.slice(0,4);
 for(const [i,m] of c.measures.entries())m.events=[{...tone(28+i,8),id:'n-'+crypto.randomUUID()}];
 c.measures[0].repeatStart=true;
 c.measures[1].repeatEnd=2;
 c.measures[2].signs={fine:'yes'};
 c.measures[3].signs={dacapo:'yes'};c.measures[3].jumpMode='fine';
 goto(1,0);render();
};
window.replayState=async()=>{
 const {record,readRecord}=await import('/document.mjs'),{parse}=await import('/score.mjs');
 const {indexedRoute}=await import('/route.mjs');
 const r=record(c),bars=readRecord(r).measures,back=parse(r.musicxml);
 const route=indexedRoute(bars);
 return [bars[1].repeatAfterJump,back.attributes[1].repeatAfterJump,
       Array.from({length:route.length},(_,i)=>route.at(i).index+1)];
};
window.memberState=async()=>{
 const {record,readRecord}=await import('/document.mjs'),{indexMusic,projectVoices}=await import('/exchange.mjs');
 const saved=record(c),actual=readRecord(saved).measures,returned=projectVoices(indexMusic(saved.musicxml)).music.attributes;
 return [actual,returned].flatMap(ms=>ms.slice(0,2).map(m=>m.layers[2][0].chord[0].a));
};
window.fanFixture=()=>{
 stop();c=demo(0);items=[c];start=at=j=0;undo=[];redo=[];bpm=120;tick=loop=false;
 Object.assign(u,{workspace:'correct',layout:'reflow',mode:'select',lane:1,laneIndex:0,route:false,rangeId:null,palette:true,rehearse:null,rate:100});
 const line=p=>[1,1,1,1,4].map((d,i)=>({...tone(p,d),id:'n-'+crypto.randomUUID(),beam:['begin','continue','continue','end'][i]}));
 c.measures=c.measures.slice(0,1);c.measures[0].events=line(28);c.measures[0].layers={2:line(33)};
 render();
};
window.fanStatus=async()=>{
 const {record,readRecord}=await import('/document.mjs');
 const {projectVoices,indexMusic}=await import('/exchange.mjs');
 const saved=record(c),song=readRecord(saved),back=projectVoices(indexMusic(saved.musicxml)).music;
 return [song.measures[0].events[0].fan,song.measures[0].layers[2][0].fan,back.bars[0][0].fan,back.attributes[0].layers[2][0].fan];
};
window.turnFixture=()=>{
 window.turnAudio=[];tick=false;
 stop();c=demo(0);items=[c];start=at=j=0;undo=[];redo=[];bpm=240;loop=false;
 Object.assign(u,{workspace:'practice',layout:'page',page:1,mode:'select',lane:1,route:false,expand:true,
     stand:false,whole:false,afterJump:false,palette:false,rehearse:null,rate:200});
 for(const [i,m] of c.measures.entries()){
   m.regions=[region({page:i<4?1:2,x:.1+.4*(i%2),y:.18+.28*(Math.floor(i/2)%2),w:.39,h:.18})];
   m.events=[{...tone(30+i,8),id:'n-'+crypto.randomUUID()}];
 }
 c.measures[2].signs={segno:'A'};c.measures[3].signs={tocoda:'A'};
 c.measures[6].signs={dalsegno:'A'};c.measures[6].jumpMode='coda';
 c.measures[7].signs={coda:'A'};
 render();
 window.turnTrace=[];
 const track=()=>{
   if(currentVisit&&turnTrace.at(-1)?.[0]!==currentVisit.offset){
     const head=page.querySelector('.sounding');
     turnTrace.push([currentVisit.offset,u.page,head?.getAttribute('data-play'),currentVisit.label]);
   }
   if(playing||!turnTrace.length)requestAnimationFrame(track);
 };
 requestAnimationFrame(track);
 window.turnDone=()=>!playing&&!!turnTrace.length;
};
window.printFixture=()=>{
 u.cols=4;u.rows=4;u.openRests=true;
 c.measures[4].breakBefore='page';c.measures[4].breakManual=true;
 travel();
};
window.figureFixture=()=>{
 stop();c=demo(0);items=[c];start=at=j=0;undo=[];redo=[];
 Object.assign(u,{workspace:'correct',layout:'reflow',mode:'select',lane:1,rangeId:null,route:false,palette:true});
 c.measures[0].events=[tone(31,1),tone(34,2),tone(30,1),tone(30,4,true)].map(n=>({...n,id:'n-'+crypto.randomUUID()}));
 render();
};
window.spanFixture=()=>{
 figureFixture();
 const rows=[[tone(29,4),tone(30),tone(31)],[tone(32),tone(34),tone(33,4,true)],[tone(33,4,true),tone(35,4)]];
 for(const [i,row] of rows.entries()){
   c.measures[i].events=row.map(n=>({...n,id:'n-'+crypto.randomUUID()}));
 }
 c.measures[2].breakBefore='page';u.cols=2;u.rows=4;
 goto(0,1);render();
};
window.spanStatus=()=>[c.bars[1][2].motif,c.bars[2][0].p,c.bars[2].length,at,j];
window.polyFixture=()=>{
 figureFixture();
 const id=()=> 'n-'+crypto.randomUUID();
 c.measures[0].layers=Object.fromEntries([2,3,4].map(v=>[v,[
    {...tone(20+v,8),id:id(),chord:[{id:id(),p:25+v,a:1}]}
 ]]));
 c.measures[1].events=[{...tone(30,8,true),id:id()}];
 goto(1,0);render();
};
window.voiceFigure=()=>{
 figureFixture();
 c.measures[0].layers={3:[tone(21,1),tone(22,1),tone(30,2,true),tone(24,4)].map(n=>({...n,id:'n-'+crypto.randomUUID()}))};
 render();
};
window.voiceState=()=>[c.bars[0].length,c.measures[0].layers[3].map(n=>n.r?0:n.p),u.lane,u.laneIndex,c.measures[0].layers[3][2].motif];
window.polyStatus=()=>[c.measures[1].pattern,c.bars[1][0].p,
 ...[2,3,4].map(v=>c.measures[1].layers?.[v]?.[0].chord[0].p)];
window.figureStatus=()=>[c.bars[0].length,c.bars[0][3].motif,j];
window.expressionFixture=()=>{
 stop();c=demo(0);items=[c];start=at=0;j=1;undo=[];redo=[];
 Object.assign(u,{workspace:'correct',layout:'reflow',mode:'select',lane:1,laneIndex:0,route:false,palette:true});
 c.measures[0].events=[30,31,32,33].map(p=>({...tone(p),id:'n-'+crypto.randomUUID()}));
 render();
};
window.harmonyFixture=()=>{
 window.turnAudio=[];Object.assign(n(),{harmony:'C/E',p:28,a:0,figures:'6 #4 n3'});c.measures[0].chromatic=0;
 render();
};
window.expressionStatus=async()=>{
 const {record,readRecord}=await import('/document.mjs');
 const e=readRecord(record(c)).bars[0][1];
 return [e.inline?.clef,e.inline?.meter,e.inline?.fifths,e.graces?.length,e.mute,e.delivery];
};
window.notationStatus=()=>[!!c.measures[0].layers[2][0].chord[0].tie,
 !!c.measures[0].layers[2][0].tie,currentVisit?.offset];
"""


# A page opens about 100 modules at once; the default backlog of 5 refuses some.
http.server.ThreadingHTTPServer.request_queue_size = 128


class Static(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check(browser, origin, width, height):
    touch = width < 1440
    ctx = browser.new_context(viewport={"width": width, "height": height}, has_touch=touch, service_workers="block")
    try:
        errors = []
        page = ctx.new_page()
        page.set_default_timeout(6000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin+"/") else r.abort())
        page.route(origin+"/main.mjs", lambda r: r.fulfill(content_type="text/javascript",
                   body=Path("dist/main.mjs").read_text(encoding="utf8")+FIXTURE))
        page.goto(origin)
        page.wait_for_selector('[data-do="commands"]')
        page.evaluate("notationFixture()")

        def click(selector):
            item = page.locator(selector).first
            item.tap() if touch else item.click()

        def route():
            # スマホの校訂には再生の帯がない。開いた演奏順は校訂欄の代わりに出るので、その「閉じる」で閉じる
            if page.locator('.transport').count(): return click('.transport [data-do="route"]')
            if page.locator('.route-panel').count(): return click('.route-panel [data-do="route"]')
            click('.families [data-do="family:3"]'); click('[data-do="route"]:visible')

        click('.families [data-do="family:11"]')
        click('.voice-strip [data-do="lane:2"]')
        click('.voice-strip [data-do="memberTie:1"]')
        assert page.evaluate("notationStatus().slice(0,2)") == [True, False], (page.inner_text("#notice"), errors, page.evaluate("notationStatus()"))
        click('[data-do="undo"]:visible')
        assert not page.evaluate("notationStatus()[0]")
        click('[data-do="redo"]:visible')
        assert page.evaluate("notationStatus()[0]")
        click('.voice-strip [data-do="memberPitch"]')
        page.select_option('#memberPitch [name=member]', '1')
        page.select_option('#memberPitch [name=alter]', '5')
        click('#memberPitch .prime')
        assert page.locator('#memberPitch').is_visible()
        click('#memberPitch [name=chain]')
        click('#memberPitch .prime')
        def members():
            return page.evaluate("memberState()")
        assert members()==[.5]*4, (errors,page.inner_text('#notice'))
        click('[data-do="undo"]:visible')
        assert members()==[0]*4
        click('[data-do="redo"]:visible')
        assert members()==[.5]*4
        route()
        seek = page.locator(".route-seek")
        seek.get_by_label("検索小節").fill("4")
        seek.get_by_label("通過回数").fill("10002")
        click(".route-seek button")
        assert "ありません" in seek.locator("output").inner_text(), (seek.inner_text(), seek.locator("input").evaluate_all("items=>items.map(i=>i.value)"), errors)
        seek.get_by_label("通過回数").fill("9999")
        click(".route-seek button")
        assert page.evaluate("document.activeElement.closest('.visit').dataset.offset") == "59991"
        click(".visit:focus-within button")
        page.locator(".route-now", has_text="9999/10000").first.wait_for(state="attached")
        assert page.evaluate("notationStatus()[2]") == 59991
        assert not errors, errors
        click(".play")
        assert page.evaluate("""async () => {
          const {commands}=await import('/workspace.mjs');
          return commands('シミーレ').includes('data-do="words:simile"') &&
            commands('音型反復','繰り返しとジャンプ').includes('data-do="figureRepeat"') &&
            !commands('simile','音高').includes('data-do="words:simile"');
        }""")
        page.evaluate("replayFixture()")
        click('.families [data-do="family:3"]')
        click('.palette [data-do="routeEdit"]')
        page.select_option('#editRoute [name=replay]','yes')
        click('#editRoute .prime')
        replay = [True, True, [1,2,1,2,3,4,1,2,1,2,3]]
        assert page.evaluate("replayState()")==replay, (errors,page.inner_text('#notice'))
        click('[data-do="undo"]:visible')
        assert page.evaluate("replayState()")==[None,None,[1,2,1,2,3,4,1,2,3]]
        click('[data-do="redo"]:visible')
        assert page.evaluate("replayState()")==replay
        page.evaluate("figureFixture()")
        click('.keybar [data-do="rangeSelect"]')
        click('[data-do="select:0:2"]')
        route()
        if not page.locator('.route-edit[open]').count():
            click('.route-edit summary')
        click('[data-do="figureRepeat"]')
        assert page.evaluate("figureStatus()") == [6, 3, 3], page.inner_text("#notice")
        route()
        if not page.locator('.route-edit[open]').count():
            click('.route-edit summary')
        click('[data-do="figureRepeat"]')
        assert page.evaluate("figureStatus()") == [6, None, 3]
        assert not errors, errors
        page.evaluate("spanFixture()")
        click('.keybar [data-do="rangeSelect"]')
        click('[data-do="select:1:1"]')
        route()
        if not page.locator('.route-edit[open]').count():
            click('.route-edit summary')
        click('[data-do="figureRepeat"]')
        assert page.evaluate("spanStatus()")==[4,32,3,1,2], (page.evaluate("spanStatus()"),page.inner_text("#notice"),errors)
        click('[data-do="undo"]:visible')
        assert page.evaluate("spanStatus()")==[None,33,2,1,1]
        click('[data-do="redo"]:visible')
        assert page.evaluate("spanStatus()")==[4,32,3,1,2]
        page.evaluate("voiceFigure()")
        click('.families [data-do="family:11"]')
        click('.voice-strip [data-do="lane:3"]')
        click('.keybar [data-do="rangeSelect"]')
        click('.lane-notes [data-do="laneSelect:1"]')
        route()
        if not page.locator('.route-edit[open]').count():
            click('.route-edit summary')
        click('[data-do="figureRepeat"]')
        expected_voice = [4,[21,22,21,22,24],3,2,2]
        assert page.evaluate("voiceState()") == expected_voice, (page.evaluate("voiceState()"),page.inner_text("#notice"),errors)
        click('[data-do="undo"]:visible')
        assert page.evaluate("voiceState()") == [4,[21,22,0,24],3,1,None]
        click('[data-do="redo"]:visible')
        assert page.evaluate("voiceState()") == expected_voice
        page.evaluate("polyFixture()")
        route()
        if not page.locator('.route-edit[open]').count():
            click('.route-edit summary')
        click('.route-panel [data-do="pattern:1"]')
        assert page.evaluate("polyStatus()") == [1, 31, 27, 28, 29], (page.inner_text("#notice"), errors)
        click('[data-do="undo"]:visible')
        assert page.evaluate("polyStatus()") == [None, 30, None, None, None]
        click('[data-do="redo"]:visible')
        assert page.evaluate("polyStatus()") == [1, 31, 27, 28, 29]
        page.evaluate("expressionFixture()")
        if not page.locator('.voice-strip').count(): click('.families [data-do="family:11"]')
        click('.voice-strip [data-do="inline"]')
        page.select_option('#inlineChange [name=clef]', "F")
        page.fill('#inlineChange [name=meter]', "3/8")
        page.fill('#inlineChange [name=fifths]', "-2")
        click("#inlineChange .prime")
        click('.voice-strip [data-do="graceRun"]')
        page.fill("#graces [name=lead]", "D4/16 C#4/8長")
        page.fill("#graces [name=tail]", "Eb4/32")
        click("#graces .prime")
        click('.voice-strip [data-do="playingTech"]')
        page.select_option("#playingTech [name=mute]", "cup")
        page.select_option("#playingTech [name=delivery]", "ghost")
        click("#playingTech .prime")
        saved_expr = ["F","3/8",-2,3,"cup","ghost"]
        assert page.evaluate("expressionStatus()") == saved_expr, (page.evaluate("expressionStatus()"),errors)
        click('[data-do="undo"]:visible')
        assert page.evaluate("expressionStatus()") == saved_expr[:4]+[None,None]
        click('[data-do="redo"]:visible')
        assert page.evaluate("expressionStatus()") == saved_expr
        page.evaluate("harmonyFixture()")
        click('.voice-strip [data-do="hearHarmony"]')
        page.wait_for_function('turnAudio.length>=8')
        assert page.evaluate("turnAudio.map(t=>Math.round(69+12*Math.log2(t[1]/440)))") == [52,60,64,67,60,69,66,64]
        page.evaluate("fanFixture()")
        click('.voice-strip [data-do="strokes"]')
        click('#strokes button[value="accel"]')
        click('.voice-strip [data-do="lane:2"]')
        click('.voice-strip [data-do="strokes"]')
        click('#strokes button[value="rit"]')
        assert page.evaluate("fanStatus()") == ["accel","rit"]*2, (page.evaluate("fanStatus()"),errors)
        click('[data-do="undo"]:visible')
        assert page.evaluate("fanStatus()") == ["accel",None]*2
        click('[data-do="redo"]:visible')
        assert page.evaluate("fanStatus()") == ["accel","rit"]*2
        page.evaluate("window.turnAudio=[]")
        click(".play")
        page.wait_for_function('turnAudio.length>=10')
        fan = page.evaluate("turnAudio")
        for freq, expected_ticks in ((261.626,[0,12,22,30,36]),(440,[0,6,14,24,36])):
            onsets = [t for t, hz in fan if abs(hz-freq)<.01]
            assert len(onsets)==5 and all(abs((t-fan[0][0])*36-k)<.01 for t,k in zip(onsets,expected_ticks)), fan
        page.evaluate("turnFixture()")
        click(".play")
        page.evaluate("""()=>new Promise(resolve=>{
            const until=performance.now()+15000;
            function poll(){if(turnDone()||performance.now()>until)resolve();else requestAnimationFrame(poll)}
            // CSP disallows string evaluation in the page. Assert completion separately.
            poll();
        })""")
        assert page.evaluate("turnDone()"), "D.S. playback did not stop at the end"
        trace=page.evaluate("turnTrace")
        expected=[1,2,3,4,5,6,7,3,4,8]
        assert [(i,p,h) for i,p,h,label in trace]==[
            (i,1 if m<=4 else 2,f"{m-1}-0") for i,m in enumerate(expected)], trace
        assert all(row[3].startswith(f"第{m}小節 ") for row,m in zip(trace,expected)),trace
        audio = page.evaluate("turnAudio")
        assert len(audio) == len(expected), audio
        for i, ((when, freq), measure) in enumerate(zip(audio, expected)):
            midi = [64, 65, 67, 69, 71, 72, 74, 76][measure-1]
            assert abs(freq - 440 * 2**((midi-69)/12)) < .001, audio
            assert abs(when - audio[0][0] - .5*i) < .001, audio
        page.evaluate("printFixture()")
        with page.expect_download(timeout=15000) as saved:
            click("#printScore")
        pdf = saved.value.path().read_bytes()
        assert pdf.startswith(b"%PDF") and pdf.count(b"/Type /Page ") == 2, len(pdf)
        import base64
        coverage = page.evaluate("""async encoded=>{
            const paper=await import('/paper.mjs');
            const bytes=Uint8Array.from(atob(encoded),s=>s.charCodeAt(0));
            await paper.openFile(new File([bytes],'synthetic.pdf',{type:'application/pdf'}));
            const ink=[];
            for(let p=1;p<=paper.pages();p++){
              const canvas=await paper.load(p);
              const {data}=canvas.getContext('2d').getImageData(0,canvas.height*.09,canvas.width,canvas.height*.3);
              let dark=0;
              for(let i=0;i<data.length;i+=4)if(data[i]<120)dark++;
              ink.push(dark);
            }
            paper.drop();return ink;
        }""",base64.b64encode(pdf).decode())
        assert len(coverage)==2 and min(coverage)>1000,coverage
        assert not errors, errors
        print(width, "member tie, undo/redo, seek 9999, play, stop, figure repeat, four voices D.S. page return, two voice beam timing, real Web Audio starts and PDF render OK", flush=True)
    finally:
        ctx.close()


if __name__ == "__main__":
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Static, directory="dist")) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as client:
                browser = client.chromium.launch(channel="chrome", headless=True)
                for width, height in [(1440, 960), (1180, 820), (820, 1180), (390, 844), (320, 700)]:
                    check(browser, "http://127.0.0.1:"+str(server.server_port), width, height)
                browser.close()
        finally:
            server.shutdown()
