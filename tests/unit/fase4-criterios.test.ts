// Etapa 4F: os dois critérios de conclusão da Fase 4 que ainda não tinham teste próprio.
// 1) Relógio com erro de no máximo 0,1 s em 60 s de jogo REAL (hora de verdade, lances com incremento,
//    "tiques" irregulares e o app travado por 1,5 s, como num celular lento).
// 2) PGN aceito por outro programa: partidas sorteadas pelo próprio Stockfish 18 (lances da lista dele), exportadas
//    pelo app e lidas de volta; o Stockfish confere cada lance, um por um, e a posição final.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ChessClock, timeControlById } from '../../src/modules/clock/index.ts';
import { GameSession } from '../../src/modules/game/index.ts';
import { readPgn, writeRecord, writeRecords } from '../../src/modules/pgn/index.ts';
import { START_FEN } from '../../src/modules/rules/index.ts';
import type { GameRecord } from '../../src/modules/storage/types.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('critério da Fase 4: relógio com erro ≤ 0,1 s em 60 s de jogo real, com incremento em cada lance', { timeout: 120_000 }, async () => {
  const control = timeControlById('3+2')!;
  const c = new ChessClock(control);                 // hora real (Date.now)
  c.move(); c.move();                                 // 1º lance de cada lado: não gasta tempo, mas ganha incremento
  // o que o relógio deveria mostrar, calculado à parte pela hora real
  const expected = { w: control.baseMs + control.incrementMs, b: control.baseMs + control.incrementMs };
  let side: 'w' | 'b' = 'w', turnStart = Date.now(), moves = 0, checks = 0, worst = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 60_000) {
    await sleep(23 + (checks % 7) * 41);              // verificações irregulares (23 a 269 ms)
    if (checks === 40) { const b = Date.now(); while (Date.now() - b < 1_500) { /* app travado */ } }
    c.check(); checks++;
    const live = expected[side] - (Date.now() - turnStart);
    worst = Math.max(worst, Math.abs(c.remaining(side) - live));
    if (Date.now() - turnStart >= 2_500 + (moves % 4) * 900) {   // um lance a cada 2,5 a 5,2 s
      const r = c.move();
      const now = Date.now();
      assert.ok(r.ok, 'lance aceito');
      expected[side] += -(now - turnStart) + control.incrementMs;
      worst = Math.max(worst, Math.abs(r.remainingMs - expected[side]));
      side = side === 'w' ? 'b' : 'w'; turnStart = now; moves++;
    }
  }
  const real = Date.now() - t0;
  for (const s of ['w', 'b'] as const) {
    const want = s === side ? expected[s] - (Date.now() - turnStart) : expected[s];
    const err = Math.abs(c.remaining(s) - want);
    assert.ok(err <= 100, `${s}: relógio ${c.remaining(s)} ms × esperado ${want} ms (erro ${err} ms)`);
  }
  assert.ok(real >= 60_000 && moves >= 12, `${moves} lances em ${(real / 1000).toFixed(1)} s`);
  assert.ok(worst <= 100, `maior erro durante a partida: ${worst} ms`);
  console.log(`  60 s reais: ${moves} lances com incremento de 2 s, ${checks} verificações, maior erro ${worst} ms`);
});

// ---------- Stockfish como leitor independente ----------

const ENGINE = fileURLToPath(new URL('../../public/engine/stockfish-18-lite-single.js', import.meta.url));
const GAMES = Number(process.env.PGN_SF_GAMES ?? 1000);

