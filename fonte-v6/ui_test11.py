# Rating 0-1000 (painel e histórico) e adversário Iniciante com o Stockfish 18
import subprocess, time
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8774','--bind','127.0.0.1'],cwd='/home/claude/xadrez',stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
URL='http://127.0.0.1:8774/index.html'
sans='e4 Nf6 Nf3 e5 Nc3 Na6 Bxa6 bxa6 d4 c5 dxe5 Rb8 exf6 gxf6 Bf4 Rxb2 Nd5 Be7 Nxe7 Qxe7 O-O Qf8 e5 Rb4'.split()
errs=[]
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':1360,'height':900}); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(500)
    rec=pg.evaluate("""(sans)=>{ const g=new ChessCore.Game(); const moves=sans.map(s=>{const m=g.moveFromInput(s); const r={uci:ChessCore.uci(m),san:g.san(m),t:1000}; g.make(m); return r;});
      return {id:'gr1',kind:'game',date:Date.now(),moves,startFen:ChessCore.START,userColor:'w',result:'*',reason:'',clock:{enabled:false},levelLabel:'Teste',hints:0,takebacks:0}; }""", sans)
    old={'id':'gold','kind':'game','date':1794600000000,'moves':[],'startFen':'x','userColor':'w','result':'0-1','levelLabel':'Iniciante','summary':{'overall':6.1,'acc':71,'nMoves':30,'counts':{'Erro grave':2,'Erro':3,'Imprecisão':6},'cats':{},'tagCount':{},'level':{'label':'x'}}}
    pg.evaluate("(a)=>{ localStorage.setItem('xadrez-treinador-v1', JSON.stringify(a)); localStorage.setItem('xadrez-treinador-v1-cfg', JSON.stringify({quality:'rapida', level:'iniciante'})); }", [old, rec])
    pg.reload(); t=0
    while 'Stockfish carregado' not in pg.inner_text('#engine-badge') and t<30000: pg.wait_for_timeout(300); t+=300
    pg.click('[data-review="gr1"]')
    for i in range(600):
        if pg.locator('#an-content .tabs').count(): break
        pg.wait_for_timeout(500)
    print('PAINEL:', pg.inner_text('.rtcard')[:400].replace('\n',' | '))
    pg.screenshot(path='shots/v61_rating.png')
    pg.click('.nav [data-view="history"]'); pg.wait_for_timeout(500)
    print('HISTÓRICO:', pg.inner_text('#hist-content .rtcard')[:200].replace('\n',' | '))
    print('TABELA:', [r[:80] for r in pg.locator('#hist-content table.tbl').last.locator('tbody tr').all_inner_texts()])
    # partida contra o Iniciante
    pg.click('.nav [data-view="home"]'); pg.wait_for_timeout(300); pg.click('#btn-start'); pg.wait_for_timeout(800)
    for i in range(8):
        pg.wait_for_function("window.__app.G && window.__app.G.game.turn==='w' && !window.__app.G.thinking", timeout=20000)
        mv=pg.evaluate("(()=>{const ms=window.__app.G.game.moves(); const m=ms[Math.floor(Math.random()*ms.length)]; return [m.from,m.to];})()")
        pg.click('#board .sq[data-sq="%d"]'%mv[0]); pg.click('#board .sq[data-sq="%d"]'%mv[1]); pg.wait_for_timeout(200)
        if pg.locator('#promo.open').count(): pg.click('#promo button[data-p="q"]')
        if pg.evaluate("window.__app.G.over"): break
    pg.wait_for_timeout(1500)
    print('PARTIDA contra o Iniciante (Stockfish 18):', pg.evaluate("window.__app.G.moves.map(m=>m.san).join(' ')"))
    b.close()
finally: srv.terminate()
print('ERROS:', errs or 'nenhum')
