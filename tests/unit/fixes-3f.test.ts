// Etapa 3F: um teste para cada problema da auditoria que dá para conferir sem navegador.
// (Os demais estão em tests/e2e/fase3f.spec.ts e tests/e2e/offline-reabrir.spec.ts.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finalScore, evaluateGame } from '../../src/modules/analysis/live.ts';
import { EngineService, SearchCancelledError } from '../../src/modules/engine/service.ts';
import { limitsFor } from '../../src/modules/engine/limits.ts';
import { fenProblem, looksLikeFen } from '../../src/modules/game/fen.ts';
import { castleByRook, boardFromFen, sqIndex } from '../../src/modules/board/geometry.ts';
import { newGame } from '../../src/modules/rules/index.ts';

class ScriptedWorker {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  sent: string[] = [];
  postMessage(cmd: string) {
    this.sent.push(cmd);
    const reply = (s: string) => setTimeout(() => this.onmessage?.({ data: s } as MessageEvent), 2);
    if (cmd === 'uci') { reply('id name Roteiro'); reply('uciok'); }
    if (cmd === 'isready') reply('readyok');
    if (cmd.startsWith('go')) { reply('info depth 3 multipv 1 score cp 10 pv e2e4'); reply('bestmove e2e4'); }
  }
  terminate() {}
}

test('item 3: afogamento no fim vale 0 (empate); mate vale vitória de quem deu o mate', () => {
  assert.deepEqual(finalScore('7k/5Q2/6K1/8/8/8/8/8 b - - 1 1'), { cp: 0 }, 'afogamento');
  assert.deepEqual(finalScore('7k/6Q1/6K1/8/8/8/8/8 b - - 1 1'), { mate: 1 }, 'brancas deram mate');
  assert.deepEqual(finalScore('8/8/8/8/8/6k1/6q1/7K w - - 0 1'), { mate: -1 }, 'pretas deram mate');
  assert.equal(finalScore('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'), null, 'jogo continua');
});

test('item 3: gráfico de partida que termina em afogamento fica em 0 no fim, sem consultar o motor', async () => {
  let w!: ScriptedWorker;
  const eng = new EngineService(() => (w = new ScriptedWorker()) as never, limitsFor({}));
  await eng.start();
  const vals = await evaluateGame(eng, ['7k/8/5QK1/8/8/8/8/8 w - - 0 1'.replace('5QK1', '6K1').replace('7k/8', '7k/4Q3'), '7k/5Q2/6K1/8/8/8/8/8 b - - 1 1'], () => undefined, { movetimeMs: 5 });
  assert.equal(vals[1], 0, 'afogamento = empate');
  assert.equal(w.sent.filter((c) => c.startsWith('go')).length, 1, 'só a posição que continua foi ao motor');
  eng.quit();
});

test('item 4: pedido superado na fila é descartado sem ocupar o motor', async () => {
  let w!: ScriptedWorker;
  const eng = new EngineService(() => (w = new ScriptedWorker()) as never, limitsFor({}));
  await eng.start();
  let cancelled = false;
  const first = eng.search({ startFen: 'a', moves: [] }, { movetimeMs: 5 });
  const stale = eng.search({ startFen: 'b', moves: [] }, { movetimeMs: 5, isCancelled: () => cancelled });
  const fresh = eng.search({ startFen: 'c', moves: [] }, { movetimeMs: 5 });
  cancelled = true;                                  // "b" foi substituída antes de chegar a vez dela
  await first;
  await assert.rejects(stale, (e) => e instanceof SearchCancelledError);
  await fresh;
  const positions = w.sent.filter((c) => c.startsWith('position'));
  assert.deepEqual(positions, ['position fen a', 'position fen c'], 'a posição "b" nunca foi ao motor');
  assert.equal(eng.skipped, 1);
  eng.quit();
});

test('item 5: posições ilegais recusadas com explicação clara', () => {
  assert.equal(fenProblem('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'), null);
  assert.match(fenProblem('7k/8/5QK1/8/8/8/8/8 w - - 0 1')!, /em xeque/, 'lado que não joga em xeque');
  assert.match(fenProblem('8/8/8/8/8/8/8/8 w - - 0 1')!, /um rei/);
  assert.match(fenProblem('4k3/8/8/8/8/8/8/P3K3 w - - 0 1')!, /peão/);
  assert.match(fenProblem('4k3/8/8/8/8/8/8/4K3 x - - 0 1')!, /vez de jogar/);
  assert.match(fenProblem('4k3/8/8/9/8/8/8/4K3 w - - 0 1')!, /fileira/);
  assert.match(fenProblem('4k3/8/8/8/8/8/4K3 w - - 0 1')!, /8 fileiras/);
  assert.equal(looksLikeFen('4k3/8/8/8/8/8/8/4K3 w - - 0 1'), true);
  assert.equal(looksLikeFen('1. e4 e5 2. Nf3'), false);
});

test('item 8: clicar no rei e depois na torre faz o roque do lado certo', () => {
  const fen = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
  const g = newGame(fen), b = boardFromFen(fen);
  assert.equal(castleByRook(g.moves(), b, sqIndex('e1'), sqIndex('h1'))?.to, sqIndex('g1'));
  assert.equal(castleByRook(g.moves(), b, sqIndex('e1'), sqIndex('a1'))?.to, sqIndex('c1'));
  assert.equal(castleByRook(g.moves(), b, sqIndex('e1'), sqIndex('a8')), null, 'torre do adversário não');
  const noRight = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w - - 0 1';
  assert.equal(castleByRook(newGame(noRight).moves(), boardFromFen(noRight), sqIndex('e1'), sqIndex('h1')), null, 'sem direito a roque não');
});