function stockfish() {
  const cp = spawn(process.execPath, [ENGINE], { stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '';
  let waiting: { until: (l: string) => boolean; done: (lines: string[]) => void } | null = null;
  let acc: string[] = [];
  cp.stdout.setEncoding('utf8');
  cp.stdout.on('data', (d: string) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      acc.push(line);
      if (waiting?.until(line)) { const w = waiting; waiting = null; const a = acc; acc = []; w.done(a); }
    }
  });
  const ask = (cmd: string, until: (l: string) => boolean) => new Promise<string[]>((res) => { acc = []; waiting = { until, done: res }; cp.stdin.write(cmd); });
  return {
    /** lances legais (formato UCI) depois de `moves` a partir da posição inicial */
    async legal(moves: string[]): Promise<string[]> {
      const lines = await ask(`position startpos${moves.length ? ' moves ' + moves.join(' ') : ''}\ngo perft 1\n`, (l) => l.startsWith('Nodes searched'));
      return lines.filter((l) => /^[a-h][1-8][a-h][1-8][qrbn]?: \d+$/.test(l)).map((l) => l.split(':')[0]);
    },
    /** FEN da posição depois de `moves`, escrito pelo próprio Stockfish (comando "d") */
    async fen(moves: string[]): Promise<string> {
      const lines = await ask(`position startpos${moves.length ? ' moves ' + moves.join(' ') : ''}\nd\n`, (l) => l.startsWith('Checkers:'));
      return (lines.find((l) => l.startsWith('Fen:')) ?? '').slice(4).trim();
    },
    quit() { cp.stdin.end(); cp.kill(); }
  };
}
function rng(seed: number) { return () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }; }

const sf = stockfish();
after(() => sf.quit());

test(`critério da Fase 4: ${GAMES} partidas exportadas em PGN são lidas lance a lance pelo Stockfish 18 sem erro`, { timeout: 30 * 60_000 }, async () => {
  const rand = rng(20261216);
  const records: GameRecord[] = [];
  const truth: string[][] = [];
  let plies = 0, promotions = 0, castles = 0;
  for (let gi = 0; gi < GAMES; gi++) {
    // partida sorteada a partir da lista de lances do PRÓPRIO Stockfish
    const ucis: string[] = [];
    const s = new GameSession();
    const len = 10 + Math.floor(rand() * 110);
    for (let k = 0; k < len && !s.status(); k++) {
      const legal = await sf.legal(ucis);
      if (!legal.length) break;
      const special = legal.filter((u) => u.length === 5 || u === 'e1g1' || u === 'e1c1' || u === 'e8g8' || u === 'e8c8');
      const u = special.length && rand() < 0.4 ? special[Math.floor(rand() * special.length)] : legal[Math.floor(rand() * legal.length)];
      assert.ok(s.makeUci(u), `o app aceita o lance ${u} do Stockfish (partida ${gi + 1})`);
      if (u.length === 5) promotions++; if (/^e[18][gc][18]$/.test(u)) castles++;
      ucis.push(u);
    }
    const rec = s.toRecord('jogo-sf-' + gi, gi % 2 ? 'b' : 'w', 'casual', Date.UTC(2026, 0, 1) + gi * 60_000);
    records.push({ ...rec, result: rec.result ?? '*' });
    truth.push(ucis);
  }
  // exportadas num arquivo só (como o "Exportar todas") e também uma a uma
  const file = readPgn(writeRecords(records, { userName: 'Bruno' }));
  assert.equal(file.games.length, GAMES, 'todas as partidas lidas do arquivo');
  for (let gi = 0; gi < GAMES; gi++) {
    const g = file.games[gi];
    assert.equal(g.status, 'ok', `partida ${gi + 1}: ${g.error ?? ''}`);
    const read = g.moves.map((m) => m.uci);
    assert.deepEqual(read, truth[gi], `partida ${gi + 1}: os lances lidos do PGN são os sorteados pelo Stockfish`);
    // o Stockfish lê a partida lance a lance: cada lance tem que estar na lista de lances legais dele
    for (let k = 0; k < read.length; k++) {
      const legal = await sf.legal(read.slice(0, k));
      assert.ok(legal.includes(read[k]), `partida ${gi + 1}, lance ${k + 1} (${g.moves[k].san}) aceito pelo Stockfish`);
      plies++;
    }
    // posição final: a do Stockfish é a mesma que o app calcula ao ler o PGN
    const end = new GameSession(START_FEN, read).fen;
    assert.equal(await sf.fen(read), end, `partida ${gi + 1}: posição final igual`);
    if (gi < 50) assert.deepEqual(readPgn(writeRecord(records[gi])).games[0].moves.map((m) => m.uci), truth[gi]);
  }
  console.log(`  ${GAMES} partidas, ${plies} lances conferidos pelo Stockfish; promoções: ${promotions}; roques: ${castles}`);
  assert.ok(promotions > 0 && castles > 0, 'cobriu promoções e roques');
});
