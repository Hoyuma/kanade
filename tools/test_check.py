"""Compare-and-approve window, written instructions, and Yui results over the shelf.
Synthetic data and a stand-in cloud in the page. Run after npm run build."""
import functools, os, pathlib, sys, threading
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright
from test_ui08 import Static, Server

SHOTS = os.environ.get('KANADE_SHOTS')
HOOK = """
window.K={
 act:key=>{pending={op:key,trail:[]};return act(key).catch(fail)},
 async build(title){
  const {printPlan,pdfDocument}=await import('./annotated-pdf.mjs');
  const bars=Array.from({length:8},(_,i)=>study(false)[i%8].map(n=>({...n,finger:'',art:''})));
  const s=createScore({title:'Synthetic',part:'x',genre:'',concert:'',bass:false,bars});
  const img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(printPlan(s,{cols:4,rows:8}).svg(0));await img.decode();
  const cv=document.createElement('canvas');cv.width=1485;cv.height=2100;const x=cv.getContext('2d');
  x.fillStyle='#fff';x.fillRect(0,0,1485,2100);x.drawImage(img,0,0,1485,2100);
  const pdf=pdfDocument();pdf.page(1485,2100,await new Promise(r=>cv.toBlob(r,'image/jpeg',.9)));
  await attach(0,true,false,new File([pdf.finish()],title+'.pdf',{type:'application/pdf'}));
  return s;
 },
 async recognised(){
  const s=await K.build('確認曲'),{region}=await import('./alignment.mjs'),h='a'.repeat(64);
  edit(()=>{
   c.measures=s.measures;
   c.measures.forEach((m,i)=>m.candidates=[region({page:1,x:.07+i%4*.215,y:.09+Math.floor(i/4)*.09,w:.215,h:.09},'yui')]);
   c.measures[0].recognition={id:'job',attempt:1,hash:h,remote:false,resultHash:h,editionHash:h,audit:{source:c.sourceId,revision:'r',base:h,summary:'s',global:[],
     groups:[{reason:'拍数が合いません。音符と休符を原譜で確認してください',ids:[c.measures[0].id,c.measures[1].id]},{reason:'原譜との比較は未完了です',ids:[c.measures[0].id]}],unverified:true,seen:[]}};
   const n=c.measures[2].events.find(n=>!n.r);
   c.measures[2].review={decision:'new',job:'job',version:c.sourceId,revision:'r',changes:[{id:n.id,from:[n.p,n.a],to:[n.p+1,0]}]};
  },false);
  Object.assign(u,{workspace:'correct',layout:'reflow',palette:true});view='overlay';reset();render(true);
 },
 bar:i=>c.measures[i].events.map(n=>(n.r?'r':n.p+'/'+n.a)+':'+n.d).join(' '),
 left:()=>pendingChecks(c).map(p=>[p.i,p.request]),
 song:t=>items.find(x=>x.title===t),
 async shelf(){await activate(K.song('確認曲'));await K.act('library')},
 where:()=>[tab,c?.title??null],
 async cloud(){
  const {login}=await import('./sync.mjs'),{jobBase}=await import('./jobs.mjs'),{transferKey}=await import('./storage.mjs'),{draftKey}=await import('./editions.mjs'),{xml}=await import('./score.mjs');
  const x=c,version=originals.list(x).find(m=>m.version===x.sourceId);
  await io((s,f,t)=>{t.put({...version,allowed:true,accepted:true},transferKey(version));t.put({grant:true},draftKey(version))});
  version.allowed=version.accepted=true;
  const spec={song:x.id,version:x.sourceId,hash:x.sourceHash,kind:'pdf',id:'job-'+crypto.randomUUID(),op:'transcribe',targets:[],pages:'',context:'',revision:'r-test',base:await jobBase(x)};
  const s=createScore({title:'t',part:'p',genre:'g',concert:'c',bass:false,bars:study(false,false,4)});
  s.measures.forEach(m=>m.events.forEach(n=>{delete n.id}));
  const text=xml(s).replace(/ id="[^"]*"/g,''),boxes={};
  // Where the bar lines of the printed page really are.
  const at=[85,562,923,1284,1645].map(v=>v/1733);for(let i=0;i<4;i++)boxes[i]={page:1,x:at[i],y:.09,w:at[i+1]-at[i],h:.09,staffTop:309/2450,staffSpace:19.8/2450};
  const old=fetch;
  window.fetch=async(path,...rest)=>{
   path=String(path);
   if(path==='/api/config')return Response.json({apiKey:'fixture'});
   if(path.startsWith('https://identitytoolkit.'))return Response.json({idToken:'fixture'});
   if(path.startsWith('/api/joblist/'))return Response.json([{spec,state:'done',attempt:1}]);
   if(path.startsWith('/api/jobresult/'))return Response.json({xml:text,report:[],holds:[0,1],boxes,assessment:{version:2,revision:'a'.repeat(64),mapped:true,uncertainFrom:null,
    intervals:s.measures.map((_,i)=>[i,1,'checked']),reasons:['音価を推定しました。原譜で確認してください','タイの有無が2通りの読み取りで異なります'],findings:[[0,0],[1,0],[1,1]]}});
   if(path.startsWith('/api/editions/'))return Response.json([{song:x.id,version:x.sourceId,hash:x.sourceHash,head:true,id:spec.revision}]);
   if(path.startsWith('/api/'))return Response.json([]);
   return old(path,...rest);
  };
  await login('test@example.invalid','fixture');
 },
};
"""


