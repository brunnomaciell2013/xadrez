// Etapa 4B: núcleo do relógio (sem tela). Horário simulado para as contas exatas e horário REAL para a precisão.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ChessClock, TIME_CONTROLS, customTimeControl, timeControlById, pgnTimeControl, formatClock,
  computerThinkMs, canEverMate, timeoutResult, type ClockSnapshot, type TimeControl
} from '../../src/modules/clock/index.ts';
import { GameSession, LEVELS } from '../../src/modules/game/index.ts';

/** horário simulado: avança só quando o teste manda */
function fakeTime(start = 1_700_000_000_000) { let t = start; return { now: () => t, add: (ms: number) => { t += ms; return t; }, set: (v: number) => { t = v; } }; }
const tc = (id: string): TimeControl => timeControlById(id)!;

test('controles: 10 prontos, personalizado de 1 a 90 min e 0 a 60 s', () => {
  assert.deepEqual(TIME_CONTROLS.map((c) => c.id), ['1+0', '1+1', '2+1', '3+0', '3+2', '5+0', '5+3', '10+0', '10+5', '15+10']);
  assert.deepEqual(TIME_CONTROLS.map((c) => c.category), ['bullet', 'bullet', 'bullet', 'blitz', 'blitz', 'blitz', 'blitz', 'rapido', 'rapido', 'rapido']);
  assert.equal(tc('3+2').baseMs, 180_000); assert.equal(tc('3+2').incrementMs, 2_000);
  const c = customTimeControl(7, 4);
  assert.equal(c.id, 'personalizado-7+4'); assert.equal(c.baseMs, 420_000); assert.equal(c.incrementMs, 4_000);
  assert.deepEqual(timeControlById('personalizado-7+4'), c);
  assert.ok(customTimeControl(1, 0) && customTimeControl(90, 60));
  for (const [m, i] of [[0, 0], [91, 0], [5, 61], [5, -1], [2.5, 0]]) assert.throws(() => customTimeControl(m, i), RangeError);
  assert.equal(timeControlById('xyz'), null); assert.equal(timeControlById(null), null);
  assert.equal(pgnTimeControl(tc('15+10')), '900+10'); assert.equal(pgnTimeControl(null), '-');
});

test('primeiro lance de cada lado não gasta tempo; depois desconta o tempo real gasto', () => {
  const t = fakeTime(), c = new ChessClock(tc('5+0'), 'w', t.now);
  t.add(40_000); assert.deepEqual(c.move(), { ok: true, spentMs: 0, remainingMs: 300_000 });  // 1. brancas pensaram 40 s: grátis
  assert.equal(c.running, false);
  t.add(25_000); assert.deepEqual(c.move(), { ok: true, spentMs: 0, remainingMs: 300_000 });  // 1... pretas: grátis
  assert.equal(c.running, true);
  t.add(12_345); assert.equal(c.remaining('w'), 287_655); assert.equal(c.remaining('b'), 300_000);
  assert.deepEqual(c.move(), { ok: true, spentMs: 12_345, remainingMs: 287_655 });
  t.add(1_001); assert.deepEqual(c.move(), { ok: true, spentMs: 1_001, remainingMs: 298_999 });
  assert.deepEqual(c.history, { spent: [0, 0, 12_345, 1_001], after: [300_000, 300_000, 287_655, 298_999] });
});

test('partida que começa com as pretas (posição personalizada)', () => {
  const t = fakeTime(), c = new ChessClock(tc('1+0'), 'b', t.now);
  c.move(); c.move(); t.add(5_000);
  assert.equal(c.turn, 'b'); assert.equal(c.remaining('b'), 55_000); assert.equal(c.remaining('w'), 60_000);
});

test('incremento correto nos 10 controles e no personalizado (contas exatas, 80 lances cada)', () => {
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  for (const control of [...TIME_CONTROLS, customTimeControl(90, 60), customTimeControl(1, 0)]) {
    const t = fakeTime(), c = new ChessClock(control, 'w', t.now);
    const exp = { w: control.baseMs, b: control.baseMs };
    for (let ply = 0; ply < 80; ply++) {
      const side = c.turn;
      const think = Math.floor(rnd() * Math.min(exp[side] - 1, 4_000));   // sempre dentro do tempo
      t.add(think);
      const r = c.move();
      assert.ok(r.ok, `${control.id} lance ${ply + 1}`);
      const spent = ply < 2 ? 0 : think;
      exp[side] = exp[side] - spent + control.incrementMs;
      assert.equal(r.remainingMs, exp[side], `${control.id} lance ${ply + 1}`);
    }
    // conferência geral: inicial + incrementos − tempo gasto = o que sobra
    const h = c.history;
    for (const side of ['w', 'b'] as const) {
      const idx = h.spent.map((_, i) => i).filter((i) => (i % 2 === 0) === (side === 'w'));
      const total = control.baseMs + idx.length * control.incrementMs - idx.reduce((a, i) => a + h.spent[i], 0);
      assert.equal(c.remaining(side), total, `${control.id} saldo ${side}`);
    }
  }
});

