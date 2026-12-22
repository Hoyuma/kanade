r"""T02. Compare exact synthetic events and Studio MIDI onsets. Never
send the original nested tuplets to Studio. Run from an isolated folder
with python tools/verify_tuplet_studio.py C:\workspace.
"""
from collections import Counter
from fractions import Fraction
import functools
import http.server
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
from xml.etree import ElementTree as ET

from verify_repeat_midi import ROOT, STUDIO, MAKE, PPQ, Static, midi_starts

GENERATE = r"""
import {tone,changeLength,xml} from './app/score.mjs';
import {createScore,record,readRecord,newMeasure} from './app/document.mjs';
import {splitGroup} from './app/rhythm.mjs';
import {nestedXML} from './app/tuplet-studio.mjs';
import {playbackCopy} from './app/studio-copy.mjs';
const run=(first,rest,depth)=>{
  const b=[tone(31,8)];
  splitGroup(b,0,...first);
  for(let i=1;i<depth;i++)splitGroup(b,i,...rest);
  for(const [i,n] of b.entries())n.p=28+i%7;
  return b;
};
const a=run([5,4],[3,2],2);
for(const n of a)n.chord=[{p:39,a:0}];
a[1].chord[0].tie=true;
const b=run([5,4],[3,2],2);
changeLength([b],0,1,.5);
const c=run([2,2],[2,2],8);
const d=run([5,4],[3,2],3);
const e=run([5,4],[3,2],4);
const f=run([14,16],[3,2],2);
const bars=[a,b,c,d,e,f];
const score=createScore({title:'T02',part:'Piano',genre:'',bass:false,concert:'',bars});
for(const [i,m] of score.measures.entries())m.layers={2:newMeasure([tone(18+i,8)],i+1,'4/4',false).events};
const original=xml(score);
const rendered=playbackCopy(readRecord(structuredClone(record(score))));
if(!nestedXML(original)||nestedXML(rendered.xml)||original!==xml(score))throw Error('Unsafe nested conversion');
console.log(JSON.stringify({original,rendered}));"""


def timeline(text, allow_nested=False):
    """Check each voice's onset, pitch and exact sounding duration.
    Resolve written ties across any generated divisions of a single note.
    """
    measures = []
    div = None
    for m in ET.fromstring(text).findall("part/measure"):
        at = prev = 0
        held, depth, ends = {}, Counter(), {}
        sounding = []
        for e in m:
            if e.tag == "attributes" and e.find("divisions") is not None:
                div = int(e.findtext("divisions"))
            if e.tag not in ("note", "backup"):
                continue
            duration = Fraction(int(e.findtext("duration")), div)
            assert duration > 0
            if e.tag == "backup":
                at -= duration
                assert at >= 0
                continue
            voice = int(e.findtext("voice", "1"))
            onset = prev if e.find("chord") is not None else at
            if e.find("chord") is None:
                assert onset == ends.get(voice, 0)
                prev = onset
                at = ends[voice] = onset+duration
            for bracket in e.findall("notations/tuplet"):
                depth[voice] += 1 if bracket.get("type") == "start" else -1
                assert depth[voice] >= 0 and (allow_nested or depth[voice] <= 1)
            if e.find("rest") is not None:
                continue
            pitch = 12*(int(e.findtext("pitch/octave"))+1)+int(e.findtext("pitch/alter", "0"))+(
                0, 2, 4, 5, 7, 9, 11)["CDEFGAB".index(e.findtext("pitch/step"))]
            key = (voice, pitch)
            ends_here = e.find('tie[@type="stop"]') is not None
            assert (key in held) == ends_here
            if ends_here:
                note = held.pop(key)
                assert note[2]+note[3] == onset
                note[3] += duration
            else:
                note = [voice, pitch, onset, duration]
                sounding.append(note)
            if e.find('tie[@type="start"]') is not None:
                held[key] = note
        assert not held and not any(depth.values()) and ends == {1: 4, 2: 4}, (ends, len(measures))
        measures.append(sorted(sounding))
    return measures


