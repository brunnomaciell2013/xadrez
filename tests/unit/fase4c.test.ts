// Etapa 4C: o que a tela do relógio mostra (destaque de quem joga, pouco tempo, zerado) e o controle personalizado.
// A partida completa com o computador, os toques e os tamanhos de tela são testados no navegador (tests/e2e/relogio-4c.spec.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChessClock, TIME_CONTROLS, timeControlById, lowTimeMs, clockFace, parseCustom, controlLabel, type TimeControl } from '../../src/modules/clock/index.ts';

function fakeTime(start = 1_700_000_000_000) { let t = start; return { now: () => t, add: (ms: number) => { t += ms; return t; } }; }
const tc = (id: string): TimeControl => timeControlById(id)!;

test('pouco tempo: 10% do tempo inicial, entre 10 s e 30 s', () => {
  assert.deepEqual(TIME_CONTROLS.map((c) => [c.id, lowTimeMs(c)]), [
    ['1+0', 10_000], ['1+1', 10_000], ['2+1', 12_000], ['3+0', 18_000], ['3+2', 18_000],
    ['5+0', 30_000], ['5+3', 30_000], ['10+0', 30_000], ['10+5', 30_000], ['15+10', 30_000]]);
});

test('mostrador: destaque alterna a cada lance, só quem joga desconta, incremento aparece', () => {
  const t = fakeTime(), c = new ChessClock(tc('3+2'), 'w', t.now);
  let w = clockFace(c, 'w'), b = clockFace(c, 'b');
  assert.deepEqual([w.text, w.active, w.running, b.text, b.active], ['3:00', true, false, '3:00', false]);
  t.add(5_000); c.move();                         // 1º lance das brancas: grátis, +2 s
  t.add(7_000); c.move();                         // 1º lance das pretas: grátis, +2 s
  w = clockFace(c, 'w'); b = clockFace(c, 'b');
  assert.deepEqual([w.text, w.active, w.running, b.text, b.active, b.running], ['3:02', true, true, '3:02', false, false]);
  t.add(4_500);
  assert.equal(clockFace(c, 'w').text, '2:57');   // 182 − 4,5 = 177,5 s → arredonda para baixo
  assert.equal(clockFace(c, 'b').text, '3:02');   // o relógio parado não muda
  c.move();                                       // 177,5 + 2 = 179,5
  w = clockFace(c, 'w'); b = clockFace(c, 'b');
  assert.deepEqual([w.text, w.active, b.active, b.running], ['2:59', false, true, true]);
});

test('mostrador: pouco tempo, décimos e zerado', () => {
  const t = fakeTime(), c = new ChessClock(tc('1+0'), 'w', t.now);
  c.move(); c.move();
  t.add(49_900);
  let w = clockFace(c, 'w');
  assert.deepEqual([w.text, w.low], ['0:10', false]);
  t.add(200);
  w = clockFace(c, 'w');
  assert.deepEqual([w.text, w.low, w.flagged], ['0:09.9', true, false]);
  t.add(9_900);
  w = clockFace(c, 'w');
  assert.deepEqual([w.text, w.flagged, w.low, w.active, w.running], ['0:00.0', true, true, false, false]);
  assert.equal(c.flagged?.side, 'w');
  assert.equal(clockFace(c, 'b').active, false);  // partida encerrada: ninguém em destaque
});

test('personalizado: aceita só inteiros dentro dos limites, com mensagens claras', () => {
  const ok = parseCustom('7', '4');
  assert.ok(ok.ok && ok.control.id === 'personalizado-7+4' && ok.control.baseMs === 420_000);
  assert.ok(parseCustom('90', '60').ok && parseCustom('1', '0').ok && parseCustom(' 5 ', '').ok);
  for (const [m, i, part] of [['', '0', 'Minutos'], ['0', '0', 'Minutos'], ['91', '0', 'Minutos'], ['2,5', '0', 'Minutos'], ['abc', '0', 'Minutos'],
    ['5', '61', 'Incremento'], ['5', '-1', 'Incremento'], ['5', '1.5', 'Incremento']] as const) {
    const r = parseCustom(m, i);
    assert.ok(!r.ok && r.error.startsWith(part), `${m}+${i}`);
  }
  assert.equal(controlLabel(null), 'Sem relógio');
  assert.equal(controlLabel(tc('3+2')), '3 + 2');
  assert.equal(controlLabel(parseCustom('7', '4').ok ? (parseCustom('7', '4') as { control: TimeControl }).control : null), 'Personalizado 7 + 4');
});