# How the measures of a result are handed to the comparison with the print.
VOICES = """async()=>{
 const {measuresOf}=await import('./prove.mjs');
 const note=(v,type,d,pitch,extra='')=>`<note${extra}>${pitch?`<pitch><step>${pitch[0]}</step><octave>${pitch[1]}</octave></pitch>`:'<rest/>'}<duration>${d}</duration><voice>${v}</voice>${type?`<type>${type}</type>`:''}</note>`;
 const head='<attributes><divisions>2</divisions><key><fifths>0</fifths></key><time><beats>2</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>';
 const back='<backup><duration>4</duration></backup>',bars=[
  head+note(2,'half',4,'E4')+back+note(1,'quarter',2,'C5')+note(1,'quarter',2,'D5'),
  note(1,'half',4,'C5')+back+'<forward><duration>2</duration></forward>'+note(2,'quarter',2,'E4'),
  note(1,'half',4,'C5')+back+note(2,'quarter',2,null,' print-object="no"')+note(2,'quarter',2,'E4'),
  note(1,'',4,null),
  note(1,'half',4,'C5')+back+note(2,'half',4,'E4')+back+note(3,'half',4,'G4'),
  note(1,'quarter',2,'C5')+note(1,'quarter',2,'D5'),
 ];
 return measuresOf('<score-partwise><part-list/><part id="P">'+bars.map((b,i)=>`<measure number="${i+1}">${b}</measure>`).join('')+'</part></score-partwise>')
  .map(m=>m&&[(m.voices??[m.events]).map(v=>v.map(n=>[n.r?'r':n.p,n.d,n.t].join(':')).join(' ')),!!m.voices,!!m.whole]);
}"""


