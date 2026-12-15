/* Lógica da Academia: normalização das aulas, progresso, níveis, recomendações e "Professor de jogadas". */
var AcademyLogic = (function (C, Coach, Content) {
  'use strict';
  var sanPT = Coach.sanPT;
  var UCI_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

  // ---------- normalização das etapas ----------
  function fenOf(step) {
    if (step.fen && step.fen !== 'start') return step.fen;
    var g = new C.Game();
    if (step.pgn) step.pgn.split(/\s+/).filter(Boolean).forEach(function (s) { var m = g.moveFromSan(s); if (!m) throw new Error('lance inválido no pgn: ' + s); g.make(m); });
    return g.fen();
  }
  function toUci(g, mv) {
    var m = UCI_RE.test(mv) ? g.moveFromUci(mv) : g.moveFromSan(mv);
    return m ? C.uci(m) : null;
  }
  function mapMoves(g, obj, errs, label) {
    var out = {};
    Object.keys(obj || {}).forEach(function (k) { var u = toUci(g, k); if (!u) errs.push(label + ': lance ilegal "' + k + '"'); else out[u] = obj[k]; });
    return out;
  }
  // devolve a etapa com fen e lances em UCI resolvidos (memorizado)
  function norm(step) {
    if (step._n) return step._n;
    var errs = [], n = { errs: errs };
    try {
      n.fen = fenOf(step);
      var g = new C.Game(n.fen);
      // a posição não pode ter o lado que NÃO joga em xeque
      g.makeNull(); if (g.inCheck()) errs.push('posição ilegal: o lado que não joga está em xeque'); g.undoNull();
      if (step.t === 'move') { n.ok = mapMoves(g, step.ok, errs, 'ok'); n.alt = mapMoves(g, step.alt, errs, 'alt'); n.bad = mapMoves(g, step.bad, errs, 'bad'); }
      if (step.t === 'seq' || step.t === 'demo') {
        var t = new C.Game(n.fen), list = step.t === 'seq' ? step.line : step.moves, us = [];
        (list || []).forEach(function (mv) { var u = toUci(t, mv); if (!u) { errs.push('sequência: lance ilegal "' + mv + '"'); return; } us.push(u); t.make(t.moveFromUci(u)); });
        n.line = us;
      }
      if (step.t === 'click') {
        if (step.ans) n.ans = step.ans.slice();
        else if (step.piece) { var s = C.sqIndex(step.piece); n.ans = g.moves().filter(function (m) { return m.from === s; }).map(function (m) { return C.sqName(m.to); }).filter(function (x, i, a) { return a.indexOf(x) === i; }); }
        else if (step.auto === 'undefended_b' || step.auto === 'undefended_w') {
          var side = step.auto.slice(-1); n.ans = [];
          for (var q = 0; q < 64; q++) { var p = g.b[q]; if (!p || p.toLowerCase() === 'k' || C.isWhite(p) !== (side === 'w')) continue; if (!g.attackers(q, side).length) n.ans.push(C.sqName(q)); }
        }
      }
      if (step.t === 'reach') { n.from = step.from; n.to = step.to; }
    } catch (e) { errs.push(e.message); }
    step._n = n;
    return n;
  }

  // ---------- catálogo ----------
  var LESSONS = [], BY_ID = {};
  Content.modules.forEach(function (m) { m.lessons.forEach(function (l, i) { l.mod = m.id; l.index = i; LESSONS.push(l); BY_ID[l.id] = l; }); });
  function lesson(id) { return BY_ID[id] || null; }
  function exerciseCount(l) { return l.steps.filter(function (s) { return s.t === 'move' || s.t === 'seq' || s.t === 'click' || s.t === 'reach'; }).length; }
  function quizCount(l) { return l.steps.filter(function (s) { return s.t === 'quiz'; }).length; }

  // ---------- progresso ----------
  // prog[id] = {done, ex:{n, first}, why:{n, ok}, attempts, last, mastery}
  function mastery(p) {
    if (!p || !p.done) return 0;
    var exr = p.ex && p.ex.n ? p.ex.first / p.ex.n : null, wr = p.why && p.why.n ? p.why.ok / p.why.n : null;
    if (exr === null && wr === null) return 1;
    if (exr === null) return wr; if (wr === null) return exr;
    return 0.6 * exr + 0.4 * wr;
  }
  function moduleStats(prog, mod) {
    var ls = mod.lessons, done = 0, mastered = 0, sum = 0;
    ls.forEach(function (l) { var p = prog[l.id]; if (p && p.done) { done++; var m = mastery(p); sum += m; if (m >= 0.6) mastered++; } });
    return { total: ls.length, done: done, mastered: mastered, pct: Math.round(done / ls.length * 100), masteredPct: Math.round(mastered / ls.length * 100), avg: done ? sum / done : 0 };
  }
  var LEVELS = ['Iniciante absoluto', 'Iniciante', 'Básico', 'Intermediário', 'Avançado'];
  var REQ = [
    null,
    { text: 'Dominar 80% do Módulo 1 (Fundamentos).', test: function (s) { return s[1].masteredPct >= 80; } },
    { text: 'Dominar 80% do Módulo 2 (Abertura) e 50% do Módulo 3 (Táticas).', test: function (s) { return s[2].masteredPct >= 80 && s[3].masteredPct >= 50; } },
    { text: 'Dominar 80% do Módulo 3 e 60% dos Módulos 4 (Estratégia) e 5 (Defesa).', test: function (s) { return s[3].masteredPct >= 80 && s[4].masteredPct >= 60 && s[5].masteredPct >= 60; } },
    { text: 'Dominar 70% dos Módulos 6 (Finais) e 7 (Aberturas), com domínio médio de 75% ou mais.', test: function (s, all) { return s[6].masteredPct >= 70 && s[7].masteredPct >= 70 && all >= 0.75; } }
  ];
  function level(prog) {
    var stats = {}, sum = 0, n = 0;
    Content.modules.forEach(function (m) { stats[m.id] = moduleStats(prog, m); });
    LESSONS.forEach(function (l) { var p = prog[l.id]; if (p && p.done) { sum += mastery(p); n++; } });
    var avg = n ? sum / n : 0, lv = 0;
    for (var i = 1; i < REQ.length; i++) { if (REQ[i].test(stats, avg)) lv = i; else break; }
    return { index: lv, label: LEVELS[lv], next: lv + 1 < LEVELS.length ? { label: LEVELS[lv + 1], req: REQ[lv + 1].text } : null, stats: stats, avg: avg, done: n, total: LESSONS.length };
  }
  function nextLesson(prog) {
    for (var i = 0; i < LESSONS.length; i++) { var p = prog[LESSONS[i].id]; if (!p || !p.done) return LESSONS[i]; }
    return null;
  }
  function reviewList(prog) {
    return LESSONS.filter(function (l) { var p = prog[l.id]; return p && p.done && mastery(p) < 0.6; });
  }
  // recomendações a partir dos temas de erro das partidas (tagCount somado das últimas partidas)
  function recommend(tagCount, prog, max) {
    var scored = [];
    LESSONS.forEach(function (l) {
      var s = 0; (l.tags || []).forEach(function (t) { s += tagCount[t] || 0; });
      if (!s) return;
      var m = mastery(prog[l.id]);
      scored.push({ lesson: l, score: s * (1.2 - m), reasonTags: (l.tags || []).filter(function (t) { return tagCount[t]; }) });
    });
    scored.sort(function (a, b) { return b.score - a.score; });
    return scored.slice(0, max || 3);
  }

  // ---------- PROFESSOR DE JOGADAS ----------
  var HOME = { w: { N: [57, 62], B: [58, 61] }, b: { n: [1, 6], b: [2, 5] } };
  function isHome(p, sq) { var me = C.isWhite(p) ? 'w' : 'b', t = HOME[me][p] || HOME[me][p.toUpperCase()] || HOME[me][p.toLowerCase()]; return !!t && t.indexOf(sq) >= 0; }
  function castled(g, side) { var k = g.kings[side]; return side === 'w' ? (k === 62 || k === 58) : (k === 6 || k === 2); }
  function mobility(g, sq) { var n = 0; g._gen(false).forEach(function (m) { if (m.from === sq) n++; }); return n; }
  // princípios que um iniciante entende, avaliados na posição real
  function principles(fen, u) {
    var g = new C.Game(fen), m = g.moveFromUci(u); if (!m) return { score: -99, reasons: [], warn: [] };
    var me = g.turn, t = m.piece.toLowerCase(), ph = g.phase(), full = g.full, score = 0, reasons = [], warn = [];
    var opening = full <= 12 && ph > 0.6;
    if (m.flags === 'k' || m.flags === 'q') { score += 4; reasons.push('roca: o rei fica protegido e a torre entra em jogo'); }
    if ((t === 'n' || t === 'b') && isHome(m.piece, m.from)) { score += opening ? 3 : 1; reasons.push('desenvolve ' + (t === 'n' ? 'um cavalo' : 'um bispo') + ' que ainda estava na casa inicial'); }
    if (t === 'p' && opening && [3, 4].indexOf(m.from & 7) >= 0 && !m.captured) { score += full <= 3 ? 3 : 2; reasons.push('ocupa ou disputa o centro com um peão' + (full <= 2 ? ' e abre caminho para o bispo e a dama' : '')); }
    if (t === 'p' && opening && [2].indexOf(m.from & 7) >= 0 && full <= 3) { score += 1; reasons.push('disputa o centro pelo lado'); }
    if (m.captured) {
      var g2 = new C.Game(fen); g2.make(g2.moveFromUci(u));
      var back = g2.attackers(m.to, me === 'w' ? 'b' : 'w').length ? g2.see(m.to, me === 'w' ? 'b' : 'w') : 0;
      var net = C.VAL[m.captured.toLowerCase()] - Math.max(0, back);
      if (net >= 100) { score += 3; reasons.push('ganha material de forma simples (' + Math.round(net / 100) + ' ponto' + (net >= 200 ? 's' : '') + ')'); }
    }
    if (t === 'q' && opening && !m.captured) { score -= 3; warn.push('tira a dama cedo'); }
    if (t === 'k' && m.flags !== 'k' && m.flags !== 'q' && ph > 0.4) { score -= 3; warn.push('move o rei sem rocar'); }
    if (t === 'p' && opening && [0, 1, 6, 7].indexOf(m.from & 7) >= 0 && !m.captured) { score -= 2; warn.push('é um lance de peão na borda, sem relação com o centro'); }
    if (t === 'n' && ((m.to & 7) === 0 || (m.to & 7) === 7)) { score -= 1; warn.push('coloca o cavalo na borda'); }
    if (t === 'p' && opening && (m.from & 7) === 5 && !m.captured) { score -= 2; warn.push('enfraquece a diagonal do seu rei e tira a casa natural do cavalo'); }
    if (t === 'p' && opening && (m.from & 7) === 6 && (m.from >> 3) === (me === 'w' ? 6 : 1) && Math.abs((m.to >> 3) - (m.from >> 3)) === 2 && !m.captured) { score -= 1; warn.push('avança dois passos um peão do roque, deixando o rei exposto'); }
    if (opening && (t === 'n' || t === 'b') && !isHome(m.piece, m.from) && !m.captured) { score -= 1; warn.push('move de novo uma peça já desenvolvida'); }
    if (ph < 0.35 && t === 'k') { var c0 = Math.abs(3.5 - (m.from >> 3)) + Math.abs(3.5 - (m.from & 7)), c1 = Math.abs(3.5 - (m.to >> 3)) + Math.abs(3.5 - (m.to & 7)); if (c1 < c0) { score += 2; reasons.push('ativa o rei, que no final é uma peça forte'); } }
    if (t === 'r' && !m.captured) { var file = m.to & 7, open = true; for (var r = 0; r < 8; r++) { var q = g.b[r * 8 + file]; if (q && q.toLowerCase() === 'p') { open = false; break; } } if (open) { score += 1; reasons.push('coloca a torre numa coluna aberta'); } }
    var mot = Coach.motifsOf(fen, u).filter(function (x) { return x.k !== 'troca' && x.k !== 'roque'; });
    mot.forEach(function (x) { if (x.k === 'mate') score += 10; else if (['garfo', 'cravada', 'espeto', 'descoberto', 'captura', 'ameaca_mate'].indexOf(x.k) >= 0) score += 1; });
    if (mot.some(function (x) { return x.k === 'mate'; })) { warn = []; reasons.unshift('dá xeque-mate e encerra a partida'); }
    return { score: score, reasons: reasons, warn: warn, motifs: mot };
  }
  // escolhe a jogada "para aprender" entre as opções objetivamente saudáveis e separa as demais aceitáveis
  // lines: [{uci, cp, pv}] com cp do ponto de vista de quem joga, ordenadas da melhor para a pior
  function beginnerChoice(fen, lines) {
    if (!lines.length) return null;
    var best = lines[0], wpBest = Coach.winPct(best.cp);
    var drop = function (l) { return Math.max(0, wpBest - Coach.winPct(l.cp)); };
    var pool = lines.filter(function (l) { return drop(l) <= 5 && best.cp - l.cp <= 60; });
    var scored = pool.map(function (l) { var p = principles(fen, l.uci); return { uci: l.uci, cp: l.cp, pv: l.pv, p: p, s: p.score, drop: drop(l) }; });
    scored.sort(function (a, b) { return b.s - a.s || b.cp - a.cp; });
    var bp = principles(fen, best.uci), bestO = { uci: best.uci, cp: best.cp, pv: best.pv, p: bp, s: bp.score, drop: 0 };
    var pick = scored[0] && scored[0].s > bp.s ? scored[0] : bestO;
    var acceptable = lines.filter(function (l) { return l.uci !== best.uci && l.uci !== pick.uci && drop(l) <= 8; })
      .map(function (l) { return { uci: l.uci, cp: l.cp, pv: l.pv, p: principles(fen, l.uci), drop: drop(l) }; });
    var rejected = lines.filter(function (l) { return drop(l) > 8; }).map(function (l) { return { uci: l.uci, cp: l.cp, pv: l.pv, drop: drop(l) }; });
    return { pick: pick, best: bestO, same: pick.uci === best.uci, acceptable: acceptable, rejected: rejected, poolSize: pool.length };
  }
  function san(fen, u) { var g = new C.Game(fen), m = g.moveFromUci(u); return m ? sanPT(g.san(m)) : u; }
  function line(fen, ucis, n) { var g = new C.Game(fen), out = []; for (var i = 0; i < Math.min(n || 99, ucis.length); i++) { var m = g.moveFromUci(ucis[i]); if (!m) break; out.push(sanPT(g.san(m))); g.make(m); } return out.join(' '); }
  var NAMES = { p: 'peão', n: 'cavalo', b: 'bispo', r: 'torre', q: 'dama', k: 'rei' };
  var ART = { p: 'o', n: 'o', b: 'o', r: 'a', q: 'a', k: 'o' };
  function oN(p) { var t = p.toLowerCase(); return ART[t] + ' ' + NAMES[t]; }
  var CENTER = ['d4', 'e4', 'd5', 'e5'], EXT = ['c3', 'd3', 'e3', 'f3', 'c4', 'f4', 'c5', 'f5', 'c6', 'd6', 'e6', 'f6'];
  function controlled(g, side) { var out = {}; for (var s = 0; s < 64; s++) if (g.attackers(s, side).length) out[s] = 1; return out; }
  function attacksOfPiece(g, sq) { var me = C.isWhite(g.b[sq]) ? 'w' : 'b', out = []; for (var s = 0; s < 64; s++) if (g.attackers(s, me).indexOf(sq) >= 0) out.push(s); return out; }
  function regionName(sqs) {
    var c = 0, k = 0, q = 0;
    sqs.forEach(function (s) { var n = C.sqName(s); if (CENTER.indexOf(n) >= 0 || EXT.indexOf(n) >= 0) c++; else if ((s & 7) >= 5) k++; else if ((s & 7) <= 2) q++; });
    if (c >= k && c >= q && c) return 'o centro';
    if (k >= q && k) return 'o lado do rei (colunas f, g e h)';
    if (q) return 'o lado da dama (colunas a, b e c)';
    return '';
  }
  function developedCount(g, side) { var n = 0; ['n', 'b'].forEach(function (t) { var P = side === 'w' ? t.toUpperCase() : t; for (var s = 0; s < 64; s++) if (g.b[s] === P && !isHome(P, s)) n++; }); return n; }
  function spaceCount(g, side) { var ctl = controlled(g, side), n = 0; Object.keys(ctl).forEach(function (k) { var r = (+k) >> 3; if (side === 'w' ? r <= 3 : r >= 4) n++; }); return n; }
  function defendedCount(g, side) { var n = 0; for (var s = 0; s < 64; s++) { var p = g.b[s]; if (p && C.isWhite(p) === (side === 'w') && p.toLowerCase() !== 'k' && g.attackers(s, side).length) n++; } return n; }
  function kingHoles(g, side) { // casas vizinhas ao rei que nenhum peão próprio pode mais defender
    var k = g.kings[side], P = side === 'w' ? 'P' : 'p', out = 0, dir = side === 'w' ? -1 : 1;
    [1, 2].forEach(function (dist) { [-1, 0, 1].forEach(function (df) { var f = (k & 7) + df, r = (k >> 3) + dir * dist; if (f < 0 || f > 7 || r < 0 || r > 7) return; var s = r * 8 + f; if (g.b[s] === P) return; var def = false; [-1, 1].forEach(function (d2) { var ff = f + d2; if (ff < 0 || ff > 7) return; for (var rr = r - dir; rr >= 0 && rr < 8; rr -= dir) if (g.b[rr * 8 + ff] === P) def = true; }); if (!def) out++; }); });
    return out;
  }
  function pawnIssues(g, side) { var P = side === 'w' ? 'P' : 'p', files = [0, 0, 0, 0, 0, 0, 0, 0], d = 0, iso = 0; for (var s = 0; s < 64; s++) if (g.b[s] === P) files[s & 7]++; for (var f = 0; f < 8; f++) { if (files[f] > 1) d += files[f] - 1; if (files[f] && !(f > 0 && files[f - 1]) && !(f < 7 && files[f + 1])) iso += files[f]; } return { d: d, iso: iso }; }
  // explicação de um lance, com dados reais da posição. level: 'iniciante' | 'intermediario'
  function explain(fen, u, pv, level) {
    var g = new C.Game(fen), m = g.moveFromUci(u); if (!m) return null;
    var me = g.turn, opp = me === 'w' ? 'b' : 'w', t = m.piece.toLowerCase(), beg = level !== 'intermediario';
    var p = principles(fen, u), mot = p.motifs || [];
    var out = { reasons: p.reasons, warn: p.warn };
    // ideia
    var ideas = p.reasons.slice();
    mot.forEach(function (x) { if (['garfo', 'cravada', 'espeto', 'descoberto', 'captura', 'mate', 'promocao', 'defesa', 'ameaca_mate'].indexOf(x.k) >= 0) ideas.push(x.t); });
    // peça desenvolvida
    if (m.flags === 'k' || m.flags === 'q') out.peca = 'Nenhuma peça menor: é o roque. O rei vai para ' + C.sqName(m.to) + ' e a torre se aproxima do centro.';
    else if ((t === 'n' || t === 'b') && isHome(m.piece, m.from)) out.peca = (beg ? 'Seu ' + NAMES[t] + ' ainda estava na posição inicial. ' : '') + 'Desenvolve ' + oN(m.piece) + ' de ' + C.sqName(m.from) + ' para ' + C.sqName(m.to) + (beg ? ' ("desenvolver" é tirar a peça da casa inicial e colocá-la para trabalhar).' : '.');
    else if (t === 'p') out.peca = 'Nenhuma peça nova é desenvolvida: é um lance de peão' + (p.reasons.length ? ', que ' + p.reasons[0] : '') + '.';
    else out.peca = 'Reposiciona ' + oN(m.piece) + ' (de ' + C.sqName(m.from) + ' para ' + C.sqName(m.to) + ').';
    // região controlada
    var before = controlled(g, me);
    var g2 = new C.Game(fen); g2.make(m);
    var after = controlled(g2, me), gained = [];
    Object.keys(after).forEach(function (k) { if (!before[k]) gained.push(+k); });
    var keyGained = gained.filter(function (s) { var n = C.sqName(s); return CENTER.indexOf(n) >= 0 || EXT.indexOf(n) >= 0; });
    var rg = regionName(gained);
    out.regiao = gained.length ? 'Passa a controlar ' + (keyGained.length ? keyGained.slice(0, 4).map(C.sqName).join(', ') : gained.slice(0, 4).map(C.sqName).join(', ')) + (rg ? ', reforçando ' + rg : '') + (beg && keyGained.some(function (s) { return CENTER.indexOf(C.sqName(s)) >= 0; }) ? ' (as casas centrais são as mais importantes do tabuleiro)' : '') + '.' : 'Não ganha controle de casas novas; o objetivo do lance é outro.';
    // ameaça
    out.ameaca = mot.some(function (x) { return x.k === 'mate'; }) ? 'Xeque-mate: a partida termina.' : (mot.filter(function (x) { return ['ameaca', 'ameaca_mate', 'xeque', 'garfo', 'cravada', 'espeto', 'descoberto'].indexOf(x.k) >= 0; }).map(function (x) { return cap(x.t); }).join('; ') || 'Não cria uma ameaça imediata.') ;
    // peça vulnerável
    var hang = Coach.hangingFor(g2, me);
    out.vulneravel = hang && hang.gain >= 100 ? 'Atenção: ' + oN(hang.piece) + ' em ' + C.sqName(hang.sq) + ' fica vulnerável (pode ser capturad' + ART[hang.piece.toLowerCase()] + ' com ganho de cerca de ' + Math.round(hang.gain / 100) + ' ponto' + (hang.gain >= 200 ? 's' : '') + ').' : 'Nenhuma peça sua fica desprotegida depois do lance.';
    // resposta mais forte e plano, pela linha do motor
    if (pv && pv.length >= 2 && pv[0] === u) {
      var r = g2.moveFromUci(pv[1]);
      if (r) {
        var rm = Coach.motifsOf(g2.fen(), pv[1]).filter(function (x) { return x.k !== 'troca' && x.k !== 'roque'; });
        out.resposta = 'Resposta mais forte do adversário: ' + sanPT(g2.san(r)) + (rm.length ? ' (' + rm[0].t + ')' : '') + '.';
        var mine = []; var g3 = new C.Game(g2.fen()); g3.make(r);
        for (var i = 2; i < Math.min(pv.length, 7); i++) { var mm = g3.moveFromUci(pv[i]); if (!mm) break; if (i % 2 === 0) mine.push(sanPT(g3.san(mm))); g3.make(mm); }
        if (mine.length) out.proximos = 'Continuação sugerida pelo motor para você: ' + mine.join(', ') + '.';
      }
    }
    var plan = [], home = 0;
    for (var s3 = 0; s3 < 64; s3++) { var q3 = g2.b[s3]; if (q3 && C.isWhite(q3) === (me === 'w') && 'nb'.indexOf(q3.toLowerCase()) >= 0 && isHome(q3, s3)) home++; }
    if (home) plan.push('desenvolver ' + (home === 1 ? 'a peça menor que falta' : 'as ' + home + ' peças menores que faltam'));
    if (!castled(g2, me) && g2.phase() > 0.5) plan.push('rocar');
    if (g2.phase() < 0.35) plan.push('ativar o rei e empurrar peões passados');
    if (!plan.length) plan.push('melhorar a peça menos ativa e ocupar colunas abertas com as torres');
    out.plano = 'Plano geral: ' + plan.join(', ') + '.';
    out.ideia = ideas.length ? cap(ideas.slice(0, 2).join('; ')) + '.' : (beg ? 'Um lance de melhoria tranquila: não há tática imediata, e o lance mantém uma posição saudável.' : 'Lance posicional: a vantagem é sutil e aparece nas linhas do motor.');
    // extras para intermediários
    if (!beg) {
      var ex = [];
      var sp0 = spaceCount(g, me), sp1 = spaceCount(g2, me);
      if (sp1 !== sp0) ex.push('Espaço: controle de ' + sp0 + ' → ' + sp1 + ' casas no campo adversário.');
      var d0 = developedCount(g2, me), d1 = developedCount(g2, opp);
      if (g2.phase() > 0.5) ex.push('Desenvolvimento (peças menores fora de casa): você ' + d0 + ' × ' + d1 + ' adversário' + (d0 > d1 ? ' — vantagem de tempos.' : (d0 < d1 ? ' — o adversário está à frente em tempos.' : '.')));
      var ps0 = pawnIssues(g, me), ps1 = pawnIssues(g2, me);
      if (ps1.d > ps0.d || ps1.iso > ps0.iso) ex.push('Estrutura de peões: o lance cria ' + (ps1.d > ps0.d ? 'peões dobrados' : 'um peão isolado') + '.');
      else if (t === 'p' && !m.captured) ex.push('Estrutura de peões: sem novas fraquezas.');
      var h0 = kingHoles(g, me), h1 = kingHoles(g2, me);
      if (h1 > h0) ex.push('Casas fracas: surgem ' + (h1 - h0) + ' casa(s) perto do seu rei que nenhum peão pode mais defender.');
      var forcing = mot.filter(function (x) { return ['xeque', 'captura', 'ameaca', 'ameaca_mate', 'garfo', 'cravada', 'espeto', 'descoberto'].indexOf(x.k) >= 0; }).length;
      ex.push('Iniciativa: ' + (forcing ? 'lance forçante (obriga o adversário a reagir).' : 'lance tranquilo (o adversário fica livre para seguir o plano dele).'));
      var c0 = defendedCount(g, me), c1 = defendedCount(g2, me);
      ex.push('Coordenação: peças suas protegidas por outras: ' + c0 + ' → ' + c1 + '.');
      out.extras = ex;
    }
    return out;
  }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  // por que a melhor é superior às alternativas (com base nas avaliações e nos fatos)
  function compare(fen, bc, level) {
    var items = [bc.best].concat(bc.acceptable.slice(0, 2)), out = [];
    var bs = san(fen, bc.best.uci);
    items.slice(1).forEach(function (a) {
      var as = san(fen, a.uci), diff = (bc.best.cp - a.cp) / 100;
      var why = [];
      var bm = (bc.best.p.motifs || []).filter(function (x) { return x.k !== 'troca' && x.k !== 'roque'; });
      var am = (a.p.motifs || []).filter(function (x) { return x.k !== 'troca' && x.k !== 'roque'; });
      if (bm.length && !am.length) why.push(bs + ' ' + bm[0].t);
      if (a.p.warn.length) why.push(as + ' ' + a.p.warn[0]);
      if (!why.length && bc.best.p.reasons.length && !a.p.reasons.length) why.push(bs + ' ' + bc.best.p.reasons[0]);
      var ideaA = a.p.reasons[0] || (am[0] && am[0].t), ideaB = bc.best.p.reasons[0] || (bm[0] && bm[0].t);
      var txt = as + ' (' + Math.abs(diff).toFixed(2) + ' abaixo de ' + bs + ' na avaliação): ';
      if (ideaA && ideaB && ideaA === ideaB) txt += 'As duas jogadas têm a mesma ideia (' + ideaA + '). ';
      else if (ideaA && ideaB) txt += as + ' ' + ideaA + ', enquanto ' + bs + ' ' + ideaB + '. ';
      else if (ideaA) txt += as + ' ' + ideaA + '. ';
      if (why.length) txt += why.join('; ') + '. ';
      txt += a.drop <= 3 ? 'A diferença é pequena: as duas jogadas são boas e nenhuma é erro.' : 'O motor prefere ' + bs + '; a diferença aparece nas linhas (' + line(fen, a.pv || [a.uci], 4) + ').';
      out.push(txt);
    });
    return out;
  }
  return {
    norm: norm, lessons: LESSONS, lesson: lesson, modules: Content.modules, exerciseCount: exerciseCount, quizCount: quizCount,
    mastery: mastery, moduleStats: moduleStats, level: level, LEVELS: LEVELS, nextLesson: nextLesson, reviewList: reviewList, recommend: recommend,
    principles: principles, beginnerChoice: beginnerChoice, explain: explain, compare: compare, san: san, line: line
  };
})(ChessCore, Coach, AcademyContent);
if (typeof module !== 'undefined') module.exports = AcademyLogic;
