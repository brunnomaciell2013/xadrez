// Etapa 4D: retomada da partida depois de fechar o app. Testa o retrato (gravar e remontar) com hora simulada:
// tempo corrido com o app fechado, perda por tempo ao reabrir, pausa, finais, e dados inválidos ou corrompidos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameSession, captureActive, restoreActive, closedLabel, pickNewest, type ActiveGameState } from '../../src/modules/game/index.ts';
import { ChessClock, timeControlById } from '../../src/modules/clock/index.ts';
import { Rules } from '../../src/modules/rules/index.ts';

const MIN = 60_000;

/** Partida simulada: lances com hora controlada, relógio opcional. */
function make(o: { control?: string; moves?: string[]; startFen?: string; t0?: number; stepMs?: number } = {}) {
  let now = o.t0 ?? 1_000_000;
  const clockNow = () => now;
  const s = new GameSession(o.startFen);
  const clock = o.control ? new ChessClock(timeControlById(o.control)!, s.turn, clockNow) : null;
  for (const u of o.moves ?? []) {
    now += o.stepMs ?? 1000;
    assert.ok(s.makeUci(u), 'lance ' + u);
    if (clock) assert.equal(clock.move().ok, true);
  }
  const snap = (extra: Partial<Parameters<typeof captureActive>[0]> = {}) =>
    captureActive({ s, id: 'jogo-1', date: 1, user: 'w', level: 'casual', bottom: 'w', paused: false, lowWarned: false, clock, rev: 3, now, ...extra });
  return { s, clock, snap, at: () => now, advance: (ms: number) => { now += ms; } };
}

/** grava como JSON (como no banco) e remonta na hora `t` */
const reopen = (a: ActiveGameState, t: number) => restoreActive(JSON.parse(JSON.stringify(a)), () => t);

