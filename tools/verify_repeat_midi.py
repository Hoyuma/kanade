r"""T07/T08. Synthetic scores only, native Studio playback and MIDI note-ons.

python tools/verify_repeat_midi.py C:\workspace [fixture names ...]
python tools/verify_repeat_midi.py --self-test
The output directory is unique. Close Studio first, including other CLI tests.
"""
import argparse
from collections import Counter
import functools
import http.server
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import zipfile
import shutil
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
STUDIO = Path(os.environ.get("KANADE_MUSESCORE", r"C:\Program Files\MuseScore 4\bin\MuseScore4.exe"))
# A triplet subdivides a beat into integral ticks. Studio's PPQ is checked independently.
PPQ = 480


def fixtures():
    """Each route is specified literally or by repeating a short expected passage.
    The oracle does not read the MusicXML or use the player to infer a route.
    """
    def box(labels, times=None):
        return dict(endingStart=labels, endingStop=labels,
                    **(dict(repeatEnd=times) if times else dict(endingType="discontinue")))

    def chain(first, name):
        return {first + i: dict(signs={tag: name}, **({"jumpMode": "coda"} if i == 2 else {}))
                for i, tag in enumerate(["segno", "tocoda", "dalsegno", "coda"])}

    start = dict(repeatStart=True)
    group = [1, 2] + [3, 4]*3 + [5, 6]
    nested = {1: start, 3: start, 4: dict(repeatEnd=3), 6: dict(repeatEnd=5)}
    alternate = {1: start, 3: box("1,3", 4), 4: box("2,4")}
    yield "count", 8, {2: start, 6: dict(repeatEnd=17)}, [1]+[2, 3, 4, 5, 6]*17+[7, 8], {}
    yield "nested", 8, nested, group*5+[7, 8], {}
    yield "volta", 6, alternate, [1, 2, 3, 1, 2, 4]*2+[5, 6], {}
    yield "volta3", 6, {1: start, 3: box("1,2", 3), 4: box("3")}, [1, 2, 3]*2+[1, 2, 4, 5, 6], {}
    yield "chains", 8, {**chain(1, "A"), **chain(5, "B")}, [1, 2, 3, 1, 2, 4, 5, 6, 7, 5, 6, 8], {}
    yield "segno", 8, {1: start, 3: dict(signs={"segno": "S"}), 4: dict(repeatEnd=3),
                        5: dict(signs={"fine": "yes"}), 7: dict(signs={"dalsegno": "S"}, jumpMode="fine")}, \
        [1, 2, 3, 4]*3+[5, 6, 7, 3, 4, 5], {}
    yield "capo", 8, {1: start, 2: dict(repeatEnd=2), 4: dict(signs={"fine": "yes"}),
                       7: dict(signs={"dacapo": "yes"}, jumpMode="fine")}, \
        [1, 2, 1, 2, 3, 4, 5, 6, 7, 1, 2, 3, 4], {}
    yield "replay", 8, {1: start, 2: dict(repeatEnd=3, repeatAfterJump=True),
                         4: dict(signs={"fine": "yes"}), 7: dict(signs={"dacapo": "yes"}, jumpMode="fine")}, \
        [1, 2]*3+[3, 4, 5, 6, 7]+[1, 2]*3+[3, 4], {}
    yield "replaymix", 8, {1: start, 2: dict(repeatEnd=3, repeatAfterJump=True),
                            3: start, 4: dict(repeatEnd=2, repeatAfterJump=False),
                            5: dict(signs={"fine": "yes"}), 7: dict(signs={"dacapo": "yes"}, jumpMode="fine")}, \
        [1, 2]*3+[3, 4]*2+[5, 6, 7]+[1, 2]*3+[3, 4, 5], {}
    yield "patterns", 18, {1: start, 17: dict(repeatEnd=3)}, list(range(1, 18))*3+[18], \
        dict(patterns=[[2, 1], [3, 1], [6, 2], [12, 4]], figures=16)
    # Both directions over an actual repeat boundary, including a tie into
    # the first bar and one out of the last. A return must attack afresh.
    yield "ties", 8, {2: start, 4: dict(repeatEnd=4)}, [1]+[2, 3, 4]*4+[5, 6, 7, 8], dict(ties=[1, 2, 4])
    yield "longrest", 8, {2: start, 3: dict(restSpan=3), 5: dict(repeatEnd=3)}, \
        [1]+[2, 3, 4, 5]*3+[6, 7, 8], {}
    sequence = list(range(7, 23))
    jump = [23, 24, 25, 23, 24, 26, 27, 28, 29, 27, 28, 30]
    yield "compound", 32, {**nested, 7: start, 22: dict(repeatEnd=8),
                           **chain(23, "A"), **chain(27, "B")}, \
        group*5+sequence*8+jump+[31, 32], dict(patterns=[[9, 1], [12, 2], [18, 4]], figures=31, ties=[6, 26])