test('perda por tempo: zera no milissegundo certo, lance depois do tempo não vale', () => {
  const t = fakeTime(), c = new ChessClock(tc('1+0'), 'w', t.now);
  c.move(); c.move();
  const start = t.now();
  t.add(59_999); assert.equal(c.check(), null); assert.equal(c.remaining('w'), 1);
  t.add(1); assert.equal(c.check(), 'w');
  assert.deepEqual(c.flagged, { side: 'w', at: start + 60_000 });
  t.add(5_000);
  assert.equal(c.remaining('w'), 0); assert.equal(c.remaining('b'), 60_000);
  assert.deepEqual(c.move(), { ok: false, flagged: 'w', at: start + 60_000 });
  assert.equal(c.running, false); assert.equal(c.finished, true);

  // lance feito com 1 ms de sobra vale; o incremento entra depois
  const t2 = fakeTime(), c2 = new ChessClock(tc('1+1'), 'w', t2.now);
  c2.move(); c2.move(); t2.add(60_999);   // 60 s + 1 s do incremento do 1º lance
  assert.deepEqual(c2.move(), { ok: true, spentMs: 60_999, remainingMs: 1 + 1_000 });
  // sem verificar no meio: o lance tardio é recusado mesmo assim
  const t3 = fakeTime(), c3 = new ChessClock(tc('1+0'), 'w', t3.now);
  c3.move(); c3.move(); t3.add(61_000);
  assert.equal(c3.move().ok, false);
});

test('perda por tempo: resultado oficial com material insuficiente (FIDE 6.9)', () => {
  const W = 'w', B = 'b';
  // adversário só com o rei → empate
  assert.deepEqual(timeoutResult('8/8/8/4k3/8/8/4P3/4K3 w - - 0 1', W), { result: '1/2-1/2', reason: 'timeout-insufficient' });
  // brancas com dama zeram contra rei sozinho → empate; pretas zeram contra a dama → derrota delas
  assert.deepEqual(timeoutResult('8/8/8/4k3/8/8/8/3QK3 w - - 0 1', B), { result: '1-0', reason: 'timeout' });
  assert.deepEqual(timeoutResult('8/8/8/4k3/8/8/8/3QK3 w - - 0 1', W), { result: '1/2-1/2', reason: 'timeout-insufficient' });
  // cavalo sozinho contra rei sozinho → empate; contra rei e peão → o cavalo pode dar mate (bloqueio) → vitória
  assert.equal(timeoutResult('8/8/8/4k3/8/8/8/1n2K3 w - - 0 1', W).reason, 'timeout-insufficient');
  assert.deepEqual(timeoutResult('8/8/8/4k3/8/8/4P3/1n2K3 w - - 0 1', W), { result: '0-1', reason: 'timeout' });
  // bispo de casas claras (c8): contra bispo da mesma cor → empate; contra bispo da outra cor → pode dar mate
  assert.equal(canEverMate('2b5/8/8/4k3/8/8/8/4KB2 w - - 0 1', B), false, 'c8 e f1 são casas claras');
  assert.equal(canEverMate('2b5/8/8/4k3/8/8/8/2B1K3 w - - 0 1', B), true, 'c1 é casa escura');
  assert.equal(canEverMate('8/8/8/4k3/8/8/8/2n1K1n1 w - - 0 1', B), true, 'dois cavalos');
  assert.equal(canEverMate('8/8/8/4k3/8/8/8/2n1Kb2 w - - 0 1', B), true, 'cavalo e bispo');
  assert.equal(canEverMate('8/8/8/4k3/8/8/8/1r2K3 w - - 0 1', B), true, 'torre');
  assert.equal(canEverMate('8/8/8/4k3/8/8/p7/4K3 w - - 0 1', B), true, 'peão');
});

