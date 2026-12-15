// Testes da migração e do backup (as partes que não precisam do navegador).
// A gravação real no IndexedDB é testada no navegador (tests/e2e e tests/browser).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readLegacy, mergeGames, mergeProgress, LEGACY_KEYS } from '../../src/modules/storage/legacy.ts';
import { buildBackup, readBackup } from '../../src/modules/storage/backup.ts';
import type { GameRecord } from '../../src/modules/storage/types.ts';

const game = (id: string, date: number, extra: Partial<GameRecord> = {}): GameRecord =>
  ({ kind: 'game', id, date, startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: [{ uci: 'e2e4', san: 'e4' }], userColor: 'w', ...extra });

function fakeLs(data: Record<string, unknown>) {
  return { getItem: (k: string) => (k in data ? (typeof data[k] === 'string' ? (data[k] as string) : JSON.stringify(data[k])) : null) };
}

test('migração v6: lê partidas, progresso, configurações e relatos', () => {
  const ls = fakeLs({
    [LEGACY_KEYS.games]: [game('a', 1, { summary: { acc: 80, rating: 600 } }), game('b', 2)],
    [LEGACY_KEYS.meta]: { kind: 'meta', id: 'meta-treino', training: { 'p1': { ok: 2 } }, academy: { done: { 'm1-l1': true } } },
    [LEGACY_KEYS.cfg]: { level: 'iniciante', tutorVoice: true },
    [LEGACY_KEYS.reports]: [{ id: 'r1', date: 5, text: 'erro na aula 3' }]
  });
  const d = readLegacy(ls);
  assert.equal(d.games.length, 2);
  assert.deepEqual(d.games[0].summary, { acc: 80, rating: 600 }, 'análise preservada');
  assert.equal(d.progress?.id, 'progress');
  assert.deepEqual(d.progress?.academy, { done: { 'm1-l1': true } }, 'progresso da Academia preservado');
  assert.equal(d.settings?.level, 'iniciante');
  assert.equal(d.reports.length, 1);
  assert.deepEqual(d.warnings, []);
});

test('migração v6: dado corrompido gera aviso e não derruba o resto', () => {
  const d = readLegacy(fakeLs({ [LEGACY_KEYS.games]: [game('a', 1), { lixo: true }], [LEGACY_KEYS.cfg]: '{quebrado' }));
  assert.equal(d.games.length, 1);
  assert.equal(d.settings, null);
  assert.equal(d.warnings.length, 2);
});

test('migração v6: aparelho sem dados antigos', () => {
  const d = readLegacy(fakeLs({}));
  assert.deepEqual([d.games.length, d.progress, d.settings, d.reports.length], [0, null, null, 0]);
});

test('juntar partidas: sem duplicar e mantendo a versão com análise', () => {
  const r = mergeGames([game('a', 1), game('b', 2)], [game('b', 2, { summary: { acc: 70 } }), game('c', 3)]);
  assert.equal(r.merged.length, 3);
  assert.equal(r.added, 1);
  assert.equal(r.updated, 1);
  assert.deepEqual(r.merged.find((g) => g.id === 'b')?.summary, { acc: 70 });
  assert.deepEqual(r.merged.map((g) => g.id), ['a', 'b', 'c'], 'ordem por data');
});

test('juntar progresso: aula concluída em qualquer lado continua concluída', () => {
  const p = mergeProgress(
    { id: 'progress', training: {}, academy: { done: { l1: true, l2: false }, best: { l1: 3 } } },
    { id: 'progress', training: { x: 1 }, academy: { done: { l2: true, l3: true }, best: { l1: 5 } } }
  );
  assert.deepEqual(p?.academy, { done: { l1: true, l2: true, l3: true }, best: { l1: 5 } });
  assert.deepEqual(p?.training, { x: 1 });
});

test('backup novo: exporta e importa de volta igual', () => {
  const b = buildBackup({ games: [game('a', 1)], progress: { id: 'progress', training: {} }, settings: { theme: 'dark' }, reports: [] });
  const r = readBackup(JSON.stringify(b));
  assert.ok(r.ok);
  if (r.ok) { assert.equal(r.backup.games[0].id, 'a'); assert.equal(r.backup.settings?.theme, 'dark'); }
});

test('backup antigo (versão 6) é aceito', () => {
  const v6 = { app: 'xadrez-com-treinador', version: 2, date: 1, games: [game('a', 1)], meta: { kind: 'meta', training: { t: 1 } } };
  const r = readBackup(JSON.stringify(v6));
  assert.ok(r.ok);
  if (r.ok) { assert.equal(r.backup.games.length, 1); assert.deepEqual(r.backup.progress?.training, { t: 1 }); }
});

test('backup inválido é recusado sem importar nada', () => {
  for (const bad of ['não é json', '{"format":"xadrez-backup","version":9,"games":[]}', '{"format":"xadrez-backup","version":1,"games":[{"x":1}]}', '{"a":1}']) {
    assert.equal(readBackup(bad).ok, false, bad);
  }
});
