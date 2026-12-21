"""Run with Yui's existing Python environment. No stored scores or runtime settings."""
import json
import io
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from xml.etree import ElementTree as ET

from qwen_local_harness.scores import adapters

ROOT = Path(__file__).resolve().parents[1]


def generated():
    source = "import {study,xml} from './app/score.mjs'; console.log(xml({bars:study(),part:'vn',title:'Synthetic'}))"
    return subprocess.check_output(["node", "--input-type=module", "-e", source], cwd=ROOT).decode()

def synthetic_pdf(folder):
    (folder/"in.musicxml").write_text(generated(), encoding="utf8")
    subprocess.run([adapters.executable("musescore", {}), "-o", folder/"in.pdf", folder/"in.musicxml"],
                   cwd=folder.parent, check=True, timeout=90, stdout=subprocess.DEVNULL,
                   stderr=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    return (folder/"in.pdf").read_bytes()


def run(task, raw=b""):
    import sys
    env = dict(os.environ, PYTHONUTF8="1")
    env.pop("KANADE_RUNTIME", None)
    env["KANADE_QWEN"] = "off"
    p = subprocess.Popen([sys.executable, "tools/job_runner.py"], cwd=ROOT, env=env,
                         stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    p.stdin.write(json.dumps(dict(task, size=len(raw))).encode()+b"\n"+raw)
    p.stdin.flush()
    events = [json.loads(line) for line in p.stdout]
    p.stdin.close()
    p.stdout.close()
    assert p.wait() == 0
    return events


class Integration(unittest.TestCase):
    @unittest.skipUnless(os.name == "nt", "Windows converter containment")
    def test_cancel_stops_grandchild(self):
        import sys
        import win32api
        import win32event
        script = """
import subprocess, sys, threading, time
from job_runner import watch_cancellation
watch_cancellation(threading.Event(), grace=.2)
child=subprocess.Popen([sys._base_executable,'-c','import time;time.sleep(8)'],
                       stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
print(child.pid,flush=True)
time.sleep(8)
"""
        with subprocess.Popen([sys.executable,"-c",script],cwd=ROOT/"tools",stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE,creationflags=subprocess.CREATE_NO_WINDOW) as worker:
            pid=int(worker.stdout.readline().strip())
            handle=win32api.OpenProcess(0x100000,False,pid)  # SYNCHRONIZE
            try:
                worker.stdin.close()
                self.assertEqual(worker.wait(timeout=5),1)
                self.assertEqual(win32event.WaitForSingleObject(handle,3000),win32event.WAIT_OBJECT_0)
            finally:
                handle.Close()

    def test_correct(self):
        events = run(dict(xml=generated(), spec=dict(op="batch", targets=[
            dict(index=i, kinds=["音高"], text="1音目はファ♯") for i in (1, 3)])))
        assert "result" in events[-1], events[-1]
        self.assertEqual(len(events[-1]["result"]["report"]), 2)
        self.assertEqual(events[-1]["result"]["holds"], [])

    def test_pdf(self):
        with tempfile.TemporaryDirectory(prefix="kanade-test-") as temp:
            original = synthetic_pdf(Path(temp))
            events = run(dict(spec=dict(op="transcribe", pages="1")), original)
        assert "result" in events[-1], events[-1]
        data = events[-1]["result"]
        self.assertIn("<score-partwise", data["xml"])
        self.assertNotRegex(data["xml"], r'<(?:encoder|miscellaneous|source|software)\b|[a-zA-Z]:\\Users\\')
        self.assertTrue(any(e.get("count") == 1 for e in events))
        print("PDF - MusicXML", len(data["xml"]), "characters", len(data["boxes"]), "regions", len(data["holds"]), "holds")
        assert not any("png" in key.lower() for key in data)
        self.assert_score(data)
        if os.environ.get("KANADE_COMPARE"):
            self.compare(original,data)

    def assert_score(self, data):
        # Generated solo exercise. Compare by measure, with normalized durations.
        from qwen_local_harness.scores import music
        def events(text):
            return [[(e["pitch"], e["duration"]) for e in b["events"]]
                    for b in music.inspect(music.parse(text.encode()))]
        expected = events(generated())
        self.assertEqual(len(expected), 8)
        self.assertEqual(sum(map(len, expected)), 32)
        self.assertEqual(events(data["xml"]), expected)
        self.assertEqual(set(data["boxes"]), set(map(str, range(8))))
        for i in range(1, 8):
            prev, cur = (data["boxes"][str(k)] for k in (i-1, i))
            if prev["page"] == cur["page"] and abs(prev["staffTop"]-cur["staffTop"]) < cur["staffSpace"]:
                self.assertLessEqual(prev["x"]+prev["w"], cur["x"]+1e-6)
        audit = data["assessment"]
        self.assertTrue(audit["mapped"])
        self.assertEqual([r[:2] for r in audit["intervals"]], [[i, 1] for i in range(8)])

    def compare(self, original, data):
        import pypdfium2 as pdf
        from PIL import Image, ImageDraw, ImageChops
        with pdf.PdfDocument(original) as document:
            assert len(document)==1
            page = document[0].render(scale=3).to_pil().convert("RGB")
        draw = ImageDraw.Draw(page)
        draw.line((60,35,140,35),fill="silver",width=1)
        draw.text((160,32),"p 1 2 3",fill="firebrick")
        raw=io.BytesIO()
        page.save(raw,format="PNG",compress_level=0)
        packed=io.BytesIO()
        page.save(packed,format="PNG",optimize=True)
        image=Image.open(io.BytesIO(packed.getvalue()))
        assert image.size==page.size and not ImageChops.difference(page,image).getbbox()
        # Run on each input independently instead of assuming identical results from identical pixels.
        task=dict(spec=dict(op="transcribe",pages=""))
        left=run(task,raw.getvalue())[-1]["result"]
        right=run(task,packed.getvalue())[-1]["result"]
        def events(r):
            return [[(n.findtext("pitch/step"),n.findtext("pitch/alter","0"),n.findtext("pitch/octave"),n.findtext("type")) for n in m.findall("note")] for m in ET.fromstring(r["xml"]).findall("part/measure")]
        reference=events({"xml":generated()})
        print("PDF bytes",len(original),"PNG bytes",len(raw.getvalue()),"→",len(packed.getvalue()),"resolution",page.size)
        for label,r in [("pdf",data),("raw",left),("packed",right)]:
            print(label,"measures",len(events(r)),"exact",sum(a==b for a,b in zip(events(r),reference)),"/ 8")
        self.assertEqual(events(left),events(right))
        self.assertEqual(left["boxes"],right["boxes"])


if __name__ == "__main__":
    unittest.main()
