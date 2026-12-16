// Fase 5, etapa 5A — mede os níveis do computador. Não é um teste automático (leva minutos).
// Uso:  node tests/unit/calibracao/medir-niveis.ts [--partidas 20] [--pares iniciante:casual,...] [--saida arquivo.json]
// Cada par joga as aberturas de OPENINGS com as duas cores. Roda 2 partidas ao mesmo tempo (2 processadores).
import { writeFileSync } from 'node:fs';
import { LEVELS, levelById } from '../../../src/modules/game/index.ts';
import { newEngine, playGame, scoreStats, OPENINGS, type GameResult } from './partidas.ts';

const arg = (k: string, d: string) => { const i = process.argv.indexOf('--' + k); return i >= 0 ? process.argv[i + 1] : d; };
const perPair = Number(arg('partidas', '20'));
const pairs = arg('pares', LEVELS.slice(1).map((l, i) => `${LEVELS[i].id}:${l.id}`).join(','))
  .split(',').map((p) => p.split(':').map((id) => levelById(id)));
const out = arg('saida', '');
const workers = Number(arg('paralelo', '2'));

interface Job { a: string; b: string; white: string; black: string; opening: number }
const jobs: Job[] = [];
for (const [a, b] of pairs) {
  for (let i = 0; i < perPair; i++) {
    const op = Math.floor(i / 2) % OPENINGS.length;
    const swap = i % 2 === 1;
    jobs.push({ a: a.id, b: b.id, white: swap ? b.id : a.id, black: swap ? a.id : b.id, opening: op });
  }
}

const results: (GameResult & { pair: string })[] = [];
const t0 = Date.now();
let next = 0;
async function worker() {
  const eng = { w: newEngine(), b: newEngine(), ref: newEngine() };
  await Promise.all([eng.w.start(30000), eng.b.start(30000), eng.ref.start(30000)]);
  while (next < jobs.length) {
    const j = jobs[next++];
    const g = await playGame(levelById(j.white), levelById(j.black), OPENINGS[j.opening], eng);
    results.push({ ...g, pair: `${j.a}:${j.b}` });
    process.stdout.write(`[${results.length}/${jobs.length}] ${g.white} × ${g.black} (${g.opening}) ${g.result} ${g.reason} ${g.plies} meios-lances · ${Math.round((Date.now() - t0) / 1000)} s\n`);
  }
  eng.w.quit(); eng.b.quit(); eng.ref.quit();
}
await Promise.all(Array.from({ length: workers }, worker));

// ---------- resumo ----------
const pct = (x: number) => (100 * x).toFixed(1).replace('.', ',') + '%';
const num = (x: number, d = 0) => x.toFixed(d).replace('.', ',');
console.log(`\nTempo total: ${Math.round((Date.now() - t0) / 1000)} s, ${results.length} partidas\n`);

console.log('| Par (A × B) | Partidas | A vence | Empates | B vence | Pontos de B | Diferença estimada (B − A) |');
console.log('| --- | --- | --- | --- | --- | --- | --- |');
const pairRows = pairs.map(([a, b]) => {
  const gs = results.filter((r) => r.pair === `${a.id}:${b.id}`);
  let bw = 0, d = 0, aw = 0;
  for (const g of gs) {
    if (g.result === '1/2-1/2') d++;
    else if ((g.result === '1-0') === (g.white === b.id)) bw++; else aw++;
  }
  const st = scoreStats(bw, d, aw);
  const diff = st.score >= 1 ? 'acima de +1200 (B venceu todas)' : st.score <= 0 ? 'abaixo de −1200 (A venceu todas)' : `${num(st.elo)} (de ${num(st.eloLow)} a ${num(st.eloHigh)})`;
  console.log(`| ${a.label} × ${b.label} | ${st.n} | ${aw} | ${d} | ${bw} | ${pct(st.score)} | ${diff} |`);
  return { pair: `${a.id}:${b.id}`, aWins: aw, draws: d, bWins: bw, ...st };
});

console.log('\n| Nível | Lances medidos | Perda média (centipeões) | Imprecisões | Erros | Capivaradas | Capivaradas por partida | Tempo médio por lance |');
console.log('| --- | --- | --- | --- | --- | --- | --- | --- |');
const levelRows = LEVELS.map((l) => {
  const ms = results.flatMap((r) => r.moves.filter((m) => m.level === l.id));
  const games = results.filter((r) => r.white === l.id || r.black === l.id).length;
  if (!ms.length) return null;
  const c = (q: string) => ms.filter((m) => m.q === q).length;
  const row = {
    level: l.id, moves: ms.length, games,
    acpl: ms.reduce((s, m) => s + m.loss, 0) / ms.length,
    imprecisao: c('imprecisao') / ms.length, erro: c('erro') / ms.length, capivarada: c('capivarada') / ms.length,
    capivaradasPorPartida: c('capivarada') / games,
    msMedio: ms.reduce((s, m) => s + m.ms, 0) / ms.length
  };
  console.log(`| ${l.label} | ${row.moves} | ${num(row.acpl)} | ${pct(row.imprecisao)} | ${pct(row.erro)} | ${pct(row.capivarada)} | ${num(row.capivaradasPorPartida, 1)} | ${num(row.msMedio)} ms |`);
  return row;
}).filter(Boolean);

const reasons: Record<string, number> = {};
for (const r of results) reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
console.log('\nComo as partidas terminaram:', JSON.stringify(reasons));

if (out) writeFileSync(out, JSON.stringify({ date: new Date().toISOString(), perPair, pairs: pairRows, levels: levelRows, reasons, games: results }, null, 1));
