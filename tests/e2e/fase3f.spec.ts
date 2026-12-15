// Etapa 3F: um teste no navegador para cada problema da auditoria corrigido na tela.
import { test, expect, type Page } from '@playwright/test';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const PGN = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Na5 6. Bb5+ c6 7. dxc6 bxc6 8. Be2 h6 *';

/** registra os comandos enviados ao Stockfish (para conferir o que o app pediu ao motor) */
const ENGINE_LOG = `(() => { const W = window.Worker; window.__cmds = []; window.Worker = function (u, o) { const w = new W(u, o); const pm = w.postMessage.bind(w); w.postMessage = (m) => { window.__cmds.push(String(m)); pm(m); }; return w; }; })();`;

async function yourTurn(page: Page) { await expect(page.getByTestId('game-status')).toContainText('Sua vez', { timeout: 30_000 }); }
async function move(page: Page, a: string, b: string) { await page.locator(`[data-sq="${a}"]`).click(); await page.locator(`[data-sq="${b}"]`).click(); }
async function loadText(page: Page, t: string) {
  await page.evaluate(() => { (document.querySelector('details.load') as HTMLDetailsElement).open = true; });
  await page.getByTestId('load-input').fill(t); await page.getByTestId('load-btn').click();
}
const mvs = (page: Page) => page.locator('[data-testid="movelist"] .mv:not(.empty)').allInnerTexts();

test('item 1: partida em andamento continua ao trocar de tela', async ({ page }) => {
  await page.goto('./#/jogar');
  await page.locator('[data-level="iniciante"]').click(); await page.getByTestId('start-game').click();
  await move(page, 'e2', 'e4'); await yourTurn(page);
  await move(page, 'g1', 'f3'); await yourTurn(page);
  const before = await page.locator('.mv').allInnerTexts();
  await page.locator('a.item[href="#/inicio"]').click();
  await expect(page.getByTestId('go-play')).toBeVisible();
  await page.locator('a.item[href="#/jogar"]').click();
  await expect(page.getByTestId('game-status')).toBeVisible();
  expect(await page.locator('.mv').allInnerTexts()).toEqual(before);
  await move(page, 'f1', 'c4');
  await expect(page.locator('.mv')).toHaveCount(before.length + 2, { timeout: 30_000 });
});

test('item 1: o computador termina o lance mesmo se o usuário sair durante o pensamento', async ({ page }) => {
  await page.goto('./#/jogar');
  await page.locator('[data-level="maximo"]').click(); await page.getByTestId('start-game').click();
  await move(page, 'e2', 'e4');
  await page.locator('a.item[href="#/inicio"]').click();
  await page.waitForTimeout(2500);
  await page.locator('a.item[href="#/jogar"]').click();
  await expect(page.locator('.mv')).toHaveCount(2);
  await yourTurn(page);
});

test('item 2: lance no fim de partida importada vira variante e a partida não muda', async ({ page }) => {
  await page.goto('./#/analisar');
  await loadText(page, PGN);
  const orig = await mvs(page);
  expect(orig).toHaveLength(16);
  await page.getByLabel('Fim da partida').click();
  await move(page, 'd2', 'd4');
  await expect(page.getByTestId('variation')).toBeVisible();
  expect(await mvs(page)).toEqual(orig);
});

test('item 3: gráfico de partida que termina em afogamento marca empate', async ({ page }) => {
  await page.goto('./#/analisar');
  await loadText(page, '[FEN "7k/8/6K1/8/8/8/8/5Q2 w - - 0 1"]\n[SetUp "1"]\n\n1. Qf7 *');
  await page.getByTestId('run-graph').click();
  await expect(page.getByTestId('evalgraph')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('graph-progress')).toHaveCount(0, { timeout: 60_000 });
  await page.getByLabel('Fim da partida').click();
  await expect(page.getByTestId('analysis-text')).toContainText('afogamento');
  // último ponto do gráfico na linha do meio (0 = empate)
  const d = await page.locator('.g-line').getAttribute('d');
  const lastY = Number(d!.trim().split(' ').at(-1));
  expect(Math.abs(lastY - 40)).toBeLessThan(1);
});

