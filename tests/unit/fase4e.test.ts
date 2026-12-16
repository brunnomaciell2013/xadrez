// Etapa 4E: PGN — leitura (várias partidas, comentários, variantes, anotações, arquivos danificados),
// escrita (cabeçalhos, [%clk], partidas importadas preservadas), identidade (sem duplicar) e bytes do arquivo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  readPgn, readPgnAsync, writeGame, writeRecord, writeRecords, formatClk, importedRecord, importedId, gameKey,
  indexTree, pathKey, displayComment, commentClock, decodePgnBytes, pgnFileName, fileNameFor, PGN_LIMITS, type PgnGame, type PgnMove
} from '../../src/modules/pgn/index.ts';
import { GameSession } from '../../src/modules/game/index.ts';
import { ChessClock, timeControlById } from '../../src/modules/clock/index.ts';
import { START_FEN, newGame } from '../../src/modules/rules/index.ts';
import type { GameRecord } from '../../src/modules/storage/types.ts';

const FIX = path.join(import.meta.dirname, '..', 'fixtures', 'pgn');
const fixture = (n: string) => fs.readFileSync(path.join(FIX, n), 'utf8');
const ucis = (g: PgnGame) => g.moves.map((m) => m.uci);
/** só o que interessa comparar numa árvore (sem referências) */
const shape = (ms: PgnMove[]): unknown => ms.map((m) => ({ san: m.san, uci: m.uci, nags: m.nags, before: m.before, comments: m.comments, variations: m.variations.map(shape) }));

// ---------------- várias partidas ----------------

test('4E: arquivo do Chess.com com 4 partidas — separadas, com cabeçalhos, resultados e [%clk]', () => {
  const f = readPgn(fixture('chesscom-varias.pgn'));
  assert.equal(f.games.length, 4);
  assert.equal(f.truncated, false);
  assert.deepEqual(f.games.map((g) => g.result), ['1-0', '0-1', '1/2-1/2', '*']);
  assert.deepEqual(f.games.map((g) => g.status), ['ok', 'ok', 'ok', 'ok']);
  assert.deepEqual(f.games.map((g) => g.moves.length), [7, 4, 10, 5]);
  const a = f.games[0];
  assert.equal(a.tags.White, 'Ana_Petrolina');
  assert.equal(a.tags.Link, 'https://www.chess.com/game/live/100000000001');
  assert.equal(a.headers.length, 21, 'todos os cabeçalhos, inclusive os próprios do Chess.com');
  assert.equal(a.moves[6].san, 'Qxf7#');
  assert.deepEqual(a.moves[0].comments, ['[%clk 0:03:01.9]']);
  assert.deepEqual(a.warnings, []);
  assert.equal(f.games[2].moves[8].san, 'O-O');
  assert.match(f.games[3].raw, /^\[Event "Live Chess"\][\s\S]*3\. Nc3 \*$/, 'texto original de cada partida separado');
});

test('4E: 2, 50 e 1.000 partidas no mesmo arquivo (com e sem linha em branco entre elas)', () => {
  const one = '[Event "X"]\n[Result "1-0"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0';
  for (const n of [2, 50, 1000]) {
    const juntas = Array.from({ length: n }, (_, i) => one.replace('"X"', `"P${i}"`)).join(n % 2 ? '\n\n' : '\n');
    const f = readPgn(juntas);
    assert.equal(f.games.length, n, `${n} partidas`);
    assert.ok(f.games.every((g) => g.status === 'ok' && g.moves.length === 7 && g.result === '1-0'));
    assert.equal(f.games.at(-1)!.tags.Event, `P${n - 1}`);
  }
  // sem cabeçalhos e sem linha em branco: o resultado separa as partidas
  const f = readPgn('1. e4 e5 1-0 1. d4 d5 0-1 1. c4 *');
  assert.deepEqual(f.games.map((g) => [ucis(g).join(' '), g.result]), [['e2e4 e7e5', '1-0'], ['d2d4 d7d5', '0-1'], ['c2c4', '*']]);
});

