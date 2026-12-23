"""Questions on the score, the focus view, joining and splitting, frames of the source,
and the overview of requests. Synthetic data and a stand-in cloud. Run after npm run build."""
import functools, os, pathlib, sys, threading
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright
from test_ui08 import Static, Server
from test_check import HOOK

SHOTS = os.environ.get('KANADE_SHOTS')
MORE = """
Object.assign(K,{
 count:()=>c.measures.length,
 frames:async()=>{const {collect,label}=await import('./frames.mjs');return collect(c).map(label).join(' ')},
 state:()=>({at,start,picks:u.picks,fix:u.fix??null,fixing:!!u.fixing,view,cols:u.cols,rows:u.rows,flow:u.flow,layout:u.layout}),
 undoTo(n){while(undo.length>n)swap(undo,redo)},
 depth:()=>undo.length,
 // The page as printed, with frames measured on it and no positions yet.
 async printed(){
  const s=await K.build('位置の曲'),{detect}=await import('./reader.mjs'),src=await paper.load(1),cv=document.createElement('canvas');cv.width=src.width;cv.height=src.height;const x=cv.getContext('2d');x.drawImage(src,0,0);
  const {barLines}=await import('./frames.mjs'),image=x.getImageData(0,0,cv.width,cv.height),rows=new Map();
  for(const r of detect(image,1)){const k=r.staffTop,o=rows.get(k);rows.set(k,o?{...o,w:r.x+r.w-o.x}:r)}
  const boxes=[...rows.values()].flatMap(r=>{const at=[r.x,...barLines(image,r),r.x+r.w];return at.slice(1).map((e,k)=>({...r,x:at[k],w:e-at[k]}))});if(boxes.length!==8)throw Error('frames '+boxes.length);
  edit(()=>{c.measures=s.measures;c.measures.forEach((m,i)=>{m.regions=[{...boxes[i],manual:true}];m.events.forEach(n=>{delete n.u})});c.measures[6].events[0].p-=9},false);
  Object.assign(u,{workspace:'correct',layout:'reflow',palette:true});view='overlay';reset();render(true);
 },
 spots:()=>c.measures.map(m=>m.events.map(n=>n.u??null)),
 rest(){edit(()=>{const m=c.measures[4];m.events=[{...m.events[0],id:'n-rest'+Date.now(),r:true,a:0,d:8,u:.95,art:'',dyn:'',finger:''}]},false);goto(4,0);render(true)},
 // A result history: one song asked twice, from two devices.
 async history(){
  await K.cloud();
  const base=fetch,x=c,first=JSON.parse(await (await fetch('/api/joblist/'+x.sourceId)).text())[0],h=first.spec;
  const older={...first,spec:{...h,id:'job-'+crypto.randomUUID()},shared:true,at:1700000000000,state:'done'};
  originals.prepare=async()=>({revision:{id:'r-new',score:x},m:{version:x.sourceId}});
  let rows=[{...first,at:1700009000000},older];K.sent=[];
  window.fetch=async(path,...rest)=>{
   path=String(path);
   if(path==='/api/jobsummary')return Response.json([{version:x.sourceId,state:rows[0].state,id:rows[0].spec.id,op:'transcribe',at:rows[0].at,count:rows.length}]);
   if(path.startsWith('/api/joblist/'))return Response.json(path.endsWith(x.sourceId)?rows:[]);
   if(path.startsWith('/api/jobsubmit/')){const spec=JSON.parse(rest[0].body);K.sent.push(spec);const row={spec,state:'waiting',attempt:1,at:Date.now()};rows=[row,...rows];return Response.json(row)}
   return base(path,...rest);
  };
 },
});
"""


