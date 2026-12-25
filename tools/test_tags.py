"""タグ。棚の帯、絞り込みの欄、1曲・まとめて付ける、整理、前のフォルダの引き継ぎ、2台での共有。合成の譜面だけを使う。
npm run build の後、一時の保管庫で動かしたサーバーに対して python tools/test_tags.py。クラウドは、このファイルの中の代役。"""
import json, os
from playwright.sync_api import sync_playwright, expect
from test_k01 import URL

SHOTS = os.environ.get('KANADE_SHOTS')


class Cloud:
    """新しい方を採る、だけの代役。本物の受け渡しは tests/tags.mjs で確かめる。"""
    def __init__(self): self.rows, self.seq, self.down = {}, 0, False

    def __call__(self, route):
        path = route.request.url.split('/api/')[1]
        if path == 'config': return route.fulfill(json=dict(apiKey='synthetic'))
        if path != 'tags' or self.down: return route.fulfill(status=404 if path != 'tags' else 503)
        x = json.loads(route.request.post_data)
        for k, v, at, by in x['facts']:
            old = self.rows.get(k)
            if not old or (at, by) > (old[1], old[2]): self.seq += 1; self.rows[k] = [v, at, by, self.seq]
        new = sorted(((r[3], [k, *r[:3]]) for k, r in self.rows.items() if r[3] > x['since']), key=lambda r: r[0])
        route.fulfill(json=dict(rows=[r for _, r in new], now=[[f[0], *self.rows[f[0]][:3]] for f in x['facts']], seq=self.seq, more=False))


