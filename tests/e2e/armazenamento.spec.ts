// Etapa 2A: testes do armazenamento no IndexedDB REAL do navegador.
// Usam os ganchos de teste (endereço com ?teste=1), que ficam desligados no uso normal.
import { test, expect, type Page } from '@playwright/test';

type Api = { storage: typeof import('../../src/modules/storage/index.ts'); closeDb: () => Promise<void> };
declare global { interface Window { __xadrezTeste?: Api } }

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

async function fresh(page: Page) {
  await page.goto('./?teste=1');
  await expect(page.getByTestId('storage-card').locator('.status')).toHaveText(/Pronto|Falhou/, { timeout: 30_000 });
  await page.evaluate(async () => {
    await window.__xadrezTeste!.closeDb();
    localStorage.clear();
    await new Promise<void>((res, rej) => { const r = indexedDB.deleteDatabase('xadrez'); r.onsuccess = () => res(); r.onerror = () => rej(r.error); r.onblocked = () => res(); });
  });
}

test('backup restaura também as configurações', async ({ page }) => {
  await fresh(page);
  const r = await page.evaluate(async (fen) => {
    const s = window.__xadrezTeste!.storage;
    await s.saveSettings({ tema: 'escuro', voz: true });
    await s.saveGame({ kind: 'game', id: 'g1', date: 1, startFen: fen, moves: [], userColor: 'w' });
    const text = await s.exportBackup();
    await s.saveSettings({});
    const res = await s.importBackup(text);
    return { res, settings: await s.getSettings() };
  }, START);
  expect(r.res).toMatchObject({ ok: true, settingsRestored: true });
  expect(r.settings).toEqual({ tema: 'escuro', voz: true });
});

test('falha no meio da importação não grava nada', async ({ page }) => {
  await fresh(page);
  const r = await page.evaluate(async (fen) => {
    const s = window.__xadrezTeste!.storage;
    const backup = JSON.stringify({ format: 'xadrez-backup', version: 1, exportedAt: '', app: 't', games: [{ kind: 'game', id: 'a', date: 1, startFen: fen, moves: [], userColor: 'w' }], progress: null, settings: { x: 1 }, reports: [{ id: 'r', date: 1 }] });
    const orig = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...a: unknown[]) {
      if (this.name === 'reports') throw new DOMException('falha simulada', 'DataError');
      return (orig as (...x: unknown[]) => IDBRequest).apply(this, a);
    } as typeof orig;
    let erro = '';
    try { await s.importBackup(backup); } catch (e) { erro = String(e); }
    IDBObjectStore.prototype.put = orig;
    return { erro, games: (await s.listGames()).length, settings: await s.getSettings() };
  }, START);
  expect(r.erro).not.toBe('');
  expect(r.games).toBe(0);
  expect(r.settings).toEqual({});
});

test('migração chamada duas vezes ao mesmo tempo não duplica', async ({ page }) => {
  await fresh(page);
  const r = await page.evaluate(async (fen) => {
    localStorage.setItem('xadrez-treinador-v1', JSON.stringify([{ kind: 'game', id: 'v6', date: 1, startFen: fen, moves: [{ uci: 'e2e4', san: 'e4' }], userColor: 'w' }]));
    const s = window.__xadrezTeste!.storage;
    const [a, b] = await Promise.all([s.migrateFromV6(), s.migrateFromV6()]);
    const again = await s.migrateFromV6();
    return { a: a.games, b: b.games, again: again.done, games: (await s.listGames()).length };
  }, START);
  expect(r).toEqual({ a: 1, b: 1, again: false, games: 1 });
});

test('aviso de espaço quase acabando aparece na tela', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { estimate: async () => ({ usage: 95 * 1048576, quota: 100 * 1048576 }), persisted: async () => false, persist: async () => false } });
  });
  await page.goto('./');
  await expect(page.getByTestId('low-space')).toBeVisible({ timeout: 30_000 });
});
