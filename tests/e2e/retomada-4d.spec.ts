// Etapa 4D: retomada da partida depois de fechar o app ou atualizar a página, no app de verdade
// (computador, celular Android e tamanho de iPhone). Com e sem relógio, pausada, contra o computador,
// encerrada por tempo, fechamento inesperado, duas abas, partida nova sem misturar e dados danificados.
import { test, expect, chromium, type Page, type BrowserContext } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

async function setup(page: Page, o: { tc?: string; color?: 'w' | 'b'; level?: string } = {}) {
  await page.goto('./?teste=1#/jogar');
  if (o.color) await page.locator(`[data-color="${o.color}"]`).click();
  if (o.tc) await page.locator(`[data-tc="${o.tc}"]`).click();
  await page.locator(`[data-level="${o.level ?? 'iniciante'}"]`).click();
  await page.getByTestId('start-game').click();
}
async function move(page: Page, a: string, b: string) { await page.locator(`[data-sq="${a}"]`).click(); await page.locator(`[data-sq="${b}"]`).click(); }
async function yourTurn(page: Page) { await expect(page.getByTestId('game-status')).toContainText('Sua vez', { timeout: 30_000 }); }
const info = (page: Page) => page.evaluate(() => window.__xadrezTeste!.play.info());
const ms = async (page: Page, side: 'w' | 'b') => Number(await page.getByTestId(`clock-${side}`).getAttribute('data-ms'));
/**
 * Lance do usuário que é sempre legal: o pedido, se a resposta do computador permitir; senão (por exemplo,
 * ele deu xeque com ...Bb4+ ou ...Qa5+ depois de 2. d4), outro lance legal. Espera o lance E a resposta do
 * computador pela contagem de lances — o texto "Sua vez" já estava na tela antes do lance e não prova nada.
 * (Correção de 15/12/2026: o teste falhava em ~10% das vezes porque Cf3 era ilegal em xeque; o app estava certo.)
 */
async function moveThenReply(page: Page, from: string, to: string) {
  const i = (await info(page))!;
  const u = i.legal.includes(from + to) ? from + to : i.legal.find((x) => x.length === 4)!;
  await move(page, u.slice(0, 2), u.slice(2, 4));
  await expect.poll(async () => (await info(page))!.plies, { timeout: 30_000 }).toBe(i.plies + 2);
  await yourTurn(page);
}
/** abre o app de novo, numa aba nova do mesmo navegador (mesmos dados guardados) */
async function reopen(ctx: BrowserContext, hash = '#/jogar'): Promise<Page> {
  const p = await ctx.newPage();
  await p.goto('./?teste=1' + hash);
  return p;
}
/** espera a partida retomada aparecer */
async function restored(page: Page) {
  await page.waitForFunction(() => !!window.__xadrezTeste?.play.info(), null, { timeout: 30_000 });
  return (await info(page))!;
}
/** grava algo direto na gaveta da partida em andamento (para simular dado danificado) */
async function putSlot(page: Page, value: unknown) {
  await page.evaluate((v) => new Promise<void>((res, rej) => {
    const r = indexedDB.open('xadrez');
    r.onsuccess = () => { const tx = r.result.transaction('system', 'readwrite'); tx.objectStore('system').put(v, 'active-game'); tx.oncomplete = () => { r.result.close(); res(); }; tx.onerror = () => rej(tx.error); };
    r.onerror = () => rej(r.error);
  }), value);
}

test('4D: sem relógio — atualizar a página mantém lances, posição, vez, nível, cor e lado virado; a partida segue sem lance repetido', async ({ page }) => {
  await setup(page, { level: 'casual' });
  await move(page, 'e2', 'e4'); await yourTurn(page);
  await move(page, 'd2', 'd4'); await yourTurn(page);
  await page.getByTestId('flip').click();
  const before = (await info(page))!;
  expect(before.plies).toBe(4);
  await page.reload();
  const after = await restored(page);
  expect(after.fen).toBe(before.fen);
  expect(after.plies).toBe(4);
  expect(after.id).toBe(before.id);
  expect(after.level).toBe('casual');
  expect(after.user).toBe('w');
  expect(after.bottom).toBe('b');                                       // virado continua virado
  await expect(page.getByTestId('resume-note')).toContainText('Partida retomada');
  await expect(page.getByTestId('movelist')).toContainText('e4');
  await expect(page.getByTestId('player-top')).toContainText('Você');      // virado: você em cima
  await yourTurn(page);
  await page.waitForTimeout(1500);
  expect((await info(page))!.plies, 'o computador não jogou de novo').toBe(4);
  await moveThenReply(page, 'g1', 'f3');
  expect((await info(page))!.plies).toBe(6);
  await expect(page.getByTestId('resume-note')).toHaveCount(0);           // o aviso some depois do próximo lance
  // a partida salva tem os mesmos lances (uma só, sem cópias)
  const games = await page.evaluate(() => window.__xadrezTeste!.storage.listGames());
  const mine = games.filter((g) => g.id === after.id);
  expect(mine).toHaveLength(1);
  expect(mine[0].moves).toHaveLength(6);
});

