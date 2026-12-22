"""Check generated Kanade notation through the installed Yui XML reader, without images."""
import json
from pathlib import Path
import subprocess

from qwen_local_harness.scores import music


GENERATE = """
import {createScore,newMeasure,record} from './app/document.mjs';
import {tone} from './app/score.mjs';
import {pattern,beatPattern} from './app/simile.mjs';
const make=bars=>createScore({title:'Symbols',part:'vn',bass:false,genre:'',concert:'',bars});
const samples=[];
for(const size of [1,2,4]){
 const s=make(Array.from({length:size*2+1},(_,i)=>[tone(31+i,8,i>=size)]));
 for(let i=0;i<size;i++)s.measures[i].layers=Object.fromEntries([2,3,4].map(v=>
   [v,newMeasure([{...tone(18+v+i,8),chord:[{p:24+v+i,a:1}]}],i+1,'4/4',false).events]));
 pattern(s.measures,size,size);
 samples.push(record(s).musicxml);
}
const s=make([[tone(30),tone(30,2,true),tone(31),tone(32)],
  [{...tone(31),a:0.5,glide:true},{...tone(33),a:-0.5},tone(34,4)]]);
beatPattern(s.measures[0],1,1);
samples.push(record(s).musicxml);
const tab=make([[tone(30),tone(32),tone(31),tone(30)]]);
const m=tab.measures[0];
m.staffKind='TAB';m.tuning=[64,59,55,50,45,40];
m.events.forEach((n,i)=>Object.assign(n,{string:1,fret:[0,3,1,0][i]}));
Object.assign(m.events[0],{tech:'harmonic',overtone:'natural',partial:3});
Object.assign(m.events[1],{tech:'harmonic',overtone:'artificial',partial:4});
samples.push(record(tab).musicxml);
console.log(JSON.stringify(samples));
"""


def inspect(xml):
    bars = music.inspect(music.parse(xml.encode("utf8")))
    assert all(b["end"] == b["expected"] == "4" and not b["issues"] for b in bars)
    return bars


def main():
    output = subprocess.check_output(
        ["node", "--input-type=module", "-e", GENERATE], cwd=Path(__file__).resolve().parents[1], timeout=30
    )
    samples = json.loads(output)
    assert len(samples) == 5
    for size, xml in zip((1, 2, 4), samples[:3], strict=True):
        bars = inspect(xml)
        assert len(bars) == 2 * size + 1
        for i, bar in enumerate(bars):
            assert bar["rest_count"] == 1
            marks = [m for m in bar["marks"] if m.startswith("measure-repeat:")]
            expected = {size: [f"measure-repeat:start:{size}"], 2 * size: ["measure-repeat:stop:"]}
            assert marks == expected.get(i, [])
        for i in range(size):
            a, b = bars[i]["events"], bars[i+size]["events"]
            assert len(a) == len(b) == 7
            assert [e["voice"] for e in b] == list("1223344")
            assert [e["chord"] for e in b] == [False, False, True, False, True, False, True]
            assert [e["alter"] for e in b] == list("0010101")
            assert all(e["start"] == "0" and e["duration"] == "4" for e in b)
            pitches = [31, 20, 26, 21, 27, 22, 28]
            expected = [
                "CDEFGAB"[(p+i) % 7] + ("#" if k in (2, 4, 6) else "") + str((p+i) // 7)
                for k, p in enumerate(pitches)
            ]
            assert [e["pitch"] for e in b] == expected
            for first, second in zip(a, b, strict=True):
                for key in ("voice", "pitch", "alter", "start", "duration", "chord"):
                    assert first[key] == second[key]
    beat, glide = inspect(samples[3])
    assert beat["marks"] == ["beat-repeat:start:", "beat-repeat:stop:"]
    assert [e["start"] for e in beat["events"]] == list("0123")
    assert [e["pitch"] for e in beat["events"]] == ["E4", "E4", "F4", "G4"]
    assert all(e["duration"] == "1" for e in beat["events"])
    a, b, last = glide["events"]
    assert [a["alter"], b["alter"], last["alter"]] == ["1/2", "-1/2", "0"]
    assert a["links"] == [["glissando", "start", "1"]]
    assert b["links"] == [["glissando", "stop", "1"]] and not last["links"]
    from qwen_local_harness.scores import techniques
    bar, = inspect(samples[4])
    assert bar["playing"]["tuning"] == [64, 59, 55, 50, 45, 40] and not techniques.hold(bar)
    entries = bar["playing"]["entries"]
    assert [e["midi"] for e in entries] == [64, 67, 65, 64]
    assert [(e["harmonic"], e["partial"], e["touch"]) for e in entries[:2]] == [
        ("natural", 3, "1/3"), ("artificial", 4, "1/4")]
    for old, new in [("partial 4", "partial 7"), ("<fret>3</fret>", "<fret>2</fret>")]:
        assert techniques.hold(music.inspect(music.parse(samples[4].replace(old, new).encode()))[0])
    print("Yui XML: tuned TAB, two harmonics and inconsistent playing data OK")
    print("Yui XML: 1/2/4 bars, four voices, beat, glissando and fractional alterations OK")


if __name__ == "__main__":
    main()
