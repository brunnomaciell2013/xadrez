// Etapa 4E: ida e volta em massa. 1.000 partidas aleatórias (promoções, roques, en passant, mates, posições
// iniciais diferentes, relógio) são exportadas e lidas de volta: os lances têm de ser idênticos. Outras 300
// ganham comentários, anotações e variantes aninhadas sorteadas: a árvore inteira tem de voltar igual.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPgn, writeGame, writeRecord, importedRecord, type PgnMove } from '../../src/modules/pgn/index.ts';
import { newGame, Rules, START_FEN } from '../../src/modules/rules/index.ts';
import type { GameRecord } from '../../src/modules/storage/types.ts';

function rng(seed: number) { return () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }; }

/** Partida aleatória a partir de uma posição; devolve os lances (uci, san) e o resultado pelo tabuleiro. */
function randomGame(r: () => number, fen = START_FEN, max = 220) {
  const g = newGame(fen), moves: { uci: string; san: string }[] = [];
  let st = g.status(), ep = 0;
  while (!st && moves.length < max) {
    const legal = g.moves();
    // prefere capturas e promoções às vezes, para chegar a finais com promoção e en passant
    const special = legal.filter((m) => m.promotion || m.flags === 'e' || m.flags === 'k' || m.flags === 'q');
    const m = special.length && r() < 0.5 ? special[Math.floor(r() * special.length)] : legal[Math.floor(r() * legal.length)];
    moves.push({ uci: Rules.uci(m), san: g.san(m) });
    if (m.flags === 'e') ep++;
    g.make(m);
    st = g.status();
  }
  return { moves, status: st, fen: g.fen(), ep };
}

test('4E: 1.000 partidas aleatórias — exportar e ler de volta dá exatamente os mesmos lances, posição e resultado', () => {
  const r = rng(4242);
  const seen = { promo: 0, castle: 0, ep: 0, mate: 0, fromFen: 0, black: 0, clock: 0 };
  for (let i = 0; i < 1000; i++) {
    // 1 em cada 5 começa de uma posição do meio de outra partida (cabeçalhos SetUp/FEN)
    let fen = START_FEN;
    if (i % 5 === 4) { const pre = randomGame(r, START_FEN, 10 + Math.floor(r() * 40)); if (!pre.status) fen = pre.fen; }
    const { moves, status, ep } = randomGame(r, fen);
    if (!moves.length) continue;
    const result = status?.result ?? (['1-0', '0-1', '1/2-1/2', '*'] as const)[Math.floor(r() * 4)];
    const withClock = i % 3 === 0;
    const rec: GameRecord = {
      kind: 'game', id: 'jogo-' + i, date: 1_765_000_000_000 + i * 60_000, startFen: fen, userColor: i % 2 ? 'b' : 'w', level: 'casual',
      result, reason: status?.reason ?? (result === '*' ? undefined : 'resign'), timeControl: withClock ? '3+2' : null,
      moves: moves.map((m) => (withClock ? { ...m, clk: Math.floor(r() * 300_000) } : m))
    };
    const text = writeRecord(rec);
    const f = readPgn(text);
    assert.equal(f.games.length, 1, 'partida ' + i);
    const g = f.games[0];
    assert.equal(g.status, 'ok', `partida ${i}: ${g.error}`);
    assert.deepEqual(g.warnings, [], `partida ${i}`);
    assert.equal(g.startFen, fen, `partida ${i}: posição inicial`);
    assert.deepEqual(g.moves.map((m) => m.uci), moves.map((m) => m.uci), `partida ${i}: lances`);
    assert.deepEqual(g.moves.map((m) => m.san), moves.map((m) => m.san), `partida ${i}: notação`);
    assert.equal(g.result, result);
    assert.equal(g.tags.AppGameId, 'jogo-' + i);
    if (withClock) assert.deepEqual(importedRecord(g).moves.map((m) => m.clk), rec.moves.map((m) => Math.floor(m.clk! / 100) * 100), `partida ${i}: relógio`);
    for (const l of text.split('\n')) assert.ok(l.length <= 80 || l.startsWith('['), `partida ${i}: linha longa`);
    seen.promo += moves.filter((m) => m.san.includes('=')).length;
    seen.castle += moves.filter((m) => m.san.startsWith('O-O')).length;
    seen.ep += ep;
    if (status?.reason === 'checkmate') seen.mate++;
    if (fen !== START_FEN) seen.fromFen++;
    if (fen.split(' ')[1] === 'b') seen.black++;
    if (withClock) seen.clock++;
  }
  // a amostra cobre os casos difíceis
  assert.ok(seen.promo > 100 && seen.castle > 100 && seen.ep > 20 && seen.mate > 20 && seen.fromFen > 150 && seen.black > 50 && seen.clock > 300, JSON.stringify(seen));
});

