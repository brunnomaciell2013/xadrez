// Fase 3: tabuleiro, Jogar e Analisar no navegador (computador, Android e tela de iPhone).
import { test, expect, type Page } from '@playwright/test';

const PROMO = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1';
const BLACK_TO_MOVE_WHITE_WINNING = '4k3/8/8/8/8/8/3Q4/4K3 b - - 0 1';

async function startGame(page: Page, level = 'iniciante', color = 'w') {
  await page.goto('./#/jogar');
  await page.locator(`[data-color="${color}"]`).click();
  await page.locator(`[data-level="${level}"]`).click();
  await page.getByTestId('start-game').click();
  await expect(page.locator('.board')).toBeVisible();
}

/** joga um lance legal qualquer clicando nas casas, como uma pessoa faria */
async function playAnyMove(page: Page): Promise<boolean> {
  const turn = await page.locator('.board').getAttribute('data-turn');
  const mine = page.locator(turn === 'w' ? '.pc[data-piece]:is([data-piece="P"],[data-piece="N"],[data-piece="B"],[data-piece="R"],[data-piece="Q"],[data-piece="K"])' : '.pc:is([data-piece="p"],[data-piece="n"],[data-piece="b"],[data-piece="r"],[data-piece="q"],[data-piece="k"])');
  const squares = await mine.evaluateAll((els) => els.map((e) => e.getAttribute('data-at')!));
  for (const sq of squares.sort(() => Math.random() - 0.5)) {
    await page.locator(`[data-sq="${sq}"]`).click();
    const t = page.locator('.sq.dot, .sq.cap');
    if (await t.count()) {
      const to = await t.nth(Math.floor(Math.random() * (await t.count()))).getAttribute('data-sq');
      await page.locator(`[data-sq="${to}"]`).click();
      if (await page.locator('.promo').count()) await page.locator('[data-promo="q"]').click();
      return true;
    }
  }
  return false;
}

test('tabuleiro: lance por clique, lance ilegal recusado e resposta do computador', async ({ page }) => {
  await startGame(page);
  await page.locator('[data-sq="e2"]').click();
  await page.locator('[data-sq="e5"]').click();
  await expect(page.locator('.pc[data-at="e2"]')).toHaveAttribute('data-piece', 'P');
  await page.locator('[data-sq="e2"]').click();
  await page.locator('[data-sq="e4"]').click();
  await expect(page.locator('.pc[data-at="e4"]')).toHaveAttribute('data-piece', 'P');
  await expect(page.locator('.mv')).toHaveCount(2, { timeout: 20_000 });
});

test('tabuleiro: lance por arrasto', async ({ page }) => {
  await startGame(page);
  const from = await page.locator('[data-sq="g1"]').boundingBox(), to = await page.locator('[data-sq="f3"]').boundingBox();
  await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
  await page.mouse.down();
  await page.mouse.move(from!.x + 20, from!.y - 20, { steps: 3 });
  await page.mouse.move(to!.x + to!.width / 2, to!.y + to!.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('.pc[data-at="f3"]')).toHaveAttribute('data-piece', 'N');
});

test('tabuleiro: promoção com escolha da peça e virar o tabuleiro', async ({ page }) => {
  await page.goto('./#/analisar?fen=' + encodeURIComponent(PROMO));
  await page.locator('[data-sq="e7"]').click();
  await page.locator('[data-sq="e8"]').click();
  await expect(page.locator('.promo')).toBeVisible();
  await page.locator('[data-promo="n"]').click();
  await expect(page.locator('.pc[data-at="e8"]')).toHaveAttribute('data-piece', 'N');
  await page.getByTestId('flip').click();
  await expect(page.locator('.board')).toHaveAttribute('data-bottom', 'b');
});

test('jogar até o fim contra o Stockfish, salvar e abrir na análise', async ({ page }, info) => {
  test.skip(info.project.name !== 'computador', 'partida longa: só no computador');
  test.setTimeout(240_000);
  await startGame(page, 'maximo');
  for (let i = 0; i < 300; i++) {
    const st = await page.getByTestId('game-status').innerText();
    if (/vencem|Empate/.test(st)) break;
    if (/Sua vez/.test(st)) await playAnyMove(page); else await page.waitForTimeout(100);
  }
  await expect(page.getByTestId('game-status')).toContainText(/vencem|Empate/);
  const n = await page.locator('.mv').count();
  await page.getByTestId('analyze-game').click();
  await expect(page.locator('[data-testid="movelist"] .mv')).toHaveCount(n);
});

test('analisar: 3 linhas diferentes e nota do ponto de vista das brancas', async ({ page }) => {
  await page.goto('./#/analisar?fen=' + encodeURIComponent(BLACK_TO_MOVE_WHITE_WINNING));
  await expect(page.getByTestId('line-3')).toBeVisible({ timeout: 30_000 });
  const moves = await page.locator('[data-testid^="line-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-move')));
  expect(new Set(moves).size).toBe(3);
  await expect(page.getByTestId('line-1').locator('.score')).toHaveText(/^(\+|M)/);
  await expect(page.locator('[data-arrow]')).toHaveCount(3);
});

test('analisar: PGN, navegação e gráfico da partida', async ({ page }) => {
  await page.goto('./#/analisar');
  await page.locator('.load summary').click();
  await page.getByTestId('load-input').fill('[White "Ana"]\n[Black "Bruno"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *');
  await page.getByTestId('load-btn').click();
  await expect(page.locator('[data-testid="movelist"] .mv')).toHaveCount(6);
  await page.getByTestId('next').click(); await page.getByTestId('next').click();
  await expect(page.locator('.mv.on')).toHaveText(/e5/);
  await page.getByTestId('run-graph').click();
  await expect(page.getByTestId('evalgraph')).toBeVisible({ timeout: 60_000 });
});

test('telas sem rolagem lateral', async ({ page }) => {
  for (const h of ['#/', '#/jogar', '#/analisar']) {
    await page.goto('./' + h);
    await page.waitForTimeout(300);
    const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(sw, h).toBeLessThanOrEqual(iw);
  }
});
