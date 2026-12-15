// Testes do módulo do motor: leitura das mensagens UCI, limites por aparelho e a fila de pedidos.
// O Stockfish real é testado em tests/unit/engine-real.test.ts (Node) e no navegador (tests/e2e).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInfo, parseBestmove, scoreToCp, formatScore } from '../../src/modules/engine/uci.ts';
import { limitsFor, tierOf } from '../../src/modules/engine/limits.ts';
import { EngineService } from '../../src/modules/engine/service.ts';

test('UCI: lê linha de análise com centipeões', () => {
  const i = parseInfo('info depth 18 seldepth 24 multipv 2 score cp -34 nodes 123 nps 456 time 10 pv e7e5 g1f3 b8c6');
  assert.deepEqual(i, { depth: 18, multipv: 2, score: { cp: -34 }, pv: ['e7e5', 'g1f3', 'b8c6'], nodes: 123, nps: 456 });
});

test('UCI: lê mate, ignora avaliações provisórias e linhas sem lance', () => {
  assert.deepEqual(parseInfo('info depth 5 multipv 1 score mate -2 pv h7h8q')?.score, { mate: -2 });
  assert.equal(parseInfo('info depth 9 score cp 30 lowerbound pv e2e4'), null);
  assert.equal(parseInfo('info string NNUE evaluation enabled'), null);
});

test('UCI: lê bestmove, inclusive quando não há lance', () => {
  assert.deepEqual(parseBestmove('bestmove e2e4 ponder e7e5'), { bestmove: 'e2e4', ponder: 'e7e5' });
  assert.equal(parseBestmove('bestmove (none)')?.bestmove, null);
});

test('avaliação: mate vale mais que qualquer vantagem e o texto sai certo', () => {
  assert.ok(scoreToCp({ mate: 3 }) > scoreToCp({ cp: 2000 }));
  assert.ok(scoreToCp({ mate: 2 }) > scoreToCp({ mate: 5 }), 'mate mais curto é melhor');
  assert.ok(scoreToCp({ mate: -2 }) < scoreToCp({ cp: -2000 }));
  assert.equal(formatScore({ cp: 34 }), '+0.34');
  assert.equal(formatScore({ cp: -120 }), '−1.20');
  assert.equal(formatScore({ mate: -2 }), '−M2');
});

test('limites: celular simples ganha menos memória e mais tempo; computador forte ganha mais memória', () => {
  assert.equal(tierOf({ cores: 4, memoryGB: 2, mobile: true }), 'basico');
  assert.equal(tierOf({ cores: 8, memoryGB: 8, mobile: true }), 'medio');
  assert.equal(tierOf({ cores: 12, memoryGB: 16 }), 'forte');
  const fraco = limitsFor({ cores: 4, memoryGB: 2, mobile: true }), forte = limitsFor({ cores: 12, memoryGB: 16 });
  assert.equal(fraco.hashMB, 16);
  assert.equal(forte.hashMB, 64);
  assert.ok(fraco.analysis.normal.movetimeMs > forte.analysis.normal.movetimeMs);
  assert.ok(forte.analysis.profunda.depthCap >= 22);
});

// motor falso para testar a fila sem o Stockfish
class FakeWorker {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  sent: string[] = [];
  postMessage(cmd: string) {
    this.sent.push(cmd);
    const reply = (s: string) => setTimeout(() => this.onmessage?.({ data: s } as MessageEvent), 5);
    if (cmd === 'uci') { reply('id name Falso 1'); reply('uciok'); }
    if (cmd === 'isready') reply('readyok');
    if (cmd.startsWith('go')) { const n = this.sent.filter((c) => c.startsWith('go')).length; reply(`info depth ${n} multipv 1 score cp ${n} pv e2e4`); reply('bestmove e2e4'); }
  }
  terminate() {}
}

test('fila: pedidos ao motor são atendidos um de cada vez, na ordem', async () => {
  const fw = new FakeWorker();
  const eng = new EngineService(() => fw as never, limitsFor({ cores: 6, memoryGB: 8 }));
  assert.equal(await eng.start(), 'Falso 1');
  assert.ok(fw.sent.includes('setoption name Hash value 32'));
  const pos = { startFen: 'startpos-fen', moves: [] };
  const [a, b, c] = await Promise.all([eng.search(pos, { movetimeMs: 10 }), eng.search(pos, { movetimeMs: 10, multipv: 3 }), eng.search(pos, { movetimeMs: 10 })]);
  assert.deepEqual([a.depth, b.depth, c.depth], [1, 2, 3], 'cada busca recebeu a sua própria resposta');
  const order = fw.sent.filter((s) => s.startsWith('go') || s.startsWith('setoption name MultiPV'));
  assert.deepEqual(order, ['go movetime 10', 'setoption name MultiPV value 3', 'go movetime 10', 'setoption name MultiPV value 1', 'go movetime 10']);
});

test('motor que não responde: erro claro em vez de travar', async () => {
  const mudo = { onmessage: null, onerror: null, postMessage() {}, terminate() {} };
  const eng = new EngineService(() => mudo as never, limitsFor({}));
  await assert.rejects(eng.start(50), /não respondeu/);
});