test('4E: limite de partidas por arquivo e leitura em blocos com progresso', async () => {
  const one = '[Event "X"]\n\n1. e4 *\n\n';
  const f = readPgn(one.repeat(30), { maxGames: 10 });
  assert.equal(f.games.length, 10); assert.equal(f.truncated, true);
  const seen: number[] = [];
  const g = await readPgnAsync(one.repeat(60), { chunk: 25, onProgress: (n) => seen.push(n) });
  assert.equal(g.games.length, 60); assert.deepEqual(seen, [25, 50, 60]);
  assert.equal(PGN_LIMITS.maxGames, 5000);
});

test('4E: desempenho — 1.000 partidas de 40 lances lidas em menos de 15 s', () => {
  const moves = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 11. c4 c6 12. cxb5 axb5 13. Nc3 Bb7 14. Bg5 b4 15. Nb1 h6 16. Bh4 c5 17. dxe5 Nxe4 18. Bxe7 Qxe7 19. exd6 Qf6 20. Nbd2 Nxd6';
  const text = Array.from({ length: 1000 }, (_, i) => `[Event "${i}"]\n[Result "*"]\n\n${moves} *\n`).join('\n');
  const t0 = performance.now();
  const f = readPgn(text);
  const ms = performance.now() - t0;
  assert.equal(f.games.length, 1000);
  assert.ok(f.games.every((g) => g.status === 'ok' && g.moves.length === 40));
  assert.ok(ms < 15_000, `levou ${Math.round(ms)} ms`);
});

// ---------------- comentários, variantes, anotações ----------------

test('4E: comentários, variantes aninhadas, NAGs, anotações !? e comentário de linha', () => {
  const g = readPgn(fixture('comentarios-variantes.pgn')).games[0];
  assert.equal(g.status, 'ok');
  assert.deepEqual(g.warnings, []);
  assert.equal(g.tags.White, 'Mestre, "o Professor"', 'aspas escapadas');
  assert.equal(g.tags.Black, 'Aluno \\ Iniciante', 'barra escapada');
  assert.deepEqual(g.intro, ['Abertura italiana com uma armadilha clássica.']);
  assert.deepEqual(ucis(g), ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'c6d4', 'f3e5', 'd8g5']);
  const [e4, , , , bc4, nd4, nxe5, qg5] = g.moves;
  assert.deepEqual(e4.nags, [1]);
  assert.deepEqual(e4.comments, ['O melhor lance segundo muitos.']);
  assert.equal(e4.variations.length, 1);
  const d4line = e4.variations[0];
  assert.deepEqual(d4line.map((m) => m.san), ['d4', 'd5', 'c4']);
  assert.deepEqual(d4line[2].nags, [5]);
  assert.deepEqual(d4line[1].variations[0].map((m) => m.san), ['Nf6', 'c4', 'e6'], 'variante dentro de variante');
  assert.deepEqual(d4line[1].variations[0][2].comments, ['Defesa Nimzo-Índia à vista.']);
  assert.deepEqual(bc4.comments, ['comentário de linha']);
  assert.deepEqual(nd4.nags, [6], '"?!" grudado no lance');
  const bc5 = nd4.variations[0];
  assert.deepEqual(bc5.map((m) => m.san), ['Bc5', 'c3', 'Nf6']);
  assert.deepEqual(bc5[1].variations[0].map((m) => m.san), ['O-O', 'Nf6'], '3 níveis');
  assert.deepEqual(nxe5.nags, [4]);
  assert.deepEqual(nxe5.variations[0].map((m) => m.san), ['Nxd4', 'exd4', 'O-O']);
  assert.deepEqual(qg5.nags, [19]);
  assert.deepEqual(qg5.comments, ['As pretas ganham.']);
  assert.equal(g.result, '0-1');
});

test('4E: comentário com colchete e parênteses dentro, comentário antes do lance, e.p., NAG solto', () => {
  const g = readPgn('1. e4 {texto com [colchete] e (parênteses)} ({antes} 1. d4) 1... d5 2. exd5 c5 3. dxc6 e.p. ! *').games[0];
  assert.equal(g.status, 'ok');
  assert.deepEqual(g.moves[0].comments, ['texto com [colchete] e (parênteses)']);
  assert.deepEqual(g.moves[0].variations[0][0].before, ['antes']);
  assert.deepEqual(g.moves[4].san, 'dxc6');
  assert.deepEqual(g.moves[4].nags, [1]);
});

