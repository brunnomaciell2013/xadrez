from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':1280,'height':860})
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file:///home/claude/xadrez/index.html'); pg.wait_for_timeout(600)
    pg.click('#home-color button[data-v="b"]'); pg.click('#home-level input[value="avancado"]')
    pg.click('.chip[data-v="5+3"]'); pg.click('#btn-start')
    pg.wait_for_timeout(4000)
    print(pg.evaluate("window.__app.G.moves.map(m=>m.san)"), pg.inner_text('#me-clock'), pg.inner_text('#opp-clock'))
    # promoção: injeta posição de teste
    pg.evaluate("""(()=>{const G=window.__app.G;G.game.load('8/8/8/8/8/6k1/p7/7K b - - 0 1');G.moves=[];G.startFen=G.game.fen();})()""")
    pg.click('#btn-flip'); pg.click('#btn-flip')
    pg.click('#board .sq[data-sq="48"]'); pg.wait_for_timeout(100); pg.click('#board .sq[data-sq="56"]'); pg.wait_for_timeout(300)
    print('promo aberto', pg.locator('#promo.open').count())
    pg.screenshot(path='shots/promo.png')
    pg.click('#promo button[data-p="n"]'); pg.wait_for_timeout(300)
    print(pg.evaluate("window.__app.G.moves.map(m=>m.san)"))
    b.close()
print(errs or 'sem erros')
