// Etapa 4B: o núcleo do relógio dentro do app MONTADO, no navegador de verdade.
// 1) precisão com a hora real e a aba lenta; 2) fechar o navegador por completo e reabrir SEM internet:
// o tempo que passou com o app fechado é descontado, e a perda por tempo é detectada ao reabrir.
// (A tela do relógio é da 4C e a gravação da partida no banco é da 4D; aqui o estado vai num localStorage de teste.)
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('4B: relógio preciso com o processador 4× mais lento', async ({ page }) => {
  await page.goto('./?teste=1');
  await expect(page.getByTestId('go-play')).toBeVisible({ timeout: 30_000 });
  const cdp = await page.context().newCDPSession(page).catch(() => null);
  await cdp?.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const r = await page.evaluate(async () => {
    const C = window.__xadrezTeste!.clock;
    const c = new C.ChessClock(C.timeControlById('3+2')!);
    c.move(); c.move();
    const t0 = performance.now();
    while (performance.now() - t0 < 4_000) {
      await new Promise((res) => setTimeout(res, 50));
      const b = performance.now(); while (performance.now() - b < 30) { /* página ocupada */ }
      c.check();
    }
    const real = performance.now() - t0, used = 182_000 - c.remaining('w');
    const mv = c.move();
    return { real, used, ok: mv.ok, after: mv.ok ? mv.remainingMs : -1 };
  });
  expect(Math.abs(r.used - r.real), `relógio ${r.used} ms × real ${r.real} ms`).toBeLessThanOrEqual(100);
  expect(r.ok).toBe(true);
  expect(Math.abs(r.after - (182_000 - r.real + 2_000))).toBeLessThanOrEqual(100);   // incremento de 2 s somado
});

test('4B: fechar o navegador e reabrir sem internet — o tempo continua correndo e a perda por tempo é detectada', async ({}, info) => {
  test.setTimeout(150_000);
  const { baseURL, viewport, isMobile, hasTouch, userAgent, deviceScaleFactor } = info.project.use;
  const opts = { baseURL, viewport, isMobile, hasTouch, userAgent, deviceScaleFactor };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xadrez-relogio-'));

  // 1º uso, com internet: app guardado para uso offline
  let ctx = await chromium.launchPersistentContext(dir, opts);
  let page = ctx.pages()[0] ?? await ctx.newPage();
  await page.goto('./?teste=1');
  await expect(page.getByTestId('go-play')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(async () => page.evaluate(async () => {
    let html = false;
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (new URL(r.url).pathname.endsWith('index.html')) html = true;
    return html;
  }), { timeout: 60_000 }).toBe(true);

  // sem internet, duas partidas em andamento: A (brancas pensando há 1 s) e B (brancas pensando há 58 s, com 1+0)
  await ctx.setOffline(true);
  const closedAt = await page.evaluate(() => {
    const C = window.__xadrezTeste!.clock;
    const a = new C.ChessClock(C.timeControlById('5+3')!, 'w', () => Date.now() - 1_000);
    a.move(); a.move();
    const b = new C.ChessClock(C.timeControlById('1+0')!, 'w', () => Date.now() - 58_000);
    b.move(); b.move();
    localStorage.setItem('teste-4b', JSON.stringify({ a: a.snapshot(), b: b.snapshot() }));
    return Date.now();
  });
  await ctx.close();                                   // fecha o navegador inteiro
  await new Promise((r) => setTimeout(r, 3_000));      // 3 s com o app fechado

  // 2º uso: reabre SEM internet
  ctx = await chromium.launchPersistentContext(dir, { ...opts, offline: true });
  page = ctx.pages()[0] ?? await ctx.newPage();
  const online = await page.evaluate(async () => { try { await fetch('https://example.com', { mode: 'no-cors' }); return true; } catch { return false; } });
  expect(online, 'o teste precisa estar mesmo sem internet').toBe(false);
  await page.goto('./?teste=1');
  await expect(page.getByTestId('go-play')).toBeVisible({ timeout: 30_000 });
  const r = await page.evaluate(() => {
    const C = window.__xadrezTeste!.clock;
    const saved = JSON.parse(localStorage.getItem('teste-4b')!);
    const a = C.ChessClock.restore(saved.a), b = C.ChessClock.restore(saved.b);
    const now = Date.now();
    return { now, aLeft: a.remaining('w'), aSince: saved.a.runningSince as number, aRunning: a.running,
      bFlag: b.flagged, bSince: saved.b.runningSince as number, bLeft: b.remaining('w'), bMove: b.move().ok,
      bResult: C.timeoutResult('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'w') };
  });
  expect(r.now - closedAt).toBeGreaterThanOrEqual(3_000);
  // A: 5 min + 3 s de incremento do 1º lance, menos tudo o que passou desde que o relógio começou (inclusive fechado)
  expect(r.aRunning).toBe(true);
  expect(Math.abs(r.aLeft - (303_000 - (r.now - r.aSince)))).toBeLessThanOrEqual(5);
  expect(303_000 - r.aLeft).toBeGreaterThanOrEqual(4_000);   // 1 s antes de fechar + ≥ 3 s fechado
  // B: o minuto acabou enquanto o app estava fechado
  expect(r.bFlag).toEqual({ side: 'w', at: r.bSince + 60_000 });
  expect(r.bLeft).toBe(0);
  expect(r.bMove).toBe(false);
  expect(r.bResult).toEqual({ result: '0-1', reason: 'timeout' });
  await ctx.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
