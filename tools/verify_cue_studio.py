r"""A03/I05. Synthetic cue notes, staves and beams through Studio 4.7.8.

python -B tools/verify_cue_studio.py --self-test C:/workspace
python -B tools/verify_cue_studio.py C:/workspace [case names ...]
python -B tools/verify_cue_studio.py --compare-guides [--product] C:/workspace
Only commands without --self-test invoke Studio. Use a dedicated Studio time slot.
Compares the complete MusicXML note population and the separate sounding
note-on multiset. Does not assess note-offs, dynamics or engraving quality.
"""
import argparse
from collections import Counter
from fractions import Fraction
import functools
import http.server
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
from xml.etree import ElementTree as ET

from verify_member_studio import ROOT, STUDIO, Static, compare, render, midi_starts, exact
from verify_repeat_midi import READ, PPQ

NAMES = ("control", "single", "whole", "member", "grace", "poly", "guide", "repeat")
GUIDES = ('guide', 'switch', 'staff', 'ornaments')
BAR = PPQ*4
GENERATE = """async name=>{
 const {tone,xml}=await import('/score.mjs');
 const {newMeasure,createScore,finishEdit,record,readRecord}=await import('/document.mjs');
 const {toggleCues}=await import('/voices.mjs');
 const {studioCopy,studioNavigation}=await import('/studio-copy.mjs');
 const {nestedXML}=await import('/tuplet-studio.mjs');
 const {indexMusic}=await import('/exchange.mjs');
 const make=bars=>createScore({genre:'',concert:'',bass:false,part:'Piano',title:'I05',bars});
 const tied=['member','poly','repeat'].includes(name);
 const upper=Array.from({length:8},(_,i)=>({...tone(28+i,1),beam:['begin','continue','continue','end'][i%4]}));
 const second=Array.from({length:4},(_,i)=>tone(28+i,2));
 if(name==='whole'||tied){
   for(const i of [0,1])second[i].chord=[{p:30+i,a:0},{p:32,a:0}];
   if(tied)second[0].chord[1].tie=true;
 }
 if(name==='grace')second[0].graces=[false,true].map(after=>({after,p:after?34:33,a:0,long:false,type:'eighth'}));
 const c=make([upper,second]);
 const poly=['poly','repeat'].includes(name);
 if(poly)for(const [i,m] of c.measures.entries())
   m.layers={2:newMeasure([tone(21+i,4),tone(25+i,4)],i+1,'4/4',false).events};
 const prior=structuredClone(c);
 if(['single','poly','repeat'].includes(name))toggleCues(c.bars,[c.bars[0][1],c.bars[0][6]]);
 if(['whole','grace'].includes(name))toggleCues(c.bars,[c.bars[1][0]]);
 if(tied)toggleCues(c.bars,c.bars[1].slice(0,2),1);
 if(poly){
   const lower=c.measures.map(m=>m.layers[2]);
   toggleCues(lower,[lower[0][0],lower[1][1]]);
 }
 if(name==='repeat'){c.measures[0].repeatStart=true;c.measures[1].repeatEnd=2}
 finishEdit(c,prior);
 const stored=record(c),restored=readRecord(structuredClone(stored));
 let raw=xml(restored);
 if(raw!==stored.musicxml)throw Error('edition changed on reload');
 if(name==='staff'){
   const doc=indexMusic(raw).doc,attrs=doc.querySelector('attributes'),clef=attrs.querySelector('clef');
   const create=(name,value)=>{const el=doc.createElement(name);el.textContent=value;return el};
   const second=clef.cloneNode(true);
   clef.setAttribute('number','1');second.setAttribute('number','2');
   second.querySelector('sign').textContent='F';second.querySelector('line').textContent='4';
   clef.before(create('staves','2'));clef.after(second);
   const details=doc.createElement('staff-details');details.setAttribute('number','2');
   details.append(create('staff-type','cue'));attrs.append(details);
   const length=Number(attrs.querySelector('divisions').textContent)*4;
   for(const [i,m] of [...doc.querySelectorAll('part > measure')].entries()){
     const backup=doc.createElement('backup'),n=doc.createElement('note'),p=doc.createElement('pitch');
     p.append(create('step',i?'D':'C'),create('octave','3'));
     n.append(p,create('duration',length),create('voice','5'),create('type','whole'),create('staff','2'));
     backup.append(create('duration',length));m.append(backup,n);
   }
   raw=new XMLSerializer().serializeToString(doc);
 }
 if(['guide','switch','ornaments'].includes(name)){
   const extra=make([[tone(36,8)],[tone(37,8)]]);
   if(name==='ornaments'){
     extra.bars[0][0].grace=1;
     extra.bars[1][0].chord=[{p:39,a:0,id:'member',cue:true}];
   }
   const doc=indexMusic(raw).doc;
   const other=indexMusic(xml(extra)).doc;
   const part=doc.importNode(other.querySelector('part'),true);
   part.id='P2';part.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
   const entry=doc.importNode(other.querySelector('score-part'),true);
   entry.id='P2';entry.querySelector('part-name').textContent='Flute';
   const details=doc.createElement('staff-details'),role=doc.createElement('staff-type');
   role.textContent='cue';details.append(role);part.querySelector('attributes').append(details);
   if(name==='switch'){
     const attrs=doc.createElement('attributes'),reset=details.cloneNode(true);
     reset.querySelector('staff-type').textContent='regular';attrs.append(reset);
     part.querySelectorAll('measure')[1].prepend(attrs);
   }
   doc.querySelector('part-list').append(entry);doc.documentElement.append(part);
   raw=new XMLSerializer().serializeToString(doc);
 }
 const ready=studioCopy(raw);
 if(ready.unknown||nestedXML(ready.text))throw Error('unsafe test input');
 return {xml:ready.text,source:raw,navigation:studioNavigation(c.measures,indexMusic(raw))};
}"""
PRODUCT = """async raw=>{
 const {cueStaffCopy}=await import('/studio-copy.mjs');
 const {nestedXML}=await import('/tuplet-studio.mjs');
 const text=cueStaffCopy(raw);
 if(nestedXML(text)||cueStaffCopy(text)!==text)throw Error('invalid or unstable product copy');
 return text;
}"""
COUNTS = """async raw=>{
 const {ensemble}=await import('/ensemble.mjs');
 const {originalCounts,ensembleCounts}=await import('/ensemble-counts.mjs');
 const s=ensemble(raw);
 return {original:originalCounts(s.index).total,selected:ensembleCounts(s)};
}"""


