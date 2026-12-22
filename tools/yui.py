"""Optional loopback host. Uses the installed Yui Python package, never the chat session."""
import base64
import io
import json
import os
from pathlib import Path
import re
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from xml.etree import ElementTree as ET

HOST = "127.0.0.1:5180"
ROOT = Path(__file__).resolve().parents[1] / "dist"
LOCK = threading.Lock()
LIMIT = 96 << 20
TYPES = {"js":"text/javascript","css":"text/css","html":"text/html","mjs":"text/javascript","txt":"text/plain",
         "ttf":"font/ttf","bcmap":"application/octet-stream","pfb":"application/octet-stream",
         "webmanifest":"application/manifest+json","svg":"image/svg+xml"}

def regions(folder):
    pages = json.loads((folder / "mapping.json").read_text())
    coords = json.loads((folder / "source/map.json").read_text())
    out = {}
    for i, item in enumerate(coords):
        page = pages[item["page"]-1]
        w, h = page["pixels"]
        a,b,c,d = item["box"]
        x,y = max(0,a/w),max(0,b/h)
        width,height = min(c/w,1)-x,min(d/h,1)-y
        if width >= .01 and height >= .01:
            out[str(i)] = dict(page=page["page"],x=x,y=y,w=width,h=height)
    return out

def clean_recognition(xml):
    # Recognition tools put their local filenames, user names and software
    # details here. This is the generated result, never the received original.
    root = ET.fromstring(xml)
    for node in root.iter():
        if node.tag.rsplit("}", 1)[-1] == "identification":
            for child in list(node):
                tag = child.tag.rsplit("}", 1)[-1]
                if tag == "encoding":
                    # Keep MusicXML layout capabilities, but never the
                    # workstation's encoder name, notes or software metadata.
                    supports = []
                    for feature in child:
                        if feature.tag != "supports" or feature.get("type") not in ("yes", "no"):
                            continue
                        fields = {k: v for k, v in feature.attrib.items()
                                  if k in ("type", "element", "attribute", "value")
                                  and re.fullmatch(r"[a-zA-Z0-9_.:-]{1,80}", v)}
                        if "element" in fields:
                            supports.append(ET.Element("supports", fields))
                    child.clear()
                    child.extend(supports)
                    if supports:
                        continue
                if tag in ("source", "miscellaneous", "encoding"):
                    node.remove(child)
    return ET.tostring(root, encoding="unicode")


def transcribe(service, work, raw, pages, progress=None, cancelled=None):
    from qwen_local_harness.scores import upload, signature, pipeline, music
    data = {"pages": pages}
    if raw.startswith(b"%PDF-"):
        data["binary"] = bytearray(raw)
    else:
        music.require(len(raw) <= 18 << 20)
        mime = "png" if raw.startswith(b"\x89PNG") else "jpeg"
        data["url"] = "data:image/"+mime+";base64,"+base64.b64encode(raw).decode()
    kind, original, selected = upload(data)
    fingerprint = signature(kind,selected)
    fingerprint.update(original)
    state = dict(kind=kind,pages=selected,choices={},fingerprint=fingerprint.hexdigest(),
                 attempt=1,history=[],holds=[],rejected=[],pending=[],tried=0,metadata={},
                 header_done=False,survey_rev=None,completed_pages=0,span=[],page=[],measures=0,
                 target=[],calls=0,checked=[],unchecked=0,vision="",mapped=False,reason="",
                 best=None,initial=None,opened=None,elapsed=0,notes_audited=False)
    folder = work / "1"
    folder.mkdir()
    # The local harness validates the independent received copy as well
    # as the job input before offering a recovery. Both stay in this job's
    # private temporary directory, including when the source is an image.
    for path in (work / "original", folder / "input"):
        with path.open("xb") as saved:
            saved.write(original)
    def update(**patch):
        state.update(patch)
        if progress:
            stage = state.get("stage", "")
            if state.get("mapped") and state["measures"]:
                stage += f" ・ 比較 {len(state['checked'])}/{state['measures']} 区間 ・ 未評価 {state['unchecked']}"
            progress(stage=stage, count=state["completed_pages"],
                     total=len(state["page"]), span="–".join(map(str, state["span"])))

    pipe = pipeline.Pipeline(service, folder, state, update, cancelled or threading.Event(), threading.RLock())
    # prepare includes OMR, rendering, structural checks and the vision audit.
    # work("start") additionally launches a desktop editor, which Kanade doesn't need.
    pipe.prepare()
    pipe.check()
    xml = clean_recognition((folder / state["best"] / "score.musicxml").read_bytes())
    return score_result(folder, state, xml)