test('4D: com relógio — fechar o app (aba) e reabrir desconta o tempo em que ficou fechado', async ({ page, context }) => {
  await setup(page, { tc: '3+2' });
  await move(page, 'e2', 'e4'); await yourTurn(page);                   // agora o relógio das brancas corre
  await page.waitForTimeout(1000);
  const snap = (await info(page))!.clock!;
  await page.close();
  await new Promise((r) => setTimeout(r, 3000));                         // 3 s com o app fechado
  const p2 = await reopen(context);
  const i = await restored(p2);
  expect(i.clock!.control.id).toBe('3+2');
  expect(i.plies).toBe(2);
  const expected = snap.remaining.w - (Date.now() - snap.runningSince!);
  const w = await ms(p2, 'w');
  expect(Math.abs(w - expected)).toBeLessThanOrEqual(800);
  expect(182_000 - w, 'gastou pelo menos o tempo fechado').toBeGreaterThanOrEqual(4000);
  expect(await ms(p2, 'b')).toBe(182_000);                               // o do computador não andou
  await expect(p2.getByTestId('clock-w')).toHaveClass(/running/);
  await expect(p2.getByTestId('resume-note')).toContainText('O relógio continuou correndo');
  await expect(p2.getByTestId('undo')).toHaveCount(0);                   // com relógio: sem desfazer e sem pausa
  await expect(p2.getByTestId('pause')).toHaveCount(0);
  await move(p2, 'd2', 'd4'); await yourTurn(p2);
  expect((await info(p2))!.plies).toBe(4);
  expect((await info(p2))!.clock!.spent).toHaveLength(4);
});

test('4D: o tempo acabou com o app fechado — reabre com a partida perdida por tempo e salva', async ({ page, context }) => {
  await setup(page, { tc: '1+0' });
  await move(page, 'e2', 'e4'); await yourTurn(page);
  const snap = (await info(page))!.clock!;
  await page.close();
  // reabre "70 segundos depois" (o relógio do navegador é adiantado para não esperar de verdade)
  const p2 = await context.newPage();
  await p2.clock.install({ time: Date.now() + 70_000 });
  await p2.goto('./?teste=1#/jogar');
  const i = await restored(p2);
  expect(i.status).toEqual({ result: '0-1', reason: 'timeout' });
  expect(i.clock!.flag).toEqual({ side: 'w', at: snap.runningSince! + snap.remaining.w });
  await expect(p2.getByTestId('game-status')).toContainText('Pretas vencem por tempo esgotado');
  await expect(p2.getByTestId('resume-note')).toContainText('O tempo acabou enquanto o app estava fechado');
  await expect(p2.getByTestId('clock-w')).toHaveText(/0:00\.0/);
  await expect(p2.getByTestId('clock-w')).toHaveClass(/flagged/);
  expect(i.legal).toEqual([]);                                           // tabuleiro travado
  const saved = await p2.evaluate((id) => window.__xadrezTeste!.storage.getGame(id), i.id);
  expect(saved?.reason).toBe('timeout');
  expect(saved?.result).toBe('0-1');
  expect(saved?.moves).toHaveLength(2);
  // reabrir outra vez: continua encerrada, sem novo aviso de tempo esgotado e sem gravar outro resultado
  await p2.reload();
  const again = await restored(p2);
  expect(again.status).toEqual({ result: '0-1', reason: 'timeout' });
  await expect(p2.getByTestId('resume-note')).toHaveCount(0);
});

test('4D: partida encerrada por tempo durante o jogo — volta encerrada; "Nova partida" limpa e não volta mais', async ({ page }) => {
  await page.clock.install();
  await setup(page, { tc: '1+0' });
  await move(page, 'e2', 'e4'); await yourTurn(page);
  await page.clock.fastForward(61_000);
  await expect(page.getByTestId('game-status')).toContainText('Pretas vencem por tempo esgotado');
  const id = (await info(page))!.id;
  await page.reload();
  const i = await restored(page);
  expect(i.id).toBe(id);
  expect(i.status).toEqual({ result: '0-1', reason: 'timeout' });
  await expect(page.getByTestId('end-note')).toContainText('Seu tempo acabou');
  await page.getByTestId('new-game').click();
  await expect(page.getByTestId('start-game')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('start-game')).toBeVisible();
  expect(await info(page)).toBeNull();
  // a partida perdida continua no histórico
  expect((await page.evaluate((x) => window.__xadrezTeste!.storage.getGame(x), id))?.reason).toBe('timeout');
});

