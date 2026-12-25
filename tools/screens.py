"""Run the screen tests against the built app, a few at a time. Synthetic data only.

npm run build and npm run build:mobile first. With names, only those are run:
    python tools/screens.py test_menus test_fix
Tests that need a server get one each, on a free port and with an empty vault.
"""
import os, pathlib, socket, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor

SERVED = ['test_k01', 'test_k04', 'test_k07', 'test_k09', 'test_scoreflow', 'test_preferences', 'test_sync_stay', 'test_tags']
# A cloud, an installed desktop build, MuseScore's or Yui's own runtime. See docs/ARCHITECTURE.md.
APART = ['test_k02', 'test_k03', 'test_k04_sync', 'test_k06', 'test_desktop', 'test_jobs', 'test_vision_session']


def run(name):
    env = dict(os.environ, PYTHONUTF8='1')
    env.setdefault('KANADE_DIST', 'dist')
    server, began = None, time.time()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as vault:
        if name in SERVED:
            with socket.socket() as s:
                s.bind(('127.0.0.1', 0))
                port = s.getsockname()[1]
            env.update(KANADE_TEST_PORT=str(port), KANADE_VAULT=vault)
            server = subprocess.Popen(['node', 'tools/serve.mjs'], env=env, stdout=subprocess.PIPE)
            server.stdout.readline()
        try:
            r = subprocess.run([sys.executable, f'tools/{name}.py'], env=env, capture_output=True, text=True,
                               encoding='utf8', errors='replace', timeout=600)
            code, out = r.returncode, r.stdout + r.stderr
        except subprocess.TimeoutExpired as e:
            code, out = 'timeout', str(e.stdout or '')
        finally:
            if server:
                server.kill()
    print(f'{"OK    " if code == 0 else "FAILED"} {name}  {time.time() - began:.0f}s', flush=True)
    if code != 0:
        print(out[-2500:], flush=True)
    return code == 0


if __name__ == '__main__':
    every = sorted(p.stem for p in pathlib.Path('tools').glob('test_*.py') if p.stem not in APART)
    with ThreadPoolExecutor(int(os.environ.get('JOBS', 4))) as pool:
        done = list(pool.map(run, sys.argv[1:] or every))
    sys.exit(not all(done))
