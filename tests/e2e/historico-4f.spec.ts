// Etapa 4F no app de verdade (computador, celular Android e tamanho de iPhone):
// Minhas partidas (lista, analisar, exportar uma e todas, apagar com confirmação, partida em andamento protegida,
// interrompida, mostrar mais, duas abas), Configurações (tema, sons, nome no PGN), última configuração da partida,
// e fechar e reabrir SEM internet com partida em andamento (lista e preferências preservadas).
import { test, expect, chromium, type Page, type Locator, type Download } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const F = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

async function move(page: Page, a: string, b: string) { await page.locator(`[data-sq="${a}"]`).click(); await page.locator(`[data-sq="${b}"]`).click(); }
async function yourTurn(page: Page) { await expect(page.getByTestId('game-status')).toContainText('Sua vez', { timeout: 30_000 }); }
const info = (page: Page) => page.evaluate(() => window.__xadrezTeste!.play.info());
const ids = (page: Page) => page.evaluate(async () => (await window.__xadrezTeste!.storage.listGames()).map((g) => g.id));
async function readDownload(d: Download): Promise<string> { const p = await d.path(); return fs.readFileSync(p!, 'utf8'); }
async function download(scope: Page, root: Locator | Page, id: string): Promise<{ name: string; text: string }> {
  await root.getByTestId(id).click();
  const [d] = await Promise.all([scope.waitForEvent('download'), root.getByTestId(id + '-download').click()]);
  return { name: d.suggestedFilename(), text: await readDownload(d) };
}
const parse = (page: Page, text: string) => page.evaluate((t) => window.__xadrezTeste!.pgn.readPgn(t), text);
const row = (page: Page, id: string) => page.locator(`[data-testid="history-row"][data-id="${id}"]`);

/** partidas de exemplo: vitória com relógio, derrota de pretas, empate, interrompida, importada, antiga (v6) e de teste */
async function seed(page: Page) {
  await page.evaluate(async (F) => {
    const S = window.__xadrezTeste!.storage, now = Date.now();
    const mv = (n: number) => [{ uci: 'e2e4', san: 'e4' }, { uci: 'e7e5', san: 'e5' }, { uci: 'g1f3', san: 'Nf3' }, { uci: 'b8c6', san: 'Nc6' }].slice(0, n);
    await S.saveGame({ kind: 'game', id: 'jogo-vitoria', date: now - 6000, startFen: F, moves: mv(3), userColor: 'w', level: 'casual', result: '1-0', reason: 'checkmate', timeControl: '3+2' });
    await S.saveGame({ kind: 'game', id: 'jogo-derrota', date: now - 5000, startFen: F, moves: mv(4), userColor: 'b', level: 'maximo', result: '1-0', reason: 'timeout', timeControl: '1+0' });
    await S.saveGame({ kind: 'game', id: 'jogo-empate', date: now - 4000, startFen: F, moves: mv(2), userColor: 'w', level: 'iniciante', result: '1/2-1/2', reason: 'agreement', timeControl: null });
    await S.saveGame({ kind: 'game', id: 'jogo-parou', date: now - 3000, startFen: F, moves: mv(1), userColor: 'w', level: 'casual', result: '*' });
    await S.saveGame({ kind: 'game', id: 'v6-antiga', date: now - 9000, startFen: F, moves: mv(2), userColor: 'w', result: '0-1', summary: { acc: 71 } });
    await S.saveGame({ kind: 'game', id: 'teste-123', date: now, startFen: F, moves: mv(1), userColor: 'w', result: '*' });
    const pgn = '[Event "Live Chess"]\n[White "Magnus"]\n[Black "Hikaru"]\n[Result "0-1"]\n[TimeControl "180+2"]\n[Date "2024.05.01"]\n\n1. e4 e5 2. Nf3 {bom} 0-1\n';
    const g = window.__xadrezTeste!.pgn.readPgn(pgn).games[0];
    await S.saveImportedGame({ ...window.__xadrezTeste!.pgn.importedRecord(g), date: now - 2000 });
  }, F);
}

