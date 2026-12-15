import subprocess, time
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8797','--bind','127.0.0.1'],cwd='/home/claude/xadrez',stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
errs=[]
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for name,vp in [('iphone',(390,844)),('iphonese',(375,667))]:
        ctx=b.new_context(viewport={'width':vp[0],'height':vp[1]},is_mobile=True,has_touch=True,device_scale_factor=2); pg=ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('http://127.0.0.1:8797/index.html'); pg.evaluate("localStorage.setItem('xadrez-treinador-v1-cfg', JSON.stringify({level:'iniciante',quality:'rapida'}))"); pg.reload()
        t=0
        while 'Stockfish' not in pg.evaluate("window.__app.Engine.label()") and t<40000: pg.wait_for_timeout(300); t+=300
        pg.evaluate("window.__app && document.querySelector('#btn-start').click()"); pg.wait_for_timeout(800)
        for i in range(4):
            pg.wait_for_function("window.__app.G.over || (window.__app.G.game.turn==='w' && !window.__app.G.thinking)", timeout=40000)
            pg.wait_for_timeout(700)
            mv=pg.evaluate("(()=>{const ms=window.__app.G.game.moves(); const m=ms[Math.floor(Math.random()*ms.length)]; return [m.from,m.to];})()")
            for sq in mv: pg.locator('#board .sq[data-sq="%d"]'%sq).tap()
            pg.wait_for_timeout(200)
        pg.wait_for_function("window.__app.G.over || (window.__app.G.game.turn==='w' && !window.__app.G.thinking)", timeout=40000); pg.wait_for_timeout(600)
        box=pg.evaluate("(()=>{const r=document.getElementById('tutor-game').getBoundingClientRect(), b=document.getElementById('board').getBoundingClientRect(); return {tutorTop:Math.round(r.top), boardBottom:Math.round(b.bottom), w:Math.round(r.width), sw:document.documentElement.scrollWidth}})()")
        tb=pg.evaluate("[...document.querySelectorAll('#tutor-game .tb-btn')].map(b=>{const r=b.getBoundingClientRect(); return Math.round(r.width)+'x'+Math.round(r.height)})")
        print(name, box, 'botões', tb, '|', pg.inner_text('#tutor-game .tb-x')[:120])
        pg.evaluate("document.getElementById('tutor-game').scrollIntoView({block:'center'})"); pg.wait_for_timeout(300)
        pg.screenshot(path='shots/tutor_%s.png'%name)
        ctx.close()
    b.close()
finally: srv.terminate()
print('ERROS JS:', errs or 'nenhum')
