// Testes das correções da etapa 2A (as partes que dá para verificar fora do navegador).
// O IndexedDB real é testado no Chrome (tests/e2e/armazenamento.spec.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, closeDb, onDbBlocked } from '../../src/modules/storage/db.ts';
import { isNearlyFull } from '../../src/modules/storage/index.ts';
import { newerGame } from '../../src/modules/storage/legacy.ts';
import { StorageUnavailableError, type GameRecord } from '../../src/modules/storage/types.ts';
import { EngineService } from '../../src/modules/engine/service.ts';
import { limitsFor } from '../../src/modules/engine/limits.ts';
import { toWhite, sideToMove } from '../../src/modules/engine/score.ts';

/** Imita o pedido de abertura do IndexedDB para controlar "bloqueado", "sucesso" e "erro". */
function fakeFactory(script: (r: Record<string, unknown>) => void): IDBFactory {
  return { open: () => { const r: Record<string, unknown> = {}; setTimeout(() => script(r), 1); return r; } } as unknown as IDBFactory;
}
const fakeDb = () => ({ close() {}, onversionchange: null }) as unknown as IDBDatabase;

test('banco bloqueado por outra aba: avisa, espera e abre quando liberar', async () => {
  await closeDb();
  const seen: boolean[] = [];
  const off = onDbBlocked((b) => seen.push(b));
  const db = fakeDb();
  const p = openDb(fakeFactory((r) => {
    (r.onblocked as () => void)();
    setTimeout(() => { r.result = db; (r.onsuccess as () => void)(); }, 10);
  }));
  assert.equal(await p, db, 'abriu depois de liberado (antes desistia na hora)');
  assert.deepEqual(seen, [true, false]);
  off(); await closeDb();
});

test('falha ao abrir o banco não fica "presa": a próxima tentativa abre de novo', async () => {
  await closeDb();
  await assert.rejects(openDb(fakeFactory((r) => { r.error = new Error('falhou'); (r.onerror as () => void)(); })), /falhou/);
  await new Promise((r) => setTimeout(r, 0));
  const db = fakeDb();
  assert.equal(await openDb(fakeFactory((r) => { r.result = db; (r.onsuccess as () => void)(); })), db);
  await closeDb();
});

test('navegador sem IndexedDB: erro claro, que orienta exportar a partida', async () => {
  await closeDb();
  await assert.rejects(openDb(undefined), (e: Error) => e instanceof StorageUnavailableError && /Exporte/.test(e.message));
  await closeDb();
});

test('aviso de espaço: menos de 50 MB livres ou mais de 80% usado', () => {
  assert.equal(isNearlyFull(10, 1000), false);
  assert.equal(isNearlyFull(810, 1000), true, 'mais de 80%');
  assert.equal(isNearlyFull(70, 100), true, 'menos de 50 MB livres');
  assert.equal(isNearlyFull(1, 0), false, 'sem cota conhecida não avisa');
});

const g = (extra: Partial<GameRecord>): GameRecord => ({ kind: 'game', id: 'x', date: 1, startFen: 'f', moves: [], userColor: 'w', ...extra });

test('mesma partida em dois lugares: vence a salva por último', () => {
  assert.equal(newerGame(g({ updatedAt: 5, result: 'antiga' }), g({ updatedAt: 9, result: 'nova' }))?.result, 'nova');
  assert.equal(newerGame(g({ updatedAt: 9, summary: { acc: 90 } }), g({ updatedAt: 5 })), null, 'cópia mais velha não substitui');
  assert.equal(newerGame(g({}), g({ updatedAt: 1 }))?.updatedAt, 1, 'com data vence a sem data');
});

test('partidas sem data (versão 6): vence a mais completa, como antes', () => {
  assert.deepEqual(newerGame(g({}), g({ summary: { acc: 70 } }))?.summary, { acc: 70 });
  assert.equal(newerGame(g({ summary: { acc: 70 } }), g({})), null);
});

