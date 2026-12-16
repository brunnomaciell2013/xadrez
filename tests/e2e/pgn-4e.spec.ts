// Etapa 4E: PGN no app de verdade (computador, celular Android e tamanho de iPhone).
// Exportar (Jogar e Analisar: baixar, copiar, compartilhar, exportar todas), importar arquivos com várias partidas,
// comentários, variantes, arquivos inválidos e danificados, guardar sem duplicar, e a partida em andamento intacta.
import { test, expect, chromium, type Page, type Download } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const FIX = path.join(import.meta.dirname, '..', 'fixtures', 'pgn');
const fix = (n: string) => path.join(FIX, n);

async function setup(page: Page, o: { tc?: string; color?: 'w' | 'b' } = {}) {
  await page.goto('./?teste=1#/jogar');
  if (o.color) await page.locator(`[data-color="${o.color}"]`).click();
  if (o.tc) await page.locator(`[data-tc="${o.tc}"]`).click();
  await page.locator('[data-level="iniciante"]').click();
  await page.getByTestId('start-game').click();
}
async function move(page: Page, a: string, b: string) { await page.locator(`[data-sq="${a}"]`).click(); await page.locator(`[data-sq="${b}"]`).click(); }
async function yourTurn(page: Page) { await expect(page.getByTestId('game-status')).toContainText('Sua vez', { timeout: 30_000 }); }
const info = (page: Page) => page.evaluate(() => window.__xadrezTeste!.play.info());
const games = (page: Page) => page.evaluate(async () => (await window.__xadrezTeste!.storage.listGames()).map((g) => ({ id: g.id, source: g.source ?? null, moves: g.moves.length })));
async function readDownload(d: Download): Promise<string> { const p = await d.path(); return fs.readFileSync(p!, 'utf8'); }
/** abre o menu de exportação e baixa o arquivo */
async function download(page: Page, id: string): Promise<{ name: string; text: string }> {
  await page.getByTestId(id).click();
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId(id + '-download').click()]);
  return { name: d.suggestedFilename(), text: await readDownload(d) };
}
const parse = (page: Page, text: string) => page.evaluate((t) => window.__xadrezTeste!.pgn.readPgn(t), text);
async function openFile(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await page.getByTestId('pgn-file').setInputFiles(file);
}
const mvs = (page: Page) => page.locator('[data-testid="movelist"] .mv:not(.empty)').allInnerTexts();

test('4E: exportar do Jogar com relógio — cabeçalhos, "Você" × "Computador (nível…)", [%clk] em cada lance; reimportar não duplica', async ({ page }) => {
  test.setTimeout(120_000);
  await setup(page, { tc: '3+2' });
  await move(page, 'e2', 'e4'); await yourTurn(page);
  await move(page, 'g1', 'f3'); await yourTurn(page);
  await move(page, 'f1', 'c4'); await yourTurn(page);
  const st = (await info(page))!;
  const { name, text } = await download(page, 'play-export');
  expect(name).toMatch(/^partida-\d{4}-\d{2}-\d{2}-\d{2}h\d{2}\.pgn$/);
  await expect(page.getByTestId('play-export-msg')).toContainText('baixado');
  expect(text).toContain('[White "Você"]');
  expect(text).toContain('[Black "Computador (nível Iniciante)"]');
  expect(text).toContain('[TimeControl "180+2"]');
  expect(text).toContain('[Result "*"]');
  expect(text).toContain('[Termination "unterminated"]');
  expect(text).toContain(`[AppGameId "${st.id}"]`);
  const g = (await parse(page, text)).games[0];
  expect(g.status).toBe('ok');
  expect(g.moves.length).toBe(st.plies);
  expect(g.moves.every((m) => m.comments.some((c) => /^\[%clk \d:\d\d:\d\d(\.\d)?\]$/.test(c)))).toBe(true);
  expect(g.moves[0].comments[0]).toBe('[%clk 0:03:02]');                        // 1º lance grátis + incremento
  // reimportar o próprio arquivo: abre na análise e é reconhecido como partida já guardada (sem botão de guardar)
  const before = await games(page);
  await page.goto('./?teste=1#/analisar');
  await openFile(page, { name, mimeType: 'application/x-chess-pgn', buffer: Buffer.from(text) });
  await expect(page.getByTestId('import-badge')).toContainText('já está em Minhas partidas');
  await expect(page.getByTestId('pgn-save')).toHaveCount(0);
  expect(await games(page)).toEqual(before);
});

