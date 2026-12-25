"""T08/T12. Real browser controls and oscillator scheduling, synthetic MXL only.

Run after npm run build. The KANADE_DIST environment variable can point
to a separate test build. Browser contexts and downloaded files are ephemeral.
"""
import functools
import http.server
import io
import os
import pathlib
import threading
import zipfile
from xml.etree import ElementTree as ET

from playwright.sync_api import sync_playwright, expect


def sample():
    def note(pitch, duration=4, voice=1, staff=1, beam=''):
        stem = f'<beam number="1">{beam}</beam>' if beam else ''
        kind = 'eighth' if duration == 1 else 'half'
        return (f'<note><pitch><step>{pitch[0]}</step><octave>{pitch[1]}</octave></pitch>'
                f'<duration>{duration}</duration><voice>{voice}</voice><type>{kind}</type>'
                f'<staff>{staff}</staff>{stem}</note>')

    attributes = ('<attributes><divisions>2</divisions><key><fifths>0</fifths></key>'
                  '<time><beats>2</beats><beat-type>4</beat-type></time><staves>2</staves>'
                  '<clef number="1"><sign>G</sign><line>2</line></clef>'
                  '<clef number="2"><sign>F</sign><line>4</line></clef></attributes>')
    rewind = '<backup><duration>4</duration></backup>'
    start = '<barline location="left"><repeat direction="forward"/></barline>'
    stop = '<barline location="right"><repeat direction="backward" times="2"/></barline>'
    right = ''.join(note(p, 1, 1, 1, beam) for p, beam in
                    zip(['C4', 'D4', 'E4', 'F4'], ['begin', 'continue', 'continue', 'end']))
    tempo = '<direction><direction-type><words>Allegro</words></direction-type><sound tempo="180"/></direction>'
    score = ('<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list>'
             '<score-part id="P1"><part-name>Piano</part-name></score-part>'
             '<score-part id="P2"><part-name>Flute</part-name></score-part>'
             '</part-list><part id="P1"><measure number="1">' + attributes + start + tempo +
             right + rewind + note('G2', voice=5, staff=2) + '</measure><measure number="2">' +
             note('G4') + rewind + note('A2', voice=5, staff=2) + stop + '</measure></part>'
             '<part id="P2"><measure number="1">' + attributes.split('<staves>')[0] +
             '<clef><sign>G</sign><line>2</line></clef></attributes>' + note('D5') +
             '</measure><measure number="2">' + note('E5') + '</measure></part></score-partwise>')
    body = io.BytesIO()
    with zipfile.ZipFile(body, 'w', zipfile.ZIP_DEFLATED) as bundle:
        bundle.writestr('META-INF/container.xml',
                        '<container><rootfiles><rootfile full-path="work.musicxml"/></rootfiles></container>')
        bundle.writestr('work.musicxml', score)
        bundle.writestr('extra/sample.bin', bytes(range(31)))
    return body.getvalue()