test('4F: Minhas partidas — lista com data, adversário, resultado, tempo e lances; mais nova primeiro; analisar e exportar', async ({ page }) => {
  await page.goto('./?teste=1');
  await expect(page.getByTestId('go-play')).toBeVisible({ timeout: 30_000 });
  await seed(page);
  await page.goto('./?teste=1#/historico');
  const rows = page.getByTestId('history-row');
  await expect(rows).toHaveCount(6);                                   // a de teste não aparece
  const order = await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-id')));
  expect(order.slice(1)).toEqual(['jogo-parou', 'jogo-empate', 'jogo-derrota', 'jogo-vitoria', 'v6-antiga']);   // a importada (mais nova) vem antes
  await expect(page.getByTestId('history-count')).toHaveText('6 partidas');
  // vitória com relógio
  await expect(row(page, 'jogo-vitoria').getByTestId('row-result')).toHaveText('Vitória');
  await expect(row(page, 'jogo-vitoria').getByTestId('row-opponent')).toHaveText('Computador (Casual)');
  await expect(row(page, 'jogo-vitoria').getByTestId('row-meta')).toContainText('3 + 2');
  await expect(row(page, 'jogo-vitoria').getByTestId('row-meta')).toContainText('2 lances');
  await expect(row(page, 'jogo-vitoria').getByTestId('row-meta')).toContainText('por xeque-mate');
  // derrota jogando de pretas (o resultado é do ponto de vista do usuário)
  await expect(row(page, 'jogo-derrota').getByTestId('row-result')).toHaveText('Derrota');
  await expect(row(page, 'jogo-derrota').getByTestId('row-meta')).toContainText('por tempo esgotado');
  await expect(row(page, 'jogo-derrota').getByTestId('row-meta')).toContainText('você de pretas');
  await expect(row(page, 'jogo-empate').getByTestId('row-result')).toHaveText('Empate');
  await expect(row(page, 'jogo-empate').getByTestId('row-meta')).toContainText('Sem relógio');
  await expect(row(page, 'jogo-parou').getByTestId('row-result')).toHaveText('Interrompida');
  await expect(row(page, 'v6-antiga').getByTestId('row-result')).toHaveText('Derrota');
  const imp = rows.first();
  await expect(imp.getByTestId('row-opponent')).toHaveText('Magnus × Hikaru');
  await expect(imp.getByTestId('row-result')).toHaveText('0-1');
  await expect(imp.getByTestId('row-meta')).toContainText('importada');
  // exportar uma partida do app: cabeçalhos do app e a identidade
  const one = await download(page, row(page, 'jogo-derrota'), 'row-export');
  expect(one.name).toMatch(/^partida-\d{4}-\d{2}-\d{2}-\d{2}h\d{2}\.pgn$/);
  const p1 = await parse(page, one.text);
  expect(p1.games[0].tags.AppGameId).toBe('jogo-derrota');
  expect(p1.games[0].tags.White).toBe('Computador (nível Máximo)');
  expect(p1.games[0].tags.Black).toBe('Você');
  // exportar a importada: o texto original volta com comentário
  const two = await download(page, imp, 'row-export');
  expect(two.text).toContain('{bom}');
  expect(two.text).toContain('[White "Magnus"]');
  // exportar todas: as 6, na ordem jogada (mais antiga primeiro), sem a de teste
  const all = await download(page, page, 'pgn-export-all');
  expect(all.name).toMatch(/^minhas-partidas-\d{4}-\d{2}-\d{2}\.pgn$/);
  const pa = await parse(page, all.text);
  expect(pa.games).toHaveLength(6);
  expect(pa.games.map((g) => g.tags.AppGameId ?? g.tags.White)).toEqual(['v6-antiga', 'jogo-vitoria', 'jogo-derrota', 'jogo-empate', 'jogo-parou', 'Magnus']);
  // Analisar abre a partida no Analisar
  await row(page, 'jogo-vitoria').getByTestId('row-analyze').click();
  await expect(page).toHaveURL(/#\/analisar\?jogo=jogo-vitoria/);
  await expect(page.locator('[data-testid="movelist"] .mv:not(.empty)')).toHaveCount(3);
});

test('4F: apagar pede confirmação; Cancelar não apaga; Apagar tira do aparelho e a contagem do Início acompanha', async ({ page }) => {
  await page.goto('./?teste=1');
  await expect(page.getByTestId('go-play')).toBeVisible({ timeout: 30_000 });
  await seed(page);
  await page.goto('./?teste=1#/historico');
  await expect(page.getByTestId('history-row')).toHaveCount(6);
  const r = row(page, 'jogo-empate');
  await r.getByTestId('row-delete').click();
  await expect(r.getByTestId('row-confirm')).toContainText('Apagar esta partida? Não dá para desfazer.');
  await r.getByTestId('row-delete-no').click();
  await expect(r.getByTestId('row-confirm')).toHaveCount(0);
  expect(await ids(page)).toContain('jogo-empate');
  await r.getByTestId('row-delete').click();
  await r.getByTestId('row-delete-yes').click();
  await expect(page.getByTestId('history-msg')).toHaveText('Partida apagada.');
  await expect(page.getByTestId('history-row')).toHaveCount(5);
  expect(await ids(page)).not.toContain('jogo-empate');
  // continua apagada depois de recarregar, e o Início mostra a contagem nova (7 guardadas − 1 = 6, contando a de teste)
  await page.reload();
  await expect(page.getByTestId('history-row')).toHaveCount(5);
  await page.goto('./?teste=1#/inicio');
  await expect(page.getByTestId('storage-card')).toContainText('6 partida(s) salvas');
});

test('4F: a partida aberta no Jogar aparece "Em andamento" e não pode ser apagada; depois de "Nova partida" vira "Interrompida" e pode', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('./?teste=1#/jogar');
  await page.locator('[data-level="iniciante"]').click();
  await page.getByTestId('start-game').click();
  await move(page, 'e2', 'e4'); await yourTurn(page);
  const id = (await info(page))!.id;
  await page.goto('./?teste=1#/historico');
  const r = row(page, id);
  await expect(r.getByTestId('row-result')).toHaveText('Em andamento');
  await expect(r.getByTestId('row-delete')).toBeDisabled();
  await expect(r.getByTestId('row-active-note')).toBeVisible();
  // mesmo forçando pelo armazenamento, a partida em andamento é recusada (numa transação)
  expect(await page.evaluate((i) => window.__xadrezTeste!.storage.deleteSavedGame(i), id)).toEqual({ ok: false, reason: 'active' });
  await r.getByTestId('row-continue').click();
  await expect(page).toHaveURL(/#\/jogar/);
  await expect(page.getByTestId('game-status')).toBeVisible();
  await page.getByTestId('new-game').click();
  await page.goto('./?teste=1#/historico');
  await expect(r.getByTestId('row-result')).toHaveText('Interrompida');
  await r.getByTestId('row-delete').click();
  await r.getByTestId('row-delete-yes').click();
  await expect(r).toHaveCount(0);
  // ao recarregar, a partida apagada não volta (nem pela retomada da 4D)
  await page.reload();
  await expect(page.getByTestId('history-empty')).toBeVisible();
  expect(await ids(page)).not.toContain(id);
  await page.goto('./?teste=1#/jogar');
  await expect(page.getByTestId('start-game')).toBeVisible();
});

test('4F: "Mostrar mais" com muitas partidas; duas abas — apagar numa atualiza a outra', async ({ page, context }) => {
  await page.goto('./?teste=1');
  await expect(page.getByTestId('go-play')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(async (F) => {
    const S = window.__xadrezTeste!.storage, now = Date.now();
    for (let i = 0; i < 65; i++) await S.saveGame({ kind: 'game', id: 'jogo-n' + String(i).padStart(2, '0'), date: now - (65 - i) * 1000, startFen: F, moves: [{ uci: 'e2e4', san: 'e4' }], userColor: 'w', level: 'casual', result: '1-0', reason: 'resign' });
  }, F);
  await page.goto('./?teste=1#/historico');
  await expect(page.getByTestId('history-row')).toHaveCount(30);
  await expect(page.getByTestId('history-count')).toHaveText('65 partidas');
  await page.getByTestId('history-more').click();
  await expect(page.getByTestId('history-row')).toHaveCount(60);
  await page.getByTestId('history-more').click();
  await expect(page.getByTestId('history-row')).toHaveCount(65);
  await expect(page.getByTestId('history-more')).toHaveCount(0);
  const other = await context.newPage();
  await other.goto('./?teste=1#/historico');
  await expect(other.getByTestId('history-count')).toHaveText('65 partidas');
  await row(page, 'jogo-n64').getByTestId('row-delete').click();
  await row(page, 'jogo-n64').getByTestId('row-delete-yes').click();
  await expect(other.getByTestId('history-count')).toHaveText('64 partidas', { timeout: 10_000 });
});

test('4F: Configurações — tema, sons e nome ficam guardados; o nome vai para o PGN; gravações ao mesmo tempo não se apagam', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('./?teste=1#/config');
  await expect(page.getByTestId('settings')).toBeVisible();
  await page.locator('[data-theme-choice="escuro"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'escuro');
  await page.getByTestId('settings-sound').click();
  await expect(page.getByTestId('settings-sound')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('settings-name-save')).toBeDisabled();
  await page.getByTestId('settings-name').fill('  Bruno   Maciel  ');
  await page.getByTestId('settings-name-save').click();
  await expect(page.getByTestId('settings-msg')).toContainText('“Bruno Maciel”');
  await expect(page.getByTestId('settings-name')).toHaveValue('Bruno Maciel');
  // recarregar: tudo volta; o tema escuro já está aplicado na primeira pintura (sem piscar a tela clara)
  await page.reload({ waitUntil: 'domcontentloaded' });
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('escuro');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'escuro');
  await expect(page.getByTestId('settings-sound')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('settings-name')).toHaveValue('Bruno Maciel');
  await page.locator('[data-theme-choice="claro"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'claro');
  // o som ligado aqui vale no Jogar (o mesmo botão de antes)
  await page.goto('./?teste=1#/jogar');
  await page.locator('[data-color="b"]').click();
  await page.locator('[data-level="iniciante"]').click();
  await page.getByTestId('start-game').click();
  await expect(page.getByTestId('sound-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await info(page))?.plies ?? 0, { timeout: 30_000 }).toBeGreaterThan(0);
  await page.getByTestId('play-export').click();
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId('play-export-download').click()]);
  const g = (await parse(page, await readDownload(d))).games[0];
  expect(g.tags.Black).toBe('Bruno Maciel');
  expect(g.tags.White).toBe('Computador (nível Iniciante)');
  // várias gravações de preferências ao mesmo tempo: nenhuma apaga a outra; configurações antigas preservadas
  const s = await page.evaluate(async () => {
    const S = window.__xadrezTeste!.storage;
    await S.updateSettings({ voz: true });
    await Promise.all([S.updateSettings({ theme: 'escuro' }), S.updateSettings({ sounds: false }), S.updateSettings({ playerName: 'Ana' }), S.updateSettings({ extra: 1 })]);
    return S.getSettings();
  });
  expect(s).toMatchObject({ voz: true, theme: 'escuro', sounds: false, playerName: 'Ana', extra: 1 });
  // apagar o nome volta a "Você"
  await page.goto('./?teste=1#/config');
  await expect(page.getByTestId('settings-name')).toHaveValue('Bruno Maciel');           // o app aberto usa o que gravou nesta visita
  await page.getByTestId('settings-name').fill('');
  await page.getByTestId('settings-name-save').click();
  await expect(page.getByTestId('settings-msg')).toContainText('“Você”');
});

test('4F: a última configuração da partida (cor, nível e tempo, inclusive personalizado) volta ao reabrir o app', async ({ page }) => {
  await page.goto('./?teste=1#/jogar');
  await page.locator('[data-color="b"]').click();
  await page.locator('[data-tc="custom"]').click();
  await page.getByTestId('tc-min').fill('12');
  await page.getByTestId('tc-inc').fill('3');
  await page.locator('[data-level="avancado"]').click();
  await page.getByTestId('start-game').click();
  await expect(page.getByTestId('tc-tag')).toContainText('12 + 3');
  await page.getByTestId('new-game').click();
  await page.reload();
  await expect(page.locator('[data-color="b"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[data-tc="custom"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('tc-min')).toHaveValue('12');
  await expect(page.getByTestId('tc-inc')).toHaveValue('3');
  await expect(page.locator('[data-level="avancado"]')).toHaveAttribute('aria-checked', 'true');
  // a escolha feita na tela vale mais que a guardada; um pronto e "Sortear" também ficam guardados
  await page.locator('[data-color="sorteio"]').click();
  await page.locator('[data-tc="5+3"]').click();
  await page.locator('[data-level="iniciante"]').click();
  await page.getByTestId('start-game').click();
  await page.getByTestId('new-game').click();
  await page.reload();
  await expect(page.locator('[data-color="sorteio"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[data-tc="5+3"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[data-level="iniciante"]')).toHaveAttribute('aria-checked', 'true');
  // guardado estranho (versão futura ou danificado): a tela abre com o padrão, sem travar
  await page.evaluate(() => window.__xadrezTeste!.storage.updateSettings({ playSetup: { color: 'roxo', tc: '9+9', level: 'deus' } }));
  await page.reload();
  await expect(page.locator('[data-color="w"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[data-tc="none"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[data-level="casual"]')).toHaveAttribute('aria-checked', 'true');
});

test('4F: "Importar PGN" leva ao Analisar com o botão de abrir arquivo em destaque; celular chega às Configurações pelo Início', async ({ page }, info2) => {
  await page.goto('./?teste=1#/historico');
  await expect(page.getByTestId('history-empty')).toBeVisible();
  await page.getByTestId('history-import').click();
  await expect(page).toHaveURL(/#\/analisar\?importar=1/);
  await expect(page.getByTestId('pgn-card')).toHaveClass(/highlight/);
  await expect(page.getByTestId('pgn-open')).toBeFocused();
  await expect(page.getByTestId('pgn-export-all')).toHaveCount(0);            // "Exportar todas" saiu do Analisar
  await page.goto('./?teste=1#/inicio');
  if (info2.project.name === 'computador') {
    await page.locator('a.item[href="#/config"]').click();
  } else {
    await expect(page.locator('a.item[href="#/historico"]')).toBeVisible();   // Histórico na barra inferior
    await page.getByTestId('go-settings').click();
  }
  await expect(page.getByTestId('settings')).toBeVisible();
});

test('4F: Minhas partidas e Configurações sem rolagem lateral e com botões grandes para o dedo', async ({ page }) => {
  await page.goto('./?teste=1');
  await expect(page.getByTestId('go-play')).toBeVisible({ timeout: 30_000 });
  await seed(page);
  await page.evaluate(() => window.__xadrezTeste!.storage.updateSettings({ playerName: 'Nome Bem Comprido Para Testar' }));
  for (const view of ['historico', 'config']) {
    await page.goto(`./?teste=1#/${view}`);
    await expect(page.getByTestId(view === 'historico' ? 'history' : 'settings')).toBeVisible();
    if (view === 'historico') {
      await row(page, 'jogo-vitoria').getByTestId('row-delete').click();       // com a confirmação aberta
      await row(page, 'jogo-vitoria').getByTestId('row-export').click();       // e o menu de exportar aberto
    }
    const r = await page.evaluate(() => {
      const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      const small = [...document.querySelectorAll<HTMLElement>('.content button, .content input')]
        .filter((b) => b.offsetParent !== null).map((b) => b.getBoundingClientRect()).filter((r) => r.height < 36).length;
      return { over, small };
    });
    expect(r.over, `rolagem lateral em ${view}`).toBeLessThanOrEqual(0);
    expect(r.small, `botões pequenos em ${view}`).toBe(0);
  }
});

test('4F: fechar e reabrir SEM internet com partida em andamento — partida retomada, lista e preferências preservadas, exportar todas funciona', async ({}, info2) => {
  test.setTimeout(180_000);
  const { baseURL, viewport, isMobile, hasTouch, userAgent, deviceScaleFactor } = info2.project.use;
  const opts = { baseURL, viewport, isMobile, hasTouch, userAgent, deviceScaleFactor, acceptDownloads: true };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xadrez-4f-'));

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

  // sem internet: preferências, uma partida terminada e uma em andamento com relógio
  await ctx.setOffline(true);
  await page.goto('./?teste=1#/config');
  await page.locator('[data-theme-choice="escuro"]').click();
  await page.getByTestId('settings-name').fill('Bruno');
  await page.getByTestId('settings-name-save').click();
  await expect(page.getByTestId('settings-msg')).toContainText('Bruno');
  await page.evaluate(async (F) => {
    await window.__xadrezTeste!.storage.saveGame({ kind: 'game', id: 'jogo-antes', date: Date.now() - 60_000, startFen: F, moves: [{ uci: 'e2e4', san: 'e4' }], userColor: 'w', level: 'casual', result: '0-1', reason: 'resign' });
  }, F);
  await page.goto('./?teste=1#/jogar');
  await page.locator('[data-tc="10+5"]').click();
  await page.locator('[data-level="iniciante"]').click();
  await page.getByTestId('start-game').click();
  await move(page, 'e2', 'e4'); await yourTurn(page);
  await move(page, 'd2', 'd4');
  await expect.poll(async () => (await info(page))?.plies ?? 0, { timeout: 30_000 }).toBeGreaterThanOrEqual(4);
  const before = (await info(page))!;
  await ctx.close();

  // reabrir SEM internet
  ctx = await chromium.launchPersistentContext(dir, { ...opts, offline: true });
  page = ctx.pages()[0] ?? await ctx.newPage();
  await page.goto('./?teste=1#/jogar');
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  await expect(page.getByTestId('game-status')).toBeVisible({ timeout: 30_000 });
  const after = (await info(page))!;
  expect(after.id).toBe(before.id);
  expect(after.plies).toBeGreaterThanOrEqual(before.plies);
  await expect(page.getByTestId('tc-tag')).toContainText('10 + 5');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'escuro');
  await page.goto('./?teste=1#/historico');
  await expect(row(page, before.id).getByTestId('row-result')).toHaveText('Em andamento');
  await expect(row(page, 'jogo-antes').getByTestId('row-result')).toHaveText('Derrota');
  const all = await download(page, page, 'pgn-export-all');
  const pa = await parse(page, all.text);
  expect(pa.games).toHaveLength(2);
  expect(pa.games.find((g) => g.tags.AppGameId === before.id)!.tags.White).toBe('Bruno');
  await page.goto('./?teste=1#/jogar');
  await expect(page.locator('[data-tc]')).toHaveCount(0);                 // continua na partida, não na configuração
  await page.getByTestId('new-game').click();
  await expect(page.locator('[data-tc="10+5"]')).toHaveAttribute('aria-checked', 'true');   // última configuração guardada
  await ctx.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
