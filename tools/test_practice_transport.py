"""練習・校訂の再生を何度も止め、動かし、鳴らし直す。合成の譜面と本物の Web Audio を使う。npm run build の後に実行。"""
import functools, http.server, json, os, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from test_notation_touch import FIXTURE, Static

DIST = Path(os.environ.get('KANADE_DIST', 'dist'))
# 鳴っている、または鳴る予定の音を数える
WATCH = """
window.alive=new Set();window.stuck=false;
{const S=AudioScheduledSourceNode.prototype,start=S.start,stop=S.stop;
 for(const P of [OscillatorNode.prototype,AudioBufferSourceNode.prototype]){const go=P.hasOwnProperty('start')?P.start:start;P.start=function(t=0,...a){this.from=t;this.till=Infinity;alive.add(this);return go.call(this,t,...a)}}
 S.stop=function(t=0){this.till=t;return stop.call(this,t)};
 const R=AudioContext.prototype.resume,st=Object.getOwnPropertyDescriptor(BaseAudioContext.prototype,'state');
 AudioContext.prototype.resume=function(){if(window.stuck===true)window.stuck=this;return window.stuck===this?new Promise(()=>{}):R.call(this)};
 Object.defineProperty(BaseAudioContext.prototype,'state',{get(){return window.stuck===true||window.stuck===this?'interrupted':st.get.call(this)}})}
window.sounding=()=>[...alive].filter(n=>{const t=n.context.currentTime;return n.till>t+.06&&n.till>n.from}).length;
"""
SETUP = """
const {createScore:makeLong}=await import('/document.mjs');
window.T={
 async open(){const bars=Array.from({length:24},(_,i)=>[0,1,2,3].map(k=>({p:28+(i+k)%8,d:2,r:false,a:0,art:'',dyn:'',finger:''})));const x=makeLong({title:'合成の練習',part:'Violin',genre:'',concert:'',bass:false,bars});items=[x];await io(s=>s.put(record(x),x.id));await activate(x);u.workspace='practice';bpm=150;render()},
 toggle:()=>{play().catch(fail)},stop:()=>stop(),move:i=>{const on=playing;stop();goto(i,0);render();if(on)play().catch(fail)},tempo:v=>{tempo(v)?.catch?.(fail)},edit:()=>edit(()=>{c.bars[at][0].p=30}),
 state:()=>({playing,offset:currentVisit?.offset??null,at,label:document.querySelector('.play')?.textContent??''})};
"""


def check(browser, origin, width, height):
    page = browser.new_context(viewport=dict(width=width, height=height), has_touch=width < 1000, service_workers='block').new_page(); errors = []; page.on('pageerror', lambda e: errors.append(str(e))); page.add_init_script(WATCH)
    page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin + '/') else r.abort())
    page.route(origin + '/main.mjs', lambda r: r.fulfill(content_type='text/javascript', body=(DIST / 'main.mjs').read_text(encoding='utf8') + FIXTURE + SETUP))
    page.goto(origin); page.wait_for_selector('[data-do="commands"],#top [data-do]', state='attached'); page.wait_for_function('()=>window.T'); page.evaluate('T.open()'); out = {}
    state = lambda: page.evaluate('T.state()'); quiet = lambda: page.evaluate('sounding()')

    def heard(offset, seconds=3):
        for _ in range(int(seconds * 20)):
            if state()['offset'] is not None and state()['offset'] >= offset: return state()['offset']
            page.wait_for_timeout(50)
        return state()['offset']
    # 1　止めたら残りが鳴らない。動かした所から鳴る
    left = moved = 0
    for i in (5, 14, 2, 19):
        page.evaluate('i=>T.move(i)', i); page.evaluate('T.toggle()'); moved += heard(i) not in (i, i + 1); page.wait_for_timeout(150); page.evaluate('T.stop()'); left += quiet() > 0
    # 鳴らしたまま動かす
    page.evaluate('T.toggle()')
    for i in (8, 3, 20): page.evaluate('i=>T.move(i)', i); page.wait_for_timeout(300); moved += state()['offset'] not in (i, i + 1)
    page.evaluate('T.stop()'); left += quiet() > 0; out['left'], out['moved'] = left, moved
    # 2　テンポを変えても、鳴っていた小節から続く
    page.evaluate('T.move(4)'); page.evaluate('T.toggle()'); was = heard(6, 8); page.evaluate('T.tempo(120)'); page.wait_for_timeout(400); out['tempo'] = [was, state()['offset']]; page.evaluate('T.stop()')
    # 3　連打。最後の状態だけが残る
    storm = 0
    for r in range(6):
        for k in range(15 + r % 2): page.evaluate("k=>k%4==3?T.move(k):T.toggle()", k); page.wait_for_timeout((k * 37) % 60)
        page.wait_for_timeout(250); s = state(); storm += s['playing'] != ('停止' in s['label']) or s['playing'] != (quiet() > 0); page.evaluate('T.stop()'); storm += quiet() > 0
    out['storm'] = storm
    # 4　直すと止まり、鳴り残らない
    page.evaluate('T.toggle()'); page.wait_for_timeout(300); page.evaluate('T.edit()'); out['edit'] = [state()['playing'], quiet()]
    # 5　電話などで音の時計が止まり、再開の返事が来ないとき
    page.evaluate('T.stop();window.stuck=true;T.toggle()'); page.wait_for_timeout(2600); out['wake'] = [state()['playing'], quiet() > 0]; page.evaluate('T.stop()'); out['errors'] = errors
    print(width, json.dumps(out, ensure_ascii=False)); return out


handler = functools.partial(Static, directory=str(DIST)); server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler); threading.Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required'])
    for size in ((1440, 900), (390, 844)):
        r = check(browser, f'http://127.0.0.1:{server.server_port}', *size)
        if '--measure' not in sys.argv: assert (r['left'], r['moved'], r['storm'], r['edit'], r['wake'], r['errors']) == (0, 0, 0, [False, 0], [True, True], []) and r['tempo'][1] >= r['tempo'][0], r
    browser.close(); print('OK' if '--measure' not in sys.argv else '測定のみ')
