  // =====================================================================
  // BIBLIOTECA: aberturas interativas, comparação, conceitos visuais
  // (inserida no escopo do app pelo build; usa Board, AL, Engine, openLesson…)
  // =====================================================================
  var LIB = { from: null, viewers: [], key: null };
  var OPLY = { italiana: 5, espanhola: 5, londres: 3, 'gambito-dama': 3, escocesa: 5, siciliana: 2, francesa: 4, 'caro-kann': 4, 'classica-e5': 2, eslava: 4, 'india-rei': 8, nimzo: 6 };
  var LVCLS = { 'Iniciante': 'lv-ini', 'Intermediário': 'lv-int', 'Avançado': 'lv-adv' };
  var PNAME = { p: 'peão', n: 'cavalo', b: 'bispo', r: 'torre', q: 'dama', k: 'rei' };
  var PART = { p: 'o', n: 'o', b: 'o', r: 'a', q: 'a', k: 'o' };
  function firstSentence(s) { s = String(s || '').replace(/\*\*/g, ''); var i = s.search(/[.!?](\s|$)/); return i > 0 ? s.slice(0, i + 1) : s; }
  function lvPill(lv) { return '<span class="pill ' + (LVCLS[lv] || '') + '"><i class="lvbars"><b></b><b></b><b></b></i>' + esc(lv) + '</span>'; }
  function lineText(start, sans, n) { // "1. e4 e5 2. Cf3 Cc6"
    var g = new C.Game(start || C.START), out = [], num = g.full || 1;
    for (var i = 0; i < Math.min(n === undefined ? sans.length : n, sans.length); i++) {
      var m = g.moveFromInput(sans[i]); if (!m) break;
      var t = sanPT(g.san(m));
      if (g.turn === 'w') out.push(num + '. ' + t); else { if (!out.length) out.push(num + '... ' + t); else out.push(t); num++; }
      g.make(m);
    }
    return out.join(' ');
  }
  function playSans(start, sans) { var g = new C.Game(start || C.START); (sans || []).forEach(function (s) { var m = g.moveFromInput(s); if (m) g.make(m); }); return g; }
  function startOfDemo(d) { var g = new C.Game(d.fen || C.START); if (d.pgn) g = playSans(d.fen, d.pgn.split(/\s+/).filter(Boolean)); return g; }
  // tabuleiro estático em miniatura
  function miniBoard(g, opts) {
    opts = opts || {}; var hl = {}; (opts.hl || []).forEach(function (s) { hl[typeof s === 'number' ? s : C.sqIndex(s)] = 1; });
    var last = opts.last || [], flip = opts.orient === 'b', h = '';
    for (var d = 0; d < 64; d++) {
      var sq = flip ? 63 - d : d, r = sq >> 3, f = sq & 7, p = g.b[sq];
      var cls = ((r + f) & 1) ? 'd' : 'l';
      if (last.indexOf(sq) >= 0) cls += ' lm'; if (hl[sq]) cls += ' hh';
      h += '<i class="' + cls + '">' + (p ? glyph(p) : '') + '</i>';
    }
    return '<div class="mb8' + (opts.pawns ? ' pawnfocus' : '') + '" aria-hidden="true">' + h + '</div>';
  }
  function describeMove(g, m) {
    var who = g.turn === 'w' ? 'brancas' : 'pretas', t = m.piece.toLowerCase(), s;
    if (m.flags === 'k') s = 'Roque pequeno: o rei vai de ' + C.sqName(m.from) + ' para ' + C.sqName(m.to) + ' e a torre passa para o outro lado dele.';
    else if (m.flags === 'q') s = 'Roque grande: o rei vai de ' + C.sqName(m.from) + ' para ' + C.sqName(m.to) + ' e a torre passa para o outro lado dele.';
    else if (m.captured) s = cap1(PART[t] + ' ' + PNAME[t] + ' de ' + C.sqName(m.from) + ' captura ' + PART[m.captured.toLowerCase()] + ' ' + PNAME[m.captured.toLowerCase()] + ' em ' + C.sqName(m.to) + (m.flags === 'e' ? ' (en passant)' : '') + '.');
    else s = cap1(PART[t] + ' ' + PNAME[t] + ' vai de ' + C.sqName(m.from) + ' para ' + C.sqName(m.to) + '.');
    if (m.promotion) s += ' O peão é promovido a ' + PNAME[m.promotion.toLowerCase()] + '.';
    var g2 = new C.Game(g.fen()); g2.make(m); var st = g2.status();
    if (st && st.reason === 'checkmate') s += ' É xeque-mate.'; else if (g2.inCheck()) s += ' O lance dá xeque.';
    return { who: who, text: s };
  }
  function cap1(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ---------- reprodutor de lances com explicação (usado por aberturas, conceitos e comparação) ----------
  // cfg: { start, moves:[[san, motivo, extras]], board, ctrl, expl, list, intro, plans:{w,b}, marks, hl, orient, compact, onStep, sf }
  function Viewer(cfg) {
    var self = this; this.cfg = cfg; this.i = 0; this.timer = null;
    var g = new C.Game(cfg.start || C.START);
    this.states = [{ fen: g.fen(), b: g.b.slice() }]; this.mv = []; this.sans = [];
    cfg.moves.forEach(function (e) { var m = g.moveFromInput(e[0]); if (!m) return; var d = describeMove(g, m); var fenB = g.fen(); self.sans.push(sanPT(g.san(m))); g.make(m); self.mv.push({ m: m, u: C.uci(m), d: d, fenB: fenB, e: e }); self.states.push({ fen: g.fen(), b: g.b.slice() }); });
    this.board = new Board(cfg.board, {});
    if (cfg.orient) this.board.orient = cfg.orient;
    if (cfg.ctrl) this.buildCtrl();
    this.go(cfg.startAt || 0, true);
    LIB.viewers.push(this);
  }
  var VP = Viewer.prototype;
  VP.buildCtrl = function () {
    var self = this, c = this.cfg.ctrl;
    c.innerHTML = '<div class="vctrl"><button class="vbtn" data-a="reset" title="Reiniciar"><span>⟲</span><small>Reiniciar</small></button><button class="vbtn" data-a="prev" title="Voltar um lance"><span>◀</span><small>Voltar</small></button><button class="vbtn pri" data-a="play" title="Reproduzir"><span>▶</span><small>Reproduzir</small></button><button class="vbtn" data-a="next" title="Avançar um lance"><span>▶|</span><small>Avançar</small></button></div><div class="vcount muted sm"></div>';
    $$('[data-a]', c).forEach(function (b) { b.onclick = function () { var a = b.dataset.a; if (a === 'reset') { self.pause(); self.go(0); } if (a === 'prev') { self.pause(); self.go(self.i - 1); } if (a === 'next') { self.pause(); self.go(self.i + 1, false, true); } if (a === 'play') self.toggle(); }; });
  };
  VP.toggle = function () { if (this.timer) this.pause(); else this.play(); };
  VP.play = function () {
    var self = this; if (this.i >= this.mv.length) this.go(0);
    this.timer = setInterval(function () { if (self.i >= self.mv.length) { self.pause(); return; } self.go(self.i + 1, false, true); }, this.cfg.speed || 2200);
    this.updCtrl(); if (this.i < this.mv.length) this.go(this.i + 1, false, true);
  };
  VP.pause = function () { if (this.timer) { clearInterval(this.timer); this.timer = null; } this.updCtrl(); };
  VP.updCtrl = function () {
    var c = this.cfg.ctrl; if (!c) return;
    var pb = $('[data-a="play"]', c); if (pb) { pb.innerHTML = this.timer ? '<span>⏸</span><small>Pausar</small>' : (this.i >= this.mv.length && this.mv.length ? '<span>↺</span><small>Repetir</small>' : '<span>▶</span><small>Reproduzir</small>'); pb.title = this.timer ? 'Pausar' : 'Reproduzir'; }
    $('[data-a="prev"]', c).disabled = this.i <= 0; $('[data-a="next"]', c).disabled = this.i >= this.mv.length; $('[data-a="reset"]', c).disabled = this.i <= 0 && !this.timer;
    var cnt = $('.vcount', c); if (cnt) cnt.textContent = 'Lance ' + this.i + ' de ' + this.mv.length;
  };
  VP.go = function (i, silent, anim) {
    i = Math.max(0, Math.min(this.mv.length, i)); var prev = this.i; this.i = i;
    var st = this.states[i], hl = {}, arrows = [], rings = [], ex = {};
    if (i > 0) { var mv = this.mv[i - 1]; hl.last = [mv.m.from, mv.m.to]; ex = mv.e[2] || {}; arrows = arrowsOf(ex.arrows); rings = sqs(ex.marks); var gg = new C.Game(st.fen); if (gg.inCheck()) hl.check = gg.kings[gg.turn]; }
    else rings = sqs(this.cfg.marks);
    if (this.sfArrow && this.sfArrow.i === i) arrows = arrows.concat([this.sfArrow.a]);
    this.board.set(st.b, hl, arrows, { rings: rings, hl: sqs(this.cfg.hl) });
    if (anim && i === prev + 1 && i > 0) { var m = this.mv[i - 1].m; var an = [{ from: m.from, to: m.to }]; if (m.flags === 'k' || m.flags === 'q') { var r = m.from >> 3; an.push(m.flags === 'k' ? { from: r * 8 + 7, to: r * 8 + 5 } : { from: r * 8, to: r * 8 + 3 }); } this.board.animate(an); if (App.settings.sound) Sound.play(m.captured ? 'capture' : 'move'); }
    this.updCtrl();
    if (this.cfg.expl) this.cfg.expl.innerHTML = this.explHtml(i);
    if (this.cfg.list) this.drawList();
    if (this.cfg.onStep) this.cfg.onStep(i, this);
    var sb = this.cfg.expl && $('[data-sf]', this.cfg.expl); var self = this; if (sb) sb.onclick = function () { self.sfCheck(); };
  };
  VP.planFor = function (i) {
    if (i === 0) return '';
    var side = this.mv[i - 1].fenB.split(' ')[1];
    for (var k = i - 1; k >= 0; k--) { var e = this.mv[k].e[2] || {}; if (this.mv[k].fenB.split(' ')[1] === side && e.p) return e.p; }
    var pl = this.cfg.plans && this.cfg.plans[side]; return pl && pl.length ? 'Plano geral das ' + (side === 'w' ? 'brancas' : 'pretas') + ': ' + pl[0].charAt(0).toLowerCase() + pl[0].slice(1) + '.' : '';
  };
  VP.explHtml = function (i) {
    if (i === 0) return '<div class="xcard intro">' + (this.cfg.intro || '<p class="muted">Aperte ▶ <b>Reproduzir</b> ou <b>Avançar</b> para ver cada lance com a explicação.</p>') + '</div>';
    var mv = this.mv[i - 1], e = mv.e, ex = e[2] || {}, num = Math.ceil(i / 1), sideW = mv.fenB.split(' ')[1] === 'w';
    var auto = null; try { auto = AL.explain(mv.fenB, mv.u, null, 'iniciante'); } catch (er) { }
    var motivo = e[1] || (auto && auto.ideia) || '';
    var efeito = ex.e || (auto && auto.regiao) || '';
    var ameaca = ex.t || (auto && auto.ameaca && !/^Não cria/.test(auto.ameaca) ? auto.ameaca : '') || (auto && auto.warn && auto.warn.length ? 'Atenção: o lance ' + auto.warn.join(' e ') + '.' : '') || 'Nenhuma ameaça direta: o lance melhora a posição.';
    var nxt = this.mv[i], resp = ex.r || (nxt ? 'Na linha de referência, as ' + (sideW ? 'pretas' : 'brancas') + ' respondem **' + this.sans[i] + '**' + (nxt.e[1] ? ': ' + firstSentence(nxt.e[1]).charAt(0).toLowerCase() + firstSentence(nxt.e[1]).slice(1) : '.') : 'Fim da linha de referência. Use “Avaliar com o Stockfish” para ver as opções a partir daqui.');
    var plano = this.planFor(i);
    var row = function (ic, lab, txt, cls) { return txt ? '<div class="xrow ' + (cls || '') + '"><span class="xic">' + ic + '</span><div><b class="xl">' + lab + '</b><p>' + md(txt) + '</p></div></div>' : ''; };
    var moveNo = this.cfg.start ? '' : (Math.floor((i - 1) / 2) + 1) + (sideW ? '. ' : '... ');
    return '<div class="xcard"><div class="xhead"><span class="xnum">' + i + '</span><div><b class="xsan">' + esc(moveNo + this.sans[i - 1]) + '</b> <span class="muted sm">— ' + (sideW ? 'Brancas' : 'Pretas') + '</span></div></div>' +
      row('♟', '1. O movimento', mv.d.text) + row('💡', '2. O motivo', motivo) + row('◎', '3. O efeito', efeito) + row('⚔', '4. Ameaça ou proteção', ameaca) + row('↩', '5. A resposta adversária', resp) + row('➜', '6. O plano', plano) +
      (this.cfg.sf !== false ? '<div class="xsf"><button class="lnk sm" data-sf>🔎 Avaliar esta posição com o Stockfish</button><span class="xsfo sm"></span></div>' : '') + '</div>';
  };
  VP.sfCheck = async function () {
    var self = this, i = this.i, st = this.states[i], out = $('.xsfo', this.cfg.expl);
    var g = new C.Game(st.fen); if (g.status()) { if (out) out.textContent = ' Fim de partida nesta posição.'; return; }
    if (out) out.innerHTML = ' <span class="spin"></span> analisando com ' + esc(Engine.label()) + '…';
    var r = await Engine.analyze({ fen: st.fen, startFen: st.fen, moves: [] }, 'eval');
    if (this.i !== i || !out) return;
    var bm = g.moveFromUci(r.bestmove), cp = Coach.cpOf(r.score);
    out.innerHTML = ' Avaliação: <b>' + Coach.fmtEval(g.turn === 'w' ? cp : -cp) + '</b> (do ponto de vista das brancas) · melhor lance agora: <b>' + (bm ? esc(sanPT(g.san(bm))) : '—') + '</b> · ' + esc(Engine.label()) + (r.depth ? ', profundidade ' + r.depth : '') + (r.reliable ? '' : ' — <b>provisório</b>' + (r.sf ? ' (profundidade baixa)' : ' (sem o Stockfish: motor interno)'));
    if (bm) { this.sfArrow = { i: i, a: { from: bm.from, to: bm.to, color: 'var', dashed: true } }; var keep = out.innerHTML; this.go(i, true); var o2 = $('.xsfo', this.cfg.expl); if (o2) o2.innerHTML = keep; var sb = $('[data-sf]', this.cfg.expl); if (sb) sb.onclick = function () { self.sfCheck(); }; }
  };
  VP.drawList = function () {
    var self = this, L = this.cfg.list;
    L.innerHTML = '<ol class="mvlist">' + this.mv.map(function (mv, k) { var w = mv.fenB.split(' ')[1] === 'w'; return '<li><button class="mvi' + (k + 1 === self.i ? ' on' : '') + '" data-k="' + (k + 1) + '"><span class="mvn">' + (k + 1) + '</span><span class="mvt"><b>' + esc(self.sans[k]) + '</b> <small>— ' + (w ? 'Brancas' : 'Pretas') + '</small><small class="mvd">' + esc(firstSentence(mv.e[1] || '')) + '</small></span></button></li>'; }).join('') + '</ol>';
    $$('[data-k]', L).forEach(function (b) { b.onclick = function () { self.pause(); self.go(+b.dataset.k); }; });
    var on = $('.mvi.on', L); if (on && on.scrollIntoView) { var box = L; var top = on.offsetTop - box.offsetTop; if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 60) box.scrollTop = top - 40; }
  };
  function stopViewers() { LIB.viewers.forEach(function (v) { v.pause(); }); LIB.viewers = []; }
  document.addEventListener('keydown', function (e) {
    if (App.view !== 'academy' || $('#ac-lib').hidden || /input|select|textarea/i.test((e.target || {}).tagName || '')) return;
    var v = LIB.viewers[LIB.viewers.length - 1]; if (!v || !LIB.keys) return;
    if (e.key === 'ArrowRight') { v.pause(); v.go(v.i + 1, false, true); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { v.pause(); v.go(v.i - 1); e.preventDefault(); }
  });

  // ---------- navegação da Academia ----------
  function acTabs(active) {
    var t = [['aulas', '📚', 'Aulas'], ['aberturas', '♞', 'Aberturas'], ['comparar', '⚖', 'Comparar'], ['conceitos', '◈', 'Conceitos'], ['professor', '🎓', 'Professor']];
    return '<nav class="actabs" aria-label="Seções da Academia">' + t.map(function (x) { return '<button class="actab' + (x[0] === active ? ' on' : '') + '" data-actab="' + x[0] + '"><span>' + x[1] + '</span>' + x[2] + '</button>'; }).join('') + '</nav>';
  }
  function bindTabs(root) {
    $$('[data-actab]', root).forEach(function (b) { b.onclick = function () { var k = b.dataset.actab; LIB.from = null; if (k === 'aulas') { LP = null; TP = null; renderAcademy(); } else if (k === 'aberturas') openOpenings(); else if (k === 'comparar') openCompare(); else if (k === 'conceitos') openConcepts(); else if (k === 'professor') openTeacher(); }; });
  }
  function libPage(html, keys) {
    stopViewers(); stopLessonTimers(); LP = null; TP = null;
    show('academy');
    $('#ac-home').hidden = true; $('#ac-lesson').hidden = true; $('#ac-teacher').hidden = true; $('#ac-lib').hidden = false;
    $('#ac-lib').innerHTML = html; LIB.keys = !!keys; bindTabs($('#ac-lib'));
    $$('[data-goback]', $('#ac-lib')).forEach(function (b) { b.onclick = goBack; });
    $$('[data-opening]', $('#ac-lib')).forEach(function (b) { b.onclick = function () { openOpening(b.dataset.opening); }; });
    $$('[data-concept]', $('#ac-lib')).forEach(function (b) { b.onclick = function () { openConcept(b.dataset.concept); }; });
    $$('[data-lesson]', $('#ac-lib')).forEach(function (b) { b.onclick = function () { openLesson(b.dataset.lesson); }; });
    window.scrollTo(0, 0);
  }
  function goBack() { var f = LIB.from; LIB.from = null; stopViewers(); if (f === 'analysis') show('analysis'); else if (f === 'concepts') openConcepts(); else if (f === 'compare') openCompare(); else openOpenings(); }
  function backBtn(label) { return '<button class="backb" data-goback aria-label="Voltar">←</button>'; }

  // ---------- biblioteca de aberturas ----------
  function openingCard(o) {
    var g = playSans(null, o.moves.slice(0, OPLY[o.id] || o.moves.length).map(function (m) { return m[0]; }));
    var lm = g.history && g.history.length ? null : null;
    return '<button class="opcard" data-opening="' + o.id + '">' + miniBoard(g, { orient: o.side }) + '<span class="opc-t"><b>' + esc(o.name) + '</b><small>' + esc(o.tagline) + '</small><small class="muted">' + esc(lineText(null, o.moves.slice(0, OPLY[o.id] || 4).map(function (m) { return m[0]; }))) + '</small>' + lvPill(o.level) + '</span><span class="chev">›</span></button>';
  }
  function openOpenings(filter) {
    LIB.filter = filter || LIB.filter || 'all';
    var f = LIB.filter, prog = acProg().prog;
    var cats = [['all', '', 'Todas'], ['w', 'dot-w', 'Brancas'], ['e4', 'dot-e4', 'Pretas (contra 1.e4)'], ['d4', 'dot-d4', 'Pretas (contra 1.d4)']];
    var exDone = Openings.list.filter(function (o) { var p = prog[o.exercise]; return p && p.done; }).length;
    var html = acTabs('aberturas') + '<div class="libgrid"><aside class="card libside"><div class="lh"><span class="lhic">🎓</span><div><h2>Academia</h2><p class="muted sm">Aprenda as aberturas e pratique com exercícios.</p></div></div>' +
      '<button class="sidebtn on">♞ Aprenda as aberturas</button><button class="sidebtn" id="lib-cmp">⚖ Compare as aberturas</button><button class="sidebtn" id="lib-ex">✎ Exercícios de aberturas <small>' + exDone + '/' + Openings.list.length + '</small></button>' +
      '<h4 class="sm muted" style="margin-top:14px">Categorias</h4>' + cats.map(function (c) { return '<button class="catb' + (f === c[0] ? ' on' : '') + '" data-cat="' + c[0] + '">' + (c[1] ? '<i class="cdot ' + c[1] + '"></i>' : '') + c[2] + '</button>'; }).join('') + '</aside><div>';
    ['w', 'e4', 'd4'].forEach(function (k) {
      if (f !== 'all' && f !== k) return;
      html += '<h3 class="libh">' + esc(Openings.CLS[k]) + '</h3><div class="opgrid">' + Openings.list.filter(function (o) { return o.cls === k; }).map(openingCard).join('') + '</div>';
    });
    html += '<p class="sm muted">Todas as sequências foram conferidas pelas regras do jogo e revisadas com o Stockfish. As explicações seguem o padrão: movimento, motivo, efeito, ameaça ou proteção, resposta adversária e plano.</p></div></div>';
    libPage(html);
    $$('[data-cat]', $('#ac-lib')).forEach(function (b) { b.onclick = function () { openOpenings(b.dataset.cat); }; });
    $('#lib-cmp').onclick = function () { openCompare(); };
    $('#lib-ex').onclick = function () { var next = Openings.list.filter(function (o) { var p = prog[o.exercise]; return !p || !p.done; })[0] || Openings.list[0]; openLesson(next.exercise); };
  }
  function openOpening(id, from) {
    var o = Openings.get(id); if (!o) return;
    if (from) LIB.from = from;
    var sans = o.moves.map(function (m) { return m[0]; });
    var exP = acProg().prog[o.exercise];
    var html = acTabs('aberturas') + '<div class="lib-head card">' + backBtn() + '<div class="lh-t"><h2>' + esc(o.name) + '</h2><p class="muted">' + esc(lineText(null, sans, OPLY[o.id] || 6)) + ' · <span class="sm">' + esc(Openings.CLS[o.cls]) + ' · ECO ' + esc(o.eco) + '</span></p></div>' + lvPill(o.level) + '<button class="btn ghost sm repbtn" data-report title="Registrar um problema nesta demonstração">⚑ Informar erro</button></div>' +
      '<div class="opview"><div class="opv-l card"><div class="bwrap"><div class="board" id="op-board"></div></div><div id="op-ctrl"></div></div>' +
      '<div class="opv-r"><div id="op-expl"></div><div class="card mvbox"><h4>Lances da linha</h4><div id="op-list" class="mvscroll"></div></div>' +
      '<div class="objbox"><h4>💡 Objetivo da abertura</h4><p>' + md(o.objetivo) + '</p></div></div></div>' +
      '<div class="opinfo">' +
      '<div class="card"><h4>Ideias principais</h4><ul class="checks">' + o.ideias.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' +
      '<div class="card"><h4>Planos comuns</h4><p class="sm"><b>Brancas</b></p><ul class="sm">' + o.planos.w.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul><p class="sm"><b>Pretas</b></p><ul class="sm">' + o.planos.b.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' +
      '<div class="card"><h4>Pontos fortes e fracos</h4><ul class="pros sm">' + o.fortes.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul><ul class="cons sm">' + o.fracos.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' +
      '<div class="card warnbox"><h4>⚠ Erros frequentes</h4><ul class="sm">' + o.erros.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' +
      '<div class="card"><h4>Fixação</h4><p class="sm">Nível de dificuldade: ' + lvPill(o.level) + '</p><p class="sm muted">Exercícios sobre as ideias da abertura (não sobre decorar lances).' + (exP && exP.done ? ' Concluído: domínio ' + Math.round(AL.mastery(exP) * 100) + '%.' : '') + '</p>' +
      '<div class="row"><button class="btn primary" data-lesson="' + o.exercise + '">✎ Fazer exercícios</button>' + (o.lesson ? '<button class="btn" data-lesson="' + o.lesson + '">Aula completa</button>' : '') + '</div>' +
      '<label class="inl sm" style="margin-top:8px">Comparar com <select id="op-cmp"><option value="">escolha…</option>' + Openings.list.filter(function (x) { return x.id !== o.id; }).map(function (x) { return '<option value="' + x.id + '">' + esc(x.name) + '</option>'; }).join('') + '</select></label></div>' +
      '</div>';
    libPage(html, true);
    var intro = '<h4>' + esc(o.name) + '</h4>' + (o.note ? '<p class="note">' + md(o.note) + '</p>' : '') + '<p>' + md(o.objetivo) + '</p><p class="muted sm">Aperte ▶ <b>Reproduzir</b> para ver a sequência lance a lance, ou use as setas do teclado.</p>';
    new Viewer({ moves: o.moves, board: $('#op-board'), ctrl: $('#op-ctrl'), expl: $('#op-expl'), list: $('#op-list'), intro: intro, plans: o.planos, orient: o.side });
    $('#op-cmp').onchange = function (e) { if (e.target.value) openCompare(o.id, e.target.value); };
  }

  // ---------- comparação ----------
  function cmpData(a, b) {
    var k = Openings.compares[a.id + '|' + b.id], swap = false;
    if (!k && Openings.compares[b.id + '|' + a.id]) { k = Openings.compares[b.id + '|' + a.id]; swap = true; }
    if (k) { var sw = function (arr) { return swap ? arr.slice().reverse() : arr; }; return { resposta: sw(k.resposta), estrutura: sw(k.estrutura), planos: sw(k.planos), vantagens: sw(k.vantagens), complexidade: [k.complexidade], iniciante: [k.iniciante], curated: true }; }
    var keyMove = function (o) { var n = OPLY[o.id] || 2, e = o.moves[n - 1]; return '**' + o.name + ' (' + lineText(null, o.moves.slice(0, n).map(function (m) { return m[0]; })) + '):** ' + (e && e[1] ? e[1] : o.tagline); };
    var side = function (o) { return o.side; };
    var LV = { 'Iniciante': 1, 'Intermediário': 2, 'Avançado': 3 };
    var cx = LV[a.level] === LV[b.level] ? 'As duas têm nível de dificuldade parecido (' + a.level.toLowerCase() + '). A diferença está no tipo de jogo: ' + a.tagline.toLowerCase() + ' × ' + b.tagline.toLowerCase() : 'A **' + (LV[a.level] > LV[b.level] ? a.name : b.name) + '** é mais complexa (nível ' + (LV[a.level] > LV[b.level] ? a.level : b.level).toLowerCase() + ').';
    var easy = LV[a.level] === LV[b.level] ? 'Ambas são adequadas para o seu nível se você entender as ideias principais; escolha a que combina com o seu estilo.' : 'Para quem está começando, a **' + (LV[a.level] < LV[b.level] ? a.name : b.name) + '** tende a ser mais adequada: ' + firstSentence((LV[a.level] < LV[b.level] ? a : b).fortes[0]).toLowerCase();
    return {
      resposta: [keyMove(a), keyMove(b)],
      estrutura: ['**' + a.name + ':** ' + a.ideias.slice(0, 2).join('; ') + '.', '**' + b.name + ':** ' + b.ideias.slice(0, 2).join('; ') + '.'],
      planos: ['**' + a.name + ' (' + (side(a) === 'w' ? 'brancas' : 'pretas') + '):** ' + a.planos[side(a)].slice(0, 2).join('; ') + '.', '**' + b.name + ' (' + (side(b) === 'w' ? 'brancas' : 'pretas') + '):** ' + b.planos[side(b)].slice(0, 2).join('; ') + '.'],
      vantagens: ['**' + a.name + ':** + ' + a.fortes[0].toLowerCase() + '; − ' + a.fracos[0].toLowerCase() + '.', '**' + b.name + ':** + ' + b.fortes[0].toLowerCase() + '; − ' + b.fracos[0].toLowerCase() + '.'],
      complexidade: [cx], iniciante: [easy], curated: false
    };
  }
  function openCompare(aId, bId) {
    var a = Openings.get(aId || LIB.cmpA || 'siciliana'), b = Openings.get(bId || LIB.cmpB || 'francesa');
    if (a.id === b.id) b = Openings.list.filter(function (x) { return x.id !== a.id; })[0];
    LIB.cmpA = a.id; LIB.cmpB = b.id;
    var opts = function (sel) { return ['w', 'e4', 'd4'].map(function (k) { return '<optgroup label="' + esc(Openings.CLS[k]) + '">' + Openings.list.filter(function (o) { return o.cls === k; }).map(function (o) { return '<option value="' + o.id + '"' + (o.id === sel ? ' selected' : '') + '>' + esc(o.name) + '</option>'; }).join('') + '</optgroup>'; }).join(''); };
    var d = cmpData(a, b);
    var col = function (o, k) { return '<div class="cmpcol card"><div class="cmph"><select data-cmpsel="' + k + '" aria-label="Abertura ' + (k === 'a' ? 'da esquerda' : 'da direita') + '">' + opts(o.id) + '</select>' + lvPill(o.level) + '</div><p class="muted sm cmpl">' + esc(lineText(null, o.moves.slice(0, OPLY[o.id] || 4).map(function (m) { return m[0]; }))) + '</p><div class="bwrap"><div class="board" id="cmp-b' + k + '"></div></div><div id="cmp-c' + k + '"></div><div id="cmp-x' + k + '" class="cmpx"></div><p class="sm tagl">' + esc(o.tagline) + '</p></div>'; };
    var sec = function (ic, t, arr) { return '<div class="cmpsec"><h4><span class="ok-ic">✓</span> ' + t + '</h4>' + arr.map(function (x) { return '<p>' + md(x) + '</p>'; }).join('') + '</div>'; };
    var html = acTabs('comparar') + '<div class="lib-head card">' + (LIB.from ? backBtn() : '') + '<div class="lh-t"><h2>⚖ Compare as aberturas</h2><p class="muted">Veja as diferenças no tabuleiro: estrutura de peões, planos e complexidade.</p></div></div>' +
      '<div class="cmpgrid">' + col(a, 'a') + '<div class="vs">VS</div>' + col(b, 'b') + '</div>' +
      '<div class="cmptools card"><button class="btn sm" id="cmp-key">Posição característica</button><button class="btn sm" id="cmp-end">Estrutura típica (fim da linha)</button><button class="btn sm" id="cmp-prev">◀ Voltar os dois</button><button class="btn sm primary" id="cmp-next">Avançar os dois ▶</button><button class="btn sm" id="cmp-reset">⟲ Reiniciar</button><label class="chk sm"><input type="checkbox" id="cmp-pawns"> Destacar só os peões (estrutura)</label></div>' +
      '<div class="card cmpbody">' + sec('', 'Como cada uma começa', d.resposta) + sec('', 'Estrutura de peões e ideias', d.estrutura) + sec('', 'Planos típicos', d.planos) + sec('', 'Vantagens e desvantagens', d.vantagens) + sec('', 'Complexidade estratégica', d.complexidade) + sec('', 'Qual escolher para começar?', d.iniciante) +
      (d.curated ? '' : '<p class="sm muted">Comparação montada a partir das fichas das duas aberturas.</p>') + '</div>';
    libPage(html);
    var mk = function (o, k) {
      var x = $('#cmp-x' + k);
      return new Viewer({ moves: o.moves, board: $('#cmp-b' + k), ctrl: $('#cmp-c' + k), orient: o.cls === 'w' ? 'w' : 'b', sf: false, speed: 2000, startAt: OPLY[o.id] || 2,
        onStep: function (i, v) { x.innerHTML = i ? '<b>' + esc((Math.floor((i - 1) / 2) + 1) + (i % 2 ? '. ' : '... ') + v.sans[i - 1]) + '</b> — ' + md(firstSentence(o.moves[i - 1][1]) || v.mv[i - 1].d.text) : '<span class="muted">Posição inicial.</span>'; } });
    };
    var va = mk(a, 'a'), vb = mk(b, 'b');
    $$('[data-cmpsel]').forEach(function (s) { s.onchange = function () { var na = s.dataset.cmpsel === 'a' ? s.value : LIB.cmpA, nb = s.dataset.cmpsel === 'b' ? s.value : LIB.cmpB; openCompare(na, nb); }; });
    $('#cmp-key').onclick = function () { va.pause(); vb.pause(); va.go(OPLY[a.id] || 2); vb.go(OPLY[b.id] || 2); };
    $('#cmp-end').onclick = function () { va.pause(); vb.pause(); va.go(va.mv.length); vb.go(vb.mv.length); };
    $('#cmp-prev').onclick = function () { va.pause(); vb.pause(); va.go(va.i - 1); vb.go(vb.i - 1); };
    $('#cmp-next').onclick = function () { va.pause(); vb.pause(); va.go(va.i + 1, false, true); vb.go(vb.i + 1, false, true); };
    $('#cmp-reset').onclick = function () { va.pause(); vb.pause(); va.go(0); vb.go(0); };
    $('#cmp-pawns').onchange = function (e) { $('#cmp-ba').classList.toggle('pawnfocus', e.target.checked); $('#cmp-bb').classList.toggle('pawnfocus', e.target.checked); };
  }

  // ---------- biblioteca de conceitos ----------
  function conceptThumb(k) {
    var g, hl = k.hl || [];
    if (k.compare) g = startOfDemo(k.compare.b); else { var d = k.demos[0]; g = startOfDemo(d); hl = hl.concat(d.marks || []); }
    return miniBoard(g, { hl: hl });
  }
  function openConcepts() {
    var prog = acProg().prog, groups = ['Abertura', 'Tática', 'Estratégia'];
    var html = acTabs('conceitos') + '<div class="lib-head card">' + (LIB.from === 'analysis' ? backBtn() : '') + '<div class="lh-t"><h2>◈ Conceitos estratégicos e táticos</h2><p class="muted">Cada conceito tem demonstração no tabuleiro, explicação simples e exercícios.</p></div></div>';
    groups.forEach(function (gname) {
      html += '<h3 class="libh">' + gname + '</h3><div class="opgrid">' + Concepts.list.filter(function (k) { return k.group === gname; }).map(function (k) { var p = prog[k.lesson]; return '<button class="opcard" data-concept="' + k.id + '">' + conceptThumb(k) + '<span class="opc-t"><b>' + esc(k.title) + '</b><small>' + esc(k.sum) + '</small>' + (p && p.done ? '<small class="okc">✓ exercício feito · ' + Math.round(AL.mastery(p) * 100) + '%</small>' : '<small class="muted">exercício pendente</small>') + '</span><span class="chev">›</span></button>'; }).join('') + '</div>';
    });
    libPage(html);
  }
  function openConcept(id, from) {
    var k = Concepts.get(id); if (!k) return;
    if (from) LIB.from = from; else if (!LIB.from) LIB.from = 'concepts';
    var cmpHtml = '';
    if (k.compare) {
      var ga = startOfDemo(k.compare.a), gb = startOfDemo(k.compare.b);
      cmpHtml = '<div class="cvis"><div><span class="cpill blue">' + esc(k.compare.a.title) + '</span>' + miniBoard(ga, { hl: k.compare.hl || [], orient: k.compare.color }) + '</div><div class="carr">➜</div><div><span class="cpill green">' + esc(k.compare.b.title) + '</span>' + miniBoard(gb, { hl: k.compare.hl || [], orient: k.compare.color }) + '</div></div>';
    }
    var lessons = [k.lesson, k.lesson2].filter(Boolean).map(function (l) { var ls = AL.lesson(l); return ls ? '<button class="btn' + (l === k.lesson ? ' primary' : '') + '" data-lesson="' + l + '">✎ ' + (l === k.lesson ? 'Fazer exercícios' : esc(ls.title)) + '</button>' : ''; }).join('');
    var html = acTabs('conceitos') + '<div class="lib-head card">' + backBtn() + '<div class="lh-t"><h2>' + esc(k.title) + '</h2><p class="muted">' + esc(k.sum) + '</p></div><button class="btn ghost sm repbtn" data-report title="Registrar um problema nesta demonstração">⚑ Informar erro</button></div>' +
      '<div class="cgrid"><div class="card">' + cmpHtml + '<ul class="checks">' + k.bullets.map(function (x) { return '<li>' + md(x) + '</li>'; }).join('') + '</ul>' +
      '<div class="warnbox inline"><b>⚠ Erro comum:</b> ' + md(k.erro) + '</div><div class="row">' + lessons + '</div></div>' +
      '<div class="card"><h4>▶ Demonstração no tabuleiro</h4>' + (k.demos.length > 1 ? '<div class="dtabs">' + k.demos.map(function (d, i) { return '<button class="chipb' + (i === 0 ? ' on' : '') + '" data-demo="' + i + '">' + esc(d.title) + '</button>'; }).join('') + '</div>' : '<p class="sm muted">' + esc(k.demos[0].title) + '</p>') +
      '<div class="cdemo"><div><div class="bwrap"><div class="board" id="cc-board"></div></div><div id="cc-ctrl"></div></div><div id="cc-expl"></div></div></div></div>';
    libPage(html, true);
    var run = function (di) {
      stopViewers(); var d = k.demos[di], g0 = startOfDemo(d);
      var intro = '<h4>' + esc(d.title) + '</h4><p>' + md(k.bullets[0]) + '</p>' + ((d.marks || k.hl) ? '<p class="sm muted">As casas destacadas são o foco desta demonstração.</p>' : '') + '<p class="muted sm">Aperte ▶ Reproduzir ou Avançar.</p>';
      var start = (d.fen || d.pgn) ? g0.fen() : null;
      new Viewer({ start: start, moves: d.moves, board: $('#cc-board'), ctrl: $('#cc-ctrl'), expl: $('#cc-expl'), intro: intro, marks: d.marks, hl: d.hl || k.hl, orient: g0.turn === 'b' && start ? 'b' : 'w' });
      $$('[data-demo]').forEach(function (b) { b.classList.toggle('on', +b.dataset.demo === di); });
    };
    $$('[data-demo]').forEach(function (b) { b.onclick = function () { run(+b.dataset.demo); }; });
    run(0);
  }

  // ---------- Análise: aberturas recomendadas e conceitos ----------
  var CONCEPT_BY_TEMA = { 'Desenvolvimento e roque': 'desenvolvimento', 'Princípios de abertura': 'desenvolvimento', 'Controle do centro': 'centro', 'Segurança do rei': 'rei', 'Estrutura de peões': 'estrutura', 'Planejamento estratégico': 'casas', 'Melhorar a pior peça': 'diagonais', 'Colunas abertas para as torres': 'colunas', 'Visão tática e peças desprotegidas': 'penduradas' };
  function recommendedOpenings(color) {
    var ids = color === 'b' ? ['classica-e5', 'caro-kann', 'eslava', 'francesa'] : ['italiana', 'londres', 'gambito-dama', 'espanhola'];
    return ids.map(function (id) { return Openings.get(id); });
  }
  function openingRow(o) {
    var g = playSans(null, o.moves.slice(0, OPLY[o.id] || 4).map(function (m) { return m[0]; }));
    return '<button class="oprow" data-opening="' + o.id + '">' + miniBoard(g, { orient: o.side }) + '<span><b>' + esc(o.name) + '</b><small>' + esc(o.tagline) + '</small></span><span class="chev">›</span></button>';
  }
  function renderAnalysisHome() {
    var last = Store.games.filter(function (g) { return g.summary; }).slice(-1)[0];
    var color = last ? last.userColor : (App.settings.color === 'b' ? 'b' : 'w');
    var html = '<div class="anhome"><div class="card"><div class="lh"><span class="lhic">📊</span><div><h2>Análise</h2><p class="muted sm">Explore as melhores aberturas e entenda seus planos no tabuleiro.</p></div></div>' +
      '<h4>⭐ Aberturas recomendadas</h4><div class="oplist">' + recommendedOpenings(color).map(openingRow).join('') + '</div><button class="lnk sm" id="anh-all">Ver todas as aberturas →</button></div>' +
      '<div class="card"><div class="lh"><span class="lhic">◈</span><div><h2>Conceitos estratégicos</h2><p class="muted sm">Aprenda os princípios fundamentais do xadrez vendo-os acontecer no tabuleiro.</p></div></div><div class="oplist">' +
      ['desenvolvimento', 'centro', 'rei'].map(function (id) { var k = Concepts.get(id); return '<button class="oprow" data-concept="' + id + '">' + conceptThumb(k) + '<span><b>' + esc(k.title) + '</b><small>' + esc(k.sum) + '</small></span><span class="chev">›</span></button>'; }).join('') +
      '</div><button class="lnk sm" id="anh-con">Ver todos os conceitos (táticas, estrutura, colunas, diagonais…) →</button></div>' +
      '<div class="card"><h4>Analisar uma partida</h4>' + (last ? '<p class="sm">Última partida analisada: ' + esc(resultText(last)) + ' · ' + fmtDate(last.date) + '</p><button class="btn primary" id="anh-last">Abrir a última análise</button>' : '<p class="sm muted">Jogue uma partida ou importe um PGN na aba Histórico para ver a análise lance a lance.</p>') + ' <button class="btn" id="anh-hist">Histórico e importar PGN</button></div></div>';
    $('#an-home').innerHTML = html;
    $$('[data-opening]', $('#an-home')).forEach(function (b) { b.onclick = function () { openOpening(b.dataset.opening, 'analysis'); }; });
    $$('[data-concept]', $('#an-home')).forEach(function (b) { b.onclick = function () { openConcept(b.dataset.concept, 'analysis'); }; });
    $('#anh-all').onclick = function () { LIB.from = null; openOpenings('all'); };
    $('#anh-con').onclick = function () { LIB.from = 'analysis'; openConcepts(); };
    $('#anh-hist').onclick = function () { show('history'); };
    var al = $('#anh-last'); if (al) al.onclick = function () { openReview(last.id); };
  }
