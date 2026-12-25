"""画面案14（音楽棚と曲の画面の統合）の操作確認。導入済みの Edge を使う。"""
import functools, http.server, subprocess, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{server.server_port}/docs/design/UX14.html'
shots = sys.argv[1] if len(sys.argv) > 1 else None
sizes = [('pc', 1440, 860), ('tab', 820, 1180), ('tabh', 1180, 820), ('sp', 390, 844), ('sps', 360, 640)]
if len(sys.argv) > 2: sizes = [s for s in sizes if s[0] in sys.argv[2].split(',')]  # 分けて同時に走らせる

# 見本の道具の一覧が、今の実装から抜き出したものと同じか
if len(sys.argv) < 3 or 'pc' in sys.argv[2]:
    print(subprocess.run(['node', 'tools/ux14_signs.mjs', '--check'], cwd=root, check=True, capture_output=True, text=True, encoding='utf8').stdout.strip())

# 校訂の画面をすみずみまで開き、画面に出た道具を集める。抜き出した一覧にあって画面にないものを返す
REACH = '''()=>{
 const seen=new Set(),look=()=>document.querySelectorAll('#body [data-do],#shade:not([hidden]) [data-do]').forEach(e=>{if(e.offsetWidth)seen.add(e.dataset.do)});
 const all=[...SIGNS.families.flatMap(f=>f[2].flatMap(g=>g[1])),...SIGNS.notes.flatMap(g=>g[1]),...['key','view','line','list','review','head','step','focus','card','bars','voice','play','all','next'].flatMap(k=>SIGNS[k]),...SIGNS.commands.map(x=>[x[2]])].map(x=>x[0]);
 F.panel=true;F.view=true;F.focus=false;F.range=null;draw();
 for(const k of ['check','bars','frame','notes'])sign('fix:'+k),look();
 for(let k=0;k<14;k++)sign('family:'+k),look();
 F.focus=true;draw();look();F.focus=false;draw();
 sign('rangeSelect');look();sign('clearRange');sign('slur');look();sign('cancelSlur');
 sign('nextUnit');look();playSheet();look();sign('commands');look();acts.shut();
 F.view=false;draw();
 return {total:new Set(all).size,lost:[...new Set(all)].filter(op=>!seen.has(moved[op]??'sign:'+op))};
}'''
# 14分類の道具とコマンドを1つずつ押し、何かが変わることを確かめる
PRESS = '''()=>{
 const dead=[],ops=[...new Set([...SIGNS.families.flatMap(f=>f[2].flatMap(g=>g[1].map(x=>x[0]))),...SIGNS.notes.flatMap(g=>g[1].map(x=>x[0])),...SIGNS.bars.map(x=>x[0]),...SIGNS.voice.map(x=>x[0]),...SIGNS.review.map(x=>x[0]),...SIGNS.commands.map(x=>x[2])])].filter(op=>!['library','stand','undo','redo','play'].includes(op)&&!op.startsWith('workspace')&&!op.startsWith('family'));
 const state=()=>JSON.stringify([book().e,F.pick,[...F.on],F.range,F.slur,F.sel,F.tab,F.lane,F.panel,F.view,F.focus,T.on,T.at,F.check,V.full])+$('#toast').textContent+shade.innerHTML+shade.hidden;
 for(const op of ops)for(const many of [false,true]){
  if(song().tone!=='check'){song().tone='check';song().check=[6]}
  stop();shade.hidden=true;shade.innerHTML='';$('#toast').textContent='';F.store={};F.lane=op==='lane:1'?2:1;F.sel=8;F.range=many?6:null;F.slur=null;F.view=F.focus=false;F.panel=true;F.tab='signs';if(V.mode!=='correct'||V.full){V.mode='correct';V.full=false;draw()}
  // 今の状態と同じものは押しても変わらないのが正しいので、違う音で試す
  const n=notes().findIndex(n=>!n.rest&&n.d!==+op.split(':')[1]&&(op!=='kind:note')&&!(op.startsWith('putName')&&n.heads[0].p%7===+op.split(':')[1])&&!(op.startsWith('alt:')&&op!=='alt:0'&&n.heads[0].a===+op.split(':')[1])&&!(op==='alt:0'&&!n.heads[0].a));
  if(op==='kind:note'){F.range=null;const e=book().e;e.n[notes()[8].tick]={r:true}}else if(n>=0&&!many)F.sel=n;
  if(op==='clearChord')book().e.n[at().tick]={chord:[34]};if(op==='clearRange'||op==='pickClear')F.range=6;if(op==='cancelSlur')F.slur=6;
  const was=state();sign(op);if(state()===was)dead.push(op+(many?' 範囲':''));
 }
 stop();shade.hidden=$('#toast').hidden=true;F.store={};F.lane=1;F.range=null;F.sel=0;return {count:ops.length,dead};
}'''

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required'])
    for name, w, h in sizes:
        page = browser.new_context(viewport={'width': w, 'height': h}, has_touch=name != 'pc').new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        shot = lambda k: page.wait_for_timeout(250) or (shots and page.screenshot(path=f'{shots}/{name}-{k}.png'))
        do = lambda op: page.locator(f'[data-do="{op}"]:visible').first.click()
        fits = lambda: page.evaluate("[...document.querySelectorAll('#body .top>*,#body .keys>*,#body .main>*,#body .song')].filter(e=>e.offsetWidth&&(e.getBoundingClientRect().right>innerWidth+1)&&!e.matches('.folders')).map(e=>e.className+e.textContent.slice(0,20))")
        page.goto(url)
        shot('shelf'); assert not fits(), (name, fits())
        assert page.locator('.card').count() == 5
        do('filter:off'); assert page.locator('.card').count() == 2
        do('filter:all'); do('folder:バンド'); assert page.locator('.card').count() == 2
        do('folder:all'); do('card:c5'); shot('card')
        do('move:c5:吹奏楽'); assert page.locator('.sheet').is_visible(), '選んだら閉じた'
        do('shut'); do('kind:score'); assert page.locator('.card').count() == 4; shot('scores')
        do('kind:compose'); do('sync'); shot('sync'); assert not fits(), (name, fits())
        do('finish'); page.wait_for_timeout(5200)
        assert '第13版' in page.locator('.song').first.inner_text()
        do('kind:score')
        do('shelf'); do('open:s1'); shot('song'); assert not fits(), (name, fits())
        # 押した小節へ。止まっているときは鳴らない
        page.evaluate("V.part='vln1';draw()")
        box = page.locator('.leaf>div').first.bounding_box()
        spot = page.evaluate('(()=>{const q=P.list[0].p[2];return [(q[2]+q[3])/2*P.k,(q[4]+q[5])/2*P.k,q[0]]})()')
        page.mouse.click(box['x'] + spot[0], box['y'] + spot[1])
        assert page.evaluate('[T.on,barAt(secTick(T.at+.001))]') == [False, spot[2]], (name, '小節を選べない')
        # 送る
        if page.evaluate('P.leaves.length') > 1:
            page.evaluate('turn(1)'); page.wait_for_timeout(700)
            assert page.evaluate('P.at') == 1, (name, 'めくれない')
            # 再生中に自分でめくると追従を止め、戻れる
            do('play'); page.wait_for_timeout(500); page.evaluate('turn(1)'); page.wait_for_timeout(700)
            assert page.locator('.back').is_visible(); do('return'); page.wait_for_timeout(700)
            assert page.evaluate('P.at===find(secTick(now())).i'); do('play')
        # 素早い連打の後は、最後の操作の状態になる
        page.evaluate("for(let i=0;i<41;i++){acts.play();acts.jump(i%3?1:-1);acts.sect(i%2?1:-1)}")
        assert page.evaluate('T.on&&!!T.run'); page.evaluate('acts.play()')
        a = page.evaluate('now()'); page.wait_for_timeout(300)
        assert page.evaluate('[T.on,T.run,now()]') == [False, None, a], (name, '止まらない')
        do('sound:final'); do('play'); page.wait_for_timeout(3400)
        assert page.locator('.keys').is_hidden(), (name, '操作が隠れない'); shot('calm')
        page.mouse.click(w / 2, h / 2); page.wait_for_timeout(100); assert page.locator('.keys').is_visible()
        do('play'); do('sound:light')
        do('mode:write'); shot('write'); do('mode:practice')
        do('full'); shot('full'); do('unfull')
        do('shelf'); do('kind:compose'); do('open:c1'); do('mode:compose'); shot('compose')
        do('mode:practice'); page.select_option('#part', 'score'); shot('score')
        # 音の準備の段階。音がない譜面は鳴らず、頼むと未確認になり、確かめ終わると確認済みになる
        do('shelf'); do('kind:score')
        assert page.locator('.card .tone').count() == 4
        do('open:s2'); shot('none'); assert not fits(), (name, fits())
        assert page.locator('[data-do="play"]:visible').count() == 0 and page.locator('.cur').count() == 0
        page.keyboard.press('Space'); page.evaluate('acts.play();acts.jump(1)')
        assert page.evaluate('[T.on,T.at]') == [False, 0], (name, '音がないのに動く')
        if page.evaluate('P.leaves.length') > 1:
            page.evaluate('turn(1)'); page.wait_for_timeout(700); assert page.evaluate('P.at') == 1
        do('full'); shot('none-full'); do('unfull')
        do('prepare:s2'); shot('prepare'); do('request:s2'); shot('make'); do('cancel:s2')
        page.wait_for_timeout(5300); assert page.evaluate("songs.find(s=>s.id==='s2').tone") == 'none', '取り消しが効かない'
        do('prepare:s2'); do('request:s2'); page.wait_for_timeout(5300)
        assert page.locator('.unsure').count() >= 1; shot('check'); assert not fits(), (name, fits())
        do('play'); page.wait_for_timeout(200); assert page.evaluate('T.on'); do('play')
        do('confirm:s2'); shot('confirm')
        assert page.evaluate('barAt(secTick(T.at+.001))') == 6
        for b in (6, 19, 33): do(f'good:{b}')
        assert page.evaluate('song().tone') == 'ok' and page.locator('.unsure').count() == 0
        # 校訂の道具。漏れなく出て、押すと変わり、取り消せる
        page.evaluate("V.mode='correct';draw()")
        found = page.evaluate(REACH); assert not found['lost'], (name, len(found['lost']), found['lost'][:40])
        pressed = page.evaluate(PRESS); assert not pressed['dead'], (name, pressed['dead'][:40])
        page.evaluate("song().tone='ok';song().check=[];V.mode='correct';draw()")
        assert not fits(), (name, fits())
        small = page.evaluate("()=>{const bad=[];for(let k=0;k<14;k++){sign('family:'+k);document.querySelectorAll('.signs .k').forEach(e=>{const r=e.getBoundingClientRect();if(r.width<40||r.height<40||e.scrollWidth>e.clientWidth+2)bad.push(k+' '+e.getAttribute('aria-label')+' '+Math.round(r.width)+'x'+Math.round(r.height))})}return bad}")
        assert not small, (name, small[:20])
        page.evaluate("F.sel=2;sign('family:5')"); do('sign:dyn:ff'); do('sign:dyn:mp')
        assert page.evaluate("view(at()).marks") == ['dyn:mp'], '強弱は1つだけ'
        do('sign:family:6'); do('sign:art:staccato'); do('sign:art:accent'); shot('fix-art')
        do('sign:undo'); assert page.evaluate("view(at()).marks") == ['dyn:mp', 'art:staccato']
        do('sign:redo'); assert len(page.evaluate("view(at()).marks")) == 3
        do('sign:fix:notes'); before = page.evaluate("view(at()).p"); do('sign:pitch:7'); assert page.evaluate("view(at()).p") == before + 7; do('sign:undo')
        do('sign:semi:1'); do('sign:dur:1'); shot('fix-notes')
        # 紙面の音を押して選ぶ
        page.evaluate("go(0,true)"); page.wait_for_timeout(200)
        spot = page.evaluate("(()=>{const d=P.leaves[0].children[0],n=scan(d.page).filter(n=>!n.rest)[3],r=d.getBoundingClientRect();return [r.left+(n.x+3)*P.k,r.top+n.heads[0].y*P.k,n.tick]})()")
        page.mouse.click(spot[0], spot[1]); assert page.evaluate('at().tick') == spot[2], (name, '押した音を選べない')
        assert not page.evaluate('T.on')
        # 範囲とスラー
        page.evaluate("sign('family:5');sign('rangeSelect');select(F.sel+3)"); do('sign:wedge:crescendo'); do('sign:clearRange')
        page.evaluate("sign('family:2')"); do('sign:slur'); shot('fix-slur'); page.evaluate("select(F.sel+3)")
        assert page.evaluate("book().e.s.map(s=>s.op).join()") == 'wedge:crescendo,slur'
        for k in (0, 1, 3, 4, 7, 9, 11, 12): page.evaluate(f"sign('family:{k}')"); shot(f'fam{k}')
        page.evaluate("sign('rhythm')"); shot('rhythm'); do('shut'); page.evaluate("sign('commands')"); page.fill('#cmd', 'フェルマータ'); shot('search')
        assert page.locator('#found button').count() >= 3; do('shut')
        page.evaluate("song().tone='check';song().check=[6,19];draw();sign('fix:check')"); shot('fix-check'); page.evaluate("sign('fixView')"); shot('fix-focus'); page.evaluate("sign('fixView')")
        page.evaluate("sign('palette')"); shot('fix-closed'); page.evaluate("sign('palette');song().tone='ok';song().check=[]")
        # 印は練習に戻っても残る
        do('mode:practice'); assert page.locator('.ed').count() >= 1
        if name == 'pc': print('道具', found['total'], '漏れ 0　押した数', pressed['count'], '無反応 0')
        do('shelf'); do('card:s3'); shot('card-check'); do('shut'); do('open:s4'); shot('own')
        page.click('#ask'); shot('ask'); do('pick:tabs:bottom'); do('pick:mix:parts'); do('shut'); do('shelf'); shot('bottom')
        assert not errors, (name, errors)
        print(name, 'OK')
    browser.close()
