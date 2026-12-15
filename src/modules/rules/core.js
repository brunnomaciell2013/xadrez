// Migrado sem alterações de lógica de core.js (versão 6.1). Aprovado no perft; ver tests/unit/rules.test.ts.
// Fase 4: conversão completa para TypeScript, mantendo estes mesmos testes.
/* ChessCore — regras oficiais do xadrez + motor de busca (alfa-beta).
   Tabuleiro: índice 0 = a8 ... 63 = h1. Peças: PNBRQK (brancas) / pnbrqk (pretas). */
var ChessCore = (function () {
  'use strict';
  var FILES = 'abcdefgh';
  var START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  function sqName(i) { return FILES[i & 7] + (8 - (i >> 3)); }
  function sqIndex(s) { return (8 - (+s[1])) * 8 + FILES.indexOf(s[0]); }
  function isWhite(p) { return p < 'a'; }

  // ---------- tabelas pré-calculadas ----------
  var KN = [], KG = [], RR = [], BR = [];
  (function () {
    var kd = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
    for (var s = 0; s < 64; s++) {
      var r = s >> 3, f = s & 7;
      KN[s] = []; KG[s] = []; RR[s] = []; BR[s] = [];
      kd.forEach(function (d) {
        var rr = r + d[0], ff = f + d[1];
        if (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) KN[s].push(rr * 8 + ff);
      });
      for (var dr = -1; dr <= 1; dr++) for (var df = -1; df <= 1; df++) {
        if (!dr && !df) continue;
        var rr = r + dr, ff = f + df;
        if (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) KG[s].push(rr * 8 + ff);
        var ray = [];
        while (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) { ray.push(rr * 8 + ff); rr += dr; ff += df; }
        if (dr === 0 || df === 0) RR[s].push(ray); else BR[s].push(ray);
      }
    }
  })();

  // ---------- Zobrist ----------
  var seed = 0x2545F491;
  function rnd() { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; }
  var PIECES = 'PNBRQKpnbrqk';
  var Z1 = [], Z2 = [], ZC1 = [], ZC2 = [], ZE1 = [], ZE2 = [];
  for (var zi = 0; zi < 12; zi++) { Z1[zi] = []; Z2[zi] = []; for (var zs = 0; zs < 64; zs++) { Z1[zi][zs] = rnd(); Z2[zi][zs] = rnd(); } }
  for (zi = 0; zi < 16; zi++) { ZC1[zi] = rnd(); ZC2[zi] = rnd(); }
  for (zi = 0; zi < 8; zi++) { ZE1[zi] = rnd(); ZE2[zi] = rnd(); }
  var ZS1 = rnd(), ZS2 = rnd();
  var PIDX = {}; for (zi = 0; zi < 12; zi++) PIDX[PIECES[zi]] = zi;

  var CMASK = []; for (var cm = 0; cm < 64; cm++) CMASK[cm] = 15;
  CMASK[56] = 15 & ~2; CMASK[63] = 15 & ~1; CMASK[60] = 15 & ~3;
  CMASK[0] = 15 & ~8; CMASK[7] = 15 & ~4; CMASK[4] = 15 & ~12;

  function M(from, to, piece, captured, promotion, flags) {
    return { from: from, to: to, piece: piece, captured: captured, promotion: promotion, flags: flags };
  }

  // ---------- Partida ----------
  function Game(fen) { this.load(fen || START); }
  var G = Game.prototype;

  G.load = function (fen) {
    var parts = String(fen).trim().split(/\s+/);
    var rows = parts[0].split('/');
    if (rows.length !== 8) throw new Error('FEN inválido');
    var b = new Array(64).fill('');
    var wk = -1, bk = -1;
    for (var r = 0; r < 8; r++) {
      var f = 0;
      for (var i = 0; i < rows[r].length; i++) {
        var ch = rows[r][i];
        if (/[1-8]/.test(ch)) f += +ch;
        else if (PIECES.indexOf(ch) >= 0) { if (f > 7) throw new Error('FEN inválido'); b[r * 8 + f] = ch; if (ch === 'K') wk = r * 8 + f; if (ch === 'k') bk = r * 8 + f; f++; }
        else throw new Error('FEN inválido');
      }
      if (f !== 8) throw new Error('FEN inválido');
    }
    if (wk < 0 || bk < 0) throw new Error('FEN sem reis');
    this.b = b;
    this.turn = parts[1] === 'b' ? 'b' : 'w';
    var c = parts[2] || '-', cr = 0;
    if (c.indexOf('K') >= 0) cr |= 1; if (c.indexOf('Q') >= 0) cr |= 2;
    if (c.indexOf('k') >= 0) cr |= 4; if (c.indexOf('q') >= 0) cr |= 8;
    this.castle = cr;
    this.ep = parts[3] && parts[3] !== '-' ? sqIndex(parts[3]) : -1;
    this.half = parseInt(parts[4], 10) || 0;
    this.full = parseInt(parts[5], 10) || 1;
    this.kings = { w: wk, b: bk };
    this.stack = [];
    this.computeHash();
    this.hist = [this.key()];
  };

  G.computeHash = function () {
    var h1 = 0, h2 = 0, b = this.b;
    for (var s = 0; s < 64; s++) if (b[s]) { var i = PIDX[b[s]]; h1 ^= Z1[i][s]; h2 ^= Z2[i][s]; }
    if (this.turn === 'b') { h1 ^= ZS1; h2 ^= ZS2; }
    h1 ^= ZC1[this.castle]; h2 ^= ZC2[this.castle];
    if (this.ep >= 0) { h1 ^= ZE1[this.ep & 7]; h2 ^= ZE2[this.ep & 7]; }
    this.h1 = h1; this.h2 = h2;
  };
  G.key = function () { return this.h1 + ':' + this.h2; };

  G.fen = function () {
    var s = '', b = this.b;
    for (var r = 0; r < 8; r++) {
      var e = 0;
      for (var f = 0; f < 8; f++) {
        var p = b[r * 8 + f];
        if (!p) e++; else { if (e) { s += e; e = 0; } s += p; }
      }
      if (e) s += e;
      if (r < 7) s += '/';
    }
    var c = (this.castle & 1 ? 'K' : '') + (this.castle & 2 ? 'Q' : '') + (this.castle & 4 ? 'k' : '') + (this.castle & 8 ? 'q' : '');
    return s + ' ' + this.turn + ' ' + (c || '-') + ' ' + (this.ep >= 0 ? sqName(this.ep) : '-') + ' ' + this.half + ' ' + this.full;
  };

  G.attacked = function (sq, by) {
    var b = this.b, f = sq & 7, i, j, t, q, isW = by === 'w';
    if (isW) {
      if (f > 0 && sq + 7 < 64 && b[sq + 7] === 'P') return true;
      if (f < 7 && sq + 9 < 64 && b[sq + 9] === 'P') return true;
    } else {
      if (f < 7 && sq - 7 >= 0 && b[sq - 7] === 'p') return true;
      if (f > 0 && sq - 9 >= 0 && b[sq - 9] === 'p') return true;
    }
    var N = isW ? 'N' : 'n', K = isW ? 'K' : 'k', R = isW ? 'R' : 'r', B = isW ? 'B' : 'b', Q = isW ? 'Q' : 'q';
    var kn = KN[sq]; for (i = 0; i < kn.length; i++) if (b[kn[i]] === N) return true;
    var kg = KG[sq]; for (i = 0; i < kg.length; i++) if (b[kg[i]] === K) return true;
    var rays = RR[sq];
    for (i = 0; i < rays.length; i++) { var ray = rays[i]; for (j = 0; j < ray.length; j++) { q = b[ray[j]]; if (q) { if (q === R || q === Q) return true; break; } } }
    rays = BR[sq];
    for (i = 0; i < rays.length; i++) { ray = rays[i]; for (j = 0; j < ray.length; j++) { q = b[ray[j]]; if (q) { if (q === B || q === Q) return true; break; } } }
    return false;
  };

  // lista de casas de peças da cor `by` que atacam `sq`
  G.attackers = function (sq, by) {
    var b = this.b, f = sq & 7, out = [], i, j, q, isW = by === 'w';
    if (isW) {
      if (f > 0 && sq + 7 < 64 && b[sq + 7] === 'P') out.push(sq + 7);
      if (f < 7 && sq + 9 < 64 && b[sq + 9] === 'P') out.push(sq + 9);
    } else {
      if (f < 7 && sq - 7 >= 0 && b[sq - 7] === 'p') out.push(sq - 7);
      if (f > 0 && sq - 9 >= 0 && b[sq - 9] === 'p') out.push(sq - 9);
    }
    var N = isW ? 'N' : 'n', K = isW ? 'K' : 'k', R = isW ? 'R' : 'r', B = isW ? 'B' : 'b', Q = isW ? 'Q' : 'q';
    KN[sq].forEach(function (t) { if (b[t] === N) out.push(t); });
    KG[sq].forEach(function (t) { if (b[t] === K) out.push(t); });
    RR[sq].forEach(function (ray) { for (var j = 0; j < ray.length; j++) { var q = b[ray[j]]; if (q) { if (q === R || q === Q) out.push(ray[j]); break; } } });
    BR[sq].forEach(function (ray) { for (var j = 0; j < ray.length; j++) { var q = b[ray[j]]; if (q) { if (q === B || q === Q) out.push(ray[j]); break; } } });
    return out;
  };

  G.inCheck = function (side) {
    side = side || this.turn;
    return this.attacked(this.kings[side], side === 'w' ? 'b' : 'w');
  };

  G._gen = function (capsOnly) {
    var b = this.b, isW = this.turn === 'w', mv = [];
    for (var s = 0; s < 64; s++) {
      var p = b[s];
      if (!p || isWhite(p) !== isW) continue;
      var t = p.toLowerCase();
      if (t === 'p') this._pawn(s, p, isW, mv, capsOnly);
      else if (t === 'n') this._steps(s, p, KN[s], isW, mv, capsOnly);
      else if (t === 'k') { this._steps(s, p, KG[s], isW, mv, capsOnly); if (!capsOnly) this._castles(s, isW, mv); }
      else {
        if (t !== 'b') this._slides(s, p, RR[s], isW, mv, capsOnly);
        if (t !== 'r') this._slides(s, p, BR[s], isW, mv, capsOnly);
      }
    }
    return mv;
  };
  G._steps = function (s, p, list, isW, mv, capsOnly) {
    var b = this.b;
    for (var i = 0; i < list.length; i++) {
      var t = list[i], q = b[t];
      if (!q) { if (!capsOnly) mv.push(M(s, t, p, '', '', 'n')); }
      else if (isWhite(q) !== isW) mv.push(M(s, t, p, q, '', 'c'));
    }
  };
  G._slides = function (s, p, rays, isW, mv, capsOnly) {
    var b = this.b;
    for (var i = 0; i < rays.length; i++) {
      var ray = rays[i];
      for (var j = 0; j < ray.length; j++) {
        var t = ray[j], q = b[t];
        if (!q) { if (!capsOnly) mv.push(M(s, t, p, '', '', 'n')); continue; }
        if (isWhite(q) !== isW) mv.push(M(s, t, p, q, '', 'c'));
        break;
      }
    }
  };
  function addPromos(s, t, p, q, mv) {
    var pr = ['q', 'r', 'b', 'n'];
    for (var i = 0; i < 4; i++) mv.push(M(s, t, p, q, pr[i], q ? 'cp' : 'np'));
  }
  G._pawn = function (s, p, isW, mv, capsOnly) {
    var b = this.b, dir = isW ? -8 : 8, startRow = isW ? 6 : 1, promoRow = isW ? 0 : 7;
    var f = s & 7, r = s >> 3, one = s + dir;
    if (!b[one]) {
      if ((one >> 3) === promoRow) addPromos(s, one, p, '', mv);
      else if (!capsOnly) {
        mv.push(M(s, one, p, '', '', 'n'));
        if (r === startRow && !b[one + dir]) mv.push(M(s, one + dir, p, '', '', 'b'));
      }
    }
    for (var d = -1; d <= 1; d += 2) {
      if (f + d < 0 || f + d > 7) continue;
      var t = one + d, q = b[t];
      if (q && isWhite(q) !== isW) {
        if ((t >> 3) === promoRow) addPromos(s, t, p, q, mv);
        else mv.push(M(s, t, p, q, '', 'c'));
      } else if (!q && t === this.ep) mv.push(M(s, t, p, isW ? 'p' : 'P', '', 'e'));
    }
  };
  G._castles = function (s, isW, mv) {
    var b = this.b, c = this.castle;
    if (isW) {
      if (s !== 60) return;
      if ((c & 1) && !b[61] && !b[62] && b[63] === 'R' && !this.attacked(60, 'b') && !this.attacked(61, 'b') && !this.attacked(62, 'b')) mv.push(M(60, 62, 'K', '', '', 'k'));
      if ((c & 2) && !b[59] && !b[58] && !b[57] && b[56] === 'R' && !this.attacked(60, 'b') && !this.attacked(59, 'b') && !this.attacked(58, 'b')) mv.push(M(60, 58, 'K', '', '', 'q'));
    } else {
      if (s !== 4) return;
      if ((c & 4) && !b[5] && !b[6] && b[7] === 'r' && !this.attacked(4, 'w') && !this.attacked(5, 'w') && !this.attacked(6, 'w')) mv.push(M(4, 6, 'k', '', '', 'k'));
      if ((c & 8) && !b[3] && !b[2] && !b[1] && b[0] === 'r' && !this.attacked(4, 'w') && !this.attacked(3, 'w') && !this.attacked(2, 'w')) mv.push(M(4, 2, 'k', '', '', 'q'));
    }
  };

  G.make = function (m) {
    var b = this.b, us = this.turn, isW = us === 'w';
    this.stack.push({ m: m, castle: this.castle, ep: this.ep, half: this.half, h1: this.h1, h2: this.h2, kw: this.kings.w, kb: this.kings.b });
    var h1 = this.h1 ^ ZC1[this.castle], h2 = this.h2 ^ ZC2[this.castle];
    if (this.ep >= 0) { h1 ^= ZE1[this.ep & 7]; h2 ^= ZE2[this.ep & 7]; }
    var from = m.from, to = m.to, p = b[from], i;
    if (m.flags === 'e') {
      var cs = isW ? to + 8 : to - 8; i = PIDX[b[cs]];
      h1 ^= Z1[i][cs]; h2 ^= Z2[i][cs]; b[cs] = '';
    } else if (b[to]) { i = PIDX[b[to]]; h1 ^= Z1[i][to]; h2 ^= Z2[i][to]; }
    i = PIDX[p]; h1 ^= Z1[i][from]; h2 ^= Z2[i][from]; b[from] = '';
    var placed = m.promotion ? (isW ? m.promotion.toUpperCase() : m.promotion) : p;
    b[to] = placed; i = PIDX[placed]; h1 ^= Z1[i][to]; h2 ^= Z2[i][to];
    if (m.flags === 'k' || m.flags === 'q') {
      var rf = m.flags === 'k' ? to + 1 : to - 2, rt = m.flags === 'k' ? to - 1 : to + 1, rk = b[rf];
      i = PIDX[rk]; h1 ^= Z1[i][rf] ^ Z1[i][rt]; h2 ^= Z2[i][rf] ^ Z2[i][rt];
      b[rt] = rk; b[rf] = '';
    }
    if (p === 'K' || p === 'k') this.kings[us] = to;
    this.castle &= CMASK[from] & CMASK[to];
    this.ep = -1;
    if (m.flags === 'b') {
      var enemy = isW ? 'p' : 'P', tf = to & 7;
      if ((tf > 0 && b[to - 1] === enemy) || (tf < 7 && b[to + 1] === enemy)) this.ep = (from + to) >> 1;
    }
    this.half = (p === 'P' || p === 'p' || m.captured) ? 0 : this.half + 1;
    if (!isW) this.full++;
    this.turn = isW ? 'b' : 'w';
    h1 ^= ZS1 ^ ZC1[this.castle]; h2 ^= ZS2 ^ ZC2[this.castle];
    if (this.ep >= 0) { h1 ^= ZE1[this.ep & 7]; h2 ^= ZE2[this.ep & 7]; }
    this.h1 = h1; this.h2 = h2;
    this.hist.push(h1 + ':' + h2);
  };

  G.undo = function () {
    var u = this.stack.pop();
    if (!u) return null;
    var m = u.m, b = this.b;
    this.turn = this.turn === 'w' ? 'b' : 'w';
    var isW = this.turn === 'w';
    b[m.from] = m.piece;
    if (m.flags === 'e') { b[m.to] = ''; b[isW ? m.to + 8 : m.to - 8] = m.captured; }
    else b[m.to] = m.captured || '';
    if (m.flags === 'k' || m.flags === 'q') {
      var rf = m.flags === 'k' ? m.to + 1 : m.to - 2, rt = m.flags === 'k' ? m.to - 1 : m.to + 1;
      b[rf] = b[rt]; b[rt] = '';
    }
    this.castle = u.castle; this.ep = u.ep; this.half = u.half; this.h1 = u.h1; this.h2 = u.h2;
    this.kings.w = u.kw; this.kings.b = u.kb;
    if (!isW) this.full--;
    this.hist.pop();
    return m;
  };

  // lance nulo (passar a vez) — usado só para detectar ameaças
  G.makeNull = function () {
    this.nstack = this.nstack || [];
    this.nstack.push({ ep: this.ep, h1: this.h1, h2: this.h2 });
    var h1 = this.h1 ^ ZS1, h2 = this.h2 ^ ZS2;
    if (this.ep >= 0) { h1 ^= ZE1[this.ep & 7]; h2 ^= ZE2[this.ep & 7]; }
    this.ep = -1; this.h1 = h1; this.h2 = h2;
    this.turn = this.turn === 'w' ? 'b' : 'w';
  };
  G.undoNull = function () {
    var u = this.nstack.pop();
    this.turn = this.turn === 'w' ? 'b' : 'w';
    this.ep = u.ep; this.h1 = u.h1; this.h2 = u.h2;
  };

  // entrada de texto: SAN em português (Cf3, Dxd5, T1e1, e8=D), SAN em inglês (Nf3) ou coordenadas (e2e4, e2-e4, e7e8d)
  G.moveFromInput = function (txt) {
    var s = String(txt || '').trim().replace(/[+#!?]/g, '').replace(/\s+/g, '').replace(/e\.p\./i, '');
    if (!s) return null;
    if (/^[0oO]-[0oO](-[0oO])?$/.test(s)) return this.moveFromSan(s.length > 3 ? 'O-O-O' : 'O-O');
    var PR = { q: 'q', d: 'q', r: 'r', t: 'r', b: 'b', n: 'n', c: 'n' };
    var mc = s.match(/^([a-h][1-8])[-x:]?([a-h][1-8])=?([qrbndtcQRBNDTC])?$/);
    if (mc) {
      var u = mc[1] + mc[2] + (mc[3] ? PR[mc[3].toLowerCase()] : '');
      var mv = this.moveFromUci(u);
      if (mv && mc[3] === undefined && mv.promotion) mv = this.moveFromUci(mc[1] + mc[2] + 'q');
      if (mv) return mv;
    }
    var pt = s.replace(/^[RDTBC]/, function (c) { return { R: 'K', D: 'Q', T: 'R', B: 'B', C: 'N' }[c]; })
      .replace(/=?([DTBC])$/, function (_, c) { return '=' + { D: 'Q', T: 'R', B: 'B', C: 'N' }[c]; });
    var m = this.moveFromSan(pt);
    if (m) return m;
    m = this.moveFromSan(s.replace(/=?([QRBN])$/, '=$1'));
    return m || null;
  };

  G.moves = function () {
    var ps = this._gen(false), out = [], us = this.turn, them = us === 'w' ? 'b' : 'w';
    for (var i = 0; i < ps.length; i++) {
      this.make(ps[i]);
      if (!this.attacked(this.kings[us], them)) out.push(ps[i]);
      this.undo();
    }
    return out;
  };

  G.repetitions = function () {
    var k = this.hist[this.hist.length - 1], n = 0;
    for (var i = 0; i < this.hist.length; i++) if (this.hist[i] === k) n++;
    return n;
  };
  G.insufficient = function () {
    var minors = [], b = this.b;
    for (var s = 0; s < 64; s++) {
      var p = b[s]; if (!p) continue;
      var t = p.toLowerCase();
      if (t === 'k') continue;
      if (t === 'p' || t === 'r' || t === 'q') return false;
      minors.push({ t: t, c: ((s >> 3) + (s & 7)) & 1 });
    }
    if (minors.length <= 1) return true;
    if (minors.every(function (x) { return x.t === 'b'; }) && minors.every(function (x) { return x.c === minors[0].c; })) return true;
    return false;
  };
  // status: null | {over, result:'1-0'|'0-1'|'1/2-1/2', reason}
  G.status = function () {
    var legal = this.moves();
    if (legal.length === 0) {
      if (this.inCheck()) return { result: this.turn === 'w' ? '0-1' : '1-0', reason: 'checkmate' };
      return { result: '1/2-1/2', reason: 'stalemate' };
    }
    if (this.insufficient()) return { result: '1/2-1/2', reason: 'insufficient' };
    if (this.half >= 100) return { result: '1/2-1/2', reason: 'fifty' };
    if (this.repetitions() >= 3) return { result: '1/2-1/2', reason: 'threefold' };
    return null;
  };

  G.san = function (m, legal) {
    legal = legal || this.moves();
    var s;
    if (m.flags === 'k') s = 'O-O';
    else if (m.flags === 'q') s = 'O-O-O';
    else {
      var t = m.piece.toUpperCase(), cap = !!m.captured;
      if (t === 'P') {
        s = (cap ? FILES[m.from & 7] + 'x' : '') + sqName(m.to);
        if (m.promotion) s += '=' + m.promotion.toUpperCase();
      } else {
        var amb = legal.filter(function (o) { return o.piece === m.piece && o.to === m.to && o.from !== m.from; });
        var dis = '';
        if (amb.length) {
          var sameF = amb.some(function (o) { return (o.from & 7) === (m.from & 7); });
          var sameR = amb.some(function (o) { return (o.from >> 3) === (m.from >> 3); });
          if (!sameF) dis = FILES[m.from & 7];
          else if (!sameR) dis = String(8 - (m.from >> 3));
          else dis = sqName(m.from);
        }
        s = t + dis + (cap ? 'x' : '') + sqName(m.to);
      }
    }
    this.make(m);
    if (this.inCheck()) s += this.moves().length === 0 ? '#' : '+';
    this.undo();
    return s;
  };
  function uci(m) { return sqName(m.from) + sqName(m.to) + (m.promotion || ''); }
  G.moveFromUci = function (u) {
    if (!u || u.length < 4) return null;
    var from = sqIndex(u.slice(0, 2)), to = sqIndex(u.slice(2, 4)), pr = u[4] || '';
    var legal = this.moves();
    for (var i = 0; i < legal.length; i++) {
      var m = legal[i];
      if (m.from === from && m.to === to && (m.promotion || '') === (m.promotion ? (pr || 'q') : '')) return m;
    }
    return null;
  };
  G.moveFromSan = function (str) {
    var clean = function (x) { return x.replace(/[+#?!]/g, '').replace(/e\.p\./, '').replace(/0/g, 'O').trim(); };
    var target = clean(str);
    var legal = this.moves();
    for (var i = 0; i < legal.length; i++) {
      var s = clean(this.san(legal[i], legal));
      if (s === target || s.replace('=', '') === target.replace('=', '')) return legal[i];
    }
    // tolerância: lance de peão sem 'x' ou com casa de origem completa
    for (i = 0; i < legal.length; i++) {
      var m = legal[i], full = m.piece.toUpperCase().replace('P', '') + sqName(m.from) + (m.captured ? 'x' : '') + sqName(m.to) + (m.promotion ? m.promotion.toUpperCase() : '');
      if (full === target.replace('=', '').replace('-', '')) return legal[i];
    }
    return null;
  };

  // ---------- PGN ----------
  function parsePgn(text) {
    var headers = {}, re = /\[(\w+)\s+"([^"]*)"\]/g, mm;
    while ((mm = re.exec(text))) headers[mm[1]] = mm[2];
    var body = text.replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
    var out = '', depth = 0;
    for (var i = 0; i < body.length; i++) {
      var ch = body[i];
      if (ch === '(') depth++; else if (ch === ')') depth = Math.max(0, depth - 1); else if (!depth) out += ch;
    }
    out = out.replace(/\$\d+/g, ' ').replace(/\d+\.(\.\.)?/g, ' ');
    var tokens = out.split(/\s+/).filter(Boolean);
    var result = '*', sans = [];
    tokens.forEach(function (t) {
      if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)) result = t; else sans.push(t);
    });
    var g = new Game(headers.FEN || START), moves = [];
    for (i = 0; i < sans.length; i++) {
      var m = g.moveFromSan(sans[i]);
      if (!m) throw new Error('Lance inválido no PGN: ' + sans[i] + ' (lance ' + (i + 1) + ')');
      moves.push({ san: g.san(m), uci: uci(m) });
      g.make(m);
    }
    return { headers: headers, moves: moves, result: headers.Result || result, startFen: headers.FEN || START };
  }

  // ---------- Avaliação ----------
  var VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  var PST = {
    p: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    n: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
    b: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
    r: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
    q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
    km: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
    ke: [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50]
  };
  var PASSED = [0, 5, 10, 20, 35, 60, 100, 0];
  function mirror(s) { return (7 - (s >> 3)) * 8 + (s & 7); }

  // fase: 1 = meio-jogo completo, 0 = final puro
  G.phase = function () {
    var npm = 0, b = this.b;
    for (var s = 0; s < 64; s++) { var p = b[s]; if (p) { var t = p.toLowerCase(); if (t !== 'p' && t !== 'k') npm += VAL[t]; } }
    return Math.min(1, npm / 6200);
  };
  G.material = function (side) {
    var sum = 0, b = this.b;
    for (var s = 0; s < 64; s++) { var p = b[s]; if (p && (isWhite(p) === (side === 'w'))) sum += VAL[p.toLowerCase()]; }
    return sum;
  };

  // avaliação estática em centipeões, do ponto de vista das brancas
  G.evaluateWhite = function () {
    var b = this.b, ph = this.phase(), score = 0, s, p, t, w;
    var pawnsW = [0, 0, 0, 0, 0, 0, 0, 0], pawnsB = [0, 0, 0, 0, 0, 0, 0, 0], bishW = 0, bishB = 0, matW = 0, matB = 0;
    for (s = 0; s < 64; s++) { p = b[s]; if (p === 'P') pawnsW[s & 7]++; else if (p === 'p') pawnsB[s & 7]++; }
    for (s = 0; s < 64; s++) {
      p = b[s]; if (!p) continue;
      w = isWhite(p); t = p.toLowerCase();
      var idx = w ? s : mirror(s), v = VAL[t];
      if (t === 'k') v += Math.round(PST.km[idx] * ph + PST.ke[idx] * (1 - ph));
      else v += PST[t][idx];
      if (t === 'b') { if (w) bishW++; else bishB++; }
      if (t !== 'k' && t !== 'p') { if (w) matW += VAL[t]; else matB += VAL[t]; }
      if (t === 'p') {
        var f = s & 7, r = s >> 3, own = w ? pawnsW : pawnsB, opp = w ? pawnsB : pawnsW;
        if ((f === 0 || !own[f - 1]) && (f === 7 || !own[f + 1])) v -= 12;
        // peão passado
        var passed = true;
        for (var df = -1; df <= 1 && passed; df++) {
          var ff = f + df; if (ff < 0 || ff > 7) continue;
          for (var rr = w ? r - 1 : r + 1; w ? rr >= 0 : rr < 8; rr += w ? -1 : 1) if (b[rr * 8 + ff] === (w ? 'p' : 'P')) { passed = false; break; }
        }
        if (passed) { var adv = w ? 7 - r : r; v += Math.round(PASSED[adv] * (0.5 + (1 - ph))); }
      }
      score += w ? v : -v;
    }
    for (var fi = 0; fi < 8; fi++) { if (pawnsW[fi] > 1) score -= 15 * (pawnsW[fi] - 1); if (pawnsB[fi] > 1) score += 15 * (pawnsB[fi] - 1); }
    if (bishW >= 2) score += 30; if (bishB >= 2) score -= 30;
    // mop-up: no final, empurrar o rei adversário para a borda
    if (ph < 0.5) {
      var diff = (matW - matB);
      var kw = this.kings.w, kb = this.kings.b;
      var cd = function (k) { var r = k >> 3, f = k & 7; return Math.max(3 - r, r - 4) + Math.max(3 - f, f - 4); };
      var kd = Math.abs((kw >> 3) - (kb >> 3)) + Math.abs((kw & 7) - (kb & 7));
      if (diff >= 300) score += Math.round((cd(kb) * 10 + (14 - kd) * 4) * (1 - ph));
      else if (diff <= -300) score -= Math.round((cd(kw) * 10 + (14 - kd) * 4) * (1 - ph));
    }
    return score;
  };
  G.evaluate = function () { var e = this.evaluateWhite(); return this.turn === 'w' ? e : -e; };

  // ---------- Troca estática (SEE) na casa `sq` ----------
  // ganho material, para o lado `side`, de iniciar capturas em sq (0 se não compensa)
  G.see = function (sq, side) {
    var self = this;
    function lva(by) {
      var att = self.attackers(sq, by), best = -1, bv = 1e9;
      att.forEach(function (a) { var v = VAL[self.b[a].toLowerCase()] || 10000; if (self.b[a].toLowerCase() === 'k') v = 10000; if (v < bv) { bv = v; best = a; } });
      return best;
    }
    var saved = this.b.slice(), gains = [], d = 0, by = side;
    var target = this.b[sq]; if (!target) return 0;
    gains[0] = VAL[target.toLowerCase()];
    var from = lva(by);
    if (from < 0) return 0;
    var onSq = this.b[from];
    while (from >= 0) {
      d++;
      var val = onSq.toLowerCase() === 'k' ? 10000 : VAL[onSq.toLowerCase()];
      gains[d] = val - gains[d - 1];
      this.b[sq] = onSq; this.b[from] = '';
      by = by === 'w' ? 'b' : 'w';
      from = lva(by);
      if (from >= 0) onSq = this.b[from];
      if (d > 30) break;
    }
    this.b = saved;
    while (--d) gains[d - 1] = -Math.max(-gains[d - 1], gains[d]);
    return gains[0];
  };

  // ---------- Busca ----------
  var MATE = 100000;
  function Search(game) {
    this.g = game; this.tt = new Map(); this.killers = []; this.histH = {}; this.nodes = 0; this.stop = false;
  }
  var S = Search.prototype;
  S.timeUp = function () {
    if ((this.nodes & 1023) === 0 && Date.now() > this.deadline) this.stop = true;
    return this.stop;
  };
  S.order = function (moves, ttMove, ply) {
    var k = this.killers[ply] || [], self = this;
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i], sc = 0, u = m.from * 64 + m.to;
      if (ttMove !== null && ttMove === mkey(m)) sc = 1e7;
      else if (m.captured) sc = 1e6 + VAL[m.captured.toLowerCase()] * 10 - VAL[m.piece.toLowerCase()] / 10;
      else if (m.promotion) sc = 9e5 + VAL[m.promotion];
      else if (k[0] === u) sc = 8e5; else if (k[1] === u) sc = 7e5;
      else sc = self.histH[u] || 0;
      m._s = sc;
    }
    moves.sort(function (a, b) { return b._s - a._s; });
    return moves;
  };
  function mkey(m) { return m.from * 64 + m.to + (m.promotion ? ':' + m.promotion : ''); }

  S.qs = function (alpha, beta, ply, qd) {
    this.nodes++;
    if (this.timeUp()) return 0;
    var g = this.g, stand = g.evaluate();
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    if (qd > 8) return stand;
    var moves = this.order(g._gen(true), null, ply), us = g.turn, them = us === 'w' ? 'b' : 'w';
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      if (m.captured && !m.promotion && stand + VAL[m.captured.toLowerCase()] + 200 < alpha) continue;
      g.make(m);
      if (g.attacked(g.kings[us], them)) { g.undo(); continue; }
      var sc = -this.qs(-beta, -alpha, ply + 1, qd + 1);
      g.undo();
      if (this.stop) return 0;
      if (sc >= beta) return sc;
      if (sc > alpha) alpha = sc;
    }
    return alpha;
  };

  S.negamax = function (depth, alpha, beta, ply, ext) {
    var g = this.g;
    if (ply > 0) {
      // repetição ou regra dos 50 lances = empate
      if (g.half >= 100) return 0;
      var k = g.hist[g.hist.length - 1];
      for (var hi = g.hist.length - 3; hi >= 0 && hi >= g.hist.length - 1 - g.half; hi -= 2) if (g.hist[hi] === k) return 0;
    }
    var inCheck = g.inCheck();
    if (inCheck && ext < 6) { depth++; ext++; }
    if (depth <= 0) return this.qs(alpha, beta, ply, 0);
    this.nodes++;
    if (this.timeUp()) return 0;
    var alpha0 = alpha;
    var te = this.tt.get(g.h1), ttMove = null;
    if (te && te.h2 === g.h2) {
      ttMove = te.move;
      if (ply > 0 && te.depth >= depth) {
        var ts = te.score;
        if (ts > MATE - 1000) ts -= ply; else if (ts < -MATE + 1000) ts += ply;
        if (te.flag === 0) return ts;
        if (te.flag === 1 && ts >= beta) return ts;
        if (te.flag === 2 && ts <= alpha) return ts;
      }
    }
    var moves = this.order(g._gen(false), ttMove, ply), us = g.turn, them = us === 'w' ? 'b' : 'w';
    var best = -Infinity, bestMove = null, legal = 0;
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      if (ply === 0 && this.exclude && this.exclude[uci(m)]) continue;
      g.make(m);
      if (g.attacked(g.kings[us], them)) { g.undo(); continue; }
      legal++;
      var sc;
      if (legal === 1) sc = -this.negamax(depth - 1, -beta, -alpha, ply + 1, ext);
      else {
        sc = -this.negamax(depth - 1, -alpha - 1, -alpha, ply + 1, ext);
        if (sc > alpha && sc < beta && !this.stop) sc = -this.negamax(depth - 1, -beta, -alpha, ply + 1, ext);
      }
      g.undo();
      if (this.stop) return 0;
      if (sc > best) { best = sc; bestMove = m; if (ply === 0) this.rootBest = m; }
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) {
        if (!m.captured) {
          var u = m.from * 64 + m.to, kk = this.killers[ply] || (this.killers[ply] = []);
          if (kk[0] !== u) { kk[1] = kk[0]; kk[0] = u; }
          this.histH[u] = (this.histH[u] || 0) + depth * depth;
        }
        break;
      }
    }
    if (!legal) return (ply === 0 && this.exclude) ? -Infinity : (inCheck ? -MATE + ply : 0);
    var st = best;
    if (st > MATE - 1000) st += ply; else if (st < -MATE + 1000) st -= ply;
    if (this.tt.size > 400000) this.tt.clear();
    this.tt.set(g.h1, { h2: g.h2, depth: depth, score: st, flag: best <= alpha0 ? 2 : (best >= beta ? 1 : 0), move: bestMove ? mkey(bestMove) : null });
    return best;
  };

  S.pv = function (maxLen) {
    var g = this.g, pv = [], made = 0, seen = {};
    for (var i = 0; i < maxLen; i++) {
      var te = this.tt.get(g.h1);
      if (!te || te.h2 !== g.h2 || !te.move || seen[g.key()]) break;
      seen[g.key()] = 1;
      var legal = g.moves(), mv = null;
      for (var j = 0; j < legal.length; j++) if (mkey(legal[j]) === te.move) { mv = legal[j]; break; }
      if (!mv) break;
      pv.push(uci(mv)); g.make(mv); made++;
    }
    while (made--) g.undo();
    return pv;
  };

  function scoreObj(sc) {
    if (sc > MATE - 1000) return { mate: Math.ceil((MATE - sc) / 2) };
    if (sc < -MATE + 1000) return { mate: -Math.ceil((MATE + sc) / 2) };
    return { cp: sc + 0 };
  }

  // opts: {depth, timeMs, multi:bool} — devolve melhor lance, pontuação (lado a jogar) e variante
  function think(fen, opts) {
    opts = opts || {};
    var g = new Game(opts.startFen || fen);
    if (opts.moves) for (var mi = 0; mi < opts.moves.length; mi++) { var mm = g.moveFromUci(opts.moves[mi]); if (!mm) break; g.make(mm); }
    if (opts.startFen && g.fen().split(' ').slice(0, 4).join(' ') !== String(fen).split(' ').slice(0, 4).join(' ')) g = new Game(fen);
    g.stack = [];
    var se = new Search(g), maxD = opts.depth || 64, t0 = Date.now();
    se.deadline = t0 + (opts.timeMs || 1e9);
    var legal = g.moves();
    if (!legal.length) return { bestmove: null, score: g.inCheck() ? { mate: 0 } : { cp: 0 }, pv: [], depth: 0, nodes: 0 };
    var result = null;
    for (var d = 1; d <= maxD; d++) {
      var sc = se.negamax(d, -Infinity, Infinity, 0, 0);
      if (se.stop && result) break;
      var pv = se.pv(Math.max(d, 8));
      if (!pv.length) pv = [uci(legal[0])];
      result = { bestmove: pv[0], score: scoreObj(sc), raw: sc, pv: pv, depth: d, nodes: se.nodes, ms: Date.now() - t0 };
      if (se.stop) break;
      if (Math.abs(sc) > MATE - 1000 && d >= 2) break;
      if (Date.now() - t0 > (opts.timeMs || 1e9) * 0.55) break;
    }
    // segunda melhor linha (MultiPV 2) para a análise
    if (opts.multipv >= 2 && legal.length > 1 && result && result.bestmove) {
      var se3 = new Search(g), t3 = Date.now(), ex = {}, r2 = null;
      ex[result.bestmove] = 1; se3.exclude = ex;
      se3.deadline = t3 + Math.max(150, (opts.timeMs || 1000) * 0.6);
      for (var d3 = 1; d3 <= Math.max(1, result.depth); d3++) {
        se3.rootBest = null;
        var sc3 = se3.negamax(d3, -Infinity, Infinity, 0, 0);
        if (se3.stop && r2) break;
        if (!se3.rootBest || sc3 === -Infinity) break;
        var rb = se3.rootBest, pv3 = [uci(rb)];
        g.make(rb); var se4 = se3; var tail = se4.pv(Math.max(d3, 6)); g.undo();
        r2 = { bestmove: uci(rb), score: scoreObj(sc3), pv: pv3.concat(tail), depth: d3 };
        if (se3.stop) break;
      }
      if (r2) result.second = r2;
    }
    // várias linhas (Professor de jogadas): ordena todos os lances da raiz e aprofunda os melhores
    if (opts.lines >= 2 && legal.length > 1 && result) {
      var se5 = new Search(g), quick = [], dd = Math.max(2, Math.min(result.depth - 1, 4));
      se5.deadline = Date.now() + 1e9;
      for (var qi = 0; qi < legal.length; qi++) {
        g.make(legal[qi]); var qs1 = -se5.negamax(1, -Infinity, Infinity, 1, 0); g.undo();
        quick.push({ m: legal[qi], raw: qs1 });
      }
      quick.sort(function (a, b) { return b.raw - a.raw; });
      var deep = quick.slice(0, Math.min(10, quick.length)), arr = [];
      se5.deadline = Date.now() + Math.max(500, opts.timeMs || 1000); se5.stop = false;
      for (var li = 0; li < deep.length; li++) {
        var lm = deep[li].m;
        g.make(lm);
        var lsc = -se5.negamax(dd, -Infinity, Infinity, 1, 0);
        var ltail = se5.stop ? [] : se5.pv(5);
        g.undo();
        if (se5.stop) { lsc = deep[li].raw; ltail = []; }
        arr.push({ bestmove: uci(lm), score: scoreObj(lsc), raw: lsc, pv: [uci(lm)].concat(ltail) });
      }
      arr.sort(function (a, b) { return b.raw - a.raw; });
      arr = arr.filter(function (x) { return x.bestmove !== result.bestmove; });
      arr.unshift({ bestmove: result.bestmove, score: result.score, raw: result.raw, pv: result.pv });
      result.lines = arr.slice(0, opts.lines);
    }
    // modo "humano": pontua todos os lances da raiz e escolhe com ruído controlado
    if (opts.temperature > 0 && legal.length > 1) {
      var d2 = Math.max(1, (opts.depth || 2) - 1), scored = [], se2 = new Search(g);
      se2.deadline = Date.now() + 4000;
      legal.forEach(function (m) {
        g.make(m);
        var s = -se2.negamax(d2, -Infinity, Infinity, 1, 0);
        g.undo();
        scored.push({ m: m, s: s });
      });
      scored.sort(function (a, b) { return b.s - a.s; });
      var top = scored[0].s, T = opts.temperature, sum = 0;
      var cand = scored.filter(function (x) { return top - x.s <= T * 3 && x.s > -MATE + 1000; });
      if (!cand.length) cand = [scored[0]];
      // nunca ignora um mate disponível
      if (top > MATE - 1000) cand = [scored[0]];
      cand.forEach(function (x) { x.w = Math.exp((x.s - top) / T); sum += x.w; });
      var r = Math.random() * sum, pick = cand[0];
      for (var ci = 0; ci < cand.length; ci++) { r -= cand[ci].w; if (r <= 0) { pick = cand[ci]; break; } }
      result.bestmove = uci(pick.m); result.pv = [uci(pick.m)]; result.score = scoreObj(pick.s);
    }
    return result;
  }

  return {
    Game: Game, START: START, sqName: sqName, sqIndex: sqIndex, uci: uci, parsePgn: parsePgn,
    think: think, VAL: VAL, MATE: MATE, isWhite: isWhite
  };
})();
export default ChessCore;
