// Fase 5, etapa 5A: laboratório de medição dos níveis (tests/unit/calibracao/).
// Aqui só conferimos as contas e uma partida curta de verdade; a medição completa roda à parte
// com `node tests/unit/calibracao/medir-niveis.ts` (leva minutos).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { winChance, clipCp, flip, quality, scoreStats, playGame, newEngine, OPENINGS } from './calibracao/partidas.ts';
import { GameSession, levelById } from '../../src/modules/game/index.ts';

test('5A: chance de vitória (fórmula do Lichess) e limites', () => {
  assert.equal(winChance({ cp: 0 }), 0);
  assert.equal(winChance({ mate: 3 }), 1);
  assert.equal(winChance({ mate: -1 }), -1);
  assert.ok(Math.abs(winChance({ cp: 100 }) - 0.1821) < 0.001);
  assert.equal(winChance({ cp: 5000 }), winChance({ cp: 1000 }));       // limitado a ±10 peões
  assert.equal(clipCp({ cp: -4000 }), -1000);
  assert.equal(clipCp({ mate: 2 }), 1000);
  assert.deepEqual(flip({ cp: 35 }), { cp: -35 });
  assert.deepEqual(flip({ mate: 2 }), { mate: -2 });
});

test('5A: tipo de lance pela queda da chance de vitória', () => {
  assert.equal(quality(0.05), 'ok');
  assert.equal(quality(0.1), 'imprecisao');
  assert.equal(quality(0.25), 'erro');
  assert.equal(quality(0.3), 'capivarada');
  assert.equal(quality(0.9), 'capivarada');
});

test('5A: placar e diferença de rating estimada', () => {
  const even = scoreStats(10, 0, 10);
  assert.equal(even.score, 0.5);
  assert.ok(Math.abs(even.elo) < 1e-9);
  const strong = scoreStats(15, 2, 3);                                   // 80% dos pontos
  assert.ok(Math.abs(strong.elo - 240.8) < 1);
  assert.ok(strong.eloLow < strong.elo && strong.elo < strong.eloHigh);
});

test('5A: aberturas da medição são legais e todas diferentes', () => {
  for (const o of OPENINGS) assert.doesNotThrow(() => new GameSession(undefined, o.moves), o.name);
  assert.equal(new Set(OPENINGS.map((o) => o.moves.join(' '))).size, OPENINGS.length);
});

const eng = { w: newEngine(), b: newEngine(), ref: newEngine() };
after(() => { eng.w.quit(); eng.b.quit(); eng.ref.quit(); });

test('5A: partida real Iniciante × Iniciante com o Stockfish termina e mede todos os lances', { timeout: 120000 }, async () => {
  await Promise.all([eng.w.start(30000), eng.b.start(30000), eng.ref.start(30000)]);
  const lv = levelById('iniciante');
  const g = await playGame(lv, lv, OPENINGS[0], eng);
  assert.match(g.result, /^(1-0|0-1|1\/2-1\/2)$/);
  assert.equal(g.moves.length, g.plies - OPENINGS[0].moves.length);   // um registro por lance do computador
  for (const m of g.moves) { assert.ok(m.loss >= 0 && m.drop >= 0 && m.drop <= 2); assert.equal(m.level, 'iniciante'); }
});