test('4E: partida terminada (abandono) exporta resultado e motivo; partida sem relógio sai sem [%clk]', async ({ page }) => {
  await setup(page, { color: 'w' });
  await move(page, 'd2', 'd4'); await yourTurn(page);
  await page.getByTestId('resign').click();
  await expect(page.getByTestId('game-status')).toContainText('Pretas vencem');
  const { text } = await download(page, 'play-export');
  expect(text).toContain('[Result "0-1"]');
  expect(text).toContain('[Termination "normal"]');
  expect(text).toContain('[TimeControl "-"]');
  expect(text).not.toContain('%clk');
  expect(text.trim().endsWith('0-1')).toBe(true);
});

test('4E: importar arquivo do Chess.com com 4 partidas — escolher, abrir, Stockfish analisa, guardar sem duplicar', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('./?teste=1#/analisar');
  const before = await games(page);
  await openFile(page, fix('chesscom-varias.pgn'));
  await expect(page.getByTestId('pgn-picker')).toBeVisible();
  await expect(page.getByTestId('pgn-picker-summary')).toContainText('4 sem problemas');
  await expect(page.locator('.pgn-item')).toHaveCount(4);
  await expect(page.getByTestId('pgn-game-3')).toContainText('Ana_Petrolina × Carla_BA');
  await page.getByTestId('pgn-game-3').click();
  await expect(page.getByTestId('pgn-picker')).toHaveCount(0);
  await expect(page.locator('[data-testid="movelist"] .mv:not(.empty)')).toHaveCount(10);
  await expect(page.getByTestId('import-badge')).toContainText('não guardada');
  await expect(page.getByTestId('analysis-msg')).toContainText('ainda não foi guardada');
  expect(await games(page), 'abrir não grava nada').toEqual(before);
  // análise do Stockfish na partida importada
  await page.getByTestId('next').click();
  await expect(page.getByTestId('line-1')).toBeVisible({ timeout: 60_000 });
  // guardar
  await page.getByTestId('pgn-save').click();
  await expect(page.getByTestId('import-badge')).toContainText('guardada em Minhas partidas');
  const after = await games(page);
  expect(after.length).toBe(before.length + 1);
  const saved = after.find((g) => !before.some((b) => b.id === g.id))!;
  expect(saved.source).toBe('pgn'); expect(saved.moves).toBe(10);
  // abrir o mesmo arquivo de novo e a mesma partida: já guardada, nada duplicado
  await openFile(page, fix('chesscom-varias.pgn'));
  await page.getByTestId('pgn-game-3').click();
  await expect(page.getByTestId('import-badge')).toContainText('já está em Minhas partidas');
  await expect(page.getByTestId('pgn-save')).toHaveCount(0);
  expect(await games(page)).toEqual(after);
  // a partida importada não vira "Última partida" do Início (não é uma partida sua)
  await page.goto('./?teste=1#/inicio');
  await expect(page.getByTestId('storage-card').locator('.status')).toHaveText(/Pronto/);
  await expect(page.getByTestId('last-game')).toHaveCount(0);
});

