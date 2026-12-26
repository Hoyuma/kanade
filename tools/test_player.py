"""プレイヤー。棚から続けて流す、範囲・出番・自分のパート、練習番号、楽譜へ移って戻る。合成の曲と一時フォルダーだけを使う。
npm run build と npm run build:mobile の後に python tools/test_player.py [画面の名前…]。画面ごとに別のプロセスで同時に走る。KANADE_SHOTS に場所を入れると画面を残す。"""
import json, os, pathlib, socket, subprocess, sys, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright, expect
from test_playback import WAV, serve

ROOT = pathlib.Path(__file__).resolve().parent.parent; SHOTS = os.environ.get('KANADE_SHOTS')
SCORE = '''key {k}
tempo 1 {t}
section 1-4 始まり
section 5-8 主題
section 9-12 終わり
part slead name=旋律
part spad name=響き
part sbass name=低音
@slead 1 {{p}} d5:4 e5 f5 a5 | g5:2 f5 | e5:4 d5 c5 e5 | d5:1 | {{f}} a5:4 bb5 c6 a5 | g5:2 a5 | f5:4 e5 d5 e5 | d5:1 | {{p}} d5:4 e5 f5 a5 | g5:2 f5 | e5:4 d5 c5 e5 | d5:1
@spad 1 {{p}} [d4 f4 a4]:1 | [c4 e4 g4]:1 | [c4 e4 a4]:1 | [d4 f4 a4]:1
@sbass 7 {{f}} d2:1 | d2:1'''
NAMES = ['い　夜の港', 'ろ　朝の丘', 'は　雨の庭', 'に　星の道']
SMALL = "()=>[...document.querySelectorAll('.kp button,.kp-mini button,.kp-sheet button,.shelf-flow button,.piece-play')].filter(e=>e.offsetWidth&&(e.offsetHeight<42||e.offsetWidth<42)).map(e=>e.outerHTML.slice(0,80))"
LOST = "()=>[...document.querySelectorAll('.kp button,.kp-mini button,.kp-sheet button,.shelf-flow button')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&!e.closest('.kjump')&&(r.left<-1||r.right>innerWidth+1)}).map(e=>e.outerHTML.slice(0,80))"

# ボタンの文字が、ボタンの外へ出ていないか。小節の数は3桁でも見る
SPILL = "()=>{const l=[...document.querySelectorAll('[data-live=from]')],t=l.map(e=>e.textContent);l.forEach(e=>e.textContent='165 小節');try{return [...document.querySelectorAll('.kgo .prime,.kmore button,.kjump button')].filter(e=>{const r=document.createRange();r.selectNodeContents(e);const a=r.getBoundingClientRect(),b=e.getBoundingClientRect(),cut=e.querySelector('span');if(cut&&getComputedStyle(cut).whiteSpace==='nowrap')return cut.textContent==='範囲反復'&&cut.scrollWidth>cut.clientWidth;return b.width&&(a.left<b.left-1||a.right>b.right+1)}).map(e=>e.innerText)}finally{l.forEach((e,i)=>e.textContent=t[i])}}"


