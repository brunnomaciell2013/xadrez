import time, sys, json
from playwright.sync_api import sync_playwright
errs=[]
def sqsel(name): return f'#board .sq[data-sq="{(8-int(name[1]))*8+"abcdefgh".index(name[0])}"]'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':1360,'height':900})
    pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e)))
    pg.on('console', lambda m: errs.append('CONSOLE '+m.type+': '+m.text) if m.type in ('error','warning') else None)
    pg.goto('file:///home/claude/xadrez/index.html')
    pg.wait_for_timeout(1500)
    pg.screenshot(path='shots/home.png')
    # escolhe brancas, iniciante
    pg.click('#home-color button[data-v="w"]')
    pg.click('#home-level input[value="iniciante"]')
    pg.click('#btn-start')
    pg.wait_for_timeout(500)
    def user_turn():
        return pg.evaluate("window.__app.G && !window.__app.G.thinking && window.__app.G.game.turn===window.__app.G.userColor && !window.__app.G.over")
    def wait_turn(t=40):
        for i in range(t*10):
            if user_turn(): return True
            if pg.evaluate("window.__app.G.over"): return False
            pg.wait_for_timeout(100)
        return False
    # lance por clique-clique
    pg.click(sqsel('e2')); pg.wait_for_timeout(150)
    pg.screenshot(path='shots/select.png')
    pg.click(sqsel('e4'))
    wait_turn()
    # lance por arrastar
    a=pg.locator(sqsel('g1')).bounding_box(); c=pg.locator(sqsel('f3')).bounding_box()
    pg.mouse.move(a['x']+a['width']/2,a['y']+a['height']/2); pg.mouse.down(); pg.mouse.move(c['x']+20,c['y']+20,steps=8); pg.mouse.move(c['x']+c['width']/2,c['y']+c['height']/2,steps=4); pg.mouse.up()
    wait_turn()
    print('moves', pg.evaluate("window.__app.G.moves.map(m=>m.san).join(' ')"))
    # dica
    pg.click('#btn-hint'); pg.wait_for_timeout(2500); print('hint:', pg.inner_text('#hint-box')[:120])
    pg.click('#btn-hint'); pg.wait_for_timeout(300)
    # joga lances legais aleatórios do usuário (via API do tabuleiro) até ~14 lances
    for k in range(12):
        if not wait_turn(): break
        mv=pg.evaluate("""(()=>{const G=window.__app.G;const ms=G.game.moves();const caps=ms.filter(m=>m.captured);const m=(caps.length?caps:ms)[Math.floor(Math.random()*(caps.length?caps.length:ms.length))];return [m.from,m.to];})()""")
        pg.click(f'#board .sq[data-sq="{mv[0]}"]'); pg.wait_for_timeout(80)
        if pg.locator('#board .sq.tg-mv, #board .sq.tg-cap').count()==0: print('sem alvos!'); 
        pg.click(f'#board .sq[data-sq="{mv[1]}"]')
        pg.wait_for_timeout(100)
        if pg.locator('#promo.open').count(): pg.click('#promo button[data-p="q"]')
    pg.screenshot(path='shots/game.png')
    print('moves', pg.evaluate("window.__app.G.moves.map(m=>m.san).join(' ')"))
    # desfazer
    if wait_turn():
        n0=pg.evaluate("window.__app.G.moves.length"); pg.click('#btn-undo'); pg.wait_for_timeout(300); n1=pg.evaluate("window.__app.G.moves.length"); print('undo', n0, '->', n1, 'fen', pg.evaluate("window.__app.G.game.fen()"))
    # abandona
    if not pg.evaluate("window.__app.G.over"):
        pg.click('#btn-resign'); pg.wait_for_timeout(200); pg.click('#modal .btn.danger')
    pg.wait_for_timeout(500)
    pg.click('#modal .btn.primary')  # ver análise
    for i in range(240):
        if pg.locator('#an-content .tabs').count(): break
        pg.wait_for_timeout(500)
    print('analise pronta', pg.locator('#an-content .tabs').count())
    pg.screenshot(path='shots/painel.png', full_page=True); print('aulas recomendadas no painel:', pg.locator('.acrec [data-lesson]').count())
    pg.click('.tab[data-tab="lances"]'); pg.wait_for_timeout(200)
    pg.locator('.mi-h').nth(6).evaluate('e=>e.click()'); pg.wait_for_timeout(300)
    pg.screenshot(path='shots/lances.png', full_page=True)
    if pg.locator('.mi.open [data-var]').count():
        pg.locator('.mi.open [data-var]').first.evaluate('e=>e.click()'); pg.wait_for_timeout(200); pg.click('#an-next'); pg.click('#an-next'); pg.wait_for_timeout(300)
        pg.screenshot(path='shots/variante.png')
    for t in ['diag','plano','pgn']:
        pg.click(f'.tab[data-tab="{t}"]'); pg.wait_for_timeout(200); pg.screenshot(path=f'shots/{t}.png', full_page=True)
    print('pgn', pg.input_value('#pgn-text')[:300])
    pg.click('.nav [data-view="history"]'); pg.wait_for_timeout(400); pg.screenshot(path='shots/hist.png', full_page=True)
    # mobile
    m=b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2)
    m.on('pageerror', lambda e: errs.append('PAGEERR mobile '+str(e)))
    m.goto('file:///home/claude/xadrez/index.html'); m.wait_for_timeout(800); m.screenshot(path='shots/m_home.png', full_page=True)
    m.click('#btn-start'); m.wait_for_timeout(2500); m.screenshot(path='shots/m_game.png', full_page=True)
    b.close()
print('\n'.join(errs[:30]) or 'sem erros')