def flows(origin, w, h):
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge', headless=True)
        page = b.new_context(viewport=dict(width=w, height=h), has_touch=w < 1440, service_workers='block').new_page()
        page.set_default_timeout(7000)
        errors = []
        page.on('console', lambda m: m.type == 'error' and 'ERR_FAILED' not in m.text and print(w, m.text[:300], flush=True))
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('dialog', lambda d: d.accept())
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith((origin, 'blob:', 'data:')) else r.abort())
        page.route(origin + 'main.mjs', lambda r: r.fulfill(content_type='text/javascript',
                   body=pathlib.Path('dist/main.mjs').read_text(encoding='utf8') + HOOK + MORE))
        page.goto(origin)
        page.locator('.hit').first.wait_for()
        ev = page.evaluate
        shot = lambda name: SHOTS and page.screenshot(path=f'{SHOTS}/{name}-{w}.png')
        do = lambda op, root='#screen': page.locator(f'{root} [data-do="{op}"]:visible').first.click()
        bar = lambda op: page.locator(f'[data-bar="{op}"]').first.click()
        frame = lambda op: page.locator(f'[data-frame="{op}"]').first.click()
        said = lambda text: page.locator('#notice').filter(has_text=text).wait_for()
        wide = lambda: ev("""()=>{const over=[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1&&!e.closest('.folio,.keybar,.families,.fix-tabs,.playerbar,.frame-area,.frame-bar,.jobs-tabs,.command'));
          if(document.documentElement.scrollWidth<=innerWidth+1)return true;console.error('wide',innerWidth,document.documentElement.scrollWidth,over.slice(0,4).map(e=>e.tagName+'.'+e.className+Math.round(e.getBoundingClientRect().right)).join(' '));return false}""")
        ev('K.recognised()')
        page.locator('.draft-frame canvas').first.wait_for()

        # Each open question is drawn on its measure and named.
        assert page.locator('.ask-box[data-issue]').count() >= 2
        big = w > 1080 and h > 600
        if big:
            card = page.locator('.issue-card.anchored')
            card.wait_for()
            page.wait_for_timeout(250)
            shot('card')
            apart = """()=>{const a=document.querySelector('.issue-card.anchored').getBoundingClientRect(),b=document.querySelector('.ask-box.now').getBoundingClientRect(),p=document.querySelector('.scorepane').getBoundingClientRect();
              return {hidden:a.left<b.right-2&&a.right>b.left+2&&a.top<b.bottom-2&&a.bottom>b.top+2,inside:a.left>=p.left&&a.right<=p.right+1&&a.bottom<=p.bottom+1&&a.top>=p.top-1}}"""
            m = ev(apart)
            assert m['inside'] and not m['hidden'], m
            assert '拍数' in card.inner_text() and card.locator('.way').count() == 4
            # Choosing a kind opens its tools in the same place.
            do('fix:bars')
            page.locator('.issue-card .bar-ops').wait_for()
            shot('card-bars')
            do('issueClose')
            assert not card.count()
            page.locator('.ask-box [data-do="issue:1"]').first.click()
            card.filter(has_text='第 2 小節').wait_for()
            do('settle:keep')
            card.filter(has_text='第 3 小節').wait_for()
            assert 1 not in [x[0] for x in ev('K.left()')]
            shot('card-pitch')
            do('undo')
            before = ev('K.state()')
            do('fixView')
        else:
            before = ev('K.state()')
            do('fixView')
        page.locator('.fix-view').wait_for()
        ev("K.act('review:0:0')")
        page.wait_for_timeout(350)
        assert ev('K.state()')['fixing']
        shot('fix')
        m = ev("""()=>{const q=s=>document.querySelector(s)?.getBoundingClientRect(),t=[...document.querySelectorAll('.fix-panel button,.fix-top button')].filter(e=>e.offsetParent);
          return {top:!!document.querySelector('#top').offsetParent,panel:q('.fix-panel').bottom<=innerHeight+1,foot:q('.issue-foot').bottom<=q('.fix-panel').bottom+1,small:t.filter(e=>e.getBoundingClientRect().height<32).map(e=>e.textContent),
          rows:document.querySelectorAll('.fix-view .line.source').length,edit:document.querySelectorAll('.fix-view .line.edit').length,see:q('.fix-view .line.edit').bottom<=innerHeight}}""")
        assert not m['top'] and m['panel'] and not m['small'] and m['rows'] == m['edit'] == (2 if w > h and h >= 800 else 1) and m['see'] and wide(), m

        # Pick two neighbours above the score, then join them with chosen notes.
        depth, bars = ev('K.depth()'), ev('K.count()')
        first, second = ev('K.bar(0)'), ev('K.bar(1)')
        do('bar:0'); do('bar:1')
        assert ev('K.state()')['picks'] == [0, 1]
        shot('fix-bars')
        do('joinBars:0:1')
        page.locator('.bar-panel').wait_for()
        page.wait_for_timeout(250)
        shot('join')
        assert ev("()=>document.querySelector('.bar-foot').getBoundingClientRect().bottom<=innerHeight")
        bar('mode:all')
        assert page.locator('[data-bar="apply"]').is_disabled() and '多い' in page.inner_text('.bar-sum')
        bar('mode:last')
        page.locator('.bar-after svg').wait_for()
        bar('apply')
        said('1つにまとめました')
        assert ev('K.count()') == bars - 1 and ev('K.bar(0)') == second
        do('undo')
        assert ev('K.count()') == bars and ev('K.bar(0)') == first
        # Split: tap the first note of the new measure, rests fill the gap.
        do('fix:bars'); do('splitBar:0')
        page.locator('[data-pick$=":1"]').last.click()
        page.wait_for_timeout(150)
        shot('split')
        bar('apply')
        said('2つに分けました')
        a, z = ev('K.bar(0)'), ev('K.bar(1)')
        assert ev('K.count()') == bars + 1 and a.split()[0] == first.split()[0] and 'r:' in a and 'r:' in z and z.split()[0] == first.split()[1], (first, a, z)
        do('undo')
        # A missing measure goes in between with one press.
        do('blankAt:1')
        said('空の小節を入れました')
        assert ev("()=>document.querySelector('#notice').getBoundingClientRect().height") < 110, 'the message covers the score'
        assert ev('K.count()') == bars + 1 and ev('K.bar(1)').startswith('r') and ev('K.bar(0)') == first, (ev('K.count()'), ev('K.bar(1)'), ev('K.bar(0)'), first)
        assert ev('K.state()')['fix'] == 'notes', ev('K.state()')
        page.wait_for_timeout(150)
        shot('fix-notes')
        do('undo')
        do('fix:signs')
        page.locator('.fix-families').wait_for()
        shot('fix-signs')
        assert wide()
        ev(f'K.undoTo({depth})')

        # A whole rest read at the right end of its frame, made shorter in both views.
        for focus in (True, False):
            ev("K.rest()")
            page.locator('.hit').first.wait_for()
            if focus:
                do('fix:notes')
            else:
                do('fixView')
            ev("K.act('dur:1')")
            assert ev('K.bar(4)') == 'r:1 r:1 r:2 r:4', ev('K.bar(4)')
            gap = ev("()=>{const x=[...document.querySelectorAll('.line.edit [data-play^=\"4-\"]')].map(e=>e.getBoundingClientRect().left);return Math.min(...x.slice(1).map((v,k)=>v-x[k]))}")
            assert gap > 9, gap
            page.wait_for_timeout(100)
            shot('rests' if focus else 'rests-normal')
            # A rest is chosen and takes a note of its own length.
            ev("K.act('select:4:2')")
            page.locator('[data-do="putName:4"]:visible').first.click()
            assert ev('K.bar(4)').split()[2].endswith('/0:2') and ev('K.bar(4)').split()[3] == 'r:4', ev('K.bar(4)')
            # A length past the bar line is refused in words.
            ev("K.act('select:4:3')")
            if focus:
                assert page.locator('.fix-keys .over').count() == 1
            ev("K.act('dur:8')")
            said('小節末を越える')
            assert ev('K.bar(4)').split()[3] == 'r:4'
            if not focus:
                do('fixView')
        ev(f'K.undoTo({depth})')

        # Frames of the source, on an enlarged page.
        music = [ev(f'K.bar({i})') for i in range(4)]
        ev("K.act('frames:1')")
        page.locator('.frame-box.picked').wait_for()
        page.wait_for_timeout(350)
        shot('frames')
        m = ev("""()=>{const a=document.querySelector('.frame-area').getBoundingClientRect(),f=document.querySelector('.frame-box.picked').getBoundingClientRect(),p=document.querySelector('.frame-panel').getBoundingClientRect();
          return {seen:f.left<a.right&&f.right>a.left&&f.top<a.bottom&&f.bottom>a.top,width:f.width,panel:p.bottom<=innerHeight+1,area:a.height}}""")
        assert m['seen'] and m['width'] > 90 and m['panel'] and m['area'] > 110 and wide(), m
        # Split with the line set by hand. The music is right, so only the numbers move.
        frame('cut')
        page.locator('.frame-cut').wait_for()
        frame('nudge:1')
        shot('frames-cut')
        frame('cutHere')
        page.locator('.frame-choices').wait_for()
        shot('frames-choice')
        frame('cutOnly')
        # The new numbers are shown on the page before anything moves.
        page.locator('.frame-moves').wait_for()
        assert page.locator('.frame-box.moved').count() == 7 and '3 → 4' in page.inner_text('.frame-moves')
        shot('frames-moves')
        frame('leave')
        assert page.locator('.frame-box').count() == 8
        frame('cut'); frame('cutHere'); frame('cutOnly'); frame('goAhead')
        page.locator('.frame-say').filter(has_text='枠を分け').wait_for()
        assert page.locator('.frame-box').count() == 9
        frame('undo')
        assert page.locator('.frame-box').count() == 8
        # Choose neighbours by pressing them, and join only the frames.
        page.locator('.frame-box[data-key="0"]').click()
        page.locator('.frame-box[data-key="1"]').click()
        assert page.locator('.frame-box.picked').count() == 2
        frame('merge')
        frame('mergeOnly:page'); frame('goAhead')
        page.locator('.frame-say').filter(has_text='まとめ').wait_for()
        # The next one is a blank part of the page.
        page.locator('.frame-box[data-key="2"]').click()
        if page.locator('.frame-box.picked').count() > 1:
            frame('clear'); page.locator('.frame-box[data-key="2"]').click()
        frame('skip'); frame('skipDo:shift'); frame('goAhead')
        page.locator('.frame-box.skip').wait_for()
        shot('frames-skip')
        frame('save')
        said('枠を保存しました')
        assert ev('K.frames()') == '1 2 余白 3 4 5 6' and [ev(f'K.bar({i})') for i in range(4)] == music
        assert ev('K.depth()') == depth + 1
        ev(f'K.undoTo({depth})')
        assert ev('K.frames()') == '1 2 3 4 5 6 7 8'
        # Frame and measure together, with the notes to keep in the same window.
        ev("K.act('frames:0')")
        page.locator('.frame-box.picked').wait_for()
        frame('merge:1'); frame('mergeMusic')
        page.locator('.frame-sub .bar-panel').wait_for()
        bar('mode:first'); bar('apply')
        page.locator('.frame-say').filter(has_text='まとめました').wait_for()
        frame('save')
        said('枠を保存しました')
        assert ev('K.count()') == bars - 1 and ev('K.frames()') == '1 2 3 4 5 6 7' and ev('K.bar(0)') == first
        ev(f'K.undoTo({depth})')
        # A new frame for a missed measure, drawn on the page.
        ev("K.act('frames:0')")
        page.locator('.frame-box.picked').wait_for()
        page.wait_for_timeout(250)
        frame('add')
        r = ev("()=>{const r=document.querySelector('.frame-area').getBoundingClientRect();return [r.left,r.top,r.width,r.height]}")
        page.mouse.move(r[0] + r[2] * .3, r[1] + r[3] * .25); page.mouse.down()
        page.mouse.move(r[0] + r[2] * .7, r[1] + r[3] * .8, steps=4); page.mouse.up()
        frame('addTo:blank')
        page.locator('.frame-say').filter(has_text='差し込みました').wait_for()
        page.locator('#modal [data-do="close"]').click()
        assert ev('K.count()') == bars
        # Leaving puts the display back as it was.
        do('fixView')
        page.locator('.fix-view').wait_for(state='detached')
        after = ev('K.state()')
        assert {k: after[k] for k in ('view', 'cols', 'rows', 'flow', 'layout')} == {k: before[k] for k in ('view', 'cols', 'rows', 'flow', 'layout')}, (before, after)
        # Notes are put on the print, only when asked and only where they are seen.
        ev('K.printed()')
        page.wait_for_function("()=>K.where()[1]==='位置の曲'&&K.count()===8")
        page.wait_for_timeout(200)
        tones, deep = [ev(f'K.bar({i})') for i in range(8)], ev('K.depth()')
        assert not any(x is not None for b_ in ev('K.spots()') for x in b_)
        ev("K.act('align')")
        page.locator('.align input[value="all"]').check()
        page.locator('.align .prime').click()
        page.locator('.align-sum').filter(has_text='7 小節').wait_for()
        assert not any(x is not None for b_ in ev('K.spots()') for x in b_), 'moved before it was accepted'
        assert page.locator('.align-lines .will').count() >= 3 and '合わない' in page.inner_text('.align')
        page.wait_for_function("()=>document.querySelector('.align-crop canvas').width>200")
        shot('align')
        assert ev("()=>{const d=document.querySelector('#modal'),f=d.querySelector('.align-foot').getBoundingClientRect();return d.scrollWidth<=d.clientWidth+1&&f.bottom<=innerHeight}")
        page.locator('[data-align="apply"]').click()
        said('原譜の位置に合わせました')
        spots = ev('K.spots()')
        assert [ev(f'K.bar({i})') for i in range(8)] == tones and ev('K.depth()') == deep + 1
        assert all(x is None for x in spots[6]) and all(x is not None for x in spots[1]), spots
        # The drawn head stands on the printed one.
        page.wait_for_timeout(300)
        shot('aligned')
        ev("K.act('align')")
        page.locator('.align input[value="all"]').check()
        page.locator('.align .prime').click()
        page.locator('.align-sum').filter(has_text='すでに原譜と同じ位置').wait_for()
        page.locator('[data-align="again"]').click()
        page.locator('.align input[value="one"]').check()
        page.locator('[data-align="reset"]').click()
        said('長さで並べ直しました')
        assert all(x is None for x in ev('K.spots()')[0]) and all(x is not None for x in ev('K.spots()')[1])
        ev(f'K.undoTo({deep})')
        ev("K.act('open:'+K.song('確認曲').id)")
        page.wait_for_function("()=>K.where()[1]==='確認曲'")
        page.locator('.hit').first.wait_for()

        # The comparison window leads to the same four ways.
        ev("K.act('checkup')")
        page.locator('[data-check="leave:bars"]').click()
        page.locator('.fix-view .bar-ops').wait_for()
        do('fixView')

        # Requests: newest first, older ones folded, and a way on to the next song.
        ev("K.build('次の曲')")
        page.wait_for_function("()=>K.where()[1]==='次の曲'")
        ev("K.build('依頼の曲')")
        page.wait_for_function("()=>K.where()[1]==='依頼の曲'")
        ev('K.history()')
        page.wait_for_timeout(300)
        page.locator('#modal').evaluate('d=>d.open&&d.close()')
        ev("K.act('library')")
        page.locator('.album').first.wait_for()
        do('jobs')
        page.locator('.jobs-row').first.wait_for()
        page.locator('.jobs-row').filter(has_text='依頼の曲').get_by_text('結果あり').wait_for()
        shot('jobs')
        page.locator('.jobs-row').filter(has_text='依頼の曲').locator('button').click()
        page.locator('.older-jobs').wait_for()
        assert page.locator('#jobList>.panel').count() == 1 and not page.locator('.older-jobs .panel').is_visible()
        page.locator('.older-jobs summary').click()
        assert 'PC で依頼' in page.locator('.older-jobs .panel').inner_text()
        shot('job-history')
        page.click('#sendScore')
        page.locator('.job-next').wait_for()
        assert ev('K.sent.length') == 1
        shot('job-next')
        page.locator('.job-next [data-do="jobs"]').click()
        page.locator('.jobs-row.latest').filter(has_text='自宅 PC 待ち').wait_for()
        page.locator('[data-group="none"]').click()
        assert page.locator('.jobs-row').filter(has_text='次の曲').count() == 1
        page.locator('.jobs-row').filter(has_text='次の曲').locator('button').click()
        page.locator('#jobForm').wait_for()
        assert '次の曲' in page.locator('#modal').inner_text()
        page.locator('#modal [data-do="goBack"]').click()
        page.locator('.jobs-row').first.wait_for()
        page.locator('#modal [data-do="close"]').click()
        assert wide() and not errors, errors
        b.close()
        return f'{w}x{h} OK'


if __name__ == '__main__':
    Server.handle_error = lambda *a: None
    server = Server(('127.0.0.1', 0), functools.partial(Static, directory='dist'))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_port}/'
    sizes = [(390, 844), (820, 1180), (1180, 820), (1440, 900), (844, 390)]
    failed = False
    with ThreadPoolExecutor(5) as pool:
        for size, job in [(s, pool.submit(flows, origin, *s)) for s in sizes]:
            try:
                print(job.result(), flush=True)
            except Exception as e:
                failed = True
                import traceback
                at = [f.lineno for f in traceback.extract_tb(e.__traceback__) if f.filename.endswith('test_fix.py')]
                print(size, 'FAILED line', at[-1:], str(e)[:700], flush=True)
    server.shutdown()
    sys.exit(failed)