/** Árvore aleatória: a partir de cada lance, às vezes uma variante (com variantes dentro), comentários e anotações. */
function randomTree(r: () => number, fen: string, depth: number, len: number): PgnMove[] {
  const g = newGame(fen), out: PgnMove[] = [];
  const words = ['bom', 'lance', 'ruim', 'ideia: atacar o rei', 'Defesa sólida.', 'çãõ acentos', '[%clk 0:01:02.3]', '[%eval 0.25]', 'parênteses ( ) e [colchetes]', '"aspas" e \\ barra'];
  for (let k = 0; k < len; k++) {
    const legal = g.moves();
    if (!legal.length || g.status()) break;
    const before = g.fen();
    const m = legal[Math.floor(r() * legal.length)];
    const node: PgnMove = { san: g.san(m), uci: Rules.uci(m), nags: [], before: [], comments: [], variations: [] };
    if (r() < 0.2) node.nags.push(1 + Math.floor(r() * 19));
    if (r() < 0.1) node.nags.push(1 + Math.floor(r() * 6));
    if (r() < 0.25) node.comments.push(words[Math.floor(r() * words.length)] + (r() < 0.3 ? ' ' + words[Math.floor(r() * words.length)] : ''));
    // comentário ANTES do lance: no PGN só é distinguível no 1º lance de uma variante (entre dois lances,
    // o texto é o mesmo de um comentário depois do lance anterior; o app mostra os dois no mesmo lugar)
    if (k === 0 && depth < 3 && r() < 0.3) node.before.push('antes da variante');
    if (depth > 0 && r() < 0.15) {
      const alt = legal.filter((x) => Rules.uci(x) !== node.uci);
      if (alt.length) {
        const vs = 1 + (r() < 0.3 ? 1 : 0);
        for (let v = 0; v < vs; v++) {
          const line = randomTree(r, before, depth - 1, 1 + Math.floor(r() * 6));
          if (line.length && line[0].uci !== node.uci) node.variations.push(line);
        }
      }
    }
    g.make(m);
    out.push(node);
  }
  return out;
}
const shape = (ms: PgnMove[]): unknown => ms.map((m) => ({ san: m.san, uci: m.uci, nags: m.nags, before: m.before, comments: m.comments, variations: m.variations.map(shape) }));

test('4E: 300 partidas com comentários, anotações e variantes aninhadas — a árvore inteira volta igual (e guardar não muda nada)', () => {
  const r = rng(777);
  let variations = 0, comments = 0, nags = 0;
  for (let i = 0; i < 300; i++) {
    const moves = randomTree(r, START_FEN, 3, 10 + Math.floor(r() * 60));
    if (!moves.length) continue;
    const headers: [string, string][] = [['Event', `Teste ${i}`], ['White', 'Ana "A"'], ['Black', 'B\\C'], ['Custom', 'valor qualquer']];
    const game = { headers, startFen: START_FEN, intro: i % 4 ? [] : ['Comentário da partida'], moves, result: '*' };
    const text = writeGame(game);
    const back = readPgn(text).games[0];
    assert.equal(back.status, 'ok', `partida ${i}: ${back.error}`);
    assert.deepEqual(back.warnings, [], `partida ${i}`);
    assert.deepEqual(back.intro, game.intro);
    assert.deepEqual(shape(back.moves), shape(moves), `partida ${i}: árvore`);
    assert.equal(back.tags.White, 'Ana "A"'); assert.equal(back.tags.Black, 'B\\C'); assert.equal(back.tags.Custom, 'valor qualquer');
    // guardar (registro) e exportar de novo: mesmo texto
    assert.equal(writeRecord(structuredClone(importedRecord(back))), text, `partida ${i}: guardar e exportar de novo`);
    const count = (ms: PgnMove[]): void => { for (const m of ms) { comments += m.comments.length; nags += m.nags.length; variations += m.variations.length; m.variations.forEach(count); } };
    count(moves);
  }
  assert.ok(variations > 300 && comments > 1000 && nags > 1000, JSON.stringify({ variations, comments, nags }));
});
