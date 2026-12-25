"""スマホの曲の画面で、軽い音と仕上げの音を切り替え、止める・動かす・分けたパートを変える。合成の曲と音だけを使う。
npm run build:mobile の後に python tools/test_two_sounds.py [--measure]。KANADE_SHOTS に場所を入れると画面を残す。"""
import json, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from test_playback import WAV, serve

ROOT = Path(__file__).resolve().parent.parent; SHOTS = os.environ.get('KANADE_SHOTS')
SEED = '''async()=>{const {openLibrary,io}=await import('./storage.mjs'),{pack,unpack}=await import('./sound-parcel.mjs'),{parse,clock}=await import('./engine-notation.mjs'),{encode}=await import('./aac.mjs'),db=await openLibrary();
 const P=parse(window.pieceText),seconds=clock(P)(P.end)+1,stereo=(hz,ch)=>{const rate=48000,n=Math.round(seconds*rate),b=new DataView(new ArrayBuffer(44+n*2*ch)),s=(o,t)=>[...t].forEach((c,i)=>b.setUint8(o+i,c.charCodeAt(0)));s(0,'RIFF');b.setUint32(4,36+n*2*ch,true);s(8,'WAVEfmt ');b.setUint32(16,16,true);b.setUint16(20,1,true);b.setUint16(22,ch,true);b.setUint32(24,rate,true);b.setUint32(28,rate*2*ch,true);b.setUint16(32,2*ch,true);b.setUint16(34,16,true);s(36,'data');b.setUint32(40,n*2*ch,true);for(let i=0;i<n;i++)for(let c=0;c<ch;c++)b.setInt16(44+(i*ch+c)*2,Math.sin(i/rate*hz*6.283)*5000,true);return new Uint8Array(b.buffer)};
 const whole=(await encode(stereo(300,2))).file,tracks=[];for(const hz of [300,500])tracks.push((await encode(stereo(hz,1),()=>{},96000)).file);window.sizes=[whole.size,...tracks.map(t=>t.size),seconds];
 for(const [k,apart] of [['p-0000000a',null],['p-0000000b',{parts:['vln1'],tracks}]]){const file=await pack({piece:k,version:1,title:P.title,seconds,music:P,audio:whole,apart});const back=await unpack(file);if((back.apart?.tracks.length??0)!==(apart?2:0)||back.audio.size!==whole.size||apart&&back.apart.tracks[1].size!==tracks[1].size)throw Error('荷物が戻らない');await io(db,(s,f,t)=>{f.put(file,['listen',k]);t.put({piece:k,id:'s'+k,version:1,title:P.title,seconds,size:file.size,at:new Date().toISOString(),words:'',older:null},['listen',k])})}
 window.L=await import('./listen.mjs');window.openIt=k=>L.openListen(db,()=>{},k);return sizes}'''

