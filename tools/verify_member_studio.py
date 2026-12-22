r"""A04/A06. Compare synthetic editing, real Studio exports and MIDI.

python -B tools/verify_member_studio.py --self-test
python -B tools/verify_member_studio.py SCRATCH [case names ...]
Exclusive Studio required except for --self-test. No received files are read.
The note-on test does not establish legato envelopes or printed collision freedom.
"""
import argparse
import functools
import http.server
import json
import os
from fractions import Fraction
from pathlib import Path
import subprocess
import tempfile
import threading
from xml.etree import ElementTree as ET

from verify_repeat_midi import ROOT, PPQ, STUDIO, Static, compare, render, midi_starts

BAR = PPQ*4
TRIADS = [(0, 4, 7), (2, 5, 9), (4, 7, 11)]
CASES = {
    "control": dict(roots=[72, 60, 48, 36]),
    "member": dict(roots=[72, 60, 48, 36], links=True),
    "melody": dict(roots=[60], links=True),
    "octaves": dict(roots=[60], lines=[[1], [-1], [2], [-2]]),
    "transpose": dict(roots=[60], lines=[[1], [-1], [2], [-2]], transpose=-2),
    "upper": dict(roots=[60, 36], lines=[[1, 0]]),
    "lower": dict(roots=[72, 48], lines=[[0, -1]]),
    "opposed": dict(roots=[60, 48], lines=[[1, -1]]),
    "four": dict(roots=[60, 60, 48, 48], lines=[[2, 1, -1, -2]]),
    "together": dict(roots=[72, 60, 48, 36], links=True, lines=[[2, 1, -1, -2]]),
}
GENERATE = """async ({roots,lines,links,transpose})=>{
 const {tone,xml}=await import('/score.mjs');
 const {setOctave}=await import('/octaves.mjs');
 const {setSlur}=await import('/model.mjs');
 const {newMeasure,createScore,finishEdit,record,readRecord}=await import('/document.mjs');
 const {studioCopy,studioNavigation}=await import('/studio-copy.mjs');
 const {nestedXML}=await import('/tuplet-studio.mjs');
 const count=3*(lines?.length??1);
 const events=(v,i)=>{
   const p=7*(roots[v]/12-1)+i%3;
   return [{...tone(p,8),chord:[{p:p+2,a:0},{p:p+4,a:0}]}];
 };
 const c=createScore({title:'A04 A06',part:'Piano',genre:'',concert:'',bass:false,
   bars:Array.from({length:count},(_,i)=>events(0,i))});
 for(const [i,m] of c.measures.entries()){
   if(roots.length>1)m.layers=Object.fromEntries(roots.slice(1).map((_,v)=>
     [v+2,newMeasure(events(v+1,i),i+1,'4/4',false).events]));
   if(transpose)m.chromatic=transpose;
   if(i%3)m.breakBefore=i%3===1?'system':'page';
 }
 const original=structuredClone(c),prior=record(c).musicxml;
 for(const v of roots.keys()){
   const rows=v===0?c.bars:c.measures.map(m=>m.layers[v+1]);
   const [a,b,d]=rows.flat();
   if(links){
     if(!v){
       setSlur(rows,a,b,1,2);
       setSlur(rows,b,d,0,1);
       setSlur(rows,a,d,2,0);
     }else setSlur(rows,a,d,2,1);
   }
   if(lines)for(const [k,values] of lines.entries())if(values[v])setOctave(rows.slice(k*3,k*3+3).flat(),values[v],v+1);
 }
 finishEdit(c,original);
 const stored=structuredClone(record(c)),restored=readRecord(stored),ready=studioCopy(xml(restored));
 if(ready.unknown||nestedXML(ready.text)||stored.musicxml!==xml(restored))throw Error('unsafe interchange');
 return {prior,edition:{xml:ready.text,navigation:studioNavigation(restored.measures)}};
}"""
PROJECT = """async text=>{
 const {indexMusic,projectVoices}=await import('/exchange.mjs');
 const {createScore,record,readRecord}=await import('/document.mjs');
 const {spans,members}=await import('/model.mjs');
 const {midi}=await import('/score.mjs');
 const {music}=projectVoices(indexMusic(text));
 const c=readRecord(structuredClone(record(createScore({genre:'',concert:'',...music}))));
 const display=[],links=[];
 for(const v of [1,2,3,4]){
   const rows=v===1?c.bars:c.measures.map(m=>m.layers?.[v]??[]);
   const all=rows.flat(),map=rows.flatMap((b,i)=>b.map(()=>i+1));
   for(const [k,n] of all.entries())for(const t of members(n))
     display.push([map[k],v,n.r?-1:midi(t),n.octave??0]);
   for(const [a,b,type,from=0,,to=0] of spans(rows)){
     if(type==='slur')links.push([map[a],v,midi(members(all[a])[from]),map[b],v,midi(members(all[b])[to])]);
   }
 }
 return {display,links};
}"""


