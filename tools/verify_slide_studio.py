r"""I03/I04: synthetic whole notes crossing both edges of a repeat.

python tools/verify_slide_studio.py --self-test
python tools/verify_slide_studio.py C:\workspace [four bass]

Run the second command only with Studio exclusively available. Report
notation and discrete attacks separately. MIDI note-ons cannot establish
the shape of a continuous glide or the timbre heard in Studio.
"""
import argparse
from fractions import Fraction
import functools
import http.server
import json
from pathlib import Path
import tempfile
import threading
from xml.etree import ElementTree as ET

from verify_repeat_midi import ROOT, STUDIO, Static, PPQ, compare, render

BAR = 4 * PPQ
WRITTEN = [1, 2, 3, 4]
ORDER = [1, 2, 3, 2, 3, 2, 3, 4]
# Non-overlapping registers ensure simultaneous voices can be identified
# in SMF even if Studio assigns them to a common MIDI channel.
FIXTURES = {
    "four": [[72, 76, 74, 79], [69, 65, 67, 64], [60, 57, 59, 62], [50, 53, 48, 52]],
    "bass": [[36, 40, 38, 43]],
}
GENERATE = """async ({pitches,bass})=>{
 const {tone,xml}=await import('/score.mjs');
 const {newMeasure,createScore,record,readRecord}=await import('/document.mjs');
 const {studioNavigation,studioCopy,playbackCopy}=await import('/studio-copy.mjs');
 const {nestedXML}=await import('/tuplet-studio.mjs');
 const part=bass?'Electric bass':'Piano';
 const line=(v,i)=>{
   const key=pitches[v][i],step=[0,2,4,5,7,9,11].indexOf(key%12);
   if(step<0)throw Error('fixture requires natural notes');
   const n=tone(7*(Math.floor(key/12)-1)+step,8);
   if(i<3)Object.assign(n,bass||v%2?{delivery:'slide'}:{glide:true});
   if(bass)Object.assign(n,{string:3,fret:key-33});
   return [n];
 };
 const c=createScore({title:'T11',part,genre:'',concert:'',bass:false,bars:pitches[0].map((_,i)=>line(0,i))});
 for(const [i,m] of c.measures.entries()){
   if(bass)Object.assign(m,{staffKind:'TAB',tuning:[43,38,33,28]});
   else m.layers=Object.fromEntries([2,3,4].map(v=>[v,newMeasure(line(v-1,i),i+1,'4/4',false).events]));
 }
 c.measures[1].repeatStart=true;c.measures[2].repeatEnd=3;
 const saved=record(c),copy=readRecord(structuredClone(saved)),normal=studioCopy(xml(copy)),play=playbackCopy(copy);
 if(normal.unknown||nestedXML(normal.text)||nestedXML(play.xml)||saved.musicxml!==xml(copy))throw Error('unsafe interchange');
 return {normal:{xml:normal.text,navigation:studioNavigation(copy.measures)},play};
}"""
SCHEDULE = """async text=>{
 const {ensemble}=await import('/ensemble.mjs');
 const {ensemblePlan}=await import('/ensemble-play.mjs');
 const score=ensemble(text),plan=ensemblePlan(score,0,score.sizes.length-1,undefined,60);
 if(plan.more)throw Error('unexpected window');
 const midi=hz=>69+12*Math.log2(hz/440);
 const integer=x=>{if(Math.abs(x-Math.round(x))>1e-6)throw Error('off grid');return Math.round(x)};
 const events=plan.sounds.map(([t,hz,,vol,,style])=>[integer(t*480),integer(midi(hz)),
   style.glideTo?integer(midi(style.glideTo)):0]);
 return {order:plan.order.map(e=>e.index+1),events};
}"""


def oracle(name, bars):
    notes, ends, events = [], [], []
    for i, bar in enumerate(bars):
        starts = i+1 < len(bars) and bars[i+1] == bar+1
        stops = i > 0 and bars[i-1]+1 == bar
        for v, row in enumerate(FIXTURES[name], 1):
            pitch = row[bar-1]
            notes.append((i+1, v, pitch, 0, BAR, 3 if name == "bass" else 0, pitch-33 if name == "bass" else -1))
            tag = "slide" if name == "bass" or v % 2 == 0 else "glissando"
            for edge, enabled in [("start", starts), ("stop", stops)]:
                if enabled:
                    ends.append((i+1, v, pitch, tag, edge, 4+v))
            events.append((i*BAR, pitch, row[bar] if starts else 0))
    return notes, ends, sorted(events)