test('4E: mapa do arquivo para a tela Analisar — comentários por posição e variantes abríveis', () => {
  const g = readPgn(fixture('comentarios-variantes.pgn')).games[0];
  const idx = indexTree(g);
  assert.deepEqual(idx.get(pathKey(0, []))!.comments, ['Abertura italiana com uma armadilha clássica.']);
  assert.deepEqual(idx.get(pathKey(0, []))!.alternatives.map((a) => [a.ply, a.prefix, a.ucis]), [[0, [], ['d2d4', 'd7d5', 'c2c4']]]);
  assert.deepEqual(idx.get(pathKey(1, []))!.comments, ['O melhor lance segundo muitos.']);
  // dentro da variante 1. d4: depois de 1. d4 há a alternativa 1... Nf6
  const alt = idx.get(pathKey(0, ['d2d4']))!.alternatives[0];
  assert.deepEqual([alt.ply, alt.prefix, alt.ucis], [0, ['d2d4'], ['g8f6', 'c2c4', 'e7e6']]);
  assert.deepEqual(idx.get(pathKey(0, ['d2d4', 'g8f6', 'c2c4', 'e7e6']))!.comments, ['Defesa Nimzo-Índia à vista.']);
  // alternativas a 3... Nd4 (ply 5) e a 4. c3 dentro dela
  assert.deepEqual(idx.get(pathKey(5, []))!.alternatives[0].ucis, ['f8c5', 'c2c3', 'g8f6']);
  assert.deepEqual(idx.get(pathKey(5, ['f8c5']))!.alternatives[0].ucis, ['e1g1', 'g8f6']);
  assert.equal(displayComment('[%clk 0:02:59.9] bom lance [%eval 0.3]'), 'bom lance');
  assert.equal(commentClock('[%clk 0:02:59.9]'), '02:59.9');
});

// ---------------- arquivos inválidos e partidas danificadas ----------------

test('4E: inválidos e parciais — cada partida com a sua situação e explicação, sem travar as outras', () => {
  const f = readPgn(fixture('invalidos.pgn'));
  const by = Object.fromEntries(f.games.map((g) => [g.tags.Event, g]));
  assert.equal(f.games.length, 9);
  const ilegal = by['Lance ilegal no meio'];
  assert.equal(ilegal.status, 'partial');
  assert.equal(ilegal.moves.length, 5, 'aberta até o lance anterior');
  assert.match(ilegal.error!, /"Ke6".*lance 3 das pretas/);
  assert.equal(by['Primeiro lance ilegal'].status, 'invalid');
  assert.match(by['Primeiro lance ilegal'].error!, /"e5".*lance 1 das brancas/);
  assert.equal(by['Sem lances'].status, 'invalid');
  assert.match(by['Sem lances'].error!, /não tem lances/);
  assert.equal(by['Posição impossível'].status, 'invalid');
  assert.match(by['Posição impossível'].error!, /FEN/);
  assert.equal(by['Chess960'].status, 'invalid');
  const v = by['Variante com lance ilegal'];
  assert.equal(v.status, 'ok', 'variante ruim não estraga a partida');
  assert.equal(v.moves.length, 7);
  assert.equal(v.moves[0].variations.length, 0, 'variante que começa com lance ilegal é descartada');
  assert.equal(v.warnings.length, 2);
  const r = by['Resultado contraditório'];
  assert.equal(r.result, '0-1', 'vale o declarado');
  assert.ok(r.warnings.some((w) => /cabeçalho diz 0-1/.test(w)));
  assert.ok(r.warnings.some((w) => /xeque-mate/.test(w)));
  const c = by['Comentário sem fechar'];
  assert.equal(c.moves.length, 1);
  assert.ok(c.warnings.some((w) => /não foi fechado/.test(w)));
  assert.equal(by['Depois do comentário quebrado'].status, 'ok', 'o comentário quebrado não engoliu a partida seguinte');
  assert.equal(by['Depois do comentário quebrado'].result, '1-0');
});

