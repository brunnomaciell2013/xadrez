// Etapa 3F (item 17): teste REAL de fechar o app e reabrir sem internet.
// Usa um perfil de navegador guardado em disco: o navegador é fechado por completo e aberto de novo,
// já sem rede, como acontece quando a pessoa fecha o app e abre mais tarde num lugar sem internet.
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('fechar e reabrir sem internet: app, Stockfish e partidas salvas funcionam', async ({}, info) => {
  test.setTimeout(180_000);
  const { baseURL, viewport, isMobile, hasTouch, userAgent, deviceScaleFactor } = info.project.use;
  const opts = { baseURL, viewport, isMobile, hasTouch, userAgent, deviceScaleFactor };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xadrez-perfil-'));

  // 1º uso, com internet: abre, espera o modo offline ficar pronto e salva uma partida
  let ctx = await chromium.launchPersistentContext(dir, opts);
  let page = ctx.pages()[0] ?? await ctx.newPage();
  await page.goto('./?teste=1');
  await expect(page.getByTestId('engine-card').locator('.status')).toHaveText(/Pronto: Stockfish 18/, { timeout: 60_000 });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(async () => page.evaluate(async () => {
    let wasm = false;
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (new URL(r.url).pathname.endsWith('.wasm')) wasm = true;   // o Workbox acrescenta ?__WB_REVISION__=…
    return wasm;
  }), { timeout: 60_000, message: 'o motor (.wasm) precisa estar guardado no aparelho' }).toBe(true);
  await page.evaluate(async () => {
    await window.__xadrezTeste!.storage.saveGame({ kind: 'game', id: 'offline-1', date: Date.now(), startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: [{ uci: 'e2e4', san: 'e4' }], userColor: 'w', result: '*' });
  });
  await ctx.close();   // fecha o navegador inteiro

  // 2º uso: reabre SEM internet
  ctx = await chromium.launchPersistentContext(dir, { ...opts, offline: true });
  page = ctx.pages()[0] ?? await ctx.newPage();
  const online = await page.evaluate(async () => { try { await fetch('https://example.com', { mode: 'no-cors' }); return true; } catch { return false; } });
  expect(online, 'o teste precisa estar mesmo sem internet').toBe(false);
  await page.goto('./');
  await expect(page.getByTestId('go-play')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('engine-card').locator('.status')).toHaveText(/Pronto: Stockfish 18/, { timeout: 60_000 });
  await expect(page.getByTestId('storage-card').locator('.status')).toHaveText(/Pronto: 1 /);
  await expect(page.getByTestId('last-game')).toBeVisible();
  // análise e partida contra o computador sem internet
  await page.getByTestId('last-game').getByRole('button').click();
  await expect(page.getByTestId('line-3')).toBeVisible({ timeout: 30_000 });
  await page.locator('a.item[href="#/jogar"]').click();
  await page.getByTestId('start-game').click();
  await page.locator('[data-sq="e2"]').click(); await page.locator('[data-sq="e4"]').click();
  await expect(page.locator('.mv')).toHaveCount(2, { timeout: 30_000 });
  await ctx.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