test('4E: comentários, variantes e anotações do arquivo — ver, abrir variante, guardar e exportar de novo sem perder nada', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('./?teste=1#/analisar');
  await openFile(page, fix('comentarios-variantes.pgn'));
  await expect(page.locator('[data-testid="movelist"] .mv:not(.empty)')).toHaveCount(8);
  expect((await mvs(page))[0]).toContain('e4!');
  await expect(page.getByTestId('file-notes')).toContainText('Abertura italiana');
  await expect(page.getByTestId('file-alt-0')).toHaveText('d4 d5 c4');
  await page.getByTestId('next').click();
  await expect(page.getByTestId('file-comment')).toHaveText('O melhor lance segundo muitos.');
  // abrir a variante do arquivo (alternativa a 1. e4): começa no 1º lance e avança pelo resto
  await page.getByTestId('prev').click();
  await page.getByTestId('file-alt-0').click();
  await expect(page.getByTestId('variation')).toContainText('d4');
  await expect(page.getByTestId('file-alt-0')).toHaveText('Nf6 c4 e6');                   // variante dentro da variante
  await page.getByTestId('next').click(); await page.getByTestId('next').click();
  await expect(page.getByTestId('variation')).toContainText('d4 d5 c4');
  await page.getByRole('button', { name: 'Voltar à partida' }).click();
  expect(await mvs(page)).toHaveLength(8);
  // guardar e abrir de "Minhas partidas" (registro guardado): tudo continua lá
  await page.getByTestId('pgn-save').click();
  await expect(page.getByTestId('import-badge')).toContainText('guardada');
  const id = (await games(page)).find((g) => g.source === 'pgn')!.id;
  await page.goto(`./?teste=1#/analisar?jogo=${id}`);
  await expect(page.getByTestId('import-badge')).toContainText('guardada em Minhas partidas');
  await page.locator('[data-testid="movelist"] .mv').first().click();
  await expect(page.getByTestId('file-comment')).toHaveText('O melhor lance segundo muitos.');
  const { text } = await download(page, 'pgn-export');
  const orig = fs.readFileSync(fix('comentarios-variantes.pgn'), 'utf8');
  const [a, b] = await page.evaluate(([x, y]) => { const P = window.__xadrezTeste!.pgn; return [P.readPgn(x).games[0], P.readPgn(y).games[0]]; }, [text, orig]);
  const shape = (ms: typeof a.moves): unknown => ms.map((m) => ({ san: m.san, nags: m.nags, before: m.before, comments: m.comments, variations: m.variations.map(shape) }));
  expect(shape(a.moves)).toEqual(shape(b.moves));
  expect(a.intro).toEqual(b.intro);
  expect(a.tags).toEqual(b.tags);
  expect(text).toContain('[Annotator "Professor"]');
  expect(text).toContain('(1. d4 d5 (1... Nf6 2. c4 e6 {Defesa Nimzo-Índia à vista.}) 2. c4 $5)');
});

test('4E: arquivo com partidas inválidas e danificadas — lista explica cada uma; a danificada abre até o problema', async ({ page }) => {
  await page.goto('./?teste=1#/analisar');
  await openFile(page, fix('invalidos.pgn'));
  await expect(page.getByTestId('pgn-picker-summary')).toContainText('4 sem problemas · 1 danificada(s) (abrem até o ponto do problema) · 4 inválida(s)');
  await expect(page.getByTestId('pgn-game-2')).toBeDisabled();
  await expect(page.getByTestId('pgn-game-2')).toContainText('Inválida: Lance inválido ou ilegal "e5"');
  await expect(page.getByTestId('pgn-game-5')).toContainText('Chess960');
  await page.getByTestId('pgn-game-1').click();
  await expect(page.locator('[data-testid="movelist"] .mv:not(.empty)')).toHaveCount(5);
  await expect(page.getByTestId('analysis-msg')).toContainText('Atenção: Lance inválido ou ilegal "Ke6" no lance 3 das pretas');
  // a variante com lance ilegal: a partida abre e o aviso aparece
  await openFile(page, fix('invalidos.pgn'));
  await page.getByTestId('pgn-game-6').click();
  await expect(page.getByTestId('analysis-msg')).toContainText('Avisos: Variante no lance 1 das brancas');
  await expect(page.getByTestId('analysis-msg')).toContainText('é ilegal');
});

test('4E: arquivos que não são PGN, vazios e texto colado com várias partidas', async ({ page }) => {
  await page.goto('./?teste=1#/analisar');
  await openFile(page, { name: 'foto.pgn', mimeType: 'image/png', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]) });
  await expect(page.getByTestId('analysis-msg')).toContainText('O arquivo "foto.pgn" não foi aberto: Este arquivo não é um texto PGN');
  await openFile(page, { name: 'vazio.pgn', mimeType: 'text/plain', buffer: Buffer.from('') });
  await expect(page.getByTestId('analysis-msg')).toContainText('O arquivo está vazio');
  await openFile(page, { name: 'texto.pgn', mimeType: 'text/plain', buffer: Buffer.from('Lista de compras: arroz, feijão') });
  await expect(page.getByTestId('analysis-msg')).toContainText('Não reconheci');
  // acentos no formato antigo do Windows
  await openFile(page, { name: 'latin1.pgn', mimeType: 'text/plain', buffer: Buffer.from('[White "João"]\n[Black "Zé"]\n\n1. e4 e5 *', 'latin1') });
  await expect(page.locator('.summary h1')).toHaveText('João × Zé');
  // colar 2 partidas: antes eram emendadas numa só; agora aparece a lista
  await page.evaluate(() => { (document.querySelector('details.load') as HTMLDetailsElement).open = true; });
  await page.getByTestId('load-input').fill('[Event "A"]\n\n1. e4 e5 1-0\n\n[Event "B"]\n\n1. d4 d5 0-1');
  await page.getByTestId('load-btn').click();
  await expect(page.locator('.pgn-item')).toHaveCount(2);
  await page.getByTestId('pgn-game-2').click();
  expect(await mvs(page)).toEqual(['d4', 'd5']);
});