def checks(page, name, phone):
    ev = page.evaluate; page.set_default_timeout(15000); p = lambda op: page.locator(f'[data-p="{op}"]:visible').first.click(); d = lambda op: page.locator(f'[data-do="{op}"]:visible').first.click()
    ev("async()=>{window.K=await import('./player.mjs')}"); st = lambda x: ev('()=>{const {S,audio,out,light}=K.inspect();return ' + x + '}')

    def until(x, ms=15000): page.wait_for_function('()=>{const {S,audio,out,light}=K.inspect();return ' + x + '}', timeout=ms)

    def shot(n):
        for what in (SMALL, LOST): assert not ev(what), (name, n, ev(what))
        assert ev('document.documentElement.scrollWidth<=innerWidth'), (name, n)
        assert not ev(SPILL), (name, n, ev(SPILL))
        if SHOTS: page.wait_for_timeout(500); page.screenshot(path=f'{SHOTS}/player-{name}-{n}.png')
    # 棚の並びのまま流す。開いた曲ではなく、棚に残ったまま鳴る
    page.wait_for_selector('[data-do=streamAll]:visible'); order = ev("()=>[...document.querySelectorAll('.piece')].map(e=>e.dataset.piece)"); d('streamAll'); until('S.want&&S.song&&!audio.paused&&audio.currentTime>.3')
    assert st('S.q.list') == order and ev("()=>!!document.querySelector('.piece')"); shot('shelf')
    # 次の曲は先に用意され、終わるとそこへ進む
    until('S.song.id===S.q.list[0]&&K.inspect().loads.get(S.q.list[1])?.song'); ev('()=>{const {S}=K.inspect();K.acts.seek(S.song.end-.3)}'); until('S.q.at===1&&S.song?.id===S.q.list[1]&&!audio.paused&&S.pos<3'); assert st('K.inspect().loads.size') <= 2
    p('open'); page.wait_for_selector('.kp .kroll canvas'); page.wait_for_function("()=>document.querySelector('.kjump')"); shot('player')
    # 練習番号と冒頭
    words = page.locator('.kjump button').all_inner_texts(); assert words == ['冒頭', 'A', 'B'], words; p('bar:9'); until('K.barNow()===9'); expect(page.locator('.kjump .on')).to_have_text('B'); p('bar:1'); until('K.barNow()===1')
    # 下へ送った位置は、段が替わっても、描き直しても動かない。譜面の欄の中でもスクロールは使わない（iPhone で画面ごと上へ戻った）
    assert page.locator('.kgo .prime').inner_text().split() == ['開く', '1', '小節'], page.locator('.kgo .prime').inner_text()
    ev("()=>{document.querySelector('.kstage').style.maxHeight='420px';document.querySelector('.kstage').scrollTop=90;window.moved=[];for(const n of ['scrollTo','scrollIntoView','scrollBy']){const o=Element.prototype[n];Element.prototype[n]=function(...a){if(!this.matches('.kjump'))moved.push(n+' '+this.className);return o.apply(this,a)}}}")
    seen = set()
    for bar in (3, 5, 7, 9, 12):
        ev(f'()=>{{const {{S}}=K.inspect();K.acts.seek(S.song.sec(S.song.P.starts[{bar}])+.05)}}'); page.wait_for_timeout(450); seen.add(ev("()=>document.querySelector('.kleaf').style.transform")); assert ev("()=>[document.querySelector('.kstage').scrollTop,document.querySelector('.kroll').scrollTop,moved.length]") == [90, 0, 0], (name, bar)
        assert ev("()=>{const a=document.querySelector('.kroll').getBoundingClientRect(),c=document.querySelector('.kroll .cur').getBoundingClientRect();return c.bottom>a.top&&c.top<a.bottom&&c.left>=a.left&&c.right<=a.right}"), (name, bar, '線が見えない')
    assert len(seen) > 1, seen
    ev("()=>{const s=document.createElement('style');s.id='low';s.textContent='.kstage{max-height:420px}';document.head.append(s)}"); ev("()=>K.acts.repeat()"); assert ev("()=>document.querySelector('.kstage').scrollTop") == 90; ev("()=>{K.acts.repeat();K.acts.repeat();document.querySelector('#low').remove()}"); p('bar:1'); until('K.barNow()===1')
    # Safari の自動の位置合わせを切ってある。iPhone の実際の高さ（題名も下の字も2行）で、送らずに全部が収まり、譜面と線が見える
    assert ev("()=>[...document.querySelectorAll('.kstage,.kroll,.kleaf,.kroll canvas')].every(e=>getComputedStyle(e).overflowAnchor==='none')")
    if name in ('sp', 'small'):
        size = page.viewport_size; ev("()=>{K.acts.spot();window.long=()=>{document.querySelector('.kname h1').textContent='とても長い曲の題名（A Long Name of a Song）';document.querySelectorAll('.kmore span').forEach(e=>e.textContent='二行になる長い名前の字')};long()}")
        for w, h in ((402, 778), (430, 850), (390, 690), (375, 667), (360, 640), (360, 600)):
            page.set_viewport_size(dict(width=w, height=h)); page.wait_for_timeout(150); ev('long()')
            for bar in (1, 7, 12):
                ev(f'()=>{{const {{S}}=K.inspect();K.acts.seek(S.song.sec(S.song.P.starts[{bar}])+.05)}}'); page.wait_for_timeout(420)
                fit = ev("()=>{const q=s=>document.querySelector(s),g=q('.kstage'),a=q('.kroll').getBoundingClientRect(),c=q('.kroll .cur').getBoundingClientRect(),z=q('.kgo').getBoundingClientRect();return {over:g.scrollHeight-g.clientHeight,stage:g.clientHeight,roll:a.height,cur:[c.top-a.top,a.bottom-c.bottom],go:g.getBoundingClientRect().bottom-z.bottom}}")
                assert fit['over'] <= 0 and fit['roll'] >= 95 and fit['go'] >= 0 and min(fit['cur']) > -16, (w, h, bar, fit)
            print(name, w, h, fit)
            for what in (SMALL, LOST, SPILL): assert not ev(what), (w, h, ev(what))
            if SHOTS: page.screenshot(path=f'{SHOTS}/player-fit-{w}x{h}.png')
        page.set_viewport_size(size); p('sheet:set'); p('sheet:spots'); page.locator('.kp-sheet [data-p^="unspot:"]').first.click(); p('shut'); assert not st('S.spots.length'); p('bar:1'); until('K.barNow()===1')
    # 停止と再生の連打。最後の操作だけが残る
    for k in range(9): p('play'); page.wait_for_timeout(40 + k * 7)
    page.wait_for_timeout(350); assert st('[S.want,audio.paused]') == [False, True]; at = st('S.pos'); page.wait_for_timeout(300); assert abs(st('S.pos') - at) < .05
    # 範囲をくり返す。端で戻り、曲は替わらず、だんだん速くなる。覚える
    p('sheet:loop'); ev('()=>K.acts.loop([5,6])'); p('ramp'); assert st('[S.speed,audio.playbackRate]') == [.7, .7]; shot('loop'); k = st('S.q.at'); p('take:5:6') if page.locator('[data-p="take:5:6"]').count() else ev('()=>K.acts.play(true)')
    until('S.want'); ev('()=>{const {S}=K.inspect();K.acts.seek(S.song.sec(S.song.P.starts[7])-.15)}'); until('S.turns===1&&K.barNow()===5'); assert st('[S.q.at,S.speed]') == [k, .75]; p('keep'); assert ev('()=>K.rangesOf(K.inspect().S.song.id)') == [[5, 6]]; p('unloop'); assert st('S.speed') == 1; p('shut')
    # 練習する範囲だけ。ほかの曲は飛ばし、2回で次へ（1曲だけなので止まる）
    page.evaluate("()=>K.acts.only('range')"); until('K.barNow()===5'); end = '()=>{const {S}=K.inspect();K.acts.play(true);const s=S.song;S.pos=0;K.inspect().out.time=s.sec(s.P.starts[7])-.12}'
    ev(end); until('S.place.turn===1&&K.barNow()===5'); ev(end); until('!S.want'); ev("()=>K.acts.only('all')")
    # 曲の最後の小節まで届く範囲も、2回鳴らしてから次へ
    ev("()=>{const {S}=K.inspect();K.acts.loop([11,12]);K.acts.keepRange();K.acts.dropRange([5,6]);K.acts.loop(null);K.acts.only('range')}"); until('K.barNow()===11'); last = '()=>{const {S,out}=K.inspect();K.acts.play(true);S.pos=S.song.end-.3;out.time=S.song.end+.8}'
    ev(last); until('S.place.turn===1&&K.barNow()===11&&!audio.paused'); ev(last); until('!S.want'); ev("()=>{const {S}=K.inspect();K.acts.dropRange([11,12]);K.acts.only('all')}")
    # 新しい版になった曲は、次に鳴らすとき読み直す
    ev("()=>{const {S}=K.inspect();window.first=S.song;S.rows.get(S.song.id).version++}"); ev('()=>K.acts.play(true)'); until('S.want&&S.song&&S.song!==window.first&&!audio.paused'); ev("()=>{const {S}=K.inspect();S.rows.get(S.song.id).version--;K.acts.pause()}")
    # 自分のパート。出番だけ
    p('sheet:part'); page.select_option('#kpart', 'sbass'); assert st('S.song.runs') == [[7, 8]]; p('shut'); ev("()=>K.acts.only('mine')"); until('K.barNow()===5'); shot('mine'); ev("()=>K.acts.only('all')")
    p('sheet:part'); p('level:up')
    if phone: expect(page.locator('.kp-sheet')).to_contain_text('分けて受け取っていません'); expect(page.locator('[data-p=askPart]')).to_be_visible()
    else:
        ev('()=>K.acts.play(true)'); until("out===light&&!light.paused&&light.time>0", 60000); assert st('audio.paused')
    shot('part'); p('level:normal'); until('out!==light'); p('shut')
    # シャッフルは各曲1回。いまの曲は続く。戻すと元の並び
    now = st('S.song.id'); p('shuffle'); assert st('S.song.id') == now and sorted(st('S.q.list')) == sorted(order); p('shuffle'); assert st('S.q.list') == order
    # 列の中で選ぶ・外す・次へ
    if page.viewport_size['width'] <= 980: p('sheet:queue'); shot('queue')
    p('jump:3'); until('S.q.at===3&&S.song?.id===S.q.list[3]&&!audio.paused'); p('drop:0'); assert st('[S.q.at,S.q.list.length]') == [2, 3]
    if page.locator('.kp-sheet[open]').count(): p('shut')
    # 楽譜へ。鳴っていた小節で止まって開き、練習の位置は変えない。戻ると続きから
    p('bar:9'); until('K.barNow()===9')
    if phone: ev("()=>{const {S}=K.inspect();localStorage.setItem('kanade-listen-at:'+S.song.id,S.song.P.starts[3])}")
    p('visit'); assert not st('S.want')
    if phone:
        page.wait_for_selector('#listen .lkeys'); assert ev("async()=>{const {S}=(await import('./listen.mjs')).inspect();return [(await import('./engine-notation.mjs')).barOf(S.piece,S.at),S.guest]}") == [9, True]; expect(page.locator('.lfrom')).to_contain_text('9 小節目から'); expect(page.locator('[data-l=before]')).to_contain_text('3小節へ'); shot('visit')
        assert page.locator('.lsec [data-l=mark] option').all_inner_texts()[0].startswith('冒頭'); page.locator('[data-l=close]').first.click()
        was = ev("()=>{const {S}=K.inspect(),at=+localStorage.getItem('kanade-listen-at:'+S.song.id);return S.song.P.starts.findLastIndex((v,i)=>i>0&&v<=at)}"); assert was == 3, ('練習の位置が変わった', was)
    else:
        page.wait_for_selector('#compose.practising .cjumps button'); assert ev("async()=>{const m=await import('./compose.mjs'),S=m.inspect();return S.at===S.piece.starts[9]&&!m.playing().kind}"); shot('visit'); page.locator('.cjumps button', has_text='冒頭').click(); assert ev("async()=>(await import('./compose.mjs')).inspect().at") == 0; page.locator('[data-c="leave:shelf"]').click()
    # 譜面の側の「練習」にも、練習番号がある曲だけ欄を出す
    pick = '''async marks=>{const {transport}=await import('./ui.mjs'),m=[...Array(8)].map((_,i)=>({rehearsal:marks[i]})),d=document.createElement('div');d.innerHTML=transport({measures:m,bars:m},{workspace:'practice',unit:'bar'},5,2,90);return [...d.querySelectorAll('#mark option')].map(o=>o.value+o.textContent+(o.hasAttribute('selected')?'*':''))}'''
    assert ev(pick, {}) == [] and ev(pick, {2: 'A', 6: '<B>'}) == ['0冒頭　1小節', '2A　3小節*', '6<B>　7小節']
    page.wait_for_selector('.kp .kkeys'); assert ev('()=>K.barNow()') == 9; p('play'); until('S.want&&!audio.paused')
    # 流す曲を選ぶ欄は、選んでも閉じない
    if page.viewport_size['width'] <= 980: p('sheet:queue'); page.locator('.kp-sheet [data-p="sheet:range"]').click()
    else: p('sheet:range')
    page.wait_for_selector('.kp-sheet [data-p="way:range"]'); page.locator('.kp-sheet [data-p="way:range"]').click(); assert page.locator('.kp-sheet[open]').count(); shot('range'); p('shut')
    p('sheet:set'); p('sleep:15'); assert st('S.sleep') > time.time() * 1000 + 8e5; ev('()=>{K.inspect().S.sleep=Date.now()+200}'); p('shut'); until('!S.want&&!S.sleep')
    # 読み直しても、続きが残っている。勝手には鳴らない
    at = st('S.pos'); page.reload(); page.wait_for_selector('.piece'); assert not page.locator('.kp-mini:visible').count(); page.locator('[data-do=player]:visible').first.click(); page.wait_for_selector('.kjump'); ev("async()=>{window.K=await import('./player.mjs')}"); assert abs(st('S.pos') - at) < .5 and not st('S.want') and st('audio.paused')


