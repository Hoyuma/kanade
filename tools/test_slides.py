"""I03/I04, T07, T11, T12. Run after a build. Serve only the local application."""
import functools
import http.server
import os
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

from test_notation_touch import FIXTURE, Static

DIST = Path(os.environ.get("KANADE_DIST", "dist"))
SLIDES = """
window.slideFixture=()=>{
 replayFixture();tick=loop=false;
 c.measures=c.measures.slice(0,3);
 for(const [i,m] of c.measures.entries()){
   delete m.signs;delete m.jumpMode;delete m.repeatStart;delete m.repeatEnd;
   m.events=[{...tone([28,30,31][i],8),id:'n-'+crypto.randomUUID()}];
   m.layers={2:[{...tone([33,32,31][i],8),id:'n-'+crypto.randomUUID()}]};
 }
 c.measures[0].repeatStart=true;
 c.measures[0].repeatEnd=2;
 goto(0,0);render();
};
const ramp=AudioParam.prototype.exponentialRampToValueAtTime;
AudioParam.prototype.exponentialRampToValueAtTime=function(value,when){
 if(window.slideAudio&&value>10)slideAudio.push([freqs.get(this),value,when]);
 return ramp.call(this,value,when);
};
window.slideStatus=async()=>{
 const {record,readRecord}=await import('/document.mjs');
 const {indexMusic,projectVoices}=await import('/exchange.mjs');
 const r=record(c),copy=readRecord(structuredClone(r)),imported=projectVoices(indexMusic(r.musicxml)).music;
 return [!!copy.bars[0][0].glide,copy.measures[0].layers[2][0].delivery==='slide',
   !!imported.bars[0][0].glide,imported.attributes[0].layers[2][0].delivery==='slide'];
};
window.slideInterchange=async()=>{
 const {record,createScore}=await import('/document.mjs');
 const {indexMusic,projectVoices,project}=await import('/exchange.mjs');
 const {ensemble,changePart}=await import('/ensemble.mjs');
 const {ensembleGraphic}=await import('/ensemble-view.mjs');
 const {ensemblePlan}=await import('/ensemble-play.mjs');
 const {playbackCopy}=await import('/studio-copy.mjs');
 const check=(ok,message)=>{if(!ok)throw Error(message)};
 const raw=record(c).musicxml;
 const importScore=text=>createScore({concert:'',genre:'',...projectVoices(indexMusic(text)).music});
 const back=importScore(raw);
 check(record(back).musicxml.includes('<glissando type="stop" number="5"'),'missing conventional end');
 check(record(back).musicxml.includes('<slide type="stop" number="6"'),'missing slide end');
 const full=ensemble(raw);
 for(const serial of [0,1,2,3]){
   let held=false;
   try{changePart(full,serial,41,0)}catch{held=true}
   check(held,'unguarded ensemble edit');
 }
 for(const [i,edge] of ['start','stop'].entries()){
   const svg=ensembleGraphic(full,i);
   const dom=new DOMParser().parseFromString(svg,'image/svg+xml');
   check(dom.querySelectorAll('[data-slide][data-edge="'+edge+'"]').length===2,'bad assembly '+edge);
 }
 const linear=playbackCopy(c);
 check(linear.playback.join()==='1,1,2,3','wrong route');
 check(!importScore(linear.xml).bars[0][0].glide,'wrong audition first pass');
 const projection=(session,last)=>ensemblePlan(session,0,last).sounds.map(s=>[s[0],s[1],s[5].glideTo]);
 check(JSON.stringify(projection(full,2))===JSON.stringify(projection(ensemble(linear.xml),3)),'unfolded audition');
 check(record(c).musicxml===raw,'changed original');
 for(const [k,malformed] of [
   raw.replace('stop" number="5"','stop" number="7"'),
   raw.replace('start" number="6"','start" number="17"'),
   raw.replace('start" number="5"','start" number="5" beats="3"'),
   raw.replace('<glissando type="stop" number="5"/>',''),
   raw.replace('<slide type="stop"','<slide type="continue"'),
   raw.replaceAll(/<slide [^>]*\\/>/g,tag=>'<technical>'+tag+'</technical>'),
   raw.replace('line-type="solid"','line-type="dashed"'),
   raw.replace('<slide type="start"','<slide type="start"/><slide type="start"')
 ].entries()){
   check(malformed!==raw,'missing malformed fixture');
   const index=indexMusic(malformed),voice=[1,4,5,7].includes(k)?'2':'1';
   const lane=[...index.lanes.keys()].find(key=>index.lanes.get(key).voice===voice);
   check(lane,'missing test lane');
   let held=false;
   try{project(index,lane)}catch{held=true}
   check(held,'accepted malformed slide '+k);
   held=false;
   try{ensemble(malformed)}catch{held=true}
   check(held,'accepted malformed ensemble '+k);
   if(voice==='2'){
     const preview=projectVoices(index);
     check(preview.summary.includes('声部2は原文で確認')&&preview.music.attributes.every(m=>!m.layers?.[2]),'unflagged malformed lane');
   }else{
     held=false;
     try{importScore(malformed)}catch{held=true}
     check(held,'accepted malformed primary '+k);
   }
 }
};
"""


def check(browser, origin, width, height):
    touch = width < 1440
    context = browser.new_context(viewport={"width": width, "height": height}, has_touch=touch,
                                  service_workers="block")
    try:
        errors = []
        page = context.new_page()
        page.set_default_timeout(7000)
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin+"/") else r.abort())
        page.route(origin+"/main.mjs", lambda r: r.fulfill(content_type="text/javascript",
                   body=(DIST/"main.mjs").read_text(encoding="utf8")+FIXTURE+SLIDES))
        page.goto(origin)
        page.wait_for_selector('[data-do="commands"]')
        page.evaluate("slideFixture()")

        def click(selector):
            item = page.locator(selector).first
            item.tap() if touch else item.click()

        click('.families [data-do="family:11"]')
        click('.voice-strip [data-do="playingTech"]')
        click('#playingTech [name="glide"]')
        click('#playingTech .prime')
        assert page.evaluate('slideStatus()') == [True, False]*2
        click('.voice-strip [data-do="lane:2"]')
        click('.voice-strip [data-do="playingTech"]')
        page.select_option('#playingTech [name="delivery"]', 'slide')
        click('#playingTech .prime')
        assert page.evaluate('slideStatus()') == [True, True]*2
        click('[data-do="undo"]:visible')
        assert page.evaluate('slideStatus()') == [True, False]*2
        click('[data-do="redo"]:visible')
        assert page.evaluate('slideStatus()') == [True, True]*2
        page.evaluate('slideInterchange()')
        page.evaluate("window.turnAudio=[]; window.slideAudio=[]")
        click('.play')
        page.evaluate("""()=>new Promise(resolve=>{
          const until=performance.now()+4500;
          function poll(){if(turnAudio.length>=8||performance.now()>until)resolve();else requestAnimationFrame(poll)}
          poll();
        })""")
        starts, ramps = page.evaluate('[turnAudio,slideAudio]')
        assert len(starts) == 8 and len(ramps) == 2, (starts, ramps)
        assert sorted((round(a), round(b)) for a, b, _ in ramps) == [(262, 330), (440, 392)], ramps
        assert all(abs(end-starts[0][0]-.99) < .001 for _, _, end in ramps), (starts, ramps)
        assert not errors, errors
        print(width, "slide + glissando, undo/redo, XML, ensemble, validation, Web Audio OK", flush=True)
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