def expected(case, explicit=False):
    """Independent absolute semitone and pulse tables. No exported values."""
    notes, beams, cues, roles, ties, attacks, guides, spelling = [], [], [], [], [], [], [], []
    tied = case in ("member", "poly", "repeat")
    poly = case in ("poly", "repeat")

    def put(bar, tick, duration, key, voice=1, part=1, cue=False, grace="", edge="", beam="", staff=1):
        address = (part, staff, voice, bar, tick, key, grace)
        guide = staff == 2 or part == 2 and (case != "switch" or bar == 1)
        cue = cue or explicit and guide
        notes.append((*address, duration))
        natural = {0: 'C', 2: 'D', 4: 'E', 5: 'F', 7: 'G', 9: 'A', 11: 'B'}
        spelling.append((*address, natural[key % 12], 0, key//12 - 1))
        if beam:
            beams.append((*address, 1, beam))
        if cue:
            cues.append(address)
        if edge:
            ties.append((*address, edge))
        if cue or guide:
            guides.append(((bar-1)*BAR+tick, key))
        elif edge != "stop":
            attacks.append(((bar-1)*BAR+tick, key))

    for i, pitch in enumerate((60, 62, 64, 65, 67, 69, 71, 72)):
        put(1, i*PPQ//2, PPQ//2, pitch, cue=(case == "single" or poly) and i in (1, 6),
            beam=("begin", "continue", "continue", "end")[i % 4])
    for i, pitch in enumerate((60, 62, 64, 65)):
        whole = case in ("whole", "grace") and i == 0
        put(2, i*PPQ, PPQ, pitch, cue=whole)
        if i < 2 and (tied or case == "whole"):
            put(2, i*PPQ, PPQ, (64, 65)[i], cue=whole or tied)
            put(2, i*PPQ, PPQ, 67, cue=whole, edge=("start", "stop")[i] if tied else "")
    if case == "grace":
        put(2, 0, 0, 69, cue=True, grace="before")
        put(2, PPQ, 0, 71, cue=True, grace="after")
    if poly:
        for bar, keys in enumerate(((48, 55), (50, 57)), 1):
            for i, pitch in enumerate(keys):
                put(bar, i*PPQ*2, PPQ*2, pitch, voice=2, cue=bar-1 == i)
    if case == 'staff':
        roles.append((1, 2, 1, 'cue'))
        for bar, key in enumerate((48, 50), 1):
            put(bar, 0, BAR, key, voice=5, staff=2)
    elif case in GUIDES:
        roles.append((2, 1, 1, "cue"))
        put(1, 0, BAR, 74, part=2)
        put(2, 0, BAR, 76, part=2)
        if case == "switch":
            roles.append((2, 1, 2, "regular"))
        if case == "ornaments":
            put(1, 0, 0, 76, part=2, grace="before")
            put(2, 0, BAR, 79, part=2, cue=True)
    counts = dict(written=len(notes), player=len(notes)-len(guides), guide=len(guides),
                  chord=4 if case == "whole" or tied else int(case == 'ornaments'), rests=0,
                  before=int(case in ('grace', 'ornaments')), after=int(case == "grace"), tied=int(tied))
    selected = counts.copy()
    if case in GUIDES:
        selected.update(written=counts['player'], guide=0, chord=0, before=0)
    order = [1, 2]
    if case == "repeat":
        order *= 2
        for row in (attacks, guides):
            row.extend([(t+2*BAR, k) for t, k in row])
    return dict(notation=dict(notes=notes, beams=beams, cues=cues, roles=roles,
                              ties=ties, printed_ties=ties.copy(), spelling=spelling),
                original=counts, selected=selected, order=order, attacks=sorted(attacks), guides=sorted(guides))


def notation(raw):
    doc = ET.fromstring(raw)
    notes, beams, cues, roles, ties, small, printed_ties, spelling = [], [], [], [], [], [], [], []
    for p, part in enumerate(doc.findall("part"), 1):
        div = None
        for i, measure in enumerate(part.findall("measure"), 1):
            pos, last = 0, {}
            for item in measure:
                if item.tag == "attributes":
                    if item.find("divisions") is not None:
                        div = Fraction(item.findtext("divisions"))
                    for details in item.findall("staff-details"):
                        for role in details.findall("staff-type"):
                            roles.append((p, int(details.get("number", "1")), i, role.text))
                    continue
                if item.tag not in ("note", "backup", "forward"):
                    continue
                g = item.find("grace")
                length = 0 if g is not None else Fraction(item.findtext("duration"))*PPQ/div
                if item.tag != "note":
                    pos += length if item.tag == "forward" else -length
                    continue
                staff = int(item.findtext("staff", "1"))
                voice = int(item.findtext("voice", "1"))
                if item.find("chord") is None:
                    last[staff, voice] = pos
                    pos += length
                pitch = item.find("pitch")
                if pitch is None:
                    key = -1 if item.find("rest") is not None else -2
                else:
                    step = "CDEFGAB".index(pitch.findtext("step"))
                    key = 12*(int(pitch.findtext("octave"))+1)+(0, 2, 4, 5, 7, 9, 11)[step]
                    key += Fraction(pitch.findtext("alter", "0"))
                grace = "" if g is None else "after" if "steal-time-previous" in g.attrib else "before"
                address = (p, staff, voice, i, last[staff, voice], key, grace)
                notes.append((*address, length))
                if pitch is not None:
                    spelling.append((*address, pitch.findtext("step"), Fraction(pitch.findtext("alter", "0")),
                                     int(pitch.findtext("octave"))))
                cues.extend(address for _ in item.findall("cue"))
                small.extend(address for _ in item.findall("type[@size='cue']"))
                for beam in item.findall("beam"):
                    beams.append((*address, int(beam.get("number", "1")), beam.text))
                for tie in item.findall("tie"):
                    ties.append((*address, tie.get("type")))
                for tie in item.findall("notations/tied"):
                    printed_ties.append((*address, tie.get("type")))
    if any(len(values) != len(doc.findall(".//"+tag)) for tag, values in (
            ("note", notes), ("beam", beams), ("cue", cues), ("staff-type", roles), ("tie", ties),
            ("tied", printed_ties), ("pitch", spelling))):
        raise ValueError("Misplaced MusicXML elements")
    return dict(notes=notes, beams=beams, cues=cues, roles=roles, ties=ties, cue_size=small,
                printed_ties=printed_ties, spelling=spelling)


def check_xml(page, raw, oracle):
    result = {"expected": {k: len(row) for k, row in oracle["notation"].items()}}
    try:
        values = notation(raw)
        result["cue_size"] = values.pop("cue_size")
        result["xml"] = {k: compare(oracle["notation"][k], row) for k, row in values.items()}
    except Exception as exc:
        result["unreadable"] = str(exc)[:400]
    try:
        counts = page.evaluate(COUNTS, raw)
        result["counts"] = counts
        result["counts_match"] = all(counts[label][k] == v for label in ("original", "selected")
                                     for k, v in oracle[label].items())
    except Exception as exc:
        result["held"] = str(exc)[:400]
    result["ok"] = all(exact(result.get("xml", {}).get(k)) for k in oracle["notation"]) and result.get("counts_match", False)
    return result


def sound_diff(oracle, actual):
    attacks = oracle["attacks"]
    diff = compare(attacks, actual)
    # Only exact extra onsets are identified here. A moved ornament may
    # instead appear as an unclassified extra with a matching pitch.
    extra = Counter(diff["extra"])
    matched = extra & Counter(oracle["guides"])
    return dict(pairs=diff, extra_on_guide=sorted(matched.elements()),
                other_extra=sorted((extra-matched).elements()),
                key=compare([k for _, k in attacks], [k for _, k in actual]),
                tick=compare([t for t, _ in attacks], [t for t, _ in actual]))


def check_samples(oracle, raw):
    plan = oracle["attacks"]
    assert exact(sound_diff(oracle, plan)["pairs"])
    assert not exact(sound_diff(oracle, plan[1:])["pairs"])
    shifted = sound_diff(oracle, [(plan[0][0]+1, plan[0][1]), *plan[1:]])
    assert exact(shifted["key"]) and not exact(shifted["pairs"])
    if oracle["guides"]:
        leak = oracle["guides"][0]
        bad = sound_diff(oracle, [*plan, leak, leak])
        assert bad["extra_on_guide"] == [leak] and bad["other_extra"] == [leak]
    doc = ET.fromstring(raw)
    if oracle["notation"]["cues"]:
        node = doc.find(".//note[cue]")
        node.remove(node.find("cue"))
        assert not exact(compare(oracle["notation"]["cues"], notation(ET.tostring(doc))["cues"]))
    if oracle["notation"]["roles"]:
        doc.find(".//staff-type").text = "regular"
        assert not exact(compare(oracle["notation"]["roles"], notation(ET.tostring(doc))["roles"]))
    if oracle["notation"]["printed_ties"]:
        tag = doc.find(".//notations[tied]")
        tag.remove(tag.find("tied"))
        assert not exact(compare(oracle["notation"]["printed_ties"], notation(ET.tostring(doc))["printed_ties"]))
    pitch = doc.find(".//pitch")
    assert pitch.findtext("step") == "C" and pitch.findtext("octave") == "4"
    pitch.find("step").text = "B"
    pitch.find("alter").text = "1"
    pitch.find("octave").text = "3"
    changed = notation(ET.tostring(doc))
    assert exact(compare(oracle["notation"]["notes"], changed["notes"]))
    assert not exact(compare(oracle["notation"]["spelling"], changed["spelling"]))
    doc.find(".//beam").text = "end"
    assert not exact(compare(oracle["notation"]["beams"], notation(ET.tostring(doc))["beams"]))


def triplet(diff):
    return [diff["correct"], len(diff["missed"]), len(diff["extra"])]


def explicit_copy(raw):
    """Synthetic comparison only. Never infer a role outside its own part."""
    doc = ET.fromstring(raw)
    original = ET.tostring(doc)
    edits = []
    for part in doc.findall("part"):
        roles = {}
        for measure in part.findall("measure"):
            for details in measure.findall("attributes/staff-details"):
                kind = details.findtext("staff-type")
                if kind:
                    roles[int(details.get("number", "1"))] = kind
            for note in measure.findall("note"):
                if roles.get(int(note.findtext("staff", "1"))) != "cue" or note.find("cue") is not None:
                    continue
                if note.find("tie") is not None:
                    raise ValueError("Cannot insert a cue on a sound tie")
                if note.find("rest") is not None:
                    continue
                marker = ET.Element("cue")
                note.insert(int(note.find("grace") is not None), marker)
                edits.append((note, marker))
    result = ET.tostring(doc, encoding="unicode")
    for note, marker in edits:
        note.remove(marker)
    assert ET.tostring(doc) == original
    return result


def manual_xml_trial(page, d, raw, oracle):
    """Exercise external opening of a synthetic file, not the .mscz bridge.

    Only generated test MusicXML is accepted. The application deliberately
    holds automated editing of cue staves when the role could disappear.
    """
    d.mkdir()
    source, native = d/"input.musicxml", d/"manual.mscz"
    source.write_bytes(raw.encode("utf8"))
    for src, dest in ((source, native), (native, d/"baseline.musicxml"),
                      (native, d/"played.mpos"), (native, d/"played.mid")):
        subprocess.run([STUDIO, "-o", dest, src], cwd=d, check=True, timeout=90,
                       capture_output=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    assert source.read_bytes() == raw.encode("utf8")
    positions = ET.parse(d/"played.mpos").findall(".//event")
    assert all(int(a.get("position")) < int(b.get("position")) for a, b in zip(positions, positions[1:]))
    result = {"path": "external MusicXML", "studio": [int(v.get("elid"))+1 for v in positions],
              "midi": compare(oracle["attacks"], midi_starts((d/"played.mid").read_bytes()))}
    try:
        back = (d/"baseline.musicxml").read_text(encoding="utf8")
        restored = page.evaluate(READ, {"text": back, "ppq": PPQ})
        result["returned"] = restored["order"]
        result["restored"] = compare(oracle["attacks"], list(map(tuple, restored["attacks"])))
    except Exception as exc:
        result["blocked"] = str(exc)[:500]
    return result


def run(page, folder, name, generated, variant=""):
    oracle = expected(name, variant in ('explicit', 'product'))
    edition = generated.copy()
    source = edition.pop("source")
    if variant:
        # Keep UUIDs, metadata and XML serialization identical across the pair.
        edition["xml"] = ET.tostring(ET.fromstring(source), encoding="unicode")
        if variant in ("explicit", "product"):
            reference = explicit_copy(source)
            assert explicit_copy(reference) == reference and reference != edition["xml"]
            assert expected(name)["attacks"] == oracle["attacks"]
            edition["xml"] = page.evaluate(PRODUCT, source) if variant == "product" else reference
            assert ET.canonicalize(edition["xml"]) == ET.canonicalize(reference), name+" unexpected mutation"
        name += "-"+variant
    raw = edition["xml"]
    before = check_xml(page, raw, oracle)
    local = page.evaluate(READ, {"text": raw, "ppq": PPQ})
    assert before["ok"], (name, before)
    assert local["order"] == oracle["order"]
    assert exact(compare(oracle["attacks"], list(map(tuple, local["attacks"]))))
    check_samples(oracle, raw)
    print(name, "before: written, guide, player, attacks", oracle["original"]["written"],
          oracle["original"]["guide"], oracle["original"]["player"], len(oracle["attacks"]), flush=True)
    if folder is None:
        return
    d = folder/name
    report = {"expected": oracle, "before": before, "ok": False}
    try:
        report.update(manual_xml_trial(page, d, raw, oracle) if variant else
                      render(page, d, edition, oracle["attacks"], oracle["order"]))
        if "midi" in report:
            actual = midi_starts((d/"played.mid").read_bytes())
            report["actual"] = actual
            report["sound"] = sound_diff(oracle, actual)
            baseline = d/"baseline.musicxml" if variant else next(d.glob("MuseScore/*/*/baseline.musicxml"))
            back = baseline.read_text(encoding="utf-8")
            report["version"] = ET.fromstring(back).findtext("identification/encoding/software")
            report["after"] = check_xml(page, back, oracle)
            print(name, report["version"], {k: triplet(v) for k, v in report["after"].get("xml", {}).items()},
                  "MIDI", triplet(report["midi"]), "extra at guide positions", len(report["sound"]["extra_on_guide"]), flush=True)
    except (OSError, ValueError, subprocess.SubprocessError, ET.ParseError, AssertionError) as exc:
        report["unassessed"] = str(exc)[:400]
    if variant:
        (d/"source.musicxml").write_bytes(source.encode("utf8"))
    if variant:
        report["variant"] = variant
        after = report.get("after", {})
        report["roles_match"] = exact(after.get("xml", {}).get("roles"))
        report["notation_except_roles"] = all(exact(after.get("xml", {}).get(k))
                                              for k in oracle["notation"] if k != "roles")
        report["player_count_matches"] = after.get("counts", {}).get("selected", {}).get("player") == oracle["selected"]["player"]
        report["sound_matches"] = (report.get("version") == "MuseScore Studio 4.7.8" and
                                   report.get("studio") == report.get("returned") == oracle["order"] and
                                   exact(report.get("midi")) and exact(report.get("restored")))
    report["ok"] = (report.get("version") == "MuseScore Studio 4.7.8" and
                    report.get("after", {}).get("ok", False) and report.get("studio") == oracle["order"] and
                    report.get("returned") == oracle["order"] and exact(report.get("midi")) and exact(report.get("restored")))
    return report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--compare-guides", action="store_true", help="Original vs explicit cues on cue staves")
    parser.add_argument("--product", action="store_true", help="Check an actual cueStaffCopy against the independent copy")
    parser.add_argument("parent", type=Path, nargs="?")
    parser.add_argument("names", nargs="*", metavar="case")
    args = parser.parse_args()
    if args.product and not args.compare_guides:
        parser.error("--product requires --compare-guides")
    variants = ("original", "product" if args.product else "explicit") if args.compare_guides else ("",)
    parent = (args.parent or Path(tempfile.gettempdir())).resolve()
    allowed = GUIDES if args.compare_guides else NAMES
    names = args.names or allowed
    if (not __debug__ or len(set(names)) != len(names) or not set(names) <= set(allowed) or
            not parent.is_dir() or any((p/".git").exists() for p in (parent, *parent.parents)) or parent.is_relative_to(ROOT)):
        parser.error("Enable assertions, choose a local scratch directory and distinct synthetic case names")
    if not args.self_test and not STUDIO.is_file():
        parser.error("Studio required")
    folder = None if args.self_test else Path(tempfile.mkdtemp(dir=parent, prefix="n08-cue-studio-"))
    print(folder or "Local self-test. Studio will not be launched.", flush=True)
    from playwright.sync_api import sync_playwright
    results = {}
    with tempfile.TemporaryDirectory(dir=parent, prefix="n08-cue-dist-") as dist:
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
                    for name in names:
                        generated = page.evaluate(GENERATE, name)
                        for variant in variants:
                            key = name+"-"+variant if variant else name
                            results[key] = run(page, folder, name, generated, variant)
                            if folder:
                                (folder/"report.json").write_text(json.dumps(results, ensure_ascii=False, default=lambda n: int(n) if isinstance(n, Fraction) and n.denominator == 1 else str(n)), encoding="utf8")
                    browser.close()
            finally:
                server.shutdown()
    if folder and (failed := [name for name, report in results.items() if not report["ok"]]):
        raise SystemExit("Studio mismatch or held: "+", ".join(failed))


if __name__ == "__main__":
    main()