test('4D: partida pausada volta pausada — o computador não joga até continuar', async ({ page }) => {
  await setup(page, { color: 'b', level: 'maximo' });                   // o computador começa (pensa 1 s por lance)
  await yourTurn(page);
  await move(page, 'e7', 'e5');
  await page.getByTestId('pause').click();                               // pausa enquanto o computador pensa
  await expect(page.getByTestId('pause-cover')).toBeVisible();
  const before = (await info(page))!;
  expect(before.plies, 'pausou antes da resposta do computador').toBe(2);
  await page.reload();
  const i = await restored(page);
  expect(i.paused).toBe(true);
  await expect(page.getByTestId('pause-cover')).toBeVisible();
  await page.waitForTimeout(1500);
  expect((await info(page))!.plies, 'pausada: o computador não jogou').toBe(before.plies);
  expect((await info(page))!.thinking).toBe(false);
  await page.getByTestId('resume').click();
  await yourTurn(page);
  expect((await info(page))!.plies).toBe(before.plies + 1);
  await page.reload();
  expect((await restored(page)).paused).toBe(false);                    // "continuar" também fica gravado
});

test('4D: fechar enquanto o computador pensa — ao reabrir ele joga UMA vez só (com e sem relógio)', async ({ page, context }) => {
  for (const tc of ['none', '5+3']) {
    const p = page.isClosed() ? await context.newPage() : page;
    await setup(p, { tc, level: 'maximo' });
    await move(p, 'e2', 'e4');                                           // o computador (1 s) começa a pensar…
    await expect.poll(async () => (await info(p))!.thinking).toBe(true);
    await p.close();                                                     // …e o app é fechado no meio
    const p2 = await reopen(context);
    const i = await restored(p2);
    expect(i.plies).toBe(1);
    await yourTurn(p2);
    expect((await info(p2))!.plies).toBe(2);
    await p2.waitForTimeout(2500);
    expect((await info(p2))!.plies, 'nenhum lance a mais do computador').toBe(2);
    const g = await p2.evaluate((id) => window.__xadrezTeste!.storage.getGame(id), i.id);
    expect(g?.moves).toHaveLength(2);
    if (tc !== 'none') expect((await info(p2))!.clock!.plies).toBe(2);
    await p2.getByTestId('new-game').click();
    page = p2;
  }
});

test('4D: nova partida não mistura dados com a anterior', async ({ page }) => {
  await setup(page, { tc: '5+0', level: 'casual' });
  await move(page, 'e2', 'e4'); await yourTurn(page);
  await move(page, 'g1', 'f3'); await yourTurn(page);
  const a = (await info(page))!;
  await page.getByTestId('new-game').click();
  await setup(page, { color: 'b', level: 'iniciante', tc: 'none' });     // partida B: sem relógio, de pretas
  await yourTurn(page);
  const b = (await info(page))!;
  expect(b.id).not.toBe(a.id);
  await page.reload();
  const r = await restored(page);
  expect(r.id).toBe(b.id);
  expect(r.user).toBe('b');
  expect(r.level).toBe('iniciante');
  expect(r.clock).toBeNull();
  expect(r.plies).toBe(1);
  const ga = await page.evaluate((id) => window.__xadrezTeste!.storage.getGame(id), a.id);
  expect(ga?.moves).toHaveLength(4);                                     // A intacta no histórico
  expect(ga?.result).toBe('*');
  expect(ga?.timeControl).toBe('5+0');
});

test('4D: duas abas — o lance de uma aparece na outra; gravação velha não apaga a nova', async ({ page, context }) => {
  await setup(page);
  await move(page, 'e2', 'e4'); await yourTurn(page);
  const p2 = await reopen(context);
  expect((await restored(p2)).plies).toBe(2);
  await move(page, 'd2', 'd4'); await yourTurn(page);
  await expect.poll(async () => (await info(p2))!.plies, { timeout: 10_000 }).toBe(4);
  await expect.poll(async () => (await info(p2))!.fen).toBe((await info(page))!.fen);
  // gravação fora de ordem (número de gravação antigo) é recusada pelo banco
  const r = await page.evaluate(async () => {
    const T = window.__xadrezTeste!;
    const cur = await T.storage.getActiveGame() as { id: string; date: number; rev: number };
    const old = await T.storage.saveActiveGame({ ...cur, rev: cur.rev - 1 }, null);
    const same = await T.storage.saveActiveGame({ ...cur }, null);
    return { old, same, after: (await T.storage.getActiveGame() as { rev: number }).rev, rev: cur.rev };
  });
  expect(r.old).toEqual({ ok: false, stale: true });
  expect(r.same).toEqual({ ok: false, stale: true });
  expect(r.after).toBe(r.rev);
  // "Nova partida" numa aba encerra a partida na outra também
  await p2.getByTestId('new-game').click();
  await expect(page.getByTestId('resume-note')).toContainText('encerrada em outra aba', { timeout: 10_000 });
  expect(await info(page)).toBeNull();
});