test('4E: textos que não são PGN e estruturas quebradas', () => {
  assert.equal(readPgn('').games.length, 0);
  assert.equal(readPgn('   \n\n  ').games.length, 0);
  const lixo = readPgn('Lista de compras: arroz, feijão, café');
  assert.equal(lixo.games.length, 1); assert.equal(lixo.games[0].status, 'invalid');
  const so = readPgn('[Event "Só cabeçalho"]\n[White "A"]');
  assert.equal(so.games[0].status, 'invalid');
  const paren = readPgn('1. e4 (1. d4 d5 e5 2. Nf3 *').games[0];
  assert.equal(paren.status, 'ok'); assert.ok(paren.warnings.some((w) => /não foi fechada/.test(w)));
  const sobra = readPgn('1. e4 ) e5 *').games[0];
  assert.deepEqual(ucis(sobra), ['e2e4', 'e7e5']); assert.ok(sobra.warnings.some((w) => /sobrando/.test(w)));
  const tag = readPgn('[Event "ok"]\n[White sem aspas]\n\n1. e4 *').games[0];
  assert.equal(tag.status, 'ok'); assert.ok(tag.warnings.some((w) => /Cabeçalho mal formado/.test(w)));
  const semFim = readPgn('[Event "A"]\n\n1. e4 e5 2. Nf3').games[0];
  assert.equal(semFim.result, '*'); assert.ok(semFim.warnings.some((w) => /não termina com um resultado/.test(w)));
  const nulo = readPgn('1. e4 -- 2. d4 *').games[0];
  assert.equal(nulo.status, 'partial');
});

test('4E: partidas incompletas e resultados diferentes (1-0, 0-1, ½-½, *, abandono e tempo)', () => {
  const r = (res: string, moves = '1. e4 e5 2. Nf3') => readPgn(`[Result "${res}"]\n\n${moves} ${res}`).games[0];
  for (const res of ['1-0', '0-1', '1/2-1/2', '*']) { const g = r(res); assert.equal(g.result, res); assert.equal(g.status, 'ok'); assert.deepEqual(g.warnings, []); }
  // abandono/tempo: o tabuleiro não mostra fim, o declarado vale sem aviso
  assert.deepEqual(r('0-1', '1. e4 e5 2. Qh5 Nc6 3. Bc4').warnings, []);
  // mate de verdade com o resultado certo: sem aviso
  assert.deepEqual(r('0-1', '1. f3 e5 2. g4 Qh4#').warnings, []);
  // sem cabeçalho Result: vale o fim dos lances
  assert.equal(readPgn('1. e4 e5 1/2-1/2').games[0].result, '1/2-1/2');
  // cabeçalho com resultado estranho: vale o fim dos lances
  assert.equal(readPgn('[Result "?"]\n\n1. e4 0-1').games[0].result, '0-1');
});

test('4E: partida a partir de uma posição (SetUp/FEN), inclusive com as pretas começando', () => {
  const fen = 'r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 3 20';
  const g = readPgn(`[SetUp "1"]\n[FEN "${fen}"]\n[Result "*"]\n\n20... O-O-O 21. O-O *`).games[0];
  assert.equal(g.status, 'ok');
  assert.equal(g.startFen, fen);
  assert.deepEqual(ucis(g), ['e8c8', 'e1g1']);
  const out = writeGame(g);
  assert.match(out, /\[SetUp "1"\]\n\[FEN "r3k2r\/8\/8\/8\/8\/8\/8\/R3K2R b KQkq - 3 20"\]/);
  assert.match(out, /20\.\.\. O-O-O 21\. O-O \*/);
  assert.deepEqual(ucis(readPgn(out).games[0]), ucis(g));
});

// ---------------- escrita ----------------

const rec = (o: Partial<GameRecord> = {}): GameRecord => ({ kind: 'game', id: 'jogo-1', date: new Date(2026, 11, 15, 14, 30).getTime(), startFen: START_FEN, moves: [], userColor: 'w', level: 'casual', result: '*', ...o });

