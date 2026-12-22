"""T09/T13. Exercise explicit manual repair without changing the OMR result."""
import functools
import http.server
import threading

from playwright.sync_api import sync_playwright, expect
from verify_notation_matrix import ROOT, Static, attr, line, note, score

SETUP = """async xml=>{
 const {openRecognition}=await import('/recognition-ui.mjs');
 const {openLibrary}=await import('/storage.mjs');
 const {createScore,record,readRecord}=await import('/document.mjs');
 const {indexMusic,projectVoices}=await import('/exchange.mjs');
 const db=await openLibrary();
 const modal=document.getElementById('modal');
 if(modal.open)modal.close();
 modal.replaceChildren();
 const panel=document.createElement('div');
 modal.append(panel);modal.showModal();
 const preview={coverage:{global:[],local:new Map(),summary:'合成した読取結果'},navigated:()=>false,position:()=>1};
 const result={xml,boxes:{}};
 await openRecognition(panel,{result,db,preview,song:'s',spec:{id:'j'},attempt:1,source:false,
  transfer:async(op,data)=>{
    const {digest}=await import('/document.mjs');
    if(op==='draftput'){
      const rev=await digest(new Blob([JSON.stringify(data.draft)]));
      window.sent={rev,draft:structuredClone(data.draft)};
      return {rev};
    }
    if(op==='draftlist')return [{rev:window.sent.rev}];
    if(op==='draftget'&&data.rev===window.sent.rev)return structuredClone(window.sent);
    throw Error('unexpected transfer');
  },
  commit:async(music,alive)=>{
    if(!(await alive())||xml!==result.xml)throw Error('lost source');
    const c=createScore({...music,title:'Gap',genre:'',concert:'',part:'Study',bass:false});
    const saved=record(c),s=readRecord(saved),back=projectVoices(indexMusic(saved.musicxml)).music;
    const {xml:exportScore,matchesXml}=await import('/score.mjs');
    const old=exportScore(c,false,false,false,true,true,false);
    if(saved.musicxml.split('<arpeggiate/>').length!==4||old.split('<arpeggiate/>').length!==2||
       !matchesXml(c,old,3)||matchesXml(c,saved.musicxml.replace('<arpeggiate/>',''),3))throw Error('chord arpeggio mismatch');
    window.restored=[s.bars[1].map(n=>[n.p,n.d,n.manual]),back.bars[1][0].head,
      back.bars[2][0].chord.map(t=>t.p),back.bars[2][0].arpeggio,back.bars[3][0].a,
      ...['delivery','harmony','figures','lyric'].map(k=>back.bars[3][0][k])];
  }});
}"""


