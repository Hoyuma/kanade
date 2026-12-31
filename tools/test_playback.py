"""再生の連打・位置変更・曲の切り替え。合成の曲と音だけを使う。
npm run build と npm run build:mobile の後に、python tools/test_playback.py [pc|phone] [--measure]
--measure は直す前後を比べるための数字だけを出し、合否を決めない。"""
import functools, http.server, json, sys, threading, time
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
which = [a for a in sys.argv[1:] if not a.startswith('--')] or ['pc', 'phone']
measure = '--measure' in sys.argv
PAGE = b'<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="workspace.css"><link rel="stylesheet" href="compose.css"><link rel="stylesheet" href="listen.css"><link rel="stylesheet" href="tablet.css"><body><section id="listen" hidden></section>'


def serve(folder):
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass

        def do_GET(self):
            if self.path != '/bench': return super().do_GET()
            self.send_response(200); self.send_header('content-type', 'text/html'); self.send_header('content-length', str(len(PAGE))); self.end_headers(); self.wfile.write(PAGE)
    Quiet.extensions_map = {**Quiet.extensions_map, '.mjs': 'text/javascript'}
    # 標準の待ち行列は5つ。ページは一度に多くのファイルを読むので、混むと断られて起動できない
    class Server(http.server.ThreadingHTTPServer): request_queue_size = 256
    s = Server(('127.0.0.1', 0), functools.partial(Quiet, directory=str(root / folder)))
    threading.Thread(target=s.serve_forever, daemon=True).start(); return f'http://127.0.0.1:{s.server_port}/bench'


WAV = '''window.wav=(seconds,hz,rate=8000)=>{const n=Math.round(seconds*rate),b=new DataView(new ArrayBuffer(44+n*2)),s=(o,t)=>[...t].forEach((c,i)=>b.setUint8(o+i,c.charCodeAt(0)));s(0,'RIFF');b.setUint32(4,36+n*2,true);s(8,'WAVEfmt ');b.setUint32(16,16,true);b.setUint16(20,1,true);b.setUint16(22,1,true);b.setUint32(24,rate,true);b.setUint32(28,rate*2,true);b.setUint16(32,2,true);b.setUint16(34,16,true);s(36,'data');b.setUint32(40,n*2,true);for(let i=0;i<n;i++)b.setInt16(44+i*2,Math.sin(i/rate*hz*6.283)*3000,true);return new Blob([b],{type:'audio/wav'})};
window.wait=ms=>new Promise(r=>setTimeout(r,ms));'''
# 作曲の再生だけを取り出して動かす。音はすぐできていることにし、受け取りの遅れを変えられる。
PC = '''async()=>{
 const {player}=await import('./compose-player.mjs'),{parse}=await import('./engine-notation.mjs');
 const urls=new Map(),make=URL.createObjectURL.bind(URL);URL.createObjectURL=b=>{const u=make(b);urls.set(u,b.name);return u};
 const audios=new Set(),real=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){audios.add(this);return real.call(this)};
 const sounds={};for(const [k,hz] of [['A',300],['B',500]])sounds[k]=await wav(60,hz).arrayBuffer();
 let now='A',delay=0,errors=[];
 const p=player({fetchSound:async(v,m,id)=>{const who=id?.slice(2)??now;await wait(delay);const b=new Blob([sounds[who]],{type:'audio/wav'});b.name=who;return b},fetchKit:()=>{throw Error('録音は使わない')},askRender:async()=>{await wait(delay/2);return {state:'ready'}},onstate:e=>e&&errors.push(e)});
 const text=n=>parse('title '+n+'\\nkey C\\ntempo 1 120\\npart sbass\\n@sbass 1 c2:1 | c2:1 | c2:1 | c2:1');
 const piece={A:text('A'),B:text('B')},go=(k,at=0)=>{now=k;return p.play({id:'p-'+k,piece:piece[k],version:1,mute:[]},at).catch(e=>{if(e.name!=='AbortError')errors.push(e.message)})};
 const sounding=()=>[...audios].filter(a=>!a.paused).map(a=>urls.get(a.src)).join('+'),out={};
 await go('A');await wait(200);out.first=sounding();p.stop();await go('B');await wait(200);out.other=sounding();p.stop();await wait(50);out.stopped=sounding();
 // 受け取っている間に止める
 delay=200;let late=0;for(let i=0;i<8;i++){go(i%2?'A':'B');await wait(60+i*45);p.stop();await wait(500);if(sounding()||p.playing())late++;p.stop()}out.late=late;
 // 切り替えの途中でさらに切り替える
 let wrong=0;for(let i=0;i<6;i++){go('A');await wait(30+i*40);await Promise.race([go('B',i),wait(1500)]);await wait(400);if(sounding()!=='B')wrong++;p.stop()}out.wrong=wrong;
 // 連打。最後の操作だけが残る
 delay=25;let storm=0;for(let r=0;r<10;r++){for(let i=0;i<25;i++){Math.random()<.4?p.stop():go(Math.random()<.5?'A':'B',Math.random()*30);await wait(Math.random()*20)}const end=r%2;if(end)go('B',7);else p.stop();await wait(500);const at=p.position();if(end?sounding()!=='B'||!(at>7&&at<9):sounding()||p.playing())storm++;p.stop()}out.storm=storm;out.errors=[...new Set(errors)];return out}'''