def score(size, marks, patterns=(), figures=0, ties=()):
    # One list per staff voice. d is expressed in eighths, as in the editor.
    def note(p, d=2, **attrs):
        return dict(p=p, d=d, **attrs)
    rows = []
    for i in range(size):
        p = 28+i % 14
        primary = [note(p), note(p+1), note(p+2), note(p+3)]
        if i % 3 == 0:
            primary[1]["chord"] = [dict(p=p+5, a=0)]
        rows.append([primary, [note(14+i % 5, 4), note(20+i % 4, 4)]])
    for n in ties:
        tail = rows[n-1][0][-1]
        tail["tie"] = True
        rows[n][0][0]["p"] = tail["p"]
    for n, mark in marks.items():
        for j in range(n-1, n-1+mark.get("restSpan", 0)):
            rows[j] = [[note(32, 8, r=True)]]
    if figures:
        # One voice repeats a triplet, the other a two-beat motif.
        rows[figures-1] = [[note(31+j, 1, tri=j+1) for j in range(3)]*2 + [note(34, 4)],
                           [note(18), note(19)]*2]
        rows[figures][0][0]["art"] = "staccato"
        rows[figures][0][1]["words"] = "simile"
    for at, count in patterns:
        for n in range(at-1, at-1+count):
            rows[n] = rows[n-count]
    return dict(rows=rows, marks=marks, patterns=patterns, figures=figures)


