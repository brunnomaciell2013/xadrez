# Aula "Evitar sair com a dama muito cedo" de ponta a ponta + botão Informar erro (registro, persistência, cópia, exportação, offline)
import re, json, sys
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'file:///home/claude/xadrez/index.html'
def sqi(n): return (8-int(n[1]))*8+'abcdefgh'.index(n[0])
errs=[]; reqs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':1360,'height':900}, offline=True, accept_downloads=True)
    ctx.grant_permissions(['clipboard-read','clipboard-write'])
    pg=ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e)))
    pg.on('console', lambda m: errs.append('CONSOLE '+m.text) if m.type=='error' else None)
    pg.on('request', lambda r: reqs.append(r.url) if not r.url.startswith(('file:','blob:','data:')) else None)
    pg.goto(URL); pg.wait_for_timeout(1500)
    pg.click('.nav [data-view="academy"]'); pg.wait_for_timeout(300)
    pg.click('#ac-home [data-open="m2-dama"]'); pg.wait_for_timeout(300)
    L=lambda s: pg.locator('#ac-lesson-side '+s)
    board=lambda: pg.evaluate("()=>{const a=new Array(64).fill('');document.querySelectorAll('#lboard .sq').forEach(s=>{const p=s.querySelector('.pc');if(p)a[+s.dataset.sq]=p.dataset.p});return a.join(',')}")
    exp=lambda ucis: pg.evaluate("(u)=>{const g=new ChessCore.Game();u.forEach(x=>g.make(g.moveFromUci(x)));return g.b.map(x=>x||'').join(',')}", ucis)
    line=['e2e4','e7e5','d1h5','b8c6','f1c4','g7g6','h5f3','g8f6']
    print('1. Demonstração (8 lances, do início):')
    okall=True
    for k in range(1,9):
        L('#dm-next').click(); pg.wait_for_timeout(120)
        same = board()==exp(line[:k]); okall&=same
        cap=L('.cap').inner_text()
        print('   lance %d: tabuleiro %s | %s' % (k, 'correto' if same else 'ERRADO', cap[:90]))
    for k in range(7,4,-1):
        L('#dm-prev').click(); pg.wait_for_timeout(100); print('   voltar → lance %d: %s' % (k, 'correto' if board()==exp(line[:k]) else 'ERRADO'))
    L('#dm-play').click(); pg.wait_for_timeout(200); print('   reproduzir:', L('#dm-play').inner_text())
    pg.wait_for_timeout(5200); print('   após 5 s:', L('.demo .muted.sm').inner_text())
    L('#dm-play').click(); pg.wait_for_timeout(100)
    L('#ls-next').click(); pg.wait_for_timeout(250)
    print('2. Etapa 2:', L('.posfrom').inner_text())
    pg.click('#lboard .sq[data-sq="%d"]'%sqi('g8')); pg.click('#lboard .sq[data-sq="%d"]'%sqi('f6')); pg.wait_for_timeout(300)
    print('   lance errado Cf6:', L('.fb').inner_text()[:90].replace('\n',' '))
    # Informar erro aqui
    L('[data-report]').click(); pg.wait_for_timeout(300)
    print('3. Janela "Informar erro":', [t.strip() for t in pg.locator('#modal .reptypes label').all_inner_texts()])
    print('   informações anexadas:', pg.inner_text('#modal .repctx').replace('\n',' | ')[:400])
    pg.check('#modal input[name="reptype"][value="4"]'); pg.fill('#rep-desc','Teste: joguei Cf6 e quero conferir o registro.')
    pg.click('#modal .dlg-a .btn.primary'); pg.wait_for_timeout(300)
    print('   aviso:', pg.inner_text('#toast')[:120] if pg.locator('#toast').count() else '')
    pg.click('#lboard .sq[data-sq="%d"]'%sqi('b8')); pg.click('#lboard .sq[data-sq="%d"]'%sqi('c6')); pg.wait_for_timeout(400)
    print('   lance certo Cc6:', L('.fb').inner_text()[:60].replace('\n',' '))
    L('#ls-next').click(); pg.wait_for_timeout(250)
    print('4. Etapa 3:', L('.posfrom').inner_text()); 
    L('.chc').filter(has_text=re.compile('^g6$')).click(); pg.wait_for_timeout(400); print('   g6:', L('.fb').inner_text()[:70].replace('\n',' '))
    L('#ls-prev').click(); pg.wait_for_timeout(200); print('   voltar à etapa 2: Próximo habilitado =', not L('#ls-next').is_disabled(), '| tabuleiro com Cc6 =', board()==exp(['e2e4','e7e5','d1h5','b8c6']))
    L('#ls-next').click(); pg.wait_for_timeout(200); L('#ls-next').click(); pg.wait_for_timeout(200)
    L('.qopt').nth(0).click(); pg.wait_for_timeout(150); L('#ls-next').click(); pg.wait_for_timeout(200)
    print('   etapa 5 (exceção) mostra a posição anterior =', board()==exp(['e2e4','e7e5','d1h5','b8c6','f1c4','g7g6']))
    L('#ls-next').click(); pg.wait_for_timeout(300); print('5. Final:', L('h2').inner_text())
    # relato a partir de uma demonstração da biblioteca
    pg.click('.nav [data-view="academy"]'); pg.wait_for_timeout(200); pg.click('[data-actab="aberturas"]:visible'); pg.wait_for_timeout(200)
    pg.click('.opcard[data-opening="italiana"]'); pg.wait_for_timeout(300)
    for i in range(3): pg.click('#op-ctrl [data-a="next"]')
    pg.click('.lib-head [data-report]'); pg.wait_for_timeout(200); pg.check('#modal input[name="reptype"][value="2"]'); pg.fill('#rep-desc','Teste da biblioteca.'); pg.click('#modal .dlg-a .btn.primary'); pg.wait_for_timeout(200)
    # fecha e reabre o aplicativo
    pg.close(); pg=ctx.new_page(); pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e)))
    pg.goto(URL); pg.wait_for_timeout(1500)
    pg.click('#btn-settings'); pg.wait_for_timeout(300)
    print('6. Após fechar e reabrir — Configurações:', pg.inner_text('#modal [data-reports]'))
    pg.click('#modal [data-reports]'); pg.wait_for_timeout(300)
    items=pg.locator('#modal .repitem'); print('   relatos salvos:', items.count())
    print('   relato da aula:', pg.inner_text('#modal .repitem >> nth=1')[:260].replace('\n',' | '))
    det=pg.evaluate("()=>document.querySelectorAll('#modal .reppre')[1].textContent")
    for k in ['Aula / página','Etapa','Movimento esperado','Movimento realizado','Posição atual (FEN)','Sequência de lances (PGN)','Versão do aplicativo','Data e horário']:
        line=[l for l in det.split('\n') if l.startswith(k)]
        print('     %-28s %s' % (k, (line[0][len(k)+1:].strip() if line else 'FALTA')[:90]))
    pgn=det.split('Sequência de lances (PGN):')[1].strip().split('\n')[0]
    print('     PGN:', pgn)
    # copiar
    pg.click('#rep-copyall'); pg.wait_for_timeout(300)
    clip=pg.evaluate('navigator.clipboard.readText()'); print('7. Copiar todos →', len(clip), 'caracteres; começa com:', clip[:40].replace('\n',' '))
    with pg.expect_download() as d: pg.click('#rep-txt')
    dl=d.value; path=dl.path(); txt=open(path,encoding='utf-8').read(); print('8. Exportar .txt →', dl.suggested_filename, len(txt), 'caracteres')
    with pg.expect_download() as d: pg.click('#rep-json')
    dl=d.value; js=json.load(open(dl.path(),encoding='utf-8')); print('   Exportar .json →', dl.suggested_filename, len(js['relatos']), 'relatos, versão', js['versao'])
    # marcar resolvido e excluir
    pg.locator('#modal .repitem >> nth=0').locator('[data-rdone]').click(); pg.wait_for_timeout(200)
    print('9. Marcar como resolvido:', pg.inner_text('#modal .repitem >> nth=0').split('\n')[0])
    pg.locator('#modal .repitem >> nth=0').locator('[data-rdel]').click(); pg.wait_for_timeout(200); print('   Excluir: restam', pg.locator('#modal .repitem').count())
    b.close()
print('Requisições de rede:', reqs or 'nenhuma'); print('ERROS:', errs or 'nenhum')
