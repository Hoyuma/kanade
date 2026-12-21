"""Only run against a disposable local server and Edge's synthetic audio source."""
import os
import struct
import wave
from playwright.sync_api import sync_playwright
from test_k01 import URL


def interrupted_take(browser, width, height, label):
    """Inject two known PCM blocks and a processorerror on a real worklet node."""
    p = browser.new_page(viewport=dict(width=width, height=height), has_touch=True)
    p.set_default_timeout(15000)
    p.add_init_script("""{
      const get=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia=async options=>{
        const stream=await get(options);
        window.track=stream.getAudioTracks()[0];
        return stream;
      };
      window.AudioWorkletNode=class extends AudioWorkletNode {
        constructor(...args){
          super(...args);
          this.port.close(); // exclude the virtual microphone's nondeterministic input
          window.mic=this;
        }
      };
    }""")
    p.goto(URL)
    p.locator(".hit").first.wait_for()
    p.locator('[data-do="workspace:practice"]:visible').first.tap()
    p.locator('[data-do="study:0"]:visible').first.tap()
    p.tap('[data-study="2"]')
    p.tap("#recordTake")
    panel=p.locator(".record-bar")
    panel.locator("strong").filter(has_text="録音中").wait_for()
    rate,block_size=p.evaluate("""short=>{
      const rate=mic.context.sampleRate;
      const size=short?128:rate/2;
      for(const v of [123,-456]){
        mic.port.dispatchEvent(new MessageEvent('message',{data:new Int16Array(size).fill(v)}));
      }
      if(short)document.querySelector('.record-bar button').click();
      mic.dispatchEvent(new Event('processorerror'));
      mic.port.dispatchEvent(new MessageEvent('message',{data:null}));
      return [rate,size];
    }""",label.startswith("TAB"))
    panel.get_by_text("閉じる", exact=True).wait_for()
    assert p.evaluate("track.readyState==='ended' && mic.context.state==='closed'")
    assert panel.get_by_text("WAV を保存", exact=True).is_visible(), panel.inner_text()
    assert panel.evaluate("el=>el.scrollWidth<=el.clientWidth+1")
    if label=="SP" and os.getenv("KANADE_RECOVERY_SCREEN"):
        p.screenshot(path="docs/design/K09-interrupted.png")
    with p.expect_download() as info:
        panel.get_by_text("WAV を保存", exact=True).tap()
    with wave.open(str(info.value.path()),"rb") as audio:
        assert (audio.getnchannels(),audio.getsampwidth(),audio.getframerate())==(1,2,rate)
        assert audio.getnframes()==2*block_size
        assert audio.readframes(rate)==b"".join(struct.pack("<h",v)*block_size for v in (123,-456))
    panel.get_by_text("閉じる", exact=True).tap()
    p.locator('[data-do="study:0"]:visible').first.tap()
    p.tap('[data-study="2"]')
    assert "まだ録音がありません" in p.inner_text(".take-pair")
    p.tap("#recordTake")
    panel.locator("strong").filter(has_text="録音中").wait_for()
    p.evaluate("mic.dispatchEvent(new Event('processorerror'))")
    assert not panel.get_by_text("WAV を保存", exact=True).count()
    panel.get_by_text("閉じる", exact=True).tap()
    p.locator('[data-do="study:0"]:visible').first.tap()
    p.tap('[data-study="2"]')
    p.evaluate("()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('denied','NotAllowedError')}}")
    p.tap("#recordTake")
    panel.locator("strong").filter(has_text="開始できません").wait_for()
    assert not panel.get_by_text("WAV を保存", exact=True).count()
    panel.get_by_text("閉じる", exact=True).tap()
    p.close()
    print(label,"processorerror, track release, exact WAV recovery and permission denial OK")


