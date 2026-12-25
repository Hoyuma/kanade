"""試験だけに使う、結の代わり。決まった候補を返す。同じ場所の mode で動きを変える（ok・paced・slow・error・empty）。モデルは動かさない。"""
import json, os, pathlib, sys, threading, time
here = pathlib.Path(os.environ['KANADE_FAKE_YUI']); task = json.loads(sys.stdin.buffer.readline().decode('utf8')); mode = (here / 'mode').read_text(); stop = threading.Event()
threading.Thread(target=lambda: (sys.stdin.buffer.read(1), stop.set()), daemon=True).start(); say = lambda **x: print(json.dumps(x, ensure_ascii=False), flush=True)
with open(here / 'runs', 'a', encoding='utf8') as f: f.write(json.dumps(dict(ids=[p['id'] for p in task['pieces']], images=[p['id'] for p in task['pieces'] if p.get('image')])) + '\n')
say(note='結を起こしています')
if mode == 'error': say(error='結の GPU 使用許可を確認してください'); sys.exit(0)
for p in task['pieces']:
    say(at=p['id']); stop.wait(20 if mode == 'slow' else 4 if mode == 'paced' else .3)
    if stop.is_set(): (here / 'stopped').write_text('1'); sys.exit(0)
    say(id=p['id'], tags=[] if mode == 'empty' else [dict(name='静かな曲', why='弱い音が多い'), dict(name='夜の曲', why='題名')])
say(end=True)