def exercise(browser, url, width, height):
    touch = width < 1400
    page = browser.new_page(viewport={'width':width,'height':height},has_touch=touch,service_workers='block')
    page.set_default_timeout(6000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('dialog', lambda dialog: dialog.accept())
    page.route('**/*',lambda r: r.continue_() if r.request.url.startswith(url+'/') else r.abort())
    raw = score('Repair',[attr()+line('C4 E4 G4 F4'),note('G4')+note('B4',96),
                           note('F4',96),line('A4 B4 C5 E5')])

    def open_panel():
        page.goto(url+'/score.mjs')
        page.set_content('<html lang="ja"><head><meta name="viewport" content="width=device-width, initial-scale=1">'
                         '<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/workspace.css">'
                         '</head><body><dialog id="modal"></dialog></body></html>')
        page.evaluate(SETUP,raw)

    def action(op):
        target = page.locator('[data-repair="'+op+'"]')
        if op.startswith(('stack','cross','arpeggio','alter:0.5')):
            page.locator('.repair-panel summary').first.click()
        if touch:
            target.tap()
        else:
            target.press('Enter')
        if not op.startswith('pick') and op!='apply':
            expect(page.locator('.repair-message')).to_contain_text('保存しました')
            page.locator('.repair-message').evaluate("e=>e.textContent=''")

    open_panel()
    if not touch:
        guarded = page.evaluate("""async xml=>{
          const {recognitionDraft,adjust,inspect,shareChanges}=await import('/recognition-draft.mjs');
          const d=recognitionDraft(xml);
          function reject(op){
            const before=JSON.stringify(d.state);
            try{op()}catch{return before===JSON.stringify(d.state)}
            return false;
          }
          const extra=['<notations><ornaments><delayed-turn/></ornaments></notations>',
            '<lyric><text>la</text></lyric>', '<notations><technical><fingering>3</fingering></technical></notations>'];
          const cases=extra.map(tag=>!recognitionDraft(xml.replace(/(<measure number="2"><note>)/,'$1'+tag)).fragments[1]);
          const inserted=new DOMParser().parseFromString(xml,'application/xml');
          const first=inserted.querySelector('measure[number="2"] note'),copy=first.cloneNode(true);
          copy.prepend(inserted.createElement('chord'));
          copy.querySelector('duration').textContent='96';first.after(copy);
          cases.push(!recognitionDraft(new XMLSerializer().serializeToString(inserted)).fragments[1]);
          adjust(d,1,0,'place',1);adjust(d,1,0,'approveGap');
          cases.push(!inspect(d).issues.has(1));
          adjust(d,1,0,'stack',1);
          cases.push(reject(()=>adjust(d,1,0,'step',1)),inspect(d).issues.has(1));
          d.state.changes[1][1].art='fermata';
          cases.push(reject(()=>adjust(d,1,0,'length',4)));
          adjust(d,1,0,'restore');
          cases.push(inspect(d).issues.has(1));
          d.music.bars[0][1].inline={fifths:1};
          d.music.bars[0][2].p=30;
          adjust(d,0,2,'stack',1);
          cases.push(d.state.changes[0][2].chord[0].a===1);
          const moving=recognitionDraft(xml),changes=[[0,1,'lyric','old'],[0,0,'length',1],[0,2,'lyric','new']];
          for(const change of changes)adjust(moving,...change);
          const revised=shareChanges(moving,changes);
          cases.push(!JSON.stringify(revised).includes('old'),revised.at(-1)[1]===2,revised.at(-1)[3]==='new');
          changes.push([0,2,'lyric','']);adjust(moving,...changes.at(-1));
          const cleared=shareChanges(moving,changes);
          cases.push(cleared.at(-1)[3]==='',!JSON.stringify(cleared).includes('old'),!JSON.stringify(cleared).includes('new'));
          changes.push([0,4,'silence',0]);adjust(moving,...changes.at(-1));
          cases.push(JSON.stringify(shareChanges(moving,changes))==='[[0,0,"silence",0]]');
          return cases;
        }""",raw)
        assert guarded and all(guarded),guarded
    apply = page.locator('[data-repair="apply"]')
    expect(apply).to_be_disabled()
    page.select_option('[name=gap]','1')
    action('place')
    action('length:4')
    action('cross')
    action('approveGap')
    action('pick:2')
    action('place')
    for _ in range(5):
        action('step:-1')
    action('stack:2')
    action('stack:4')
    action('arpeggio')
    assert '≀' in page.locator('.repair-notes').text_content()
    expect(apply).to_be_disabled()
    action('approveGap')
    expect(apply).to_be_enabled()
    action('undo')
    expect(apply).to_be_disabled()
    action('redo')
    action('pick:3')
    action('alter:0.5')
    assert 'undefined' not in page.locator('.repair-notes').inner_html()
    for op,text in [('hammer',None),('harmony','C/E'),('figures','6 4'),('lyric','previous'),('lyric','la')]:
        page.locator('.repair-panel summary').last.click()
        if text:
            page.locator(f'.repair-panel [name="{op}"]').fill(text)
        action(op)
    page.locator('.repair-transfer summary').click()
    action('share')
    assert 'previous' not in str(page.evaluate("window.sent.draft"))
    action('undo')
    page.locator('[data-repair="list"]').click()
    page.locator('[data-repair="load:0"]').click()
    expect(page.locator('.repair-message')).to_contain_text('読み込みました')
    expect(page.locator('[name=lyric]')).to_have_value('la')
    page.locator('[data-repair="local"]').click()
    page.locator('.repair-revisions button').filter(has_text='退避版').first.click()
    expect(page.locator('[name=lyric]')).to_have_value('previous')
    action('redo')
    open_panel()
    expect(apply).to_be_enabled()
    action('apply')
    page.wait_for_function("window.restored||document.querySelector('.repair-message').textContent")
    assert not page.locator('.repair-message').inner_text(), page.locator('.repair-message').inner_text()
    restored = page.evaluate('window.restored')
    assert restored==[[[32,4,True],[34,4,True]],'cross',[30,32],True,.5,'hammer','C/E','6 4','la'], restored
    assert not errors, errors
    page.context.close()
    print(width, 'gap position, chord, arpeggio, quarter tone, undo, reload and XML OK')


if __name__=='__main__':
    serve = functools.partial(Static,directory=str(ROOT/'app'))
    with http.server.ThreadingHTTPServer(('127.0.0.1',0),serve) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(channel='msedge',headless=True)
                for size in [(1440,940),(1180,820),(820,1180),(390,844),(320,640)]:
                    exercise(browser,f'http://127.0.0.1:{server.server_port}',*size)
                browser.close()
        finally:
            server.shutdown()