with sync_playwright() as pw:
    edge = pw.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required']); ctx = edge.new_context(viewport=dict(width=402, height=874), device_scale_factor=2, has_touch=True, is_mobile=True); page = ctx.new_page(); page.set_default_timeout(15000)
    page.add_init_script(WAV + 'window.pieceText=' + json.dumps((ROOT / 'engine/pieces/dawn-fleet.txt').read_text(encoding='utf8'))); errors = []; page.on('pageerror', lambda e: errors.append(str(e))); page.goto(serve('mobile')); out = dict(sizes=page.evaluate(SEED))
    shot = lambda n: SHOTS and page.screenshot(path=f'{SHOTS}/two-{n}.png'); l = lambda op: page.locator(f'#listen [data-l="{op}"]:visible').first.click(); st = lambda: page.evaluate("(()=>{const {S,out}=L.inspect();return {kind:out.kind,on:!out.paused,time:out.time,bar:S.at}})()")
    page.evaluate("()=>openIt('p-0000000b')"); page.wait_for_selector('.lkeys'); shot('light')
    cdp = ctx.new_cdp_session(page); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 6})
    # 押してから鳴り始めるまで（最初と、2回目から）
    LISTEN = "()=>new Promise(ok=>{const t0=performance.now(),{out}=L.inspect(),at=out.time;document.querySelector('.big').click();const f=()=>out.time>at+.001&&!out.paused?ok(Math.round(performance.now()-t0)):performance.now()-t0>8000?ok(-1):setTimeout(f,4);f()})"
    out['first'] = page.evaluate(LISTEN); l('play'); page.wait_for_timeout(300); out['again'] = []
    for _ in range(5): out['again'].append(page.evaluate(LISTEN)); page.wait_for_timeout(150); l('play'); page.wait_for_timeout(120)
    assert not st()['on']
    drag = lambda t: page.evaluate("t=>{const r=document.querySelector('.lseek input');for(const x of [t+9,t-3,t]){r.value=Math.max(0,x);r.dispatchEvent(new Event('input',{bubbles:true}))}r.dispatchEvent(new Event('change',{bubbles:true}))}", t)
    # 止めて、動かして、また鳴らす。鳴らしたまま動かす
    wrong = []
    for k, t in enumerate((40, 5, 90, 22, 61)):
        if k % 2: l('play'); page.wait_for_timeout(200)
        drag(t)
        if not k % 2: assert not st()['on'] and abs(st()['time'] - t) < .1; l('play')
        page.wait_for_timeout(700); wrong.append(round(st()['time'] - t, 2)); assert st()['on']; l('play'); a = st()['time']; page.wait_for_timeout(250); assert not st()['on'] and st()['time'] == a
    out['wrong'] = wrong
    # 小節ごとの移動、速さ、くり返し
    drag(0); l('bars:1'); l('bars:1'); assert abs(st()['time'] - page.evaluate("L.inspect().S.sec(L.inspect().S.piece.starts[3])")) < .05
    l('speed'); l('speed'); t = st()['time']; l('play'); page.wait_for_timeout(2500); out['speed'] = round((st()['time'] - t) / 2.5, 2); l('play'); expect(page.locator('[data-l=speed]')).to_have_text('速さ 80%')
    # 分けたパート
    l('level:0'); expect(page.locator('[data-l="level:0"]')).to_contain_text('大きく'); l('level:0'); expect(page.locator('[data-l="level:0"]')).to_contain_text('消す'); shot('levels')
    # でたらめな連打
    storm = page.evaluate('''async()=>{let bad=0;for(let r=0;r<10;r++){for(let i=0;i<21;i++){const x=Math.random();document.querySelector(x<.6?'.big':x<.8?'[data-l="bars:1"]':'[data-l="bars:-1"]').click();await wait(95+Math.random()*40)}const {out}=L.inspect(),face=document.querySelector('.big').getAttribute('aria-label')==='一時停止';await wait(300);if(out.paused===face)bad++;if(face){document.querySelector('.big').click();await wait(200);if(!out.paused)bad++}}return bad}'''); out['storm'] = storm
    # 仕上げの音へ。同じ位置から続く。操作は隠れ、押すと出る
    drag(30); l('play'); page.wait_for_timeout(300); a = st(); l('sound:final'); page.wait_for_timeout(500); b = st(); out['swap'] = round(b['time'] - a['time'], 2); assert b['kind'] == 'final' and b['on'] and page.evaluate("()=>{const {audio,light}=L.inspect();return !audio.paused&&light.paused}"); shot('final')
    page.wait_for_timeout(3800); assert not page.locator('.lkeys').is_visible(); shot('calm'); box = page.locator('.lview').bounding_box(); page.touchscreen.tap(box['x'] + 200, box['y'] + 200); page.wait_for_timeout(80); assert page.locator('.lkeys').is_visible() and st()['on'] and abs(st()['time'] - b['time']) < 8
    # 止めてすぐ鳴らし直したら、操作はそこから数えて3秒以上出ている（前の数え残しで隠れない）
    l('play'); page.wait_for_timeout(2600); page.evaluate('()=>L.inspect().audio.play()'); page.wait_for_timeout(1700); assert page.locator('.lkeys').is_visible() and st()['on'], '鳴らし直した直後に操作が隠れた'
    l('sound:light'); page.wait_for_timeout(600); assert st()['kind'] == 'light' and st()['on'] and page.evaluate("L.inspect().audio.paused"); l('play')
    # くり返し
    l('loop'); box = page.locator('.lview canvas').bounding_box(); page.touchscreen.tap(box['x'] + 150, box['y'] + 150); page.wait_for_timeout(100); page.touchscreen.tap(box['x'] + 330, box['y'] + 150); page.wait_for_timeout(100); lp = page.evaluate("(()=>{const {S}=L.inspect();return [S.loop,S.sec(S.piece.starts[S.loop.from]),S.sec(S.piece.starts[S.loop.to+1])]})()"); l('play'); seen = []
    for _ in range(30): page.wait_for_timeout(300); seen.append(st()['time'])
    out['loop'] = [lp[1:], round(min(seen), 2), round(max(seen), 2), sum(b < a for a, b in zip(seen, seen[1:]))]; l('play'); shot('loop'); l('loop')
    # パートを頼む
    l('apart'); shot('apart'); l('want:vln1'); l('want:hn'); l('want:vc'); expect(page.locator('.lpick')).to_contain_text('MB増えます'); l('wish'); expect(page.locator('.lpick')).to_contain_text('頼みました'); shot('asked')
    note = page.evaluate("async()=>{const {openLibrary}=await import('./storage.mjs'),{notes}=await import('./listen-store.mjs'),{noteBody}=await import('./sound-parcel.mjs');return (await notes(await openLibrary())).map(noteBody)}"); out['wish'] = note; l('apart')
    # 別の曲へ移ると、前の音は鳴らない
    l('play'); page.wait_for_timeout(300); l('close'); page.wait_for_timeout(300); assert page.evaluate("(()=>{const {audio,light}=L.inspect();return audio.paused&&light.paused})()"); page.evaluate("()=>openIt('p-0000000a')"); page.wait_for_selector('.lkeys'); assert not page.locator('[data-l^="level:"]').count() and not st()['on']; l('play'); page.wait_for_timeout(900); assert st()['on']; l('close')
    out['errors'] = errors; print(json.dumps(out, ensure_ascii=False)); edge.close()
    if '--measure' not in sys.argv:
        lo, hi = out['loop'][0]
        assert not errors and not out['storm'] and max(out['again']) < 250 and all(0 <= x < 1.2 for x in out['wrong']) and .74 < out['speed'] < .84 and -.2 < out['swap'] < .9 and out['loop'][1] >= lo - .1 and out['loop'][2] <= hi + .1 and out['loop'][3] >= 1 and out['wish'][0]['apart'] == ['hn', 'vc'], out
        print('OK')