def reimport(expected, before, after):
    """Read both files in a disposable real DOM, without adopting a copy."""
    from playwright.sync_api import sync_playwright
    check = """async text=>{
      const {ensemble}=await import('/ensemble.mjs');
      const {ensemblePlan}=await import('/ensemble-play.mjs');
      const {isPlayback}=await import('/studio-copy.mjs');
      const score=ensemble(text);
      if(!isPlayback(score.index))throw Error('unmarked audition');
      const plan=ensemblePlan(score,0,5,undefined,60);
      if(plan.more||Math.abs(plan.seconds-24)>1e-9)throw Error('duration changed');
      return plan.sounds.map(([t,hz,len])=>[t,Math.round(69+12*Math.log2(hz/440)),len]);
    }"""
    target = sorted((pitch, float(4*i+onset), float(duration)*.98)
                    for i, bar in enumerate(expected) for _, pitch, onset, duration in bar)
    serve = functools.partial(Static, directory=str(ROOT/"app"))
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), serve) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        origin = "http://127.0.0.1:"+str(server.server_port)
        try:
            with sync_playwright() as driver:
                browser = driver.chromium.launch(channel="msedge", headless=True)
                page = browser.new_page(service_workers="block")
                page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin+"/") else r.abort())
                page.goto(origin+"/score.mjs")
                for text in (before, after):
                    notes = sorted((p, t, duration) for t, p, duration in page.evaluate(check, text))
                    assert len(target) == len(notes)
                    assert all(a == b and abs(t-u) < 1e-9 and abs(x-y) < 1e-9
                               for (a, t, x), (b, u, y) in zip(target, notes))
                browser.close()
        finally:
            server.shutdown()
    print("Kanade reimport: exact attacks and scheduled durations", len(target))


def verify(folder):
    result = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", GENERATE], cwd=ROOT))
    original, rendered = result["original"], result["rendered"]
    expected = timeline(original, True)
    assert timeline(rendered["xml"]) == expected and len(expected) == 6
    # No original file is written. The production bridge independently
    # refuses nested MusicXML and permits the one-way audition only.
    (folder/"input.json").write_text(json.dumps(rendered), encoding="utf8")
    subprocess.run(["node", "--input-type=module", "-e", MAKE, str(folder)], cwd=ROOT, check=True, timeout=240)
    score, = folder.glob("MuseScore/*/*/score.mscz")
    back = score.with_name("baseline.musicxml").read_text(encoding="utf8")
    assert timeline(back) == expected, "Studio changed written durations"
    reimport(expected, rendered["xml"], back)
    subprocess.run([STUDIO, "-o", folder/"play.mid", score], cwd=folder, check=True, timeout=30,
                   capture_output=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    compare_midi(folder, expected)


def compare_midi(folder, expected):
    played = midi_starts((folder/"play.mid").read_bytes())
    labels = ["chord-tie", "mixed-rest", "eight-level", "three-level", "four-level", "14-in-16"]
    mismatch = []
    report = {}
    for i, bar in enumerate(expected):
        want = sorted((PPQ*at, pitch) for _, pitch, at, _ in bar)
        observed = [(tick-i*4*PPQ, pitch) for tick, pitch in played if i*4*PPQ <= tick < (i+1)*4*PPQ]
        exact = (Counter(want) & Counter(observed)).total()
        # Keep rational accuracy as the acceptance test. SMF cannot
        # encode fractional ticks; diagnose half-up rounding separately.
        quantized = sorted((int(at+Fraction(1, 2)), n) for at, n in want)
        rounded = (Counter(quantized) & Counter(observed)).total()
        pitch_ok = [n for _, n in want] == [n for _, n in observed]
        delta = max(abs(w[0]-o[0]) for w, o in zip(want, observed)) if pitch_ok else None
        if observed != want:
            mismatch.append(labels[i])
        report[labels[i]] = dict(expected=want, observed=observed, exact=exact,
                                  pitch_order=pitch_ok, max_ticks=delta, nearest_ticks=rounded,
                                  fractional=sum(at.denominator != 1 for at, _ in want))
        print(labels[i], "events", len(want), "played", len(observed),
              "exact", exact, "nearest tick", rounded, "pitch order", pitch_ok, "max tick error", delta)
    (folder/"report.json").write_text(json.dumps(report, default=str), encoding="utf8")
    assert len(played) == sum(len(v["observed"]) for v in report.values())
    if mismatch:
        raise SystemExit("MIDI differs: "+", ".join(mismatch))


if __name__ == "__main__":
    work = Path(sys.argv[1]).resolve()
    if not __debug__ or not work.is_dir() or work.is_relative_to(ROOT):
        raise ValueError("Enable assertions and choose a work directory outside Git")
    output = Path(tempfile.mkdtemp(dir=work, prefix="n08-tuplet-studio-"))
    print(output, flush=True)
    verify(output)