test('4E: exportar partida do app — 7 cabeçalhos, "Você" e "Computador (nível X)", resultado, motivo e identificação', () => {
  const s = new GameSession();
  for (const u of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) s.makeUci(u);
  const r = { ...s.toRecord('jogo-abc', 'w', 'iniciante', new Date(2026, 11, 15, 9).getTime()), timeControl: null };
  const t = writeRecord(r);
  assert.equal(t, [
    '[Event "Partida contra o computador"]', '[Site "Professor de Xadrez 2.0"]', '[Date "2026.12.15"]', '[Round "-"]',
    '[White "Você"]', '[Black "Computador (nível Iniciante)"]', '[Result "0-1"]', '[TimeControl "-"]', '[Termination "normal"]', '[AppGameId "jogo-abc"]',
    '', '1. f3 e5 2. g4 Qh4# 0-1', ''
  ].join('\n'));
  const pretas = writeRecord(rec({ userColor: 'b', level: 'maximo', moves: [{ uci: 'e2e4', san: 'e4' }] }));
  assert.match(pretas, /\[White "Computador \(nível Máximo\)"\]\n\[Black "Você"\]/);
  assert.match(pretas, /\[Result "\*"\]/); assert.match(pretas, /\[Termination "unterminated"\]/);
  assert.match(writeRecord(rec({ result: '1-0', reason: 'timeout', moves: [{ uci: 'e2e4', san: 'e4' }] })), /\[Termination "time forfeit"\]/);
  assert.match(writeRecord(rec({ result: '1/2-1/2', reason: 'agreement', moves: [{ uci: 'e2e4', san: 'e4' }] })), /\[Result "1\/2-1\/2"\][\s\S]*1\. e4 1\/2-1\/2/);
});

test('4E: [%clk] com o relógio da 4B — 1º lance grátis, incremento em todos os lances, décimos', () => {
  let now = 1_000_000;
  const tc = timeControlById('3+2')!;
  const clock = new ChessClock(tc, 'w', () => now);
  const s = new GameSession();
  const plan: [string, number][] = [['e2e4', 5000], ['e7e5', 4000], ['g1f3', 1234], ['b8c6', 10_050], ['f1b5', 999]];
  for (const [u, wait] of plan) { now += wait; s.makeUci(u); assert.equal(clock.move().ok, true); }
  const after = clock.history.after;
  assert.deepEqual(after, [182_000, 182_000, 182_000 - 1234 + 2000, 182_000 - 10_050 + 2000, 182_000 - 1234 + 2000 - 999 + 2000]);
  const r: GameRecord = { ...s.toRecord('jogo-r', 'w', 'casual', now), timeControl: tc.id };
  r.moves = r.moves.map((m, i) => ({ ...m, clk: after[i] }));
  const t = writeRecord(r);
  assert.match(t, /\[TimeControl "180\+2"\]/);
  assert.match(t, /1\. e4 \{\[%clk 0:03:02\]\} 1\.\.\. e5 \{\[%clk 0:03:02\]\} 2\. Nf3 \{\[%clk 0:03:02\.7\]\}/);
  assert.match(t, /2\.\.\.\sNc6 \{\[%clk 0:02:53\.9\]\} 3\. Bb5 \{\[%clk 0:03:03\.7\]\} \*/);
  // ida e volta: o relógio de cada lance é recuperado ao importar
  const back = importedRecord(readPgn(t).games[0]);
  assert.deepEqual(back.moves.map((m) => m.clk), [182_000, 182_000, 182_700, 173_900, 183_700]);
  assert.equal(formatClk(9_999), '0:00:09.9');
  assert.equal(formatClk(3_725_000), '1:02:05');
  assert.equal(formatClk(-5), '0:00:00');
});

test('4E: partida antiga (sem relógio por lance) sai sem [%clk]; partida de posição sai com SetUp/FEN', () => {
  const t = writeRecord(rec({ timeControl: '5+0', moves: [{ uci: 'e2e4', san: 'e4' }, { uci: 'e7e5', san: 'e5' }] }));
  assert.doesNotMatch(t, /%clk/);
  assert.match(t, /\[TimeControl "300\+0"\]/);
  const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
  const t2 = writeRecord(rec({ startFen: fen, moves: [{ uci: 'e2e4', san: 'e4' }] }));
  assert.match(t2, /\[SetUp "1"\]\n\[FEN "4k3\/8\/8\/8\/8\/8\/4P3\/4K3 w - - 0 1"\]/);
  assert.equal(readPgn(t2).games[0].startFen, fen);
});

