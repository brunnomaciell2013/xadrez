// Etapa 4F: preferências (leitura segura, nome do jogador, última configuração da partida), linhas de
// "Minhas partidas" (resultado do ponto de vista do usuário, interrompida, importada, partidas antigas)
// e o nome do jogador no PGN exportado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  readTheme, readSounds, readPlayerName, pgnPlayerName, cleanPlayerName, readPlaySetup, playSetupPatch, DEFAULT_SETUP, NAME_MAX, KEYS
} from '../../src/modules/settings/index.ts';
import { historyRow, historyRows, exportable, fullMoves, pgnControlLabel, isListed } from '../../src/modules/history/index.ts';
import { writeRecord, writeRecords, readPgn, playerNames, importedRecord } from '../../src/modules/pgn/index.ts';
import type { GameRecord } from '../../src/modules/storage/types.ts';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const game = (id: string, date: number, extra: Partial<GameRecord> = {}): GameRecord =>
  ({ kind: 'game', id, date, startFen: START, moves: [{ uci: 'e2e4', san: 'e4' }, { uci: 'e7e5', san: 'e5' }, { uci: 'g1f3', san: 'Nf3' }], userColor: 'w', level: 'casual', ...extra });

test('preferências: tema, sons e valores estranhos voltam ao padrão', () => {
  assert.equal(readTheme({}), 'auto');
  assert.equal(readTheme({ theme: 'escuro' }), 'escuro');
  assert.equal(readTheme({ theme: 'claro' }), 'claro');
  assert.equal(readTheme({ theme: 'roxo' }), 'auto');
  assert.equal(readTheme(null), 'auto');
  assert.equal(readTheme([] as unknown as Record<string, unknown>), 'auto');
  assert.equal(readSounds({}), false, 'sons desligados por padrão (decisão 5)');
  assert.equal(readSounds({ sounds: 'sim' }), false);
  assert.equal(readSounds({ sounds: true }), true);
  // configurações da versão 6 (outros nomes) não atrapalham
  assert.equal(readTheme({ tema: 'escuro', voz: true }), 'auto');
});

test('nome do jogador: limpo, até 30 letras, vazio = "Você"', () => {
  assert.equal(cleanPlayerName('  Bruno   Maciel '), 'Bruno Maciel');
  assert.equal(cleanPlayerName('Ana\nPaula\t\u0000X'), 'Ana Paula X');
  assert.equal(cleanPlayerName(42), '');
  assert.equal(cleanPlayerName('x'.repeat(50)).length, NAME_MAX);
  assert.equal(Array.from(cleanPlayerName('♞'.repeat(40))).length, NAME_MAX, 'conta letras, não bytes');
  assert.equal(cleanPlayerName('José "Zé" \\ Silva'), 'José "Zé" \\ Silva', 'aspas e barras são aceitas (o PGN escreve com escape)');
  assert.equal(readPlayerName({ playerName: '  Bruno ' }), 'Bruno');
  assert.equal(pgnPlayerName({}), 'Você');
  assert.equal(pgnPlayerName({ playerName: '   ' }), 'Você');
  assert.equal(pgnPlayerName({ playerName: 'Bruno' }), 'Bruno');
});

test('última configuração da partida: guardada e conferida', () => {
  assert.deepEqual(readPlaySetup({}), DEFAULT_SETUP);
  const p = { color: 'b' as const, level: 'avancado', tc: '3+2', min: '12', inc: '0' };
  const s = playSetupPatch(p);
  assert.deepEqual(Object.keys(s), [KEYS.playSetup], 'grava só a própria chave');
  assert.deepEqual(readPlaySetup(s), p);
  assert.deepEqual(readPlaySetup({ playSetup: { color: 'sorteio', level: 'maximo', tc: 'custom', min: '45', inc: '30' } }),
    { color: 'sorteio', level: 'maximo', tc: 'custom', min: '45', inc: '30' });
  // dados estranhos ou de versão futura: cada campo volta ao padrão, sem travar a tela
  assert.deepEqual(readPlaySetup({ playSetup: { color: 'verde', level: 'deus', tc: '99+99', min: 'abc', inc: -3 } }), DEFAULT_SETUP);
  assert.deepEqual(readPlaySetup({ playSetup: 'texto' }), DEFAULT_SETUP);
  assert.equal(readPlaySetup({ playSetup: { min: 20, inc: 5 } }).min, '20', 'número também é aceito');
});

test('Minhas partidas: resultado do ponto de vista do usuário, motivo, tempo e lances', () => {
  const w = historyRow(game('a', 1, { result: '1-0', reason: 'checkmate', timeControl: '3+2' }));
  assert.equal(w.outcome, 'vitoria'); assert.equal(w.resultText, 'Vitória'); assert.equal(w.reasonText, 'por xeque-mate');
  assert.equal(w.control, '3 + 2'); assert.equal(w.moves, 2, '3 meios-lances = 2 lances'); assert.equal(w.opponent, 'Computador (Casual)');
  const l = historyRow(game('b', 1, { result: '1-0', userColor: 'b', reason: 'timeout', timeControl: '1+0', level: 'maximo' }));
  assert.equal(l.outcome, 'derrota'); assert.equal(l.reasonText, 'por tempo esgotado'); assert.equal(l.opponent, 'Computador (Máximo)'); assert.equal(l.userColor, 'b');
  const d = historyRow(game('c', 1, { result: '1/2-1/2', reason: 'agreement', timeControl: null }));
  assert.equal(d.outcome, 'empate'); assert.equal(d.reasonText, 'por acordo'); assert.equal(d.control, 'Sem relógio');
  const c = historyRow(game('d', 1, { result: '*', timeControl: 'personalizado-7+4' }));
  assert.equal(c.outcome, 'interrompida'); assert.equal(c.control, 'Personalizado 7 + 4'); assert.equal(c.reasonText, '');
  const a = historyRow(game('e', 1, { result: '*' }), 'e');
  assert.equal(a.outcome, 'andamento', 'a partida aberta no Jogar aparece "Em andamento"');
});