def expected(roots, lines=None, links=False, transpose=0):
    """Independent pitches in MIDI semitones; no Kanade parser in this oracle."""
    notes, display, attack, shifts, slurs = [], [], [], [], []
    for group, delta in enumerate(lines or [[0]*len(roots)]):
        for voice, (root, octaves) in enumerate(zip(roots, delta, strict=True), 1):
            for j, chord in enumerate(TRIADS):
                bar = group*3+j+1
                for degree in chord:
                    pitch = root+degree+12*octaves
                    notes.append((bar, voice, pitch, 0, BAR, transpose))
                    display.append((bar, voice, root+degree, octaves))
                    attack.append(((bar-1)*BAR, pitch+transpose))
            if octaves:
                size = 15 if abs(octaves) == 2 else 8
                shifts.extend([(3*group*BAR, voice, "down" if octaves > 0 else "up", size, voice),
                               (3*(group+1)*BAR, voice, "stop", size, voice)])
            if links:
                if voice == 1:
                    slurs.extend([(1, voice, root+4, 2, voice, root+9),
                                  (2, voice, root+2, 3, voice, root+7),
                                  (1, voice, root+7, 3, voice, root+4)])
                else:
                    slurs.append((1, voice, root+7, 3, voice, root+7))
    edges = []
    for a, v, p, b, w, q in slurs:
        shift = 12*lines[0][v-1] if lines else 0
        edges.extend([(a, v, p+shift, "start"), (b, w, q+shift, "stop")])
    return dict(notes=notes, display=display, attacks=sorted(attack), shifts=shifts, links=slurs, edges=edges)


def notation(text):
    doc = ET.fromstring(text)
    part, = doc.findall("part")
    notes, shifts, edges = [], [], []
    # A missing voice in a multi-voice score is staff-wide, not voice 1.
    unspecified = "0" if len({n.findtext("voice", "1") for n in part.findall("measure/note")}) > 1 else "1"
    div = None
    trans = 0
    for i, m in enumerate(part.findall("measure"), 1):
        pos = 0
        last = {}
        for el in m:
            if el.tag == "attributes":
                if el.find("divisions") is not None:
                    div = int(el.findtext("divisions"))
                if el.find("transpose") is not None:
                    trans = int(el.findtext("transpose/chromatic"))+12*int(el.findtext("transpose/octave-change", "0"))
            elif el.tag == "direction":
                tick = (i-1)*BAR+pos+Fraction(int(el.findtext("offset", "0"))*PPQ, div)
                for mark in el.findall("direction-type/octave-shift"):
                    shifts.append((tick, int(el.findtext("voice", unspecified)), mark.get("type"),
                                   int(mark.get("size", "8")), int(mark.get("number", "1"))))
            elif el.tag in ("note", "backup", "forward"):
                length = Fraction(int(el.findtext("duration"))*PPQ, div)
                if el.tag != "note":
                    pos += -length if el.tag == "backup" else length
                    continue
                voice = int(el.findtext("voice", "1"))
                if el.find("chord") is None:
                    last[voice] = pos
                    pos += length
                pitch = -1
                if el.find("pitch") is not None:
                    pitch = 12*(int(el.findtext("pitch/octave"))+1)+Fraction(el.findtext("pitch/alter", "0"))
                    pitch += (0, 2, 4, 5, 7, 9, 11)["CDEFGAB".index(el.findtext("pitch/step"))]
                notes.append((i, voice, pitch, last[voice], length, trans))
                for tag in el.findall("notations/slur"):
                    edges.append((i, voice, pitch, tag.get("type")))
    if len(edges) != len(doc.findall(".//slur")) or len(shifts) != len(doc.findall(".//octave-shift")):
        raise ValueError("Misplaced endpoint")
    return dict(notes=notes, shifts=shifts, edges=edges)


def exact(diff):
    return diff is not None and not diff["missed"] and not diff["extra"]