test('4E: linhas de até 80 caracteres e cabeçalhos com aspas e barras', () => {
  const g = readPgn(fixture('comentarios-variantes.pgn')).games[0];
  const t = writeGame(g);
  for (const l of t.split('\n')) assert.ok(l.length <= 80 || l.startsWith('['), `linha longa: ${l}`);
  assert.match(t, /\[White "Mestre, \\"o Professor\\""\]/);
  assert.match(t, /\[Black "Aluno \\\\ Iniciante"\]/);
});

test('4E: exportar todas — várias partidas num arquivo só, lidas de volta uma por uma', () => {
  const recs = [
    rec({ id: 'a', result: '1-0', reason: 'checkmate', moves: [{ uci: 'e2e4', san: 'e4' }] }),
    rec({ id: 'b', userColor: 'b', moves: [{ uci: 'd2d4', san: 'd4' }] }),
    importedRecord(readPgn(fixture('comentarios-variantes.pgn')).games[0])
  ];
  const f = readPgn(writeRecords(recs));
  assert.equal(f.games.length, 3);
  assert.deepEqual(f.games.map((g) => g.tags.AppGameId ?? g.tags.Event), ['a', 'b', 'Estudo comentado']);
  assert.equal(f.games[2].moves[0].variations.length, 1, 'a importada mantém as variantes');
});

// ---------------- partida importada: guardar e exportar de novo sem perder nada ----------------

test('4E: importada → guardada → exportada de novo: cabeçalhos, comentários, variantes e NAGs preservados', () => {
  for (const file of ['comentarios-variantes.pgn', 'chesscom-varias.pgn']) {
    for (const g of readPgn(fixture(file)).games) {
      const r = importedRecord(g, 1_700_000_000_000);
      assert.equal(r.source, 'pgn');
      assert.equal(r.pgn, g.raw, 'guarda o texto original');
      assert.deepEqual(r.headers, g.tags);
      assert.deepEqual(r.moves.map((m) => m.uci), ucis(g));
      // simula a gravação no banco (cópia estruturada) e a exportação
      const back = readPgn(writeRecord(structuredClone(r))).games[0];
      assert.deepEqual(back.headers, reorderLikeExport(g.headers), file + ' cabeçalhos');
      assert.deepEqual(back.intro, g.intro);
      assert.deepEqual(shape(back.moves), shape(g.moves), file + ' árvore completa');
      assert.equal(back.result, g.result);
      // exportar de novo a exportada dá o mesmo texto (nada se perde nem muda a cada volta)
      assert.equal(writeGame(readPgn(writeGame(back)).games[0]), writeGame(back));
    }
  }
});
/** a exportação põe os 7 obrigatórios primeiro e mantém os demais na ordem original */
function reorderLikeExport(h: [string, string][]): [string, string][] {
  const seven = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'];
  const m = new Map(h);
  return [...seven.map((k): [string, string] => [k, m.get(k) ?? ({ Date: '????.??.??', Result: '*' } as Record<string, string>)[k] ?? '?']), ...h.filter(([k]) => !seven.includes(k))];
}

// ---------------- identidade (sem duplicar) ----------------