test('4D: sem relógio — posição, histórico, vez, cor, nível, lado de baixo e número da gravação voltam iguais', () => {
  const g = make({ moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5'] });
  const a = g.snap({ bottom: 'b', level: 'avancado', user: 'b' });
  const r = reopen(a, g.at() + 3 * 60 * MIN);
  assert.ok(r.ok);
  assert.equal(r.s.fen, g.s.fen);
  assert.deepEqual(r.s.ucis(), g.s.ucis());
  assert.deepEqual(r.s.plies.map((p) => p.san), ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
  assert.equal(r.s.turn, 'b');
  assert.equal(r.state.user, 'b'); assert.equal(r.state.level, 'avancado'); assert.equal(r.state.bottom, 'b'); assert.equal(r.state.rev, 3);
  assert.equal(r.clock, null);
  assert.equal(r.timedOutWhileClosed, false);
});

test('4D: com relógio — o tempo com o app fechado é descontado de quem estava na vez (hora real)', () => {
  const g = make({ control: '5+3', moves: ['e2e4', 'e7e5', 'g1f3'], stepMs: 4000 });
  // brancas: 1º lance grátis +3 s, 3º lance gastou 4 s +3 s → 5:02; pretas: 1º grátis +3 s → 5:03 e correndo
  const a = g.snap();
  assert.equal(a.clock!.remaining.w, 5 * MIN + 2000);
  const r = reopen(a, g.at() + 2 * MIN + 500);                // 2 min e meio segundo fechado
  assert.ok(r.ok && r.clock);
  assert.equal(r.clock.turn, 'b');
  assert.equal(r.clock.remaining('b', g.at() + 2 * MIN + 500), 5 * MIN + 3000 - (2 * MIN + 500));
  assert.equal(r.clock.remaining('w', g.at() + 2 * MIN + 500), 5 * MIN + 2000, 'o relógio de quem não está na vez não anda');
  assert.equal(r.clock.running, true);
  assert.equal(r.closedMs, 2 * MIN + 500);
  assert.equal(r.timedOutWhileClosed, false);
  assert.deepEqual(r.clock.history.spent, [0, 0, 4000]);
});

test('4D: o tempo acabou com o app fechado — a partida volta encerrada por tempo, no milissegundo certo', () => {
  const g = make({ control: '1+0', moves: ['e2e4', 'e7e5'], stepMs: 1000 });
  const a = g.snap();                                         // vez das brancas, 60 s correndo desde agora
  const flagAt = g.at() + 60_000;
  const before = reopen(a, flagAt - 1);
  assert.ok(before.ok && !before.timedOutWhileClosed && !before.s.status(), '1 ms antes ainda vale');
  const r = reopen(a, g.at() + 6 * 60 * MIN);                 // 6 horas depois
  assert.ok(r.ok && r.clock);
  assert.equal(r.timedOutWhileClosed, true);
  assert.deepEqual(r.s.status(), { result: '0-1', reason: 'timeout' });
  assert.deepEqual(r.clock.flagged, { side: 'w', at: flagAt });
  assert.equal(r.clock.remaining('w'), 0);
  // regravar e reabrir de novo não muda nada (não "perde duas vezes", não volta tempo)
  const a2 = captureActive({ s: r.s, id: 'jogo-1', date: 1, user: 'w', level: 'casual', bottom: 'w', paused: false, lowWarned: false, clock: r.clock, rev: 4, now: g.at() + 6 * 60 * MIN });
  const r2 = reopen(a2, g.at() + 9 * 60 * MIN);
  assert.ok(r2.ok);
  assert.equal(r2.timedOutWhileClosed, false);
  assert.deepEqual(r2.s.status(), { result: '0-1', reason: 'timeout' });
  assert.deepEqual(r2.clock!.flagged, { side: 'w', at: flagAt });
});

test('4D: tempo esgotado com o app fechado, mas o adversário só tem o rei — empate (FIDE 6.9)', () => {
  const g = make({ control: '1+0', startFen: '4k3/8/8/8/8/8/8/4K2Q w - - 0 1', moves: ['e1d1', 'e8d8'] });
  const r = reopen(g.snap(), g.at() + 10 * MIN);
  assert.ok(r.ok);
  assert.equal(r.timedOutWhileClosed, true);
  assert.deepEqual(r.s.status(), { result: '1/2-1/2', reason: 'timeout-insufficient' });
});

test('4D: antes do 2º lance o relógio não corre — fechar o app não gasta tempo', () => {
  const g = make({ control: '3+2', moves: ['e2e4'] });
  const r = reopen(g.snap(), g.at() + 5 * 60 * MIN);
  assert.ok(r.ok && r.clock);
  assert.equal(r.clock.running, false);
  assert.equal(r.clock.remaining('b'), 3 * MIN);
  assert.equal(r.timedOutWhileClosed, false);
});

test('4D: horário do aparelho voltou para trás — nunca devolve tempo', () => {
  const g = make({ control: '3+0', moves: ['e2e4', 'e7e5', 'd2d4'], stepMs: 2000 });
  const a = g.snap();
  const r = reopen(a, g.at() - 10 * MIN);
  assert.ok(r.ok && r.clock);
  assert.equal(r.clock.remaining('b', g.at() - 10 * MIN), a.clock!.remaining.b);
  assert.equal(r.closedMs, 0);
});

test('4D: partida pausada (sem relógio) volta pausada; pausa com relógio é recusada', () => {
  const g = make({ moves: ['d2d4', 'd7d5'] });
  const r = reopen(g.snap({ paused: true }), g.at() + MIN);
  assert.ok(r.ok);
  assert.equal(r.state.paused, true);
  const c = make({ control: '5+0', moves: ['d2d4'] });
  const bad = { ...c.snap(), paused: true };
  const r2 = reopen(bad, c.at());
  assert.equal(r2.ok, false);
  // captureActive nunca grava pausa com relógio
  assert.equal(c.snap({ paused: true }).paused, false);
});

test('4D: partidas encerradas voltam encerradas e com os relógios congelados (abandono, acordo, mate)', () => {
  const resign = make({ control: '3+2', moves: ['e2e4', 'e7e5', 'g1f3'] });
  resign.s.resign('w'); resign.clock!.stop();
  const r1 = reopen(resign.snap(), resign.at() + 60 * MIN);
  assert.ok(r1.ok);
  assert.deepEqual(r1.s.status(), { result: '0-1', reason: 'resign' });
  assert.equal(r1.clock!.running, false);
  assert.equal(r1.clock!.remaining('b', resign.at() + 60 * MIN), resign.clock!.remaining('b'), 'congelado');

  const agree = make({ moves: ['e2e4', 'e7e5'] });
  agree.s.agreeDraw();
  const r2 = reopen(agree.snap(), agree.at());
  assert.ok(r2.ok); assert.deepEqual(r2.s.status(), { result: '1/2-1/2', reason: 'agreement' });

  const mate = make({ control: '1+0', moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'] });
  mate.clock!.stop();
  const r3 = reopen(mate.snap(), mate.at() + 60 * MIN);
  assert.ok(r3.ok); assert.deepEqual(r3.s.status(), { result: '0-1', reason: 'checkmate' });
  assert.equal(r3.timedOutWhileClosed, false, 'mate não vira perda por tempo depois');
  // relógio esquecido correndo numa partida com mate (não deveria acontecer): congela na hora da gravação
  const mate2 = make({ control: '1+0', moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'] });
  const r4 = reopen(mate2.snap(), mate2.at() + 60 * MIN);
  assert.ok(r4.ok); assert.deepEqual(r4.s.status(), { result: '0-1', reason: 'checkmate' });
  assert.equal(r4.clock!.running, false);
});

test('4D: vez do computador — volta com a vez dele, sem lance repetido nem a mais', () => {
  const g = make({ control: '3+2', moves: ['e2e4', 'c7c5', 'g1f3'] });
  const a = g.snap({ user: 'w' });
  const r = reopen(a, g.at() + 5000);
  assert.ok(r.ok);
  assert.equal(r.s.turn, 'b');
  assert.equal(r.s.plies.length, 3);
  assert.equal(r.clock!.plies, 3);
});

test('4D: dados inválidos ou corrompidos são recusados com explicação (nunca derrubam o app)', () => {
  const g = make({ control: '3+2', moves: ['e2e4', 'e7e5', 'g1f3'] });
  const ok = g.snap();
  assert.ok(reopen(ok, g.at()).ok);
  const variants: [string, unknown][] = [
    ['nulo', null], ['texto', '{quebrado'], ['número', 42], ['lista', []], ['vazio', {}],
    ['versão nova', { ...ok, v: 2 }], ['sem id', { ...ok, id: '' }], ['data', { ...ok, date: 'ontem' }],
    ['rev zero', { ...ok, rev: 0 }], ['rev fracionado', { ...ok, rev: 1.5 }],
    ['FEN inválido', { ...ok, startFen: 'xxx' }], ['FEN sem rei', { ...ok, startFen: '8/8/8/8/8/8/8/8 w - - 0 1' }],
    ['lance impossível', { ...ok, moves: ['e2e4', 'e7e5', 'e1e3'] }], ['lance não texto', { ...ok, moves: ['e2e4', 5] }],
    ['lances não lista', { ...ok, moves: 'e2e4' }], ['lances demais', { ...ok, moves: Array(3000).fill('g1f3') }],
    ['cor', { ...ok, user: 'x' }], ['lado de baixo', { ...ok, bottom: null }], ['nível', { ...ok, level: 'deus' }],
    ['pausa não booleana', { ...ok, paused: 'sim' }], ['abandono', { ...ok, resigned: 'z' }],
    ['dois finais', { ...ok, resigned: 'w', drawAgreed: true }],
    ['perda por tempo sem relógio', { ...ok, clock: null, flagged: 'w' }],
    ['perda por tempo que o relógio não confirma', { ...ok, flagged: 'b' }],
    ['relógio versão', { ...ok, clock: { ...ok.clock!, v: 9 } }],
    ['relógio controle desconhecido', { ...ok, clock: { ...ok.clock!, control: { ...ok.clock!.control, id: '7+7' } } }],
    ['relógio controle adulterado', { ...ok, clock: { ...ok.clock!, control: { ...ok.clock!.control, baseMs: 999 * MIN } } }],
    ['relógio negativo', { ...ok, clock: { ...ok.clock!, remaining: { w: -5, b: 1000 } } }],
    ['relógio NaN', { ...ok, clock: { ...ok.clock!, remaining: { w: NaN, b: 1000 } } }],
    ['relógio lances a mais', { ...ok, clock: { ...ok.clock!, plies: 7 } }],
    ['relógio vez trocada', { ...ok, clock: { ...ok.clock!, turn: 'w' } }],
    ['relógio parado no meio', { ...ok, clock: { ...ok.clock!, runningSince: null } }],
    ['relógio histórico curto', { ...ok, clock: { ...ok.clock!, spent: [0] } }],
    ['relógio sem controle', { ...ok, clock: { ...ok.clock!, control: null } }],
    ['relógio texto', { ...ok, clock: 'zzz' }]
  ];
  for (const [name, raw] of variants) {
    let r;
    assert.doesNotThrow(() => { r = restoreActive(raw, () => g.at()); }, name);
    assert.equal(r!.ok, false, name);
    assert.match((r as unknown as { error: string }).error, /danificada \(.+\)/, name);
  }
});

test('4D: 300 partidas aleatórias gravadas e remontadas em pontos aleatórios — tudo confere', () => {
  let seed = 7;
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed % n; };
  const controls = ['1+0', '3+2', '10+5', null];
  let flagged = 0, closedFlags = 0;
  for (let k = 0; k < 300; k++) {
    const ctl = controls[k % 4];
    const g = make({ control: ctl ?? undefined });
    const n = rnd(120);
    for (let i = 0; i < n && !g.s.status(); i++) {
      const ms = g.s.legalMoves();
      g.advance(rnd(3000));
      g.s.make(ms[rnd(ms.length)]);
      if (g.clock) {
        const m = g.clock.move();
        if (!m.ok) { g.s.undo(1); g.s.timeout(m.flagged); break; }   // como o app: lance depois de zerar não vale
      }
    }
    if (g.s.status()) g.clock?.stop();
    if (g.s.flagged) flagged++;
    const a = g.snap({ user: k % 2 ? 'w' : 'b', bottom: k % 3 ? 'w' : 'b' });
    const r = reopen(a, g.at() + rnd(20_000));
    assert.ok(r.ok, `partida ${k}: ${!r.ok && r.error}`);
    assert.equal(r.s.fen, g.s.fen, `partida ${k}`);
    assert.deepEqual(r.s.plies.map((p) => p.san), g.s.plies.map((p) => p.san));
    if (!r.s.status()) assert.deepEqual(r.s.legalMoves().map(Rules.uci).sort(), g.s.legalMoves().map(Rules.uci).sort());
    if (g.clock) assert.deepEqual(r.clock!.history, g.clock.history);
    if (r.timedOutWhileClosed) { assert.equal(g.s.status(), null); assert.match(r.s.status()!.reason, /^timeout/); closedFlags++; }
    else assert.deepEqual(r.s.status(), g.s.status());
  }
  assert.ok(flagged > 5, 'inclui partidas perdidas por tempo durante o jogo: ' + flagged);
  assert.ok(closedFlags > 0, 'inclui partidas perdidas por tempo com o app fechado: ' + closedFlags);
});

test('4D: texto do tempo fechado', () => {
  assert.equal(closedLabel(20_000), 'menos de 1 min');
  assert.equal(closedLabel(3 * MIN), '3 min');
  assert.equal(closedLabel(125 * MIN), '2 h 5 min');
  assert.equal(closedLabel(120 * MIN), '2 h');
  assert.equal(closedLabel(49 * 60 * MIN), '2 dias');
});

test('4D: cópia instantânea × banco — vale a mais nova; "Nova partida" e partida descartada não voltam', () => {
  const st = (id: string, rev: number, date = 1) => ({ v: 1, id, rev, date });
  const none = { state: null, clearedId: null };
  // banco em dia
  assert.equal(pickNewest({ state: st('a', 5), clearedId: null }, { state: st('a', 5), clearedId: null }).from, 'db');
  // o app fechou antes de o banco gravar o último lance: a cópia instantânea é mais nova
  assert.equal(pickNewest({ state: st('a', 5), clearedId: null }, { state: st('a', 6), clearedId: null }).from, 'quick');
  // cópia instantânea mais velha (outra aba avançou no banco): vale o banco
  assert.equal(pickNewest({ state: st('a', 7), clearedId: null }, { state: st('a', 6), clearedId: null }).from, 'db');
  // partida nova ainda não chegou ao banco
  assert.equal(pickNewest({ state: st('a', 9, 1), clearedId: null }, { state: st('b', 1, 2), clearedId: null }).from, 'quick');
  assert.equal(pickNewest({ state: st('b', 1, 2), clearedId: null }, { state: st('a', 9, 1), clearedId: null }).from, 'db');
  // banco vazio (1ª gravação interrompida): usa a cópia
  assert.equal(pickNewest(none, { state: st('a', 1), clearedId: null }).from, 'quick');
  // "Nova partida" ainda não chegou ao banco: a partida encerrada não volta e o banco é limpo
  assert.deepEqual(pickNewest({ state: st('a', 4), clearedId: null }, { state: null, clearedId: 'a' }), { state: null, from: null, clearDb: true });
  // banco já encerrou a partida; a cópia velha não a ressuscita
  assert.equal(pickNewest({ state: null, clearedId: 'a' }, { state: st('a', 4), clearedId: null }).state, null);
  // nada guardado
  assert.equal(pickNewest(none, none).state, null);
  // cópia instantânea danificada: o banco decide
  assert.equal(pickNewest({ state: st('a', 2), clearedId: null }, { state: 'lixo', clearedId: null }).from, 'db');
});
