# Auditoria completa das aulas no navegador, como um aluno: cada etapa é executada com cliques no tabuleiro.
# Confere: posição exibida = posição esperada, demonstrações (avançar/voltar), lances reconhecidos,
# lance errado recusado sem alterar o tabuleiro, navegação Anterior/Próximo e conclusão da aula.
import json, sys, time
from playwright.sync_api import sync_playwright
URL = 'file:///home/claude/xadrez/pwa/index.html'
only = sys.argv[1:]  # ids opcionais
JS_EXPECT = """(arg)=>{ const [lid,i,extra]=arg; const l=AcademyLogic.lesson(lid), s=l.steps[i], n=AcademyLogic.norm(s);
  return {t:s.t, fen:n.fen, errs:n.errs, ok:n.ok?Object.keys(n.ok):[], alt:n.alt?Object.keys(n.alt):[], bad:n.bad?Object.keys(n.bad):[], line:n.line||[], caps:(s.caps||[]).length, ans:n.ans||[], from:s.from, to:s.to, exc:!!s.exc, hasPos:!!(s.fen||s.pgn), opts:(s.opts||[]).map(o=>o[1]), engine:!!s.engine, task:!!s.task}; }"""
JS_BOARD = """()=>{ const a=new Array(64).fill(''); document.querySelectorAll('#lboard .sq').forEach(s=>{ const p=s.querySelector('.pc'); if(p) a[+s.dataset.sq]=p.dataset.p; }); return a.join(','); }"""
JS_FENBOARD = """(f)=>{ const g=new ChessCore.Game(f); return g.b.map(x=>x||'').join(','); }"""
JS_PLAY = """(arg)=>{ const [f,ucis]=arg; const g=new ChessCore.Game(f); const out=[]; for(const u of ucis){ const m=g.moveFromUci(u); if(!m) return null; g.make(m); out.push(g.fen()); } return out; }"""
JS_REACH = """(arg)=>{ const [f,from,to]=arg; const C=ChessCore; const start=new C.Game(f); const a=C.sqIndex(from), b=C.sqIndex(to);
  const key=(g,sq)=>sq; const q=[[start.fen(),a,[]]]; const seen={}; seen[a]=1;
  while(q.length){ const [fen,sq,path]=q.shift(); if(sq===b) return path; const g=new C.Game(fen);
    for(const m of g.moves()){ if(m.from!==sq) continue; if(seen[m.to]) continue; seen[m.to]=1; const g2=new C.Game(fen); g2.make(m); g2.makeNull(); q.push([g2.fen(),m.to,path.concat([C.uci(m)])]); } }
  return null; }"""
