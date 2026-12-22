"""T14 paired on-device test. Requires explicit --live-64k and KANADE_RUNTIME.

Generate all eight fixtures here. Run offline recognition, then run the
installed worker with its dedicated model on the exact same PDFs. Keep
both outputs. No user files, no change to the chat or profile settings.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import time

import verify_notation_matrix as matrix


def live(pdf, folder):
    from qwen_local_harness import runtime
    from qwen_local_harness.service import Service
    from vision_session import VisionSources
    from yui import transcribe

    config = runtime.load(Path(os.environ['KANADE_RUNTIME']))
    def idle():
        return (config['host'] == '127.0.0.1' and not runtime.health(config)
                and not runtime.managed(config) and not runtime.guarded(config, 'console'))

    if not idle():
        raise RuntimeError('Local model in use or unavailable')
    audit = config['state_dir'] / 'audit.jsonl'
    prior = audit.stat().st_size if audit.exists() else 0
    stopped = threading.Event()
    stats = {'startup': None, 'seconds': None, 'calls': 0, 'responses': 0}

    class Counted(Service):
        def generate(self, *args, **kwargs):
            stats['calls'] += 1
            answer = super().generate(*args, **kwargs)
            stats['responses'] += int(answer.status_code == 200)
            return answer

    def sample():
        raw = subprocess.check_output(['nvidia-smi', '--query-gpu=memory.used,utilization.gpu',
                                       '--format=csv,noheader,nounits'], timeout=15,
                                      creationflags=matrix.FLAGS)
        return list(map(int, raw.splitlines()[0].split(b',')))
    samples = [sample()]

    def monitor():
        while not stopped.wait(1):
            try:
                samples.append(sample())
            except (ValueError, OSError, subprocess.SubprocessError):
                stats['sample_errors'] = stats.get('sample_errors', 0) + 1
                return

    start = time.monotonic()
    with tempfile.TemporaryDirectory(dir=folder, ignore_cleanup_errors=True) as tmp:
        source = VisionSources(tmp, threading.Event(), lambda _: None)
        thread = threading.Thread(target=monitor, daemon=True)
        thread.start()
        try:
            active, _ = source.config()
            if (not active or active['host'] != '127.0.0.1' or not source.lease
                    or source.lease.child is None or runtime.props(active)['n_ctx'] != 65536
                    or active['_score_ctx'] != 65536):
                raise RuntimeError('Dedicated vision model not verified')
            stats.update(startup=round(time.monotonic()-start, 2), context=65536)
            work = Path(tmp)/'synthetic'
            work.mkdir()
            begin = time.monotonic()
            result = transcribe(Counted(source, 5180), work, pdf, '1')
            stats['seconds'] = round(time.monotonic()-begin, 2)
            (folder/'omr.json').write_text(json.dumps(dict(result=result)), encoding='utf8')
        finally:
            child = getattr(source.lease, 'child', None)
            closed = False
            try:
                source.close()
                closed = True
            finally:
                stopped.set()
                thread.join()
                stats.update(released=closed and child is not None and child.poll() is not None and idle(),
                             audit_growth=audit.stat().st_size-prior if audit.exists() else 0,
                             memory_before=samples[0][0], memory_after=sample()[0],
                             memory_peak=max(s[0] for s in samples), samples=len(samples),
                             gpu_peak=max(s[1] for s in samples))
                (folder/'metrics.json').write_text(json.dumps(stats), encoding='utf8')
                print(folder.name, stats, flush=True)
    if not stats['released'] or stats['audit_growth'] <= 0 or stats.get('sample_errors'):
        raise RuntimeError('Check model release, GPU and audit')


def paired(python, base, output):
    for name, truth, scale in matrix.fixtures():
        path, target = base/name, output/name
        target.mkdir()
        if (path/'truth.musicxml').read_text(encoding='utf8') != truth:
            raise ValueError('Changed synthetic reference')
        (target/'truth.musicxml').write_text(truth, encoding='utf8')
        pdf = 'scan.pdf' if scale else 'print.pdf'
        if not (path/pdf).is_file() or not (path/'print.musicxml').is_file():
            print(name, 'no synthetic source', flush=True)
            continue
        for f in (pdf, 'print.musicxml'):
            shutil.copyfile(path/f, target/f)
        payload = (path/pdf).read_bytes()
        digest = hashlib.sha256(payload).hexdigest()
        run = subprocess.run([python, '-B', '-c',
                              'import sys; from pathlib import Path; from verify_notation_vision import live; '
                              'live(sys.stdin.buffer.read(),Path(sys.argv[1]))', target],
                             cwd=matrix.ROOT/'tools', input=payload, creationflags=matrix.FLAGS,
                             stderr=subprocess.PIPE,
                             env=dict(os.environ, PYTHONUTF8='1', TEMP=str(target), TMP=str(target)))
        if hashlib.sha256((target/pdf).read_bytes()).hexdigest() != digest:
            raise ValueError('Changed synthetic input')
        if run.returncode:
            metrics = target/'metrics.json'
            if not metrics.is_file() or not json.loads(metrics.read_bytes())['released']:
                raise RuntimeError('Check model before retrying')
            (target/'failure.txt').write_text('Live worker failed', encoding='utf8')


def verify_pair(base, output, name, scale):
    failed = []
    pdf = 'scan.pdf' if scale else 'print.pdf'
    a, b = base/name, output/name
    if (not (a/pdf).is_file() or not (b/pdf).is_file() or not (a/pdf).stat().st_size
            or (a/pdf).read_bytes() != (b/pdf).read_bytes()):
        failed.append((name, 'missing or changed PDF'))
    for arm in (a, b):
        try:
            data = json.loads((arm/'omr.json').read_bytes())
            if (arm/'failure.txt').exists() or not isinstance(data, dict) or not isinstance(
                    data.get('result'), dict) or not data['result'].get('xml'):
                raise ValueError
        except (ValueError, OSError):
            failed.append((name, arm.parent.name + ' incomplete'))
    return failed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('python', type=Path)
    parser.add_argument('scratch', type=Path)
    parser.add_argument('--live-64k', action='store_true', required=True)
    args = parser.parse_args()
    if not __debug__ or not os.environ.get('KANADE_RUNTIME'):
        parser.error('Require assertions and configured local runtime')
    scratch = args.scratch.resolve(strict=True)
    python = args.python.resolve(strict=True)
    if any((p/'.git').exists() for p in (scratch, *scratch.parents)):
        parser.error('Choose local scratch outside Git')
    root = Path(tempfile.mkdtemp(dir=scratch, prefix='n08-paired-'))
    print('Synthetic pair', root, flush=True)
    base, output = root/'offline', root/'live'
    base.mkdir()
    output.mkdir()
    matrix.collect(python, base)
    paired(python, base, output)
    failed = []
    for run in (base, output):
        try:
            matrix.evaluate(python, run)
        except RuntimeError as exc:
            if not (run/'confirmation.json').is_file():
                raise
            failed.append((run.name, str(exc)))
    for name, _, scale in matrix.fixtures():
        failed.extend(verify_pair(base, output, name, scale))
        p = output/name/'metrics.json'
        m = json.loads(p.read_bytes()) if p.is_file() else {}
        if (not m.get('released') or m.get('audit_growth', 0) <= 0 or m.get('sample_errors')
                or m.get('seconds') is None or not m.get('responses') or m.get('calls') != m.get('responses')):
            failed.append((name, 'incomplete vision run'))
    if failed:
        sys.exit(str(failed))


if __name__ == '__main__':
    main()
