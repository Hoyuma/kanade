"""Offline T14. Run after npm run build using Python with Playwright.
Pass the interpreter containing Yui as the only argument. Uses existing
MuseScore, Audiveris and Chrome installations. No physical score or account.
"""
from fractions import Fraction
import functools
import hashlib
import http.server
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
from xml.etree import ElementTree as ET
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
GENERATE = """import {study,xml} from './app/score.mjs';import {createScore} from './app/document.mjs';
 const bars=study(false),style=process.argv[1];
 for(const [i,b] of bars.entries())for(const [j,t] of b.entries()){
   t.a=0;t.dyn='';t.p=31+(i*2+j+1)%6;
 }
 if(style==='pages')bars.push(...structuredClone(bars));
 const x=createScore({bars,part:'vn',title:'Exercise',bass:false,genre:'',concert:''});
 if(style==='pages'){
  x.measures[8].breakBefore='page';
  x.measures[10].repeatStart=true;x.measures[11].repeatEnd=8;
 }else if(style==='coda'){
  for(const [i,k] of ['segno','tocoda','dalsegno','coda'].entries())x.measures[4+i].signs={[k]:'1'};
  x.measures[6].jumpMode='coda';
 }else{
   x.measures[2].repeatStart=true;x.measures[3].repeatEnd=style==='two'?2:8;
 }
 console.log(xml(x))"""
