// Etapa 4A: as regras do app conferidas com um juiz independente — o próprio Stockfish 18.
// Em partidas aleatórias, a cada posição, a lista de lances legais do app tem que ser IGUAL à lista
// que o Stockfish dá com "go perft 1". Também conferimos o FEN de volta (a posição que o app escreve).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { newGame, Rules, START_FEN } from '../../src/modules/rules/index.ts';

const ENGINE = fileURLToPath(new URL('../../public/engine/stockfish-18-lite-single.js', import.meta.url));
const GAMES = Number(process.env.ORACLE_GAMES ?? 1000);

function stockfish() {
  const cp = spawn(process.execPath, [ENGINE], { stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '';
  let waiting: ((lines: string[]) => void) | null = null;
  let acc: string[] = [];
  cp.stdout.setEncoding('utf8');
  cp.stdout.on('data', (d: string) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      acc.push(line);
      if (line.startsWith('Nodes searched') && waiting) { const w = waiting; waiting = null; const a = acc; acc = []; w(a); }
    }
  });
  return {
    perft1(fen: string): Promise<string[]> {
      return new Promise((res) => {
        waiting = (lines) => res(lines.filter((l) => /^[a-h][1-8][a-h][1-8][qrbn]?: \d+$/.test(l)).map((l) => l.split(':')[0]).sort());
        cp.stdin.write(`position fen ${fen}\ngo perft 1\n`);
      });
    },
    quit() { cp.stdin.end(); cp.kill(); }
  };
}

/** gerador pseudoaleatório com semente fixa: as mesmas partidas a cada execução */
function rng(seed: number) { return () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }; }

const sf = stockfish();
after(() => sf.quit());

test(`regras: ${GAMES} partidas aleatórias, lances legais idênticos aos do Stockfish 18 em todas as posições`, { timeout: 30 * 60_000 }, async () => {
  const rand = rng(20261215);
  let positions = 0, mates = 0, stalemates = 0, promotions = 0, castles = 0, enPassant = 0;
  for (let gi = 0; gi < GAMES; gi++) {
    const g = newGame(START_FEN);
    for (let ply = 0; ply < 400; ply++) {
      const fen = g.fen();
      const ours = g.moves().map((m) => Rules.uci(m)).sort();
      const theirs = await sf.perft1(fen);
      positions++;
      assert.deepEqual(ours, theirs, `partida ${gi + 1}, lance ${ply + 1}, posição ${fen}`);
      assert.equal(newGame(fen).fen(), fen, 'o app lê e escreve o FEN sem mudar nada');
      const st = g.status();
      if (st) { if (st.reason === 'checkmate') mates++; if (st.reason === 'stalemate') stalemates++; break; }
      const ms = g.moves();
      // prefere lances "interessantes" de vez em quando para cobrir roques, promoções e en passant
      const special = ms.filter((m) => m.promotion || m.flags === 'k' || m.flags === 'q' || m.flags === 'e');
      const m = special.length && rand() < 0.5 ? special[Math.floor(rand() * special.length)] : ms[Math.floor(rand() * ms.length)];
      if (m.promotion) promotions++; if (m.flags === 'k' || m.flags === 'q') castles++; if (m.flags === 'e') enPassant++;
      g.make(m);
    }
  }
  console.log(`  posições conferidas: ${positions}; mates: ${mates}; afogamentos: ${stalemates}; promoções: ${promotions}; roques: ${castles}; en passant: ${enPassant}`);
  assert.ok(promotions > 0 && castles > 0 && enPassant > 0, 'as partidas cobriram promoção, roque e en passant');
});