def score_result(folder, state, xml):
    from qwen_local_harness.scores import alignment, music
    total = len(ET.fromstring(xml).findall("part/measure"))
    report = [state["vision"], state["reason"]]
    extra = {}
    try:
        from qwen_local_harness.scores import assessment
    except ImportError:
        # Older installed harnesses have the expansion plan but not reliable checked counts.
        assessment = None
    if assessment:
        audit = assessment.build(folder, state)
        extra["assessment"] = audit
        spans = [(start, count) for start, count, _ in audit["intervals"]]
        findings = [(i, audit["reasons"][key]) for i, key in audit["findings"]]
        report.append("照合記録 v2 ・ 未確認の範囲と理由は対応版の奏で確認してください。")
    else:
        directory = folder / state["best"]
        rests = {}
        if (directory / "intervals.musicxml").is_file():
            rests = json.loads((directory / "layout.json").read_bytes())["rests"]
        spans, start = [], 0
        for i in range(state["measures"]):
            count = rests.get(str(i), 1)
            music.require(type(count) is int and 1 <= count <= 99)
            spans.append((start, count))
            start += count
        findings = [(None if h.get("header") or h.get("scope") == "score" or
                     (not state["mapped"] and h["reason"].startswith("比較不能")) else h["index"],
                     h["reason"]) for h in state["holds"]]
        report.append("旧版の結のため比較範囲は不明です。")
    music.require(spans and sum(n for _, n in spans) == total, "最終版の小節対応を確認できません")
    holds = set()
    for index, reason in findings:
        if index is not None:
            music.require(type(index) is int and 0 <= index < len(spans))
            start, count = spans[index]
            holds.update(range(start, start+count))
        if not assessment:
            # The legacy reader can only associate one position with each line.
            if index is None:
                report.append(reason)
            else:
                report.extend(f"第{i+1}小節　{reason}" for i in range(start, start+count))
    if len(report) > 511 or any(len(line)>1024 for line in report):
        raise music.Problem("旧版の結では全指摘を保存できません。結を更新するかページ範囲を絞って再依頼してください。")
    boxes = {}
    if state["mapped"]:
        try:
            entries = alignment.build(folder, state)["intervals"]
            music.require(len(entries) == len(spans))
            for index, entry in enumerate(entries):
                start, count = spans[index]
                music.require((entry["index"], entry["xmlStart"], entry["xmlCount"]) == (index, start, count))
                r = entry["region"]
                y = max(0, r["staffTop"] - 5*r["staffSpace"])
                h = min(1, r["staffTop"] + 9*r["staffSpace"]) - y
                if min(r["w"], h) < .01:
                    continue
                points = [p["u"] for p in entry["points"] if p["kind"] in ("note", "rest")]
                if points != sorted(set(points)) or count > 1:
                    points = []
                for i in range(start, start+count):
                    boxes[str(i)] = dict(**r, y=y, h=h, anchors=points)
        except (ValueError, KeyError, OSError, ImportError, IndexError, TypeError, ET.ParseError):
            boxes = {}
    return dict(xml=xml, boxes=boxes, skipped=state.get("skipped", []),
                holds=sorted(holds), report=report, **extra)


def picture(text):
    from PIL import Image
    with Image.open(io.BytesIO(base64.b64decode(text,validate=True)),formats=["PNG"]) as im:
        if im.width*im.height>2500000:
            raise ValueError
        return im.convert("L")

