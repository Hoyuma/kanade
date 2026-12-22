"""A05/E05. Real DOM, isolated synthetic score. No deployment or local vault."""
from pathlib import Path
import re

from playwright.sync_api import sync_playwright, expect

APP = Path(__file__).resolve().parents[1]/"app"
ORIGIN = "http://127.0.0.1:5178/"

SETUP = """async ()=>{
 const {createScore,newMeasure,record,readRecord,finishEdit}=await import('/document.mjs');
 const {tone}=await import('/score.mjs');
 const {inlineDialog}=await import('/inline.mjs');
 const c=createScore({part:'Piano',title:'T02',genre:'',concert:'',bass:false,
   bars:[[tone(28,4),tone(30),tone(31)],[tone(33,8)]]});
 const [m]=c.measures;
 m.layers={2:newMeasure([tone(24),tone(25),tone(26),tone(27)],1,'4/4',false).events,
   3:newMeasure([tone(38,8)],1,'4/4',false).events};
 m.events[2].inline={clef:'C3',fifths:0};
 const dlg=document.querySelector('dialog'),dialog=(title,content)=>{dlg.innerHTML=content;dlg.showModal()};
 window.before=structuredClone(record(c));
 inlineDialog({m,j:1,v:2,dlg,dialog,edit:fn=>{
   fn();finishEdit(c,window.before);
   window.saved=structuredClone(record(c));
   window.original=readRecord(window.before);
   window.song=readRecord(window.saved);
 }});
}"""