test('4E: abrir e guardar partida importada não muda a partida em andamento (lances, número de gravação) nem apaga o histórico', async ({ page }) => {
  test.setTimeout(120_000);
  await setup(page, {});
  await move(page, 'e2', 'e4'); await yourTurn(page);
  await move(page, 'd2', 'd4'); await yourTurn(page);
  const before = (await info(page))!;
  const hist = await games(page);
  await page.locator('a.item[href="#/analisar"]').first().click();
  await openFile(page, fix('chesscom-varias.pgn'));
  await page.getByTestId('pgn-game-1').click();
  await page.getByTestId('pgn-save').click();
  await expect(page.getByTestId('import-badge')).toContainText('guardada');
  await page.getByTestId('pgn-close').click();
  await expect(page.getByTestId('import-badge')).toHaveCount(0);
  // a partida em andamento continua igual, e a gravação dela não mudou
  await page.locator('a.item[href="#/jogar"]').first().click();
  await expect(page.getByTestId('game-status')).toContainText('Sua vez');
  const after = (await info(page))!;
  expect({ id: after.id, rev: after.rev, plies: after.plies, fen: after.fen }).toEqual({ id: before.id, rev: before.rev, plies: before.plies, fen: before.fen });
  const slot = await page.evaluate(() => window.__xadrezTeste!.storage.getActiveGame()) as { id: string; rev: number };
  expect([slot.id, slot.rev]).toEqual([before.id, before.rev]);
  // o histórico tem tudo o que tinha + a importada
  const now = await games(page);
  for (const g of hist) expect(now).toContainEqual(g);
  expect(now.length).toBe(hist.length + 1);
  // e reabrir o app continua retomando a partida em andamento (4D)
  await page.reload();
  await expect.poll(async () => (await info(page))?.id, { timeout: 30_000 }).toBe(before.id);
});

test('4E: a partida importada continua aberta ao atualizar a página (só nesta aba) e "Fechar" a tira da tela', async ({ page }) => {
  await page.goto('./?teste=1#/analisar');
  await openFile(page, fix('comentarios-variantes.pgn'));
  await expect(page.getByTestId('import-badge')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('import-badge')).toContainText('não guardada');
  await expect(page.locator('[data-testid="movelist"] .mv:not(.empty)')).toHaveCount(8);
  await page.getByTestId('pgn-close').click();
  await expect(page.getByTestId('import-badge')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('import-badge')).toHaveCount(0);
  expect(await page.locator('[data-testid="movelist"] .mv:not(.empty)').count()).toBe(0);
});

test('4E: exportar todas as partidas (agora em Minhas partidas), copiar e compartilhar (menu do sistema)', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  // simula o menu Compartilhar do aparelho (o Chromium de teste não tem)
  await page.addInitScript(() => {
    const w = window as unknown as { __shared: { name: string; type: string; text: string }[] };
    w.__shared = [];
    Object.defineProperty(navigator, 'canShare', { value: (d: { files?: File[] }) => !!d.files?.length, configurable: true });
    Object.defineProperty(navigator, 'share', { value: async (d: { files: File[] }) => { for (const f of d.files) w.__shared.push({ name: f.name, type: f.type, text: await f.text() }); }, configurable: true });
  });
  await page.goto('./?teste=1#/analisar');
  await page.evaluate(async () => {
    const S = window.__xadrezTeste!.storage, F = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    await S.saveGame({ kind: 'game', id: 'jogo-a', date: Date.now() - 2000, startFen: F, moves: [{ uci: 'e2e4', san: 'e4' }], userColor: 'w', level: 'casual', result: '*' });
    await S.saveGame({ kind: 'game', id: 'jogo-b', date: Date.now() - 1000, startFen: F, moves: [{ uci: 'd2d4', san: 'd4' }, { uci: 'd7d5', san: 'd5' }], userColor: 'b', level: 'maximo', result: '1-0', reason: 'resign' });
  });
  // etapa 4F: "Exportar todas" mudou do Analisar para Minhas partidas (decisão 3 da 4E)
  await page.goto('./?teste=1#/historico');
  await expect(page.getByTestId('history-row')).toHaveCount(2);
  const all = await download(page, 'pgn-export-all');
  await page.goto('./?teste=1#/analisar');
  expect(all.name).toMatch(/^minhas-partidas-\d{4}-\d{2}-\d{2}\.pgn$/);
  const f = await parse(page, all.text);
  expect(f.games.map((g) => g.tags.AppGameId)).toEqual(['jogo-a', 'jogo-b']);
  expect(f.games[1].tags.White).toBe('Computador (nível Máximo)');
  // abrir uma partida, copiar e compartilhar
  await openFile(page, fix('comentarios-variantes.pgn'));
  await page.getByTestId('pgn-export').click();
  await page.getByTestId('pgn-export-copy').click();
  await expect(page.getByTestId('pgn-export-msg')).toContainText('PGN copiado');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('[Event "Estudo comentado"]');
  await page.getByTestId('pgn-export-share').click();
  await expect(page.getByTestId('pgn-export-msg')).toContainText('Compartilhar');
  const shared = await page.evaluate(() => (window as unknown as { __shared: { name: string; type: string; text: string }[] }).__shared);
  expect(shared).toHaveLength(1);
  expect(shared[0].name).toMatch(/\.pgn$/);
  expect(shared[0].type).toBe('text/plain');
  expect(shared[0].text).toBe(copied);
});

