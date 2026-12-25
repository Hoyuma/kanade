"""画面テストで共通に使う、音楽棚からの入り方。"""


def compose_shelf(page):
    page.wait_for_selector('#top [data-do]', state='attached')
    page.evaluate("()=>{const q=s=>document.querySelector(s);if(!q('#top [data-do=\"shelf:compose\"]'))q('#top [data-do=library]').click()}")
    page.wait_for_selector('#top [data-do="shelf:compose"]', state='attached'); page.evaluate("()=>document.querySelector('#top [data-do=\"shelf:compose\"]').click()")


def open_piece(page, piece, mode='compose'):
    compose_shelf(page); page.wait_for_selector(f'[data-do="piece:{piece}"]'); page.evaluate("id=>document.querySelector('[data-do=\"piece:'+id+'\"]').click()", piece)
    page.wait_for_selector('#compose .cbody')
    if mode == 'compose': page.evaluate("()=>document.querySelector('#compose [data-c=\"mode:compose\"]').click()")


def new_piece(page):
    compose_shelf(page); page.wait_for_selector('[data-do=newPiece]'); page.evaluate("()=>document.querySelector('[data-do=newPiece]').click()"); page.wait_for_selector('#compose .home')