test('item 4: abrir uma partida salva não analisa antes a posição inicial', async ({ page }) => {
  await page.addInitScript(ENGINE_LOG);
  await page.goto('./?teste=1#/inicio');
  await expect(page.getByTestId('engine-card').locator('.status')).toHaveText(/Pronto/, { timeout: 60_000 });
  await page.evaluate(async (fen) => {
    await window.__xadrezTeste!.storage.saveGame({ kind: 'game', id: 'auditoria-4', date: 1, startFen: fen, moves: [{ uci: 'e2e4', san: 'e4' }, { uci: 'c7c5', san: 'c5' }], userColor: 'w' });
    (window as unknown as { __cmds: string[] }).__cmds = [];
  }, START);
  const t0 = Date.now();
  await page.evaluate(() => window.__xadrezTeste!.go('analisar', { jogo: 'auditoria-4' }));
  await expect(page.getByTestId('line-1')).toBeVisible({ timeout: 30_000 });
  const ms = Date.now() - t0;
  const positions = await page.evaluate(() => (window as unknown as { __cmds: string[] }).__cmds.filter((c) => c.startsWith('position')));
  // a primeira posição pedida ao motor já é a da partida (depois de 1.e4 c5), nunca a posição inicial
  expect(positions[0]).toContain('rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR');
  expect(positions.some((p) => p.includes(START.split(' ')[0]))).toBe(false);
  test.info().annotations.push({ type: 'tempo', description: `linhas da partida em ${ms} ms` });
});

test('item 5: posição ilegal é recusada com explicação', async ({ page }) => {
  await page.goto('./#/analisar');
  await loadText(page, '7k/8/5QK1/8/8/8/8/8 w - - 0 1');
  await expect(page.getByTestId('analysis-msg')).toContainText('em xeque');
  await loadText(page, '8/8/8/8/8/8/8/8 w - - 0 1');
  await expect(page.getByTestId('analysis-msg')).toContainText('um rei');
  await page.goto('./#/analisar?fen=' + encodeURIComponent('4k3/8/8/8/8/8/8/P3K3 w - - 0 1'));
  await expect(page.getByTestId('analysis-msg')).toContainText('peão');
});