def notation(text):
    """Index by physical bar and voice, not by IDs or printed labels."""
    part, = ET.fromstring(text).findall("part")
    notes, ends = [], []
    divisions = None
    for i, m in enumerate(part.findall("measure"), 1):
        position = 0
        for el in m:
            if el.tag == "attributes" and el.find("divisions") is not None:
                divisions = int(el.findtext("divisions"))
            if el.tag not in ("note", "backup", "forward"):
                continue
            length = Fraction(int(el.findtext("duration")) * PPQ, divisions)
            if el.tag != "note":
                position += length if el.tag == "forward" else -length
                continue
            if el.find("chord") is not None:
                raise ValueError("Unexpected chord")
            v = int(el.findtext("voice", "1"))
            pitch = -1
            if el.find("pitch") is not None:
                pitch = (12*(int(el.findtext("pitch/octave"))+1)+Fraction(el.findtext("pitch/alter", "0")) +
                         (0, 2, 4, 5, 7, 9, 11)["CDEFGAB".index(el.findtext("pitch/step"))])
            string = int(el.findtext("notations/technical/string", "0"))
            fret = int(el.findtext("notations/technical/fret", "-1"))
            notes.append((i, v, pitch, position, length, string, fret))
            for tag in ("slide", "glissando"):
                for mark in el.findall("notations/"+tag):
                    ends.append((i, v, pitch, tag, mark.get("type", ""), int(mark.get("number", "1"))))
            position += length
    return notes, ends


def exact(value):
    return not value["missed"] and not value["extra"]


def inspect_xml(page, text, written, order, played):
    expected_notes, expected_ends, _ = written
    result = {}
    try:
        notes, ends = notation(text)
        result["notes"] = compare(expected_notes, notes)
        result["ends"] = compare(expected_ends, ends)
        # A renumbering is a strict difference, but distinct from a lost
        # line, a wrong voice or a change from glissando to string slide.
        result["ignoring_number"] = compare([e[:-1] for e in expected_ends], [e[:-1] for e in ends])
    except Exception as error:
        result["unreadable"] = str(error)[:400]
    try:
        actual = page.evaluate(SCHEDULE, text)
        result["order_ok"] = actual["order"] == order
        result["scheduled"] = compare(played, list(map(tuple, actual["events"])))
    except Exception as error:
        result["held"] = str(error)[:400]
    result["ok"] = result.get("order_ok", False) and "unreadable" not in result and all(
        exact(result[key]) for key in ("notes", "ends", "scheduled"))
    return result


def attacks_by_visit(planned, played):
    """Separate repeat returns and final arrivals from intervening extras."""
    visits = []
    for i, bar in enumerate(ORDER):
        expected = [(t, n) for t, n in planned if t == i*BAR]
        actual = [(t, n) for t, n in played if i*BAR <= t < (i+1)*BAR]
        visits.append(dict(bar=bar, visit=i+1, returning=bool(i and ORDER[i-1] == 3 and bar == 2),
                           **compare(expected, actual)))
    return visits


def steps_by_visit(played, actual):
    """Diagnose every chromatic step without forgiving extra note-ons.

    This fixture contains only whole notes. Intermediate notes belong to
    the open interval between attacks, including on repeat departures.
    """
    visits = []
    for i, bar in enumerate(ORDER):
        tick = i*BAR
        steps = []
        for start, key, target in played:
            if start == tick and target:
                step = 1 if target > key else -1
                steps.extend(range(key+step, target, step))
        middle = [key for start, key in actual if tick < start < tick+BAR]
        visits.append(dict(visit=i+1, bar=bar,
                           jumps=i+1 < len(ORDER) and ORDER[i+1] != bar+1,
                           **compare(steps, middle)))
    return visits


def count(diff):
    return (diff["correct"], len(diff["missed"]), len(diff["extra"])) if diff else "unassessed"


