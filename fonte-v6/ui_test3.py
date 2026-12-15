import time, sys, json, os
from playwright.sync_api import sync_playwright
errs=[]; reqs=[]
URL='file:///home/claude/xadrez/index.html'
def sq(n): return (8-int(n[1]))*8+"abcdefgh".index(n[0])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':1360,'height':900}, accept_downloads=True)
    pg=ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e)))
    pg.on('console', lambda m: errs.append('CONSOLE '+m.type+': '+m.text) if m.type=='error' else None)
    pg.on('request', lambda r: reqs.append(r.url) if not r.url.startswith(('file:','blob:','data:')) else None)
    pg.goto(URL); pg.wait_for_timeout(1500)
    print('1 badge:', pg.inner_text('#engine-badge'))
    pg.screenshot(path='shots/v2_home.png')
    # 2 carrega motor local
    pg.click('#btn-settings'); pg.wait_for_timeout(200)
    pg.set_input_files('#sf-file', 'testdata/mockfish.js'); pg.wait_for_timeout(2500)
    print('2 badge:', pg.inner_text('#engine-badge'))
    # 3 recarrega: deve restaurar do IndexedDB
    pg.reload(); pg.wait_for_timeout(2500)
    print('3 badge após recarregar:', pg.inner_text('#engine-badge'))
    # 4 partida
    pg.click('#home-color button[data-v="w"]'); pg.click('#home-level input[value="intermediario"]'); pg.click('.chip[data-v="none"]'); pg.click('#btn-start'); pg.wait_for_timeout(300)
    def user_turn(): return pg.evaluate("window.__app.G && !window.__app.G.thinking && window.__app.G.game.turn===window.__app.G.userColor && !window.__app.G.over")
    def wait_turn(t=40):
        for i in range(t*10):
            if user_turn(): return True
            if pg.evaluate("window.__app.G.over"): return False
            pg.wait_for_timeout(100)
        return False
    pg.fill('#mv-input','e4'); pg.press('#mv-input','Enter'); wait_turn()
    pg.fill('#mv-input','Cf3'); pg.press('#mv-input','Enter'); wait_turn()
    pg.fill('#mv-input','Zz9'); pg.press('#mv-input','Enter'); pg.wait_for_timeout(200); print('4 toast lance inválido:', pg.inner_text('#toast')[:60])
    pg.click('#board .sq[data-sq="%d"]'%sq('f1')); pg.click('#board .sq[data-sq="%d"]'%sq('c4')) if pg.locator('#board .sq.tg-mv[data-sq="%d"], #board .sq.tg-cap[data-sq="%d"]'%(sq('c4'),sq('c4'))).count() else None
    wait_turn()
    for k in range(9):
        if not wait_turn(): break
        mv=pg.evaluate("""(()=>{const G=window.__app.G;const ms=G.game.moves();const caps=ms.filter(m=>m.captured);const L=(caps.length?caps:ms);const m=L[Math.floor(Math.random()*L.length)];return [m.from,m.to];})()""")
        pg.click(f'#board .sq[data-sq="{mv[0]}"]'); pg.click(f'#board .sq[data-sq="{mv[1]}"]'); pg.wait_for_timeout(100)
        if pg.locator('#promo.open').count(): pg.click('#promo button[data-p="q"]')
    wait_turn()
    print('4 lances:', pg.evaluate("window.__app.G.moves.map(m=>m.san).join(' ')"))
    # navegação na lista
    pg.click('#movelist [data-gply="2"]'); pg.wait_for_timeout(150)
    print('4 banner visível:', pg.is_visible('#view-banner'), '| tabuleiro interativo:', pg.evaluate("document.querySelector('#board').classList.contains('live')"))
    pg.screenshot(path='shots/v2_view.png')
    pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(100); pg.click('#view-back'); pg.wait_for_timeout(100)
    print('4 voltou:', not pg.is_visible('#view-banner'))
    pg.screenshot(path='shots/v2_game.png')
    # 5 abandona e analisa
    pg.click('#btn-resign'); pg.wait_for_timeout(150); pg.click('#modal .btn.danger'); pg.wait_for_timeout(300); pg.click('#modal .btn.primary')
    for i in range(400):
        if pg.locator('#an-content .tabs').count(): break
        pg.wait_for_timeout(250)
    print('5 análise pronta:', pg.locator('#an-content .tabs').count(), '| motor:', pg.evaluate("window.__app.AN.rec.engine"))
    print('5 com 2ª linha:', pg.evaluate("window.__app.AN.rec.evals.filter(e=>e.b2).length"), 'de', pg.evaluate("window.__app.AN.rec.evals.length"))
    pg.screenshot(path='shots/v2_painel.png', full_page=True)
    pg.click('.tab[data-tab="lances"]'); pg.wait_for_timeout(150)
    worst=pg.evaluate("(()=>{const it=window.__app.AN.rep.items.slice().sort((a,b)=>b.drop-a.drop)[0];return it.ply})()")
    pg.locator(f'.mi[data-ply="{worst}"] .mi-h').evaluate('e=>e.click()'); pg.wait_for_timeout(200)
    pg.screenshot(path='shots/v2_lance.png', full_page=True)
    # avança para depois do lance (selo + refutação)
    pg.click('#an-next'); pg.wait_for_timeout(200)
    print('5 selo no tabuleiro:', pg.locator('#aboard .cbadge').count(), '| setas:', pg.locator('#aboard svg line').count())
    pg.screenshot(path='shots/v2_after.png')
    # simulação
    btn=pg.locator(f'.mi[data-ply="{worst}"] [data-simk^="best"]')
    if btn.count():
        btn.evaluate('e=>e.click()'); pg.wait_for_timeout(2900)
        print('5 simulação k=', pg.evaluate("window.__app.AN.variation && window.__app.AN.variation.k"), '| legenda:', pg.inner_text('#an-navinfo')[:160].replace('\n',' '))
        pg.screenshot(path='shots/v2_sim.png')
        pg.click('#var-exit')
    # tentar de novo
    rb=pg.locator(f'.mi[data-ply="{worst}"] [data-retry]')
    if rb.count():
        rb.evaluate('e=>e.click()'); pg.wait_for_timeout(200)
        best=pg.evaluate(f"window.__app.AN.rep.items.find(x=>x.ply==={worst}).best")
        played=pg.evaluate(f"window.__app.AN.rep.items.find(x=>x.ply==={worst}).uci")
        pg.click(f'#aboard .sq[data-sq="{sq(played[:2])}"]'); pg.click(f'#aboard .sq[data-sq="{sq(played[2:4])}"]'); pg.wait_for_timeout(2500)
        print('5 retry (lance errado):', pg.inner_text('#an-navinfo')[:200].replace('\n',' '))
        pg.click(f'#aboard .sq[data-sq="{sq(best[:2])}"]'); pg.click(f'#aboard .sq[data-sq="{sq(best[2:4])}"]'); pg.wait_for_timeout(1500)
        if pg.locator('#apromo.open').count(): pg.click('#apromo button[data-p="q"]'); pg.wait_for_timeout(1500)
        print('5 retry (melhor lance):', pg.inner_text('#an-navinfo')[:200].replace('\n',' '))
        pg.screenshot(path='shots/v2_retry.png')
        pg.click('#rt-exit')
    for t in ['diag','plano','pgn']:
        pg.click(f'.tab[data-tab="{t}"]'); pg.wait_for_timeout(150)
    # 6 treino
    pg.click('.nav [data-view="train"]'); pg.wait_for_timeout(500)
    print('6 treino:', pg.inner_text('#t-stats').replace('\n',' ')[:120])
    if pg.evaluate("window.__app.TR && 1") is not None: pass
    pg.screenshot(path='shots/v2_train.png')
    if pg.locator('#t-hint').count():
        pg.click('#t-hint'); pg.wait_for_timeout(150); pg.click('#t-sol'); pg.wait_for_timeout(200)
        print('6 solução:', pg.inner_text('#t-body')[:200].replace('\n',' '))
    # 7 histórico
    pg.click('.nav [data-view="history"]'); pg.wait_for_timeout(500)
    pg.screenshot(path='shots/v2_hist.png', full_page=True)
    # 8 backup e app offline
    pg.click('#btn-settings'); pg.wait_for_timeout(200)
    with pg.expect_download() as d: pg.click('#set-backup')
    path=d.value.path(); data=json.load(open(path)); print('8 backup partidas:', len(data['games']), '| treino:', len(data['meta'].get('training',{})))
    with pg.expect_download() as d2: pg.click('#set-offline')
    off=d2.value.path(); html=open(off).read(); open('testdata/offline_copy.html','w').write(html); print('8 html offline bytes:', len(html), '| scripts:', html.count('<script'))
    pg.click('#modal .btn.primary')
    # 9 abre o html baixado e verifica que funciona
    p2=ctx.new_page(); p2.on('pageerror', lambda e: errs.append('OFFLINE PAGEERR '+str(e)))
    p2.goto('file:///home/claude/xadrez/testdata/offline_copy.html'); p2.wait_for_timeout(2500)
    print('9 offline badge:', p2.inner_text('#engine-badge'), '| home ok:', p2.is_visible('#btn-start'))
    p2.click('#btn-start'); p2.wait_for_timeout(1500); print('9 offline jogo iniciado:', p2.evaluate("!!window.__app.G"))
    # mobile
    m=ctx.new_page(); m.set_viewport_size({'width':390,'height':844}); m.goto(URL); m.wait_for_timeout(1200)
    m.click('.nav [data-view="train"]'); m.wait_for_timeout(400); m.screenshot(path='shots/v2_m_train.png', full_page=True)
    print('mobile largura:', m.evaluate("document.documentElement.scrollWidth"))
    b.close()
print('requisições externas:', reqs or 'nenhuma')
print('\n'.join(errs[:30]) or 'sem erros')