def inspect_xml(page, text, oracle):
    report = {}
    try:
        for key, row in notation(text).items():
            report[key] = compare(oracle[key], row)
    except Exception as exc:
        report["unreadable"] = str(exc)[:300]
    try:
        for key, row in page.evaluate(PROJECT, text).items():
            report[key] = compare(oracle[key], [tuple(item) for item in row])
    except Exception as exc:
        report["held"] = str(exc)[:300]
    report["ok"] = all(exact(report.get(k)) for k in ("notes", "display", "edges", "shifts", "links"))
    return report


def metrics(report):
    return {key: [v["correct"], len(v["missed"]), len(v["extra"])] for key, v in report.items()
            if isinstance(v, dict) and "correct" in v}


def run(page, name, spec, folder):
    oracle = expected(**spec)
    control = expected(roots=spec["roots"], transpose=spec.get("transpose", 0),
                       lines=[[0]*len(spec["roots"]) for _ in spec.get("lines", [0])])
    generated = page.evaluate(GENERATE, spec)
    edition = generated["edition"]
    prior, before = inspect_xml(page, generated["prior"], control), inspect_xml(page, edition["xml"], oracle)
    assert prior["ok"] and before["ok"], (name, prior, before)
    print(name, "local before/after edits OK", metrics(before), flush=True)
    if folder is None:
        return
    d = folder/name
    order = list(range(1, 3*len(spec.get("lines", [0]))+1))
    result = render(page, d, edition, oracle["attacks"], order)
    result.update(expected=oracle, prior=prior, before=before)
    (d/"prior.musicxml").write_text(generated["prior"], encoding="utf8")
    if "midi" in result:
        baseline, = d.glob("MuseScore/*/*/baseline.musicxml")
        text = baseline.read_text(encoding="utf8")
        result["version"] = ET.fromstring(text).findtext("identification/encoding/software")
        actual = midi_starts((d/"played.mid").read_bytes())
        result["ticks"] = compare([t for t, _ in oracle["attacks"]], [t for t, _ in actual])
        result["actual"] = actual
        result["after"] = inspect_xml(page, text, oracle)
        print(name, result["version"], metrics(result["after"]), result["after"].get("held", "")[:130], flush=True)
    result["ok"] = (result.get("version") == "MuseScore Studio 4.7.8" and
                    result.get("after", {}).get("ok", False) and result.get("studio") == order and
                    result.get("returned") == order and exact(result.get("midi")) and exact(result.get("restored")))
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("parent", type=Path, nargs="?")
    parser.add_argument("names", nargs="*")
    args = parser.parse_args()
    if not __debug__ or not set(args.names) <= CASES.keys():
        parser.error("Enable assertions and specify available synthetic cases")
    parent = (args.parent or Path(tempfile.gettempdir())).resolve()
    if not parent.is_dir() or any((p/".git").exists() for p in (parent,*parent.parents)) or parent.is_relative_to(ROOT) or not args.self_test and not STUDIO.is_file():
        parser.error("An isolated workspace outside Git and an existing Studio are required")
    folder = None if args.self_test else Path(tempfile.mkdtemp(dir=parent, prefix="n08-member-studio-"))
    print(folder or "local self-test", flush=True)
    from playwright.sync_api import sync_playwright
    results = {}
    with tempfile.TemporaryDirectory(dir=parent, prefix="n08-member-dist-") as dist:
        subprocess.run(["node", "tools/build.mjs"], cwd=ROOT, env={**os.environ, "KANADE_DIST": dist}, check=True)
        serve = functools.partial(Static, directory=dist)
        with http.server.ThreadingHTTPServer(("127.0.0.1", 0), serve) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            origin = "http://127.0.0.1:"+str(server.server_port)
            try:
                with sync_playwright() as driver:
                    browser = driver.chromium.launch(channel="msedge", headless=True)
                    page = browser.new_page(service_workers="block")
                    page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin+"/") else r.abort())
                    page.goto(origin+"/score.mjs")
                    for name in args.names or CASES:
                        results[name] = run(page, name, CASES[name], folder)
                        if folder:
                            (folder/"report.json").write_text(json.dumps(results, ensure_ascii=False, default=str), encoding="utf8")
                    browser.close()
            finally:
                server.shutdown()
    if folder and (failed := [name for name, data in results.items() if not data["ok"]]):
        raise SystemExit("Studio mismatch or held: "+", ".join(failed))


if __name__ == "__main__":
    main()