PHONE = '''async([many])=>{
 const {openLibrary,io}=await import('./storage.mjs'),{pack}=await import('./sound-parcel.mjs'),{parse,clock}=await import('./engine-notation.mjs'),L=await import('./listen.mjs'),db=await openLibrary();
 const text=window.pieceText;
 const P=parse(text);while(P.parts.length<many){const q=structuredClone(P.parts[P.parts.length%24]);q.id+='x'+P.parts.length;q.name+='２';q.notes.forEach(n=>n.id=q.id+n.id);P.parts.push(q)}
 const seconds=clock(P)(P.end)+1,file=await pack({piece:'p-0000000a',version:1,title:P.title,seconds,music:P,audio:wav(seconds,220)});
 await io(db,(s,f,t)=>{f.put(file,['listen','p-0000000a']);f.put(file,['listen','p-0000000a','before']);t.put({piece:'p-0000000a',id:'s1',version:2,title:P.title,seconds,size:file.size,at:new Date().toISOString(),words:'',older:{version:1,size:file.size}},['listen','p-0000000a'])});
 localStorage.setItem('kanade-listen-sound','"final"');window.reopen=()=>L.openListen(db,()=>{window.left=true},'p-0000000a');const t=performance.now();reopen();while(!document.querySelector('.lview canvas'))await wait(10);window.L=L;return {parts:P.parts.length,open:Math.round(performance.now()-t)}}'''


def pc(browser):
    page = browser.new_page(); page.add_init_script(WAV); page.goto(serve('dist')); r = page.evaluate(PC); print('PC', json.dumps(r, ensure_ascii=False))
    if not measure: assert (r['first'], r['other'], r['stopped'], r['late'], r['wrong'], r['storm'], r['errors']) == ('A', 'B', '', 0, 0, 0, []), r