test('GameSession: perda por tempo vira resultado salvo', () => {
  const s = new GameSession(undefined, ['e2e4', 'e7e5']);
  s.timeout('w');
  assert.deepEqual(s.status(), { result: '0-1', reason: 'timeout' });
  assert.equal(s.legalMoves().length, 0);
  const rec = s.toRecord('t1', 'w', 'casual', 1);
  assert.equal(rec.result, '0-1'); assert.equal(rec.reason, 'timeout');
  const e = new GameSession('8/8/8/4k3/8/8/8/3QK3 w - - 0 1');
  e.timeout('w');
  assert.deepEqual(e.status(), { result: '1/2-1/2', reason: 'timeout-insufficient' });
  // partida já terminada não muda de resultado
  const m = new GameSession(undefined, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  m.timeout('w');
  assert.equal(m.status()!.reason, 'checkmate');
});

test('retomada: relógio continua correndo com o app fechado e é recalculado ao reabrir', () => {
  const t = fakeTime(), c = new ChessClock(tc('10+5'), 'w', t.now);
  c.move(); c.move(); t.add(30_000); c.move();          // brancas: 600 − 30 + 5 + 5 = 580 s
  t.add(10_000);                                          // pretas pensando há 10 s quando o app fecha
  const saved = JSON.stringify(c.snapshot());             // o que a 4D vai gravar no aparelho

  // reabre 2 minutos depois, com um app "novo" (outro objeto, só com o que foi gravado)
  t.add(120_000);
  const r = ChessClock.restore(JSON.parse(saved) as ClockSnapshot, t.now);
  assert.equal(r.turn, 'b'); assert.equal(r.running, true);
  assert.equal(r.remaining('b'), 605_000 - 130_000);     // 10 s antes + 120 s fechado
  assert.equal(r.remaining('w'), 580_000);
  t.add(1_000); assert.deepEqual(r.move(), { ok: true, spentMs: 131_000, remainingMs: 605_000 - 131_000 + 5_000 });

  // reabre depois que o tempo acabou: perda por tempo marcada na hora exata em que zerou
  const t2 = fakeTime(), c2 = new ChessClock(tc('3+0'), 'w', t2.now);
  c2.move(); c2.move(); const since = t2.now(); t2.add(60_000);
  const snap = JSON.stringify(c2.snapshot());
  t2.add(6 * 3_600_000);                                  // 6 horas fechado
  const r2 = ChessClock.restore(JSON.parse(snap), t2.now);
  assert.deepEqual(r2.flagged, { side: 'w', at: since + 180_000 });
  assert.equal(r2.remaining('w'), 0); assert.equal(r2.move().ok, false);

  // horário do aparelho voltou para trás (fuso ou acerto manual): não devolve tempo
  const t3 = fakeTime(), c3 = new ChessClock(tc('5+0'), 'w', t3.now);
  c3.move(); c3.move(); t3.add(20_000);
  const s3 = JSON.stringify(c3.snapshot());
  t3.add(-3_600_000);
  const r3 = ChessClock.restore(JSON.parse(s3), t3.now);
  assert.equal(r3.remaining('w'), 300_000); assert.ok(r3.remaining('w') <= 300_000);

  // sem relógio correndo (antes dos 2 primeiros lances) nada é descontado
  const t4 = fakeTime(), c4 = new ChessClock(tc('1+0'), 'w', t4.now);
  c4.move(); const s4 = JSON.stringify(c4.snapshot()); t4.add(86_400_000);
  assert.equal(ChessClock.restore(JSON.parse(s4), t4.now).remaining('b'), 60_000);

  assert.throws(() => ChessClock.restore({ v: 2 } as unknown as ClockSnapshot), /inválido/);
});

test('parar o relógio (mate, abandono, empate) congela os tempos', () => {
  const t = fakeTime(), c = new ChessClock(tc('3+2'), 'w', t.now);
  c.move(); c.move(); t.add(7_000); c.stop();
  t.add(500_000);
  assert.equal(c.remaining('w'), 182_000 - 7_000); assert.equal(c.finished, true); assert.equal(c.check(), null);
  assert.throws(() => c.move(), /parado/);
  const r = ChessClock.restore(JSON.parse(JSON.stringify(c.snapshot())), t.now);
  assert.equal(r.remaining('w'), 175_000); assert.equal(r.flagged, null);
});

test('computador economiza tempo e não perde por tempo de forma boba', () => {
  const maxLevel = LEVELS.find((l) => l.id === 'maximo')!.movetimeMs;
  // limites de cada lance
  for (let rem = 0; rem <= 900_000; rem += 777) for (const inc of [0, 1_000, 10_000]) {
    const ms = computerThinkMs({ remainingMs: rem, incrementMs: inc, levelMs: maxLevel });
    assert.ok(ms >= 20 && ms <= maxLevel, `rem ${rem}`);
    if (rem > 400) assert.ok(ms <= (rem - 150) / 2, `nunca mais que metade do que resta (${rem})`);
  }
  assert.equal(computerThinkMs({ remainingMs: 600_000, incrementMs: 0, levelMs: 200 }), 200, 'tempo do nível quando sobra tempo');
  assert.equal(computerThinkMs({ remainingMs: 10_150, incrementMs: 0, levelMs: 1000 }), 250, '1/40 do que resta');

  // partidas simuladas: o computador pensa o tempo calculado + 80 ms de atraso real de comunicação
  const simulate = (control: TimeControl, ownMoves: number) => {
    const t = fakeTime(), c = new ChessClock(control, 'w', t.now);
    c.move(); c.move();
    for (let i = 0; i < ownMoves; i++) {
      t.add(computerThinkMs({ remainingMs: c.remaining('w'), incrementMs: control.incrementMs, levelMs: maxLevel }) + 80);
      if (!c.move().ok) return i;
      t.add(500); c.move();                                // a pessoa responde em 0,5 s
    }
    return ownMoves;
  };
  assert.equal(simulate(tc('1+0'), 120), 120, '1+0: 120 lances do computador sem perder por tempo');
  assert.equal(simulate(tc('1+1'), 300), 300, '1+1: 300 lances');
  assert.equal(simulate(tc('3+2'), 300), 300, '3+2: 300 lances');
});

test('mostrador: décimos abaixo de 10 s, arredonda para baixo', () => {
  assert.equal(formatClock(180_000), '3:00'); assert.equal(formatClock(59_999), '0:59');
  assert.equal(formatClock(10_000), '0:10'); assert.equal(formatClock(9_999), '0:09.9');
  assert.equal(formatClock(400), '0:00.4'); assert.equal(formatClock(-5), '0:00.0');
  assert.equal(formatClock(5_400_000), '1:30:00');
});

test('funciona sem internet: o módulo não usa rede e roda com a rede bloqueada', () => {
  const src = ['clock.ts', 'timeout.ts', 'index.ts'].map((f) => fs.readFileSync(new URL(`../../src/modules/clock/${f}`, import.meta.url), 'utf8')).join('\n');
  assert.doesNotMatch(src, /fetch\(|XMLHttpRequest|WebSocket|navigator\.onLine|https?:\/\//);
  const real = globalThis.fetch;
  globalThis.fetch = (() => { throw new Error('sem internet'); }) as typeof fetch;
  try {
    const t = fakeTime(), c = new ChessClock(tc('1+0'), 'w', t.now), s = new GameSession();
    for (const u of ['e2e4', 'e7e5', 'g1f3', 'b8c6']) { t.add(900); assert.ok(c.move().ok); s.makeUci(u); }
    t.add(60_000); assert.equal(c.check(), 'w'); s.timeout('w');
    assert.deepEqual(s.status(), { result: '0-1', reason: 'timeout' });
  } finally { globalThis.fetch = real; }
});

test('precisão com o relógio REAL: erro ≤ 0,1 s em 10 s, mesmo com o app travado e "tiques" irregulares', async () => {
  const control = customTimeControl(1, 0);
  const c = new ChessClock(control);              // Date.now de verdade
  c.move(); c.move();
  const t0 = performance.now();
  // 10 s de "app" com verificações irregulares e um travamento de 1,5 s (como um celular lento)
  let checks = 0;
  while (performance.now() - t0 < 10_000) {
    await new Promise((r) => setTimeout(r, 37 + (checks % 5) * 61));
    if (checks === 20) { const b = performance.now(); while (performance.now() - b < 1_500) { /* travado */ } }
    c.check(); checks++;
  }
  const real = performance.now() - t0;
  const shown = control.baseMs - c.remaining('w');
  assert.ok(Math.abs(shown - real) <= 100, `relógio ${shown} ms × tempo real ${real.toFixed(1)} ms`);
  const r = c.move();
  assert.ok(r.ok && Math.abs(r.spentMs - (performance.now() - t0)) <= 100);
});
