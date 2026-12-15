// Fase 2: confirma no navegador que as fundações funcionam (motor, armazenamento, migração, celular, offline).
import { test, expect } from '@playwright/test';

const V6_GAME = { kind: 'game', id: 'v6-teste', date: 1731600000000, startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: [{ uci: 'e2e4', san: 'e4' }, { uci: 'e7e5', san: 'e5' }], userColor: 'w', result: '0-1', summary: { acc: 81.5, rating: 620 } };

test('Stockfish 18 carrega e responde', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('engine-card').locator('.status')).toHaveText(/Pronto: Stockfish 18/, { timeout: 60_000 });
  await expect(page.getByTestId('engine-detail')).toContainText('melhor lance', { timeout: 30_000 });
});

test('dados da versão 6 são migrados uma vez, sem apagar os originais', async ({ page }) => {
  await page.goto('./');
  await page.evaluate((g) => { localStorage.setItem('xadrez-treinador-v1', JSON.stringify([g])); indexedDB.deleteDatabase('xadrez'); }, V6_GAME);
  await page.reload();
  await expect(page.getByTestId('migration')).toContainText('1 partidas', { timeout: 30_000 });
  await page.reload();
  await expect(page.getByTestId('migration')).toContainText('já feita', { timeout: 30_000 });
  expect(await page.evaluate(() => localStorage.getItem('xadrez-treinador-v1'))).not.toBeNull();
});

test('falta de espaço gera aviso em vez de perder a partida calada', async ({ page }) => {
  // o botão de diagnóstico só aparece no modo de teste (etapa 3F)
  await page.goto('./?teste=1');
  await expect(page.getByTestId('storage-card').locator('.status')).toHaveText(/Pronto/, { timeout: 30_000 });
  await page.evaluate(() => { IDBObjectStore.prototype.put = function () { throw new DOMException('cheio', 'QuotaExceededError'); }; });
  await page.getByRole('button', { name: 'Salvar partida de teste' }).click();
  await expect(page.getByRole('status')).toContainText('Sem espaço');
});

test('nenhuma rolagem lateral', async ({ page }) => {
  await page.goto('./');
  const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(sw).toBeLessThanOrEqual(iw);
});

test('abre sem internet depois do primeiro acesso', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('engine-card').locator('.status')).toHaveText(/Pronto: Stockfish 18/, { timeout: 60_000 });
  await context.setOffline(false);
});
