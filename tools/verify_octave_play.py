r"""A06 independent sounding checks of detached Studio playback copies.
python -B tools/verify_octave_play.py --self-test
python -B tools/verify_octave_play.py SCRATCH [case names ...]
Only synthetic files. Real Studio requires an exclusive slot.
"""
import argparse
import functools
import http.server
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
from xml.etree import ElementTree as ET

from verify_member_studio import CASES, GENERATE, ROOT, STUDIO, Static, compare, render, midi_starts, exact, expected
from verify_repeat_midi import READ, PPQ

NAMES = ["upper", "lower", "opposed", "four", "together", "transpose", "chromatic", "before", "grace"]
SPECIAL = """async grace=>{
 const {tone}=await import('/score.mjs');
 const {newMeasure,createScore,record}=await import('/document.mjs');
 const {setOctave}=await import('/octaves.mjs');
 const c=createScore({title:'A06 audit',part:'Piano',genre:'',concert:'',bass:false,
   bars:[[{...tone(31,8),a:1,chord:[{p:33,a:-1,tie:true}]}],
         [{...tone(31,8),a:0,chord:[{p:33,a:-1}]}],[tone(32,8)]]});
 for(const [i,m] of c.measures.entries()){
   m.fifths=1;m.chromatic=-2;m.diatonic=-1;
   m.layers={2:newMeasure([tone(21+i,8)],i+1,'4/4',false).events};
 }
 if(grace){
   c.bars[0][0].grace=1;
   c.bars[2][0].graces=[{p:31,a:1,type:'eighth',long:false,after:false},
                         {p:33,a:-1,type:'eighth',long:false,after:grace==='grace'}];
 }
 setOctave(c.bars.flat(),1);
 setOctave(c.measures.map(m=>m.layers[2][0]),-1,2);
 c.measures[0].repeatStart=true;c.measures[2].repeatEnd=2;
 return record(c).musicxml;
}"""
AUDITION = """async raw=>{
 const {indexMusic,projectVoices}=await import('/exchange.mjs');
 const {createScore,record}=await import('/document.mjs');
 const {playbackCopy}=await import('/studio-copy.mjs');
 const c=createScore({...projectVoices(indexMusic(raw)).music,genre:'',concert:''});
 const before=JSON.stringify(record(c)),copy=playbackCopy(c);
 if(before!==JSON.stringify(record(c)))throw Error('source changed');
 return copy;
}"""


def special(grace):
    # MIDI written F#4, Ab4 (tied), F natural, G4. Instrument -2,
    # upper 8va, lower 8vb. Whole bars are exactly 1920 ticks.
    attacks = []
    for origin in (0, 12*PPQ):
        attacks.extend([(origin, 34), (origin+4*PPQ, 36), (origin+8*PPQ, 38)])
        attacks.extend([(origin+4*PPQ, 75), (origin+8*PPQ+(PPQ if grace == 'before' else PPQ//2 if grace else 0), 77)])
        offset = origin+(PPQ//2 if grace else 0)
        attacks.extend([(offset, 76), (offset, 78)])
        if grace:
            attacks.extend([(origin, 77), (origin+8*PPQ, 76), (origin+(8*PPQ+PPQ//2 if grace == 'before' else 12*PPQ-PPQ//2), 78)])
    return sorted(attacks)


def trial(page, name, folder):
    if name in CASES:
        spec = CASES[name]
        raw = page.evaluate(GENERATE, spec)["edition"]["xml"]
        plan = expected(**spec)["attacks"]
        sequence = list(range(1, 3*len(spec["lines"])+1))
    else:
        grace = name if name != "chromatic" else False
        raw = page.evaluate(SPECIAL, grace)
        plan, sequence = special(grace), [1, 2, 3]*2
    if name in ("together", "grace"):
        # The lowest C2 falls to C0. This pitch exists under an octave
        # direction but would be out of range as a written note in Kanade.
        # Studio 4.7.8 was also observed moving an after-grace to voice 2.
        reason, label = (("後打音", "after-grace ownership") if name == "grace"
                         else ("オクターブ線の実音を確定できません", "C0"))
        from playwright.sync_api import Error
        try:
            page.evaluate(AUDITION, raw)
        except Error as exc:
            if reason not in str(exc):
                raise
            print(name, "held before conversion:", label, flush=True)
            if folder:
                d = folder/name
                d.mkdir()
                (d/"written.musicxml").write_text(raw, encoding="utf8")
            return {"held": label, "unassessed": len(plan), "ok": False}
        raise AssertionError("Unexpected playback copy: "+label)
    play = page.evaluate(AUDITION, raw)
    assert play["playback"] == sequence
    detached = play["xml"]
    expected_shifts = 8 if name == "transpose" else 0
    assert len(ET.fromstring(detached).findall(".//octave-shift")) == expected_shifts
    order = list(range(1, len(sequence)+1))
    for text, route in ((raw, sequence), (detached, order)):
        local = page.evaluate(READ, {"text": text, "ppq": PPQ})
        diff = compare(plan, [tuple(item) for item in local["attacks"]])
        assert local["order"] == route and exact(diff), (name, diff)
    print(name, "source and playback copy", len(plan), "attacks OK", flush=True)
    if not folder:
        return
    d = folder/name
    report = render(page, d, play, plan, order)
    (d/"written.musicxml").write_text(raw, encoding="utf8")
    if "midi" in report:
        actual = midi_starts((d/"played.mid").read_bytes())
        for index, key in enumerate(("tick", "key")):
            report[key] = compare([n[index] for n in plan], [n[index] for n in actual])
        report["actual"] = actual
        baseline, = d.glob("MuseScore/*/*/baseline.musicxml")
        doc = ET.parse(baseline)
        report["version"] = doc.findtext("identification/encoding/software")
        report["shifts"] = len(doc.findall(".//octave-shift"))
        print(name, "MIDI pitch-only / timing-only", report["key"]["correct"],
              report["tick"]["correct"], "of", len(plan), flush=True)
    report["ok"] = (report.get("version") == "MuseScore Studio 4.7.8" and
                    report.get("shifts") == expected_shifts and report.get("studio") == order and
                    report.get("returned") == order and exact(report.get("midi")) and exact(report.get("restored")))
    return report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("parent", type=Path, nargs="?")
    parser.add_argument("names", nargs="*")
    args = parser.parse_args()
    parent = (args.parent or Path(tempfile.gettempdir())).resolve()
    if not __debug__ or not set(args.names) <= set(NAMES) or not parent.is_dir() or any((p/".git").exists() for p in (parent,*parent.parents)) or parent.is_relative_to(ROOT):
        parser.error("Enable assertions, choose a local scratch directory and named synthetic cases")
    if not args.self_test and not STUDIO.is_file():
        parser.error("Studio required")
    folder = None if args.self_test else Path(tempfile.mkdtemp(dir=parent, prefix="n08-octave-play-"))
    print(folder or "local self-test", flush=True)
    from playwright.sync_api import sync_playwright
    results = {}
    with tempfile.TemporaryDirectory(dir=parent, prefix="n08-play-dist-") as dist:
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
                    for name in args.names or NAMES:
                        results[name] = trial(page, name, folder)
                        if folder:
                            (folder/"report.json").write_text(json.dumps(results, ensure_ascii=False, default=str), encoding="utf8")
                    browser.close()
            finally:
                server.shutdown()
    if folder and (failed := [name for name, report in results.items() if not report["ok"]]):
        raise SystemExit("Studio mismatch or held: "+", ".join(failed))


if __name__ == "__main__":
    main()