test('4E: telas com PGN sem rolagem lateral e botões grandes para o dedo', async ({ page }) => {
  await page.goto('./?teste=1#/analisar');
  await openFile(page, fix('chesscom-varias.pgn'));
  await expect(page.getByTestId('pgn-picker')).toBeVisible();
  for (const step of ['lista', 'partida']) {
    const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(sw, step).toBeLessThanOrEqual(iw);
    if (step === 'lista') {
      const h = await page.getByTestId('pgn-game-1').evaluate((e) => e.getBoundingClientRect().height);
      expect(h).toBeGreaterThanOrEqual(44);
      await page.getByTestId('pgn-game-1').click();
      await page.getByTestId('pgn-export').click();
    }
  }
  const h2 = await page.getByTestId('pgn-export-download').evaluate((e) => e.getBoundingClientRect().height);
  expect(h2).toBeGreaterThanOrEqual(44);
});

test('4E: sem internet — abrir, analisar, guardar e exportar PGN funcionam com o app fechado e reaberto offline', async ({}, info) => {
  test.setTimeout(180_000);
  const { baseURL, viewport, isMobile, hasTouch, userAgent, deviceScaleFactor, launchOptions } = info.project.use;
  const opts = { baseURL, viewport, isMobile, hasTouch, userAgent, deviceScaleFactor, ...(launchOptions ?? {}), acceptDownloads: true };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xadrez-pgn-'));
  let ctx = await chromium.launchPersistentContext(dir, opts);
  let page = ctx.pages()[0] ?? await ctx.newPage();
  await page.goto('./?teste=1');
  await expect(page.getByTestId('engine-card').locator('.status')).toHaveText(/Pronto: Stockfish 18/, { timeout: 60_000 });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(async () => page.evaluate(async () => {
    let wasm = false;
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (new URL(r.url).pathname.endsWith('.wasm')) wasm = true;
    return wasm;
  }), { timeout: 60_000 }).toBe(true);
  await ctx.close();
  ctx = await chromium.launchPersistentContext(dir, { ...opts, offline: true });
  page = ctx.pages()[0] ?? await ctx.newPage();
  const online = await page.evaluate(async () => { try { await fetch('https://example.com', { mode: 'no-cors' }); return true; } catch { return false; } });
  expect(online).toBe(false);
  await page.goto('./?teste=1#/analisar');
  await openFile(page, fix('chesscom-varias.pgn'));
  await page.getByTestId('pgn-game-1').click();
  await expect(page.locator('[data-testid="movelist"] .mv:not(.empty)')).toHaveCount(7);
  await page.getByTestId('prev').click();
  await expect(page.getByTestId('line-1')).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('pgn-save').click();
  await expect(page.getByTestId('import-badge')).toContainText('guardada');
  const { text } = await download(page, 'pgn-export');
  expect(text).toContain('[Link "https://www.chess.com/game/live/100000000001"]');
  expect(text).toContain('{[%clk 0:03:01.9]}');
  await ctx.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