test('4E: identidade — a mesma partida dá a mesma chave; partidas diferentes, chaves diferentes', () => {
  const f = readPgn(fixture('chesscom-varias.pgn'));
  const again = readPgn(fixture('chesscom-varias.pgn'));
  assert.deepEqual(f.games.map(importedId), again.games.map(importedId));
  assert.equal(new Set(f.games.map(importedId)).size, 4);
  assert.match(gameKey(f.games[0]), /^link:chess\.com\/game\/live\/100000000001$/);
  // mesma partida reescrita (outro espaçamento, sem os comentários de relógio, http/www): mesma chave pelo Link
  const variant = f.games[0].raw.replace(/\{\[%clk [^}]*\]\}/g, '').replace('https://www.chess.com', 'http://chess.com');
  assert.equal(importedId(readPgn(variant).games[0]), importedId(f.games[0]));
  // sem Link: lances + jogadores + data + resultado
  const a = readPgn('[White "A"]\n[Black "B"]\n[Date "2026.01.01"]\n\n1. e4 e5 1-0').games[0];
  const b = readPgn('[White "A"]\n[Black "B"]\n[Date "2026.01.01"]\n\n1. e4   e5   {comentário}  1-0').games[0];
  const c = readPgn('[White "A"]\n[Black "B"]\n[Date "2026.01.02"]\n\n1. e4 e5 1-0').games[0];
  assert.equal(importedId(a), importedId(b));
  assert.notEqual(importedId(a), importedId(c));
  // partida do app exportada e importada de volta: o cabeçalho AppGameId aponta a original
  const t = writeRecord(rec({ id: 'jogo-777', moves: [{ uci: 'e2e4', san: 'e4' }] }));
  assert.equal(readPgn(t).games[0].tags.AppGameId, 'jogo-777');
});

test('4E: data da partida importada vem do cabeçalho; sem data, vale a hora da importação', () => {
  assert.equal(importedRecord(readPgn('[Date "2026.03.05"]\n\n1. e4 *').games[0], 99).date, Date.UTC(2026, 2, 5, 12));
  assert.equal(importedRecord(readPgn('[Date "????.??.??"]\n\n1. e4 *').games[0], 99).date, 99);
});

// ---------------- bytes do arquivo ----------------

test('4E: arquivo em UTF-8 (com e sem BOM), formato antigo do Windows, UTF-16, vazio, binário e grande demais', () => {
  const pgn = '[White "João"]\n\n1. e4 *';
  const utf8 = new TextEncoder().encode(pgn);
  assert.deepEqual(decodePgnBytes(utf8), { ok: true, text: pgn, encoding: 'utf-8' });
  const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8]);
  assert.equal((decodePgnBytes(bom) as { text: string }).text, pgn);
  const bytes = (t: string) => [...t].map((c) => c.charCodeAt(0));
  const latin = new Uint8Array([...bytes('[White "Jo'), 0xe3, ...bytes('o"]\n\n1. e4 *')]);
  const dl = decodePgnBytes(latin);
  assert.ok(dl.ok && dl.text === pgn && dl.encoding === 'windows-1252');
  const u16 = new Uint8Array([0xff, 0xfe, ...[...pgn].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])]);
  assert.equal((decodePgnBytes(u16) as { text: string }).text, pgn);
  assert.deepEqual(decodePgnBytes(new Uint8Array()), { ok: false, error: 'O arquivo está vazio.' });
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  assert.equal(decodePgnBytes(png).ok, false);
  const big = new Uint8Array(PGN_LIMITS.maxBytes + 1).fill(32);
  const r = decodePgnBytes(big);
  assert.ok(!r.ok && /grande demais/.test(r.error));
  // o texto decodificado é lido normalmente (acentos preservados)
  assert.equal(readPgn((dl as { text: string }).text).games[0].tags.White, 'João');
});

test('4E: nomes de arquivo seguros', () => {
  assert.equal(pgnFileName('João × Maria / 2026'), 'Joao-Maria-2026.pgn');
  assert.equal(pgnFileName('***'), 'partida.pgn');
  assert.equal(fileNameFor({ tags: { White: 'Ana', Black: 'Bia', Date: '2026.12.01' } }), 'Ana-x-Bia-2026-12-01.pgn');
  assert.equal(fileNameFor({ tags: { White: '?', Black: '?' }, date: new Date(2026, 0, 2).getTime() }), 'partida-2026-01-02.pgn');
});

test('4E: o leitor novo não muda as regras — mesma conferência de lances do core (cada lance refeito)', () => {
  const g = readPgn(fixture('chesscom-varias.pgn')).games[2];
  const board = newGame();
  for (const m of g.moves) { const mv = board.moveFromUci(m.uci); assert.ok(mv); assert.equal(board.san(mv!), m.san); board.make(mv!); }
});