def flows(origin, w, h):
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge', headless=True)
        page = b.new_context(viewport=dict(width=w, height=h), has_touch=w < 1440, service_workers='block').new_page()
        page.set_default_timeout(9000)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('dialog', lambda d: d.accept())
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith((origin, 'blob:', 'data:')) else r.abort())
        page.route(origin + 'main.mjs', lambda r: r.fulfill(content_type='text/javascript',
                   body=pathlib.Path('dist/main.mjs').read_text(encoding='utf8') + HOOK))
        page.goto(origin)
        page.locator('.hit').first.wait_for()
        ev = page.evaluate
        shot = lambda name: SHOTS and page.screenshot(path=f'{SHOTS}/{name}-{w}.png')
        check = lambda op: page.locator(f'[data-check="{op}"]').first.click()
        head = lambda text: page.locator('.check-head strong').filter(has_text=text).wait_for()
        note = lambda text: page.locator('.check-note').filter(has_text=text).wait_for()

        # Two voices in their own order, gaps kept as gaps, a bar of rest, and no third voice.
        assert ev(VOICES) == [[['35:2:0 36:2:2', '30:4:0'], True, False], [['35:4:0', '30:2:2'], True, False], [['35:4:0', '30:2:2'], True, False],
                              [['r:8:0'], False, True], None, [['35:2:0 36:2:2'], False, False]], ev(VOICES)

        ev('K.recognised()')
        page.locator('.draft-frame canvas').first.wait_for()
        shot('correct')
        # On a small screen one row leads to the window, and it is fully visible.
        entry = page.locator('.check-entry .prime')
        # Measured in one step, since a page that finishes loading redraws the row.
        entry.filter(has_text='残り 8').wait_for()
        assert ev("()=>document.querySelector('.check-entry .prime').getBoundingClientRect().bottom") < h
        entry.click()
        head('第 1 小節')
        page.wait_for_function("()=>document.querySelector('.check-crop canvas').width>300")
        shot('check')
        m = ev("""()=>{const d=document.querySelector('#modal'),q=s=>d.querySelector(s).getBoundingClientRect(),f=q('.check-foot'),c=q('.check-crop canvas'),s=q('.check-staff svg');
          return {wide:d.scrollWidth<=d.clientWidth+1,foot:f.bottom<=innerHeight,see:c.bottom<=f.top+1,staff:s.height,crop:c.height,
          small:[...d.querySelectorAll('.check button')].filter(e=>e.getBoundingClientRect().height<40).length}}""")
        assert m['wide'] and m['foot'] and m['see'] and m['staff'] > 60 and m['crop'] > 60 and not m['small'], m
        # Approve: the frame and the finding close together, the notes stay.
        before = ev('K.bar(0)')
        check('keep'); head('第 2 小節')
        assert ev('K.left().length') == 7 and ev('K.bar(0)') == before
        check('undo'); head('第 1 小節')
        assert ev('K.left().length') == 8
        check('keep'); head('第 2 小節')
        # Correct on the spot, by tapping a note or with the keys.
        old = ev('K.bar(1)')
        check('edit')
        check('do:semi:1')
        page.wait_for_function('old=>K.bar(1)!==old', arg=old)
        shot('check-edit')
        seen = ev("()=>{const f=document.querySelector('.check-foot').getBoundingClientRect().top;return [...document.querySelectorAll('.check-keys button,.check-memo textarea')].every(e=>e.getBoundingClientRect().top<f)}")
        assert ev("()=>[...document.querySelectorAll('.check-keys button,.check-foot button')].every(e=>e.scrollWidth<=e.clientWidth+1)"), 'a label is cut off'
        assert seen, 'the keys or the note field start below the fold'
        page.locator('.check-staff rect[data-check]').nth(1).click()
        page.locator('.check-edit strong').filter(has_text='2番目').wait_for()
        # Hold with an instruction. It is not lost when simply moving on either.
        page.fill('.check-memo textarea', '2拍目はミ♭')
        check('hold'); note('メモ付きで保留'); head('第 3 小節')
        assert [1, '2拍目はミ♭'] in ev('K.left()')
        # A proposed pitch can be taken or refused.
        old = ev('K.bar(2)')
        assert page.locator('.check-staff.proposed svg').count() == 1
        shot('check-pitch')
        check('accept'); head('第 4 小節')
        assert ev('K.bar(2)') != old
        check('edit')
        page.fill('.check-memo textarea', '最後はタイ')
        check('next'); head('第 5 小節')
        assert [3, '最後はタイ'] in ev('K.left()')
        # The rest needs only its frames.
        check('frames')
        page.locator('.check-held button').nth(1).wait_for()
        assert [x[0] for x in ev('K.left()')] == [1, 3]
        shot('check-held')
        check('open:1'); head('第 2 小節')
        assert '2拍目はミ♭' in page.inner_text('.check-why')
        # Fix the frame in its own window and come back.
        check('map')
        page.locator('.frame-box.picked').wait_for()
        page.locator('[data-frame="save"]').click()
        page.locator('.check').wait_for()
        page.locator('#modal [data-do="close"]').click()
        # Hand the written measures to 結.
        ev("K.act('checkup')")
        page.locator('.check').wait_for()
        check('yui')
        page.locator('.draft-card textarea').first.wait_for()
        assert page.locator('.draft-card').count() == 2
        assert page.locator('.draft-card textarea').first.input_value() == '2拍目はミ♭'
        shot('check-yui')
        page.locator('#modal [data-do="close"]').click()

        # 結 over the shelf: another score is open and stays open.
        ev("K.build('棚の曲')")
        page.wait_for_function("()=>K.where()[1]==='棚の曲'")
        ev('K.cloud()')
        page.wait_for_timeout(300)
        page.locator('#modal').evaluate('d=>d.open&&d.close()')
        ev('K.shelf()')
        page.locator('.album').first.wait_for()
        song = ev("K.song('棚の曲').id")
        open_result = lambda: page.get_by_text('結果を確認').first.click()
        page.locator(f'.album [data-do="request:{song}"]').click()
        open_result()
        page.wait_for_function("()=>document.querySelector('.result-review canvas')?.width>200")
        assert ev('K.where()') == ['shelf', '確認曲']
        # What the print settles is not asked again; a tie still is.
        answers = page.locator('.print-answers')
        assert '確認を省いた小節 1' in answers.locator('summary').inner_text(), answers.inner_text()
        answers.locator('summary').click()
        assert answers.locator('p').first.inner_text().strip() == '第 1 小節', answers.inner_html()
        assert '要確認 1 件' in page.locator('.job-result').inner_text()
        shot('shelf-result')
        page.locator('#modal [data-do="close"]').click()
        page.locator('#modal[open]').wait_for(state='detached')
        assert ev('K.where()') == ['shelf', '確認曲'] and page.locator('.album').first.is_visible()
        # Draft with a note, adopted in place and taken back in place.
        page.locator(f'.album [data-do="request:{song}"]').click()
        open_result()
        page.get_by_text('下書きで開く', exact=True).click()
        page.locator('[data-repair="pick:2"]').click()
        page.fill('.repair [name=memo]', '強弱が抜けている')
        page.locator('[data-repair="apply"]').click()
        page.locator('.coverage-confirm .prime').click()
        page.locator('#adoptUndo').wait_for()
        shot('shelf-adopted')
        state = "K.song('棚の曲').measures"
        assert ev(state + '.length') == 4 and ev(state + '[2].request') == '強弱が抜けている'
        assert ev('K.where()') == ['shelf', '確認曲']
        page.click('#adoptUndo')
        page.wait_for_function("()=>!document.querySelector('#modal').open")
        assert ev(state + '.some(m=>m.recognition)') is False and ev('K.where()') == ['shelf', '確認曲']
        # The side view stays too, and opening afterwards leads to the window.
        ev("K.act('open:'+K.song('確認曲').id)")
        page.locator('[data-do="library"]:visible').first.click()
        page.locator('[data-do="recent"]:visible').last.click()
        page.locator(f'#modal.drawer [data-do="request:{song}"]').click()
        page.get_by_text('結果を確認').first.wait_for()
        page.locator('#modal [data-do="close"]').click()
        page.locator('#modal.drawer[open]').wait_for()
        assert ev('K.where()') == ['shelf', '確認曲']
        page.locator(f'#modal.drawer [data-do="request:{song}"]').click()
        open_result()
        page.get_by_text('全小節を採用', exact=True).click()
        page.locator('.coverage-confirm .prime').click()
        page.click('#adoptOpen')
        page.locator('.check-head').wait_for()
        assert ev('K.where()') == ['desk', '棚の曲']
        # Adopted: only the measure still in doubt is asked.
        assert ev(state + '.map(m=>!!m.review)') == [False, True, False, False]
        page.locator('#modal [data-do="close"]').click()
        page.wait_for_timeout(150)
        assert not page.locator('#modal[open]').count()
        assert not errors, errors
        b.close()
        return f'{w}x{h} OK'


if __name__ == '__main__':
    Server.handle_error = lambda *a: None  # a closed page may drop its last requests
    server = Server(('127.0.0.1', 0), functools.partial(Static, directory='dist'))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_port}/'
    sizes = [(390, 844), (820, 1180), (1180, 820), (1440, 900)]
    failed = False
    with ThreadPoolExecutor(4) as pool:
        for size, job in [(s, pool.submit(flows, origin, *s)) for s in sizes]:
            try:
                print(job.result(), flush=True)
            except Exception as e:
                failed = True
                print(size, 'FAILED', str(e)[:900], flush=True)
    server.shutdown()
    sys.exit(failed)
