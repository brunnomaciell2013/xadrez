/* Coach — transforma as avaliações do motor em análise pedagógica, notas, diagnóstico e plano de estudos. */
var Coach = (function (C) {
  'use strict';
  var NAMES = { p: 'peão', n: 'cavalo', b: 'bispo', r: 'torre', q: 'dama', k: 'rei' };
  var ART = { p: 'o', n: 'o', b: 'o', r: 'a', q: 'a', k: 'o' };
  function nome(p) { return NAMES[p.toLowerCase()]; }
  function oNome(p) { return ART[p.toLowerCase()] + ' ' + nome(p); }
  function deNome(p) { return 'd' + ART[p.toLowerCase()] + ' ' + nome(p); }
  function sqn(i) { return C.sqName(i); }
  function sanPT(s) { return String(s).replace(/[KQRN]/g, function (c) { return { K: 'R', Q: 'D', R: 'T', N: 'C' }[c]; }); }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function mean(a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : null; }
  function r1(x) { return Math.round(x * 10) / 10; }

  // ---------- avaliações ----------
  function cpOf(s) {
    if (!s) return 0;
    if (s.mate !== undefined && s.mate !== null) {
      if (s.mate === 0) return -10000;
      return s.mate > 0 ? 10000 - s.mate * 10 : -10000 - s.mate * 10;
    }
    return s.cp || 0;
  }
  function winPct(cp) {
    if (cp >= 9000) return 100; if (cp <= -9000) return 0;
    var c = clamp(cp, -1000, 1000);
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
  }
  function accOf(drop) { return clamp(103.1668 * Math.exp(-0.04354 * drop) - 3.1669, 0, 100); }
  function fmtEval(cpWhite) {
    if (cpWhite >= 9000) return '#' + Math.max(1, Math.round((10000 - cpWhite) / 10));
    if (cpWhite <= -9000) return '-#' + Math.max(1, Math.round((10000 + cpWhite) / 10));
    var v = cpWhite / 100;
    return (v > 0 ? '+' : '') + v.toFixed(2);
  }
  function fmtEvalMover(cp) { // cp do ponto de vista de quem joga
    if (cp >= 9000) return 'mate a seu favor em ' + Math.max(1, Math.round((10000 - cp) / 10));
    if (cp <= -9000) return 'mate contra você em ' + Math.max(1, Math.round((10000 + cp) / 10));
    var v = cp / 100;
    return (v > 0 ? '+' : '') + v.toFixed(2);
  }

  var CLASSES = ['Brilhante', 'Melhor jogada', 'Excelente', 'Boa', 'Imprecisão', 'Erro', 'Erro grave', 'Única jogada possível'];
  var CLASS_KEY = { 'Brilhante': 'brilhante', 'Melhor jogada': 'melhor', 'Excelente': 'excelente', 'Muito boa': 'muitoboa', 'Boa': 'boa', 'Imprecisão': 'imprecisao', 'Erro': 'erro', 'Erro grave': 'grave', 'Única jogada possível': 'unica' };
  var NAG = { 'Brilhante': '!!', 'Excelente': '!', 'Imprecisão': '?!', 'Erro': '?', 'Erro grave': '??' };

  // ---------- conceitos (biblioteca didática) ----------
  var CONCEPTS = {
    peca_pendurada: { t: 'Peças desprotegidas ("penduradas")', d: 'Antes de cada lance, confira se a peça que você move (e as que ficam para trás) continua defendida. Uma peça atacada mais vezes do que é defendida, ou atacada por uma peça de menor valor, pode ser perdida.', como: 'Faça a pergunta "o que ficou desprotegido?" depois de escolher o lance e antes de jogá-lo: conte atacantes e defensores da casa de destino.' },
    ameaca_ignorada: { t: 'Leitura das ameaças do adversário', d: 'Todo lance do adversário traz uma intenção. Antes de pensar no seu plano, descubra o que o último lance dele ameaça: capturas, xeques e ataques duplos.', como: 'Ritual de segurança: após cada lance do adversário, pergunte "o que ele quer fazer agora?" e liste as capturas e xeques que ele tem.' },
    tatica_perdida: { t: 'Lances forçantes: xeques, capturas e ameaças', d: 'Quando o adversário tem peças mal defendidas ou o rei exposto, procure primeiro os lances forçantes (xeques, capturas, ameaças). Eles limitam as respostas e costumam ganhar material.', como: 'Em cada posição, percorra todos os seus xeques e capturas antes dos lances "tranquilos". Isso leva poucos segundos e evita perder oportunidades.' },
    mate_perdido: { t: 'Padrões de xeque-mate', d: 'Havia um mate forçado. Reconhecer padrões (mate do corredor, mate com dama e cavalo, mate do pastor, rede de mate) permite encontrá-los rapidamente.', como: 'Quando o rei adversário tem poucas casas de fuga, calcule todos os xeques até o fim antes de jogar outro lance.' },
    mate_permitido: { t: 'Segurança do rei contra mate', d: 'O lance permitiu uma sequência de mate. Casas de fuga, peças defensoras perto do rei e a fileira de trás precisam de atenção constante.', como: 'Verifique os xeques que o adversário terá depois do seu lance, especialmente na fileira de trás e nas diagonais que levam ao seu rei.' },
    dama_cedo: { t: 'Não tirar a dama cedo demais', d: 'A dama tirada muito cedo vira alvo: o adversário a ataca desenvolvendo peças com ganho de tempo, enquanto as suas peças menores continuam em casa.', como: 'Na abertura, priorize cavalos e bispos; a dama entra quando houver um alvo concreto ou após o roque.' },
    mesma_peca: { t: 'Desenvolvimento: uma peça, um lance', d: 'Na abertura, mover a mesma peça várias vezes sem necessidade custa tempo (tempi). Cada lance deve, de preferência, colocar uma nova peça em jogo.', como: 'Pergunte-se: "existe uma peça que ainda não joguei e que poderia ir para uma boa casa agora?"' },
    rei_sem_roque: { t: 'Roque e segurança do rei', d: 'Mover o rei sem rocar faz perder o direito ao roque e costuma deixar o rei no centro, onde as colunas se abrem.', como: 'Prepare o roque cedo (normalmente até o 10º lance) tirando cavalo e bispo do lado do rei.' },
    sem_roque: { t: 'Roque a tempo', d: 'Com as damas no tabuleiro, o rei no centro fica exposto a colunas e diagonais abertas.', como: 'Se o centro pode se abrir, roque antes de iniciar operações no flanco ou no centro.' },
    cavalo_borda: { t: 'Cavalo na borda', d: '"Cavalo na borda, peça que não acorda": na coluna a ou h, o cavalo controla metade das casas que controlaria no centro.', como: 'Prefira c3/f3 (ou c6/f6), salvo quando houver um motivo tático concreto.' },
    peao_flanco: { t: 'Lances de peão no flanco na abertura', d: 'Lances como a3, h3, a6 ou h6 no início raramente contribuem para o centro ou o desenvolvimento.', como: 'Na abertura, faça lances de peão que liberem peças ou disputem o centro (e4, d4, c4, e5, d5, c5).' },
    centro: { t: 'Controle do centro', d: 'As casas d4, e4, d5 e e5 dão mobilidade às peças e restringem o adversário.', como: 'Conte quantas peças suas e do adversário atacam as casas centrais e busque lances que aumentem seu controle.' },
    escudo_rei: { t: 'Escudo de peões do rei', d: 'Depois do roque, os peões à frente do rei são sua proteção. Avançá-los sem necessidade cria buracos e diagonais abertas para o adversário.', como: 'Só mova os peões do roque com um objetivo claro (por exemplo, criar luft quando a fileira de trás estiver ameaçada).' },
    peao_dobrado: { t: 'Estrutura de peões: peões dobrados', d: 'Dois peões na mesma coluna se protegem mal e criam fraquezas duradouras, sobretudo no final.', como: 'Antes de uma troca, veja como cada recaptura altera sua estrutura de peões.' },
    peao_isolado: { t: 'Estrutura de peões: peão isolado', d: 'Um peão sem peões vizinhos nas colunas adjacentes precisa ser defendido por peças, o que as torna passivas.', como: 'Avalie se as peças ativas compensam o peão isolado; se não, evite criá-lo.' },
    troca_desfavoravel: { t: 'Valor relativo das peças', d: 'Peão = 1, cavalo e bispo ≈ 3, torre = 5, dama ≈ 9. Uma troca que entrega mais valor do que recebe só funciona com compensação concreta.', como: 'Some o material que sai e o que entra em cada sequência de capturas antes de iniciá-la.' },
    final_rei: { t: 'Rei ativo no final', d: 'No final, com poucas peças, o rei é uma peça forte: centralize-o e use-o para apoiar peões e atacar os do adversário.', como: 'Quando as damas saírem, pergunte-se se o seu rei pode se aproximar do centro.' },
    calculo: { t: 'Cálculo de variantes', d: 'Em posições com trocas e ameaças mútuas, calcule a sequência de lances forçados até uma posição calma antes de decidir.', como: 'Liste os candidatos, calcule os forçantes primeiro e avalie a posição final de cada variante.' },
    plano: { t: 'Planejamento em posições calmas', d: 'Sem táticas imediatas, melhore a pior peça, ocupe colunas abertas, crie ou ataque fraquezas e coordene as peças.', como: 'Identifique a peça menos ativa e procure uma casa melhor para ela.' },
    garfo: { t: 'Garfo (ataque duplo)', d: 'Uma única peça ataca duas peças adversárias ao mesmo tempo; o adversário só consegue salvar uma delas. Cavalos e damas são especialistas em garfos.', como: 'Procure casas de onde uma peça sua atacaria duas peças adversárias (principalmente rei, dama e torres desprotegidas).' },
    cravada: { t: 'Cravada', d: 'Uma peça não pode (ou não deve) se mover porque exporia uma peça mais valiosa atrás dela, na mesma linha. Peças cravadas viram alvos.', como: 'Observe peças adversárias alinhadas com o rei ou a dama em colunas, fileiras e diagonais: um bispo ou torre pode cravá-las.' },
    espeto: { t: 'Espeto', d: 'O inverso da cravada: a peça mais valiosa está na frente e, quando sai do ataque, a peça de trás é capturada.', como: 'Quando o rei ou a dama adversária estiverem alinhados com outra peça, procure um xeque ou ataque na mesma linha.' },
    descoberto: { t: 'Ataque descoberto', d: 'Ao mover uma peça, você abre a linha de outra (bispo, torre ou dama) que passa a atacar. São dois ataques num só lance.', como: 'Veja quais peças suas estão "escondidas" atrás de outras peças suas; mover a da frente pode liberar um ataque forte.' },
    ameaca_mate: { t: 'Ameaça de mate', d: 'Um lance que ameaça mate obriga o adversário a defender e costuma render tempo ou material.', como: 'Pergunte-se: "se o adversário passasse a vez, eu teria mate?". Se sim, procure lances que criem essa ameaça.' },
    captura: { t: 'Ganhar material', d: 'Capturar peças mal defendidas é a forma mais direta de obter vantagem.', como: 'Antes de jogar, verifique se alguma peça adversária está atacada e sem defesa suficiente.' },
    promocao: { t: 'Promoção de peão', d: 'Um peão que chega à última fileira vira uma dama (ou outra peça): no final, peões passados avançados decidem partidas.', como: 'Conte quantos lances o peão precisa para promover e se o rei adversário consegue alcançá-lo.' },
    desenvolvimento: { t: 'Desenvolvimento e iniciativa', d: 'Desenvolver peças para casas ativas, controlar o centro e rocar cedo é a base de uma boa abertura.', como: 'Conte as peças desenvolvidas de cada lado: quem tem mais peças em jogo costuma ter a iniciativa.' }
  };

  // ---------- utilidades de posição ----------
  function pieceSquares(g, side) {
    var out = [];
    for (var s = 0; s < 64; s++) { var p = g.b[s]; if (p && C.isWhite(p) === (side === 'w')) out.push(s); }
    return out;
  }
  // maior ganho que `by` obtém capturando uma peça do outro lado (SEE)
  function hangingFor(g, victimSide) {
    var by = victimSide === 'w' ? 'b' : 'w', best = null;
    pieceSquares(g, victimSide).forEach(function (s) {
      var p = g.b[s]; if (p.toLowerCase() === 'k') return;
      if (!g.attackers(s, by).length) return;
      var gain = g.see(s, by);
      if (gain > 0 && (!best || gain > best.gain)) best = { sq: s, piece: p, gain: gain };
    });
    return best;
  }
  function pawnStruct(g, side) {
    var P = side === 'w' ? 'P' : 'p', files = [0, 0, 0, 0, 0, 0, 0, 0];
    for (var s = 0; s < 64; s++) if (g.b[s] === P) files[s & 7]++;
    var doubled = 0, isolated = 0;
    for (var f = 0; f < 8; f++) {
      if (files[f] > 1) doubled += files[f] - 1;
      if (files[f] && !(f > 0 && files[f - 1]) && !(f < 7 && files[f + 1])) isolated += files[f];
    }
    return { doubled: doubled, isolated: isolated };
  }
  var CENTER = ['d4', 'e4', 'd5', 'e5'].map(C.sqIndex);
  function centerControl(g, side) {
    var n = 0;
    CENTER.forEach(function (s) {
      var p = g.b[s];
      if (p && p.toLowerCase() === 'p' && C.isWhite(p) === (side === 'w')) n += 1;
      n += Math.min(2, g.attackers(s, side).length) * 0.5;
    });
    return n;
  }
  function minorsHome(g, side) {
    var homes = side === 'w' ? { b1: 'N', g1: 'N', c1: 'B', f1: 'B' } : { b8: 'n', g8: 'n', c8: 'b', f8: 'b' }, out = [];
    Object.keys(homes).forEach(function (k) { if (g.b[C.sqIndex(k)] === homes[k]) out.push(k); });
    return out;
  }


  // ---------- motivos táticos (garfo, cravada, espeto, ataque descoberto, ameaças) ----------
  var DIRS_R = [[-1, 0], [1, 0], [0, 1], [0, -1]], DIRS_B = [[-1, 1], [-1, -1], [1, 1], [1, -1]];
  function rayFrom(sq, d) { var out = [], r = (sq >> 3) + d[0], f = (sq & 7) + d[1]; while (r >= 0 && r < 8 && f >= 0 && f < 8) { out.push(r * 8 + f); r += d[0]; f += d[1]; } return out; }
  function val(p) { return p.toLowerCase() === 'k' ? 10000 : C.VAL[p.toLowerCase()]; }
  function sideOf(p) { return C.isWhite(p) ? 'w' : 'b'; }
  function pcName(g, s) { return oNome(g.b[s]) + ' em ' + sqn(s); }
  function targetsOf(g, sq) {
    var p = g.b[sq]; if (!p) return [];
    var me = sideOf(p), out = [];
    for (var t = 0; t < 64; t++) { var q = g.b[t]; if (q && sideOf(q) !== me && g.attackers(t, me).indexOf(sq) >= 0) out.push(t); }
    return out;
  }
  function lineTactics(g, me) {
    var res = [];
    for (var s = 0; s < 64; s++) {
      var p = g.b[s]; if (!p || sideOf(p) !== me) continue;
      var t = p.toLowerCase(); if ('brq'.indexOf(t) < 0) continue;
      var dirs = t === 'b' ? DIRS_B : (t === 'r' ? DIRS_R : DIRS_R.concat(DIRS_B));
      dirs.forEach(function (d) {
        var ray = rayFrom(s, d), first = -1, second = -1;
        for (var i = 0; i < ray.length; i++) {
          var q = g.b[ray[i]]; if (!q) continue;
          if (first < 0) { if (sideOf(q) === me) return; first = ray[i]; }
          else { if (sideOf(q) !== me) second = ray[i]; break; }
        }
        if (first < 0 || second < 0) return;
        var v1 = val(g.b[first]), v2 = val(g.b[second]), vs = val(p);
        var opp = me === 'w' ? 'b' : 'w';
        if (v2 > v1 && v1 < 10000 && (v1 >= 300 || v2 === 10000) && (v2 === 10000 || v2 > vs || !g.attackers(second, opp).length))
          res.push({ type: 'cravada', from: s, a: first, b: second, abs: v2 === 10000 });
        else if (v1 > v2 && (v1 === 10000 || v1 > vs) && (v2 > vs || !g.attackers(second, opp).length) && v2 >= 300)
          res.push({ type: 'espeto', from: s, a: first, b: second });
      });
    }
    return res;
  }
  function mateInOne(g) { // g: lado a jogar procura mate em 1
    var ms = g.moves();
    for (var i = 0; i < ms.length; i++) { g.make(ms[i]); var mate = g.inCheck() && g.moves().length === 0; g.undo(); if (mate) return ms[i]; }
    return null;
  }
  // motivos criados pelo lance `u` (uci) jogado a partir de `fen`
  function motifsOf(fen, u) {
    var g = new C.Game(fen), m = g.moveFromUci(u); if (!m) return [];
    var me = g.turn, opp = me === 'w' ? 'b' : 'w', out = [];
    var beforeLines = lineTactics(g, me).map(function (x) { return x.type + x.a + '-' + x.b; });
    var hangBefore = hangingFor(g, me), chanceBefore = hangingFor(g, opp);
    var sliderT = {};
    for (var s = 0; s < 64; s++) { var p = g.b[s]; if (p && sideOf(p) === me && 'brq'.indexOf(p.toLowerCase()) >= 0) sliderT[s] = targetsOf(g, s); }
    var capVal = m.captured ? C.VAL[m.captured.toLowerCase()] : 0;
    g.make(m);
    var st = g.moves().length === 0;
    if (st && g.inCheck()) { out.push({ k: 'mate', t: 'dá xeque-mate', sq: [g.kings[opp]] }); return out; }
    if (g.inCheck()) out.push({ k: 'xeque', t: 'dá xeque', sq: [g.kings[opp]] });
    if (m.promotion) out.push({ k: 'promocao', t: 'promove o peão a ' + NAMES[m.promotion], sq: [m.to] });
    if (m.captured) {
      var back = g.attackers(m.to, opp).length ? g.see(m.to, opp) : 0;
      var net = capVal - Math.max(0, back);
      if (net >= 100) out.push({ k: 'captura', t: 'ganha material capturando ' + oNome(m.captured) + (back > 0 ? '' : ' sem defesa'), sq: [m.to], gain: net });
      else if (net >= -50) out.push({ k: 'troca', t: 'troca ' + oNome(m.captured) + ' de forma equilibrada', sq: [m.to] });
    }
    // garfo / ataque duplo
    var mv = g.b[m.to], tg = targetsOf(g, m.to).filter(function (t) {
      var q = g.b[t]; return q.toLowerCase() === 'k' || val(q) > val(mv) || !g.attackers(t, opp).length;
    });
    if (tg.length >= 2) out.push({ k: 'garfo', t: (mv.toLowerCase() === 'n' ? 'faz um garfo' : 'cria um ataque duplo') + ': ' + oNome(mv) + ' ataca ao mesmo tempo ' + tg.map(function (t) { return pcName(g, t); }).join(' e '), sq: tg.concat([m.to]) });
    // cravadas e espetos novos
    lineTactics(g, me).forEach(function (x) {
      if (beforeLines.indexOf(x.type + x.a + '-' + x.b) >= 0) return;
      if (x.type === 'cravada') out.push({ k: 'cravada', t: 'crava ' + pcName(g, x.a) + (x.abs ? ' contra o rei' : ' contra ' + pcName(g, x.b)) + (x.abs ? ' (ela não pode se mover)' : ''), sq: [x.from, x.a, x.b] });
      else out.push({ k: 'espeto', t: 'faz um espeto: ataca ' + pcName(g, x.a) + ' e, quando ela sair, ganha ' + pcName(g, x.b), sq: [x.from, x.a, x.b] });
    });
    // ataque descoberto
    Object.keys(sliderT).forEach(function (k) {
      var s2 = +k; if (s2 === m.from || g.b[s2] === '' || sideOf(g.b[s2]) !== me) return;
      targetsOf(g, s2).forEach(function (t) {
        if (sliderT[s2].indexOf(t) >= 0) return;
        var q = g.b[t];
        if (q.toLowerCase() === 'k') out.push({ k: 'descoberto', t: 'abre a linha d' + ART[g.b[s2].toLowerCase()] + ' ' + nome(g.b[s2]) + ' em ' + sqn(s2) + ' e dá xeque descoberto', sq: [s2, t] });
        else if (val(q) >= 300 && (val(q) > val(g.b[s2]) || !g.attackers(t, opp).length)) out.push({ k: 'descoberto', t: 'descobre um ataque d' + ART[g.b[s2].toLowerCase()] + ' ' + nome(g.b[s2]) + ' em ' + sqn(s2) + ' contra ' + pcName(g, t), sq: [s2, t] });
      });
    });
    // defesa de peça ameaçada
    var hangAfter = hangingFor(g, me);
    if (hangBefore && hangBefore.gain >= 100 && (!hangAfter || hangAfter.gain < hangBefore.gain - 50)) out.push({ k: 'defesa', t: m.from === hangBefore.sq ? 'tira ' + oNome(hangBefore.piece) + ' do ataque' : 'protege ' + oNome(hangBefore.piece) + ' em ' + sqn(hangBefore.sq) + ', que estava ameaçad' + ART[hangBefore.piece.toLowerCase()], sq: [m.from === hangBefore.sq ? m.to : hangBefore.sq] });
    // ameaças criadas (se o adversário "passasse a vez")
    g.makeNull();
    var mt = mateInOne(g);
    if (mt) out.push({ k: 'ameaca_mate', t: 'ameaça mate imediato (' + sanPT(g.san(mt)) + ')', sq: [mt.from, mt.to], arrow: [mt.from, mt.to] });
    else {
      var ch = hangingFor(g, opp);
      if (ch && ch.gain >= 200 && (!chanceBefore || ch.gain > chanceBefore.gain + 50) && !out.some(function (o) { return o.k === 'garfo' || o.k === 'captura'; }))
        out.push({ k: 'ameaca', t: 'ameaça ganhar ' + pcName(g, ch.sq), sq: [ch.sq] });
    }
    g.undoNull();
    if (m.flags === 'k' || m.flags === 'q') out.push({ k: 'roque', t: 'roca e coloca o rei em segurança', sq: [m.to] });
    return out;
  }
  // ameaças do adversário na posição (o que ele faria se fosse a vez dele)
  function threatsAgainst(fen) {
    var g = new C.Game(fen), me = g.turn, out = [];
    if (g.inCheck()) return out;
    g.makeNull();
    var mt = mateInOne(g);
    if (mt) out.push({ k: 'mate', t: 'o adversário ameaçava mate com ' + sanPT(g.san(mt)), arrow: [mt.from, mt.to] });
    var h = hangingFor(g, me);
    if (h && h.gain >= 100) out.push({ k: 'peca', t: 'o adversário ameaçava ganhar ' + pcName(g, h.sq), sq: [h.sq] });
    g.undoNull();
    return out;
  }
  // saldo material ao final de uma variante, do ponto de vista de `me`
  function lineOutcome(fen, pv, me, maxPlies) {
    var g = new C.Game(fen), opp = me === 'w' ? 'b' : 'w';
    var d0 = g.material(me) - g.material(opp), n = 0, sans = [];
    for (var i = 0; i < Math.min(pv.length, maxPlies || 8); i++) { var m = g.moveFromUci(pv[i]); if (!m) break; sans.push(sanPT(g.san(m))); g.make(m); n++; }
    var st = g.status();
    return { gain: (g.material(me) - g.material(opp)) - d0, plies: n, sans: sans, mate: st && st.reason === 'checkmate' ? (st.result === (me === 'w' ? '1-0' : '0-1') ? 'me' : 'opp') : null };
  }
  function pts(cp) { var v = Math.round(Math.abs(cp) / 100); return v + ' ponto' + (v === 1 ? '' : 's'); }
  function joinPt(list) { return list.length <= 1 ? (list[0] || '') : list.slice(0, -1).join(', ') + ' e ' + list[list.length - 1]; }
  // ---------- análise de toda a partida ----------
  // rec: {startFen, moves:[{uci,san,t}], userColor, evals:[{s,b,pv,d}], clock, takebacks, hints, result, reason}
  function analyze(rec) {
    var g = new C.Game(rec.startFen), fens = [], turns = [], phases = [], n = rec.moves.length;
    for (var i = 0; i <= n; i++) {
      fens.push(g.fen()); turns.push(g.turn); phases.push(g.phase());
      if (i < n) { var mv = g.moveFromUci(rec.moves[i].uci); if (!mv) throw new Error('Lance inválido no histórico: ' + rec.moves[i].uci); g.make(mv); }
    }
    var whiteCps = rec.evals.map(function (e, i) { var c = cpOf(e.s); return turns[i] === 'w' ? c : -c; });
    var uc = rec.userColor, opp = uc === 'w' ? 'b' : 'w';
    var items = [], movedFrom = {}, castled = false, castledSide = null, firstMoveNo = null;
    for (i = 0; i < n; i++) {
      var mover = turns[i];
      var mvRec = rec.moves[i];
      if (mover !== uc) continue;
      var P = new C.Game(fens[i]), legal = P.moves(), m = P.moveFromUci(mvRec.uci);
      var evB = rec.evals[i], evA = rec.evals[i + 1];
      var cpB = cpOf(evB.s), cpA = -cpOf(evA.s), V = evB.v || null;
      var inL = (evB.L || []).filter(function (l) { return l.u === mvRec.uci; })[0];
      if (V) { cpB = cpOf(V.b.s); cpA = cpOf(V.p.s); }            // lance jogado e melhor lance avaliados na mesma busca
      else if (inL) cpA = cpOf(inL.s);                             // o lance jogado estava entre as linhas principais da mesma busca
      var isBest = evB.b === mvRec.uci || (V && cpA >= cpB);
      if (V && cpA > cpB) cpB = cpA;
      var bestU = V && !isBest ? V.b.u : evB.b, bestPv = V && !isBest ? V.b.pv : evB.pv;
      var verified = !!V || isBest || !!inL, prov = evB.e !== 's' || (!V && (evB.d || 0) < 12);
      var wpB = winPct(cpB), wpA = winPct(cpA);
      var drop = isBest ? 0 : Math.max(0, wpB - wpA);
      var cpLoss = isBest ? 0 : Math.max(0, clamp(cpB, -1000, 1000) - clamp(cpA, -1000, 1000));
      var moveNo = Math.floor(i / 2) + (C.START && rec.startFen.split(' ')[1] === 'b' ? 1 : 1);
      moveNo = P.full;
      if (firstMoveNo === null) firstMoveNo = moveNo;
      var tags = [], good = [], bad = [];

      // -------- fatos ANTES do lance --------
      var threatBefore = hangingFor(P, uc);         // minhas peças em perigo
      var chanceBefore = hangingFor(P, opp);         // peças adversárias que posso ganhar
      var mateAvail = evB.s && evB.s.mate > 0;
      var inCheck = P.inCheck();
      var bestMove = bestU ? P.moveFromUci(bestU) : null;
      var bestSan = bestMove ? P.san(bestMove, legal) : null;
      var pvSan = [];
      if (bestPv && bestPv.length) {
        var tg = new C.Game(fens[i]);
        for (var k = 0; k < Math.min(bestPv.length, 8); k++) { var pm = tg.moveFromUci(bestPv[k]); if (!pm) break; pvSan.push(tg.san(pm)); tg.make(pm); }
      }
      var structB = pawnStruct(P, uc), centerB = centerControl(P, uc);
      var sharp = inCheck || !!threatBefore || !!chanceBefore || mateAvail || !!m.captured;

      // -------- depois do lance --------
      P.make(m);
      var A = P;
      var threatAfter = hangingFor(A, uc);
      var mateAgainst = evA.s && evA.s.mate > 0; // adversário (a jogar) tem mate
      var givesCheck = A.inCheck();
      var structA = pawnStruct(A, uc), centerA = centerControl(A, uc);
      var mateNow = evA.s && evA.s.mate === 0;
      // sacrifício: peça movida pode ser capturada com ganho para o adversário
      var sacrifice = false;
      var movedVal = C.VAL[(m.promotion || m.piece).toLowerCase()];
      if (movedVal >= 300 && !mateNow) {
        var seeTo = A.attackers(m.to, opp).length ? A.see(m.to, opp) : 0;
        var took = m.captured ? C.VAL[m.captured.toLowerCase()] : 0;
        if (seeTo - took >= 200) sacrifice = true;
      }
      P.undo();

      // -------- classificação --------
      var cls;
      if (legal.length === 1) cls = 'Única jogada possível';
      // limites em pontos de probabilidade de vitória (os mesmos usados pelo Chess.com): 2 / 5 / 10 / 20
      else if (isBest || drop < 0.5) cls = (sacrifice && isBest && wpA >= 50 && wpB < 92 && !prov) ? 'Brilhante' : 'Melhor jogada';
      else if (drop <= 2) cls = 'Excelente';
      else if (drop <= 5) cls = 'Boa';
      else if (drop <= 10) cls = 'Imprecisão';
      else if (drop <= 20) cls = 'Erro';
      else cls = 'Erro grave';
      var acc = legal.length === 1 ? 100 : accOf(drop);

      // -------- etiquetas pedagógicas --------
      var significant = drop >= 10;
      if (mateNow) good.push('Xeque-mate! O lance encerrou a partida.');
      if (mateAvail && !(evA.s && evA.s.mate < 0) && !mateNow) { tags.push('mate_perdido'); bad.push('Havia um xeque-mate forçado (' + (evB.s.mate === 1 ? 'mate em 1' : 'mate em ' + evB.s.mate) + ') e ele não foi executado.'); }
      if (mateAgainst && !(evB.s && evB.s.mate < 0)) { tags.push('mate_permitido'); bad.push('O lance permite ao adversário uma sequência de mate (mate em ' + evA.s.mate + ').'); }
      if (threatAfter && threatAfter.gain >= 100 && significant) {
        if (threatBefore && threatBefore.sq === threatAfter.sq && m.from !== threatBefore.sq) {
          tags.push('ameaca_ignorada');
          bad.push(cap(oNome(threatAfter.piece)) + ' em ' + sqn(threatAfter.sq) + ' já estava ameaçad' + ART[threatAfter.piece.toLowerCase()] + ' e continuou sem defesa suficiente.');
        } else {
          tags.push('peca_pendurada');
          bad.push('Depois do lance, ' + oNome(threatAfter.piece) + ' em ' + sqn(threatAfter.sq) + ' pode ser capturad' + ART[threatAfter.piece.toLowerCase()] + ' com ganho de material (≈' + (threatAfter.gain / 100).toFixed(0) + ' ponto' + (threatAfter.gain >= 200 ? 's' : '') + ').');
        }
      }
      if (chanceBefore && chanceBefore.gain >= 100 && significant && bestMove && bestMove.captured && !tags.includes('mate_perdido')) {
        if (!(m.captured && m.to === chanceBefore.sq)) { tags.push('tatica_perdida'); bad.push(cap(oNome(chanceBefore.piece)) + ' adversári' + ART[chanceBefore.piece.toLowerCase()] + ' em ' + sqn(chanceBefore.sq) + ' estava mal defendid' + ART[chanceBefore.piece.toLowerCase()] + ' e podia ser ganh' + ART[chanceBefore.piece.toLowerCase()] + '.'); }
      } else if (significant && bestMove && (bestMove.captured || /\+/.test(bestSan)) && !tags.length) {
        tags.push('tatica_perdida'); bad.push('Havia um lance forçante (' + sanPT(bestSan) + ') muito mais forte.');
      }
      if (m.captured && !significant) good.push('Captura correta d' + ART[m.captured.toLowerCase()] + ' ' + nome(m.captured) + '.');
      if (threatBefore && threatBefore.gain >= 100 && !threatAfter && !significant) good.push('Você percebeu a ameaça contra ' + oNome(threatBefore.piece) + ' em ' + sqn(threatBefore.sq) + ' e resolveu o problema.');
      if (m.flags === 'k' || m.flags === 'q') { castled = true; castledSide = m.flags; good.push('Roque: o rei vai para um lugar seguro e a torre entra em jogo.'); }
      if (givesCheck && !mateNow && !significant) good.push('Xeque que força a resposta do adversário.');
      if (sacrifice && (cls === 'Brilhante' || cls === 'Excelente')) good.push('Sacrifício de material justificado pela posição resultante.');
      if (sacrifice && significant) { tags.push('troca_desfavoravel'); }

      // abertura
      var t = m.piece.toLowerCase();
      if (moveNo <= 10) {
        var undeveloped = minorsHome(new C.Game(fens[i]), uc).length;
        var forced = inCheck || (threatBefore && threatBefore.sq === m.from) || drop < 3;
        if (t === 'q' && moveNo <= 6 && !m.captured && undeveloped >= 3 && !forced) { tags.push('dama_cedo'); bad.push('A dama saiu cedo, com ' + undeveloped + ' peças menores ainda na casa inicial.'); }
        if (t !== 'p' && t !== 'k' && movedFrom[m.from] && undeveloped >= 2 && !m.captured && !forced) { tags.push('mesma_peca'); bad.push('A mesma peça foi movida de novo na abertura, sem necessidade, em vez de desenvolver outra.'); }
        var hadRights = uc === 'w' ? /[KQ]/.test(fens[i].split(' ')[2]) : /[kq]/.test(fens[i].split(' ')[2]);
        if (t === 'k' && m.flags !== 'k' && m.flags !== 'q' && !castled && !inCheck && hadRights && drop >= 2) { tags.push('rei_sem_roque'); bad.push('O rei se moveu sem rocar e perdeu o direito ao roque.'); }
        else if (t === 'k' && inCheck && hadRights && !castled) good.push('Lance de rei forçado pelo xeque (o direito ao roque se perde, mas não havia escolha melhor de bloqueio).');
        if (t === 'n' && ((m.to & 7) === 0 || (m.to & 7) === 7) && !m.captured) { tags.push('cavalo_borda'); bad.push('Cavalo desenvolvido para a borda, onde controla poucas casas.'); }
        if (t === 'p' && moveNo <= 6 && [0, 1, 6, 7].indexOf(m.from & 7) >= 0 && !m.captured && drop >= 3) { tags.push('peao_flanco'); bad.push('Lance de peão no flanco que não ajuda o desenvolvimento nem o centro.'); }
        if (t === 'n' || t === 'b') {
          var homeSq = uc === 'w' ? [57, 62, 58, 61] : [1, 6, 2, 5];
          if (homeSq.indexOf(m.from) >= 0 && !tags.includes('cavalo_borda')) good.push('Desenvolve uma peça menor.');
        }
        if (t === 'p' && [3, 4].indexOf(m.from & 7) >= 0 && moveNo <= 4) good.push('Ocupa ou disputa o centro com um peão central.');
      }
      if (centerA - centerB >= 1 && moveNo <= 15 && !significant) tags.push('centro_bom'), good.push('Aumenta o controle das casas centrais.');
      // estrutura
      if (structA.doubled > structB.doubled && drop >= 3) { tags.push('peao_dobrado'); bad.push('Cria peões dobrados.'); }
      if (structA.isolated > structB.isolated && drop >= 3) { tags.push('peao_isolado'); bad.push('Cria um peão isolado.'); }
      // escudo do rei
      if (castled && t === 'p' && phases[i] > 0.45 && !m.captured) {
        var kf = castledSide === 'k' ? [5, 6, 7] : [0, 1, 2];
        if (kf.indexOf(m.from & 7) >= 0 && drop >= 4) { tags.push('escudo_rei'); bad.push('Avança um peão do escudo do rei e enfraquece a proteção.'); }
      }
      // final
      if (phases[i] < 0.3 && t === 'k') {
        var c0 = Math.abs(3.5 - (m.from >> 3)) + Math.abs(3.5 - (m.from & 7)), c1 = Math.abs(3.5 - (m.to >> 3)) + Math.abs(3.5 - (m.to & 7));
        if (c1 < c0 && !significant) good.push('Centraliza o rei no final.');
      }
      if (phases[i] < 0.3 && significant && !tags.length) tags.push('final_rei');
      if (significant && !tags.length) tags.push(sharp ? 'calculo' : 'plano');
      movedFrom[m.to] = true;

      // -------- textos --------
      var ameaca = [];
      if (inCheck) ameaca.push('Você estava em xeque: era obrigatório resolver o xeque.');
      if (mateAvail) ameaca.push('Oportunidade: havia mate forçado em ' + evB.s.mate + '.');
      if (threatBefore && threatBefore.gain >= 100) ameaca.push('Ameaça: ' + oNome(threatBefore.piece) + ' em ' + sqn(threatBefore.sq) + ' estava atacad' + ART[threatBefore.piece.toLowerCase()] + ' e podia ser perdid' + ART[threatBefore.piece.toLowerCase()] + '.');
      if (chanceBefore && chanceBefore.gain >= 100) ameaca.push('Oportunidade: ' + oNome(chanceBefore.piece) + ' adversári' + ART[chanceBefore.piece.toLowerCase()] + ' em ' + sqn(chanceBefore.sq) + ' estava vulnerável.');
      if (evB.s && evB.s.mate < 0) ameaca.push('Posição crítica: o adversário já tinha mate forçado.');
      if (!ameaca.length) ameaca.push(phases[i] < 0.3 ? 'Posição de final, sem táticas imediatas: o importante era a atividade do rei e os peões.' : (moveNo <= 10 ? 'Fase de abertura, sem ameaças táticas imediatas: o foco era desenvolver, disputar o centro e preparar o roque.' : 'Sem ameaças táticas imediatas: o foco era melhorar as peças e seguir um plano.'));

      var melhor;
      if (isBest || cls === 'Única jogada possível') melhor = cls === 'Única jogada possível' ? 'Era o único lance legal.' : 'Seu lance coincide com a primeira escolha do motor.';
      else if (bestSan && drop <= 2) melhor = 'Lance praticamente equivalente à primeira escolha do motor (' + sanPT(bestSan) + '); a diferença de avaliação é desprezível (' + fmtEvalMover(cpB) + ' contra ' + fmtEvalMover(cpA) + ').';
      else if (bestSan) {
        var why = [];
        if (bestSan.indexOf('#') >= 0) why.push('dá xeque-mate imediatamente');
        else if (evB.s && evB.s.mate > 0) why.push('leva a mate forçado em ' + evB.s.mate);
        else {
          if (bestMove.captured) {
            var Q = new C.Game(fens[i]); Q.make(bestMove);
            var back = Q.attackers(bestMove.to, opp).length ? Q.see(bestMove.to, opp) : 0;
            var net = C.VAL[bestMove.captured.toLowerCase()] - Math.max(0, back);
            why.push(net > 0 ? 'ganha material (captura ' + oNome(bestMove.captured) + ')' : 'troca peças de forma favorável');
          }
          if (bestMove.flags === 'k' || bestMove.flags === 'q') why.push('coloca o rei em segurança com o roque');
          if (/\+/.test(bestSan) && !bestMove.captured) why.push('é um xeque que tira a iniciativa do adversário');
          if (threatBefore && bestMove.from === threatBefore.sq) why.push('tira da ameaça ' + oNome(threatBefore.piece) + ' que estava atacad' + ART[threatBefore.piece.toLowerCase()]);
          if (threatAfter && !why.length) why.push('não deixa peças desprotegidas');
          if (!why.length) why.push(moveNo <= 10 ? 'melhora o desenvolvimento e a coordenação das peças' : 'mantém uma posição mais sólida e ativa');
        }
        melhor = 'Melhor era ' + sanPT(bestSan) + ': ' + why.join(', ') + '. Avaliação: ' + fmtEvalMover(cpB) + ' com o melhor lance, contra ' + fmtEvalMover(cpA) + ' após o seu.';
      } else melhor = '—';

      // -------- explicações intuitivas --------
      var why = [], refut = null, threatsB = threatsAgainst(fens[i]);
      var bestMotifs = bestU ? motifsOf(fens[i], bestU) : [];
      var playedMotifs = motifsOf(fens[i], mvRec.uci);
      var bestLine = bestPv && bestPv.length ? lineOutcome(fens[i], bestPv, uc, 8) : null;
      if (!isBest && bestSan && drop > 2) {
        var bm = bestMotifs.filter(function (x) { return x.k !== 'troca'; }).map(function (x) { return x.t; });
        var s1 = sanPT(bestSan) + (bm.length ? ' ' + joinPt(bm.slice(0, 3)) : '') + '.';
        why.push(s1);
        if (bestLine) {
          if (bestLine.mate === 'me') why.push('A sequência do motor (' + bestLine.sans.join(' ') + ') termina em xeque-mate.');
          else if (bestLine.gain >= 100) why.push('Seguindo a linha do motor (' + bestLine.sans.join(' ') + '), você termina com ' + pts(bestLine.gain) + ' de material a mais.');
          else if (!bm.length) {
            var bt = bestMove ? bestMove.piece.toLowerCase() : '', idea;
            if (inCheck) idea = 'sai do xeque da forma mais segura';
            else if (moveNo <= 12 && (bt === 'n' || bt === 'b') && (uc === 'w' ? bestMove.from >= 56 : bestMove.from <= 7)) idea = 'desenvolve uma peça nova para uma casa ativa';
            else if (bt === 'p' && moveNo <= 12 && [2, 3, 4].indexOf(bestMove.from & 7) >= 0) idea = 'disputa o centro com um peão';
            else if (bt === 'k' && phases[i] < 0.3) idea = 'ativa o rei, que no final é uma peça forte';
            else if (bt === 'r') idea = 'ativa a torre (colunas abertas e semiabertas)';
            else idea = 'melhora a posição sem dar contrajogo ao adversário';
            why.push('É um lance de melhoria: ' + idea + ' (linha do motor: ' + bestLine.sans.slice(0, 5).join(' ') + ').');
          }
        }
        if (threatsB.length && bestMotifs.some(function (x) { return x.k === 'defesa'; })) why.push('Ele também resolve a ameaça: ' + threatsB[0].t + '.');
      }
      var refU = V && V.p.pv && V.p.pv.length > 1 ? V.p.pv[1] : evA.b, refPv = V && V.p.pv && V.p.pv.length > 1 ? V.p.pv.slice(1) : (evA.pv || [evA.b]);
      if (refU && !mateNow && significant) {
        var A2 = new C.Game(fens[i + 1]), rm = A2.moveFromUci(refU);
        if (rm) {
          var rMot = motifsOf(fens[i + 1], refU).filter(function (x) { return x.k !== 'troca'; });
          var rLine = lineOutcome(fens[i + 1], refPv, uc, 8);
          var rs = 'Depois do seu lance, o adversário responde ' + sanPT(A2.san(rm)) + (rMot.length ? ', que ' + joinPt(rMot.slice(0, 2).map(function (x) { return x.t; })) : '') + '.';
          if (rLine.mate === 'opp') rs += ' A sequência termina em mate contra você.';
          else if (rLine.gain <= -100) rs += ' Na sequência (' + rLine.sans.join(' ') + '), você perde ' + pts(rLine.gain) + ' de material.';
          refut = { uci: refU, san: sanPT(A2.san(rm)), text: rs, pv: refPv.slice(0, 8), sans: rLine.sans, motifs: rMot, gain: rLine.gain, mate: rLine.mate };
        }
      }
      if (isBest && playedMotifs.length) good.unshift('Seu lance ' + joinPt(playedMotifs.filter(function (x) { return x.k !== 'troca'; }).slice(0, 3).map(function (x) { return x.t; })) + '.');
      var second = evB.b2 ? { uci: evB.b2, cp: cpOf(evB.s2) } : null;
      if (second && isBest && legal.length > 1 && cls !== 'Brilhante') {
        var gap = winPct(cpB) - winPct(second.cp);
        if (gap >= 25) { cls = 'Única jogada possível'; good.push('Era o único lance que mantinha a posição: a segunda melhor opção perdia cerca de ' + Math.round(gap) + ' pontos de probabilidade de vitória.'); }
      }
      var motifTag = (bestMotifs.concat(refut ? refut.motifs : [])).map(function (x) { return x.k; }).filter(function (k) { return CONCEPTS[k]; })[0];
      if (motifTag && significant && tags.indexOf(motifTag) < 0) tags.push(motifTag);

      var cKey = tags.filter(function (x) { return CONCEPTS[x]; })[0];
      if (!cKey) cKey = mateNow ? 'tatica_perdida' : (moveNo <= 10 ? 'desenvolvimento' : (phases[i] < 0.3 ? 'final_rei' : (sharp ? 'calculo' : 'plano')));
      if (tags.indexOf('centro_bom') >= 0 && !tags.filter(function (x) { return CONCEPTS[x]; }).length) cKey = 'centro';

      items.push({
        ply: i, moveNo: moveNo, uci: mvRec.uci, san: mvRec.san, sanPT: sanPT(mvRec.san), cls: cls, clsKey: CLASS_KEY[cls], nag: NAG[cls] || '',
        drop: r1(drop), acc: r1(acc), cpB: cpB, cpA: cpA, wpB: wpB, wpA: wpA, isBest: isBest, best: bestU, bestSan: bestSan ? sanPT(bestSan) : null,
        pv: bestPv || [], pvSan: pvSan.map(sanPT), depth: V ? V.d : evB.d, verified: verified, prov: prov, vDepth: V ? V.d : null, playedPv: V ? V.p.pv : null, tags: tags, good: good, bad: bad, ameaca: ameaca, melhor: melhor,
        concept: cKey, conceptT: CONCEPTS[cKey].t, conceptD: CONCEPTS[cKey].d, conceptComo: CONCEPTS[cKey].como,
        phase: phases[i] < 0.3 ? 'final' : (moveNo <= 10 ? 'abertura' : 'meio-jogo'), sharp: sharp, t: mvRec.t, hint: !!mvRec.hint,
        centerB: centerB, centerOpp: centerControl(new C.Game(fens[i]), opp), legalCount: legal.length,
        why: why, refut: refut, threats: threatsB, bestMotifs: bestMotifs, playedMotifs: playedMotifs, bestLine: bestLine,
        second: evB.b2 ? { uci: evB.b2, pv: evB.pv2 || [], cp: cpOf(evB.s2) } : null
      });
    }
    var summary = scoreCard(rec, items, fens, turns, whiteCps, phases);
    return { items: items, fens: fens, turns: turns, whiteCps: whiteCps, summary: summary };
  }
  // =====================================================================
  // ANÁLISE DE GRANDE MESTRE: os dois lados, momentos críticos, avaliação estratégica e prioridades de treino
  // =====================================================================
  var SIDE = { w: 'brancas', b: 'pretas' };
  // avaliação de cada lance da partida (dos dois jogadores), sempre do ponto de vista de quem jogou
  function plyData(rec, rep) {
    var out = [], n = rec.moves.length;
    for (var k = 0; k < n; k++) {
      var e0 = rec.evals[k] || {}, e1 = rec.evals[k + 1] || {}, V = e0.v, pu = rec.moves[k].uci;
      var inL = (e0.L || []).filter(function (l) { return l.u === pu; })[0];
      var cpBest = V ? cpOf(V.b.s) : cpOf(e0.s || { cp: 0 });
      var cpPl = V ? cpOf(V.p.s) : (pu === e0.b ? cpBest : (inL ? cpOf(inL.s) : -cpOf(e1.s || { cp: 0 })));
      var isBest = pu === e0.b || (V && cpPl >= cpBest); if (isBest) cpPl = Math.max(cpPl, cpBest), cpBest = Math.max(cpPl, cpBest);
      var bestU = V && !isBest ? V.b.u : e0.b, g = new C.Game(rep.fens[k]), bm = bestU ? g.moveFromUci(bestU) : null, pm = g.moveFromUci(pu);
      out.push({ ply: k, mover: rep.turns[k], moveNo: g.full, san: sanPT(rec.moves[k].san), uci: pu, cpBest: cpBest, cpPl: cpPl,
        drop: isBest ? 0 : Math.max(0, winPct(cpBest) - winPct(cpPl)), isBest: isBest, best: bestU, bestSan: bm ? sanPT(g.san(bm)) : null,
        bestPv: V && !isBest ? V.b.pv : (e0.pv || []), playedPv: V ? V.p.pv : [pu].concat(e1.pv || []), mateBest: (V ? V.b.s : e0.s || {}).mate,
        verified: !!V || isBest || !!inL, prov: e0.e !== 's' || (!V && (e0.d || 0) < 12), depth: V ? V.d : e0.d, capt: !!(pm && pm.captured) });
    }
    return out;
  }
  function clsOf(drop, best) { return best || drop < 0.5 ? 'Melhor jogada' : drop <= 2 ? 'Excelente' : drop <= 5 ? 'Boa' : drop <= 10 ? 'Imprecisão' : drop <= 20 ? 'Erro' : 'Erro grave'; }
  function moments(rec, rep) {
    var P = plyData(rec, rep), uc = rec.userColor, out = [], seen = {};
    var label = function (p) { return p.moveNo + (p.mover === 'w' ? '. ' : '... ') + p.san; };
    var add = function (m) {
      var same = out.filter(function (o) { return o.ply === m.ply; })[0];
      if (same) { if (same.type !== m.type && same.text.indexOf(m.text) < 0) same.text += ' ' + m.text; return; }  // um cartão por lance
      out.push(m);
    };
    // maior erro de cada jogador
    var big = {};
    ['w', 'b'].forEach(function (c) {
      var mine = P.filter(function (p) { return p.mover === c; }).sort(function (a, b) { return b.drop - a.drop; })[0];
      if (mine && mine.drop > 5) { big[c] = mine; add({ type: 'maior_erro', ply: mine.ply, color: c, p: mine, title: 'Maior erro das ' + SIDE[c] + (c === uc ? ' (você)' : ' (adversário)') + ': ' + label(mine), cls: clsOf(mine.drop), text: 'Perdeu ' + Math.round(mine.drop) + ' pontos de probabilidade de vitória. Melhor era ' + (mine.bestSan || '—') + '.' }); }
    });
    // mudanças de vantagem (probabilidade de vitória das brancas depois de cada lance)
    var wwp = P.map(function (p) { var cpW = p.mover === 'w' ? p.cpPl : -p.cpPl; return winPct(cpW); });
    var before = winPct(rec.evals[0] ? (rep.turns[0] === 'w' ? cpOf(rec.evals[0].s || { cp: 0 }) : -cpOf(rec.evals[0].s || { cp: 0 })) : 0);
    for (var k = 0; k < P.length; k++) {
      var a = k ? wwp[k - 1] : before, b = wwp[k];
      var zone = function (x) { return x >= 65 ? 'w' : (x <= 35 ? 'b' : '='); };
      if (zone(a) !== zone(b) && Math.abs(a - b) >= 15) {
        var z = zone(b);
        add({ type: 'virada', ply: k, color: P[k].mover, p: P[k], title: 'Lance ' + label(P[k]) + ': ' + (z === '=' ? 'a partida voltou ao equilíbrio' : 'a vantagem passou para as ' + SIDE[z]), cls: clsOf(P[k].drop, P[k].isBest), text: 'Probabilidade de vitória das brancas: ' + Math.round(a) + '% → ' + Math.round(b) + '%.' });
      }
    }
    // oportunidades perdidas (só com linha do motor; material medido ao longo da linha, não por impressão)
    P.forEach(function (p) {
      if (p.isBest || p.drop < 5) return;
      if (p.mateBest > 0) { add({ type: 'mate_perdido', ply: p.ply, color: p.mover, p: p, title: 'Mate perdido (' + SIDE[p.mover] + '): ' + label(p), cls: clsOf(p.drop), text: 'Havia mate forçado em ' + p.mateBest + ' começando com ' + p.bestSan + '.' }); return; }
      var gb = p.bestPv && p.bestPv.length ? lineOutcome(rep.fens[p.ply], p.bestPv, p.mover, 8) : null;
      var gp = p.playedPv && p.playedPv.length ? lineOutcome(rep.fens[p.ply], p.playedPv, p.mover, 8) : null;
      if (gb && gp && gb.gain >= 200 && gb.gain - gp.gain >= 200 && p.drop >= 10) add({ type: 'material_perdido', ply: p.ply, color: p.mover, p: p, title: 'Chance de ganhar material (' + SIDE[p.mover] + '): ' + label(p), cls: clsOf(p.drop), text: 'Com ' + p.bestSan + ', a linha do motor (' + gb.sans.slice(0, 6).join(' ') + ') termina com cerca de ' + Math.round((gb.gain - gp.gain) / 100) + ' pontos de material a mais do que após o lance jogado.' });
    });
    // decisões estratégicas suas que pioraram a posição (sem tática envolvida)
    var STRAT = ['dama_cedo', 'mesma_peca', 'peao_flanco', 'escudo_rei', 'rei_sem_roque', 'troca_desfavoravel', 'peao_dobrado', 'peao_isolado', 'cavalo_borda', 'plano', 'final_rei'];
    var TACT = ['peca_pendurada', 'ameaca_ignorada', 'tatica_perdida', 'mate_perdido', 'mate_permitido', 'garfo', 'cravada', 'espeto', 'descoberto', 'calculo'];
    rep.items.forEach(function (it) {
      if (it.drop < 5) return;
      var st = it.tags.filter(function (t) { return STRAT.indexOf(t) >= 0; }), tc = it.tags.filter(function (t) { return TACT.indexOf(t) >= 0; });
      if (st.length && !tc.length) add({ type: 'estrategica', ply: it.ply, color: uc, title: 'Decisão estratégica (lance ' + it.moveNo + (uc === 'w' ? '. ' : '... ') + it.sanPT + ')', cls: it.cls, text: (CONCEPTS[st[0]] || { t: st[0] }).t + ': ' + (it.bad[0] || CONCEPTS[st[0]].d) });
    });
    out.sort(function (x, y) { return x.ply - y.ply; });
    return { list: out, big: big, plies: P };
  }
  // avaliação estratégica da partida (fatos medidos no tabuleiro, comparando os dois lados)
  function strategy(rec, rep) {
    var uc = rec.userColor, op = uc === 'w' ? 'b' : 'w', F = rep.fens, n = F.length - 1, out = [];
    var G = function (i) { return new C.Game(F[Math.max(0, Math.min(n, i))]); };
    var plyOfMove = function (mv) { for (var i = 0; i <= n; i++) if (G(i).full > mv) return i; return n; };
    var p10 = plyOfMove(10), p15 = plyOfMove(15);
    var castleAt = function (side) { for (var i = 0; i < n; i++) { if (rep.turns[i] !== side) continue; var m = G(i).moveFromUci(rec.moves[i].uci); if (m && (m.flags === 'k' || m.flags === 'q')) return G(i).full; } return null; };
    // desenvolvimento
    var g10 = G(p10), dm = 4 - minorsHome(g10, uc).length, dop = 4 - minorsHome(g10, op).length;
    out.push({ t: 'Desenvolvimento das peças', ok: dm >= Math.min(4, dop) && dm >= 3, text: 'No 10º lance: você com ' + dm + ' de 4 peças menores desenvolvidas, o adversário com ' + dop + '.' });
    var cu = castleAt(uc), co = castleAt(op);
    out.push({ t: 'Segurança do rei', ok: !!cu && cu <= 12 && !(rep.summary.tagCount.mate_permitido) && !(rep.summary.tagCount.rei_sem_roque), text: (cu ? 'Você rocou no lance ' + cu + '.' : 'Você não rocou.') + (co ? ' O adversário rocou no lance ' + co + '.' : ' O adversário não rocou.') + (rep.summary.tagCount.escudo_rei ? ' Avanços no escudo de peões do rei: ' + rep.summary.tagCount.escudo_rei + '.' : '') + (rep.summary.tagCount.mate_permitido ? ' Lances que permitiram mate: ' + rep.summary.tagCount.mate_permitido + '.' : '') });
    // centro
    var cm = 0, cop = 0, cnt = 0; for (var i = 2; i <= Math.min(n, p15); i++) { var gi = G(i); cm += centerControl(gi, uc); cop += centerControl(gi, op); cnt++; }
    if (cnt) out.push({ t: 'Controle do centro', ok: cm >= cop * 0.9, text: 'Até o 15º lance, controle médio das casas centrais (peões e ataques em d4, e4, d5, e5): você ' + (cm / cnt).toFixed(1) + ' × adversário ' + (cop / cnt).toFixed(1) + '.' });
    // estrutura de peões
    var ge = G(n), su = pawnStruct(ge, uc), so = pawnStruct(ge, op);
    out.push({ t: 'Estrutura de peões', ok: su.doubled + su.isolated <= so.doubled + so.isolated, text: 'No fim da partida: você com ' + su.doubled + ' peão(ões) dobrado(s) e ' + su.isolated + ' isolado(s); o adversário com ' + so.doubled + ' e ' + so.isolated + '.' });
    // peças mal posicionadas (cavalos na borda e peças nunca desenvolvidas no 15º lance)
    var g15 = G(p15), rim = [], home = minorsHome(g15, uc);
    for (var s = 0; s < 64; s++) { var pc = g15.b[s]; if (pc === (uc === 'w' ? 'N' : 'n') && ((s & 7) === 0 || (s & 7) === 7)) rim.push(C.sqName(s)); }
    out.push({ t: 'Peças mal posicionadas', ok: !rim.length && !home.length, text: (home.length ? 'No 15º lance, ainda na casa inicial: ' + home.join(', ') + '. ' : '') + (rim.length ? 'Cavalo na borda em ' + rim.join(', ') + '. ' : '') + (!rim.length && !home.length ? 'No 15º lance todas as peças menores estavam em jogo e nenhum cavalo na borda.' : '') });
    // casas fracas perto do rei (sem peão próprio que possa defendê-las)
    var holes = function (g, side) {
      var k = g.kings[side], P = side === 'w' ? 'P' : 'p', dir = side === 'w' ? -1 : 1, h = [];
      // casas 1 e 2 fileiras à frente do rei (3 colunas): fraca = sem peão próprio nela e sem peão próprio que ainda possa atacá-la
      [1, 2].forEach(function (dist) { [-1, 0, 1].forEach(function (df) {
        var f = (k & 7) + df, r = (k >> 3) + dir * dist; if (f < 0 || f > 7 || r < 0 || r > 7) return;
        if (g.b[r * 8 + f] === P) return;
        var def = false; [-1, 1].forEach(function (d2) { var ff = f + d2; if (ff < 0 || ff > 7) return; for (var rr = r - dir; rr >= 0 && rr < 8; rr -= dir) if (g.b[rr * 8 + ff] === P) def = true; });
        if (!def) h.push(C.sqName(r * 8 + f));
      }); });
      return h;
    };
    var pm = Math.min(n, plyOfMove(25)), gm = G(pm), hu = holes(gm, uc), ho = holes(gm, op);
    out.push({ t: 'Casas fracas', ok: hu.length <= ho.length, text: 'Por volta do 25º lance (ou no fim), casas na frente do seu rei que nenhum peão seu pode mais defender: ' + (hu.length ? hu.join(', ') : 'nenhuma') + '; no rei adversário: ' + (ho.length ? ho.join(', ') : 'nenhuma') + '.' });
    // colunas abertas e coordenação das torres
    var rooksOn = function (g, side) {
      var R = side === 'w' ? 'R' : 'r', P = side === 'w' ? 'P' : 'p', res = 0, total = 0;
      for (var s2 = 0; s2 < 64; s2++) if (g.b[s2] === R) { total++; var f = s2 & 7, own = false; for (var r = 0; r < 8; r++) if (g.b[r * 8 + f] === P) own = true; if (!own) res++; }
      return { on: res, total: total };
    };
    var ro = rooksOn(gm, uc), rp = rooksOn(gm, op);
    if (ro.total + rp.total) out.push({ t: 'Colunas abertas', ok: ro.on >= rp.on, text: 'Torres em colunas abertas ou semiabertas (por volta do 25º lance): você ' + ro.on + ' de ' + ro.total + ', adversário ' + rp.on + ' de ' + rp.total + '.' });
    var connAt = null;
    for (var j = 0; j <= Math.min(n, plyOfMove(20)) && connAt === null; j++) {
      var gj = G(j), back = uc === 'w' ? 7 : 0, rooks = [];
      for (var f2 = 0; f2 < 8; f2++) if (gj.b[back * 8 + f2] === (uc === 'w' ? 'R' : 'r')) rooks.push(f2);
      if (rooks.length === 2) { var clear = true; for (var ff = rooks[0] + 1; ff < rooks[1]; ff++) if (gj.b[back * 8 + ff]) clear = false; if (clear) connAt = gj.full; }
    }
    out.push({ t: 'Coordenação das peças', ok: connAt !== null && connAt <= 15, text: connAt !== null ? 'Suas torres ficaram conectadas no lance ' + connAt + ' (sinal de que a abertura foi concluída).' : 'Suas torres não chegaram a se conectar até o 20º lance: alguma peça continuou atrapalhando a primeira fileira.' });
    var tf = rep.summary.tagCount.troca_desfavoravel || 0;
    out.push({ t: 'Trocas de peças', ok: !tf, text: tf ? 'Trocas ou sacrifícios desfavoráveis: ' + tf + ' (material entregue sem compensação, segundo o motor).' : 'Nenhuma troca desfavorável encontrada pelo motor.' });
    var pl = rep.items.filter(function (it) { return it.drop >= 5 && it.tags.indexOf('plano') >= 0; });
    out.push({ t: 'Planejamento estratégico', ok: pl.length <= 1, text: pl.length ? 'Em ' + pl.length + ' posição(ões) calma(s) o lance escolhido piorou a posição sem motivo tático (lances ' + pl.map(function (x) { return x.moveNo; }).join(', ') + '): faltou um plano (melhorar a pior peça, ocupar colunas, atacar fraquezas).' : 'Nas posições calmas, os lances seguiram planos razoáveis segundo o motor.' });
    return out;
  }
  // as três prioridades de treino, tiradas apenas dos erros encontrados
  function priorities(rep, strat) {
    var agg = {};
    rep.items.forEach(function (it) {
      if (it.drop < 5 || it.prov && !it.verified) return;
      var key = it.tags.filter(function (t) { return CONCEPTS[t]; })[0] || it.concept;
      if (!key || !CONCEPTS[key]) return;
      var a = agg[key] || (agg[key] = { key: key, w: 0, moves: [] });
      a.w += it.drop; a.moves.push(it.moveNo + '. ' + it.sanPT + ' (' + it.cls.toLowerCase() + ')');
    });
    var list = Object.keys(agg).map(function (k) { return agg[k]; }).sort(function (a, b) { return b.w - a.w; }).slice(0, 3)
      .map(function (a) { return { key: a.key, t: CONCEPTS[a.key].t, why: CONCEPTS[a.key].d, como: CONCEPTS[a.key].como, moves: a.moves, weight: Math.round(a.w) }; });
    (strat || []).filter(function (s) { return s.ok === false; }).forEach(function (s) { if (list.length < 3) list.push({ key: null, t: s.t, why: s.text, como: '', moves: [], weight: 0, fromStrategy: true }); });
    return list;
  }
  // ---------- rating do aplicativo (0 a 1000) ----------
  // Medido só pelas SUAS jogadas: precisão média (fórmula do Lichess sobre o Stockfish) numa curva de 0 a 1000,
  // com desconto por erros graves além do primeiro. Não é Elo: é uma escala própria, comparável entre as suas partidas.
  var RATING_BANDS = [[0, 'Iniciante absoluto'], [200, 'Iniciante'], [400, 'Básico'], [600, 'Intermediário'], [750, 'Avançado'], [900, 'Muito forte']];
  function ratingOf(sum) {
    if (!sum || sum.acc == null || !sum.nMoves) return null;
    var base = 1000 * Math.pow(clamp((sum.acc - 30) / 67, 0, 1), 1.35);
    var graves = (sum.counts && sum.counts['Erro grave']) || 0;
    var pen = Math.min(150, Math.max(0, graves - 1) * 25);
    var short = sum.nMoves < 10 ? 0.85 : 1;    // partidas muito curtas pesam menos
    return Math.round(clamp((base - pen) * short, 0, 1000));
  }
  function ratingBand(r) { var b = RATING_BANDS[0][1]; RATING_BANDS.forEach(function (x) { if (r >= x[0]) b = x[1]; }); return b; }
  // média geral: últimas 10 partidas, as mais recentes pesam mais; tendência = média das 3 últimas × 3 anteriores
  function ratingAverage(games) {
    var rs = games.filter(function (g) { return g.summary; }).map(function (g) { return { r: ratingOf(g.summary), d: g.date }; }).filter(function (x) { return x.r != null; });
    if (!rs.length) return null;
    var last = rs.slice(-10), sw = 0, s = 0;
    last.forEach(function (x, i) { var w = 1 + i * 0.25; s += x.r * w; sw += w; });
    var avg = Math.round(s / sw), m = function (a) { return a.length ? a.reduce(function (t, x) { return t + x.r; }, 0) / a.length : null; };
    var a3 = m(rs.slice(-3)), p3 = m(rs.slice(-6, -3));
    return { avg: avg, band: ratingBand(avg), n: rs.length, used: last.length, trend: a3 != null && p3 != null ? Math.round(a3 - p3) : null, best: Math.max.apply(null, rs.map(function (x) { return x.r; })), series: rs };
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ---------- notas e diagnóstico ----------
  function scoreCard(rec, items, fens, turns, whiteCps, phases) {
    var uc = rec.userColor, opp = uc === 'w' ? 'b' : 'w';
    var counts = {}; CLASSES.forEach(function (c) { counts[c] = 0; });
    items.forEach(function (it) { counts[it.cls]++; });
    var tagCount = {}; items.forEach(function (it) { it.tags.forEach(function (t) { tagCount[t] = (tagCount[t] || 0) + 1; }); });
    var allAcc = mean(items.map(function (x) { return x.acc; }));
    var toS = function (a) { return a === null ? null : r1(clamp(a / 10, 0, 10)); };
    var cats = {}, why = {};

    var op = items.filter(function (x) { return x.phase === 'abertura'; });
    var openTags = ['dama_cedo', 'mesma_peca', 'rei_sem_roque', 'cavalo_borda', 'peao_flanco'];
    var opPen = op.reduce(function (s, x) { return s + x.tags.filter(function (t) { return openTags.indexOf(t) >= 0; }).length; }, 0);
    if (op.length >= 3) { cats.abertura = r1(clamp(toS(mean(op.map(function (x) { return x.acc; }))) - 0.5 * opPen, 0, 10)); why.abertura = 'Precisão média nos lances 1–10: ' + r1(mean(op.map(function (x) { return x.acc; }))) + '%; ' + opPen + ' violação(ões) de princípios de abertura.'; }
    else { cats.abertura = null; why.abertura = 'Poucos lances de abertura para avaliar.'; }

    // desenvolvimento
    var userPlies = items.length;
    if (userPlies >= 6) {
      var idx = Math.min(fens.length - 1, items[Math.min(items.length - 1, 9)].ply + 1);
      var g10 = new C.Game(fens[idx]);
      var dev = 4 - minorsHome(g10, uc).length;
      var castledBy12 = items.filter(function (x) { return x.moveNo <= 12 && /^O-O/.test(x.san); }).length > 0;
      var everCastled = items.some(function (x) { return /^O-O/.test(x.san); });
      var d = dev / 4 * 6 + (castledBy12 ? 3 : (everCastled ? 1.5 : 0)) + ((tagCount.mesma_peca || tagCount.dama_cedo) ? 0 : 1);
      cats.desenvolvimento = r1(clamp(d, 0, 10));
      why.desenvolvimento = dev + ' de 4 peças menores desenvolvidas até o 10º lance; ' + (castledBy12 ? 'roque feito até o 12º lance' : (everCastled ? 'roque feito tarde' : 'sem roque')) + '.';
    } else { cats.desenvolvimento = null; why.desenvolvimento = 'Partida curta demais.'; }

    // centro
    var cen = items.filter(function (x) { return x.moveNo <= 15; });
    if (cen.length >= 3) {
      var avgDiff = mean(cen.map(function (x) { return x.centerB - x.centerOpp; }));
      cats.centro = r1(clamp(5 + 1.5 * avgDiff, 0, 10));
      why.centro = 'Saldo médio de controle das casas centrais (d4, e4, d5, e5) nos primeiros 15 lances: ' + (avgDiff >= 0 ? '+' : '') + r1(avgDiff) + '.';
    } else { cats.centro = null; why.centro = 'Poucos lances para avaliar.'; }

    // tática
    var tactTags = ['peca_pendurada', 'tatica_perdida', 'mate_perdido', 'mate_permitido', 'ameaca_ignorada'];
    var tactErr = items.filter(function (x) { return x.tags.some(function (t) { return tactTags.indexOf(t) >= 0; }); });
    var graves = counts['Erro grave'], erros = counts['Erro'];
    var tv = 10 - 2.5 * graves - 1.5 * erros - 0.5 * tactErr.filter(function (x) { return x.cls === 'Imprecisão'; }).length;
    cats.tatica = r1(clamp(tv, 0, 10));
    why.tatica = graves + ' erro(s) grave(s), ' + erros + ' erro(s); ' + tactErr.length + ' lance(s) com falha tática (peça pendurada, ameaça ignorada ou oportunidade perdida).';

    // cálculo
    var sharpI = items.filter(function (x) { return x.sharp && x.cls !== 'Única jogada possível'; });
    if (sharpI.length >= 3) { var sa = mean(sharpI.map(function (x) { return x.acc; })); cats.calculo = toS(sa); why.calculo = 'Precisão de ' + r1(sa) + '% em ' + sharpI.length + ' posições com capturas, xeques ou ameaças.'; }
    else { cats.calculo = null; why.calculo = 'Poucas posições táticas para avaliar.'; }

    // estratégia
    var quiet = items.filter(function (x) { return !x.sharp && x.phase === 'meio-jogo'; });
    if (quiet.length < 3) quiet = items.filter(function (x) { return x.phase === 'meio-jogo'; });
    if (quiet.length >= 3) { var qa = mean(quiet.map(function (x) { return x.acc; })); cats.estrategia = toS(qa); why.estrategia = 'Precisão de ' + r1(qa) + '% em ' + quiet.length + ' lances de meio-jogo sem táticas imediatas.'; }
    else { cats.estrategia = null; why.estrategia = 'Pouco meio-jogo para avaliar.'; }

    // segurança do rei
    var kv = 10, kwhy = [];
    var castledEver = items.some(function (x) { return /^O-O/.test(x.san); });
    var reached12 = items.some(function (x) { return x.moveNo >= 12; });
    if (!castledEver && reached12) { var g12 = new C.Game(fens[items.filter(function (x) { return x.moveNo >= 12; })[0].ply]); if (g12.phase() > 0.5) { kv -= 3; kwhy.push('sem roque até o 12º lance com peças pesadas no tabuleiro (−3)'); } }
    if (tagCount.mate_permitido) { kv -= 2 * tagCount.mate_permitido; kwhy.push(tagCount.mate_permitido + ' lance(s) que permitiram mate (−2 cada)'); }
    if (tagCount.escudo_rei) { kv -= Math.min(3, tagCount.escudo_rei); kwhy.push('enfraquecimento do escudo de peões (−' + Math.min(3, tagCount.escudo_rei) + ')'); }
    if (tagCount.rei_sem_roque) { kv -= 2; kwhy.push('rei movido sem roque na abertura (−2)'); }
    cats.rei = r1(clamp(kv, 0, 10)); why.rei = kwhy.length ? kwhy.join('; ') + '.' : 'Nenhum problema relevante de segurança do rei detectado.';

    // estrutura de peões
    var pv = 10 - 1.5 * (tagCount.peao_dobrado || 0) - 1 * (tagCount.peao_isolado || 0);
    var gEnd = new C.Game(fens[fens.length - 1]), stEnd = pawnStruct(gEnd, uc);
    pv -= 0.5 * Math.max(0, stEnd.doubled + stEnd.isolated - pawnStruct(gEnd, opp).doubled - pawnStruct(gEnd, opp).isolated);
    cats.peoes = r1(clamp(pv, 0, 10));
    why.peoes = (tagCount.peao_dobrado || 0) + ' lance(s) criando peões dobrados e ' + (tagCount.peao_isolado || 0) + ' criando peões isolados por escolha; ao final: ' + stEnd.doubled + ' peão(ões) dobrado(s) e ' + stEnd.isolated + ' isolado(s).';

    // tempo
    var timed = items.filter(function (x) { return typeof x.t === 'number'; });
    if (timed.length >= 3) {
      var tv2 = 10, tw = [];
      var fast = items.filter(function (x) { return (x.cls === 'Erro' || x.cls === 'Erro grave') && x.t < 5000; }).length;
      if (fast) { tv2 -= 1.5 * fast; tw.push(fast + ' erro(s) cometido(s) em menos de 5 s'); }
      if (rec.reason === 'timeout' && rec.result !== (uc === 'w' ? '1-0' : '0-1')) { tv2 -= 5; tw.push('perdeu por tempo'); }
      if (rec.clock && rec.clock.enabled && rec.clock.left && rec.clock.left[uc] < rec.clock.base * 0.05 && rec.reason !== 'timeout') { tv2 -= 1.5; tw.push('terminou com menos de 5% do tempo'); }
      var avgT = mean(timed.map(function (x) { return x.t; })) / 1000;
      cats.tempo = r1(clamp(tv2, 0, 10));
      why.tempo = 'Tempo médio por lance: ' + r1(avgT) + ' s' + (rec.clock && rec.clock.enabled ? '' : ' (sem relógio, avaliado pelo tempo de reflexão)') + (tw.length ? '; ' + tw.join('; ') : '') + '.';
    } else { cats.tempo = null; why.tempo = 'Sem registro de tempo (partida importada).'; }

    // finais
    var eg = items.filter(function (x) { return x.phase === 'final'; });
    if (eg.length >= 3) { var ea = mean(eg.map(function (x) { return x.acc; })); cats.finais = toS(ea); why.finais = 'Precisão de ' + r1(ea) + '% em ' + eg.length + ' lances de final.'; }
    else { cats.finais = null; why.finais = 'A partida não chegou a um final (ou teve poucos lances nessa fase).'; }

    var avail = Object.keys(cats).filter(function (k) { return cats[k] !== null; }).map(function (k) { return cats[k]; });
    var overall = r1(0.5 * mean(avail) + 0.5 * toS(allAcc || 0));

    // momento decisivo: maior variação de probabilidade de vitória
    var wp = whiteCps.map(winPct), swing = null;
    for (var i = 0; i < wp.length - 1; i++) { var dd = Math.abs(wp[i + 1] - wp[i]); if (!swing || dd > swing.d) swing = { ply: i, d: dd }; }
    var level = levelOf(allAcc || 0, graves, items.length);

    return { counts: counts, tagCount: tagCount, acc: r1(allAcc || 0), cats: cats, why: why, overall: overall, swing: swing, level: level, nMoves: items.length };
  }

  function levelOf(acc, graves, n) {
    var rate = n ? graves / n * 20 : 0, lv;
    if (acc < 55 || rate >= 4) lv = 'Iniciante';
    else if (acc < 68 || rate >= 2.5) lv = 'Iniciante avançado';
    else if (acc < 80 || rate >= 1.2) lv = 'Intermediário';
    else if (acc < 88) lv = 'Intermediário avançado';
    else lv = 'Avançado';
    return { label: lv, rate: r1(rate) };
  }

  var CAT_LABEL = { abertura: 'Abertura', desenvolvimento: 'Desenvolvimento', centro: 'Controle do centro', tatica: 'Visão tática', calculo: 'Cálculo de variantes', estrategia: 'Estratégia', rei: 'Segurança do rei', peoes: 'Estrutura de peões', tempo: 'Administração de tempo', finais: 'Técnica de finais' };

  // ---------- plano de estudos ----------
  var LINKS = {
    hangingPiece: ['Peças penduradas (Lichess)', 'https://lichess.org/training/hangingPiece'],
    fork: ['Garfo (Lichess)', 'https://lichess.org/training/fork'],
    pin: ['Cravada (Lichess)', 'https://lichess.org/training/pin'],
    skewer: ['Espeto (Lichess)', 'https://lichess.org/training/skewer'],
    discovered: ['Ataque descoberto (Lichess)', 'https://lichess.org/training/discoveredAttack'],
    mateIn1: ['Mate em 1 (Lichess)', 'https://lichess.org/training/mateIn1'],
    mateIn2: ['Mate em 2 (Lichess)', 'https://lichess.org/training/mateIn2'],
    backRank: ['Mate do corredor (Lichess)', 'https://lichess.org/training/backRankMate'],
    defensive: ['Lances defensivos (Lichess)', 'https://lichess.org/training/defensiveMove'],
    opening: ['Táticas de abertura (Lichess)', 'https://lichess.org/training/opening'],
    endgame: ['Finais (Lichess)', 'https://lichess.org/training/endgame'],
    pawnEndgame: ['Finais de peões (Lichess)', 'https://lichess.org/training/pawnEndgame'],
    rookEndgame: ['Finais de torre (Lichess)', 'https://lichess.org/training/rookEndgame'],
    practice: ['Prática guiada (Lichess)', 'https://lichess.org/practice'],
    coordinates: ['Treino de coordenadas (Lichess)', 'https://lichess.org/training/coordinate'],
    advantage: ['Converter vantagem (Lichess)', 'https://lichess.org/training/advantage'],
    long: ['Combinações longas (Lichess)', 'https://lichess.org/training/long']
  };
  var CAT_PLAN = {
    tatica: { tema: 'Visão tática e peças desprotegidas', ex: ['15 problemas por dia do tema "peças penduradas" e "garfo", sem limite de tempo, conferindo atacantes e defensores.', 'Antes de cada lance nas próximas partidas, aplique a checagem "xeques, capturas, ameaças" para os dois lados.'], links: ['hangingPiece', 'fork', 'pin', 'defensive'] },
    calculo: { tema: 'Cálculo de variantes', ex: ['3 problemas de mate em 2 ou combinações longas por dia, resolvidos SEM mover as peças; só confira depois de escrever a variante completa.', 'Exercício de visualização: monte uma posição, feche os olhos e diga onde cada peça estará depois de 3 lances.'], links: ['mateIn2', 'long', 'coordinates'] },
    abertura: { tema: 'Princípios de abertura', ex: ['Jogue 5 partidas rápidas aplicando a regra: até o 10º lance, desenvolver cavalos e bispos, ocupar o centro e rocar, sem tirar a dama cedo.', 'Estude as ideias (não só os lances) da abertura recomendada abaixo.'], links: ['opening', 'practice'] },
    desenvolvimento: { tema: 'Desenvolvimento e roque', ex: ['Em cada partida, anote no 10º lance quantas peças menores você desenvolveu e se já rocou. Meta: 4 peças e roque feito.', 'Reveja partidas de mestres na sua abertura e observe a ordem de desenvolvimento.'], links: ['opening', 'practice'] },
    centro: { tema: 'Controle do centro', ex: ['Em 10 posições de abertura, conte quantos atacantes cada lado tem sobre d4, e4, d5 e e5 antes de escolher o lance.', 'Estude estruturas centrais básicas: centro aberto, fechado e o par de peões em e4/d4.'], links: ['practice'] },
    estrategia: { tema: 'Planejamento estratégico', ex: ['Em posições calmas, siga o método: (1) qual é minha pior peça? (2) para onde ela deve ir? (3) que fraqueza adversária posso atacar?', 'Analise 1 partida comentada por semana com foco nos planos de meio-jogo.'], links: ['advantage', 'practice'] },
    rei: { tema: 'Segurança do rei', ex: ['Treine mates do corredor e padrões de ataque ao rei rocado.', 'Regra prática: não mova os peões do roque sem motivo concreto; cheque os xeques do adversário antes de cada lance.'], links: ['backRank', 'mateIn1', 'defensive'] },
    peoes: { tema: 'Estrutura de peões', ex: ['Estude peões dobrados, isolados, atrasados e passados: quando são fraquezas e quando dão compensação.', 'Antes de trocar, visualize a estrutura resultante de cada recaptura.'], links: ['pawnEndgame', 'practice'] },
    tempo: { tema: 'Administração do tempo', ex: ['Jogue partidas com incremento (15+10) e use o tempo extra nos lances críticos: capturas, xeques e trocas.', 'Nunca jogue um lance em menos de 5 s quando houver capturas ou xeques disponíveis para qualquer lado.'], links: ['practice'] },
    finais: { tema: 'Técnica de finais', ex: ['Domine os finais básicos: rei e peão contra rei (oposição), torre e rei contra rei e a posição de Lucena/Philidor.', '10 problemas de finais por dia, jogando-os até o fim contra o motor.'], links: ['endgame', 'pawnEndgame', 'rookEndgame'] }
  };
  var TAG_PATTERNS = {
    peca_pendurada: 'Peças penduradas e contagem de atacantes/defensores', ameaca_ignorada: 'Identificar a ameaça do último lance adversário',
    tatica_perdida: 'Garfo, cravada, espeto e ataque descoberto', mate_perdido: 'Padrões de mate (corredor, dama e cavalo, mate do pastor)',
    mate_permitido: 'Defesa contra mate e fileira de trás', troca_desfavoravel: 'Valor relativo das peças e trocas',
    escudo_rei: 'Ataque ao rei rocado e escudo de peões', calculo: 'Sequências forçadas (xeques e capturas em cadeia)',
    garfo: 'Garfo (ataque duplo)', cravada: 'Cravada', espeto: 'Espeto', descoberto: 'Ataque descoberto', ameaca_mate: 'Ameaças de mate', captura: 'Capturas de peças mal defendidas'
  };
  function studyPlan(sum, userColor, items) {
    var catsSorted = Object.keys(sum.cats).filter(function (k) { return sum.cats[k] !== null; }).sort(function (a, b) { return sum.cats[a] - sum.cats[b]; });
    // a tática sobe na fila quando houve erros graves
    if (sum.counts['Erro grave'] >= 2 && catsSorted.indexOf('tatica') > 2) { catsSorted.splice(catsSorted.indexOf('tatica'), 1); catsSorted.unshift('tatica'); }
    var pri = catsSorted.slice(0, 3);
    var tags = Object.keys(sum.tagCount).sort(function (a, b) { return sum.tagCount[b] - sum.tagCount[a]; });
    var patterns = [];
    tags.forEach(function (t) { if (TAG_PATTERNS[t] && patterns.indexOf(TAG_PATTERNS[t]) < 0) patterns.push(TAG_PATTERNS[t]); });
    if (patterns.length < 3) ['Garfo, cravada, espeto e ataque descoberto', 'Peças penduradas e contagem de atacantes/defensores', 'Padrões de mate (corredor, dama e cavalo, mate do pastor)'].forEach(function (p) { if (patterns.length < 4 && patterns.indexOf(p) < 0) patterns.push(p); });
    var strategic = [];
    pri.forEach(function (k) { if (['estrategia', 'centro', 'peoes', 'rei', 'desenvolvimento', 'abertura'].indexOf(k) >= 0) strategic.push(CAT_PLAN[k].tema); });
    if (!strategic.length) strategic.push('Melhorar a pior peça', 'Colunas abertas para as torres');
    var first = items.length ? items[0].san : '';
    var openings = userColor === 'w'
      ? [{ id: 'italiana', n: 'Abertura Italiana (1.e4 e5 2.Cf3 Cc6 3.Bc4)', d: 'Desenvolvimento rápido, roque cedo e luta direta pelo centro; ótima para treinar princípios.' },
        { id: 'londres', n: 'Sistema Londres (1.d4, Bf4, e3, Cf3)', d: 'Esquema estável, com menos teoria para decorar; bom para focar em planos de meio-jogo.' }]
      : [{ id: 'classica-e5', n: 'Contra 1.e4: 1...e5 (Partida Aberta)', d: 'Disputa o centro de forma clássica e ensina desenvolvimento e jogo tático.' },
        { id: 'eslava', n: 'Contra 1.d4: Defesa Eslava (1...d5 2.c4 c6)', d: 'Estrutura sólida que sustenta d5 sem prender o bispo de c8; planos claros.' }];
    var plan = pri.map(function (k) {
      var p = CAT_PLAN[k];
      return { cat: k, label: CAT_LABEL[k], score: sum.cats[k], tema: p.tema, why: sum.why[k], ex: p.ex, links: p.links.map(function (l) { return { t: LINKS[l][0], u: LINKS[l][1] }; }) };
    });
    var routine = [
      { min: 10, t: 'Táticas temáticas: ' + (patterns[0] || 'peças penduradas') + ' (resolva com calma, conferindo a variante inteira).' },
      { min: 8, t: 'Cálculo/visualização: 2 a 3 problemas sem mover as peças, escrevendo a variante antes de conferir.' },
      { min: 7, t: plan[0] ? ('Tema prioritário: ' + plan[0].tema + ' (' + plan[0].ex[0].split('.')[0] + ').') : 'Revisão de abertura e finais básicos.' },
      { min: 5, t: 'Revisão: refaça um erro desta partida, explicando em voz alta por que o melhor lance funciona.' }
    ];
    return { priorities: plan, patterns: patterns.slice(0, 5), strategic: strategic, openings: openings, routine: routine, firstMove: first };
  }

  // ---------- diagnóstico ----------
  function diagnosis(rep, rec) {
    var items = rep.items, uc = rec.userColor;
    var errs = items.filter(function (x) { return x.drop >= 10; }).sort(function (a, b) { return b.drop - a.drop; });
    var top3 = errs.slice(0, 3);
    var worst = errs[0] || null;
    var missed = items.filter(function (x) { return x.tags.indexOf('tatica_perdida') >= 0 || x.tags.indexOf('mate_perdido') >= 0; });
    var ignored = items.filter(function (x) { return x.tags.indexOf('ameaca_ignorada') >= 0 || x.tags.indexOf('mate_permitido') >= 0 || x.tags.indexOf('peca_pendurada') >= 0; });
    var calc = items.filter(function (x) { return x.sharp && x.drop >= 10; });
    // peças mal desenvolvidas / mal posicionadas
    var devIssues = [];
    items.forEach(function (x) { if (x.tags.indexOf('cavalo_borda') >= 0) devIssues.push('Lance ' + x.moveNo + ' (' + x.sanPT + '): cavalo desenvolvido para a borda.'); if (x.tags.indexOf('dama_cedo') >= 0) devIssues.push('Lance ' + x.moveNo + ' (' + x.sanPT + '): dama desenvolvida antes das peças menores.'); if (x.tags.indexOf('mesma_peca') >= 0) devIssues.push('Lance ' + x.moveNo + ' (' + x.sanPT + '): a mesma peça movida várias vezes na abertura.'); });
    var misplaced = [];
    var at12 = items.filter(function (x) { return x.moveNo >= 12; })[0];
    if (at12) {
      var g = new C.Game(rep.fens[at12.ply]);
      minorsHome(g, uc).forEach(function (s) { misplaced.push('No 12º lance, a peça de ' + s + ' ainda não tinha saído da casa inicial.'); });
      for (var s = 0; s < 64; s++) { var p = g.b[s]; if (p && C.isWhite(p) === (uc === 'w') && p.toLowerCase() === 'n' && ((s & 7) === 0 || (s & 7) === 7)) misplaced.push('No 12º lance, havia um cavalo na borda (' + C.sqName(s) + ').'); }
    }
    var lastFen = new C.Game(rep.fens[rep.fens.length - 1]);
    if (items.length >= 15) {
      var never = [];
      var moved = {}; var gg = new C.Game(rec.startFen);
      rec.moves.forEach(function (m) { var mv = gg.moveFromUci(m.uci); moved[mv.from] = 1; gg.make(mv); });
      var homes = uc === 'w' ? { a1: 'R', b1: 'N', c1: 'B', d1: 'Q', f1: 'B', g1: 'N', h1: 'R' } : { a8: 'r', b8: 'n', c8: 'b', d8: 'q', f8: 'b', g8: 'n', h8: 'r' };
      Object.keys(homes).forEach(function (k) { var si = C.sqIndex(k); if (!moved[si] && lastFen.b[si] === homes[k]) never.push(k); });
      if (never.length) misplaced.push('Peças que nunca entraram no jogo: ' + never.map(function (k) { return NAMES[homes[k].toLowerCase()] + ' de ' + k; }).join(', ') + '.');
    }
    return { top3: top3, worst: worst, missed: missed, ignored: ignored, calc: calc, devIssues: devIssues, misplaced: misplaced };
  }

  return {
    analyze: analyze, studyPlan: studyPlan, motifsOf: motifsOf, threatsAgainst: threatsAgainst, lineOutcome: lineOutcome, diagnosis: diagnosis, sanPT: sanPT, cpOf: cpOf, winPct: winPct, fmtEval: fmtEval, fmtEvalMover: fmtEvalMover,
    CLASSES: CLASSES, CLASS_KEY: CLASS_KEY, ratingOf: ratingOf, ratingBand: ratingBand, ratingAverage: ratingAverage, moments: moments, strategy: strategy, priorities: priorities, plyData: plyData, CAT_LABEL: CAT_LABEL, CONCEPTS: CONCEPTS, NAG: NAG, TAG_PATTERNS: TAG_PATTERNS, hangingFor: hangingFor, mean: mean
  };
})(ChessCore);
if (typeof module !== 'undefined') module.exports = Coach;
