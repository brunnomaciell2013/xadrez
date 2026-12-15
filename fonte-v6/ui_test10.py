# Análise do treinador: partida real analisada no navegador com o Stockfish embutido (2 passadas), aba, explicações e comparação de linhas
import subprocess, time, json
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8771','--bind','127.0.0.1'],cwd='/home/claude/xadrez',stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
URL='http://127.0.0.1:8771/index.html'
sans='e4 Nf6 Nf3 e5 Nc3 Na6 Bxa6 bxa6 d4 c5 dxe5 Rb8 exf6 gxf6 Bf4 Rxb2 Nd5 Be7 Nxe7 Qxe7 O-O Qf8 e5 Rb4 exf6 Rxf4 Ne5 c4 Nxc4 Rh4 Nd6+ Kd8 Nxc8 Kxc8'.split()
errs=[]
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':1440,'height':950}); pg=ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e)))
    pg.on('console', lambda m: errs.append('CONSOLE '+m.text) if m.type=='error' and 'favicon' not in m.text and '404' not in m.text else None)
    pg.goto(URL); pg.wait_for_timeout(500)
    rec=pg.evaluate("""(sans)=>{ const g=new ChessCore.Game(); const moves=sans.map(s=>{const m=g.moveFromInput(s); const r={uci:ChessCore.uci(m),san:g.san(m),t:1000}; g.make(m); return r;});
      return {id:'gteste1',kind:'game',date:Date.now(),moves,startFen:ChessCore.START,userColor:'w',result:'*',reason:'',clock:{enabled:false},levelLabel:'Teste',hints:0,takebacks:0}; }""", sans)
    pg.evaluate("(r)=>{ localStorage.setItem('xadrez-treinador-v1', JSON.stringify([r])); }", rec)
    pg.reload(); 
    t=0
    while 'Stockfish carregado' not in pg.inner_text('#engine-badge') and t<30000: pg.wait_for_timeout(500); t+=500
    pg.click('[data-review="gteste1"]'); t0=time.time(); seen_verif=False
    while time.time()-t0<600:
        txt=pg.inner_text('#an-progress') if pg.is_visible('#an-progress') else ''
        if 'Verificando' in txt: seen_verif=True
        if pg.locator('#an-content .tabs').count(): break
        pg.wait_for_timeout(500)
    print('1. análise concluída em %.0f s | etapa de verificação exibida: %s' % (time.time()-t0, seen_verif))
    an=pg.evaluate("(()=>{const r=window.__app.AN.rec; return {engine:r.engine, depth:r.depthInfo, ver:r.verified, v:r.evals.filter(e=>e.v).length, L:r.evals.filter(e=>e.L).length, badpv:r.evals.some(e=>(e.pv||[]).some(x=>!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(x)))}})()")
    print('   motor:', an['engine'], '| profundidade:', an['depth'], '| verificados:', an['ver'], '| posições com 3 linhas:', an['L'], '| PV com lixo:', an['badpv'])
    print('2. painel:', pg.inner_text('.gmteaser')[:250].replace('\n',' | '))
    pg.screenshot(path='shots/v52_painel.png')
    pg.click('[data-tabgo="gm"]'); pg.wait_for_timeout(400)
    print('3. qualidade:', pg.inner_text('#an-content .estat')[:220].replace('\n',' '))
    print('   prioridades:', [x[:90] for x in pg.locator('.gmpri h4').all_inner_texts()])
    print('   momentos:', [x[:110] for x in pg.locator('.gmm .gmt b').all_inner_texts()])
    print('   estratégia:', [x[:70] for x in pg.locator('.gmst li').all_inner_texts()][:10])
    pg.screenshot(path='shots/v52_gm.png', full_page=True)
    # abre a explicação do maior erro do usuário
    idx=pg.evaluate("window.__app.AN.rep.gm.M.list.findIndex(m=>m.type==='maior_erro'&&m.color==='w')")
    pg.click('[data-gmopen="%d"]'%idx); pg.wait_for_timeout(800)
    print('4. explicação (6 partes):', pg.inner_text('#gmb%d .gmx'%idx)[:900].replace('\n',' / '))
    print('   linha jogada:', pg.inner_text('#gml-cap-a%d'%idx).replace('\n',' | '))
    print('   melhor linha:', pg.inner_text('#gml-cap-b%d'%idx).replace('\n',' | '))
    pg.click('#gml-cb%d [data-a="next"]'%idx); pg.click('#gml-cb%d [data-a="next"]'%idx); pg.wait_for_timeout(300)
    print('   melhor linha após avançar 2:', pg.inner_text('#gml-cap-b%d'%idx).replace('\n',' | '))
    pg.click('#gml-ca%d [data-a="reset"]'%idx); pg.wait_for_timeout(200); print('   reiniciar lance jogado:', pg.inner_text('#gml-cap-a%d'%idx).replace('\n',' | ')[:120])
    pg.screenshot(path='shots/v52_gm_cmp.png', full_page=True)
    pg.click('[data-gmopen="%d"] >> xpath=..' % idx) if False else None
    # aba Lances continua funcionando
    pg.click('#an-content .tab[data-tab="lances"]'); pg.wait_for_timeout(300); print('5. aba Lances:', pg.inner_text('#an-content .tab-body')[:160].replace('\n',' | '))
    b.close()
finally: srv.terminate()
print('ERROS:', errs or 'nenhum')
