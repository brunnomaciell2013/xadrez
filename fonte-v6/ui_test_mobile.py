# Interações por toque no iPhone (390x844): aula com toques no tabuleiro, partida, Professor, análise e janelas
from playwright.sync_api import sync_playwright
import re
URL='file:///home/claude/xadrez/index.html'
def sqi(n): return (8-int(n[1]))*8+'abcdefgh'.index(n[0])
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':390,'height':844}, device_scale_factor=3, is_mobile=True, has_touch=True)
    pg=ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(1000)
    W=lambda: pg.evaluate('document.documentElement.scrollWidth')
    tap=lambda sel: pg.tap(sel)
    print('menu inferior visível:', pg.is_visible('.nav'), '| botões:', pg.locator('.nav button').count(), '| altura:', pg.evaluate("Math.round(document.querySelector('.nav').getBoundingClientRect().height)"))
    tap('.nav [data-view="academy"]'); pg.wait_for_timeout(300)
    tap('#ac-home [data-open="m2-dama"]'); pg.wait_for_timeout(300)
    for i in range(3): tap('#dm-next'); pg.wait_for_timeout(120)
    print('aula demo: faixa acima do tabuleiro =', pg.inner_text('#lq-top')[:80])
    tap('#ls-next'); pg.wait_for_timeout(250)
    print('exercício: enunciado acima do tabuleiro =', pg.inner_text('#lq-top')[:70])
    tap('#lboard .sq[data-sq="%d"]'%sqi('b8')); tap('#lboard .sq[data-sq="%d"]'%sqi('c6')); pg.wait_for_timeout(400)
    print('toque Cc6 → retorno acima do tabuleiro:', pg.inner_text('#lq-top').split('\n')[-1][:80])
    nb=pg.locator('#ls-next'); box=nb.bounding_box(); print('botão Próximo visível sem rolar:', box['y']+box['height']<=844, '| tamanho %dx%d'%(box['width'],box['height']))
    tap('#ls-next'); pg.wait_for_timeout(200)
    pg.locator('#ac-lesson-side .chc').filter(has_text=re.compile('^g6$')).tap(); pg.wait_for_timeout(300); tap('#ls-next'); pg.wait_for_timeout(200)
    pg.locator('#ac-lesson-side .qopt').nth(0).tap(); pg.wait_for_timeout(150); tap('#ls-next'); pg.wait_for_timeout(200); tap('#ls-next'); pg.wait_for_timeout(300)
    print('aula concluída no celular:', pg.inner_text('#ac-lesson-side h2')[:60], '| largura', W())
    # informar erro (janela em folha inferior)
    tap('.nav [data-view="academy"]'); tap('#ac-home [data-open="m1-tabuleiro"]'); pg.wait_for_timeout(200)
    tap('#ac-lesson-side .lnav [data-report]'); pg.wait_for_timeout(300)
    bb=pg.locator('#modal .dlg').bounding_box(); print('janela Informar erro: largura %d, base %d (tela 844)'%(bb['width'], bb['y']+bb['height'])); tap('#modal .dlg-a .btn')
    # partida
    tap('.nav [data-view="home"]'); pg.wait_for_timeout(200); tap('#btn-start'); pg.wait_for_timeout(1200)
    tap('#board .sq[data-sq="%d"]'%sqi('e2')); tap('#board .sq[data-sq="%d"]'%sqi('e4')); pg.wait_for_timeout(2500)
    print('partida: lances =', pg.evaluate("window.__app.G.moves.map(m=>m.san).join(' ')"), '| largura', W())
    # Professor
    tap('.nav [data-view="academy"]'); tap('[data-actab="professor"]:visible'); pg.wait_for_timeout(4000)
    print('Professor:', pg.inner_text('#ac-teacher-side .twoc')[:80].replace('\n',' '), '| largura', W())
    print('largura final:', W())
    b.close()
print('ERROS:', errs or 'nenhum')
