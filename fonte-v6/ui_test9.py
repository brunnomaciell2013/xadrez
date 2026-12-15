# Progresso da Academia através de "atualizações": nuvem simulada (window.claude) com atraso, navegador novo sem dados locais
import json
from playwright.sync_api import sync_playwright
URL='file:///home/claude/xadrez/index.html'
done14=['m1-tabuleiro','m1-pecas','m1-valor','m1-xeque','m1-roque','m1-enpassant','m1-promocao','m1-especiais','m1-partida','m2-desenvolver','m2-centro','m2-rei','m2-roque','m2-mesma-peca']
prog={k:{'attempts':1,'done':True,'ex':{'first':1,'n':1},'why':{'n':1,'ok':1},'last':1794672293723} for k in done14}
meta={'kind':'meta','id':'meta-treino','training':{},'academy':{'prog':prog,'log':[{'date':1794672293723+i,'id':k,'exN':1,'exFirst':1,'whyN':1,'whyOk':1,'mastery':1} for i,k in enumerate(done14)]},'updated':1794673389621}
MOCK = """(()=>{ const DELAY=%d; const KEY='mockcloud';
  if(!sessionStorage.getItem(KEY)) sessionStorage.setItem(KEY, JSON.stringify({'meta-treino': %s}));
  const load=()=>JSON.parse(sessionStorage.getItem(KEY)); const save=(o)=>sessionStorage.setItem(KEY, JSON.stringify(o));
  const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
  const col={ get: async()=>{ await wait(DELAY); const o=load(); return {docs:Object.keys(o).map(k=>({id:k,data:()=>JSON.parse(JSON.stringify(o[k]))}))}; },
    doc:(id)=>({ set: async(v)=>{ await wait(50); const o=load(); o[id]=JSON.parse(JSON.stringify(v)); save(o); },
                 get: async()=>{ await wait(50); const o=load(); return {exists:!!o[id], data:()=>o[id]?JSON.parse(JSON.stringify(o[id])):undefined}; },
                 delete: async()=>{ const o=load(); delete o[id]; save(o); } }) };
  window.claude={ use: async(k)=>{ await wait(300); if(k==='user') return {id: async()=>'u_teste'}; if(k==='db') return {collection:()=>col}; return null; } };
})();"""
def cloud(pg): return json.loads(pg.evaluate("sessionStorage.getItem('mockcloud')"))
def ndone(m): return sum(1 for v in m['academy']['prog'].values() if v.get('done'))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    errs=[]
    # A) "versão nova": navegador sem dados locais, conta com 14 aulas; a conta demora 2 s para responder
    ctx=b.new_context(); ctx.add_init_script(MOCK % (2000, json.dumps(meta)))
    pg=ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(400)
    pg.click('.nav [data-view="academy"]'); pg.wait_for_timeout(200)
    print('A) logo ao abrir:', pg.inner_text('.syncln'), '|', pg.inner_text('.ac-top p.sm >> nth=1')[:60])
    pg.wait_for_timeout(3500)
    print('   depois de carregar a conta:', pg.inner_text('.syncln')[:40], '|', [l for l in pg.inner_text('.ac-top').split('\n') if 'aulas concluídas' in l][0][:90])
    # B) aluno conclui uma aula ANTES de a conta responder (atraso de 8 s), em outra "versão" (navegador vazio)
    ctx2=b.new_context(); ctx2.add_init_script(MOCK % (8000, json.dumps(meta)))
    pg2=ctx2.new_page(); pg2.on('pageerror', lambda e: errs.append(str(e)))
    pg2.goto(URL); pg2.wait_for_timeout(300)
    pg2.click('.nav [data-view="academy"]'); pg2.wait_for_timeout(200)
    pg2.click('#ac-home [data-open="m2-dama"]'); pg2.wait_for_timeout(200)
    L=lambda s: pg2.locator('#ac-lesson-side '+s)
    for i in range(4): L('#ls-next').click() if not L('#ls-next').is_disabled() else (L('#ls-sol').click() if L('#ls-sol').count() else L('.qopt').nth(0).click()); pg2.wait_for_timeout(150)
    for i in range(6):
        if 'concluída' in L('h2').inner_text().lower(): break
        if L('#ls-next').is_disabled():
            if L('#ls-sol').count(): L('#ls-sol').click()
            elif L('.qopt').count(): L('.qopt').nth(0).click()
            pg2.wait_for_timeout(150)
        L('#ls-next').click(); pg2.wait_for_timeout(150)
    print('B) aula concluída antes de a conta carregar:', L('h2').inner_text()[:50])
    pg2.wait_for_timeout(9000)
    c=cloud(pg2); print('   conta depois de sincronizar: %d aulas concluídas (esperado 15) | m2-dama na conta: %s' % (ndone(c['meta-treino']), 'm2-dama' in c['meta-treino']['academy']['prog']))
    # C) recarrega (simula reabrir / nova atualização, sem dados locais)
    pg2.evaluate("localStorage.clear()"); pg2.reload(); pg2.wait_for_timeout(300)
    pg2.click('.nav [data-view="academy"]'); pg2.wait_for_timeout(9500)
    print('C) reaberto sem dados locais:', [l for l in pg2.inner_text('.ac-top').split('\n') if 'aulas concluídas' in l][0][:90])
    # D) sem conta (arquivo offline): indicador correto
    ctx3=b.new_context(); pg3=ctx3.new_page(); pg3.goto(URL); pg3.wait_for_timeout(11000); pg3.click('.nav [data-view="academy"]'); pg3.wait_for_timeout(300)
    print('D) sem conta:', pg3.inner_text('.syncln')[:80])
    b.close()
print('ERROS:', errs or 'nenhum')