def exercise(browser, width, height, label):
    p = browser.new_page(viewport=dict(width=width, height=height), has_touch=True)
    p.set_default_timeout(10000)
    errors = []
    requests = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: requests.append(r.url))
    p.goto(URL)
    p.locator(".hit").first.wait_for()

    def tap(op):
        p.locator(f'[data-do="{op}"]:visible').first.tap()

    def study(k):
        tap("study:0")
        if k:
            p.tap(f'[data-study="{k}"]')

    def capture(suffix=""):
        assert p.locator("#modal").evaluate("d=>d.scrollWidth<=d.clientWidth+1")
        if os.getenv("KANADE_READER_SCREENS"):
            p.locator("#notice").wait_for(state="hidden")
            p.wait_for_timeout(300)
            p.screenshot(path="docs/design/K09-"+label+suffix+".png")

    tap("workspace:practice")
    tap("view:edit")
    tap("select:1:1")
    study(0)
    assert "第 2 小節" in p.inner_text("#study")
    p.select_option("#rootPitch","0")
    assert "実音" in p.inner_text(".study-facts")
    p.select_option("#instrument","tb")
    assert "倍音" in p.inner_text("#study")
    p.select_option("#instrument","vn")
    capture("-note" if label=="PC" else "")
    p.tap('[data-stamp="2"]')
    tap("undo")
    tap("redo")
    study(1)
    p.route("**/vault/practice", lambda route: route.fulfill(status=503, body=""))
    p.tap("#retryBar")
    p.locator(".heat1").wait_for()
    p.locator("#journalStatus").filter(has_text="PC 保存待ち 1 件").wait_for()
    p.unroute("**/vault/practice")
    p.tap("#pcJournal")
    p.locator("#studyMsg").filter(has_text="補完しました").wait_for()
    p.locator("#journalStatus").filter(has_text="待ちなし").wait_for()
    p.tap("#playedBar")
    p.locator("[data-log]").nth(1).wait_for()
    p.tap('[data-map="1"]')
    assert "弾き直し 1 回" in p.inner_text("#study")
    if label=="PC":
        capture()
    p.tap('[data-log="0"]')
    tap("play")
    p.locator(".play").filter(has_text="停止").wait_for()
    p.wait_for_timeout(700)
    tap("play")
    p.wait_for_function("""async()=>{
      const {openLibrary}=await import('/storage.mjs');
      const {journal}=await import('/journal-store.mjs');
      const db=await openLibrary();
      try{return (await journal(db,JSON.parse(localStorage.getItem('kanade-position')).id)).some(e=>e.kind==='stop')}
      finally{db.close()}
    }""")
    study(1)
    assert "途中停止 1 回" in p.inner_text("#study"),p.inner_text("#study")
    p.tap("#pcJournal")
    p.locator("#studyMsg").filter(has_text="補完しました").wait_for()
    tap("close")
    if not p.locator('[data-do="bars"]:visible').count():
        tap("more")
    tap("bars")
    tap("insert")
    p.reload()
    p.locator(".hit").first.wait_for()
    tap("workspace:practice")
    study(1)
    assert "2 回" in p.inner_text('[data-map="2"]')
    p.tap('[data-log="0"]')
    study(0)
    assert "第 3 小節" in p.inner_text("#study")
    tap("close")
    if label in ("PC","SP"):
        tap("pick")
        tap("pickBar:2")
        tap("pickBar:3")
        study(2)
        p.tap("#recordTake")
        p.locator(".record-bar strong").filter(has_text="録音中").wait_for()
        p.locator(".record-bar").get_by_text("取消").tap()
        study(2)
        assert not p.locator("audio").count()
        # Abort the file transaction once. No journal entry should survive.
        p.evaluate("""()=>{
          const orig=IDBObjectStore.prototype.add;
          IDBObjectStore.prototype.add=function(value,key){
            const result=orig.call(this,value,key);
            if(key?.[0]==='take'){
              IDBObjectStore.prototype.add=orig;
              result.onsuccess=()=>this.transaction.abort();
            }
            return result;
          };
        }""")
        p.tap("#recordTake")
        p.locator(".record-bar strong").filter(has_text="録音中").wait_for()
        p.wait_for_timeout(350)
        p.locator(".record-bar button").first.tap()
        with p.expect_download() as info:
            p.locator(".record-bar").get_by_text("WAV を保存").tap()
        assert info.value.path().read_bytes().startswith(b"RIFF")
        p.locator(".record-bar").get_by_text("閉じる", exact=True).tap()
        for k in range(2):
            study(2)
            assert p.locator("audio").count()<=k
            p.tap("#recordTake")
            p.locator(".record-bar strong").filter(has_text="録音中").wait_for()
            p.wait_for_timeout(1250)
            p.locator(".record-bar button").first.tap()
            p.locator("audio").nth(k).wait_for()
            assert p.locator("audio").count()==k+1
            p.wait_for_function("()=>Array.from(document.querySelectorAll('audio')).every(x=>x.readyState>=2)")
            if k:
                capture("-takes")
                p.locator("audio").first.evaluate("x=>x.play()")
                p.locator("audio").last.evaluate("x=>x.play()")
                p.wait_for_function("()=>document.querySelector('audio').paused")
            tap("close")
        p.reload()
        p.locator(".hit").first.wait_for()
        tap("workspace:practice")
        study(1)
        p.tap("#pcJournal")
        p.locator("#studyMsg").filter(has_text="補完しました").wait_for()
        p.tap('[data-study="2"]')
        p.locator("audio").nth(1).wait_for()
        with p.expect_download() as info:
            p.get_by_text("WAV を保存", exact=True).first.tap()
        assert info.value.path().read_bytes().startswith(b"RIFF")
        tap("close")
        # Simulate losing the device copy. PC archive must be sufficient.
        p.evaluate("""async()=>{
          const {openLibrary,io}=await import('/storage.mjs');
          const db=await openLibrary();
          await io(db,(s,f,t)=>{
             f.delete(IDBKeyRange.bound(['take'],['take',[]]));
             t.delete(IDBKeyRange.bound(['journal'],['journal',[]]));
          });
          db.close();
        }""")
        p.reload()
        p.locator(".hit").first.wait_for()
        tap("workspace:practice")
        study(1)
        p.tap("#pcJournal")
        p.locator("#studyMsg").filter(has_text="補完しました").wait_for()
        p.context.set_offline(True)
        p.tap('[data-study="2"]')
        p.locator("audio").nth(1).wait_for()
        tap("close")
    assert not errors, errors
    assert all(r.startswith((URL,"blob:","data:")) and "/api/" not in r for r in requests)
    print(label,"pitch, stamp, history, map, insertion, restore OK")
    p.close()


if __name__=="__main__":
    assert os.getenv("KANADE_TEST_PORT") and int(os.environ["KANADE_TEST_PORT"]) not in (5178,5179)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge", headless=True, args=[
            "--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"])
        for size in [(1440,900,"PC"),(390,844,"SP"),(820,1180,"TAB-V"),(1180,820,"TAB-H")]:
            interrupted_take(browser,*size)
            exercise(browser,*size)
        browser.close()
