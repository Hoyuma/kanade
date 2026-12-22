"""Opt-in local T14. Run with Yui's Python. Only --model starts the configured vision lease."""
import argparse
from pathlib import Path
import subprocess
import tempfile
import threading
import time
from xml.etree import ElementTree as ET

import pypdfium2 as pdf
from qwen_local_harness.scores import adapters, compare, music, review
from qwen_local_harness.service import Service
from vision_session import VisionSources

ROOT = Path(__file__).resolve().parents[1]
NOTES = [(1, 0), (3, 1), (5, 2), (7, 3)]


def render(folder, name, raw):
    source = folder / (name + ".musicxml")
    target = source.with_suffix(".pdf")
    source.write_bytes(raw)
    subprocess.run([adapters.executable("musescore", {}), "-o", target, source], cwd=folder,
                   creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                   check=True, timeout=90, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    with pdf.PdfDocument(target) as doc:
        frames = [im for _, im in compare.locate(doc[0].render(scale=3).to_pil().convert("L"))]
    assert len(frames) == 8
    return music.inspect(music.parse(raw)), frames


def run(folder, model):
    code = "import {study,xml} from './app/score.mjs'; console.log(xml({bars:study(),part:'vn',title:'Synthetic'}))"
    raw = subprocess.check_output(["node", "--input-type=module", "-e", code], cwd=ROOT)
    low, a = render(folder, "low", raw)
    tree = ET.fromstring(raw)
    for i, n in NOTES:
        pitch = tree.findall("part/measure")[i].findall("note")[n].find("pitch")
        assert pitch.findtext("step") == "B" and pitch.findtext("octave") == "4"
        pitch.find("octave").text = "5"
    high, b = render(folder, "high", ET.tostring(tree, encoding="utf-8"))
    source = VisionSources(folder, threading.Event(), lambda _: None)
    deadline = time.monotonic() + 1200

    def check():
        if time.monotonic() > deadline:
            raise TimeoutError
        return deadline - time.monotonic()

    correct = held = wrong = controls = 0
    try:
        if model:
            cfg, _ = source.config()
            if not cfg or cfg.get("_score_ctx") != 65536:
                raise RuntimeError("64K の画像校正用プロファイルを利用できません")
            service = Service(source, 5180)
        for i, n in NOTES:
            for left, right, bars, before, after in (
                (a, b, high, "B5", "B4"), (b, a, low, "B4", "B5"), (a, a, low, None, None), (b, b, high, None, None)
            ):
                bar = bars[i]
                images = [compare.feature(side[i], bar) for side in (left, right)]
                delta = compare.octave_delta(bar, *images)
                if before:
                    assert delta and delta[:4] == (n, "set_pitch", before, after)
                else:
                    assert not delta and all(images)
                if not model:
                    continue
                found, reason = review.infer(service, [(i, left[i], right[i])], bars, "r0", check)
                if not found:
                    if before or reason:
                        held += 1
                    else:
                        controls += 1
                    continue
                j, candidate = found[0]
                expected = dict(event_id=bar["events"][n]["event_id"], action="set_pitch",
                                before=before, after=after, revision="r0")
                if before and not reason and len(found) == 1 and i == j and all(
                    candidate.get(k) == v for k, v in expected.items()
                ):
                    correct += 1
                else:
                    wrong += 1
        print("geometry 8 differences + 8 controls OK")
        if model:
            print("64K proposals", correct, "controls", controls, "held", held, "wrong", wrong)
            assert (correct, controls, held, wrong) == (8, 8, 0, 0)
    finally:
        source.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", action="store_true")
    with tempfile.TemporaryDirectory(prefix="kanade-height-") as home:
        run(Path(home), parser.parse_args().model)