def pc(size):
    home = pathlib.Path(tempfile.mkdtemp(prefix='kanade-player-'))
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
    env = {k: v for k, v in os.environ.items() if not k.startswith('KANADE_')} | dict(KANADE_TEST_PORT=str(port), KANADE_VAULT=str(home / 'v'), KANADE_COMPOSE=str(home / 'p'), KANADE_SOUNDS=str(home / 's'), KANADE_BACKUP=str(home / 'b'), KANADE_DIST=str(ROOT / 'dist'), LOCALAPPDATA=str(home))
    calls = [dict(jsonrpc='2.0', id=0, method='initialize', params=dict(clientInfo=dict(name='claude-code')))] + [dict(jsonrpc='2.0', id=i + 1, method='tools/call', params=dict(name='piece', arguments=dict(action='start', title=t, text=SCORE.format(k='Dm', t=120)))) for i, t in enumerate(NAMES)]
    out = subprocess.run(['node', 'tools/compose-mcp.mjs'], cwd=ROOT, env=env, input='\n'.join(map(json.dumps, calls)).encode() + b'\n', capture_output=True).stdout.splitlines(); assert not any(json.loads(o)['result'].get('isError') for o in out), out
    origin = f'http://127.0.0.1:{port}/'; server = subprocess.Popen(['node', 'tools/serve.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL)
    try:
        for _ in range(80):
            try: urllib.request.urlopen(origin).read(); break
            except OSError: time.sleep(.1)
        run(size, origin, False)
    finally: server.terminate()


SEED = '''async()=>{const {openLibrary,io}=await import('./storage.mjs'),{pack}=await import('./sound-parcel.mjs'),{parse,settle,clock}=await import('./engine-notation.mjs'),db=await openLibrary();let n=0;
 for(const [title,text] of window.songs){const P=settle(parse('title '+title.replace(/\\s/g,'_')+'\\n'+text)),k='p-0000000'+(++n),seconds=clock(P)(P.end)+1,file=await pack({piece:k,version:1,title,seconds,music:{...P,title},audio:wav(seconds,200+n*60),type:'audio/wav'});
 await io(db,(s,f,t)=>{f.put(file,['listen',k]);t.put({piece:k,id:'s-'+k,version:1,title,seconds,size:file.size,at:new Date(Date.now()+n*1000).toISOString(),words:'',older:null},['listen',k])})}}'''


def phone(size):
    run(size, serve('mobile').replace('/bench', '/index.html'), True)


def run(size, origin, is_phone):
    with sync_playwright() as pw:
        edge = pw.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required'])
        for name, w, h in [size]:
            ctx = edge.new_context(viewport=dict(width=w, height=h), has_touch=is_phone, service_workers='block'); page = ctx.new_page(); errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
            page.add_init_script(WAV + 'window.songs=' + json.dumps([[t, SCORE.format(k='Dm', t=120)] for t in NAMES])); page.goto(origin); page.wait_for_selector('#top [data-do]', state='attached')
            if is_phone: page.evaluate(SEED); page.reload()
            page.evaluate("()=>{sessionStorage.setItem('kanade-here','shelf');sessionStorage.setItem('kanade-kind','compose')}"); page.reload(); page.wait_for_selector('.piece'); page.wait_for_timeout(900)
            try: checks(page, name, is_phone)
            except Exception:
                if SHOTS: page.screenshot(path=f'{SHOTS}/player-{name}-NG.png')
                print(name, errors, page.evaluate("()=>window.K?JSON.stringify({...K.inspect().S,song:K.inspect().S.song?.id,rows:0}):''")); raise
            assert not errors, (name, errors); print(name, 'OK', flush=True); ctx.close()


SIZES = dict(pc=(pc, 1440, 900), tall=(pc, 820, 1180), sp=(phone, 402, 874), small=(phone, 360, 640), side=(phone, 874, 402))
if __name__ == '__main__':
    want = [a for a in sys.argv[1:] if a in SIZES]
    if len(want) == 1: kind, w, h = SIZES[want[0]]; kind((want[0], w, h))
    else:
        jobs = [(n, subprocess.Popen([sys.executable, __file__, n], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)) for n in want or SIZES]; bad = 0
        for n, j in jobs:
            out = j.communicate()[0].decode('utf8', 'replace').strip(); bad += j.returncode != 0; print(out if j.returncode == 0 else '==== ' + n + '\n' + '\n'.join([l[:700] for l in out.splitlines() if l.strip(' ~^')][-14:]))
        sys.exit(bad)