def attacks(rows, route):
    """Independent written notes -> sounding onsets. Resolve ties only at
    physically consecutive visits. Count simultaneous equal pitches separately.
    """
    events = []
    for k, bar in enumerate(route):
        for v, notes in enumerate(rows[bar-1]):
            pos = 0
            prior = rows[bar-2][v][-1] if k and route[k-1]+1 == bar and v < len(rows[bar-2]) else {}
            for t in notes:
                for tone in [t, *t.get("chord", [])]:
                    if tone.get("r"):
                        continue
                    p = tone["p"]
                    if any(t.get("tie") and t["p"] == p and tone.get("a", 0) == t.get("a", 0)
                           for t in [prior, *prior.get("chord", [])]):
                        continue
                    pitch = 12*(p//7+1)+(0, 2, 4, 5, 7, 9, 11)[p % 7]+tone.get("a", 0)
                    events.append((4*k*PPQ+pos, pitch))
                pos += t["d"]*(PPQ//3 if "tri" in t else PPQ//2)
                prior = t
            assert pos == 4*PPQ
    return sorted(events)


GENERATE = """async spec=>{
 const {tone,xml}=await import('/score.mjs');
 const {newMeasure,createScore,record,readRecord}=await import('/document.mjs');
 const {pattern,beatPattern,repeatFigure}=await import('/simile.mjs');
 const {indexedRoute}=await import('/route.mjs');
 const {studioCopy,studioNavigation,playbackCopy}=await import('/studio-copy.mjs');
 const convert=row=>row.map(n=>({...tone(n.p,n.d),...n}));
 const c=createScore({title:'T07',part:'Piano',genre:'',concert:'',bass:false,bars:spec.rows.map(([first])=>convert(first))});
 const bars=c.measures;
 for(const [i,m] of bars.entries()){
   if(spec.rows[i][1])m.layers={2:newMeasure(convert(spec.rows[i][1]),i+1,'4/4',false).events};
   if(i&&i%7===0)m.breakBefore='page';
   Object.assign(m,spec.marks[i+1]);
 }
 for(const [number,count] of spec.patterns)pattern(bars,number-1,count);
 if(spec.figures){
   const m=bars[spec.figures-1];
   beatPattern(m,3,1);
   repeatFigure(bars,spec.figures-1,1,m.layers[2].slice(0,2),undefined,2);
 }
 const copy=readRecord(structuredClone(record(c)));
 const route=indexedRoute(copy.measures);
 const order=Array.from({length:route.length},(_,i)=>route.at(i).index+1);
 const seen=new Map();
 for(const [i,n] of order.entries()){
   const count=(seen.get(n)??0)+1;
   if(route.occurrence(n-1,count)!==i)throw Error('incorrect visit selection');
   seen.set(n,count);
 }
 const src=xml(copy);
 const result=studioCopy(src);
 if(result.unknown)throw Error('unexpected annotations');
 return {order,xml:result.text,navigation:studioNavigation(bars),audition:playbackCopy(copy)};
}"""
READ = """async ({text,ppq,first=1,occurrence=1,written=false})=>{
 const {ensemble}=await import('/ensemble.mjs');
 const {ensemblePlan}=await import('/ensemble-play.mjs');
 const s=ensemble(text);
 const order=[],attacks=[];
 let shift=0;
 for(let block=ensemblePlan(s,first-1,s.sizes.length-1,undefined,120,{occurrence,written});block;block=block.more?.()){
    order.push(...block.order.map(o=>o.index+1));
    for(const [at,hz] of block.sounds){
      const tick=(shift+at)*2*ppq;
      if(Math.abs(tick-Math.round(tick))>1e-5)throw Error('unquantized onset');
      attacks.push([Math.round(tick),Math.round(69+12*Math.log2(hz/440))]);
    }
    shift+=block.seconds;
 }
 return {order,attacks};
}"""

def midi_starts(data):
    """Standard MIDI File formats 0/1. Keep running status within one track."""
    kind = int.from_bytes(data[8:10], "big")
    if data[:4] != b"MThd" or int.from_bytes(data[4:8], "big") < 6 or kind > 1:
        raise ValueError("Expected synchronous MIDI")
    tracks, ppq = (int.from_bytes(data[i:i+2], "big") for i in (10, 12))
    if not 0 < ppq < 32768 or not tracks or (kind == 0 and tracks != 1):
        raise ValueError("Invalid MIDI division or tracks")
    result = []
    pos = 8+int.from_bytes(data[4:8], "big")

    def vlq():
        nonlocal pos
        value = 0
        for _ in range(4):
            if pos >= end:
                raise ValueError("Truncated delta")
            b = data[pos]
            pos += 1
            value = value*128+(b & 127)
            if b < 128:
                return value
        raise ValueError("Invalid delta")

    for _ in range(tracks):
        if data[pos:pos+4] != b"MTrk":
            raise ValueError("Invalid MIDI track")
        end = pos+8+int.from_bytes(data[pos+4:pos+8], "big")
        pos += 8
        if end > len(data):
            raise ValueError("Truncated track")
        tick, status, ended = 0, None, False
        while pos < end:
            tick += vlq()
            if pos >= end:
                raise ValueError("Missing MIDI event")
            if data[pos] >= 128:
                status = data[pos]
                pos += 1
            if status in (0xff, 0xf0, 0xf7):
                if pos >= end:
                    raise ValueError("Truncated MIDI event")
                ended = status == 0xff and data[pos] == 0x2f
                pos += int(status == 0xff)
                length = vlq()
                if ended and (length or pos != end):
                    raise ValueError("Invalid end of track")
                pos += length
                status = None
            elif status is None or status >= 0xf0:
                raise ValueError("Invalid status")
            else:
                size = 1 if status >> 4 in (12, 13) else 2
                if pos+size > end or max(data[pos:pos+size]) >= 128:
                    raise ValueError("Invalid MIDI data")
                if status >> 4 == 9 and data[pos+1]:
                    q, r = divmod(tick*PPQ, ppq)
                    if r:
                        raise ValueError("Unrepresentable MIDI tick")
                    result.append((q, data[pos]))
                pos += size
        if pos != end or not ended:
            raise ValueError("Truncated track")
    if pos != len(data):
        raise ValueError("Unexpected MIDI data")
    return sorted(result)


def compare(expected, actual):
    good = Counter(expected) & Counter(actual)
    missed = sorted((Counter(expected)-good).elements())
    extra = sorted((Counter(actual)-good).elements())
    return dict(correct=good.total(), missed=missed, extra=extra)


MAKE = """import {muse} from './tools/muse.mjs';
import {readFile} from 'node:fs/promises';
const dir=process.argv[1];
const {xml,navigation,playback}=JSON.parse(await readFile(dir+'/input.json','utf8'));
const item=await muse(dir,{song:'synthetic',mode:'make',xml,navigation,playback});
if(playback){
 let blocked=false;
 try{await muse(dir,{song:'synthetic',mode:'read',edition:item.edition})}
 catch(e){blocked=e.message.includes('演奏専用')}
 if(!blocked||JSON.stringify(item.playback)!==JSON.stringify(playback))throw Error('unsafe playback edition');
}
console.log(JSON.stringify(item));"""


def trial(page, folder, sample, local_only):
    kind, size, marks, expected, extras = sample
    spec = score(size, marks, **extras)
    planned = attacks(spec["rows"], expected)
    edition = page.evaluate(GENERATE, spec)
    assert edition.pop("order") == expected, (kind, "route")
    audition = edition.pop("audition")
    sequence = list(range(1, len(expected)+1))
    assert audition["playback"] == expected
    flat = page.evaluate(READ, {"text": audition["xml"], "ppq": PPQ})
    assert flat["order"] == sequence and sorted(map(tuple, flat["attacks"])) == planned
    original = page.evaluate(READ, {"text": edition["xml"], "ppq": PPQ})
    assert original["order"] == expected, (kind, "XML")
    assert sorted(map(tuple, original["attacks"])) == planned, (kind, "Kanade attacks")
    summary = dict(bars=size, route=expected, attacks=len(planned))
    written = page.evaluate(READ, {"text": edition["xml"], "ppq": PPQ, "written": True})
    assert written["order"] == list(range(1, size+1))
    assert sorted(map(tuple, written["attacks"])) == attacks(spec["rows"], written["order"])
    seek = {"count": (2, 6), "replay": (1, 5), "replaymix": (1, 6), "compound": (7, 6), "patterns": (1, 2), "ties": (2, 3)}.get(kind)
    if seek:
        first, occurrence = seek
        at = [j for j, bar in enumerate(expected) if bar == first][occurrence-1]
        selected = page.evaluate(READ, {"text": edition["xml"], "ppq": PPQ,
                                        "first": first, "occurrence": occurrence})
        assert selected["order"] == expected[at:]
        assert sorted(map(tuple, selected["attacks"])) == attacks(spec["rows"], expected[at:])
        summary["seek"] = [first, occurrence, at]
    print(kind, size, "bars", len(expected), "visits", len(planned), "Kanade attacks", flush=True)
    if local_only:
        return summary
    summary.update(render(page, folder/kind, edition, planned, expected))
    if not matches(summary) or extras.get("ties"):
        summary["audition"] = render(page, folder/(kind+"-play"), audition, planned, sequence)
    return summary


def matches(r):
    return r.get("studio") == r["route"] and r.get("returned") == r["route"] and all(
        not r[stage]["missed"] and not r[stage]["extra"] for stage in ("midi", "restored"))


def changed_jump(mscz, d):
    """Change only native playback in a private duplicate. Keep printed text unchanged."""
    script = """import {muse} from './tools/muse.mjs';
const [dir,edition,changed]=process.argv.slice(1);
try{
 const result=await muse(dir,{song:'synthetic',mode:'read',edition});
 if(changed==='yes'||!result.xml||!result.baseline)throw Error('unverified read');
}catch(e){
 if(changed!=='yes'||!e.message.includes('演奏順が生成時から変わりました'))throw e;
}"""
    def verify(home, mode):
        subprocess.run(["node", "--input-type=module", "-e", script, home, mscz.parent.name, mode],
                       cwd=ROOT, check=True, timeout=160)
    verify(d, "no")
    home = d/"external-edit"
    dest = home/mscz.relative_to(d)
    dest.parent.mkdir(parents=True)
    for name in ("baseline.musicxml", "score.musicxml", "version.json"):
        shutil.copyfile(mscz.with_name(name), dest.with_name(name))
    switch = b"<playRepeats>1</playRepeats>"
    count = 0
    with zipfile.ZipFile(mscz) as source, zipfile.ZipFile(dest, "x") as target:
        for info in source.infolist():
            raw = source.read(info)
            if info.filename.endswith(".mscx"):
                count += raw.count(switch)
                raw = raw.replace(switch, b"<playRepeats>0</playRepeats>")
            target.writestr(info, raw)
    assert count == 1
    verify(home, "yes")
    print("Native jump edit rejected after verified read", flush=True)


def render(page, d, edition, planned, expected):
    summary = dict(route=expected)
    d.mkdir()
    (d/"expected.json").write_text(json.dumps(planned), encoding="utf8")
    (d/"input.json").write_text(json.dumps(edition), encoding="utf8")
    cmd = subprocess.run(["node", "--input-type=module", "-e", MAKE, str(d)], cwd=ROOT,
                         timeout=300, check=False, capture_output=True)
    if cmd.returncode:
        summary["rejected"] = cmd.stderr.decode("utf8", "replace")[:800]
        print("Studio generation rejected", summary["rejected"])
        return summary
    summary["checked"] = json.loads(cmd.stdout).get("visits")
    mscz, = d.glob("MuseScore/*/*/score.mscz")
    if d.name == "replay":
        changed_jump(mscz, d)
        summary["changedJumpBlocked"] = True
    for kind_ext in ("mpos", "mid"):
        subprocess.run([STUDIO, "-o", d/("played."+kind_ext), mscz], cwd=d, check=True, timeout=60,
                       capture_output=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    positions = ET.parse(d/"played.mpos").findall(".//event")
    assert all(int(a.get("position")) < int(b.get("position")) for a, b in zip(positions, positions[1:]))
    summary["studio"] = [int(v.get("elid"))+1 for v in positions]
    played = midi_starts((d/"played.mid").read_bytes())
    summary["midi"] = compare(planned, played)
    back = mscz.with_name("baseline.musicxml").read_text(encoding="utf8")
    try:
        read = page.evaluate(READ, {"text": back, "ppq": PPQ})
        summary["returned"] = read["order"]
        summary["restored"] = compare(planned, list(map(tuple, read["attacks"])))
    except Exception as e:
        summary["blocked"] = str(e)[:500]
    print("Studio visits", len(positions), "order match", summary["studio"] == expected,
          "MIDI correct/missing/extra", summary["midi"]["correct"],
          len(summary["midi"]["missed"]), len(summary["midi"]["extra"]),
          "restored", summary.get("returned") == expected, summary.get("blocked", "")[:110], flush=True)
    return summary


class Static(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true", help="Skip Studio")
    parser.add_argument("parent", type=Path, nargs="?")
    parser.add_argument("names", nargs="*")
    args = parser.parse_args()
    if not __debug__:
        raise RuntimeError("Assertions must be enabled")
    track = bytes.fromhex("00 90 3c 7f 00 40 7f 81 70 40 00 81 70 41 55 00 ff 2f 00")
    data = bytes.fromhex("4d546864 00000006 0000 0001 01e0 4d54726b")+len(track).to_bytes(4, "big")+track
    assert midi_starts(data) == [(0, 60), (0, 64), (480, 65)]
    twice = bytes.fromhex("4d546864 00000006 0001 0002 01e0")+data[14:]*2
    assert midi_starts(twice) == [(0, 60)]*2+[(0, 64)]*2+[(480, 65)]*2
    assert compare([(0, 60)]*2, [(0, 60), (0, 61)]) == dict(correct=1, missed=[(0, 60)], extra=[(0, 61)])
    for bad in ("00 90 3c ff 00 ff 2f 00", "00 ff 2f 00 00 90 3c 50", "00 90 3c 50", "00 90 3c", "81"):
        chunk = bytes.fromhex(bad)
        try:
            midi_starts(data[:18]+len(chunk).to_bytes(4, "big")+chunk)
        except ValueError:
            continue
        raise AssertionError("Invalid MIDI accepted")
    items = list(fixtures())
    if not set(args.names).issubset({row[0] for row in items}):
        parser.error("Unknown fixture")
    folder = None
    if not args.self_test:
        if not args.parent or not args.parent.is_dir() or args.parent.resolve().is_relative_to(ROOT):
            parser.error("Choose a work folder outside the repository")
        if not STUDIO.is_file():
            parser.error("Studio is required")
        folder = Path(tempfile.mkdtemp(dir=args.parent.resolve(), prefix="n08-repeat-midi-"))
        print(folder, flush=True)
    from playwright.sync_api import sync_playwright
    serve = functools.partial(Static, directory=str(ROOT/"app"))
    summary = {}
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), serve) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        origin = "http://127.0.0.1:"+str(server.server_port)
        try:
            with sync_playwright() as tools:
                browser = tools.chromium.launch(channel="msedge", headless=True)
                page = browser.new_page(service_workers="block")
                page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin+"/") else r.abort())
                page.goto(origin+"/score.mjs")
                for item in items:
                    key = item[0]
                    if args.names and key not in args.names:
                        continue
                    summary[key] = trial(page, folder, item, args.self_test)
                    if folder:
                        (folder/"report.json").write_text(json.dumps(summary, ensure_ascii=False), encoding="utf8")
                browser.close()
        finally:
            server.shutdown()
    if folder:
        failures = [key for key, r in summary.items() if not matches(r)]
        failures += [key+"-play" for key, r in summary.items() if "audition" in r and not matches(r["audition"])]
        if failures:
            raise SystemExit("Studio mismatch or held: "+", ".join(failures))


if __name__ == "__main__":
    main()