test('4D: dados danificados — o app avisa, descarta a partida danificada e continua funcionando', async ({ page }) => {
  await setup(page, { tc: '3+2' });
  await move(page, 'e2', 'e4'); await yourTurn(page);
  const good = await page.evaluate(() => window.__xadrezTeste!.storage.getActiveGame()) as Record<string, unknown>;
  const clock = good.clock as Record<string, unknown>;
  const bad: unknown[] = [
    'lixo',
    { state: { ...good, moves: ['e2e4', 'e7e5', 'e1e5'] } },           // lance impossível
    { state: { ...good, clock: { ...clock, plies: 9 } } },              // relógio não confere
    { state: { ...good, level: 'deus' } },
    { state: { ...good, v: 99 } },
    { state: 12345 },
    { estranho: true }
  ];
  for (const [k, b0] of bad.entries()) {
    // cada amostra com identificação própria (uma partida descartada nunca volta, nem com a mesma identificação)
    const b = b0 && typeof b0 === 'object' && 'state' in b0 && b0.state && typeof b0.state === 'object' ? { state: { ...b0.state, id: `${good.id}-dano${k}` } } : b0;
    await putSlot(page, b);
    await page.reload();
    await expect(page.getByTestId('resume-note'), JSON.stringify(b).slice(0, 60)).toContainText('danificada');
    await expect(page.getByTestId('start-game')).toBeVisible();
    expect(await info(page)).toBeNull();
    // descartada: ao abrir de novo não aparece mais o aviso
    await page.reload();
    await expect(page.getByTestId('start-game')).toBeVisible();
    await expect(page.getByTestId('resume-note')).toHaveCount(0);
  }
  // o app continua funcionando: partida nova normal, e a partida salva antes continua no histórico
  await setup(page);
  await move(page, 'e2', 'e4'); await yourTurn(page);
  expect((await page.evaluate((id) => window.__xadrezTeste!.storage.getGame(id), good.id as string))?.moves).toHaveLength(2);
});

test('4D: Início mostra "Continuar partida" quando há partida em andamento', async ({ page }) => {
  await setup(page);
  await move(page, 'e2', 'e4'); await yourTurn(page);
  await page.goto('./?teste=1#/inicio');
  await page.reload();
  await expect(page.getByTestId('go-play')).toContainText('Continuar partida');
  await page.getByTestId('go-play').click();
  expect((await restored(page)).plies).toBe(2);
  await page.getByTestId('resign').click();
  await page.goto('./?teste=1#/inicio');
  await expect(page.getByTestId('go-play')).toContainText('Jogar');
  await expect(page.getByTestId('go-play')).not.toContainText('Continuar');
});

test('4D: fechamento inesperado do navegador inteiro e reabrir SEM internet — partida com relógio retomada', async ({}, info2) => {
  test.setTimeout(150_000);
  const { baseURL, viewport, isMobile, hasTouch, userAgent, deviceScaleFactor } = info2.project.use;
  const opts = { baseURL, viewport, isMobile, hasTouch, userAgent, deviceScaleFactor };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xadrez-retomada-'));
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
  await setup(page, { tc: '10+5' });
  await move(page, 'e2', 'e4'); await yourTurn(page);
  await move(page, 'd2', 'd4'); await yourTurn(page);
  const before = (await info(page))!;
  // "trava": o navegador é fechado de uma vez, sem aviso à página
  await ctx.close();
  await new Promise((r) => setTimeout(r, 2000));
  ctx = await chromium.launchPersistentContext(dir, { ...opts, offline: true });
  page = ctx.pages()[0] ?? await ctx.newPage();
  await page.goto('./?teste=1#/jogar');
  const i = await restored(page);
  expect(i.fen).toBe(before.fen);
  expect(i.plies).toBe(4);
  const spentClosed = before.clock!.remaining.w - i.clock!.remaining.w;   // remaining guardado não muda…
  expect(spentClosed).toBe(0);
  expect(await ms(page, 'w')).toBeLessThanOrEqual(before.clock!.remaining.w - 2000);   // …mas o mostrador desconta o tempo fechado
  await moveThenReply(page, 'g1', 'f3');                               // o Stockfish responde offline
  expect((await info(page))!.plies).toBe(6);
  await ctx.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
