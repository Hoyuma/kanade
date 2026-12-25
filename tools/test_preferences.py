"""Settings navigation against a disposable server. Synthetic scores only."""
import os
from playwright.sync_api import sync_playwright
from test_k01 import URL
from test_k04 import synthetic_pdf


def exercise(browser,w,h):
    ctx=browser.new_context(viewport=dict(width=w,height=h),has_touch=True)
    page=ctx.new_page()
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.set_default_timeout(6500)
    page.goto(URL)
    page.locator(".hit").first.wait_for()

    def tap(key):
        root=page.locator('#modal[open]')
        (root if root.count() else page).locator('[data-do="'+key+'"]:visible').first.tap()

    def snap(label):
        assert page.locator('#modal').evaluate("el=>el.scrollWidth<=el.clientWidth+1")
        if os.environ.get("KANADE_PREF_SCREENS"):
            page.screenshot(path=f"{label}{w}.png")

    tap('workspace:correct')
    page.locator('[data-do="more"]:visible').first.tap()
    assert not page.locator('#modal [data-do="sync"]').count()
    snap('song')
    tap('marks:current')
    page.locator('[data-do="marks"]').filter(has_text='全曲の書き込み').wait_for()
    tap('back')
    tap('preferences')
    page.locator('.why summary').first.tap()
    assert page.locator('.why[open] p').is_visible()
    snap('prefs')
    tap('pref:1')
    assert page.locator('#modal [data-do="storage"]').is_visible()
    tap('pref:2')
    assert page.locator('.update-tools').is_visible()
    tap('close')
    tap('library')
    tap('recent')
    assert not page.locator('.drawer .update-tools').count()
    tap('library')
    assert not page.locator('.album [data-do^="sync"],.album [data-do="cloud"]').count()
    assert page.locator('[data-do="cloud"]').count() == 1
    assert page.locator('.album [data-do^="organize:"]').count() == 3
    tap('import')
    with page.expect_file_chooser() as fc:
        tap('pdf')
    fc.value.set_files(dict(name="Study.pdf",mimeType="application/pdf",buffer=synthetic_pdf('Study')))
    page.locator('.original[width]').first.wait_for()
    tap('preferences')
    tap('syncList')
    page.locator('.sync-row').first.wait_for()
    snap('sync-list')
    page.locator('.sync-row.current [data-do^="sync:"]').tap()
    page.locator('#send0').wait_for()
    assert page.locator('#editSync').is_visible()
    page.locator('.pref-row .why summary').last.tap()
    snap('sync')
    assert page.locator('#syncSong option').count()>1
    page.select_option('#syncSong',index=1)
    page.locator('#send0').wait_for(state='detached')
    page.select_option('#syncSong',index=0)
    page.locator('#send0').wait_for()
    assert page.locator('#send0').inner_text()=='クラウド同期を許可して送る'
    tap('close')
    # Six crops of varying widths including the old engraving floor and cap.
    assert page.evaluate('''async()=>{
      const {board}=await import('/ui.mjs');
      const {createScore}=await import('/document.mjs');
      const {study}=await import('/score.mjs');
      const {region}=await import('/alignment.mjs');
      const c=createScore({title:'Study',genre:'Test',part:'Vn',concert:'Test',bars:study(false,true,8),bass:false});
      c.file={};
      const widths=[.03,.08,.12,.18,.23,.35,.06,.12];
      c.measures.forEach((m,i)=>m.regions=[{...region({page:1,x:0,y:.2,w:widths[i],h:.07,staffSpace:.005}),pageRatio:.75}]);
      for(const view of ['source','overlay','both']){
        const u={layout:'reflow',workspace:'correct',cols:6,rows:2,margin:0,zoom:1,visible:true};
        const r=board(c,u,0,0,0,view,true),host=document.createElement('div');
        host.className='studio';host.innerHTML=r.html;
        document.body.append(host);
        try{
          const units=r.list.map(({g})=>g.w);
          if(new Set(units).size!==1)return false;
          const cuts=[...host.querySelectorAll('.slices canvas')];
          if(cuts.length!==8)return false;
          for(const [i,el] of cuts.entries()){
            const box=el.getBoundingClientRect(),expected=widths[i]*.75/.07;
            if(Math.abs(box.width/box.height/expected-1)>.01)return false;
          }
        }finally{host.remove()}
      }
      // One measure spans two equally wide regions. Its second staff has
      // twice the spacing. A stored u=.6 lies 20% into that second crop.
      const {locate}=await import('/system.mjs');
      const {pos}=await import('/ink.mjs');
      const {onPage,rowPoint}=await import('/alignment.mjs');
      const m=c.measures[0];
      m.events[2].u=.6;
      m.regions=[region({page:1,x:.1,y:.1,w:.4,h:.14,staffSpace:.01}),
                 region({page:2,x:.3,y:.2,w:.4,h:.28,staffSpace:.02},'manual',1)];
      m.regions.forEach(r=>r.pageRatio=.75);
      const opts={layout:'reflow',workspace:'correct',cols:2,rows:1,margin:0,zoom:1,visible:true};
      for(const view of ['source','overlay','both']){
        const r=board(c,opts,0,2,0,view,true);
        for(const {g} of r.list){
          const bar=g.bars[0],expected=bar.left+bar.width*11/15;
          const note=g.notes.find(n=>n.i===0&&n.j===2);
          const hit=locate(g,expected,g.line-20);
          const point=rowPoint(hit),page=onPage(m.regions,point);
          if(Math.abs(note.x-expected)>1e-7||Math.abs(pos(g,hit)[0]-expected)>1e-7||
             Math.abs(pos(g,{measureId:m.id,u:.6,v:2})[0]-expected)>1e-7||
             Math.abs(point.u-.6)>1e-7||page.page!==2||Math.abs(page.x-.38)>1e-7)return false;
        }
      }
      return true;
    }''')
    assert not errors,errors
    ctx.close()
    print(w,'settings, help and per-song sync selection OK')


if __name__=='__main__':
    assert os.getenv('KANADE_TEST_PORT') and os.environ['KANADE_TEST_PORT']!='5178'
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',headless=True)
        for w,h in [(390,844),(820,1180),(1180,820),(1440,900)]:
            exercise(browser,w,h)
        browser.close()