def sqi(name): return (8-int(name[1]))*8 + 'abcdefgh'.index(name[0])
res = []; problems = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 1360, 'height': 900})
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append('PAGEERR ' + str(e)))
    pg.goto(URL); pg.wait_for_timeout(1500)
    lessons = pg.evaluate("AcademyLogic.lessons.map(l=>[l.id,l.title,l.steps.length])")
    if only: lessons = [l for l in lessons if l[0] in only]
    def board(): return pg.evaluate(JS_BOARD)
    def fenboard(f): return pg.evaluate(JS_FENBOARD, f)
    def fb():
        loc = pg.locator('#ac-lesson-side .fb')
        return (loc.first.get_attribute('class') or '', loc.first.inner_text()) if loc.count() else ('', '')
    def click(sq): pg.click('#lboard .sq[data-sq="%d"]' % sq)
    def domove(u):
        click(sqi(u[:2])); click(sqi(u[2:4]))
        if len(u) > 4:
            pg.wait_for_timeout(150); pg.click('#lpromo button[data-p="%s"]' % u[4])
    def nextb(): return pg.locator('#ls-next')
    for lid, title, nsteps in lessons:
        bad = []
        pg.evaluate("(id)=>{ document.querySelector('.nav [data-view=\"academy\"]').click(); }", lid)
        pg.wait_for_timeout(150)
        pg.evaluate("(id)=>{ const b=document.createElement('button'); b.dataset.open=id; }", lid)
        # abre a aula pelo próprio app
        pg.evaluate("(id)=>{ window.__open=id; }", lid)
        loc = pg.locator('#ac-home [data-open="%s"]' % lid)
        if loc.count(): loc.first.click()
        else: bad.append('não encontrei o botão da aula'); problems.append((lid, bad)); continue
        pg.wait_for_timeout(250)
        prev_end = None; last_pos_end = None
        for i in range(nsteps):
            e = pg.evaluate(JS_EXPECT, [lid, i, None])
            if e['errs']: bad.append('#%d dados: %s' % (i, e['errs']))
            start = e['fen']
            if e['exc'] and not e['hasPos'] and last_pos_end: start = last_pos_end
            if board() != fenboard(start): bad.append('#%d (%s) posição exibida difere da esperada' % (i, e['t']))
            t = e['t']; end = start
            if t == 'demo':
                fens = pg.evaluate(JS_PLAY, [start, e['line']])
                if e['caps'] and e['caps'] != len(e['line']): bad.append('#%d demo: %d legendas para %d lances' % (i, e['caps'], len(e['line'])))
                for k, f in enumerate(fens):
                    pg.click('#dm-next'); pg.wait_for_timeout(60)
                    if board() != fenboard(f): bad.append('#%d demo lance %d: tabuleiro não corresponde' % (i, k + 1)); break
                if fens:
                    pg.click('#dm-prev'); pg.wait_for_timeout(60)
                    exp = fens[-2] if len(fens) > 1 else start
                    if board() != fenboard(exp): bad.append('#%d demo: voltar não restaura a posição' % i)
                    pg.click('#dm-next'); pg.wait_for_timeout(60)
                    end = fens[-1]
            elif t == 'move':
                # 1) lance errado (da lista "bad", resposta imediata) não pode alterar o tabuleiro
                if e['bad']:
                    domove(e['bad'][0]); pg.wait_for_timeout(250)
                    c, txt = fb()
                    if 'bad' not in c: bad.append('#%d lance errado %s sem retorno de erro' % (i, e['bad'][0]))
                    if board() != fenboard(start): bad.append('#%d lance errado alterou o tabuleiro' % i)
                # 2) lance certo pelo tabuleiro
                u = e['ok'][0]
                domove(u); pg.wait_for_timeout(450)
                c, txt = fb()
                after = pg.evaluate(JS_PLAY, [start, [u]])[0]
                if 'ok' not in c: bad.append('#%d lance correto %s não reconhecido (%s)' % (i, u, txt[:60]))
                if board() != fenboard(after): bad.append('#%d tabuleiro não mostra o lance %s' % (i, u))
                if nextb().is_disabled(): bad.append('#%d "Próximo" continua bloqueado após acertar' % i)
                end = after
            elif t == 'seq':
                f = start; ok = True
                for k in range(0, len(e['line']), 2):
                    domove(e['line'][k]); pg.wait_for_timeout(250)
                    if k + 1 < len(e['line']): pg.wait_for_timeout(1300)
                fens = pg.evaluate(JS_PLAY, [start, e['line']]); end = fens[-1]
                c, txt = fb()
                if 'ok' not in c: bad.append('#%d sequência não concluída (%s)' % (i, txt[:60]))
                if board() != fenboard(end): bad.append('#%d sequência: tabuleiro final difere' % i)
            elif t == 'reach':
                path = pg.evaluate(JS_REACH, [start, e['from'], e['to']])
                if not path: bad.append('#%d rota impossível' % i)
                else:
                    for u in path: domove(u); pg.wait_for_timeout(250)
                    pg.wait_for_timeout(300)
                    c, txt = fb()
                    if 'ok' not in c and 'info' not in c: bad.append('#%d alcançar casa não reconhecido' % i)
            elif t == 'quiz':
                k = e['opts'].index(True)
                pg.locator('#ac-lesson-side .qopt').nth(k).click(); pg.wait_for_timeout(150)
                c, txt = fb()
                if 'ok' not in c: bad.append('#%d resposta certa do quiz não aceita' % i)
            elif t == 'click':
                for a in e['ans']: click(sqi(a)); pg.wait_for_timeout(40)
                if pg.locator('#ck-go').count(): pg.click('#ck-go')
                pg.wait_for_timeout(150)
                c, txt = fb()
                if 'ok' not in c: bad.append('#%d clique nas casas certas não aceito (%s)' % (i, txt[:60]))
            if nextb().is_disabled(): bad.append('#%d não é possível avançar' % i); break
            # navegação: voltar e retornar mantendo a etapa resolvida
            if i > 0:
                pg.click('#ls-prev'); pg.wait_for_timeout(120)
                if nextb().is_disabled():
                    bad.append('#%d ao voltar para a etapa anterior, "Próximo" fica bloqueado (é preciso refazer)' % (i - 1))
                    if pg.locator('#ls-sol').count(): pg.click('#ls-sol'); pg.wait_for_timeout(150)
                    elif pg.locator('#ac-lesson-side .qopt').count(): pg.evaluate("()=>{}")
                if nextb().is_disabled():
                    q = pg.evaluate(JS_EXPECT, [lid, i - 1, None])
                    if q['t'] == 'quiz': pg.locator('#ac-lesson-side .qopt').nth(q['opts'].index(True)).click(); pg.wait_for_timeout(100)
                pg.click('#ls-next'); pg.wait_for_timeout(120)
                if t in ('move', 'seq', 'reach', 'click', 'quiz') and nextb().is_disabled():
                    bad.append('#%d ao retornar, a etapa já resolvida perdeu o estado' % i)
                    if pg.locator('#ls-sol').count(): pg.click('#ls-sol'); pg.wait_for_timeout(150)
                    elif t == 'quiz': pg.locator('#ac-lesson-side .qopt').nth(e['opts'].index(True)).click(); pg.wait_for_timeout(100)
            prev_end = end
            if e['hasPos'] or t == 'demo': last_pos_end = end
            if nextb().is_disabled(): bad.append('#%d travou' % i); break
            nextb().click(); pg.wait_for_timeout(200)
        done = pg.locator('#ac-lesson-side h2').inner_text()
        if 'concluída' not in done.lower(): bad.append('aula não chegou à tela de conclusão (%s)' % done[:50])
        res.append((lid, nsteps, bad))
        print(('OK   ' if not bad else 'FALHA') + ' %-16s %2d etapas  %s' % (lid, nsteps, ' | '.join(bad[:4])), flush=True)
        pg.click('#ls-back') if pg.locator('#ls-back').count() else None
    b.close()
nf = [r for r in res if r[2]]
print('\nAULAS: %d | aprovadas: %d | com problemas: %d | erros JS: %s' % (len(res), len(res) - len(nf), len(nf), errs or 'nenhum'))
json.dump([{'id': r[0], 'etapas': r[1], 'problemas': r[2]} for r in res], open('audit_ui_lessons.json', 'w'), ensure_ascii=False, indent=1)