CHECK = """async payload=>{
 const {createScore,digest,uid,readRecord,record}=await import('/document.mjs');
 const {parse,xml,study}=await import('/score.mjs');
 const {prepareReview,recordReview,reviewAudit}=await import('/rehearsal.mjs');
 const {jobBase,reviewCoverage,resultData}=await import('/jobs.mjs');
 const {confirmedOnly,withoutReceipt}=await import('/partial-review.mjs');
 const {itinerary}=await import('/route.mjs');
 const c=createScore({title:'Synthetic',concert:'test',genre:'test',part:'vn',bass:false,bars:study(false,true)});
 c.sourceId=uid('s');c.sourceHash=payload.hash;c.file={name:'synthetic.pdf',size:payload.size};
 const data=resultData(payload.data);
 const spec={version:c.sourceId,hash:c.sourceHash,revision:uid('e'),id:uid('job'),song:c.id,targets:[],base:await jobBase(c),op:'transcribe'};
 const music=parse(data.xml),next=await prepareReview(c,{spec,state:'done'},music,data);
 const coverage=reviewCoverage(data,next.measures.length);
 if(confirmedOnly(c,next,coverage)!==null)throw Error('unsafe confirmation');
 const hash=await digest(new Blob([data.xml])),resultHash=await digest(new Blob([JSON.stringify(data)]));
 const receipt={id:spec.id,attempt:1,remote:false,hash,resultHash,editionHash:await withoutReceipt(next)};
 let blocked=false;try{recordReview(next,spec,receipt,coverage,false)}catch{blocked=true}
 if(!blocked)throw Error('missing consent');
 recordReview(next,spec,receipt,coverage,true);
 const restored=readRecord(structuredClone(record(next)));
 const {add,length}=await import('/rhythm.mjs');
 const tones=b=>JSON.stringify(b.map(m=>{
   let start=[0,1];
   return m.map(n=>{
     const len=length(n),row=[n.p,n.a,!!n.r,start,len];
     start=add(start,len);
     return row;
   });
 }));
 const marks=score=>score.measures.flatMap((m,i)=>[
   ...Object.keys(m.signs??{}).sort(),
   ...(m.repeatStart?['begin']:[]),
   ...(m.repeatEnd?['end','count='+m.repeatEnd]:[])
 ].map(key=>(i+1)+'/'+key));
 const read=text=>createScore({...parse(text),genre:'test',part:'vn',title:'test',concert:'test'});
 const order=s=>itinerary(s.measures).map(v=>v.index+1).join(',');
 const original=read(payload.original);
 const expectedMarks=marks(original);
 const stages={omr:read(data.xml),restored,xml:read(xml(restored)),studio:read(payload.round)};
 if(payload.played)stages.final=read(payload.played);
 for(const [stage,value] of Object.entries(stages)){
   const present=marks(value);
   const missed=expectedMarks.filter(k=>!present.includes(k)),extra=present.filter(k=>!expectedMarks.includes(k));
   if(missed.length||extra.length)throw Error(stage+' navigation missed '+missed+' extra '+extra);
   if(tones(value.bars)!==tones(original.bars))throw Error(stage+' incorrect pitches, rests, rational onsets or durations');
   if(order(value)!==order(original))throw Error('incorrect route '+order(value));
 }
 if(!reviewAudit(restored).unverified)throw Error('missing pending');
 return [order(restored),next.measures.length,restored.bars.flat().length,coverage.local.size,reviewAudit(restored).unverified,blocked,!!payload.round,
   {marks:expectedMarks,xml:xml(restored),navigation:restored.measures.some(m=>m.signs?.dalsegno)?
     restored.measures.map(({signs,jumpMode})=>({signs,jumpMode})):undefined}];
}"""
WORKER = """
from test_jobs import adapters, run
from pathlib import Path
import json, subprocess, sys
d = Path(sys.argv[1])
def convert(before, after):
    subprocess.run([adapters.executable('musescore', {}), '-o', d/after, d/before],
                   cwd=d, check=True, timeout=90, stdout=subprocess.DEVNULL,
                   creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
convert('in.musicxml', 'in.pdf')
if sys.argv[2] == "scan":
    import pypdfium2 as pdf
    with pdf.PdfDocument(d/'in.pdf') as original, pdf.PdfDocument.new() as scan:
        page = original[0]
        w, h = page.get_size()
        bitmap = page.render(scale=4)
        flat = scan.new_page(w, h)
        obj = pdf.PdfImage.new(scan)
        obj.set_bitmap(bitmap)
        obj.set_matrix(pdf.PdfMatrix().scale(w, h))
        flat.insert_obj(obj)
        flat.gen_content()
        scan.save(d/'image.pdf')
    with pdf.PdfDocument(d/'image.pdf') as check:
        assert check[0].get_textpage().count_chars() == 0
    (d/'in.pdf').write_bytes((d/'image.pdf').read_bytes())
answer = run(dict(spec=dict(op='transcribe', pages='1-2' if sys.argv[2]=='pages' else '1')), (d/'in.pdf').read_bytes())[-1]
if 'result' not in answer:
    raise RuntimeError('Recognition failed')
data = answer['result']
(d/'data.json').write_text(json.dumps(data), encoding='utf8')
(d/'out.musicxml').write_text(data['xml'], encoding='utf8')
convert('out.musicxml', 'out.mscz')
convert('out.mscz', 'round.musicxml')
"""


STUDIO = """
import {muse} from './tools/muse.mjs';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
const folder=process.argv[1],data=JSON.parse(await readFile(join(folder,'edition.json'),'utf8'));
const item=await muse(folder,{song:'synthetic',mode:'make',...data});
if(data.navigation&&!item.visits)throw Error('missing playback check');
"""
TIMELINE = """
from test_jobs import adapters
import subprocess,sys
from pathlib import Path
d=Path(sys.argv[1])
score,=d.glob('MuseScore/*/*/score.mscz')
for suffix in ('mpos','musicxml'):
    subprocess.run([adapters.executable('musescore', {}),'-o',d/('played.'+suffix),score],
                   check=True, cwd=d, timeout=90, stdout=subprocess.DEVNULL,
                   creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
"""


