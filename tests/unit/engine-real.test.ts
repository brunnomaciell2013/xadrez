// Testes com o STOCKFISH 18 DE VERDADE (o mesmo arquivo que vai para o site), rodando no Node.
// Não é simulação: o motor é executado como um processo separado e responde pelo protocolo UCI.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { EngineService } from '../../src/modules/engine/service.ts';
import { limitsFor } from '../../src/modules/engine/limits.ts';

const ENGINE = fileURLToPath(new URL('../../public/engine/stockfish-18-lite-single.js', import.meta.url));
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** Adaptador: faz um processo do Node parecer um Web Worker para o EngineService. */
function nodeWorker() {
  const cp = spawn(process.execPath, [ENGINE], { stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '';
  const w = {
    onmessage: null as ((e: MessageEvent) => void) | null,
    onerror: null as ((e: ErrorEvent) => void) | null,
    postMessage(cmd: string) { cp.stdin.write(cmd + '\n'); },
    terminate() { try { cp.stdin.end(); } catch { /* */ } cp.kill(); }
  };
  cp.stdout.setEncoding('utf8');
  cp.stdout.on('data', (d: string) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) w.onmessage?.({ data: line } as MessageEvent); }
  });
  cp.on('error', (e) => w.onerror?.({ message: e.message } as ErrorEvent));
  return w;
}

const eng = new EngineService(() => nodeWorker() as never, limitsFor({ cores: 6, memoryGB: 8 }));
after(() => eng.quit());

test('Stockfish real: identifica-se como Stockfish 18', async () => {
  const name = await eng.start(30000);
  assert.match(name, /^Stockfish 18/);
  assert.equal(eng.ready, true);
});

test('Stockfish real: posição inicial dá um lance legal e nota equilibrada', async () => {
  const r = await eng.search({ startFen: START, moves: [] }, { movetimeMs: 600 });
  assert.match(r.bestmove ?? '', /^[a-h][1-8][a-h][1-8]$/);
  assert.ok(r.depth >= 5, `profundidade ${r.depth}`);
  assert.ok(Math.abs(r.lines[0].score.cp ?? 999) < 100, 'nota perto de zero');
});

test('Stockfish real: encontra o mate em 1 (pastor)', async () => {
  const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
  const r = await eng.search({ startFen: fen, moves: [] }, { movetimeMs: 500 });
  assert.equal(r.bestmove, 'h5f7');
  assert.deepEqual(r.lines[0].score, { mate: 1 });
});

test('Stockfish real: MultiPV 3 devolve três linhas diferentes', async () => {
  const r = await eng.search({ startFen: START, moves: ['e2e4'] }, { movetimeMs: 700, multipv: 3 });
  assert.equal(r.lines.length, 3);
  assert.equal(new Set(r.lines.map((l) => l.move)).size, 3);
});

test('Stockfish real: searchmoves limita a busca ao lance pedido', async () => {
  const r = await eng.search({ startFen: START, moves: [] }, { movetimeMs: 400, searchmoves: ['g2g4'] });
  assert.equal(r.bestmove, 'g2g4');
});

test('Stockfish real: três pedidos ao mesmo tempo são atendidos em ordem', async () => {
  const fens = [START, 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', '8/8/8/8/8/5k2/8/5K1R w - - 0 1'];
  const rs = await Promise.all(fens.map((f) => eng.search({ startFen: f, moves: [] }, { movetimeMs: 300 })));
  rs.forEach((r) => assert.match(r.bestmove ?? '', /^[a-h][1-8][a-h][1-8]/));
  assert.ok(['h1h3', 'h1h2', 'h1h4', 'h1h5', 'h1h6', 'h1h7', 'h1h8', 'h1g1', 'h1f1'].includes(rs[2].bestmove ?? '') || /^f1/.test(rs[2].bestmove ?? ''), 'lance da terceira posição pertence a ela');
});

test('Stockfish real: nível 0 (Skill Level) ainda joga lance legal', async () => {
  const r = await eng.search({ startFen: START, moves: [] }, { movetimeMs: 300, skill: 0 });
  assert.match(r.bestmove ?? '', /^[a-h][1-8][a-h][1-8]$/);
});