def run(page, name, mode, edition, folder):
    bars = ORDER if mode == "play" else WRITTEN
    expected = oracle(name, bars)
    _, _, played = oracle(name, ORDER)
    planned = [(t, n) for t, n, _ in played]
    order = list(range(1, len(ORDER)+1)) if mode == "play" else ORDER
    assert edition.get("playback") == (ORDER if mode == "play" else None)
    before = inspect_xml(page, edition["xml"], expected, order, played)
    label = name+"-"+mode
    assert before["ok"], (label, before)
    print(label, "input notes / endpoints / attacks / ramps", len(expected[0]), len(expected[1]),
          len(planned), sum(bool(e[2]) for e in played), flush=True)
    if mode == "normal":
        assert [i+1 for i, m in enumerate(edition["navigation"]) if m.get("slideDeparture")] == [3]
    if not folder:
        return
    d = folder/label
    result = render(page, d, edition, planned, order)
    result.update(input=before, physical=bars, expected_notes=expected[0], expected_ends=expected[1],
                  expected_events=played, pitch_bend="not assessed")
    if "midi" in result:
        from verify_repeat_midi import midi_starts
        actual = midi_starts((d/"played.mid").read_bytes())
        result["visits"] = attacks_by_visit(planned, actual)
        result["steps"] = steps_by_visit(played, actual)
        print(label, "intermediate notes on jump departures",
              [count(v) for v in result["steps"] if v["jumps"]], flush=True)
        path, = d.glob("MuseScore/*/*/baseline.musicxml")
        after = inspect_xml(page, path.read_text(encoding="utf8"), expected, order, played)
        result["after"] = after
        print(label, "correct/missing/extra:", {k: count(after.get(k)) for k in
              ("notes", "ends", "ignoring_number", "scheduled")}, "return attacks:",
              [count(v) for v in result["visits"] if v["returning"]], flush=True)
    result["ok"] = (result.get("after", {}).get("ok", False) and result.get("studio") == order and
                    result.get("returned") == order and exact(result["midi"]) and exact(result["restored"]))
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("parent", type=Path, nargs="?")
    parser.add_argument("names", nargs="*")
    args = parser.parse_args()
    if not __debug__ or not set(args.names) <= FIXTURES.keys():
        parser.error("Enable assertions. Choose four or bass.")
    folder = None
    if not args.self_test:
        if not args.parent or not args.parent.is_dir() or args.parent.resolve().is_relative_to(ROOT) or not STUDIO.is_file():
            parser.error("Studio and an isolated directory outside Git are required")
        folder = Path(tempfile.mkdtemp(dir=args.parent.resolve(), prefix="n08-slide-studio-"))
        print(folder, flush=True)
    # A duplicated note and an intermediate slide step cannot compensate
    # for a missing reattack, even if the total number of attacks agrees.
    sample = attacks_by_visit([(3*BAR, 60), (3*BAR, 64), (3*BAR, 67)],
                              [(3*BAR, 60), (3*BAR, 60), (3*BAR+1, 61)])
    assert sample[3]["returning"] and count(sample[3]) == (1, 2, 2)
    steps = steps_by_visit([(0, 59, 62), (BAR, 67, 64), (2*BAR, 64, 0)],
                           [(10, 60), (20, 61), (BAR+10, 66), (BAR+20, 65), (2*BAR+1, 65)])
    assert [count(v) for v in steps[:3]] == [(2, 0, 0), (2, 0, 0), (0, 0, 1)]
    assert steps[2]["jumps"] and not steps[1]["jumps"]
    from playwright.sync_api import sync_playwright
    serve = functools.partial(Static, directory=str(ROOT/"app"))
    results = {}
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), serve) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        origin = "http://127.0.0.1:"+str(server.server_port)
        try:
            with sync_playwright() as driver:
                browser = driver.chromium.launch(channel="msedge", headless=True)
                page = browser.new_page(service_workers="block")
                page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin+"/") else r.abort())
                page.goto(origin+"/score.mjs")
                for name in args.names or FIXTURES:
                    editions = page.evaluate(GENERATE, dict(pitches=FIXTURES[name], bass=name == "bass"))
                    for mode, edition in editions.items():
                        results[name+"-"+mode] = run(page, name, mode, edition, folder)
                        if folder:
                            (folder/"report.json").write_text(json.dumps(results, ensure_ascii=False, default=str), encoding="utf8")
                browser.close()
        finally:
            server.shutdown()
    if folder and (failed := [name for name, data in results.items() if not data["ok"]]):
        raise SystemExit("Studio mismatch or held: "+", ".join(failed))


if __name__ == "__main__":
    main()
