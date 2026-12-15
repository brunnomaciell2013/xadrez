# Testa a versão web pública (pasta pwa/): PWA, offline, Stockfish 18, celular (Android/iPhone) e desktop, dois usuários
import subprocess, time, json
from playwright.sync_api import sync_playwright
PORT=8791
srv=subprocess.Popen(['python3','-m','http.server',str(PORT),'--bind','127.0.0.1'],cwd='/home/claude/xadrez/pwa',stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
URL='http://127.0.0.1:%d/'%PORT
IPH='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
AND='Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'
DEV={'desktop':dict(viewport={'width':1366,'height':860}),
     'android':dict(viewport={'width':412,'height':915},device_scale_factor=2.6,is_mobile=True,has_touch=True,user_agent=AND),
     'iphone':dict(viewport={'width':390,'height':844},device_scale_factor=3,is_mobile=True,has_touch=True,user_agent=IPH),
     'iphone-se':dict(viewport={'width':375,'height':667},device_scale_factor=2,is_mobile=True,has_touch=True,user_agent=IPH)}
res={}; errs=[]
def wait_engine(pg, ms=40000):
    t=0
    while t<ms:
        b=pg.inner_text('#engine-badge')
        if 'Stockfish' in b and 'carregad' in b.lower(): return b
        pg.wait_for_timeout(300); t+=300
    return pg.inner_text('#engine-badge')
def play(pg, n, tap):
    pg.click('.nav [data-view="home"]') if pg.locator('.nav [data-view="home"]').is_visible() else pg.click('.bnav [data-view="home"]') if pg.locator('.bnav [data-view="home"]').count() else None
    pg.evaluate("window.__app.go ? window.__app.go('home') : 0")
    pg.wait_for_timeout(300); pg.click('#btn-start'); pg.wait_for_timeout(800)
    for i in range(n):
        pg.wait_for_function("window.__app.G && (window.__app.G.over || (window.__app.G.game.turn==='w' && !window.__app.G.thinking))", timeout=30000)
        if pg.evaluate("window.__app.G.over"): break
        mv=pg.evaluate("(()=>{const ms=window.__app.G.game.moves(); const m=ms[Math.floor(Math.random()*ms.length)]; return [m.from,m.to];})()")
        for sq in mv:
            loc=pg.locator('#board .sq[data-sq="%d"]'%sq)
            (loc.tap() if tap else loc.click())
        pg.wait_for_timeout(150)
        if pg.locator('#promo.open').count(): pg.click('#promo button[data-p="q"]')
        if pg.evaluate("window.__app.G.over"): break
    pg.wait_for_function("window.__app.G.over || (window.__app.G.game.turn==='w' && !window.__app.G.thinking)", timeout=30000)
    return pg.evaluate("window.__app.G.moves.map(m=>m.san).join(' ')")
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for name,opt in DEV.items():
        ctx=b.new_context(**opt); pg=ctx.new_page(); ext=[]
        pg.on('pageerror', lambda e,n=name: errs.append(n+': '+str(e)))
        ctx.on('request', lambda r: ext.append(r.url) if not r.url.startswith(('http://127.0.0.1','blob:','data:')) else None)
        pg.goto(URL); pg.wait_for_timeout(500)
        eng=wait_engine(pg); eng=pg.evaluate('window.__app.Engine.label()')
        pg.wait_for_function("navigator.serviceWorker && navigator.serviceWorker.controller !== null || false", timeout=20000) if False else None
        pg.evaluate("navigator.serviceWorker.ready"); pg.reload(); pg.wait_for_timeout(500)
        ctrl=pg.evaluate("!!navigator.serviceWorker.controller")
        cached=pg.evaluate("caches.keys().then(async ks=>{const c=await caches.open(ks[0]); return {name:ks[0], n:(await c.keys()).length};})")
        man=pg.evaluate("fetch('manifest.webmanifest').then(r=>r.json())")
        sans=play(pg, 6, opt.get('has_touch',False))
        w=pg.evaluate("[document.documentElement.scrollWidth, innerWidth]")
        pg.screenshot(path='shots/pwa/%s_jogo.png'%name)
        # offline: desliga a rede, reabre o app do zero e joga com o Stockfish 18 do cache
        ctx.set_offline(True); pg.reload(); pg.wait_for_timeout(500)
        eng_off=wait_engine(pg); eng_off=pg.evaluate('window.__app.Engine.label()')
        sans_off=play(pg, 4, opt.get('has_touch',False))
        pg.screenshot(path='shots/pwa/%s_offline.png'%name)
        ctx.set_offline(False)
        res[name]=dict(engine=eng.strip(), sw_controla=ctrl, cache=cached, manifest_ok=man.get('display')=='standalone', partida=sans,
                       largura=w, offline_motor=eng_off.strip(), offline_partida=sans_off, externas=ext)
        ctx.close()
    # dois usuários em aparelhos diferentes ao mesmo tempo
    A=b.new_context(**DEV['android']); B=b.new_context(**DEV['iphone'])
    pa=A.new_page(); pb=B.new_page()
    for pg in (pa,pb): pg.goto(URL); wait_engine(pg)
    for pg in (pa,pb): pg.evaluate("localStorage.setItem('xadrez-treinador-v1-cfg', JSON.stringify({level:'iniciante',quality:'rapida'}))"); pg.reload(); wait_engine(pg)
    sa=play(pa,5,True); sb=play(pb,3,True)
    lab=[pg.evaluate("window.__app.Engine.label()") for pg in (pa,pb)]
    for pg in (pa,pb):
        (pg.click('#btn-resign'), pg.wait_for_timeout(300), pg.locator('#modal .dlg-a button.danger').click()) if not pg.evaluate('window.__app.G.over') else None; pg.wait_for_timeout(1500)
    res['motor_rotulo']=lab
    for pg in (pa,pb): pg.wait_for_function('window.__app.Store.games.length>0', timeout=300000)
    rt=[pg.evaluate('window.__app.Store.games[0].summary && window.__app.Store.games[0].summary.rating') for pg in (pa,pb)]; res['ratings']=rt
    ha=pa.evaluate("JSON.stringify(window.__app.Store.games.map(g=>g.moves.map(m=>m.san).join(' ')))"); hb=pb.evaluate("JSON.stringify(window.__app.Store.games.map(g=>g.moves.map(m=>m.san).join(' ')))")
    res['hist_A']=ha; res['hist_B']=hb; res['ls_A']=pa.evaluate("Object.keys(localStorage)")
    res['dois_usuarios']=dict(A=sa, B=sb, A_hist=len(json.loads(ha or '[]')), B_hist=len(json.loads(hb or '[]')),
                               partidas_independentes = sa!=sb)
    b.close()
finally: srv.terminate()
for k,v in res.items(): print(k, json.dumps(v, ensure_ascii=False))
print('ERROS:', errs or 'nenhum')
