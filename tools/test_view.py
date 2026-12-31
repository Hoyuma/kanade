"""Rows, zoom, scrolling, swiping, writing on the stand, tuplets and blank
measures in the built app. Synthetic data only. Run after npm run build."""
import functools, os, pathlib, sys, threading
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright
from test_ui08 import Server, Static

SHOTS = os.environ.get('KANADE_SHOTS')
HOOK = """
window.K={
 load(n=40){
  if(dlg.open)dlg.close();
  c=createScore({title:'長い練習曲',part:'バイオリン',genre:'',concert:'',bass:false,bars:Array.from({length:n},(_,i)=>study()[i%8]),});
  c.measures.forEach((m,i)=>{if(i%5===1)m.breakBefore=i%10===1?'page':'system'});
  items=[c];tab='desk';ready=false;view='edit';start=at=j=0;undo=[];redo=[];
  Object.assign(u,{workspace:'correct',layout:'reflow',mode:'select',lane:1,laneIndex:0,rangeId:null,from:null,stand:false,standInk:false,
   route:false,insert:false,concert:false,palette:true,family:0,viewbar:true,cols:3,rows:3,unit:'page',auto:false,zoom:1,flow:'page',fit:false,whole:false,sourceBreaks:false});
  render(true);
 },
 async source(n=3){
  // Three synthetic pages, each with rows of framed measures.
  const lib=await import('./annotated-pdf.mjs'),pdf=lib.pdfDocument(),canvas=document.createElement('canvas');
  for(let p=0;p<n;p++){
   canvas.width=900;canvas.height=1270;const x=canvas.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,900,1270);x.strokeStyle=x.fillStyle='#222';
   for(let r=0;r<5;r++)for(let k=0;k<5;k++){x.beginPath();x.moveTo(60,150+r*220+k*10);x.lineTo(840,150+r*220+k*10);x.stroke()}
   x.font='40px serif';x.fillText('page '+(p+1),380,70);
   pdf.page(900,1270,await new Promise(ok=>canvas.toBlob(ok,'image/jpeg')));
  }
  const file=new File([pdf.finish()],'page.pdf',{type:'application/pdf'});
  Object.assign(c,await attachSource(c,file));await paper.openFile(file);ready=true;
  c.measures.forEach((m,i)=>{const p=Math.floor(i/15);if(p<n)m.regions=[{...region({page:p+1,x:.066+(i%3)*.289,y:(100+Math.floor(i%15/3)*220)/1270,w:.289,h:140/1270,staffTop:(150+Math.floor(i%15/3)*220)/1270,staffSpace:10/1270}),manual:true,pageRatio:900/1270}]});
  view='source';render(true);
 },
 misread(){
  const bar=c.bars[0],t=(p,d,r)=>({...bar[0],id:'q'+Math.random().toString(36).slice(2),p,a:0,d,r:!!r,dyn:'',art:'',finger:'',slur:undefined});
  bar.splice(0,bar.length,...Array.from({length:14},(_,i)=>t(29+Math.floor(i/2),.5)),t(30,1,true));render();
 },
 act:key=>{act(key).catch(fail)},
 get:()=>({at,start,count,page:u.page,zoom:u.zoom,mode:u.mode,stand:u.stand,ink:u.standInk,notes:c.notes.length,bars:c.measures.length,first:c.bars[0].map(n=>[n.d,String(n.ratio||'')]),view,layout:u.layout}),
 rows:()=>[...document.querySelectorAll('.pair')].map(p=>new Set([...p.querySelectorAll('.system:not(.overlay) [data-play]')].map(e=>e.dataset.play.split('-')[0])).size),
};
"""


def touch(ctx, page, points):
    cdp = ctx.new_cdp_session(page)
    for i, (x, y) in enumerate(points):
        cdp.send('Input.dispatchTouchEvent', dict(type='touchStart' if not i else 'touchMove', touchPoints=[dict(x=x, y=y)]))
        page.wait_for_timeout(12)
    cdp.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
    page.wait_for_timeout(350)


