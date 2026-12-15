# Professor virtual: eventos da partida, coerência com o tabuleiro, voz (simulada), análise, celular e desempenho
import subprocess, time, json
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8795','--bind','127.0.0.1'],cwd='/home/claude/xadrez',stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
URL='http://127.0.0.1:8795/index.html'
MOCK="""(()=>{ window.__spoken=[]; const ss={speaking:false,pending:false,_l:{},speak(u){window.__spoken.push(u.text); ss.speaking=true; setTimeout(()=>{ss.speaking=false; u.onend&&u.onend();},30);},cancel(){ss.speaking=false;},getVoices(){return [{name:'Microsoft Francisca Online (Natural)',lang:'pt-BR',voiceURI:'fr',localService:false},{name:'Luciana',lang:'pt-BR',voiceURI:'luc',localService:true},{name:'Samantha',lang:'en-US',voiceURI:'sam',localService:true}];},addEventListener(){}};
 Object.defineProperty(window,'speechSynthesis',{value:ss,configurable:true}); })();"""
errs=[]; log=[]
def wait_sf(pg):
    t=0
    while 'Stockfish carregado' not in pg.inner_text('#engine-badge') and t<40000: pg.wait_for_timeout(300); t+=300
def tutor(pg): return pg.evaluate("(()=>{const e=document.getElementById('tutor-game'); return {t:e.querySelector('.tb-t').textContent, x:e.querySelector('.tb-x').textContent, hidden:e.hidden, expr:e.querySelector('.tav').className}})()")
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':1366,'height':900}); ctx.add_init_script(MOCK)
    pg=ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(URL); pg.evaluate("localStorage.setItem('xadrez-treinador-v1-cfg', JSON.stringify({level:'iniciante',quality:'rapida',color:'w',tutorVoice:true}))"); pg.reload(); wait_sf(pg)
    pg.click('#btn-start'); pg.wait_for_timeout(600)
    print('SAUDAÇÃO:', tutor(pg))
    times=[]; checks=[]
    # estratégia: alterna lances bons (melhor do motor) e lances que penduram peça, para provocar os dois tipos de comentário
    for i in range(14):
        pg.wait_for_function("window.__app.G.over || (window.__app.G.game.turn==='w' && !window.__app.G.thinking)", timeout=40000)
        if pg.evaluate("window.__app.G.over"): break
        pg.wait_for_timeout(900)   # tempo para o professor analisar a posição (como um humano pensando)
        th=tutor(pg); fen=pg.evaluate("window.__app.G.game.fen()")
        if th['t'] in ('Cuidado','Perigo!','Há uma tática aqui','Oportunidade!'):
            # confere o aviso com o tabuleiro
            real=pg.evaluate("""(f)=>({th:Coach.threatsAgainst(f).map(x=>x.t), hang: (()=>{const g=new ChessCore.Game(f); const h=Coach.hangingFor(g,g.turn); return h?ChessCore.sqName(h.sq):null;})()})""", fen)
            checks.append(('aviso', th['t'], th['x'], real)); log.append('  [antes do lance] %s: %s | tabuleiro: %s'%(th['t'],th['x'],real))
        mode='hang' if i%3==2 else 'best'
        mv=pg.evaluate("""(mode)=>{const g=window.__app.G.game, ms=g.moves(); if(mode==='hang'){ for(const m of ms){ if(m.captured) continue; g.make(m); const h=Coach.hangingFor(g,'w'); const ok=h&&h.gain>=300&&h.sq===m.to; g.undo(); if(ok) return [m.from,m.to,'hang']; } }
            const m=ms[Math.floor(Math.random()*ms.length)]; return [m.from,m.to,'rand']; }""", mode)
        san=pg.evaluate("(m)=>{const g=window.__app.G.game; const x=g.moves().find(k=>k.from===m[0]&&k.to===m[1]); return Coach.sanPT(g.san(x));}", mv)
        t0=time.time()
        pg.click('#board .sq[data-sq="%d"]'%mv[0]); pg.click('#board .sq[data-sq="%d"]'%mv[1])
        if pg.locator('#promo.open').count(): pg.click('#promo button[data-p="q"]')
        pg.wait_for_function("window.__app.G.over || (window.__app.G.game.turn==='w' && !window.__app.G.thinking)", timeout=40000)
        times.append(time.time()-t0)
        lg=pg.evaluate("(window.__app.G.tutorLog||[]).slice(-1)[0]||null")
        log.append('%2d. %-6s (%s) → %s'%(i+1, san, mv[2], (lg['cls']+': '+lg['text']) if lg else '(sem comentário)'))
        if mv[2]=='hang' and lg: checks.append(('pendurada', san, lg, None))
    print('\n'.join(log))
    hangs=[c for c in checks if c[0]=='pendurada']
    okh=sum(1 for c in hangs if c[2]['cls'] in ('Erro','Erro grave','Imprecisão') or 'sem proteção' in c[2]['text'])
    print('PEÇAS PENDURADAS comentadas como erro: %d de %d'%(okh,len(hangs)))
    print('TEMPO lance→resposta do adversário com o professor: média %.2fs, máx %.2fs'%(sum(times)/len(times), max(times)))
    print('FALAS (voz simulada):', json.dumps(pg.evaluate("window.__spoken"), ensure_ascii=False)[:1500])
    pg.screenshot(path='shots/tutor_desktop.png')
    # tempo sem o professor
    pg.evaluate("(()=>{const s=JSON.parse(localStorage.getItem('xadrez-treinador-v1-cfg')); s.tutor=false; localStorage.setItem('xadrez-treinador-v1-cfg', JSON.stringify(s));})()")
    if not pg.evaluate("window.__app.G.over"):
        pg.click('#btn-resign'); pg.wait_for_timeout(300); pg.locator('#modal .dlg-a button.danger').click(); pg.wait_for_timeout(600)
    print('FIM DE PARTIDA:', tutor(pg))
    pg.locator('#modal .dlg-a button.primary').click()
    pg.wait_for_function("window.__app.Store.games.length>0", timeout=300000)
    pg.wait_for_timeout(1500)
    an=pg.evaluate("""(()=>{const e=document.getElementById('tutor-an'); return e?{hidden:e.hidden,t:e.querySelector('.tb-t').textContent,x:e.querySelector('.tb-x').textContent,acts:[...e.querySelectorAll('[data-tact]')].map(b=>b.textContent)}:null})()""")
    print('ANÁLISE (início):', an)
    nb=pg.locator('#tutor-an [data-tact]', has_text='Próximo erro')
    if nb.count():
        nb.click(); pg.wait_for_timeout(700)
        an=pg.evaluate("""(()=>{const e=document.getElementById('tutor-an'); return {t:e.querySelector('.tb-t').textContent,x:e.querySelector('.tb-x').textContent,acts:[...e.querySelectorAll('[data-tact]')].map(b=>b.textContent)}})()""")
        print('ANÁLISE (erro):', an)
        rt=pg.locator('#tutor-an [data-tact]', has_text='Tentar de novo')
        if rt.count():
            rt.click(); pg.wait_for_timeout(500)
            print('TENTAR DE NOVO:', pg.inner_text('#tutor-an .tb-x')[:200])
        pg.screenshot(path='shots/tutor_analise.png')
    b.close()
finally: srv.terminate()
print('ERROS JS:', errs or 'nenhum')
