// Etapa 4C: o relógio na tela Jogar, testado no app de verdade (computador, celular e tamanho de iPhone).
// Escolha do tempo, alternância, incremento, pouco tempo, perda por tempo (usuário e computador),
// partidas completas com e sem relógio, pausa, desfazer, sons e responsividade.
// Para não esperar minutos reais, os testes de perda por tempo adiantam o relógio do navegador (page.clock).
import { test, expect, type Page } from '@playwright/test';

async function setup(page: Page, o: { tc?: string; color?: 'w' | 'b'; level?: string } = {}) {
  await page.goto('./?teste=1#/jogar');
  if (o.color) await page.locator(`[data-color="${o.color}"]`).click();
  if (o.tc) await page.locator(`[data-tc="${o.tc}"]`).click();
  await page.locator(`[data-level="${o.level ?? 'iniciante'}"]`).click();
  await page.getByTestId('start-game').click();
}
async function move(page: Page, a: string, b: string) { await page.locator(`[data-sq="${a}"]`).click(); await page.locator(`[data-sq="${b}"]`).click(); }
async function yourTurn(page: Page) { await expect(page.getByTestId('game-status')).toContainText('Sua vez', { timeout: 30_000 }); }
const ms = async (page: Page, side: 'w' | 'b') => Number(await page.getByTestId(`clock-${side}`).getAttribute('data-ms'));
const info = (page: Page) => page.evaluate(() => window.__xadrezTeste!.play.info());

/** Joga a partida até o fim com lances do usuário escolhidos por sorteio fixo (sempre a mesma partida para a mesma resposta). */
async function playToEnd(page: Page, maxPlies = 500): Promise<number> {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (;;) {
    await page.waitForFunction(() => { const i = window.__xadrezTeste!.play.info()!; return !!i.status || (!i.thinking && i.turn === i.user); }, null, { timeout: 30_000 });
    const i = (await info(page))!;
    if (i.status) return i.plies;
    if (i.plies >= maxPlies) { await page.getByTestId('resign').click(); return i.plies; }
    const caps = i.legal;
    expect(await page.evaluate((u) => window.__xadrezTeste!.play.move(u), caps[Math.floor(rnd() * caps.length)])).toBe(true);
  }
}

