# Biblioteca de aberturas, comparação, conceitos, Análise e tema
import subprocess, time, sys
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8767','--bind','127.0.0.1'],cwd='/home/claude/xadrez',stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
URL='http://127.0.0.1:8767/index.html'
errs=[]
def watch(pg):
    pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e)))
    pg.on('console', lambda m: errs.append('CONSOLE '+m.text) if m.type=='error' else None)
def sqs_with_piece(pg, board):
    return pg.evaluate("(b)=>Array.from(document.querySelectorAll(b+' .sq')).filter(s=>s.querySelector('.pc')).length", board)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':1440,'height':950}); pg=ctx.new_page(); watch(pg)
    pg.goto(URL); pg.wait_for_timeout(1500)
    pg.screenshot(path='shots/v5_home.png')
    # Análise sem partida
    pg.click('.nav [data-view="analysis"]'); pg.wait_for_timeout(500)
    print('análise home:', pg.inner_text('#an-home')[:160].replace('\n',' | '))
    pg.screenshot(path='shots/v5_analise.png', full_page=True)
    # abrir Italiana
    pg.click('#an-home [data-opening="italiana"]'); pg.wait_for_timeout(600)
    print('italiana cabeçalho:', pg.inner_text('.lib-head')[:120].replace('\n',' | '))
    print('intro:', pg.inner_text('#op-expl')[:120].replace('\n',' '))
    nx=pg.locator('#op-ctrl [data-a="next"]')
    for i in range(5): nx.click(); pg.wait_for_timeout(250)
    print('após 5 lances:', pg.inner_text('#op-ctrl .vcount'), '| destaque última casa:', pg.evaluate("document.querySelectorAll('#op-board .sq.last').length"))
    print('explicação lance 5:', pg.inner_text('#op-expl')[:600].replace('\n',' / '))
    pg.screenshot(path='shots/v5_italiana.png', full_page=True)
    pg.locator('#op-ctrl [data-a="prev"]').click(); pg.wait_for_timeout(200); print('voltar:', pg.inner_text('#op-ctrl .vcount'))
    pg.locator('#op-ctrl [data-a="play"]').click(); pg.wait_for_timeout(300); print('play botão:', pg.inner_text('#op-ctrl [data-a="play"]').replace('\n',' '))
    pg.wait_for_timeout(2500); print('durante reprodução:', pg.inner_text('#op-ctrl .vcount'))
    pg.locator('#op-ctrl [data-a="play"]').click(); pg.wait_for_timeout(200); c1=pg.inner_text('#op-ctrl .vcount'); pg.wait_for_timeout(2600); print('pausado:', c1, '→', pg.inner_text('#op-ctrl .vcount'))
    pg.locator('#op-ctrl [data-a="reset"]').click(); pg.wait_for_timeout(200); print('reiniciar:', pg.inner_text('#op-ctrl .vcount'))
    pg.keyboard.press('ArrowRight'); pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(300); print('teclado →→:', pg.inner_text('#op-ctrl .vcount'))
    pg.locator('#op-list [data-k="12"]').click(); pg.wait_for_timeout(300); print('clique lance 12:', pg.inner_text('#op-ctrl .vcount'))
    # Stockfish na posição
    pg.click('#op-expl [data-sf]'); 
    for _ in range(40):
        t=pg.inner_text('#op-expl .xsfo')
        if 'Avaliação' in t: break
        pg.wait_for_timeout(500)
    print('stockfish:', pg.inner_text('#op-expl .xsfo')[:200])
    pg.click('[data-goback]'); pg.wait_for_timeout(400); print('voltar →', 'análise' if not pg.is_hidden('#an-home') else 'outro')
    # todas as aberturas: percorrer toda a linha de cada uma
    pg.click('.nav [data-view="academy"]'); pg.wait_for_timeout(400)
    pg.click('[data-actab="aberturas"]:visible'); pg.wait_for_timeout(400)
    pg.screenshot(path='shots/v5_biblioteca.png', full_page=True)
    ids=pg.evaluate("Openings.list.map(o=>o.id)")
    for oid in ids:
        pg.click('[data-actab="aberturas"]:visible'); pg.wait_for_timeout(250)
        pg.click(f'.opcard[data-opening="{oid}"]'); pg.wait_for_timeout(300)
        n=pg.evaluate(f"Openings.get('{oid}').moves.length")
        for i in range(n): pg.locator('#op-ctrl [data-a="next"]').click()
        cnt=pg.inner_text('#op-ctrl .vcount'); ok=cnt==f'Lance {n} de {n}'
        txt=pg.inner_text('#op-expl')
        print(f'  {oid}: {cnt} {"OK" if ok else "FALHOU"} | 6 partes: {all(k in txt.upper() for k in ["MOVIMENTO","MOTIVO","EFEITO","AMEAÇA","RESPOSTA","PLANO"])}')
    pg.click('.opcard[data-opening="siciliana"]') if pg.locator('.opcard[data-opening="siciliana"]').count() else None
    # comparação
    pg.click('[data-actab="comparar"]:visible'); pg.wait_for_timeout(500)
    print('comparar:', pg.inner_text('.cmpgrid')[:200].replace('\n',' | '))
    pg.screenshot(path='shots/v5_comparar.png', full_page=True)
    pg.click('#cmp-pawns'); pg.wait_for_timeout(200); print('peões destacados:', pg.evaluate("document.querySelectorAll('.board.pawnfocus').length"))
    pg.click('#cmp-end'); pg.wait_for_timeout(300); pg.screenshot(path='shots/v5_comparar_estrutura.png', full_page=True)
    pg.click('#cmp-next'); pg.click('#cmp-prev'); pg.click('#cmp-reset'); pg.wait_for_timeout(200)
    print('reiniciar os dois:', pg.inner_text('#cmp-ca .vcount'), '/', pg.inner_text('#cmp-cb .vcount'))
    pg.select_option('[data-cmpsel="b"]', 'caro-kann'); pg.wait_for_timeout(400); print('troca para Caro-Kann:', pg.inner_text('.cmpbody')[:150].replace('\n',' | '))
    # conceitos
    pg.click('[data-actab="conceitos"]:visible'); pg.wait_for_timeout(400); pg.screenshot(path='shots/v5_conceitos.png', full_page=True)
    cids=pg.evaluate("Concepts.list.map(k=>k.id)")
    for cid in cids:
        pg.click('[data-actab="conceitos"]:visible'); pg.wait_for_timeout(200); pg.click(f'[data-concept="{cid}"]:visible'); pg.wait_for_timeout(250)
        ndemo=pg.evaluate(f"Concepts.get('{cid}').demos.length"); res=[]
        for di in range(ndemo):
            if ndemo>1: pg.click(f'[data-demo="{di}"]'); pg.wait_for_timeout(150)
            n=pg.evaluate(f"Concepts.get('{cid}').demos[{di}].moves.length")
            for i in range(n): pg.locator('#cc-ctrl [data-a="next"]').click()
            res.append(pg.inner_text('#cc-ctrl .vcount'))
        lesson=pg.evaluate(f"Concepts.get('{cid}').lesson")
        print(f'  {cid}: {res} | exercício {lesson}: {"ok" if pg.locator(f"[data-lesson=\"{lesson}\"]").count() else "FALTA"}')
    pg.click('[data-actab="conceitos"]:visible'); pg.click('[data-concept="desenvolvimento"]:visible'); pg.wait_for_timeout(300)
    pg.screenshot(path='shots/v5_conceito_dev.png', full_page=True)
    pg.click('[data-lesson="m2-desenvolver"]'); pg.wait_for_timeout(400); print('abre exercício:', pg.inner_text('#ac-lesson-side h2')[:60])
    # exercício de abertura
    pg.click('.nav [data-view="academy"]'); pg.wait_for_timeout(300); pg.click('[data-actab="aberturas"]:visible'); pg.wait_for_timeout(200)
    pg.click('#lib-ex'); pg.wait_for_timeout(400); print('exercícios de aberturas:', pg.inner_text('#ac-lesson-side h2')[:60])
    pg.locator('#ac-lesson-side .chc').filter(has_text=__import__('re').compile('^c3$')).click(); pg.wait_for_timeout(400); print('  resposta c3:', pg.inner_text('#ac-lesson-side .fb')[:200].replace('\n',' '))
    # celular
    m=ctx.new_page(); watch(m); m.set_viewport_size({'width':390,'height':844}); m.goto(URL); m.wait_for_timeout(900)
    m.click('.nav [data-view="academy"]'); m.wait_for_timeout(300); m.click('[data-actab="aberturas"]:visible'); m.wait_for_timeout(300); m.click('.opcard[data-opening="francesa"]'); m.wait_for_timeout(300)
    m.locator('#op-ctrl [data-a="next"]').click(); m.wait_for_timeout(200)
    print('celular largura:', m.evaluate('document.documentElement.scrollWidth'))
    m.screenshot(path='shots/v5_m_abertura.png', full_page=True)
    b.close()
finally:
    srv.terminate()
print('ERROS:', errs if errs else 'nenhum')