def exercise(browser, origin, width, height):
    touch = width < 1400
    context = browser.new_context(service_workers='block', has_touch=touch, viewport={'width': width, 'height': height})
    page = context.new_page()
    page.set_default_timeout(8000)
    context.route('**/*', lambda r: r.continue_() if r.request.url.startswith((origin + '/', 'blob:', 'data:')) else r.abort())
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    # Observe scheduled oscillator attacks and actual status changes while
    # leaving the native Web Audio implementation and clock intact.
    page.add_init_script("""
      window.notes = []; window.visits = [];
      const create = AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator = function(...args) {
        const osc = create.apply(this,args);
        const set = osc.frequency.setValueAtTime;
        osc.frequency.setValueAtTime = function(...args) {
          window.notes.push(args);
          return set.apply(this,args);
        };
        return osc;
      };
      new MutationObserver(()=>{
        const text = document.querySelector('#partSource [name=status]')?.textContent;
        if(text?.includes('再生中') && window.visits.at(-1)!==text)window.visits.push(text);
      }).observe(document,{subtree:true,childList:true});
    """)
    def act(locator):
        if touch:
            locator.tap()
        else:
            locator.click()

    def click(selector):
        act(page.locator(selector).first)

    def open_ensemble():
        click('[data-do="commands"]:visible')
        page.locator('#query').fill('パート譜')
        click('#results [data-do="parts"]')
        act(page.get_by_role('button', name='合奏・大譜表を開く'))
        expect(page.locator('[data-brace]')).to_have_count(1)
        expect(page.locator('[data-part]')).to_have_count(3)

    def action(op):
        target = page.locator('[data-ensemble="' + op + '"]')
        if not touch and op in ('undo', 'redo'):
            target.press('Enter')
        else:
            act(target)

    status = page.locator('#partSource [name="status"]')
    page.goto(origin)
    page.wait_for_selector('[data-do="commands"],[data-do="new"],[data-do="import"]')
    if not page.locator('[data-do="new"]:visible').count():
        click('[data-do="library"]:visible')
    click('[data-do="new"]:visible')
    page.locator('#meta [name=title]').fill('Ensemble T12')
    page.locator('#meta [name=xml]').set_input_files(
        {'name':'T12.mxl', 'mimeType':'application/vnd.recordare.musicxml', 'buffer':sample()})
    expect(page.locator('#xmlRange')).to_contain_text('2 パート')
    click('#meta button.prime')
    expect(page.locator('.song strong')).to_have_text('Ensemble T12')
    open_ensemble()
    click('[data-pick="1"]')
    page.locator('[name=display]').select_option('2')
    action('staff')
    expect(page.locator('[data-cross]')).to_have_count(1)
    page.locator('[name=pitch]').select_option('30')
    action('change')
    expect(page.locator('#partSource [name=note] option:checked')).to_contain_text('ミ')
    action('undo')
    expect(page.locator('#partSource [name=pitch]')).to_have_value('29')
    action('redo')
    expect(page.locator('#partSource [name=pitch]')).to_have_value('30')
    click('dialog [data-do=close]')
    page.reload()
    expect(page.locator('.song strong')).to_have_text('Ensemble T12')
    open_ensemble()
    expect(page.locator('[data-cross]')).to_have_count(1)
    click('[data-pick="1"]')
    expect(page.locator('#partSource [name=pitch]')).to_have_value('30')
    if not touch:
        # A second window touches the local revision after this panel opened.
        other = page.context.new_page()
        other.goto(origin)
        other.locator('[data-do="shelf:score"]').click()
        other.locator('.album').filter(has_text='Ensemble T12').locator('[data-do^="open:"]').click()
        expect(other.locator('.song strong')).to_have_text('Ensemble T12')
        other.evaluate("""async()=>{
            const {openLibrary,io,loadLibrary}=await import('/storage.mjs');
            const db=await openLibrary(),x=(await loadLibrary(db)).find(c=>c.title==='Ensemble T12');
            const key=['ensemble',x.id,x.measures[0].xmlLink.hash];
            const current=await io(db,(s,f,t)=>t.get(key));
            await io(db,(s,f,t)=>t.put({...current,revision:crypto.randomUUID()},key));db.close();
        }""")
        other.close()
        action('attach')
        expect(status).to_contain_text('別の画面で端末版')
        click('dialog [data-do=close]')
        page.reload()
        expect(page.locator('.song strong')).to_have_text('Ensemble T12')
        open_ensemble()
    action('attach')
    expect(status).to_contain_text('編集版にコピー')
    action('undo')
    expect(page.locator('#partSource [name=pitch]')).to_have_value('29')
    action('local')
    click('[data-pick="1"]')
    expect(page.locator('#partSource [name=pitch]')).to_have_value('30')
    action('linked')
    click('[data-pick="1"]')
    expect(page.locator('#partSource [name=pitch]')).to_have_value('29')
    click('dialog [data-do=close]')
    page.reload()
    expect(page.locator('.song strong')).to_have_text('Ensemble T12')
    open_ensemble()
    action('redo')
    expect(page.locator('#partSource [name=pitch]')).to_have_value('30')
    expect(status).to_contain_text('編集版を端末に保存済み')
    with page.expect_download() as download:
        action('mxl')
    with zipfile.ZipFile(download.value.path()) as f:
        assert f.testzip() is None and f.read('extra/sample.bin') == bytes(range(31))
        result = ET.fromstring(f.read('work.musicxml'))
        target = result.findall('part/measure/note')[1]
        assert target.findtext('staff') == '2' and target.findtext('pitch/step') == 'E'
        with zipfile.ZipFile(io.BytesIO(sample())) as source:
            assert ET.tostring(result.findall('part')[1]) == ET.tostring(
                ET.fromstring(source.read('work.musicxml')).findall('part')[1])
    # Mute the first two staves. The remaining flute still follows the
    # piano's repeats and tempo, and its own part is unmodified on export.
    click('[data-part="0"]')
    click('[data-part="1"]')
    page.locator('#partSource [name=rate]').fill('150')
    action('play')
    expect(status).to_contain_text('再生を終了')
    notes, visits = page.evaluate('[window.notes,window.visits]')
    assert [round(x) for x, _ in notes] == [587, 659, 587, 659], notes
    assert all(abs(b[1]-a[1]-4/9)<1e-5 for a, b in zip(notes, notes[1:])), notes
    assert [v[:3] for v in visits] == ['第1小','第2小','第1小','第2小'], visits
    action('prev')
    page.locator('#partSource [name=occurrence]').fill('2')
    action('play')
    expect(status).to_contain_text('再生中')
    action('stop')
    expect(status).to_contain_text('停止しました')
    # A cadenza of three quarter notes and a following measured bar share
    # one timeline. All staves must agree on the exact free duration.
    if not touch:
        with zipfile.ZipFile(io.BytesIO(sample())) as original:
            xml = original.read('work.musicxml').decode()
        trial = page.evaluate("""async text=>{
          const {ensemble,ensembleXML}=await import('/ensemble.mjs');
          const {ensemblePlan}=await import('/ensemble-play.mjs');
          const {ensembleGraphic}=await import('/ensemble-view.mjs');
          const doc=new DOMParser().parseFromString(text,'application/xml');
          for(const part of doc.querySelectorAll('part')){
            const first=part.querySelector('measure');
            first.querySelector('time').innerHTML='<senza-misura/>';
            first.querySelectorAll('note,backup,direction,barline').forEach(n=>n.remove());
            const second=part.querySelectorAll('measure')[1];
            for(const child of [...second.children]){
              if(child.localName==='barline'){child.remove();continue}
              const copy=child.cloneNode(true);
              copy.querySelector('duration').textContent='6';
              if(copy.localName==='note')copy.querySelector('type').after(doc.createElement('dot'));
              first.append(copy);
            }
            const attrs=doc.createElement('attributes');
            attrs.innerHTML='<time><beats>2</beats><beat-type>4</beat-type></time>';
            second.prepend(attrs);
          }
          const read=()=>ensemble(new XMLSerializer().serializeToString(doc));
          const score=read(),copy=ensemble(ensembleXML(score));
          const playback=ensemblePlan(copy,0,1,copy.sheets,60);
          doc.querySelector('part[id=P2] note duration').textContent='4';
          doc.querySelector('part[id=P2] note dot').remove();
          let refused=false;
          try{read()}catch(error){refused=error.message.includes('長さ')}
          return [copy.sizes,playback.starts,playback.seconds,ensembleGraphic(copy,0).includes('無拍子'),refused];
        }""", xml)
        assert trial == [[6,4], [0,3], 5, True, True], trial
    assert not errors, errors
    print('OK', width, height, 'touch' if touch else 'mouse+keyboard', 'MXL', len(notes), 'attacks', visits)
    page.context.close()


if __name__ == '__main__':
    class Local(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    folder = pathlib.Path(os.environ.get('KANADE_DIST', 'dist'))
    assert (folder / 'ensemble-route.mjs').is_file(), 'Run npm run build first'
    http.server.ThreadingHTTPServer.request_queue_size = 128
    with http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Local, directory=str(folder))) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as driver:
                chrome = driver.chromium.launch(channel='msedge', headless=True)
                for size in [(1440, 960), (1024, 768), (768, 1024), (390, 844), (320, 640)]:
                    exercise(chrome, f'http://127.0.0.1:{server.server_port}', *size)
                chrome.close()
        finally:
            server.shutdown()