def flows(origin, w, h):
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge', headless=True)
        ctx = b.new_context(viewport=dict(width=w, height=h), has_touch=w < 1440, service_workers='block')
        page = ctx.new_page()
        page.set_default_timeout(9000)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('dialog', lambda d: d.accept())
        page.route(origin + 'main.mjs', lambda r: r.fulfill(content_type='text/javascript', body=pathlib.Path('dist/main.mjs').read_text(encoding='utf8') + HOOK))
        moves = []
        page.goto(origin)
        page.on('framenavigated', lambda f: moves.append(f.url))
        page.locator('.hit').first.wait_for()
        ev = page.evaluate

        def wait(test):
            # Polling inside the page needs eval, which its security policy forbids.
            for _ in range(120):
                if ev('()=>!!('+test+')'):
                    return
                page.wait_for_timeout(50)
            raise AssertionError(test)

        wait('window.K')
        click = lambda s: page.locator(s + ':visible').first.click()
        do = lambda op: ev("op=>document.querySelector('[data-do=\"'+op+'\"]').click()", op)
        shot = lambda name: SHOTS and page.screenshot(path=f'{SHOTS}/{name}-{w}.png')
        # Rows keep the chosen number of measures despite scanned line breaks.
        ev('K.load()')
        assert ev('K.rows()') == [3, 3, 3], ev('K.rows()')
        do('sourceBreaks')
        assert ev('K.rows()')[0] == 1
        do('sourceBreaks')
        do('size:rows:1')
        assert ev('K.rows()') == [3, 3, 3, 3]
        assert ev('document.documentElement.scrollWidth<=innerWidth')
        do('next')
        assert ev('K.get().start') == 12
        do('prev')
        assert ev('K.get().start') == 0
        # Zoom below 100 %.
        for _ in range(4):
            do('zoom:-1')
        assert ev('K.get().zoom') == .5
        shot('zoom50')
        do('zoom:0')
        # Continuous scrolling shows every measure and keeps the place.
        do('flow:scroll')
        assert sum(ev('K.rows()')) == 40
        ev("document.querySelector('.folio').scrollTop=1500"); page.wait_for_timeout(60)
        y = ev("document.querySelector('.folio').scrollTop")
        assert y > 300
        ev("[...document.querySelectorAll('rect.hit')].find(e=>{const r=e.getBoundingClientRect(),f=document.querySelector('.folio').getBoundingClientRect();return r.bottom>f.top+30&&r.top<f.bottom-30})?.dispatchEvent(new MouseEvent('click',{bubbles:true}))")
        assert ev('K.get().at') > 3 and abs(ev("document.querySelector('.folio').scrollTop") - y) < 60, (y, ev('K.get().at'), ev("document.querySelector('.folio').scrollTop"))
        shot('scroll')
        # Original pages: all listed, only the near ones drawn.
        ev('K.source()')
        do('layout:page')
        wait("document.querySelectorAll('.original-page').length===3")
        wait("document.querySelector('.original-page canvas').width>500||document.querySelectorAll('.original-page canvas')[1].width>500")
        ev("document.querySelector('.folio').scrollTop=1e6")
        wait('K.get().page===3')
        page.wait_for_timeout(300)
        shot('pages')
        do('flow:page')
        if w < 1440:
            for start, end, want in [((.8, .5), (.2, .52), 1), ((.2, .5), (.8, .5), -1), ((.5, .3), (.45, .6), 0)]:
                before = ev('K.get().page')
                r = ev("(()=>{const r=document.querySelector('.folio').getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()")
                if before == 3 and want == 1:
                    do('turn:-1'); before = 2
                a, z = [(r[0] + r[2] * q[0], r[1] + r[3] * q[1]) for q in (start, end)]
                touch(ctx, page, [(a[0] + (z[0] - a[0]) * t / 6, a[1] + (z[1] - a[1]) * t / 6) for t in range(7)])
                assert not moves, (moves, want)
                assert ev('K.get().page') == before + want, ('swipe', before, want, ev('K.get().page'))
        # Writing on the stand, then turning again.
        for layout in ('page', 'reflow'):
            ev('K.load()')
            ev('K.source()')
            if layout == 'page':
                do('layout:page')
            page.wait_for_timeout(200)
            do('stand')
            assert ev('K.get().stand')
            page.wait_for_timeout(250)
            click('.stand-ink-open')
            assert ev('K.get().mode') == 'pen'
            r = page.locator('.stand .original-page canvas, .stand .slices canvas').first.bounding_box()
            x, y = r['x'] + r['width'] * .3, r['y'] + r['height'] * .4
            page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x + 25, y + 6); page.mouse.move(x + 50, y); page.mouse.up()
            assert ev('K.get().notes') >= 1, layout
            shot('stand-' + layout)
            click('.stand-ink [data-do="undo"]')
            assert ev('K.get().notes') == 0
            click('.stand-ink .fold')
            now = ev('[K.get().start,K.get().page]')
            box = page.locator('.folio').bounding_box()
            page.mouse.click(box['x'] + box['width'] * .95, box['y'] + box['height'] * .15)
            assert ev('[K.get().start,K.get().page]') != now
            page.mouse.click(box['x'] + box['width'] * .5, box['y'] + box['height'] * .5)   # 中央を押すと操作が出る
            click('[data-do="unlock"]')
            click('[data-do="leaveStand"]')
        # Fourteen notes and a rest become one tuplet, undone in one step.
        ev('K.load()'); ev('K.misread()')
        do('family:1')
        do('fitTuplet')
        assert '14連符（14 : 16）' in page.inner_text('#fitForm [role=status]')
        click('#fitForm button')
        first = ev('K.get().first')
        assert len(first) == 14 and first[0] == [.5, '14,16'], first
        shot('tuplet')
        do('undo')
        assert len(ev('K.get().first')) == 15
        # Blank measures from the palette and from the frame window.
        do('family:12')
        do('insertAfter')
        assert ev('[K.get().bars,K.get().at]') == [41, 1]
        ev('K.source()')
        ev("K.act('map:3')")
        wait("document.querySelector('dialog .map')&&!document.querySelector('dialog .map').hidden")
        click('#blankAfter')
        wait('K.get().bars===42')
        wait("document.querySelector('dialog .map')&&!document.querySelector('dialog .map').hidden")
        assert '第 5 小節' in page.inner_text('dialog')
        shot('map')
        assert not errors, errors
        ctx.close(); b.close()
    return f'{w}x{h} rows, zoom, scroll, swipe, stand ink, tuplet, blanks OK'


if __name__ == '__main__':
    server = Server(('127.0.0.1', 0), functools.partial(Static, directory='dist'))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_port}/'
    failed = 0
    with ThreadPoolExecutor(3) as pool:
        for size, f in [(s, pool.submit(flows, origin, *s)) for s in [(1440, 900), (1180, 820), (820, 1180), (390, 844), (844, 390)]]:
            try:
                print(f.result(), flush=True)
            except Exception as e:
                failed += 1
                import traceback
                where = [t for t in traceback.extract_tb(e.__traceback__) if 'test_view' in t.filename][-1]
                print('FAIL', size, f'line {where.lineno}: {where.line}', type(e).__name__, str(e)[:500], flush=True)
    server.shutdown()
    sys.exit(bool(failed))