class ScriptedWorker {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  sent: string[] = [];
  dieOnGo: boolean;
  constructor(dieOnGo = false) { this.dieOnGo = dieOnGo; }
  postMessage(cmd: string) {
    this.sent.push(cmd);
    const reply = (s: string) => setTimeout(() => this.onmessage?.({ data: s } as MessageEvent), 2);
    if (cmd === 'uci') { reply('id name Roteiro'); reply('uciok'); }
    if (cmd === 'isready') reply('readyok');
    if (cmd.startsWith('go')) {
      if (this.dieOnGo) setTimeout(() => this.onerror?.({ message: 'memória' } as ErrorEvent), 2);
      else { reply('info depth 3 multipv 1 score cp 10 pv e2e4'); reply('bestmove e2e4'); }
    }
  }
  terminate() {}
}

test('motor: várias telas pedindo para iniciar ao mesmo tempo criam UM só motor', async () => {
  let created = 0;
  const eng = new EngineService(() => { created++; return new ScriptedWorker() as never; }, limitsFor({ cores: 6, memoryGB: 8 }));
  const names = await Promise.all([eng.start(), eng.start(), eng.start()]);
  assert.deepEqual(names, ['Roteiro', 'Roteiro', 'Roteiro']);
  assert.equal(created, 1);
  eng.quit();
});

test('motor que quebra no meio: o pedido falha com erro claro e o próximo reinicia sozinho', async () => {
  let n = 0;
  const eng = new EngineService(() => new ScriptedWorker(n++ === 0) as never, limitsFor({}));
  await eng.start();
  const pos = { startFen: 'f', moves: [] };
  await assert.rejects(eng.search(pos, { movetimeMs: 10 }), /parou de funcionar/);
  assert.equal(eng.ready, false);
  const r = await eng.search(pos, { movetimeMs: 10 });
  assert.equal(r.bestmove, 'e2e4');
  assert.equal(eng.restarts, 1);
  assert.equal(n, 2, 'um motor novo foi criado');
  eng.quit();
});

test('nota sempre do ponto de vista das brancas', () => {
  assert.equal(sideToMove('8/8/8/8/8/8/8/8 b - - 0 1'), 'b');
  assert.equal(sideToMove('8/8/8/8/8/8/8/8 w - - 0 1'), 'w');
  assert.deepEqual(toWhite({ cp: 50 }, 'w'), { cp: 50 });
  assert.deepEqual(toWhite({ cp: 50 }, 'b'), { cp: -50 });
  assert.deepEqual(toWhite({ cp: 0 }, 'b'), { cp: 0 });
  assert.deepEqual(toWhite({ mate: 2 }, 'b'), { mate: -2 });
});

test('MultiPV: tempo acabando no meio da rodada não mistura linhas nem repete lance', async () => {
  const { pickLines } = await import('../../src/modules/engine/service.ts');
  const L = (depth: number, multipv: number, mv: string) => ({ depth, multipv, score: { cp: 0 }, pv: [mv] });
  const byDepth = new Map([
    [17, new Map([[1, L(17, 1, 'c7c5')], [2, L(17, 2, 'e7e5')], [3, L(17, 3, 'e7e6')]])],
    [18, new Map([[1, L(18, 1, 'e7e5')]])]           // rodada 18 interrompida: só a 1ª linha chegou
  ]);
  const r = pickLines(byDepth, 3);
  assert.deepEqual(r.map((l) => l.pv[0]), ['c7c5', 'e7e5', 'e7e6'], 'usa a rodada 17, que está completa');
  assert.deepEqual(pickLines(new Map([[5, new Map([[1, L(5, 1, 'a')]])], [4, new Map([[1, L(4, 1, 'a')], [2, L(4, 2, 'b')]])]]), 3).map((l) => l.pv[0]), ['a', 'b']);
});