def inspect_score(service, data, op):
    from qwen_local_harness.scores import music, review
    root = music.parse(data["xml"].encode())
    bars = music.inspect(root)
    music.require(len(root.findall("part"))==1 and len(bars)<=512)
    i = data["at"]
    music.require(type(i) is int and 0 <= i < len(bars))
    until = time.monotonic()+300
    def check():
        left=until-time.monotonic()
        music.require(left>0,"精査が時間切れになりました")
        return left
    if op=="correct":
        index, candidate=review.correction(data["text"],bars,"r0")
        music.require(i==index,"指定された小節と指示が一致しません")
    else:
        pair=(i,picture(data["source"]),picture(data["render"]))
        changes,error=review.infer(service,[pair],bars,"r0",check)
        if error:
            raise music.Problem(error)
        if not changes:
            return dict(report=["修正候補はありません。原譜も確認してください。"])
        index,candidate=changes[0]
        music.require(index==i)
    revised = music.apply(root,bars,i,candidate)
    return dict(report=[f"{candidate['before']} → {candidate['after']}　{candidate['evidence']}"],
                xml=ET.tostring(revised,encoding="unicode"))

def execute(op, raw, pages):
    from qwen_local_harness.service import Service
    from vision_session import VisionSources
    with tempfile.TemporaryDirectory(prefix="kanade-", ignore_cleanup_errors=True) as tmp:
        source = VisionSources(tmp, threading.Event(), lambda stage: None)
        if any((p / ".git").exists() for p in source.home.parents):
            raise ValueError
        try:
            service = Service(source, 5180)
            if op == "transcribe":
                return transcribe(service, source.home, raw, pages)
            return inspect_score(service, json.loads(raw), op)
        finally:
            source.close()

def allowed(headers):
    return (headers.get("Host")==HOST and headers.get("Origin")=="http://"+HOST
            and headers.get("X-Kanade")=="1" and not headers.get("Transfer-Encoding"))

class Host(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def send(self,status,data,kind="application/json"):
        if isinstance(data,dict):
            data=json.dumps(data,ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type",kind)
        self.send_header("Content-Length",str(len(data)))
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Content-Security-Policy","frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        name="index.html" if self.path=="/" else self.path[1:]
        path=ROOT/name
        if (self.headers.get("Host")!=HOST or
            not re.fullmatch(r"(?:(?:cmaps|standard_fonts)/)?[-a-zA-Z0-9_.]+",name)
            or path.suffix[1:] not in TYPES or not path.is_file() or not path.resolve().is_relative_to(ROOT)):
            return self.send(404,{})
        self.send(200,path.read_bytes(),TYPES[path.suffix[1:]])

    def do_POST(self):
        op=self.path.removeprefix("/yui/")
        if not allowed(self.headers) or op not in ("transcribe","correct","inspect"):
            return self.send(403,{})
        if not LOCK.acquire(False):
            return self.send(409,dict(error="結は別の楽譜を処理中です"))
        try:
            size=int(self.headers.get("Content-Length","0"))
            if not 0<size<=(LIMIT if op=="transcribe" else 12<<20):
                return self.send(413,dict(error="容量が範囲外です"))
            self.connection.settimeout(30)
            raw=self.rfile.read(size)
            if len(raw)!=size:
                raise ValueError
            result=execute(op,raw,self.headers.get("X-Pages",""))
        except ImportError:
            return self.send(503,dict(error="結を導入した Python 環境で奏を起動してください"))
        except Exception as err:
            message=str(err) if type(err).__name__=="Problem" else "結の実行環境・入力形式・互換性を確認してください"
            return self.send(422,dict(error=message))
        finally:
            LOCK.release()
        self.send(200,result)

if __name__=="__main__":
    if not (ROOT/"index.html").exists():
        raise SystemExit("npm run build を先に実行してください")
    print("http://"+HOST+"/")
    ThreadingHTTPServer(("127.0.0.1",5180),Host).serve_forever()