CHECK = """async ()=>{
 const {createScore,record}=await import('/document.mjs');
 const {xml}=await import('/score.mjs');
 const {inlineClicks}=await import('/inline.mjs');
 const {indexMusic,projectVoices,project,preserve,linkSource}=await import('/exchange.mjs');
 const {ensemble,ensembleXML,changePart}=await import('/ensemble.mjs');
 const {ensembleGraphic}=await import('/ensemble-view.mjs');
 const {ensemblePlan}=await import('/ensemble-play.mjs');
 const check=(ok,message)=>{if(!ok)throw Error(message)};
 const checkBar=m=>{
   const a=m.layers[2][1].inline,b=m.events[2].inline;
   check(a.clef==='F'&&a.meter==='3/8'&&a.fifths===1,'lost secondary owner');
   check(b.clef==='C3'&&b.fifths===0,'lost primary owner');
   check(String(inlineClicks(m))==='0,true,1,true,1.5,false,2,false,2.5,true,3,false,3.5,false','click timing');
   check(!m.layers[3][0].inline&&m.layers[3].length===1,'split or displaced a held note');
 };
 check(!original.measures[0].layers[2][1].inline,'mutated original');
 check(song.measures[0].layers[2][1].manual,'manual flag');
 checkBar(song.measures[0]);
 const raw=xml(song),index=indexMusic(raw),edition=projectVoices(index);
 check(raw===saved.musicxml,'save/restore');
 check(index.events.filter(e=>!e.i&&e.voice==='1').map(e=>e.fifths).join()==='0,1,0','backup key order');
 check(index.events.filter(e=>!e.i&&e.voice==='2').map(e=>e.fifths).join()==='0,1,1,0','shared key order');
 const back=createScore({genre:'',concert:'',...edition.music});
 checkBar(back.measures[0]);
 check(back.meters[1]==='4/4'&&!back.clefs[1]&&!back.measures[1].cLine,'bar restore');
 checkBar(createScore({genre:'',concert:'',...projectVoices(indexMusic(record(back).musicxml)).music}).measures[0]);
 const file=new Blob([raw]);
 await linkSource(back,file,edition);
 const restored=await preserve(back,file);
 checkBar(createScore({genre:'',concert:'',...projectVoices(indexMusic(restored)).music}).measures[0]);
 let held=false;
 try{project(index,'[0,"1","3"]',[8,8])}catch(e){held=e.message.includes('譜表変更')}
 check(held,'invented a new onset in a held note');
 const solo=project(index,'[0,"1","2"]',[8,8]).music;
 check(solo.bars[0][3].inline?.clef==='C3','lost aligned change in a single voice');
 const session=ensemble(raw);
 checkBar(session.sheets[0].measures[0]);
 const plan=ensemblePlan(session,0,1,undefined,60);
 check(plan.seconds===8&&plan.sounds.map(e=>e[0]).join()==='0,0,0,1,2,2,3,3,4','ensemble attack timing');
 const view=ensembleGraphic(session,0);
 const dom=new DOMParser().parseFromString(view,'image/svg+xml');
 check(dom.querySelectorAll('[data-inline]').length===2&&!view.includes('NaN'),'engraving');
 const marks=[...dom.querySelectorAll('[data-pick]')];
 const heads=[...dom.querySelectorAll('ellipse')];
 check(marks.length===8&&heads.length===8,'heads and targets');
 const root=dom.querySelector('svg svg');
 for(const circle of marks)check(heads.some(head=>
   Math.abs(+head.getAttribute('cx')+Number(root.getAttribute('x'))-Number(circle.getAttribute('cx')))<1e-6&&
   Math.abs(+head.getAttribute('cy')+Number(root.getAttribute('y'))-Number(circle.getAttribute('cy')))<1e-6),'wrong hit target');
 changePart(session,1,31,0);
 const edited=ensembleXML(session);
 const reread=ensemble(edited);
 checkBar(reread.sheets[0].measures[0]);
 check(reread.index.events[1].el.querySelector('accidental')?.textContent==='natural','missing natural');
 check(session.raw===raw,'changed the original');
 const changed=raw.replaceAll('<voice>2</voice>','<voice>5</voice>');
 held=false;
 try{projectVoices(indexMusic(changed))}catch(e){held=e.message.includes('投影外')}
 check(held,'discarded a change from an excluded voice');
 const empty=createScore({genre:'',concert:'',...edition.music});
 empty.measures[0].events=[{...empty.bars[0][0],slot:true,r:true,d:8}];
 empty.measures[0].endClef='C4';
 empty.measures[1].cLine=4;
 const emptyRaw=xml(empty);
 for(const first of [ensemble(emptyRaw).sheets[0].measures[0],projectVoices(indexMusic(emptyRaw)).music.attributes[0]]){
   check(first.endClef==='C4'&&first.layers[2][1].inline?.clef==='F','empty primary moved end clef');
 }
 const nested=structuredClone(saved);
 const {splitGroup}=await import('/rhythm.mjs');
 const mix=(await import('/document.mjs')).readRecord(nested),m=mix.measures[0];
 delete m.layers[2][1].inline;
 splitGroup(m.events,0,3,2);
 splitGroup(m.layers[2],0,3,2);
 m.layers[2][2].inline={fifths:-2,meter:'6/8',clef:'F'};
 const tuplets=projectVoices(indexMusic(xml(mix))).music;
 check(tuplets.attributes[0].layers[2][2].inline.fifths===-2,'triplet timing');
 const {inlineFifths}=await import('/inline.mjs');
 const t={...tuplets.attributes[0],events:tuplets.bars[0]};
 check(inlineFifths(t,1,0)===0&&inlineFifths(t,1,1)===-2,'shared fractional onset');
 const key='<attributes><key number="1"><fifths>2</fifths></key><clef><sign>C</sign><line>3</line></clef></attributes>';
 const top='<note><rest/><duration>2</duration><voice>1</voice><staff>1</staff></note>';
 const lower='<note><rest/><duration>4</duration><voice>5</voice><staff>2</staff></note>';
 const tail='<backup><duration>4</duration></backup>'+lower+'</measure>';
 const keyboardText='<score-partwise><part-list><score-part id="P"><part-name>Piano</part-name></score-part></part-list>'+
   '<part id="P"><measure number="1"><attributes><divisions>1</divisions>'+
   '<key><fifths>-1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves>'+
   '<clef><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>'+
   '<transpose number="2"><chromatic>-2</chromatic></transpose></attributes>'+top+key+top+tail+
   '<measure number="2">'+top+top+tail+'</part></score-partwise>';
 for(const spelling of ['01','+1']){
   const alt=keyboardText.replace('key number="1"','key number="'+spelling+'"')
     .replace('<clef><sign>C','<clef number="'+spelling+'"><sign>C')
     .replace('transpose number="2"','transpose number="+02"')
     .replaceAll('<staff>1<','<staff>'+spelling+'<');
   const test=indexMusic(alt);
   check(test.events.map(e=>e.fifths).join()==='-1,2,-1,2,2,-1','numeric key scope');
   check(test.events.map(e=>e.transpose).join()==='0,0,-2,0,0,-2','numeric transposition scope');
   const [a,b]=ensemble(alt).sheets;
   check(a.bars[0][1].inline.clef==='C3'&&b.clefs.every(f=>f),'numeric clef scope');
 }
 const voices='<note><rest/><duration>4</duration><voice>1</voice></note>'+
   '<backup><duration>4</duration></backup><attributes><clef><sign>G</sign><line>2</line></clef></attributes>'+
   '<note><rest/><duration>4</duration><voice>2</voice></note>';
 const rewind=keyboardText.split('<clef>')[0].replace('<staves>2</staves>','')+
   '</attributes>'+voices+'</measure><measure number="2">'+voices+'</measure></part></score-partwise>';
 const start=indexMusic(rewind);
 for(const lane of start.lanes.keys()){
   const music=project(start,lane).music;
   check(music.clefs.every(f=>!f)&&music.attributes.every(m=>!m.endClef),'initial clef treated as end clef');
 }
 const keyboard=indexMusic(keyboardText);
 check(keyboard.events.map(e=>e.fifths).join()==='-1,2,-1,2,2,-1','key leaked across staves');
 check(keyboard.events.map(e=>e.transpose).join()==='0,0,-2,0,0,-2','instrument change leaked across staves');
 const [upper,bass]=ensemble(keyboardText).sheets;
 check(upper.bars[0][1].inline.clef==='C3'&&upper.measures[1].cLine===3,'upper clef lost');
 check(bass.clefs.every(f=>f)&&bass.bars.flat().every(n=>!n.inline)&&!bass.measures[1].cLine,'upper clef leaked to bass');
}"""


