/* Professor virtual: avatar (desenho próprio, SVG), voz local do navegador e explicações
   baseadas SOMENTE na posição real do tabuleiro e nas avaliações do Stockfish.
   Nenhuma chamada externa; nenhuma frase aleatória: cada comentário vem de um fato verificado
   (avaliação do motor, material, peças atacadas, motivos táticos detectados no tabuleiro). */
var Tutor = (function (C, Coach) {
  'use strict';
  var NAMES = { p: 'peão', n: 'cavalo', b: 'bispo', r: 'torre', q: 'dama', k: 'rei' };
  var ART = { p: 'o', n: 'o', b: 'o', r: 'a', q: 'a', k: 'o' };
  function oNome(p) { return ART[p.toLowerCase()] + ' ' + NAMES[p.toLowerCase()]; }
  function pcName(g, s) { return oNome(g.b[s]) + ' em ' + C.sqName(s); }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function sanPT(s) { return Coach.sanPT(s); }
  function pts(cp) { var v = Math.max(1, Math.round(Math.abs(cp) / 100)); return v === 1 ? 'um peão' : (v >= 9 ? 'material decisivo' : v + ' pontos de material'); }
  function sanOf(fen, u) { var g = new C.Game(fen), m = g.moveFromUci(u); return m ? sanPT(g.san(m)) : null; }
  function pvSans(fen, pv, n) { var g = new C.Game(fen), out = []; for (var i = 0; i < Math.min(pv.length, n); i++) { var m = g.moveFromUci(pv[i]); if (!m) break; out.push(sanPT(g.san(m))); g.make(m); } return out; }

  // ---------- classificação (mesmos limites da análise pós-partida: 2 / 5 / 10 / 20 pontos de probabilidade) ----------
  function classOf(drop, isBest, nLegal, brilliant) {
    if (nLegal === 1) return 'Única jogada possível';
    if (isBest || drop < 0.5) return brilliant ? 'Brilhante' : 'Melhor jogada';
    if (drop <= 2) return 'Excelente';
    if (drop <= 5) return 'Boa';
    if (drop <= 10) return 'Imprecisão';
    if (drop <= 20) return 'Erro';
    return 'Erro grave';
  }
  var GOOD_MOTIFS = ['mate', 'ameaca_mate', 'garfo', 'captura', 'espeto', 'cravada', 'descoberto', 'promocao', 'defesa', 'ameaca', 'roque', 'xeque'];
  function topMotif(list, kinds) {
    kinds = kinds || GOOD_MOTIFS;
    for (var i = 0; i < kinds.length; i++) { var f = list.filter(function (x) { return x.k === kinds[i]; })[0]; if (f) return f; }
    return null;
  }

  // julga o lance do aluno. o: {fen, uci, best:{u,s,pv}, played:{s,pv}}
  // best e played vêm da MESMA busca do Stockfish (searchmoves ou multipv), do ponto de vista de quem joga em fen.
  function judgeMove(o) {
    var g = new C.Game(o.fen), me = g.turn, opp = me === 'w' ? 'b' : 'w', legal = g.moves(), m = g.moveFromUci(o.uci);
    if (!m) return null;
    var san = sanPT(g.san(m, legal));
    var bestU = o.best && o.best.u, bestSan = bestU ? sanOf(o.fen, bestU) : null;
    var cpB = Coach.cpOf(o.best.s), cpA = Coach.cpOf(o.played.s);
    var isBest = o.uci === bestU || cpA >= cpB;
    if (cpA > cpB) cpB = cpA;
    var drop = isBest ? 0 : Math.max(0, Coach.winPct(cpB) - Coach.winPct(cpA));
    var A = new C.Game(o.fen); A.make(A.moveFromUci(o.uci));
    var st = A.status();
    var motifs = Coach.motifsOf(o.fen, o.uci);
    // sacrifício: a peça movida pode ser capturada com ganho, mas o motor confirma o lance
    var sacrifice = false, movedVal = C.VAL[(m.promotion || m.piece).toLowerCase()];
    if (movedVal >= 300 && !(st && st.reason === 'checkmate')) {
      var seeTo = A.attackers(m.to, opp).length ? A.see(m.to, opp) : 0, took = m.captured ? C.VAL[m.captured.toLowerCase()] : 0;
      if (seeTo - took >= 200) sacrifice = true;
    }
    var wpA = Coach.winPct(cpA), wpB = Coach.winPct(cpB);
    var cls = classOf(drop, isBest, legal.length, sacrifice && isBest && wpA >= 50 && wpB < 92);
    var r = { cls: cls, drop: drop, cpB: cpB, cpA: cpA, san: san, bestSan: bestSan, best: bestU, uci: o.uci, motifs: motifs, arrows: [], marks: [], speak: false, expr: 'neutral' };
    var evalTxt = ' (avaliação: ' + Coach.fmtEvalMover(cpB) + ' → ' + Coach.fmtEvalMover(cpA) + ')';
    if (st && st.reason === 'checkmate') {
      return Object.assign(r, { cls: 'Xeque-mate', title: 'Xeque-mate!', text: san + ' dá xeque-mate. Parabéns, partida vencida com um final preciso.', expr: 'happy', speak: true, key: 'mate' });
    }
    if (cls === 'Única jogada possível') return Object.assign(r, { title: 'Lance forçado', text: san + ' era o único lance legal.', key: 'forced' });
    var mot = topMotif(motifs);
    if (cls === 'Brilhante') {
      return Object.assign(r, { title: 'Brilhante!', text: san + ' entrega material, mas o Stockfish confirma que é o melhor lance: a compensação é real' + (mot ? ' — o lance ' + mot.t : '') + '.', expr: 'happy', speak: true, marks: mot && mot.sq ? mot.sq : [], key: 'brill' });
    }
    if (cls === 'Melhor jogada' || cls === 'Excelente') {
      var tactical = mot && ['mate', 'ameaca_mate', 'garfo', 'captura', 'espeto', 'cravada', 'descoberto', 'promocao', 'defesa'].indexOf(mot.k) >= 0;
      var head = cls === 'Melhor jogada' ? (tactical ? 'Excelente lance!' : 'Melhor jogada') : 'Ótimo lance';
      var txt;
      if (mot) txt = san + ' ' + mot.t + '.' + (cls === 'Melhor jogada' ? ' É exatamente o que o Stockfish recomenda.' : '');
      else {
        var dev = (m.piece.toLowerCase() === 'n' || m.piece.toLowerCase() === 'b') && (me === 'w' ? [57, 62, 58, 61] : [1, 6, 2, 5]).indexOf(m.from) >= 0 && g.full <= 12;
        var center = m.piece.toLowerCase() === 'p' && [3, 4].indexOf(m.from & 7) >= 0 && g.full <= 8;
        txt = san + (dev ? ' desenvolve uma peça menor, como pede a abertura.' : center ? ' ocupa o centro com um peão central.' : (cls === 'Melhor jogada' ? ' é o lance que o Stockfish escolheria.' : ' mantém a avaliação praticamente igual à do melhor lance.'));
      }
      return Object.assign(r, { title: head, text: txt, expr: tactical ? 'happy' : 'neutral', speak: tactical || (mot && mot.k === 'roque'), marks: mot && mot.sq ? mot.sq : [], key: 'good:' + (mot ? mot.k : 'quiet') });
    }
    // lances com perda: explicar com fatos
    var bestMot = bestU ? topMotif(Coach.motifsOf(o.fen, bestU), ['mate', 'ameaca_mate', 'garfo', 'captura', 'espeto', 'cravada', 'descoberto', 'promocao', 'defesa', 'ameaca', 'roque']) : null;
    if (bestU) { var bm = g.moveFromUci(bestU); if (bm) r.arrows.push({ from: bm.from, to: bm.to, c: 'best' }); }
    if (cls === 'Boa') return Object.assign(r, { title: 'Boa jogada', text: san + ' é um lance correto.' + (bestSan ? ' ' + bestSan + ' era um pouco mais preciso' + (bestMot ? ', porque ' + bestMot.t : '') + '.' : ''), key: 'ok' });
    if (cls === 'Imprecisão') return Object.assign(r, { title: 'Imprecisão', text: san + ' não estraga a posição, mas perde um pouco da vantagem.' + (bestSan ? ' Melhor era ' + bestSan + (bestMot ? ', que ' + bestMot.t : '') + '.' : '') + evalTxt, expr: 'think', speak: !!bestMot, key: 'inacc' });
    // Erro / Erro grave
    var parts = [], ppv = (o.played.pv || []).slice(), reply = null;
    if (ppv[0] === o.uci) ppv.shift();
    if (ppv.length) { var rm = A.moveFromUci(ppv[0]); if (rm) reply = sanPT(A.san(rm)); if (rm) r.arrows.push({ from: rm.from, to: rm.to, c: 'bad' }); }
    var sA = o.played.s || {};
    if (sA.mate !== undefined && sA.mate < 0) parts.push('Depois de ' + san + ', o adversário tem xeque-mate em ' + Math.abs(sA.mate) + (reply ? ', começando com ' + reply : '') + '.');
    else if (o.best.s && o.best.s.mate > 0) parts.push('Você tinha xeque-mate em ' + o.best.s.mate + ' com ' + bestSan + '!');
    else {
      var out = ppv.length ? Coach.lineOutcome(A.fen(), ppv, me, 6) : null;
      var hang = Coach.hangingFor(A, me);
      if (hang && hang.gain >= 200 && !reply) {   // sem variante do motor: a captura pela peça de menor valor
        var cands = A.moves().filter(function (x) { return x.to === hang.sq; }).sort(function (a, b) { return C.VAL[a.piece.toLowerCase()] - C.VAL[b.piece.toLowerCase()]; });
        if (cands[0]) { reply = sanPT(A.san(cands[0])); r.arrows.push({ from: cands[0].from, to: cands[0].to, c: 'bad' }); }
      }
      var hangB = Coach.hangingFor(new C.Game(o.fen), me);
      if (hang && hang.gain >= 200 && hangB && hangB.sq === hang.sq && m.from !== hang.sq && (!out || out.gain <= -200)) {
        parts.push(cap(pcName(A, hang.sq)) + ' já estava atacad' + ART[A.b[hang.sq].toLowerCase()] + ' e continua sem proteção' + (reply ? ': o adversário pode jogar ' + reply + ' e ganhar material' : '') + '.');
        r.marks.push(hang.sq);
      } else if (hang && hang.gain >= 200 && (!out || out.gain <= -200)) {
        parts.push(san + ' deixa ' + pcName(A, hang.sq) + ' sem proteção suficiente' + (reply ? ': o adversário responde ' + reply + ' e ganha material' : '') + '.');
        r.marks.push(hang.sq);
      } else if (out && out.gain <= -100 && reply) {
        parts.push('Depois de ' + san + ', o adversário responde ' + reply + ' e você perde ' + pts(out.gain) + (out.sans.length > 2 ? ' (' + out.sans.slice(0, 4).join(' ') + ')' : '') + '.');
      } else if (out && out.mate === 'opp') {
        parts.push('Depois de ' + san + ', a sequência ' + out.sans.join(' ') + ' termina em xeque-mate contra você.');
      } else if (reply) {
        parts.push('O adversário responde ' + reply + ' e fica com uma posição melhor.');
      }
    }
    var missedMate = o.best.s && o.best.s.mate > 0 && !(sA.mate !== undefined && sA.mate < 0);
    if (bestSan && !missedMate) parts.push((bestMot ? 'O certo era ' + bestSan + ', que ' + bestMot.t : 'O melhor era ' + bestSan) + '.');
    if (!parts.length) parts.push('O Stockfish avalia que a posição piorou de forma relevante.');
    return Object.assign(r, { title: cls === 'Erro grave' ? 'Erro grave!' : 'Erro', text: parts.join(' ') + evalTxt, expr: cls === 'Erro grave' ? 'surprise' : 'worry', speak: true, key: 'err' });
  }

  // avisos ANTES do lance do aluno (depois do lance do adversário): ameaças e oportunidades confirmadas.
  // o: {fen, lines:[{u,s,pv}]} — lines da busca do Stockfish na posição, do ponto de vista de quem joga.
  function watchHints(o) {
    var g = new C.Game(o.fen), me = g.turn, out = [];
    if (g.status()) return out;
    var lines = o.lines || [], best = lines[0];
    // oportunidade: o melhor lance ganha material ou dá mate, e a diferença para o 2º lance é grande
    if (best && best.s) {
      var gap = lines[1] ? Coach.winPct(Coach.cpOf(best.s)) - Coach.winPct(Coach.cpOf(lines[1].s)) : 50;
      var bm = g.moveFromUci(best.u);
      if (bm && best.s.mate > 0 && best.s.mate <= 3 && gap >= 5) {
        out.push({ k: 'op-mate', prio: 3, title: 'Oportunidade!', text: 'Existe xeque-mate em ' + best.s.mate + ' nesta posição. Procure lances forçantes: xeques primeiro.', expr: 'surprise', speak: true, key: 'opmate:' + o.fen, hintSq: bm.from });
      } else if (bm && gap >= 8) {
        var res = Coach.lineOutcome(o.fen, best.pv || [best.u], me, 6), mots = Coach.motifsOf(o.fen, best.u);
        var tm = topMotif(mots, ['garfo', 'captura', 'espeto', 'cravada', 'descoberto', 'ameaca_mate', 'xeque', 'promocao']);
        if (res.gain >= 200 && tm) out.push({ k: 'op', prio: 1, title: 'Há uma tática aqui', text: 'Há uma oportunidade de ganhar material nesta posição. Dica: observe o que ' + oNome(g.b[bm.from]) + ' em ' + C.sqName(bm.from) + ' pode fazer.', expr: 'surprise', speak: true, key: 'op:' + o.fen, hintSq: bm.from });
      }
    }
    // ameaças do adversário (o que ele faria se fosse a vez dele), checadas no tabuleiro
    if (!g.inCheck()) {
      Coach.threatsAgainst(o.fen).forEach(function (t) {
        if (t.k === 'mate') out.push({ k: 'th-mate', prio: 4, title: 'Perigo!', text: 'Atenção: o adversário ameaça xeque-mate com ' + t.t.replace(/^.*mate com /, '') + '. Defenda-se antes de qualquer outra coisa.', expr: 'worry', speak: true, key: 'thmate:' + t.t, arrows: t.arrow ? [{ from: t.arrow[0], to: t.arrow[1], c: 'bad' }] : [] });
        else if (t.k === 'peca' && t.sq && g.b[t.sq[0]] && g.b[t.sq[0]].toLowerCase() !== 'p') out.push({ k: 'th', prio: 2, title: 'Cuidado', text: cap(t.t.replace('o adversário ameaçava', 'o adversário ameaça')) + '. Proteja a peça, tire-a do ataque ou crie uma ameaça maior.', expr: 'worry', speak: true, key: 'th:' + (t.sq || []).join(','), marks: t.sq || [] });
      });
    } else out.push({ k: 'check', prio: 0, title: 'Xeque', text: 'Você está em xeque: é preciso responder a ele agora (mover o rei, bloquear ou capturar a peça que dá xeque).', expr: 'think', speak: false, key: 'check:' + o.fen });
    out.sort(function (a, b) { return b.prio - a.prio; });
    return out;
  }

  // comentário do lance do adversário (fatos: o que ele ameaça agora)
  function opponentNote(fenBefore, uci) {
    var mots = Coach.motifsOf(fenBefore, uci), san = sanOf(fenBefore, uci);
    var t = topMotif(mots, ['mate', 'garfo', 'cravada', 'espeto', 'descoberto', 'captura']);
    if (!t || t.k === 'mate') return null;
    return { title: 'Lance do adversário', text: 'O adversário jogou ' + san + ', que ' + t.t + '.', expr: 'think', speak: false, key: 'opp:' + uci + fenBefore, marks: t.sq || [] };
  }

  // comentário de um lance na análise pós-partida (a partir do item já verificado pela análise)
  function reviewOf(it, uc) {
    var lead = { 'Brilhante': 'Brilhante!', 'Melhor jogada': 'Melhor jogada.', 'Excelente': 'Excelente.', 'Boa': 'Boa jogada.', 'Imprecisão': 'Imprecisão.', 'Erro': 'Erro.', 'Erro grave': 'Erro grave.', 'Única jogada possível': 'Lance forçado.' }[it.cls] || '';
    var n = it.moveNo + (uc === 'w' ? '.' : '...') + ' ' + it.sanPT;
    var t = [];
    if (it.drop >= 5) {
      if (it.bad.length) t.push(it.bad[0]);
      if (it.refut && it.refut.text && it.drop >= 10) t.push(it.refut.text);
      if (it.bestSan) t.push('O melhor era ' + sanPT(it.bestSan) + '.');
      var w1 = (it.why || []).filter(function (x) { return x && x.length > 14 && t.join(' ').indexOf(x) < 0; })[0];
      if (w1) t.push(w1);
      if (it.conceptT) t.push('Lição: ' + it.conceptT + ' — ' + it.conceptD);
    } else {
      if (it.good.length) t.push(it.good[0]);
      else if (it.isBest && (it.why || []).filter(function (x) { return x && x.length > 14; })[0]) t.push(it.why.filter(function (x) { return x && x.length > 14; })[0]);
      else t.push(it.isBest ? 'É o lance que o Stockfish recomenda.' : 'O lance mantém a avaliação próxima da melhor.');
      if (!it.isBest && it.bestSan && it.drop >= 2) t.push('Um pouco mais preciso: ' + sanPT(it.bestSan) + '.');
    }
    var expr = it.drop >= 20 ? 'worry' : it.drop >= 10 ? 'think' : (it.cls === 'Brilhante' || (it.isBest && it.sharp)) ? 'happy' : 'neutral';
    return { title: n + ' — ' + lead, text: t.join(' '), expr: expr };
  }

  // ---------- texto para a voz: notação lida por extenso ----------
  var PIECE_SPOKEN = { C: 'cavalo', B: 'bispo', T: 'torre', D: 'dama', R: 'rei' };
  function spoken(text) {
    var s = String(text);
    s = s.replace(/\bO-O-O\b/g, 'roque grande').replace(/\bO-O\b/g, 'roque pequeno');
    s = s.replace(/\b([CBTDR])?([a-h]?[1-8]?)(x)?([a-h][1-8])(=([CBTD]))?([+#])?(?=[\s,.;:!?)]|$)/g, function (all, p, dis, x, sq, pr, prp, ck) {
      var w = [];
      if (p) w.push(PIECE_SPOKEN[p]); else if (x && dis) w.push('peão de ' + dis);
      if (x) w.push(p ? 'toma em' : (dis ? 'toma em' : 'toma'));
      w.push(sq.charAt(0) + ' ' + sq.charAt(1));
      if (prp) w.push('promovendo a ' + PIECE_SPOKEN[prp]);
      if (ck === '+') w.push('xeque'); if (ck === '#') w.push('xeque-mate');
      return w.join(' ');
    });
    s = s.replace(/([+−-])(\d+)\.(\d)/g, function (a, sg, i, d) { return (sg === '+' ? 'mais ' : 'menos ') + i + ',' + d; });
    s = s.replace(/\s*\(avaliação:[^)]*\)/g, '').replace(/→/g, ' para ').replace(/≈/g, 'cerca de ').replace(/—/g, ', ');
    return s;
  }

  // ---------- avatar (desenho próprio) ----------
  function avatarSVG() {
    return '<svg class="tav-svg" viewBox="0 0 100 100" aria-hidden="true">' +
      '<circle cx="50" cy="50" r="49" class="tav-bg"/>' +
      '<path d="M14 100c2-16 14-25 36-25s34 9 36 25z" class="tav-coat"/>' +
      '<path d="M41 75l9 13 9-13z" fill="#f4f1ea"/><path d="M45 79l5 4 5-4-5 3z" class="tav-tie"/>' +
      '<path d="M33 79l10 21M67 79l-10 21" stroke="rgba(0,0,0,.18)" stroke-width="1.4" fill="none"/>' +
      '<g class="tav-pin"><circle cx="70" cy="88" r="3.4" fill="#e8c34a"/><path d="M68.6 90.2c0-1.5.8-2.3 1.7-3.1.3-.3 0-.6-.3-.4-.5.3-1.1.6-1.6.5-.5-.1-.6-.6-.3-1 .6-.8 1.4-1.5 1.8-2.1l.6.6.4-.6.5.8c1.6.2 2.4 1.5 2.4 3.4 0 .7-.1 1.3-.3 1.9z" fill="#6b4f12"/></g>' +
      '<rect x="44" y="64" width="12" height="12" rx="5" class="tav-skin2"/>' +
      '<g class="tav-head">' +
      '<ellipse cx="27" cy="47" rx="4.5" ry="6.5" class="tav-skin2"/><ellipse cx="73" cy="47" rx="4.5" ry="6.5" class="tav-skin2"/>' +
      '<path d="M28 44c0-15 9-25 22-25s22 10 22 25v8c0 14-9 22-22 22s-22-8-22-22z" class="tav-skin"/>' +
      '<path d="M27 47c-1-9 1-17 5-21 1 6 2 10 2 15zM73 47c1-9-1-17-5-21-1 6-2 10-2 15z" class="tav-hair"/>' +
      '<path d="M37 24c6-5 20-5 26 0-6-1-20-1-26 0z" class="tav-hair" opacity=".8"/>' +
      '<path d="M30 52c1 12 8 21 20 21s19-9 20-21c-2 5-5 8-8 9-3-3-7-4-12-4s-9 1-12 4c-3-1-6-4-8-9z" class="tav-beard"/>' +
      '<g class="tav-brows"><path class="tav-brow l" d="M35 38q5-3 10 0"/><path class="tav-brow r" d="M55 38q5-3 10 0"/></g>' +
      '<g class="tav-eyes"><circle cx="40" cy="45" r="2.3"/><circle cx="60" cy="45" r="2.3"/></g>' +
      '<g class="tav-glasses"><circle cx="40" cy="45" r="7"/><circle cx="60" cy="45" r="7"/><path d="M47 45h6M33 44l-5-2M67 44l5-2"/></g>' +
      '<path d="M44 55q6-3 12 0" class="tav-mus"/>' +
      '<g class="tav-mouth">' +
      '<path class="m m-neutral" d="M44 60q6 4 12 0"/>' +
      '<path class="m m-open" d="M44 59q6 7 12 0q-6 2-12 0z"/>' +
      '<path class="m m-happy" d="M42 58q8 9 16 0q-8 3-16 0z"/>' +
      '<ellipse class="m m-surprise" cx="50" cy="61" rx="3" ry="3.6"/>' +
      '<path class="m m-worry" d="M44 62q6-4 12 0"/>' +
      '</g></g></svg>';
  }

  // ---------- voz (Web Speech API, local) ----------
  var Voice = {
    on: false, rate: 1, uri: '', supported: typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined',
    recent: [], speaking: false, onState: null,
    voices: function () {
      if (!this.supported) return [];
      var all = window.speechSynthesis.getVoices() || [];
      var pt = all.filter(function (v) { return /^pt[-_]BR/i.test(v.lang) || /brasil|brazil/i.test(v.name); });
      if (!pt.length) pt = all.filter(function (v) { return /^pt/i.test(v.lang); });
      var score = function (v) {
        var n = v.name, s = 0;
        if (/^pt[-_]BR/i.test(v.lang)) s += 50;
        if (/natural|neural|online|premium|enhanced|aprimorad/i.test(n)) s += 20;      // vozes mais naturais
        if (/francisca|thalita|antonio|luciana|felipe|google/i.test(n)) s += 10;
        if (v.localService) s += 15;                                                   // funciona offline
        return s;
      };
      return pt.sort(function (a, b) { return score(b) - score(a); });
    },
    pick: function () { var vs = this.voices(), u = this.uri; return vs.filter(function (v) { return v.voiceURI === u; })[0] || vs[0] || null; },
    // say: fala um texto curto; ignora repetições recentes; prio>=2 interrompe a fala anterior
    say: function (text, key, prio) {
      if (!this.on || !this.supported || !text) return false;
      var k = key || text;
      if (this.recent.indexOf(k) >= 0) return false;
      this.recent.push(k); if (this.recent.length > 12) this.recent.shift();
      var ss = window.speechSynthesis;
      if ((prio || 0) >= 2 || ss.pending) ss.cancel();
      var u = new SpeechSynthesisUtterance(spoken(text));
      var v = this.pick(); u.lang = v ? v.lang : 'pt-BR';
      try { if (v) u.voice = v; } catch (e) { }
      u.rate = this.rate; u.pitch = 1;
      var self = this;
      u.onstart = function () { self.speaking = true; if (self.onState) self.onState(true); };
      u.onend = u.onerror = function () { self.speaking = ss.speaking; if (!ss.speaking && self.onState) self.onState(false); };
      try { ss.speak(u); } catch (e) { return false; }
      return true;
    },
    stop: function () { if (this.supported) window.speechSynthesis.cancel(); this.speaking = false; if (this.onState) this.onState(false); },
    forget: function () { this.recent = []; },
    // iOS/Android só liberam a voz depois de um toque do usuário
    unlock: function () { if (!this.supported || this._unlocked) return; this._unlocked = true; try { var u = new SpeechSynthesisUtterance(' '); u.volume = 0; window.speechSynthesis.speak(u); } catch (e) { } }
  };

  return { judgeMove: judgeMove, watchHints: watchHints, opponentNote: opponentNote, reviewOf: reviewOf, spoken: spoken, avatarSVG: avatarSVG, Voice: Voice, classOf: classOf, pvSans: pvSans };
})(ChessCore, Coach);
if (typeof module !== 'undefined') module.exports = Tutor;