test('Minhas partidas: partidas antigas (versão 6, Fases 2 e 3) e dados incompletos não quebram a lista', () => {
  const old = { kind: 'game', id: 'v6-1', date: 5, startFen: START, moves: [{ uci: 'e2e4', san: 'e4' }], userColor: 'w', result: '0-1', summary: { acc: 70 } } as GameRecord;
  const r = historyRow(old);
  assert.equal(r.control, 'Sem relógio'); assert.equal(r.opponent, 'Computador'); assert.equal(r.outcome, 'derrota'); assert.equal(r.moves, 1);
  const weird = historyRow({ kind: 'game', id: 'x', date: 9, startFen: START, moves: undefined as unknown as GameRecord['moves'], userColor: 'w', result: 'qualquer' } as GameRecord);
  assert.equal(weird.moves, 0); assert.equal(weird.outcome, 'interrompida');
  assert.equal(fullMoves(0), 0); assert.equal(fullMoves(1), 1); assert.equal(fullMoves(2), 1); assert.equal(fullMoves(81), 41);
});

test('Minhas partidas: importadas mostram os jogadores do arquivo, resultado neutro e o tempo do cabeçalho', () => {
  const pgn = '[White "Magnus"]\n[Black "Hikaru"]\n[Result "0-1"]\n[TimeControl "180+2"]\n[Date "2024.05.01"]\n\n1. e4 e5 2. Nf3 0-1\n';
  const rec = importedRecord(readPgn(pgn).games[0], 1_000);
  const r = historyRow(rec);
  assert.equal(r.source, 'pgn'); assert.equal(r.outcome, 'importada'); assert.equal(r.opponent, 'Magnus × Hikaru');
  assert.equal(r.resultText, '0-1'); assert.equal(r.control, '3 + 2'); assert.equal(r.userColor, null);
  assert.equal(pgnControlLabel('600'), '10 + 0'); assert.equal(pgnControlLabel('-'), 'Sem relógio'); assert.equal(pgnControlLabel(undefined), '—');
  assert.equal(pgnControlLabel('90+30'), '1,5 + 30'); assert.equal(pgnControlLabel('40/7200:3600'), '—');
});

test('Minhas partidas: mais nova primeiro, sem partidas de teste; "Exportar todas" na ordem jogada', () => {
  const gs = [game('jogo-1', 100), game('teste-9', 999), game('jogo-3', 300), game('jogo-2', 200)];
  assert.deepEqual(historyRows(gs).map((r) => r.id), ['jogo-3', 'jogo-2', 'jogo-1']);
  assert.deepEqual(exportable(gs).map((g) => g.id), ['jogo-1', 'jogo-2', 'jogo-3']);
  assert.equal(isListed(game('teste-1', 1)), false);
  // mesma data: ordem estável
  assert.deepEqual(historyRows([game('b', 1), game('a', 1), game('c', 1)]).map((r) => r.id), ['c', 'b', 'a']);
  // 1.000 partidas: rápido
  const many = Array.from({ length: 1000 }, (_, i) => game('g' + i, i));
  const t0 = performance.now(); const rows = historyRows(many); const ms = performance.now() - t0;
  assert.equal(rows.length, 1000); assert.equal(rows[0].id, 'g999'); assert.ok(ms < 500, `${ms.toFixed(0)} ms`);
});

test('PGN: nome do jogador no lugar de "Você", nos dois lados; sem nome continua "Você"', () => {
  assert.deepEqual(playerNames({ userColor: 'w', level: 'casual' }), { White: 'Você', Black: 'Computador (nível Casual)' });
  assert.deepEqual(playerNames({ userColor: 'b', level: 'casual' }, 'Bruno'), { White: 'Computador (nível Casual)', Black: 'Bruno' });
  assert.deepEqual(playerNames({ userColor: 'w', level: 'casual' }, '   '), { White: 'Você', Black: 'Computador (nível Casual)' });
  const rec = game('jogo-9', Date.UTC(2026, 11, 15, 12), { result: '1-0', reason: 'checkmate', userColor: 'b' });
  const text = writeRecord(rec, { userName: 'José "Zé" Silva' });
  const back = readPgn(text).games[0];
  assert.equal(back.status, 'ok');
  assert.equal(back.tags.Black, 'José "Zé" Silva', 'aspas voltam iguais (escape do PGN)');
  assert.equal(back.tags.White, 'Computador (nível Casual)');
  assert.equal(back.tags.AppGameId, 'jogo-9', 'identidade da partida não muda com o nome');
  assert.equal(readPgn(writeRecord(rec)).games[0].tags.Black, 'Você');
  // várias partidas: o nome vale para todas (e o índice do map não vira opção)
  const all = readPgn(writeRecords([game('a', 1), game('b', 2, { userColor: 'b' })], { userName: 'Bruno' })).games;
  assert.equal(all.length, 2); assert.equal(all[0].tags.White, 'Bruno'); assert.equal(all[1].tags.Black, 'Bruno');
  // partida importada guardada: o nome NÃO é trocado (os jogadores são os do arquivo)
  const imp = importedRecord(readPgn('[White "A"]\n[Black "B"]\n[Result "*"]\n\n1. d4 *\n').games[0], 1);
  const ti = readPgn(writeRecord(imp, { userName: 'Bruno' })).games[0];
  assert.equal(ti.tags.White, 'A'); assert.equal(ti.tags.Black, 'B');
});
