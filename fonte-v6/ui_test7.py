# Progresso salvo, recarregamento e funcionamento offline (arquivo único aberto do disco, sem rede)
from playwright.sync_api import sync_playwright
import re
OFF='file:///home/claude/xadrez/xadrez-com-treinador.html'
errs=[]; reqs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':1440,'height':950}, offline=True)   # sem rede nenhuma
    pg=ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e)))
    pg.on('console', lambda m: errs.append('CONSOLE '+m.text) if m.type=='error' else None)
    pg.on('request', lambda r: reqs.append(r.url) if not r.url.startswith(('file:','blob:','data:')) else None)
    pg.goto(OFF); pg.wait_for_timeout(1000)
    t=0
    while 'Stockfish carregado' not in pg.inner_text('#engine-badge') and t<40000: pg.wait_for_timeout(500); t+=500
    print('1. offline (rede desligada): motor =', pg.inner_text('#engine-badge'))
    # exercício da Escocesa, do começo ao fim
    pg.click('.nav [data-view="academy"]'); pg.wait_for_timeout(300); pg.click('[data-actab="aberturas"]:visible'); pg.wait_for_timeout(200)
    pg.click('.opcard[data-opening="escocesa"]'); pg.wait_for_timeout(300)
    pg.click('[data-lesson="ab-escocesa"]'); pg.wait_for_timeout(300)
    pg.locator('#ac-lesson-side .chc').filter(has_text=re.compile('^Dxd4$')).click(); pg.wait_for_timeout(200)
    print('2. resposta errada Dxd4:', pg.inner_text('#ac-lesson-side .fb')[:90].replace('\n',' '))
    pg.locator('#ac-lesson-side .chc').filter(has_text=re.compile('^Cxd4$')).click(); pg.wait_for_timeout(300)
    print('   resposta certa Cxd4:', pg.inner_text('#ac-lesson-side .fb')[:90].replace('\n',' '))
    pg.click('#ls-next'); pg.wait_for_timeout(200)
    pg.locator('#ac-lesson-side .qopt').nth(0).click(); pg.wait_for_timeout(200)
    pg.click('#ls-next'); pg.wait_for_timeout(400)
    print('3. aula concluída:', pg.inner_text('#ac-lesson-side h2')[:80])
    # recarrega e confere o progresso
    pg.reload(); pg.wait_for_timeout(1500)
    pg.click('.nav [data-view="academy"]'); pg.wait_for_timeout(300); pg.click('[data-actab="aberturas"]:visible'); pg.wait_for_timeout(300)
    print('4. após recarregar: exercícios de aberturas =', pg.inner_text('#lib-ex').replace('\n',' '))
    pg.click('.opcard[data-opening="escocesa"]'); pg.wait_for_timeout(300)
    print('   ficha da Escocesa:', [l for l in pg.inner_text('.opinfo').split('\n') if 'Concluído' in l or 'domínio' in l][:1])
    for i in range(4): pg.click('#op-ctrl [data-a="next"]')
    print('5. demonstração offline após recarregar:', pg.inner_text('#op-ctrl .vcount'))
    pg.click('#op-expl [data-sf]')
    t=0
    while 'Avaliação' not in pg.inner_text('#op-expl .xsfo') and t<30000: pg.wait_for_timeout(500); t+=500
    print('6. Stockfish offline:', pg.inner_text('#op-expl .xsfo')[:160])
    pg.click('[data-actab="comparar"]:visible'); pg.wait_for_timeout(400); print('7. comparação offline:', pg.inner_text('#cmp-ca .vcount'), '/', pg.inner_text('#cmp-cb .vcount'))
    b.close()
print('requisições de rede:', reqs or 'nenhuma'); print('ERROS:', errs or 'nenhum')
