# Auditoria de celular: percorre todas as telas em tamanhos de iPhone e aponta rolagem horizontal e alvos de toque pequenos
import subprocess, time, json, sys
from playwright.sync_api import sync_playwright
PORT=8772
srv=subprocess.Popen(['python3','-m','http.server',str(PORT),'--bind','127.0.0.1'],cwd='/home/claude/xadrez',stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
URL='http://127.0.0.1:%d/index.html'%PORT
SIZES=[('iphone13',390,844),('iphoneSE',375,667)] if len(sys.argv)<2 else [(sys.argv[1],int(sys.argv[2]),int(sys.argv[3]))]
sans='e4 Nf6 Nf3 e5 Nc3 Na6 Bxa6 bxa6 d4 c5 dxe5 Rb8 exf6 gxf6 Bf4 Rxb2 Nd5 Be7 Nxe7 Qxe7 O-O Qf8 e5 Rb4'.split()
JS_OVER="""()=>{ const W=document.documentElement.clientWidth; const out=[]; 
  document.querySelectorAll('body *').forEach(e=>{ if(!e.offsetParent && getComputedStyle(e).position!=='fixed') return; const r=e.getBoundingClientRect(); if(r.width===0) return;
    if(r.right>W+1 || r.left<-1){ let p=e.parentElement, clipped=false; while(p&&p!==document.body){ const cs=getComputedStyle(p); if(/(auto|scroll|hidden)/.test(cs.overflowX)){ const pr=p.getBoundingClientRect(); if(pr.right<=W+1&&pr.left>=-1){clipped=true;break;} } p=p.parentElement; }
      if(!clipped) out.push((e.id?'#'+e.id:'')+'.'+String(e.className).split(' ').slice(0,2).join('.')+' ['+e.tagName.toLowerCase()+'] right='+Math.round(r.right)); } });
  return {sw:document.documentElement.scrollWidth, W, over:out.slice(0,8)}; }"""
JS_TAP="""()=>{ const small=[]; document.querySelectorAll('button, a, select, input[type=checkbox], .sq').forEach(e=>{ if(!e.offsetParent) return; const r=e.getBoundingClientRect(); if(r.width===0) return; if(e.classList.contains('sq')) return; if(r.height<32||r.width<32) small.push((e.id||e.className||e.tagName).toString().slice(0,30)+' '+Math.round(r.width)+'x'+Math.round(r.height)); }); return small.slice(0,10); }"""
res={}
def check(pg, name, tag):
    pg.wait_for_timeout(350)
    o=pg.evaluate(JS_OVER); t=pg.evaluate(JS_TAP)
    ok = o['sw']<=o['W']
    res[tag+':'+name]={'ok':ok,'sw':o['sw'],'over':o['over'],'small':t}
    print(('OK   ' if ok else 'ROLA ')+'%-10s %-26s largura %d/%d %s' % (tag, name, o['sw'], o['W'], ('| '+'; '.join(o['over'][:3])) if not ok else ''))
    pg.screenshot(path='shots/m/%s_%s.png'%(tag,name), full_page=False)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for tag,w,h in SIZES:
        ctx=b.new_context(viewport={'width':w,'height':h}, device_scale_factor=3, is_mobile=True, has_touch=True, user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
        pg=ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(URL); pg.wait_for_timeout(800)
        rec=pg.evaluate("""(sans)=>{ const g=new ChessCore.Game(); const moves=sans.map(s=>{const m=g.moveFromInput(s); const r={uci:ChessCore.uci(m),san:g.san(m),t:1000}; g.make(m); return r;});
          return {id:'gm1',kind:'game',date:Date.now(),moves,startFen:ChessCore.START,userColor:'w',result:'*',reason:'',clock:{enabled:false},levelLabel:'Teste',hints:0,takebacks:0}; }""", sans)
        pg.evaluate("(r)=>{ localStorage.setItem('xadrez-treinador-v1', JSON.stringify([r])); localStorage.setItem('xadrez-treinador-v1-cfg', JSON.stringify({quality:'rapida'})); }", rec)
        pg.reload(); pg.wait_for_timeout(1500)
        check(pg,'inicio',tag)
        pg.click('.nav [data-view="academy"]'); check(pg,'academia',tag)
        pg.click('#ac-home [data-open="m2-dama"]'); check(pg,'aula_demo',tag)
        pg.click('#ls-next'); check(pg,'aula_exercicio',tag)
        pg.click('#ls-back'); pg.click('[data-actab="professor"]:visible'); pg.wait_for_timeout(5000); check(pg,'professor',tag); pg.click('#tp-back'); pg.wait_for_timeout(300)
        pg.click('[data-actab="aberturas"]:visible'); check(pg,'biblioteca',tag)
        pg.click('.opcard[data-opening="italiana"]'); pg.click('#op-ctrl [data-a="next"]'); check(pg,'abertura',tag)
        pg.click('[data-actab="comparar"]:visible'); check(pg,'comparar',tag)
        pg.click('[data-actab="conceitos"]:visible'); check(pg,'conceitos',tag)
        pg.click('[data-concept="garfo"]:visible'); check(pg,'conceito',tag)
        pg.click('.nav [data-view="home"]'); pg.wait_for_timeout(300)
        pg.click('#btn-start'); pg.wait_for_timeout(1500); check(pg,'partida',tag)
        pg.click('.nav [data-view="train"]'); check(pg,'treino',tag)
        pg.click('.nav [data-view="history"]'); check(pg,'historico',tag)
        pg.click('.nav [data-view="analysis"]'); check(pg,'analise_inicio',tag)
        pg.click('#btn-settings'); check(pg,'config',tag); pg.click('#modal .dlg-a .btn.primary')
        # análise de partida
        pg.click('.nav [data-view="home"]'); pg.wait_for_timeout(300)
        pg.click('[data-review="gm1"]')
        for i in range(400):
            if pg.locator('#an-content .tabs').count(): break
            pg.wait_for_timeout(500)
        check(pg,'analise_painel',tag)
        for tb in ['gm','lances','diag','plano','pgn']:
            pg.click('#an-content .tab[data-tab="%s"]'%tb); check(pg,'analise_'+tb,tag)
        pg.click('#an-content .tab[data-tab="gm"]'); pg.wait_for_timeout(300)
        if pg.locator('[data-gmopen="0"]').count(): pg.click('[data-gmopen="0"]'); pg.wait_for_timeout(800); check(pg,'analise_gm_comparacao',tag)
        print('   erros JS:', errs or 'nenhum')
        ctx.close()
    b.close()
finally: srv.terminate()
json.dump(res, open('mobile_audit.json','w'), ensure_ascii=False, indent=1)