def device(browser, cloud, w, h, folders=None):
    ctx = browser.new_context(viewport=dict(width=w, height=h), has_touch=w < 800); page = ctx.new_page(); page.set_default_timeout(7000); page.errors = []; page.on('pageerror', lambda e: page.errors.append(str(e)))
    page.route('**/api/**', cloud); page.route('https://identitytoolkit.googleapis.com/**', lambda r: r.fulfill(json=dict(idToken='synthetic', refreshToken='synthetic', expiresIn='3600'), headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type'}))
    page.goto(URL); page.locator('.hit').first.wait_for()
    if folders is not None:   # 前の版で使っていた端末。フォルダだけがあり、タグはまだない
        page.evaluate("async f=>{const {openLibrary,io}=await import('/storage.mjs'),db=await openLibrary(),l=await io(db,s=>s.getAll()),of={};for(const x of l)if(f[x.title])of[x.id]=f[x.title];await io(db,(s,a,t)=>{t.delete(['tags']);t.put({names:[...new Set(Object.values(f)),'空'],of},['folders'])});db.close()}", folders); page.reload(); page.locator('.hit').first.wait_for()
    page.locator('[data-do="library"]:visible').first.click(); page.locator('[data-do="shelf:score"]:visible').first.click(); page.locator('.album').first.wait_for(); return page


def tools(page):
    # 欄を閉じると、次の瞬間に棚が描き直される
    tag = lambda op, name=None: (press(op, name), page.wait_for_timeout(120 if op == 'shut' else 0))
    press = lambda op, name=None: page.locator(('.tagsheet[open] ' if page.locator('.tagsheet[open]').count() else '') + f'[data-tag="{op}"]' + (f'[data-name="{name}"]' if name else '') + ':visible').first.click()
    return tag, lambda: page.locator('.album:visible b').all_inner_texts(), lambda t: page.locator('.album', has_text=t)


def exercise(browser, w, h):
    cloud = Cloud(); page = device(browser, cloud, w, h, {'木漏れ日のエチュード': '演奏会', '弦のエチュード': '演奏会', '低音のエチュード': '練習用'}); tag, seen, card = tools(page); shot = lambda n: SHOTS and page.screenshot(path=f'{SHOTS}/tags-{w}-{n}.png')
    fits = lambda: page.evaluate("()=>{const b=document.querySelector('.tagbar');return b.scrollWidth<=b.clientWidth&&document.documentElement.scrollWidth<=innerWidth}")
    # 前のフォルダは、そのまま同じ名前のタグになる。控えも消さない
    assert '演奏会' in card('木漏れ日').inner_text() and '練習用' in card('低音').inner_text(); shot('shelf'); assert fits(); assert page.evaluate("async()=>{const {openLibrary,io}=await import('/storage.mjs'),db=await openLibrary(),f=await io(db,(s,a,t)=>t.get(['folders']));db.close();return f.names.includes('空')}")
    tag('toggle', '演奏会'); assert len(seen()) == 2; tag('toggle', '演奏会'); assert len(seen()) == 3
    # 1曲に、いくつでも。無い名前は、その場で作る
    card('木漏れ日').locator('[data-tag=song]').click(); expect(page.locator('.tagsheet h2')).to_contain_text('木漏れ日'); tag('mark', '練習用'); page.fill('#tagWord', '来週まで'); shot('make'); page.keyboard.press('Enter'); assert page.locator('.tagon .tagchip').count() == 3; shot('song'); tag('shut'); assert '来週まで' in card('木漏れ日').locator('.tagline').get_attribute('data-words')
    # よみで探せる（変換の前のかなを控える）
    card('弦の').locator('[data-tag=song]').click(); page.locator('#tagWord').focus()
    page.evaluate("()=>{const e=document.querySelector('#tagWord'),c=(t,d)=>e.dispatchEvent(new CompositionEvent(t,{bubbles:true,data:d}));c('compositionstart','');for(const d of ['ほ','ほん','ほんば','ほんばん','本番'])c('compositionupdate',d);e.value='本番';e.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));c('compositionend','本番')}"); page.keyboard.press('Enter'); assert page.locator('.tagon [data-name="本番"]').count(); page.fill('#tagWord', 'ほんば'); assert page.locator('.tagcloud .tagchip').count() == 1; tag('shut')
    # 絞り込み。2つで両方を持つ曲、もう一度で「除く」。0曲になるタグは隠す
    tag('filter'); tag('mark', '演奏会'); tag('mark', '本番'); assert page.locator('.tagsheet footer .prime').inner_text() == '1 曲を見る'; assert '0' in page.locator('.tagcloud .zero[data-name="来週まで"]').inner_text() and '隠しています' in page.locator('.tagbody').inner_text(); shot('filter'); tag('mark', '本番'); tag('shut'); assert seen() == ['木漏れ日のエチュード'] and fits(); shot('not')
    tag('clear'); tag('filter'); tag('link', 'on'); tag('shut'); assert not seen(); tag('clear'); assert len(seen()) == 3; page.fill('#filterText', 'ほんばん'); assert seen() == ['弦のエチュード']; page.fill('#filterText', '')
    # まとめて。選んでいる間は、押しても曲を開かない
    tag('pick'); card('木漏れ日').locator('.cover').click(); card('低音').locator('[data-do^="open:"]').click(); assert page.locator('.album.picked').count() == 2; shot('pick'); tag('bulk'); page.fill('#tagWord', 'まとめ'); tag('make'); tag('shut'); assert page.locator('.album', has_text='まとめ').count() == 2 or sum('まとめ' in (x or '') for x in page.locator('.tagline').evaluate_all('l=>l.map(e=>e.dataset.words)')) == 2; tag('pick'); assert not page.locator('.pickbar').count()
    # 整理。固定、名前の変更（まとまる）、なくす。戻ると元の欄
    tag('filter'); tag('manage'); tag('pin', '練習用'); tag('rename', '来週まで'); page.fill('#tagNew', '練習用'); page.keyboard.press('Enter'); assert not page.locator('.tagrow', has_text='来週まで').count() and page.locator('.tagrow', has_text='練習用').count() == 1; tag('drop', 'まとめ'); assert '本当に' in page.locator('[data-tag=drop][data-name="まとめ"]').inner_text(); tag('drop', 'まとめ'); shot('manage'); tag('shut'); expect(page.locator('.tagsheet h2')).to_have_text('絞り込み'); tag('shut'); assert len(seen()) == 3 and page.locator('.tagbar .pin').first.inner_text().startswith('練習用')
    # 整理・削除の窓からも付けられ、閉じると印が変わる
    card('低音').locator('[data-do^="organize:"]').click(); page.locator('#modal [data-tag=song]').click(); page.fill('#tagWord', '窓から'); page.keyboard.press('Enter'); tag('shut'); assert '窓から' in page.locator('#modal .tagpick').inner_text(); page.locator('#modal [data-do=close]').click()
    # 開き直しても残る
    page.reload(); page.locator('.album').first.wait_for(); assert '窓から' in card('低音').locator('.tagline').get_attribute('data-words')
    # 2台目。同じ曲を持ち、つながらない間に付けたタグも、つながれば両方にそろう
    ids = page.evaluate("async()=>{const {openLibrary,io}=await import('/storage.mjs'),db=await openLibrary(),l=await io(db,s=>s.getAll());db.close();return Object.fromEntries(l.map(x=>[x.title,x.id]))}")
    def login(p):
        p.evaluate("async()=>{const s=await import('/sync.mjs');await s.login('fixture@example.invalid','synthetic')}")
    sync = lambda p: p.evaluate("async()=>(await import('/tags.mjs')).syncTags()"); words = lambda p: p.evaluate("async ids=>{const {book}=await import('/tags.mjs');return Object.fromEntries(Object.entries(ids).map(([t,i])=>[t,book.of(i).sort()]))}", ids)
    login(page); sync(page); other = device(browser, cloud, 390, 800); login(other); sync(other); assert words(other) == words(page) and len(words(page)['低音のエチュード']) == 2, (words(other), words(page))
    cloud.down = True; put = "async ([i,n])=>{const m=await import('/tags.mjs');m.book.make(n);m.book.add(i,n);await m.changed()}"; page.evaluate(put, [ids['弦のエチュード'], 'PCから']); other.evaluate(put, [ids['弦のエチュード'], 'スマホから']); sync(page); sync(other); cloud.down = False
    for p in (page, other, page): sync(p)
    assert words(page) == words(other) and {'PCから', 'スマホから', '本番'} <= set(words(page)['弦のエチュード']), words(page); expect(card('弦の').locator('.tagline')).to_have_attribute('data-words', __import__('re').compile('スマホから'))
    # 120個でも帯は1行
    page.evaluate("async id=>{const m=await import('/tags.mjs');for(let i=0;i<120;i++){const n=m.book.make('札'+i);if(i%3)m.book.add(id,n)}await m.changed()}", ids['低音のエチュード']); page.locator('[data-do="shelf:compose"]:visible').first.click(); page.locator('[data-do="shelf:score"]:visible').first.click(); page.locator('.album').first.wait_for(); assert fits() and page.locator('.tagbar').bounding_box()['height'] < 50; shot('many'); tag('filter'); shot('many-sheet'); small = page.evaluate("()=>[...document.querySelectorAll('.tagsheet button,.tagbar button,.tagline button')].filter(e=>e.offsetWidth&&e.offsetHeight<38).map(e=>e.textContent)"); assert not small, small; tag('shut')
    # 長い名前は、曲数を残して「…」で縮む。枠からも帯からもはみ出さない
    page.evaluate("async id=>{const m=await import('/tags.mjs');for(const t of m.book.names())m.book.drop?.(t);const n=m.book.make('とても長い名前の演奏会のタグを付けてみた時の見え方');m.book.add(id,n);m.book.pin?.(n,true);await m.changed()}", ids['低音のエチュード']); page.locator('[data-do="shelf:compose"]:visible').first.click(); page.locator('[data-do="shelf:score"]:visible').first.click(); page.locator('.album').first.wait_for()
    long = page.evaluate("()=>[...document.querySelectorAll('.tagbar .tagchip')].filter(e=>e.offsetWidth).map(e=>{const r=e.getBoundingClientRect(),b=e.parentElement.getBoundingClientRect(),n=e.querySelector('small');return [e.textContent.slice(0,6),e.scrollWidth<=e.clientWidth,r.right<=b.right+1,!n||n.getBoundingClientRect().right<=r.right-8]})")
    assert any(x[0].startswith('とても') for x in long) and all(all(x[1:]) for x in long), long
    # 長い曲名でも、窓は横に広がらず、ずれない。付いた長いタグ、長い言葉で探したとき、整理でも同じ
    inside = "()=>{const s=document.querySelector('.tagsheet'),b=s.getBoundingClientRect();return [s.scrollWidth<=s.clientWidth&&!s.scrollLeft,...[...s.querySelectorAll('header,h2,header button,input,.tagbody,.tagbody>*')].map(e=>{const r=e.getBoundingClientRect();return r.left>=b.left&&r.right<=b.right+1})]}"
    page.evaluate("id=>{const e=document.createElement('button');e.id='longSong';e.dataset.tag='song';e.dataset.id=id;e.dataset.title='A Very Long Synthetic Title Without Any End（フレックス編成のための長い長い題名）';document.body.append(e);e.click();e.remove()}", ids['低音のエチュード']); page.locator('.tagsheet[open] h2').wait_for(); shot('long')
    for what in ('open', 'search', 'manage'):
        if what == 'search': page.fill('#tagWord', 'まだない、とても長い名前の演奏会のタグを新しく作る')
        if what == 'manage': tag('manage')
        page.locator('.tagsheet button').last.focus(); page.locator('.tagsheet header button').first.focus(); seen = page.evaluate(inside); assert all(seen), (what, seen)
    tag('shut'); tag('shut'); assert not page.locator('.tagsheet[open]').count()
    assert not page.errors + other.errors, page.errors + other.errors; print(w, 'OK')


if __name__ == '__main__':
    import sys
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='msedge')
        for size in ((390, 800), (1280, 860)):
            if not sys.argv[1:] or str(size[0]) in sys.argv[1:]: exercise(b, *size)
        b.close()
