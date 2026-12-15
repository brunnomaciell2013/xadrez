// Testes das REGRAS do xadrez. Rodar: npm test
// Perft = contar todas as sequências de lances legais até certa profundidade e comparar com valores de referência
// publicados (Chess Programming Wiki). Qualquer erro de regra (roque, en passant, promoção, xeque) muda a contagem.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rules, newGame, type Game } from '../../src/modules/rules/index.ts';

function play(g: Game, sans: string[]) {
  for (const s of sans) {
    const m = g.moveFromSan(s);
    if (!m) throw new Error(`lance ilegal ${s} em ${g.fen()}`);
    g.make(m);
  }
}
const sans = (g: Game) => g.moves().map((m) => g.san(m));

function perft(g: Game, depth: number): number {
  if (depth === 0) return 1;
  const ms = g.moves();
  if (depth === 1) return ms.length;
  let n = 0;
  for (const m of ms) { g.make(m); n += perft(g, depth - 1); g.undo(); }
  return n;
}

const PERFT: [string, string, number[]][] = [
  ['inicial', Rules.START, [20, 400, 8902, 197281]],
  ['Kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['posição 3', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['posição 4', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['posição 5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
  ['posição 6', 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079, 89890]]
];
for (const [name, fen, expected] of PERFT) {
  test(`perft: ${name}`, () => {
    const g = newGame(fen);
    expected.forEach((n, i) => assert.equal(perft(g, i + 1), n, `profundidade ${i + 1}`));
    assert.equal(g.fen(), newGame(fen).fen(), 'desfazer todos os lances volta à posição original');
  });
}

test('roque dos dois lados e FEN depois do roque', () => {
  const g = newGame('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.ok(sans(g).includes('O-O') && sans(g).includes('O-O-O'));
  play(g, ['O-O-O']);
  assert.ok(g.fen().startsWith('r3k2r/8/8/8/8/8/8/2KR3R b kq'));
  play(g, ['O-O']);
  assert.ok(g.fen().startsWith('r4rk1/8/8/8/8/8/8/2KR3R w -'));
});

test('roque proibido: atravessando casa atacada, em xeque, ou depois de mover o rei', () => {
  assert.ok(!sans(newGame('r3k2r/8/8/8/8/8/5r2/R3K2R w KQkq - 0 1')).includes('O-O'));
  assert.ok(!sans(newGame('r3k2r/8/8/8/8/8/4r3/R3K2R w KQkq - 0 1')).some((s) => s.startsWith('O-O')));
  const g = newGame('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  play(g, ['Kd1', 'Kd8', 'Ke1', 'Ke8']);
  assert.ok(!sans(g).some((s) => s.startsWith('O-O')), 'direito de roque perdido');
});

test('en passant: só no lance imediatamente seguinte', () => {
  const g = newGame();
  play(g, ['e4', 'a6', 'e5', 'd5']);
  assert.equal(g.fen().split(' ')[3], 'd6');
  const ep = g.moveFromSan('exd6');
  assert.ok(ep);
  g.make(ep!);
  assert.ok(!g.b[Rules.sqIndex('d5')], 'peão capturado em passant sai do tabuleiro');
  g.undo();
  play(g, ['Nf3', 'h6']);
  assert.equal(g.moveFromSan('exd6'), null, 'en passant expirou');
});

test('promoção para dama, torre, bispo e cavalo', () => {
  const g = newGame('8/P7/8/8/8/8/8/k6K w - - 0 1');
  const s = sans(g);
  for (const p of ['a8=Q+', 'a8=R+', 'a8=B', 'a8=N']) assert.ok(s.includes(p), p);
  play(g, ['a8=N']);
  assert.equal(g.b[0], 'N');
});

test('xeque, xeque-mate e peça cravada', () => {
  let g = newGame();
  play(g, ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#']);
  assert.deepEqual(g.status(), { result: '1-0', reason: 'checkmate' });
  g = newGame('4k3/8/8/8/8/8/4r3/4K3 w - - 0 1');
  assert.ok(g.inCheck());
  // cavalo cravado pelo bispo não pode se mexer
  g = newGame('4k3/8/8/8/1b6/8/3N4/4K3 w - - 0 1');
  assert.ok(!g.moves().some((m) => m.from === Rules.sqIndex('d2')), 'peça cravada não se move');
});

test('lances ilegais são recusados', () => {
  const g = newGame();
  assert.equal(g.moveFromSan('e5'), null);
  assert.equal(g.moveFromSan('Ke2'), null);
  assert.equal(g.moveFromUci('e1e3'), null);
  const k = newGame('4k3/8/8/8/8/8/3q4/4K3 w - - 0 1');
  assert.ok(!sans(k).includes('Kd1'), 'rei não entra em casa atacada');
});

test('empates: afogamento, material insuficiente, tripla repetição, 50 lances', () => {
  assert.equal(newGame('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').status()?.reason, 'stalemate');
  assert.equal(newGame('8/8/8/4k3/8/8/2B5/4K3 w - - 0 1').status()?.reason, 'insufficient');
  assert.equal(newGame('8/8/8/4k3/8/8/2N5/4K3 w - - 0 1').status()?.reason, 'insufficient');
  assert.equal(newGame('8/8/8/4k3/8/8/2Q5/4K3 w - - 0 1').status(), null, 'dama ainda dá mate');
  const g = newGame();
  play(g, ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']);
  assert.equal(g.status()?.reason, 'threefold');
  assert.equal(newGame('8/8/8/4k3/8/8/3R4/4K3 w - - 100 80').status()?.reason, 'fifty');
});

test('PGN: lê cabeçalhos e lances', () => {
  const p = Rules.parsePgn('[White "Ana"]\n[Black "Bruno"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0');
  assert.equal(p.headers.White, 'Ana');
  assert.equal(p.moves.length, 6);
});