test('4C: escolha do tempo — sem relógio é o padrão; prontos; personalizado com conferência', async ({ page }) => {
  await page.goto('./#/jogar');
  await expect(page.locator('[data-tc="none"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.tc-chips [data-tc]')).toHaveCount(10);
  await page.locator('[data-tc="5+3"]').click();
  await expect(page.getByTestId('start-game')).toHaveText('Começar partida · 5 + 3');
  await expect(page.getByTestId('tc-desc')).toContainText('5 min para cada lado + 3 s a cada lance');
  await page.locator('[data-tc="custom"]').click();
  for (const [m, i, msg] of [['0', '0', 'Minutos'], ['91', '5', 'Minutos'], ['10', '61', 'Incremento'], ['', '2', 'Minutos']]) {
    await page.getByTestId('tc-min').fill(m); await page.getByTestId('tc-inc').fill(i);
    await expect(page.getByTestId('tc-error')).toContainText(msg);
    await expect(page.getByTestId('start-game')).toBeDisabled();
  }
  await page.getByTestId('tc-min').fill('7'); await page.getByTestId('tc-inc').fill('4');
  await expect(page.getByTestId('tc-error')).toHaveCount(0);
  await page.locator('[data-level="iniciante"]').click();
  await page.getByTestId('start-game').click();
  await expect(page.getByTestId('clock-w')).toHaveText(/7:00/);
  await expect(page.getByTestId('clock-b')).toHaveText(/7:00/);
  await expect(page.getByTestId('tc-tag')).toContainText('Personalizado 7 + 4');
  await expect(page.getByTestId('clock-hint')).toBeVisible();
  // com relógio: sem desfazer e sem pausa (decisões 1 e 2)
  await expect(page.getByTestId('undo')).toHaveCount(0);
  await expect(page.getByTestId('pause')).toHaveCount(0);
  // a escolha fica lembrada ao voltar para a configuração
  await page.getByTestId('new-game').click();
  await expect(page.locator('[data-tc="custom"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('tc-min')).toHaveValue('7');
});

test('4C: alternância dos relógios e incremento (3+2, usuário de brancas)', async ({ page }) => {
  await setup(page, { tc: '3+2' });
  await expect(page.getByTestId('clock-w')).toHaveText(/3:00/);
  await expect(page.getByTestId('clock-w')).toHaveClass(/active/);            // é a vez das brancas…
  await expect(page.getByTestId('clock-w')).not.toHaveClass(/running/);       // …mas o 1º lance é grátis
  await page.waitForTimeout(1500);
  expect(await ms(page, 'w')).toBe(180_000);
  await move(page, 'e2', 'e4'); await yourTurn(page);
  // primeiros lances grátis + 2 s de incremento para cada lado
  expect(await ms(page, 'w')).toBeGreaterThan(181_500);
  expect(await ms(page, 'b')).toBe(182_000);
  await expect(page.getByTestId('clock-hint')).toHaveCount(0);
  await expect(page.getByTestId('clock-w')).toHaveClass(/running/);
  await expect(page.getByTestId('clock-b')).not.toHaveClass(/active/);
  await expect(page.getByTestId('player-bottom')).toHaveClass(/turn/);
  await page.waitForTimeout(2000);
  const w1 = await ms(page, 'w');
  expect(w1).toBeLessThan(180_600); expect(w1).toBeGreaterThan(179_000);     // ~2 s descontados das brancas
  expect(await ms(page, 'b')).toBe(182_000);                                 // o relógio das pretas não andou
  await move(page, 'g1', 'f3');
  const wAfter = await ms(page, 'w');
  expect(wAfter).toBeGreaterThan(w1 + 1_500);                                 // +2 s de incremento
  await yourTurn(page);
  const b2 = await ms(page, 'b');
  expect(b2).toBeLessThanOrEqual(184_000); expect(b2).toBeGreaterThan(182_000); // pretas gastaram pouco e ganharam 2 s
  await expect(page.getByTestId('clock-w')).toHaveClass(/active/);
  // conferência com o estado interno do relógio
  const snap = (await info(page))!.clock!;
  expect(snap.spent.slice(0, 2)).toEqual([0, 0]);
  expect(snap.after[2]).toBe(snap.after[0] - snap.spent[2] + 2_000);
});

test('4C: usuário de pretas — o computador começa e o relógio dele mostra o incremento (1+1)', async ({ page }) => {
  await setup(page, { tc: '1+1', color: 'b' });
  await yourTurn(page);
  await expect(page.getByTestId('clock-w')).toHaveText(/1:01/);
  await expect(page.getByTestId('clock-b')).toHaveText(/1:00/);
  await expect(page.getByTestId('player-top').getByTestId('clock-w')).toBeVisible();      // o computador (brancas) fica em cima
  await expect(page.getByTestId('player-bottom').getByTestId('clock-b')).toBeVisible();
  await move(page, 'e7', 'e5'); await yourTurn(page);
  // seu 1º lance foi grátis e ganhou 1 s (1:01); agora o seu relógio já corre de novo
  expect((await info(page))!.clock!.after.slice(0, 2)).toEqual([61_000, 61_000]);
  const b = await ms(page, 'b');
  expect(b).toBeLessThanOrEqual(61_000); expect(b).toBeGreaterThan(59_000);
  await expect(page.getByTestId('clock-b')).toHaveClass(/running/);
  await page.getByTestId('flip').click();                                     // virar leva os relógios junto
  await expect(page.getByTestId('player-top').getByTestId('clock-b')).toBeVisible();
});

test('4C: perda por tempo do usuário — partida encerra, relógio zerado em vermelho, partida salva', async ({ page }) => {
  await page.clock.install();
  await setup(page, { tc: '1+0' });
  await move(page, 'e2', 'e4'); await yourTurn(page);
  await page.clock.fastForward(49_000);
  await expect(page.getByTestId('clock-w')).toHaveClass(/low/);               // abaixo de 10 s: pouco tempo
  await expect(page.getByTestId('clock-w')).toHaveText(/0:\d\d\.\d/);         // com décimos
  await expect(page.getByTestId('clock-b')).not.toHaveClass(/low/);
  await page.clock.fastForward(12_000);
  await expect(page.getByTestId('game-status')).toContainText('Pretas vencem por tempo esgotado');
  await expect(page.getByTestId('end-note')).toContainText('Seu tempo acabou');
  await expect(page.getByTestId('clock-w')).toHaveText(/0:00\.0/);
  await expect(page.getByTestId('clock-w')).toHaveClass(/flagged/);
  await expect(page.getByTestId('resign')).toHaveCount(0);
  await move(page, 'd2', 'd4');                                               // tabuleiro travado
  expect((await info(page))!.plies).toBe(2);
  await expect.poll(async () => page.evaluate(async () => {
    const g = (await window.__xadrezTeste!.storage.listGames()).at(-1);
    return g ? [g.result, g.reason, g.timeControl] : null;
  })).toEqual(['0-1', 'timeout', '1+0']);
});

test('4C: perda por tempo do computador enquanto pensa — o lance dele não entra', async ({ page }) => {
  await page.clock.install();
  await setup(page, { tc: '1+0', level: 'maximo' });
  await move(page, 'e2', 'e4'); await yourTurn(page);
  await move(page, 'g1', 'f3');
  await page.clock.fastForward(61_000);                                        // o computador "demora" demais
  await expect(page.getByTestId('game-status')).toContainText('Brancas vencem por tempo esgotado');
  await expect(page.getByTestId('end-note')).toContainText('O tempo do computador acabou');
  await expect(page.getByTestId('clock-b')).toHaveClass(/flagged/);
  await page.waitForTimeout(2_000);
  expect((await info(page))!.plies).toBe(3);
});

test('4C: partida completa com relógio (2+1) até o fim — tempos conferidos e congelados no final', async ({ page }) => {
  test.setTimeout(240_000);
  await setup(page, { tc: '2+1' });
  const plies = await playToEnd(page);
  const i = (await info(page))!;
  expect(i.status).toBeTruthy();
  expect(i.status!.reason).not.toMatch(/timeout/);
  const snap = i.clock!;
  expect(snap.stoppedAt).not.toBeNull();
  expect(snap.after.length).toBe(plies);
  // cada lance: saldo anterior − tempo gasto + 1 s de incremento
  for (let k = 0; k < plies; k++) expect(snap.after[k]).toBe((k < 2 ? 120_000 : snap.after[k - 2]) - snap.spent[k] + 1_000);
  const w = await ms(page, 'w'), b = await ms(page, 'b');
  await page.waitForTimeout(1_500);
  expect([await ms(page, 'w'), await ms(page, 'b')]).toEqual([w, b]);          // relógios parados
  await expect(page.locator('.clock.active')).toHaveCount(0);
  await expect.poll(async () => page.evaluate(async () => {
    const g = (await window.__xadrezTeste!.storage.listGames()).at(-1);
    return g ? [g.moves.length, g.timeControl, g.result !== '*'] : null;
  })).toEqual([plies, '2+1', true]);
});

test('4C: partida completa sem relógio — pausar, continuar, desfazer e jogar até o fim', async ({ page }) => {
  test.setTimeout(240_000);
  await setup(page, { level: 'maximo' });                                    // pensa 1 s: dá tempo de pausar no meio
  await expect(page.locator('[role="timer"]')).toHaveCount(0);
  await expect(page.getByTestId('tc-tag')).toContainText('Sem relógio');
  await move(page, 'e2', 'e4'); await yourTurn(page);
  await page.getByTestId('pause').click();
  await expect(page.getByTestId('pause-cover')).toBeVisible();
  await expect(page.getByTestId('game-status')).toContainText('Partida pausada');
  await expect(page.getByTestId('offer-draw')).toBeDisabled();
  await page.getByTestId('resume').click();
  await expect(page.getByTestId('pause-cover')).toHaveCount(0);
  await move(page, 'd2', 'd4'); await yourTurn(page);
  await page.getByTestId('undo').click(); await yourTurn(page);
  expect((await info(page))!.plies).toBe(2);
  // pausar enquanto o computador pensa: ele para e retoma ao continuar
  await move(page, 'g1', 'f3');
  await page.getByTestId('pause').click();
  await page.waitForTimeout(1_000);
  expect((await info(page))!.plies).toBe(3);
  await page.getByTestId('resume').click(); await yourTurn(page);
  expect((await info(page))!.plies).toBe(4);
  await playToEnd(page);
  expect((await info(page))!.status).toBeTruthy();
  await expect(page.getByTestId('pause')).toHaveCount(0);
});

test('4C: sons desligados por padrão; ligar toca e fica guardado', async ({ page }) => {
  await setup(page, { tc: '5+0' });
  await expect(page.getByTestId('sound-toggle')).toHaveAttribute('aria-pressed', 'false');
  await move(page, 'e2', 'e4'); await yourTurn(page);
  expect(await page.evaluate(() => window.__xadrezTeste!.play.sounds())).toEqual([]);
  await page.getByTestId('sound-toggle').click();
  await expect(page.getByTestId('sound-toggle')).toHaveAttribute('aria-pressed', 'true');
  await move(page, 'd2', 'd4'); await yourTurn(page);
  const played = await page.evaluate(() => window.__xadrezTeste!.play.sounds());
  expect(played).toHaveLength(3);                                             // amostra + seu lance + resposta
  for (const k of played) expect(['move', 'capture']).toContain(k);
  await page.reload();
  // etapa 4D: ao atualizar, a partida em andamento volta; o som continua ligado nela e numa partida nova
  await expect(page.getByTestId('sound-toggle')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('new-game').click();
  await setup(page, { tc: '5+0' });
  await expect(page.getByTestId('sound-toggle')).toHaveAttribute('aria-pressed', 'true');
});

test('4C: responsividade — relógios legíveis e dentro da tela, sem rolagem lateral, também deitado', async ({ page }, info2) => {
  const sizes = [page.viewportSize()!];
  if (info2.project.name !== 'computador') sizes.push({ width: sizes[0].height, height: sizes[0].width });   // celular deitado
  await page.goto('./#/jogar');
  for (const v of sizes) {
    await page.setViewportSize(v);
    if (await page.getByTestId('new-game').count()) await page.getByTestId('new-game').click();
    await page.locator('[data-tc="custom"]').click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `configuração ${v.width}×${v.height}`).toBe(true);
    for (const b of await page.locator('.tc').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(40);   // fácil de tocar
    await page.locator('[data-tc="3+2"]').click();
    await page.locator('[data-level="iniciante"]').click();
    await page.getByTestId('start-game').click();
    await move(page, 'e2', 'e4'); await yourTurn(page);
    const menuTop = await page.evaluate(() => {
      const m = document.querySelector('.menu') as HTMLElement; const r = m.getBoundingClientRect();
      return r.top > innerHeight / 2 ? r.top : innerHeight;      // menu inferior do celular
    });
    for (const id of ['clock-w', 'clock-b']) {
      const c = page.getByTestId(id);
      const box = (await c.boundingBox())!;
      expect(box.x, id).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, id).toBeLessThanOrEqual(v.width + 1);
      expect(box.y, id).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, `${id} visível sem rolar (${v.width}×${v.height})`).toBeLessThanOrEqual(menuTop + 1);
      expect(parseFloat(await c.evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
    }
    const board = (await page.locator('.board').boundingBox())!;
    const top = (await page.getByTestId('clock-b').boundingBox())!, bot = (await page.getByTestId('clock-w').boundingBox())!;
    expect(top.y + top.height).toBeLessThanOrEqual(board.y + 1);                 // relógio do computador acima do tabuleiro
    expect(bot.y).toBeGreaterThanOrEqual(board.y + board.height - 1);            // o seu, abaixo
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `jogo ${v.width}×${v.height}`).toBe(true);
    await page.screenshot({ path: info2.outputPath(`relogio-${v.width}x${v.height}.png`) });
  }
});