def written_events(raw):
    """Read MusicXML cursors directly, independently of the app duration model."""
    result = []
    parts = ET.fromstring(raw).findall("part")
    assert len(parts) == 1
    divisions = None
    for i, bar in enumerate(parts[0].findall("measure")):
        cursor = Fraction(0)
        for node in bar:
            if node.tag == "attributes" and node.find("divisions") is not None:
                divisions = Fraction(node.findtext("divisions"))
                assert divisions > 0
            if node.tag not in ("forward", "backup", "note"):
                continue
            duration = Fraction(node.findtext("duration")) / divisions
            assert duration > 0
            if node.tag == "note":
                # The single-voice fixture contains no chords, grace notes or cues.
                assert all(node.find(k) is None for k in ("chord", "grace", "cue", "unpitched"))
                pitch = None if node.find("rest") is not None else (
                    node.findtext("pitch/step"), Fraction(node.findtext("pitch/alter", "0")),
                    int(node.findtext("pitch/octave")))
                result.append((i, cursor, duration, pitch))
            cursor += -duration if node.tag == "backup" else duration
            assert cursor >= 0
        assert cursor == 4
    return result


class Static(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def verify(page, kind, python):
    with tempfile.TemporaryDirectory(prefix="kanade-navigation-") as temp:
        d = Path(temp)
        source = subprocess.check_output(["node", "--input-type=module", "-e", GENERATE, kind], cwd=ROOT)
        for label in ("8 times", "8 volte", "合計8回"):
            if kind == label:
                assert source.count("×8".encode()) == 1
                source = source.replace("×8".encode(), label.encode())
        (d/"in.musicxml").write_bytes(source)
        subprocess.run([python, "-c", WORKER, temp, kind], check=True, cwd=ROOT/"tools", timeout=420)
        raw = (d/"in.pdf").read_bytes()
        payload = {
            "original": source.decode(), "round": (d/"round.musicxml").read_text(encoding="utf8"),
            "data": json.loads((d/"data.json").read_text(encoding="utf8")),
            "hash": hashlib.sha256(raw).hexdigest(), "size": len(raw),
        }
        result = page.evaluate(CHECK, payload)
        expected = [1, 2] + [3, 4]*8 + [5, 6, 7, 8] if kind != "coda" else [1,2,3,4,5,6,7,5,6,8]
        if kind == "pages":
            expected = list(range(1,9)) + [i+8 for i in expected]
        assert result[0] == ",".join(map(str, expected))
        assert result[1:3] == ([16, 64] if kind == 'pages' else [8, 32]) and result[3] and all(result[4:])
        (d/'edition.json').write_text(json.dumps(result[-1]), encoding='utf8')
        subprocess.run(['node', '--input-type=module', '-e', STUDIO, temp], cwd=ROOT, check=True, timeout=240)
        subprocess.run([python, '-c', TIMELINE, temp], cwd=ROOT/'tools', check=True, timeout=120)
        payload["played"] = (d/"played.musicxml").read_text(encoding="utf8")
        assert page.evaluate(CHECK, payload)[:3] == result[:3]
        baseline = written_events(source)
        for stage, candidate in (("omr", payload["data"]["xml"]), ("edition", result[-1]["xml"]),
                                 ("round", payload["round"]), ("final", payload["played"])):
            assert written_events(candidate) == baseline, (kind, stage)
        events = ET.parse(d/'played.mpos').findall('.//event')
        assert [int(e.get('elid'))+1 for e in events] == expected
        assert all(int(a.get('position')) < int(b.get('position')) for a, b in zip(events, events[1:]))
        print(kind, len(expected), 'visits', result[3], 'pending, Studio timeline OK',
              result[-1]['marks'], 'missing 0, extra 0')


def main(python):
    serve = functools.partial(Static, directory=str(ROOT/"dist"))
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), serve) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        origin = "http://127.0.0.1:" + str(server.server_port)
        try:
            with sync_playwright() as tools:
                browser = tools.chromium.launch(channel="chrome", headless=True)
                page = browser.new_page(service_workers="block")
                page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin+"/") else r.abort())
                page.goto(origin)
                for kind in ("coda", "pages", "8 times", "8 volte", "合計8回", "scan", "eight"):
                    verify(page, kind, python)
                browser.close()
        finally:
            server.shutdown()


if __name__ == "__main__":
    main(str(Path(sys.argv[1]).resolve()))
