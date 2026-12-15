  // =====================================================================
  // ACADEMIA DE XADREZ (interface) — inserida no escopo do app pelo build
  // =====================================================================
  var AL = AcademyLogic;
  var lboard, pboard;
  var LP = null;   // aula em andamento
  var TP = null;   // Professor de jogadas
  function acProg() { var a = Store.meta.academy || (Store.meta.academy = { prog: {}, log: [] }); a.prog = a.prog || {}; a.log = a.log || []; return a; }
  function md(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); }
  function sqs(list) { return (list || []).map(function (x) { return typeof x === 'number' ? x : C.sqIndex(x); }); }
  var ACOL = { g: 'best', r: 'bad', b: 'var', y: 'played', p: 'threat' };
  function arrowsOf(list) { return (list || []).map(function (a) { return { from: C.sqIndex(a[0]), to: C.sqIndex(a[1]), color: ACOL[a[2] || 'b'] || 'var' }; }); }
  function sideName(fen) { return fen.split(' ')[1] === 'w' ? 'brancas' : 'pretas'; }

  // ---------- tela principal da Academia ----------
  function renderAcademy() {
    $('#ac-lesson').hidden = true; $('#ac-teacher').hidden = true; $('#ac-lib').hidden = true; $('#ac-home').hidden = false;
    stopLessonTimers(); if (typeof stopViewers === 'function') stopViewers();
    var prog = acProg().prog, lv = AL.level(prog), next = AL.nextLesson(prog), review = AL.reviewList(prog);
    var tags = {}; Store.games.slice(-5).forEach(function (g) { var t = g.summary && g.summary.tagCount || {}; Object.keys(t).forEach(function (k) { tags[k] = (tags[k] || 0) + t[k]; }); });
    var rec = AL.recommend(tags, prog, 3);
    var steps = AL.LEVELS.map(function (l, i) { return '<div class="lv' + (i < lv.index ? ' done' : (i === lv.index ? ' cur' : '')) + '"><span>' + (i + 1) + '</span><small>' + esc(l) + '</small></div>'; }).join('');
    var html = acTabs('aulas') + '<div class="ac-top card">' +
      '<div class="ac-head"><div><h2>Academia de Xadrez</h2><p class="muted sm">Aulas interativas do zero ao avançado. Tudo funciona offline e não consome tokens.</p></div>' +
      '<div class="ac-btns">' + (next ? '<button class="btn primary" data-open="' + next.id + '">' + (lv.done ? 'Continuar' : 'Começar') + ': ' + esc(next.title) + ' →</button>' : '<span class="badge c-excelente"><b>✓</b> todas as aulas concluídas</span>') + '<button class="btn" id="ac-teacher-btn">🎓 Professor de jogadas</button></div></div>' +
      '<div class="levels">' + steps + '</div>' +
      '<p class="sm syncln">' + (!Store.synced ? '<span class="spin"></span> Carregando o seu progresso salvo na conta…' : (Store.mode === 'nuvem' ? '☁ Progresso salvo na sua conta: continua igual depois das atualizações do aplicativo e em outros aparelhos.' : '💾 Progresso salvo só neste navegador. Para levá-lo a outra versão ou aparelho, use ⚙ Configurações › Fazer backup / Restaurar backup.')) + '</p>' +
      '<p class="sm">Seu nível na Academia: <b>' + esc(lv.label) + '</b> · ' + lv.done + ' de ' + lv.total + ' aulas concluídas · domínio médio ' + Math.round(lv.avg * 100) + '%.' + (lv.next ? ' Para chegar a <b>' + esc(lv.next.label) + '</b>: ' + esc(lv.next.req) : '') + '</p>' +
      '<p class="sm muted">O domínio de cada aula combina acertar os exercícios de primeira com responder corretamente às perguntas sobre o motivo das jogadas.</p><p class="sm">Encontrou algo errado numa aula? Use <b>⚑ Informar erro</b> dentro dela. <button class="lnk sm" data-reports>Ver meus relatos<span data-repcount></span></button></p></div>';
    if (rec.length || review.length) {
      html += '<div class="cards2">';
      if (rec.length) html += '<div class="card"><h4>Recomendado pelas suas partidas</h4>' + rec.map(function (r) { return '<p><button class="lnk" data-open="' + r.lesson.id + '">' + esc(r.lesson.title) + '</button><br><small class="muted">Ligado a erros recentes: ' + r.reasonTags.map(function (t) { return esc((Coach.CONCEPTS[t] || { t: t }).t); }).join(', ') + '</small></p>'; }).join('') + '</div>';
      if (review.length) html += '<div class="card"><h4>Para revisar</h4>' + review.slice(0, 5).map(function (l) { return '<p><button class="lnk" data-open="' + l.id + '">' + esc(l.title) + '</button> <small class="muted">domínio ' + Math.round(AL.mastery(prog[l.id]) * 100) + '%</small></p>'; }).join('') + '</div>';
      html += '</div>';
    }
    html += '<div class="mods">' + AL.modules.map(function (m) {
      var st = AL.moduleStats(prog, m);
      return '<div class="mod card"><div class="mod-h"><div><span class="mod-n">Módulo ' + m.id + '</span><h3>' + esc(m.title) + '</h3><p class="sm muted">' + esc(m.desc) + '</p></div><div class="mod-p"><b>' + st.done + '/' + st.total + '</b><small>aulas</small></div></div>' +
        '<div class="pbar"><i style="width:' + st.pct + '%"></i></div><p class="sm muted">' + st.mastered + ' dominada(s)</p>' +
        '<ul class="les">' + m.lessons.map(function (l) {
          var p = prog[l.id], ms = AL.mastery(p), ic = !p || !p.done ? '○' : (ms >= 0.6 ? '✓' : '◐'), cl = !p || !p.done ? '' : (ms >= 0.6 ? ' ok' : ' half');
          return '<li><button class="les-b' + cl + '" data-open="' + l.id + '"><span class="ic">' + ic + '</span><span class="lt">' + esc(l.title) + '<small>' + esc(l.sum || '') + '</small></span>' + (p && p.done ? '<span class="lm">' + Math.round(ms * 100) + '%</span>' : '') + '</button></li>';
        }).join('') + '</ul></div>';
    }).join('') + '</div>';
    var log = acProg().log.slice(-8).reverse();
    if (log.length) html += '<div class="card" style="margin-top:16px"><h4>Histórico de aulas</h4><table class="tbl"><thead><tr><th>Data</th><th>Aula</th><th>Exercícios de primeira</th><th>Perguntas "por quê"</th><th>Domínio</th></tr></thead><tbody>' + log.map(function (e) { var l = AL.lesson(e.id); return '<tr><td>' + fmtDate(e.date) + '</td><td>' + esc(l ? l.title : e.id) + '</td><td>' + (e.exN ? e.exFirst + '/' + e.exN : '—') + '</td><td>' + (e.whyN ? e.whyOk + '/' + e.whyN : '—') + '</td><td>' + Math.round(e.mastery * 100) + '%</td></tr>'; }).join('') + '</tbody></table></div>';
    $('#ac-home').innerHTML = html;
    $$('[data-open]', $('#ac-home')).forEach(function (b) { b.onclick = function () { openLesson(b.dataset.open); }; });
    updateReportBadges();
    bindTabs($('#ac-home'));
    var tb = $('#ac-teacher-btn'); if (tb) tb.onclick = function () { openTeacher(); };
  }

  // ---------- reprodutor de aulas ----------
  function openLesson(id) {
    var l = AL.lesson(id); if (!l) return;
    show('academy');
    stopLessonTimers();
    LP = { lesson: l, i: 0, st: null, stats: { exN: 0, exFirst: 0, whyN: 0, whyOk: 0 }, done: {} };
    $('#ac-home').hidden = true; $('#ac-teacher').hidden = true; $('#ac-lib').hidden = true; $('#ac-lesson').hidden = false; stopViewers();
    startStep();
    window.scrollTo(0, 0);
  }
  function stopLessonTimers() { if (LP && LP.timer) { clearInterval(LP.timer); LP.timer = null; } if (LP && LP.to) { clearTimeout(LP.to); LP.to = null; } }
  function curStep() { return LP.lesson.steps[LP.i]; }
  function startStep() {
    stopLessonTimers();
    var s = curStep(), n = AL.norm(s);
    var fen0 = n.fen;
    if (s.exc && !s.fen && !s.pgn) { // exceção: usa o tabuleiro da última etapa que tinha posição
      for (var j = LP.i - 1; j >= 0; j--) { var pj = LP.lesson.steps[j]; if (pj.fen || pj.pgn || pj.t === 'demo') { fen0 = (LP.done[j] && LP.done[j].fen) || AL.norm(pj).fen; break; } }
    }
    var g = new C.Game(fen0);
    LP.st = { g: g, g0: fen0, hist: [], lastTry: null, tries: 0, solved: false, msg: '', kind: '', arrows: arrowsOf(s.arrows), rings: sqs(s.marks), hl: sqs(s.hl), sel: [], k: 0, count: 0, answered: null };
    // etapa já resolvida nesta aula: volta exatamente como estava (o aluno não precisa refazer para avançar)
    var sv = LP.done[LP.i];
    if (sv && sv.hist) sv.hist = sv.hist.slice();
    if (sv && !LP.redo) { Object.keys(sv).forEach(function (key) { LP.st[key] = key === 'sel' || key === 'picked' || key === 'last' ? (sv[key] ? sv[key].slice() : sv[key]) : sv[key]; }); LP.st.g = new C.Game(sv.fen); LP.st.restored = true; }
    LP.redo = false;
    lboard.setOrientation(s.orient || ((s.t === 'move' || s.t === 'seq' || s.t === 'reach') ? g.turn : 'w'));
    drawLesson();
  }
  function drawLessonBoard() {
    var s = curStep(), st = LP.st, g = st.g;
    var interactive = (s.t === 'move' || s.t === 'seq' || s.t === 'reach') && !st.solved && !st.busy;
    lboard.clickMode = s.t === 'click' && !st.solved;
    lboard.interactive = interactive || lboard.clickMode;
    lboard.el.classList.toggle('live', lboard.interactive);
    lboard.sel = null; lboard.targets = [];
    var hl = {};
    if (st.last) hl.last = st.last;
    if (g.inCheck()) hl.check = g.kings[g.turn];
    var rings = st.rings.slice();
    if (st.showHint && st.hintSq !== undefined) rings.push(st.hintSq);
    if (s.t === 'reach') rings.push(C.sqIndex(s.to));
    lboard.set(g.b, hl, st.arrows, { rings: rings, hl: st.hl, selsq: st.sel, badge: st.badge });
  }
  function drawLesson() {
    var l = LP.lesson, s = curStep(), st = LP.st, n = AL.norm(s);
    drawLessonBoard();
    var total = l.steps.length;
    var dots = l.steps.map(function (x, i) { return '<span class="dot2' + (i < LP.i ? ' done' : (i === LP.i ? ' cur' : '')) + '" title="Etapa ' + (i + 1) + '"></span>'; }).join('');
    var mod = AL.modules.filter(function (m) { return m.id === l.mod; })[0];
    var body = '';
    var kindLabel = { info: 'Explicação', demo: 'Demonstração', move: 'Exercício', seq: 'Combinação', quiz: 'Pergunta', click: 'Exercício', reach: 'Exercício' }[s.t];
    if (s.pgn && String(s.pgn).trim()) body += '<p class="sm muted posfrom">Posição depois de: <b>' + esc(lineText(null, String(s.pgn).trim().split(/\s+/))) + '</b></p>';
    if (s.text) body += '<p class="ltext">' + md(s.text) + '</p>';
    if (s.t === 'demo') {
      var line = n.line || [];
      body += '<div class="demo"><div class="row"><button class="btn sm" id="dm-prev">◀</button><button class="btn sm primary" id="dm-play">' + (LP.timer ? '⏸ Pausar' : (st.k >= line.length ? '↺ Repetir' : '▶ Reproduzir')) + '</button><button class="btn sm" id="dm-next">▶|</button><span class="muted sm">' + st.k + '/' + line.length + '</span></div>' +
        (st.k > 0 ? '<p class="cap"><b>' + esc(st.sans[st.k - 1]) + '</b> — ' + esc((s.caps || [])[st.k - 1] || '') + '</p>' : '<p class="cap muted">Aperte ▶ para ver os lances com a explicação de cada um.</p>') + '</div>';
    }
    if (s.q) body += '<p class="lq">' + md(s.q) + '</p>';
    if (s.t === 'move' && s.choices && !st.solved) {
      var keys = Object.keys(n.ok).concat(Object.keys(n.alt), Object.keys(n.bad));
      keys = keys.map(function (u, i) { return { u: u, k: (i * 7 + LP.i * 3) % 11 }; }).sort(function (a, b) { return a.k - b.k; }).map(function (x) { return x.u; });
      body += '<div class="choices">' + keys.map(function (u) { var mm = st.g.moveFromUci(u); return '<button class="btn chc" data-u="' + u + '">' + esc(sanPT(st.g.san(mm))) + '</button>'; }).join('') + '</div><p class="muted sm">Você também pode mover a peça no tabuleiro.</p>';
    }
    if ((s.t === 'move' || s.t === 'seq' || s.t === 'reach') && !st.solved) body += '<p class="sm muted">' + (s.t === 'reach' ? 'Lances usados: ' + st.count + (s.max ? ' (meta: ' + s.max + ')' : '') : 'Jogam as ' + sideName(st.g.fen()) + '.') + '</p>';
    if (s.t === 'quiz') {
      body += '<div class="qopts">' + s.opts.map(function (o, i) { var cls = st.answered !== null && st.picked && st.picked.indexOf(i) >= 0 ? (o[1] ? ' right' : ' wrong') : ''; return '<button class="qopt' + cls + '" data-qi="' + i + '"' + (st.solved ? ' disabled' : '') + '>' + md(o[0]) + '</button>'; }).join('') + '</div>';
    }
    if (s.t === 'click' && !st.solved && (s.all || (n.ans || []).length > 1)) body += '<div class="row"><button class="btn sm primary" id="ck-go">Verificar</button><button class="btn sm ghost" id="ck-clear">Limpar</button><span class="muted sm">' + st.sel.length + ' casa(s) marcada(s)</span></div>';
    if (st.msg) body += '<div class="fb ' + st.kind + '">' + md(st.msg) + '</div>';
    if ((s.t === 'move' || s.t === 'seq' || s.t === 'click' || s.t === 'reach') && !st.solved) body += '<div class="row"><button class="btn sm ghost" id="ls-hint">💡 Dica</button><button class="btn sm ghost" id="ls-sol">Mostrar resposta</button></div>';
    var canNext = s.t === 'info' || s.t === 'demo' || st.solved;
    if (st.restored && st.solved && s.t !== 'info' && s.t !== 'demo') body += '<p class="sm muted">Etapa já resolvida. <button class="lnk sm" id="ls-redo-step">↺ Refazer esta etapa</button></p>';
    var nav = '<div class="lnav"><button class="btn" id="ls-prev"' + (LP.i === 0 ? ' disabled' : '') + '>← Anterior</button><button class="btn ghost repbtn" data-report title="Informar erro: registrar um problema desta etapa (fica salvo só neste aparelho)" aria-label="Informar erro">⚑<span class="rlab"> Informar erro</span></button><button class="btn primary" id="ls-next"' + (canNext ? '' : ' disabled') + '>' + (LP.i === total - 1 ? 'Concluir aula ✓' : 'Próximo →') + '</button></div>';
    // no celular: enunciado e retorno curto acima do tabuleiro, para não precisar rolar a tela a cada lance
    var lqt = $('#lq-top');
    if (lqt) lqt.innerHTML = (s.t === 'move' || s.t === 'seq' || s.t === 'click' || s.t === 'reach') ? ((s.q ? '<b>' + md(s.q) + '</b>' : '') + (st.msg ? '<div class="fb ' + st.kind + '">' + md(String(st.msg).split('\n')[0].replace(/\s*🔎.*$/, '').slice(0, 220)) + '</div>' : '')) : (s.t === 'demo' && st.k > 0 ? '<b>' + esc(st.sans[st.k - 1]) + '</b> — ' + esc((s.caps || [])[st.k - 1] || '') : '');
    $('#ac-lesson-side').innerHTML = '<div class="lhead"><button class="lnk sm" id="ls-back">← Academia</button><span class="muted sm">Módulo ' + l.mod + ' · ' + esc(mod ? mod.title : '') + '</span></div><h2>' + esc(l.title) + '</h2><div class="dots">' + dots + '</div><span class="kind">' + kindLabel + ' · etapa ' + (LP.i + 1) + ' de ' + total + '</span>' + body + nav;
    bindLesson();
  }
  function saveStep() {
    var st = LP && LP.st, s = curStep(); if (!st) return;
    if (st.solved || s.t === 'info' || s.t === 'demo') LP.done[LP.i] = { fen: st.g.fen(), solved: !!st.solved, msg: st.msg, kind: st.kind, badge: st.badge, last: st.last, k: st.k, sans: st.sans, sel: st.sel, answered: st.answered, picked: st.picked, count: st.count, arrows: st.arrows, hist: (st.hist || []).slice(), g0: st.g0 };
  }
  function bindLesson() {
    var s = curStep(), st = LP.st, n = AL.norm(s);
    $('#ls-back').onclick = function () { stopLessonTimers(); LP = null; renderAcademy(); };
    $('#ls-prev').onclick = function () { if (LP.i > 0) { saveStep(); LP.i--; startStep(); } };
    $('#ls-next').onclick = function () { saveStep(); if (LP.i < LP.lesson.steps.length - 1) { LP.i++; startStep(); } else finishLesson(); };
    var rd = $('#ls-redo-step'); if (rd) rd.onclick = function () { delete LP.done[LP.i]; LP.redo = true; startStep(); };
    $$('.chc').forEach(function (b) { b.onclick = function () { var m = st.g.moveFromUci(b.dataset.u); lessonMove(m.from, m.to, b.dataset.u); }; });
    $$('.qopt').forEach(function (b) { b.onclick = function () { answerQuiz(+b.dataset.qi); }; });
    var h = $('#ls-hint'); if (h) h.onclick = function () { lessonHint(); };
    var so = $('#ls-sol'); if (so) so.onclick = function () { lessonSolution(); };
    var ck = $('#ck-go'); if (ck) ck.onclick = function () { checkClick(); };
    var cc = $('#ck-clear'); if (cc) cc.onclick = function () { st.sel = []; drawLesson(); };
    if (s.t === 'demo') {
      $('#dm-play').onclick = function () { if (LP.timer) { clearInterval(LP.timer); LP.timer = null; drawLesson(); return; } if (st.k >= (n.line || []).length) demoTo(0); playDemo(); };
      $('#dm-next').onclick = function () { if (LP.timer) { clearInterval(LP.timer); LP.timer = null; } demoTo(Math.min((n.line || []).length, st.k + 1), true); };
      $('#dm-prev').onclick = function () { if (LP.timer) { clearInterval(LP.timer); LP.timer = null; } demoTo(Math.max(0, st.k - 1)); };
    }
  }
  // ---- demonstração ----
  function demoTo(k, anim) {
    var s = curStep(), n = AL.norm(s), st = LP.st, line = n.line || [], sans = [], last = null;
    k = Math.max(0, Math.min(line.length, k));
    var full = new C.Game(st.g0 || n.fen), g = new C.Game(st.g0 || n.fen);
    // a notação de cada lance é calculada na posição em que ele é jogado (a linha inteira é reproduzida à parte)
    for (var i = 0; i < line.length; i++) { var fm = full.moveFromUci(line[i]); if (!fm) break; sans.push(sanPT(full.san(fm))); full.make(fm); }
    for (var j = 0; j < k; j++) { var m = g.moveFromUci(line[j]); if (!m) break; g.make(m); last = m; }
    st.g = g; st.k = k; st.sans = sans; st.hist = line.slice(0, k); st.last = last ? [last.from, last.to] : null; st.arrows = k === 0 ? arrowsOf(s.arrows) : [];
    if (k < (n.line || []).length) { var nx = g.moveFromUci(n.line[k]); if (nx && k > 0) st.arrows = [{ from: nx.from, to: nx.to, color: 'var', faint: true }]; }
    drawLesson();
    if (anim && last) { lboard.animate([{ from: last.from, to: last.to }]); Sound.play(last.captured ? 'capture' : 'move'); }
  }
  function playDemo() {
    var n = AL.norm(curStep());
    if (!LP.st.sans) demoTo(0);
    LP.timer = setInterval(function () {
      if (!LP || App.view !== 'academy') { stopLessonTimers(); return; }
      if (LP.st.k >= (n.line || []).length) { clearInterval(LP.timer); LP.timer = null; drawLesson(); return; }
      demoTo(LP.st.k + 1, true);
    }, 1500);
    drawLesson();
  }
  // ---- exercícios de lance ----
  function lessonTargets(sq) {
    if (!LP) return [];
    var s = curStep(), st = LP.st, out = {};
    if (s.t === 'reach' && sq !== C.sqIndex(st.pieceAt || s.from)) return [];
    st.g.moves().forEach(function (m) { if (m.from === sq) out[m.to] = { to: m.to, capture: !!m.captured }; });
    return Object.keys(out).map(function (k) { return out[k]; });
  }
  function lessonCanSelect(sq) {
    if (!LP) return false;
    var s = curStep(), st = LP.st; if (st.solved || st.busy) return false;
    if (s.t === 'reach') return sq === C.sqIndex(st.pieceAt || s.from);
    var p = st.g.b[sq]; return !!p && C.isWhite(p) === (st.g.turn === 'w');
  }
  // avaliação pré-calculada pelo Stockfish (auditoria das aulas) para um lance desta etapa
  function sfNote(u) {
    var E = typeof AcademyEvals !== 'undefined' ? AcademyEvals[LP.lesson.id + '#' + LP.i] : null;
    if (!E || !E.moves[u]) return null;
    var cpB = Coach.cpOf(E.bestScore), cpU = Coach.cpOf(E.moves[u]), drop = Math.max(0, Coach.winPct(cpB) - Coach.winPct(cpU));
    var s = curStep(), g = new C.Game(AL.norm(s).fen), bm = g.moveFromUci(E.best);
    var lab = s.task ? null : (drop <= 2 ? 'Excelente' : drop < 8 ? 'Boa' : drop < 15 ? 'Imprecisa' : drop < 30 ? 'Erro' : 'Erro grave');
    if (s.plan && drop >= 8 && drop < 30) lab = 'Fora do plano da aula';
    return { drop: drop, lab: lab, text: 'Stockfish 11 (profundidade ' + E.depth + '): este lance fica em ' + Coach.fmtEvalMover(cpU) + (u === E.best ? ' — é a primeira escolha do motor.' : '; a primeira escolha do motor é ' + (bm ? sanPT(g.san(bm)) : E.best) + ' (' + Coach.fmtEvalMover(cpB) + ').') };
  }
  async function lessonMove(from, to, forcedUci) {
    var s = curStep(), st = LP.st, n = AL.norm(s), g = st.g;
    var cands = g.moves().filter(function (m) { return m.from === from && m.to === to; });
    if (!cands.length) return;
    var m = cands[0];
    if (forcedUci) m = g.moveFromUci(forcedUci);
    else if (cands.length > 1) { var pr = await choosePromotion(g.turn, '#lpromo'); if (!pr) return; m = cands.filter(function (c) { return c.promotion === pr; })[0]; }
    var u = C.uci(m), mvSan = sanPT(g.san(m));
    if (s.t === 'reach') return reachMove(m);
    if (s.t === 'seq') return seqMove(m, u);
    // ---- 'move' ----
    var fenBefore = g.fen();
    var verdict = null, text = '', r1 = null;
    if (n.ok[u] !== undefined) { verdict = 'ok'; text = n.ok[u]; }
    else if (n.alt[u] !== undefined) { verdict = 'alt'; text = n.alt[u]; }
    else if (n.bad[u] !== undefined) { verdict = 'bad'; text = n.bad[u]; }
    else if (s.engine) {
      st.busy = true; st.msg = 'Avaliando ' + mvSan + ' com o motor…'; st.kind = 'info'; drawLesson();
      var bestU = Object.keys(n.ok)[0];
      r1 = await Engine.analyze({ fen: fenBefore, startFen: fenBefore, moves: [] }, 'hint');
      var gm = new C.Game(fenBefore); gm.make(gm.moveFromUci(u));
      var stt = gm.status(), cpA;
      if (stt && stt.reason === 'checkmate') cpA = 10000; else { var r2 = await Engine.analyze({ fen: gm.fen(), startFen: gm.fen(), moves: [] }, 'hint'); cpA = -Coach.cpOf(r2.score); var replyU = r2.bestmove; }
      st.busy = false;
      if (!LP || LP.st !== st) return;
      var cpB = Coach.cpOf(r1.score);
      var gb = new C.Game(fenBefore), bmv = gb.moveFromUci(bestU), bestSanTxt = bmv ? sanPT(gb.san(bmv)) : '';
      if (cpA >= 9000 || Coach.winPct(cpB) - Coach.winPct(cpA) <= 4) { verdict = 'alt'; text = 'O motor aprova este lance: ele mantém praticamente a mesma avaliação. A resposta que a aula buscava era ' + bestSanTxt + '.'; }
      else {
        verdict = 'other';
        var rm = replyU ? gm.moveFromUci(replyU) : null, mot = rm ? Coach.motifsOf(gm.fen(), replyU).filter(function (x) { return x.k !== 'troca'; }) : [];
        text = (s.other || 'Esse lance não resolve o problema.') + (rm ? ' Depois de ' + mvSan + ', o adversário responderia ' + sanPT(gm.san(rm)) + (mot.length ? ', que ' + mot[0].t : '') + '.' : '');
        if (rm) st.reply = rm;
      }
    } else { verdict = 'other'; text = s.other || 'Não é o lance que procuramos. Pense no objetivo desta aula.'; }
    var note = verdict !== 'other' ? sfNote(u) : null;
    if (note) text += '\n\n🔎 ' + note.text;
    else if (verdict === 'alt' || verdict === 'other') { if (s.engine && r1) text += '\n\n🔎 ' + (r1.reliable ? 'Verificado agora pelo ' + (r1.engine || Engine.label()) + ' (profundidade ' + (r1.depth || '?') + ').' : 'Verificação provisória: ' + (r1.sf ? 'o Stockfish chegou só à profundidade ' + (r1.depth || '?') + '.' : 'feita pelo motor interno, sem o Stockfish.')); }
    if (verdict !== 'ok' && verdict !== 'alt') st.lastTry = { uci: u, san: mvSan, verdict: verdict };
    var firstTry = st.tries === 0;
    st.tries++;
    if (verdict === 'ok' || verdict === 'alt') {
      g.make(m); st.hist.push(u); st.last = [m.from, m.to]; st.solved = true; st.arrows = []; st.reply = null;
      var okLab = s.task ? 'Correto' : (verdict === 'ok' ? (note && note.drop >= 4 ? 'Boa jogada — é o plano desta aula' : 'Excelente jogada') : (note && note.lab === 'Fora do plano da aula' ? 'Boa jogada, fora do plano da aula' : 'Boa jogada'));
      st.badge = { sq: m.to, key: verdict === 'ok' ? 'excelente' : 'boa', icon: verdict === 'ok' ? '!' : '✓', label: okLab };
      st.kind = 'ok'; st.msg = '**' + okLab + (okLab === 'Excelente jogada' ? '!' : '.') + '** ' + text + (s.then ? '\n\n' + s.then : '');
      if (s.reply) { /* reservado */ }
      Sound.play('ok');
      recordEx(firstTry && verdict === 'ok');
      drawLesson(); lboard.animate([{ from: m.from, to: m.to }]);
    } else {
      st.kind = 'bad'; st.msg = (verdict === 'bad' ? '**' + (note && note.lab ? (note.drop < 8 ? 'Não é o plano desta aula (o lance em si é razoável)' : note.lab) : (/Erro grave|mate|afogamento/i.test(text) ? 'Erro grave' : 'Erro')) + ':** ' : '**Ainda não.** ') + text.replace(/^(Erro grave|Erro)\s*[:!.]\s*/i, '');
      st.arrows = [{ from: m.from, to: m.to, color: 'bad', faint: true }];
      if (st.reply) st.arrows.push({ from: st.reply.from, to: st.reply.to, color: 'refut' });
      st.reply = null;
      Sound.play('bad');
      if (st.tries >= 2) lessonHint(true);
      if (st.tries >= 4) { lessonSolution(true); return; }
      drawLesson();
    }
  }
  function recordEx(first) { var k = LP.i; if (LP.done[k]) return; LP.done[k] = true; LP.stats.exN++; if (first) LP.stats.exFirst++; }
  function lessonHint(silent) {
    var s = curStep(), st = LP.st, n = AL.norm(s);
    var ans = s.t === 'move' ? Object.keys(n.ok)[0] : (s.t === 'seq' ? n.line[st.k] : null);
    if (ans) { st.showHint = true; st.hintSq = C.sqIndex(ans.slice(0, 2)); }
    if (s.t === 'click' && n.ans && n.ans.length) { st.showHint = true; st.hintSq = C.sqIndex(n.ans[0]); }
    if (s.t === 'reach') { st.msg = 'Dica: o cavalo sempre troca de cor de casa. Planeje a rota de trás para a frente, a partir da casa final.'; st.kind = 'info'; }
    else if (!silent) { st.msg = (s.hint ? s.hint + ' ' : '') + 'A casa destacada indica a peça (ou casa) importante.'; st.kind = 'info'; }
    if (st.tries === 0) st.tries = 1; // usou dica: não conta como acerto de primeira
    drawLesson();
  }
  function lessonSolution(auto) {
    var s = curStep(), st = LP.st, n = AL.norm(s);
    if (s.t === 'move') {
      var u = Object.keys(n.ok)[0], m = st.g.moveFromUci(u), san = sanPT(st.g.san(m));
      st.g.make(m); st.hist.push(u); st.last = [m.from, m.to]; st.arrows = [];
      st.kind = 'info'; st.msg = '**Resposta: ' + san + '.** ' + n.ok[u] + (s.then ? '\n\n' + s.then : '');
      lboard.animate && setTimeout(function () { lboard.animate([{ from: m.from, to: m.to }]); }, 30);
    } else if (s.t === 'seq') {
      var g = new C.Game(n.fen), sans = [];
      n.line.forEach(function (x) { var mm = g.moveFromUci(x); sans.push(sanPT(g.san(mm))); g.make(mm); });
      st.g = g; st.hist = n.line.slice(); st.arrows = []; st.kind = 'info'; st.msg = '**Sequência: ' + sans.join(' ') + '.** ' + (s.then || '');
    } else if (s.t === 'click') { st.sel = (n.ans || []).map(C.sqIndex); st.kind = 'info'; st.msg = 'Resposta: ' + (n.ans || []).join(', ') + '. ' + (s.ok || ''); }
    else if (s.t === 'reach') { st.kind = 'info'; st.msg = 'Uma rota possível em ' + (s.max || '?') + ' lances: ' + knightRoute(C.sqIndex(s.from), C.sqIndex(s.to)).map(C.sqName).join(' → ') + '.'; }
    st.solved = true; recordEx(false);
    drawLesson();
  }
  function knightRoute(a, b) { // BFS do cavalo
    var prev = {}, q = [a], seen = {}; seen[a] = 1;
    while (q.length) { var x = q.shift(); if (x === b) break; var r = x >> 3, f = x & 7;[[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]].forEach(function (d) { var rr = r + d[0], ff = f + d[1]; if (rr < 0 || rr > 7 || ff < 0 || ff > 7) return; var y = rr * 8 + ff; if (!seen[y]) { seen[y] = 1; prev[y] = x; q.push(y); } }); }
    var path = [b]; while (path[0] !== a && prev[path[0]] !== undefined) path.unshift(prev[path[0]]);
    return path;
  }
  function reachMove(m) {
    var s = curStep(), st = LP.st;
    st.hist.push(C.uci(m)); st.g.make(m); st.g.makeNull(); st.count++; st.last = [m.from, m.to]; st.pieceAt = C.sqName(m.to);
    Sound.play('move');
    if (m.to === C.sqIndex(s.to)) {
      st.solved = true;
      var good = !s.max || st.count <= s.max;
      st.kind = good ? 'ok' : 'info';
      st.msg = good ? '**Muito bem!** Você chegou em ' + st.count + ' lance(s). ' + (s.ok || '') : 'Você chegou em ' + st.count + ' lances. Dá para fazer em ' + s.max + ': tente de novo para treinar a visualização.';
      recordEx(good && st.tries === 0);
      if (!good) { st.solved = false; st.retryReach = true; }
    }
    drawLesson(); lboard.animate([{ from: m.from, to: m.to }]);
    if (st.retryReach) { st.retryReach = false; st.tries++; var keep = st.msg, kk = st.kind; LP.to = setTimeout(function () { startStep(); LP.st.tries = 1; LP.st.msg = keep; LP.st.kind = kk; drawLesson(); }, 1800); }
  }
  async function seqMove(m, u) {
    var s = curStep(), st = LP.st, n = AL.norm(s);
    var expect = n.line[st.k];
    if (u !== expect) {
      st.lastTry = { uci: u, san: sanPT(st.g.san(m)), verdict: 'sequência' };
      st.tries++;
      st.kind = 'bad'; st.msg = '**Ainda não.** ' + (s.hint || 'Procure o lance mais forçante: xeques e capturas primeiro.');
      st.arrows = [{ from: m.from, to: m.to, color: 'bad', faint: true }];
      Sound.play('bad');
      if (st.tries >= 2) lessonHint(true);
      if (st.tries >= 4) { lessonSolution(true); return; }
      drawLesson(); return;
    }
    var first = st.tries === 0;
    st.g.make(m); st.hist.push(u); st.k++; st.last = [m.from, m.to]; st.arrows = []; st.showHint = false;
    drawLesson(); lboard.animate([{ from: m.from, to: m.to }]); Sound.play(m.captured ? 'capture' : 'move');
    if (st.k >= n.line.length) { st.solved = true; st.kind = 'ok'; st.msg = '**Excelente!** ' + (s.then || ''); recordEx(first && !st.everWrong); Sound.play('ok'); drawLesson(); return; }
    if (st.tries) st.everWrong = true;
    st.tries = 0;
    st.busy = true; drawLesson();
    LP.to = setTimeout(function () {
      if (!LP || LP.st !== st) return;
      var r = st.g.moveFromUci(n.line[st.k]); var rs = sanPT(st.g.san(r));
      st.g.make(r); st.hist.push(C.uci(r)); st.k++; st.last = [r.from, r.to]; st.busy = false;
      st.kind = 'info'; st.msg = 'O adversário respondeu ' + rs + '. Continue.';
      if (st.k >= n.line.length) { st.solved = true; st.kind = 'ok'; st.msg = '**Excelente!** ' + (s.then || ''); recordEx(first && !st.everWrong); }
      drawLesson(); lboard.animate([{ from: r.from, to: r.to }]); Sound.play(r.captured ? 'capture' : 'move');
    }, 700);
  }
  function answerQuiz(i) {
    var s = curStep(), st = LP.st, o = s.opts[i];
    st.picked = st.picked || [];
    if (st.picked.indexOf(i) >= 0 || st.solved) return;
    st.picked.push(i); st.answered = i;
    var first = st.picked.length === 1;
    if (!LP.done[LP.i]) { LP.done[LP.i] = true; LP.stats.whyN++; if (o[1] && first) LP.stats.whyOk++; }
    if (o[1]) { st.solved = true; st.kind = 'ok'; st.msg = '**Correto!** ' + o[2]; Sound.play('ok'); }
    else { st.kind = 'bad'; st.msg = '**Não exatamente.** ' + o[2] + ' Tente outra alternativa.'; Sound.play('bad'); }
    drawLesson();
  }
  function lessonSquare(sq) {
    var s = curStep(), st = LP.st, n = AL.norm(s);
    if (st.solved) return;
    var name = C.sqName(sq), multi = s.all || (n.ans || []).length > 1;
    if (!multi) {
      st.tries++;
      if (n.ans.indexOf(name) >= 0) { st.sel = [sq]; st.solved = true; st.kind = 'ok'; st.msg = '**Correto!** ' + (s.ok || ''); recordEx(st.tries === 1); Sound.play('ok'); }
      else { st.sel = [sq]; st.kind = 'bad'; st.msg = '**Ainda não** (' + name + '). ' + (s.bad || ''); Sound.play('bad'); if (st.tries >= 3) lessonSolution(true); }
      drawLesson(); return;
    }
    var i = st.sel.indexOf(sq); if (i >= 0) st.sel.splice(i, 1); else st.sel.push(sq);
    drawLesson();
  }
  function checkClick() {
    var s = curStep(), st = LP.st, n = AL.norm(s);
    var want = (n.ans || []).slice().sort(), got = st.sel.map(C.sqName).sort();
    st.tries++;
    var ok = want.length === got.length && want.every(function (x, i) { return x === got[i]; });
    if (ok) { st.solved = true; st.kind = 'ok'; st.msg = '**Correto!** ' + (s.ok || ''); recordEx(st.tries === 1); Sound.play('ok'); }
    else {
      var missing = want.filter(function (x) { return got.indexOf(x) < 0; }).length, extra = got.filter(function (x) { return want.indexOf(x) < 0; }).length;
      st.kind = 'bad'; st.msg = '**Quase.** ' + (missing ? 'Faltam ' + missing + ' casa(s). ' : '') + (extra ? extra + ' casa(s) marcada(s) não fazem parte da resposta. ' : '') + (s.bad || ''); Sound.play('bad');
      if (st.tries >= 3) { lessonSolution(true); return; }
    }
    drawLesson();
  }
  function finishLesson() {
    var l = LP.lesson, a = acProg(), p = a.prog[l.id] || { attempts: 0 };
    var stt = LP.stats;
    var rec = { done: true, ex: { n: stt.exN, first: stt.exFirst }, why: { n: stt.whyN, ok: stt.whyOk }, attempts: (p.attempts || 0) + 1, last: Date.now() };
    var m = AL.mastery(rec);
    if (!p.done || m >= AL.mastery(p)) a.prog[l.id] = rec; else { p.attempts = rec.attempts; p.last = rec.last; }
    a.log.push({ date: Date.now(), id: l.id, exN: stt.exN, exFirst: stt.exFirst, whyN: stt.whyN, whyOk: stt.whyOk, mastery: m });
    if (a.log.length > 300) a.log = a.log.slice(-300);
    Store.saveMeta();
    var lv = AL.level(a.prog), next = AL.nextLesson(a.prog);
    var verdict = m >= 0.85 ? 'Domínio excelente!' : (m >= 0.6 ? 'Aula dominada.' : 'Vale a pena revisar esta aula.');
    $('#ac-lesson-side').innerHTML = '<div class="lhead"><button class="lnk sm" id="ls-back">← Academia</button></div><h2>Aula concluída: ' + esc(l.title) + '</h2>' +
      '<div class="kpis k3"><div class="kpi"><span class="kl">Exercícios de primeira</span><span class="kv md">' + (stt.exN ? stt.exFirst + '/' + stt.exN : '—') + '</span></div><div class="kpi"><span class="kl">Perguntas "por quê"</span><span class="kv md">' + (stt.whyN ? stt.whyOk + '/' + stt.whyN : '—') + '</span></div><div class="kpi big"><span class="kl">Domínio</span><span class="kv md">' + Math.round(m * 100) + '%</span></div></div>' +
      '<p><b>' + verdict + '</b> ' + (m < 0.6 ? 'Ela entra na lista "Para revisar" da Academia.' : '') + '</p><p class="sm">Seu nível: <b>' + esc(lv.label) + '</b>' + (lv.next ? ' · próximo: ' + esc(lv.next.label) + ' (' + esc(lv.next.req) + ')' : '') + '</p>' +
      '<div class="row"><button class="btn" id="ls-redo">↺ Refazer</button>' + (next ? '<button class="btn primary" id="ls-nextl">Próxima aula: ' + esc(next.title) + ' →</button>' : '') + '<button class="btn ghost" id="ls-play">Jogar uma partida</button></div>';
    Sound.play('end');
    $('#ls-back').onclick = function () { LP = null; renderAcademy(); };
    $('#ls-redo').onclick = function () { openLesson(l.id); };
    var nx = $('#ls-nextl'); if (nx) nx.onclick = function () { openLesson(next.id); };
    $('#ls-play').onclick = function () { show('home'); };
  }

  // ---------- PROFESSOR DE JOGADAS ----------
  function openTeacher(fen, title) {
    show('academy');
    stopLessonTimers();
    $('#ac-home').hidden = true; $('#ac-lesson').hidden = true; $('#ac-teacher').hidden = false; $('#ac-lib').hidden = true; stopViewers();
    var start = fen || C.START;
    TP = { start: start, g: new C.Game(start), moves: [], token: 0, data: null, title: title || '', played: null };
    pboard.setOrientation(TP.g.turn);
    teach();
    window.scrollTo(0, 0);
  }
  function explainLevel() {
    var s = App.settings.explainLevel || 'auto';
    if (s !== 'auto') return s;
    return AL.level(acProg().prog).index >= 3 ? 'intermediario' : 'iniciante';
  }
  function engineStatusHtml(state, depth, r) {
    // state: 'run' | 'done' | 'prov'
    var lab = Engine.label();
    if (state === 'run') return '<div class="estat run"><span class="spin"></span> Análise em andamento · ' + esc(lab) + (depth ? ' · profundidade ' + depth : '') + '</div>';
    if (r && r.reliable) return '<div class="estat ok"><span class="dot ok"></span> Análise concluída · ' + esc(lab) + ' · profundidade ' + (r.depth || '?') + '</div>';
    return '<div class="estat prov"><span class="dot warn"></span> <b>Recomendação provisória.</b> ' + (r && r.sf ? 'O Stockfish chegou só à profundidade ' + (r.depth || '?') + ' (mínimo para uma conclusão confiável: ' + RELIABLE_DEPTH + '). Aumente o tempo de análise nas configurações.' : 'O Stockfish não está disponível: esta sugestão vem do motor interno (busca heurística curta) e das regras didáticas do aplicativo. Ela não é uma conclusão do Stockfish.') + '</div>';
  }
  async function teach() {
    var tok = ++TP.token, g = TP.g, fen = g.fen();
    TP.data = null; TP.depth = 0;
    var st = g.status();
    if (st) { TP.data = { over: st }; drawTeacher(); return; }
    var key = fen + '|' + (App.settings.quality || '') + '|' + (App.settings.depth || '') + '|' + Engine.kind;
    TP.cache = TP.cache || {};
    if (TP.cache[key]) { TP.data = TP.cache[key]; drawTeacher(); return; }
    drawTeacher();
    var r = await Engine.analyze({ fen: fen, startFen: TP.start, moves: TP.moves.slice() }, 'teach', null, function (d) { if (TP && tok === TP.token && d !== TP.depth) { TP.depth = d; var el = $('#tp-status'); if (el) el.innerHTML = engineStatusHtml('run', d); } });
    if (!TP || tok !== TP.token) return;
    var lines = (r.lines && r.lines.length ? r.lines : [{ bestmove: r.bestmove, score: r.score, pv: r.pv }]).map(function (l) { return { uci: l.bestmove, cp: Coach.cpOf(l.score), pv: l.pv || [l.bestmove] }; });
    var bc = AL.beginnerChoice(fen, lines), lv = explainLevel();
    var d = { fen: fen, lines: lines, bc: bc, r: r, level: lv, cmp: AL.compare(fen, bc, lv),
      exBest: AL.explain(fen, bc.best.uci, bc.best.pv, lv), exPick: bc.same ? null : AL.explain(fen, bc.pick.uci, bc.pick.pv, lv) };
    TP.cache[key] = d; TP.data = d;
    drawTeacher();
  }
  function exHtml(ex, title, cls, beg) {
    if (!ex) return '';
    var row = function (q, a) { return a ? '<dt>' + q + '</dt><dd>' + esc(a) + '</dd>' : ''; };
    return '<details class="exbox ' + cls + '" open><summary><h4>' + title + '</h4></summary><dl>' +
      row('Qual é a ideia?', ex.ideia) + row('Que peça é desenvolvida?', ex.peca) + row('Que região passa a controlar?', ex.regiao) +
      row('Existe ameaça?', ex.ameaca) + row('Alguma peça fica vulnerável?', ex.vulneravel) + row('Atenção', ex.warn && ex.warn.length ? 'o lance ' + ex.warn.join(' e ') + '.' : '') +
      row('Resposta mais forte do adversário', ex.resposta) + row('Próximos lances', (ex.proximos ? ex.proximos + ' ' : '') + ex.plano) +
      (ex.extras && ex.extras.length ? '<dt>Análise intermediária</dt><dd><ul class="exl">' + ex.extras.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></dd>' : '') +
      '</dl></details>';
  }
  function drawTeacher() {
    var g = TP.g, d = TP.data, fen = g.fen(), arrows = [], hl = {};
    if (TP.moves.length) { var lm = TP.moves[TP.moves.length - 1]; hl.last = [C.sqIndex(lm.slice(0, 2)), C.sqIndex(lm.slice(2, 4))]; }
    if (g.inCheck()) hl.check = g.kings[g.turn];
    var lv = explainLevel();
    var html = '<div class="lhead"><button class="lnk sm" id="tp-back">← Academia</button><span class="muted sm">Explicações: <b>' + (lv === 'intermediario' ? 'intermediário' : 'iniciante') + '</b> <button class="lnk sm" id="tp-lvl">mudar</button></span></div><h2>Professor de jogadas</h2><p class="sm muted">Jogue lances pelos dois lados. Para cada posição o professor mostra: <b>A)</b> a melhor jogada segundo o Stockfish, <b>B)</b> a jogada recomendada para iniciantes e <b>C)</b> outras jogadas aceitáveis.' + (TP.title ? ' ' + esc(TP.title) : '') + '</p>';
    html += '<div id="tp-status">' + (d && d.r ? engineStatusHtml(d.r.reliable ? 'done' : 'prov', d.r.depth, d.r) : (d && d.over ? '' : engineStatusHtml('run', TP.depth))) + '</div>';
    if (TP.played) html += '<div class="fb ' + TP.played.kind + '">' + md(TP.played.text) + '</div>';
    if (d && d.over) html += '<div class="fb info">Fim de partida nesta posição: ' + esc(REASONS[d.over.reason] || d.over.reason) + '.</div>';
    else if (d) {
      var bc = d.bc, side = sideName(fen), rel = d.r.reliable;
      var bSan = AL.san(fen, bc.best.uci), pSan = AL.san(fen, bc.pick.uci);
      var bm = g.moveFromUci(bc.best.uci); if (bm) arrows.push({ from: bm.from, to: bm.to, color: 'best' });
      if (!bc.same) { var pm = g.moveFromUci(bc.pick.uci); if (pm) arrows.push({ from: pm.from, to: pm.to, color: 'var' }); }
      bc.acceptable.slice(0, 3).forEach(function (a) { var am = g.moveFromUci(a.uci); if (am) arrows.push({ from: am.from, to: am.to, color: 'alt', thin: true, faint: true }); });
      html += '<p class="sm">Jogam as <b>' + side + '</b> · avaliação ' + Coach.fmtEvalMover(bc.best.cp) + (rel ? '' : ' (provisória)') + '</p>';
      html += '<div class="twoc"><div class="tc best"><span class="tl">A) ' + (rel ? 'Melhor jogada (Stockfish)' : 'Sugestão do motor interno') + '</span><b class="tm">' + esc(bSan) + '</b><small>' + Coach.fmtEvalMover(bc.best.cp) + '</small><button class="btn sm" data-tplay="' + bc.best.uci + '">Jogar</button></div>' +
        '<div class="tc pick"><span class="tl">B) Recomendada para iniciantes</span><b class="tm">' + esc(pSan) + '</b><small>' + (bc.same ? 'mesma jogada' : Coach.fmtEvalMover(bc.pick.cp)) + '</small><button class="btn sm" data-tplay="' + bc.pick.uci + '">Jogar</button></div></div>';
      if (bc.acceptable.length) html += '<div class="tcc"><span class="tl">C) Outras jogadas aceitáveis</span> ' + bc.acceptable.map(function (a) { return '<button class="chipb" data-tplay="' + a.uci + '" title="' + esc(Coach.fmtEvalMover(a.cp)) + '">' + esc(AL.san(fen, a.uci)) + ' <small>' + Coach.fmtEvalMover(a.cp) + '</small></button>'; }).join(' ') + '<p class="sm muted">Mantêm uma posição satisfatória; não são erros só por não serem a primeira escolha do motor.</p></div>';
      if (bc.same) html += '<p class="sm">A melhor jogada do motor também é a mais indicada para aprender' + (bc.best.p.reasons.length ? ': ' + esc(bc.best.p.reasons.join('; ')) + '.' : '.') + '</p>';
      else html += '<div class="fb info"><b>Por que A e B são diferentes?</b> O motor prefere ' + esc(bSan) + (bc.best.p.reasons.length ? ' (' + esc(bc.best.p.reasons.join('; ')) + ')' : (bc.best.p.motifs && bc.best.p.motifs.length ? ' (' + esc(bc.best.p.motifs[0].t) + ')' : ', cuja vantagem depende de cálculo concreto (linha: ' + esc(AL.line(fen, bc.best.pv, 4)) + ')')) + '. ' +
          esc(pSan) + ' fica a ' + ((bc.best.cp - bc.pick.cp) / 100).toFixed(2) + ' na avaliação (praticamente equivalente) e segue um plano claro: ' + esc(bc.pick.p.reasons.join('; ') || 'jogo simples e saudável') + '.' + (bc.best.p.warn.length ? ' Já ' + esc(bSan) + ' ' + esc(bc.best.p.warn.join(' e ')) + ', algo que exige mais experiência para jogar bem.' : '') + '</div>';
      if (d.cmp.length) html += '<div class="cmpbox"><h4>Comparando as alternativas</h4><ul>' + d.cmp.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul></div>';
      html += exHtml(d.exBest, 'A) ' + bSan + ' — explicação', 'best') + exHtml(d.exPick, 'B) ' + pSan + ' — explicação', 'pick');
      if (bc.rejected.length) html += '<p class="sm muted">Lances analisados que pioram a posição: ' + bc.rejected.slice(0, 3).map(function (l) { return esc(AL.san(fen, l.uci)) + ' (' + Coach.fmtEvalMover(l.cp) + ')'; }).join(', ') + '.</p>';
    }
    html += '<div class="row"><button class="btn sm" id="tp-undo"' + (TP.moves.length ? '' : ' disabled') + '>↶ Voltar lance</button><button class="btn sm" id="tp-reset">⟲ Posição inicial</button><button class="btn sm" id="tp-flip">⇅ Virar</button><button class="btn sm ghost" id="tp-fen">Colar posição (FEN)</button><button class="btn sm ghost repbtn" data-report>⚑ Informar erro</button></div>' +
      '<p class="sm muted">Lances: ' + (TP.moves.length ? esc(lineSan(TP.start, TP.moves)) : '—') + '</p>';
    pboard.interactive = !(d && d.over); pboard.el.classList.toggle('live', pboard.interactive);
    pboard.sel = null; pboard.targets = [];
    pboard.set(g.b, hl, arrows, { badge: TP.badge });
    $('#ac-teacher-side').innerHTML = html;
    $('#tp-back').onclick = function () { TP = null; renderAcademy(); };
    $('#tp-lvl').onclick = function () { var cur = explainLevel(); App.settings.explainLevel = cur === 'intermediario' ? 'iniciante' : 'intermediario'; saveCfg(); TP.cache = {}; teach(); };
    $('#tp-undo').onclick = function () { if (!TP.moves.length) return; TP.moves.pop(); TP.g = replayTo(TP.start, TP.moves, TP.moves.length); TP.played = null; TP.badge = null; teach(); };
    $('#tp-reset').onclick = function () { TP.moves = []; TP.g = new C.Game(TP.start); TP.played = null; TP.badge = null; teach(); };
    $('#tp-flip').onclick = function () { pboard.setOrientation(pboard.orient === 'w' ? 'b' : 'w'); drawTeacher(); };
    $('#tp-fen').onclick = async function () {
      var v = await dialog('Colar posição', '<p class="sm">Cole uma posição em FEN.</p><textarea id="fen-in" class="pgn" style="min-height:70px"></textarea>', [{ label: 'Cancelar', value: null }, { label: 'Abrir', primary: true, collect: function (m) { return $('#fen-in', m).value; } }]);
      if (!v) return; try { new C.Game(v.trim()); openTeacher(v.trim()); } catch (e) { toast('FEN inválido: ' + e.message); }
    };
    $$('[data-tplay]').forEach(function (b) { b.onclick = function () { var m = TP.g.moveFromUci(b.dataset.tplay); teacherMove(m.from, m.to, b.dataset.tplay); }; });
  }
  function lineSan(fen, ucis) { var g = new C.Game(fen), out = []; ucis.forEach(function (u) { var m = g.moveFromUci(u); if (!m) return; out.push(sanPT(g.san(m))); g.make(m); }); return out.join(' '); }
  async function teacherMove(from, to, forced) {
    var g = TP.g, cands = g.moves().filter(function (m) { return m.from === from && m.to === to; });
    if (!cands.length) return;
    var m = forced ? g.moveFromUci(forced) : cands[0];
    if (!forced && cands.length > 1) { var pr = await choosePromotion(g.turn, '#ppromo'); if (!pr) return; m = cands.filter(function (c) { return c.promotion === pr; })[0]; }
    var u = C.uci(m), fen = g.fen(), d = TP.data, san = sanPT(g.san(m));
    // classifica o lance do aluno com base na análise da posição anterior
    var played = null;
    if (d && d.lines) {
      var bc = d.bc, bestCp = bc.best.cp, line = d.lines.filter(function (l) { return l.uci === u; })[0], cpA = null, replyU = null;
      var gg = new C.Game(fen); gg.make(gg.moveFromUci(u));
      if (line) { cpA = line.cp; replyU = line.pv && line.pv[1]; }
      else {
        var stt = gg.status();
        if (stt && stt.reason === 'checkmate') cpA = 10000; else if (stt) cpA = 0;
        else { var r2 = await Engine.analyze({ fen: gg.fen(), startFen: TP.start, moves: TP.moves.concat([u]) }, 'hint'); cpA = -Coach.cpOf(r2.score); replyU = r2.bestmove; }
      }
      var replyTxt = '';
      if (replyU) { var rmv = gg.moveFromUci(replyU); if (rmv) { var rmot = Coach.motifsOf(gg.fen(), replyU).filter(function (x) { return x.k !== 'troca'; }); replyTxt = ' Resposta mais forte do adversário: ' + sanPT(gg.san(rmv)) + (rmot.length ? ' — ' + rmot[0].t : '') + '.'; } }
      var pw = AL.principles(fen, u).warn;
      var drop = u === bc.best.uci ? 0 : Math.max(0, Coach.winPct(bestCp) - Coach.winPct(cpA));
      var lab, key, icon;
      if (drop <= 2) { lab = 'Excelente jogada'; key = 'excelente'; icon = '!'; }
      else if (drop < 8 && !(pw.length && drop >= 2)) { lab = 'Boa jogada'; key = 'boa'; icon = '✓'; }
      else if (drop < 15) { lab = 'Jogada imprecisa'; key = 'imprecisao'; icon = '?!'; }
      else if (drop < 30) { lab = 'Erro'; key = 'erro'; icon = '?'; }
      else { lab = 'Erro grave'; key = 'grave'; icon = '??'; }
      var bestMot = bc.best.p && bc.best.p.motifs ? bc.best.p.motifs.filter(function (x) { return ['mate', 'captura', 'garfo', 'cravada', 'espeto', 'descoberto', 'ameaca_mate'].indexOf(x.k) >= 0; }) : [];
      var missed = drop >= 8 && bestMot.length;
      var cat = u === bc.best.uci ? ' é a melhor jogada' + (d.r.reliable ? ' segundo o Stockfish.' : ' segundo o motor interno (provisório).') : (u === bc.pick.uci ? ' é a jogada recomendada para iniciantes.' : (bc.acceptable.some(function (a) { return a.uci === u; }) ? ' está entre as jogadas aceitáveis (C).' : null));
      played = { kind: drop < 8 ? 'ok' : (drop < 15 ? 'info' : 'bad'), text: '**' + (missed ? 'Melhor oportunidade perdida' : lab) + ':** ' + san + (cat ? cat : (drop < 8 ? (pw.length ? ' não perde muito na avaliação, mas contraria um princípio importante.' : ' mantém uma boa posição.') : ' — a melhor era ' + AL.san(fen, bc.best.uci) + (missed ? ', que ' + bestMot[0].t : '') + '.')) + ' (perda de ' + Math.round(drop) + ' pontos de probabilidade de vitória).' + (pw.length ? ' Atenção: o lance ' + pw.join(' e ') + '.' : '') + (drop >= 15 ? replyTxt : '') + (d.r.reliable ? '' : ' (classificação provisória: sem análise confiável do Stockfish)') };
      TP.badge = { sq: m.to, key: missed ? 'grave' : key, icon: missed ? '✗' : icon, label: lab };
    }
    g.make(m); TP.moves.push(u); TP.played = played;
    Sound.play(m.captured ? 'capture' : 'move');
    teach();
    pboard.animate([{ from: m.from, to: m.to }]);
  }
  function initAcademy() {
    lboard = new Board($('#lboard'), {
      canSelect: lessonCanSelect, targetsFor: lessonTargets,
      onMove: function (f, t) { lessonMove(f, t); },
      onSquare: function (sq) { lessonSquare(sq); }
    });
    pboard = new Board($('#pboard'), {
      canSelect: function (sq) { if (!TP) return false; var p = TP.g.b[sq]; return !!p && C.isWhite(p) === (TP.g.turn === 'w'); },
      targetsFor: function (sq) { if (!TP) return []; var out = {}; TP.g.moves().forEach(function (m) { if (m.from === sq) out[m.to] = { to: m.to, capture: !!m.captured }; }); return Object.keys(out).map(function (k) { return out[k]; }); },
      onMove: function (f, t) { teacherMove(f, t); }
    });
  }
  // aulas recomendadas para um relatório de partida
  function lessonRecsHtml(tagCount) {
    var rec = AL.recommend(tagCount || {}, acProg().prog, 3);
    if (!rec.length) return '';
    return '<div class="card acrec"><h4>🎓 Aulas recomendadas para você</h4><p class="sm muted">Com base nos erros e oportunidades desta partida.</p>' + rec.map(function (r) { return '<p><button class="btn sm" data-lesson="' + r.lesson.id + '">' + esc(r.lesson.title) + '</button> <small class="muted">' + r.reasonTags.map(function (t) { return esc((Coach.CONCEPTS[t] || { t: t }).t); }).join(', ') + '</small></p>'; }).join('') + '</div>';
  }