def phone(browser):
    text = (root / 'engine/pieces/dawn-fleet.txt').read_text(encoding='utf8')
    ctx = browser.new_context(viewport=dict(width=390, height=844), device_scale_factor=3, has_touch=True, is_mobile=True); page = ctx.new_page(); page.add_init_script(WAV + 'window.pieceText=' + json.dumps(text)); errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(serve('mobile')); out = page.evaluate(PHONE, [39]); cdp = ctx.new_cdp_session(page); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 6}); page.wait_for_timeout(400)
    page.evaluate('''()=>{window.long=[];new PerformanceObserver(l=>{for(const e of l.getEntries())long.push(Math.round(e.duration))}).observe({entryTypes:['longtask']});
      window.A=L.inspect().audio;window.events=[];for(const k of ['play','pause'])A.addEventListener(k,()=>events.push([k,performance.now()]))}''')
    tap = lambda s: page.locator(s).first.dispatch_event('click')
    # 1　流している間に、画面が固まる時間
    # 全員が鳴る頂点の少し前から。画面の更新の間隔も見る
    page.evaluate("()=>{A.currentTime=62;window.gaps=[];let last=performance.now();const f=t=>{const n=performance.now();gaps.push(n-last);last=n;requestAnimationFrame(f)};requestAnimationFrame(f)}"); page.wait_for_timeout(600); page.evaluate('gaps.length=long.length=0')
    tap('[data-l=play]'); page.wait_for_timeout(12000); out['long'] = page.evaluate('long.splice(0)'); g = page.evaluate('gaps.map(Math.round).sort((a,b)=>b-a)'); out['gaps'] = g[:6]; out['frames'] = len(g); out['stuck'] = max(out['long'] + g[:1])
    out['canvas'] = page.evaluate("(()=>{const c=document.querySelector('.lview canvas');return [c.width,c.height]})()")
    # 2　止めるボタンを押してから止まるまで。曲のいろいろな所で、実際の指の操作として押す
    # 操作が隠れている。押すと出るだけで、止まらない（ボタンのあった場所を押しても）
    assert page.locator('.big:visible').count() == 0; page.touchscreen.tap(200, 750); page.wait_for_timeout(150); assert page.locator('.big:visible').count() == 1 and not page.evaluate('A.paused'), '出てきたボタンを押してしまう'
    box = page.locator('.big').first.bounding_box(); x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2; waits = []
    page.evaluate("()=>{addEventListener('pointerdown',e=>window.down=e.timeStamp,true)}")
    for k in range(10):
        if page.evaluate('A.paused'): page.evaluate('A.play()')
        page.evaluate('k=>{A.currentTime=62+k*3.1}', k); page.wait_for_timeout(330 + 137 * k % 400); page.evaluate('events.length=0'); page.touchscreen.tap(x, y); page.wait_for_timeout(500)
        waits.append(page.evaluate("(()=>{const p=events.find(e=>e[0]==='pause');return p?Math.round(p[1]-window.down):9999})()"))
    out['stop'] = waits
    # 3　人の速さの連打（0.13秒おき）。偶数回なら元の状態、奇数回なら逆
    bad = 0
    for k in range(6):
        page.evaluate('A.pause()'); page.wait_for_timeout(150); n = 6 + k % 2
        for _ in range(n): page.touchscreen.tap(x, y); page.wait_for_timeout(130)
        page.wait_for_timeout(500); bad += page.evaluate('A.paused') != (n % 2 == 0)
    out['parity'] = bad
    # 3b　固まっている間に「止める」を2回・4回押す。どれも「止める」と見えていたので、止まるのが正しい
    held = 0
    for n in (2, 4, 2):
        page.evaluate('A.play()'); page.wait_for_timeout(400); page.evaluate('()=>{setTimeout(()=>{const t=performance.now();while(performance.now()-t<900);},30)}'); time.sleep(.12)
        for _ in range(n):
            for kind in ('touchStart', 'touchEnd'): cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y}] if kind == 'touchStart' else []})
        page.wait_for_timeout(1300); held += not page.evaluate('A.paused'); page.evaluate('A.pause()'); page.wait_for_timeout(150)
    out['held'] = held
    # 4　止まっているときに小節を押す・区間を押す
    page.evaluate('A.pause()'); page.wait_for_timeout(100); c = page.locator('.lview canvas').bounding_box(); page.touchscreen.tap(c['x'] + c['width'] * .8, c['y'] + 120); page.wait_for_timeout(500); out['tap_starts'] = not page.evaluate('A.paused'); page.evaluate('A.pause()')
    # 5　位置のつまみを速く動かす。終わった所に止まるか
    drag = 0
    for k in range(4):
        page.evaluate('A.play()'); page.wait_for_timeout(200)
        want = page.evaluate("async k=>{const r=document.querySelector('.lseek input');r.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));let v;for(let i=0;i<30;i++){v=5+((i*7+k*13)%90);r.value=v;r.dispatchEvent(new Event('input',{bubbles:true}));await wait(16)}r.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));r.dispatchEvent(new Event('change',{bubbles:true}));return v}", k)
        page.wait_for_timeout(500); got = page.evaluate('A.currentTime'); drag += not (want - .3 <= got <= want + 3); page.evaluate('A.pause()')
    out['drag'] = drag
    # 6　鳴らしたまま版を切り替えると続きから鳴る。続けて押しても1つだけ残る。一覧へ戻ると止まり、後から鳴り出さない
    page.evaluate("()=>{A.currentTime=30}"); page.wait_for_timeout(300); tap('[data-l=play]'); page.wait_for_timeout(400); tap('[data-l=compare]'); page.wait_for_timeout(1500)
    out['swap'] = page.evaluate("[!A.paused&&A.currentTime>30&&A.currentTime<36,L.inspect().S.older]")
    for _ in range(3): tap('[data-l=compare]')
    page.wait_for_timeout(1500); out['swaps'] = page.evaluate("!A.paused&&A.currentTime>30&&A.currentTime<42"); tap('[data-l=compare]'); tap('[data-l=close]'); page.wait_for_timeout(1500); out['after_home'] = page.evaluate("[A.paused,window.left===true]")
    page.evaluate('void reopen()'); tap('[data-l=close]'); page.wait_for_timeout(1000); out['after_close'] = page.evaluate("[A.paused,document.querySelector('#listen').hidden]"); out['errors'] = errors; print('スマホ幅・CPU 6分の1', json.dumps(out, ensure_ascii=False))
    if not measure:
        assert out['stuck'] < 200 and max(out['stop']) < 200 and not out['parity'] and not out['tap_starts'] and not out['drag'] and out['held'] == 0 and out['swap'] == [True, True] and out['swaps'] and out['after_home'] == [True, True] and out['after_close'] == [True, True] and not errors, out


if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required'])
        for w in which: {'pc': pc, 'phone': phone}[w](b)
        b.close(); print('OK' if not measure else '測定のみ')