def handle(route):
    name = route.request.url.removeprefix(ORIGIN)
    if not name:
        return route.fulfill(content_type="text/html", body='<!doctype html><meta charset=utf-8><dialog></dialog>')
    if re.fullmatch("[a-z-]+[.]mjs", name):
        return route.fulfill(content_type="text/javascript", path=str(APP/name))
    route.abort()


def exercise(browser, width, height):
    context = browser.new_context(viewport={"width": width, "height": height},
                                  has_touch=width < 1400, service_workers="block")
    context.route("**/*", handle)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.goto(ORIGIN)
    page.evaluate(SETUP)
    expect(page.locator("#inlineChange")).to_contain_text("全声部")
    page.locator("[name=clef]").select_option("F")
    page.locator("[name=fifths]").fill("1")
    page.locator("[name=meter]").fill("3/8")
    apply = page.locator("button.prime")
    if width >= 1400:
        apply.press("Enter")
    else:
        apply.tap()
    assert not errors, errors
    page.evaluate(CHECK)
    assert not errors, errors
    print(width, "three voices, saved state, XML, original, hit targets and ensemble OK")
    context.close()


if __name__ == "__main__":
    with sync_playwright() as tools:
        browser = tools.chromium.launch(channel="msedge", headless=True)
        for size in [(1440, 960), (1180, 820), (820, 1180), (390, 844), (320, 640)]:
            exercise(browser, *size)
        browser.close()
