"""One local, non-interactive Kanade job. JSON line plus the verified original on stdin."""
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import time
from xml.etree import ElementTree as ET

from yui import transcribe, LIMIT

def watch_cancellation(cancelled, grace=3):
    """The venv launcher can outlive, or exit before, the actual Python process."""
    if os.name == "nt":
        import win32api
        import win32job
        job = win32job.CreateJobObject(None, "")
        kind = win32job.JobObjectExtendedLimitInformation
        limits = win32job.QueryInformationJobObject(job, kind)
        limits["BasicLimitInformation"]["LimitFlags"] = win32job.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        win32job.SetInformationJobObject(job, kind, limits)
        win32job.AssignProcessToJobObject(job, win32api.GetCurrentProcess())
        # The kernel closes this non-inheritable handle on process exit,
        # including forced termination. Only this job's descendants are affected.
        job.Detach()

    def watch():
        os.read(sys.stdin.fileno(), 1)
        cancelled.set()
        time.sleep(grace)
        # Give the harness a chance to clean up before ending a blocked worker.
        # This thread belongs to a single-use worker and never the GUI server.
        if os.name == "nt":
            os._exit(1)

    threading.Thread(target=watch, daemon=True).start()

def emit(**data):
    print(json.dumps(data, ensure_ascii=False), flush=True)


def crop(raw, r):
    from PIL import Image, ImageOps
    if raw.startswith(b"%PDF-"):
        import pypdfium2 as pdf
        with pdf.PdfDocument(raw) as document:
            page = document[r["page"]-1]
            scale = min(3, 3600/max(page.get_size()))
            image = page.render(scale=scale).to_pil().convert("L")
    else:
        with Image.open(io.BytesIO(raw), formats=["PNG", "JPEG"]) as source:
            if source.width*source.height > 25000000 or r["page"] != 1:
                raise ValueError
            image = ImageOps.exif_transpose(source).convert("L")
    w, h = image.size
    return image.crop((round(w*r["x"]), round(h*r["y"]), round(w*(r["x"]+r["w"])), round(h*(r["y"]+r["h"]))))


def correct(service, raw, task, cancelled):
    from qwen_local_harness.scores import music, review, reader, detail
    from qwen_local_harness.scores.music import require
    root = music.parse(task["xml"].encode())
    targets = task["spec"]["targets"]
    reports, holds, applied = [], [], 0
    until = time.monotonic() + 1800

    def check():
        require(not cancelled.is_set(), "取り消しました")
        remaining = until-time.monotonic()
        require(remaining > 0, "校訂が時間切れになりました")
        return remaining

    for k, item in enumerate(targets):
        check()
        i = item["index"]
        emit(stage="第"+str(i+1)+"小節を検査", count=k, total=len(targets))
        bars = music.inspect(root)
        require(len(root.findall("part")) == 1 and len(bars) <= 512 and i < len(bars))
        instruction = item["text"]
        try:
            try:
                index, candidate = review.correction(f"{i+1}小節目の{instruction}", bars, "r0")
            except music.Problem as error:
                # Non-formula requests use only the saved, explicitly selected region.
                region = item.get("region")
                cfg = reader.available(service) if region else None
                if region and not cfg and getattr(service.sources, "reason", ""):
                    raise music.Problem(service.sources.reason) from error
                if not cfg or not region:
                    raise music.Problem("画像モデルと確定した枠が必要です。定型例　1音目はファ♯") from error
                try:
                    from qwen_local_harness.scores.context import window
                except ModuleNotFoundError:
                    context = json.dumps(bars[i], ensure_ascii=False)
                else:
                    context = window(bars, {i}, cfg.get("_score_ctx", 16384))
                    require(context is not None, "小節情報が入力枠を超過")
                prompt = (
                    f"第{i+1}小節だけを確認。前後の小節は参照のみ。修正が必要な場合のみ、音高の修正1件を「1音目はファ♯4」の形式で pitch に記入。"
                    "それ以外は空欄。記号などの気付きを memo に短く書く。"
                    + json.dumps([task["spec"]["context"], item["kinds"], instruction], ensure_ascii=False) + context
                )
                answer = reader.ask(service, cfg, check, detail.png(crop(raw, region)), prompt,
                                    {"pitch": reader.TEXT, "memo": reader.TEXT})
                reports.append(f"第{i+1}小節　{answer['memo']}")
                if not answer["pitch"] or not {"音高", "臨時記号"}.intersection(item["kinds"]):
                    holds.append(i)
                    continue
                index, candidate = review.correction(f"{i+1}小節目の{answer['pitch']}", bars, "r0")
            require(index == i and {"音高", "臨時記号"}.intersection(item["kinds"]), "音高は依頼対象外です")
            root = music.apply(root, bars, i, candidate)
            applied += 1
            reports.append(f"第{i+1}小節　{candidate['before']} → {candidate['after']}")
        except (music.Problem, reader.Incomplete) as error:
            holds.append(i)
            reports.append(f"第{i+1}小節　{error}")
    check()
    if not applied and len(reports) == len(holds) and all("画像モデルと確定" in t for t in reports):
        raise music.Problem(reports[0])
    emit(stage="小節を検査済み", count=len(targets), total=len(targets))
    return dict(xml=ET.tostring(root, encoding="unicode"), report=reports, holds=holds)


def execute(task, raw, cancelled):
    from qwen_local_harness.service import Service
    from vision_session import VisionSources
    with tempfile.TemporaryDirectory(prefix="kanade-task-", ignore_cleanup_errors=True) as temp:
        last = {}
        def forward(**data):
            last.update(data)
            emit(**data)
        def progress(stage):
            emit(**{**last, "stage": stage})
        source = VisionSources(temp, cancelled, progress)
        if any((p/".git").exists() for p in source.home.parents):
            raise ValueError
        try:
            service = Service(source, 5180)
            if task["spec"]["op"] == "transcribe":
                result = transcribe(service, source.home, raw, task["spec"]["pages"], forward, cancelled)
            else:
                result = correct(service, raw, task, cancelled)
        finally:
            source.close()
        if source.reason and len(result["report"]) < 512:
            result["report"].insert(0, source.reason)
        return result


if __name__ == "__main__":
    try:
        task = json.loads(sys.stdin.buffer.readline(32 << 20))
        size = task["size"]
        if not 0 <= size <= LIMIT:
            raise ValueError
        raw = sys.stdin.buffer.read(size)
        if len(raw) != size:
            raise ValueError
        cancelled = threading.Event()
        watch_cancellation(cancelled)
        result = execute(task, raw, cancelled)
        result["report"] = [" ".join(t.split())[:1024] for t in result["report"] if t]
        emit(result=result)
    except ImportError as error:
        if error.name in ("win32api", "win32job", "pywintypes"):
            emit(error="Windows で結を実行するには pywin32 が必要です。結の仮想環境を確認してください")
        else:
            emit(error="PC の KANADE_PYTHON に結の仮想環境の Python を指定してください")
    except Exception as error:
        reason = str(error) if type(error).__name__ == "Problem" else "結の実行環境・入力形式を確認してください"
        emit(error=" ".join(reason.split())[:300])