test('item 6: o tabuleiro cabe na tela e a partida começa no topo', async ({ page }, info) => {
  test.skip(info.project.name !== 'computador', 'os tamanhos são definidos dentro do teste');
  for (const vp of [{ width: 844, height: 390 }, { width: 740, height: 360 }, { width: 320, height: 568 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(vp);
    await page.goto('./#/inicio'); await page.goto('./#/jogar');
    if (await page.getByTestId('new-game').count()) await page.getByTestId('new-game').click();
    await page.getByTestId('start-game').click();
    const b = (await page.locator('.board').boundingBox())!;
    const navTop = await page.evaluate(() => { const r = document.querySelector('.menu')!.getBoundingClientRect(); return r.top > 0 ? r.top : innerHeight; });
    expect(b.y, `topo do tabuleiro em ${vp.width}x${vp.height}`).toBeGreaterThanOrEqual(0);
    expect(b.y + b.height, `pé do tabuleiro em ${vp.width}x${vp.height}`).toBeLessThanOrEqual(Math.min(vp.height, navTop) + 1);
  }
});

test('item 8: roque clicando no rei e depois na torre; segundo clique desmarca', async ({ page }) => {
  await page.goto('./#/analisar?fen=' + encodeURIComponent('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1'));
  await page.locator('[data-sq="e1"]').click();
  await page.locator('[data-sq="e1"]').click();
  await expect(page.locator('.sq.sel')).toHaveCount(0);
  await page.locator('[data-sq="e1"]').click();
  await page.locator('[data-sq="h1"]').click();
  await expect(page.locator('.pc[data-at="g1"]')).toHaveAttribute('data-piece', 'K');
  await expect(page.locator('.pc[data-at="f1"]')).toHaveAttribute('data-piece', 'R');
});

test('item 9: "próximo" refaz dentro da variante e a variante pode ser reaberta', async ({ page }) => {
  await page.goto('./#/analisar');
  await loadText(page, PGN);
  for (let i = 0; i < 4; i++) await page.getByTestId('next').click();
  await move(page, 'd2', 'd3'); await move(page, 'f8', 'c5');
  await page.getByTestId('prev').click();
  await expect(page.getByTestId('variation')).not.toContainText('Bc5');
  await page.getByTestId('next').click();
  await expect(page.getByTestId('variation')).toContainText('Bc5');
  await page.locator('[data-testid="movelist"] .mv').nth(1).click();
  await expect(page.getByTestId('variation')).toHaveCount(0);
  await page.getByTestId('reopen-variation').click();
  await expect(page.getByTestId('variation')).toContainText('d3 Bc5');
});

test('itens 11 e 12: contagem de partidas atualizada e botão de teste escondido', async ({ page }) => {
  await page.goto('./#/inicio');
  await expect(page.getByTestId('storage-card').locator('.status')).toHaveText(/Pronto: 0 /, { timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Salvar partida de teste' })).toHaveCount(0);
  await page.locator('a.item[href="#/jogar"]').click();
  await page.getByTestId('start-game').click(); await move(page, 'e2', 'e4'); await yourTurn(page);
  await page.locator('a.item[href="#/inicio"]').click();
  await expect(page.getByTestId('storage-card').locator('.status')).toHaveText(/Pronto: 1 /);
});

test('item 13: avisos somem sozinhos', async ({ page }) => {
  await page.goto('./?teste=1#/inicio');
  await expect(page.getByTestId('storage-card').locator('.status')).toHaveText(/Pronto/, { timeout: 30_000 });
  await page.getByRole('button', { name: 'Salvar partida de teste' }).click();
  await expect(page.locator('.toast')).toBeVisible();
  await expect(page.locator('.toast')).toHaveCount(0, { timeout: 8_000 });
});

test('item 14: barra de avaliação mostra o resultado no xeque-mate', async ({ page }) => {
  await page.goto('./#/analisar?fen=' + encodeURIComponent('7k/6Q1/6K1/8/8/8/8/8 b - - 1 1'));
  await expect(page.getByTestId('evalbar')).toHaveAttribute('data-share', '100.0');
  await expect(page.getByTestId('evalbar')).toContainText('1-0');
});

test('item 15: diagnóstico do motor só uma vez por sessão', async ({ page }) => {
  await page.addInitScript(ENGINE_LOG);
  await page.goto('./#/inicio');
  await expect(page.getByTestId('engine-detail')).toBeVisible({ timeout: 60_000 });
  for (let i = 0; i < 3; i++) { await page.locator('a.item[href="#/jogar"]').click(); await page.locator('a.item[href="#/inicio"]').click(); }
  await expect(page.getByTestId('engine-detail')).toBeVisible();
  const n = await page.evaluate(() => (window as unknown as { __cmds: string[] }).__cmds.filter((c) => c === 'go movetime 800').length);
  expect(n).toBe(1);
});

test('item 16: abrir de novo o mesmo endereço recarrega a posição', async ({ page }) => {
  const fen = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
  await page.goto('./?teste=1#/analisar?fen=' + encodeURIComponent(fen));
  await move(page, 'e2', 'e4');
  await expect(page.locator('.pc[data-at="e4"]')).toHaveCount(1);
  await page.evaluate((f) => window.__xadrezTeste!.go('analisar', { fen: f }), fen);
  await expect(page.locator('.pc[data-at="e2"]')).toHaveAttribute('data-piece', 'P');
  await expect(page.locator('.pc[data-at="e4"]')).toHaveCount(0);
});

test('4A: oferecer empate numa posição equilibrada — o computador aceita', async ({ page }) => {
  await page.goto('./#/jogar');
  await page.locator('[data-level="maximo"]').click(); await page.getByTestId('start-game').click();
  await move(page, 'e2', 'e4'); await yourTurn(page);
  await page.getByTestId('offer-draw').click();
  await expect(page.getByTestId('game-status')).toContainText('Empate por acordo', { timeout: 30_000 });
  await expect(page.getByTestId('draw-note')).toContainText('aceitou');
});
