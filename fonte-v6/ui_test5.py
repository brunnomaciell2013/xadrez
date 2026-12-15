# Testes do Professor com o Stockfish embutido (servidor local), sem Stockfish e na versão offline
import subprocess, time
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8765','--bind','127.0.0.1'],cwd='/home/claude/xadrez',stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
URL='http://127.0.0.1:8765/index.html'
def sq(n): return (8-int(n[1]))*8+"abcdefgh".index(n[0])
errs=[]
def watch(pg):
    pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e)))
    pg.on('console', lambda m: errs.append('CONSOLE '+m.text) if m.type=='error' and 'stockfish.asm.js' not in m.text and 'ERR_FAILED' not in m.text else None)
def wait_text(pg, sel, txt, ms=30000):
    t=0
    while t<ms:
        try:
            if txt in pg.inner_text(sel): return True
        except Exception: pass
        pg.wait_for_timeout(250); t+=250
    return False
def teacher_fen(pg, fen):
    pg.click('#tp-fen'); pg.wait_for_timeout(200); pg.fill('#fen-in', fen); pg.click('.dlg-a .btn.primary'); pg.wait_for_timeout(300)
    ok=wait_text(pg,'#tp-status','concluída',30000) or wait_text(pg,'#tp-status','provisória',1000)
    return pg.inner_text('#ac-teacher-side')
def summary(txt):
    lines=[l for l in txt.split('\n') if l.strip()]
    keep=[l for l in lines if l.startswith(('A)','B)','C)','Análise','Recomendação','Jogam'))]
    idx=[i for i,l in enumerate(lines) if l.startswith(('A)','B)'))]
    out=[]
    for i in idx[:2]: out.append(lines[i]+' '+(lines[i+1] if i+1<len(lines) else ''))
    return ' | '.join(keep[:3]+out)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':1360,'height':900}); pg=ctx.new_page(); watch(pg)
    pg.goto(URL)
    print('1. Stockfish embutido:', 'carregado' if wait_text(pg,'#engine-badge','Stockfish carregado',30000) else 'FALHOU', '|', pg.get_attribute('#engine-badge','title'))
    pg.click('.nav [data-view="academy"]'); pg.wait_for_timeout(300)
    pg.click('#ac-teacher-btn')
    seen_run = wait_text(pg,'#tp-status','andamento',5000)
    wait_text(pg,'#tp-status','concluída',30000)
    t=pg.inner_text('#ac-teacher-side'); print('2. posição inicial: indicador "em andamento" visto:', seen_run); print('   ', summary(t)); pg.screenshot(path='shots/v4_prof_start.png', full_page=True)
    print('    C)', [l for l in t.split('\n') if 'aceitáveis' in l][:1], '| comparação:', ('Comparando' in t))
    tests=[('tática: garfo de cavalo','r3k3/pp6/8/3N4/8/8/PP6/4K3 w - - 0 1'),
           ('defesa: ameaça Dxf7#','r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3'),
           ('contraintuitiva: sacrifício de dama (mate abafado)','6rk/6pp/7N/8/8/1Q6/6PP/6K1 w - - 0 1'),
           ('abertura: Ruy López 3...a6','r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4'),
           ('abertura: Gambito da Dama 2...e6','rnbqkbnr/ppp2ppp/4p3/3p4/2PP4/8/PP2PPPP/RNBQKBNR w KQkq - 0 3'),
           ('defensiva: ameaça Ta1#','r5k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 1')]
    for name,fen in tests:
        t=teacher_fen(pg,fen); print('3.',name,'→',summary(t))
    pg.screenshot(path='shots/v4_prof_tactic.png', full_page=True)
    # explicações nível intermediário
    pg.click('#tp-lvl'); pg.wait_for_timeout(500); wait_text(pg,'#tp-status','concluída',30000); t=pg.inner_text('#ac-teacher-side')
    print('4. nível intermediário:', [l for l in t.split('\n') if l.strip().startswith(('Espaço','Iniciativa','Coordenação','Desenvolvimento','Estrutura','Casas'))][:4])
    pg.click('#tp-lvl'); pg.wait_for_timeout(200)
    # lance do usuário no professor
    teacher_fen(pg,'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3')
    pg.click('#pboard .sq[data-sq="%d"]'%sq('g8')); pg.click('#pboard .sq[data-sq="%d"]'%sq('f6')); wait_text(pg,'#ac-teacher-side .fb','perda',20000)
    print('5. usuário joga Cf6??:', pg.locator('#ac-teacher-side .fb').first.inner_text()[:220].replace('\n',' '))
    pg.click('#tp-back'); pg.wait_for_timeout(300)
    # aula com avaliação do Stockfish pré-calculada
    pg.click('[data-open="m5-mate"]'); pg.wait_for_timeout(300)
    pg.locator('#ac-lesson-side .chc', has_text='De7').click(); pg.wait_for_timeout(500)
    print('6. aula m5-mate, De7:', pg.inner_text('#ac-lesson-side .fb')[:300].replace('\n',' '))
    pg.screenshot(path='shots/v4_lesson_sf.png', full_page=True)
    b.close()
    # sem Stockfish
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':1360,'height':900}); ctx.route('**/stockfish*', lambda r: r.abort()); pg=ctx.new_page(); watch(pg)
    pg.goto(URL); wait_text(pg,'#engine-badge','indisponível',20000)
    print('7. sem Stockfish:', pg.inner_text('#engine-badge'), '|', pg.get_attribute('#engine-badge','title'))
    pg.click('.nav [data-view="academy"]'); pg.wait_for_timeout(300); pg.click('#ac-teacher-btn'); wait_text(pg,'#tp-status','provisória',20000)
    t=pg.inner_text('#ac-teacher-side'); print('   professor:', summary(t)[:400])
    pg.screenshot(path='shots/v4_prof_nosf.png', full_page=True)
    b.close()
    # versão offline (arquivo único, file://)
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg=b.new_page(); watch(pg); reqs=[]
    pg.on('request', lambda r: reqs.append(r.url) if not r.url.startswith(('file:','blob:','data:')) else None)
    pg.goto('file:///home/claude/xadrez/xadrez-com-treinador.html')
    print('8. offline (file://):', 'Stockfish carregado' if wait_text(pg,'#engine-badge','Stockfish carregado',40000) else 'FALHOU', '| requisições externas:', reqs or 'nenhuma')
    pg.click('.nav [data-view="academy"]'); pg.wait_for_timeout(300); pg.click('#ac-teacher-btn'); wait_text(pg,'#tp-status','concluída',30000)
    print('   professor offline:', summary(pg.inner_text('#ac-teacher-side'))[:200])
    b.close()
finally:
    srv.terminate()
print('ERROS:', errs if errs else 'nenhum')
