// Testes da Fase 3 que não precisam do navegador: contas do tabuleiro, partida, avaliação e navegação.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sqName, sqIndex, displayPos, squareFromPoint, findMove, targetsFrom, assignIds, boardFromFen } from '../../src/modules/board/geometry.ts';
import { GameSession, sanLine, moveNumberLabel, LEVELS, levelById } from '../../src/modules/game/index.ts';
import { whiteShare, graphValue, describe } from '../../src/modules/analysis/evaluation.ts';
import { parseHash } from '../../src/app/route.ts';
import { newGame, START_FEN } from '../../src/modules/rules/index.ts';

test('tabuleiro: nomes e índices das casas batem com o motor de regras', () => {
  assert.equal(sqName(0), 'a8'); assert.equal(sqName(63), 'h1'); assert.equal(sqName(52), 'e2');
  for (let i = 0; i < 64; i++) assert.equal(sqIndex(sqName(i)), i);
  assert.equal(sqIndex('z9'), -1);
});

test('tabuleiro: virar troca a posição na tela, e o toque acha a casa certa dos dois lados', () => {
  assert.deepEqual(displayPos(sqIndex('a1'), 'w'), { col: 0, row: 7 });
  assert.deepEqual(displayPos(sqIndex('a1'), 'b'), { col: 7, row: 0 });
  assert.equal(squareFromPoint(10, 790, 800, 'w'), sqIndex('a1'));
  assert.equal(squareFromPoint(10, 790, 800, 'b'), sqIndex('h8'));
  assert.equal(squareFromPoint(-1, 5, 800, 'w'), -1);
  assert.equal(squareFromPoint(400, 800, 800, 'w'), -1, 'borda de fora não conta');
});

test('tabuleiro: lances possíveis e promoção pedem escolha', () => {
  const g = newGame(START_FEN);
  assert.deepEqual([...targetsFrom(g.moves(), sqIndex('e2'))].map(sqName).sort(), ['e3', 'e4']);
  assert.equal(findMove(g.moves(), sqIndex('e2'), sqIndex('e5')), null, 'lance ilegal recusado');
  const p = newGame('8/4P3/8/8/8/8/k7/4K3 w - - 0 1');
  assert.equal(findMove(p.moves(), sqIndex('e7'), sqIndex('e8')), 'promocao');
  const m = findMove(p.moves(), sqIndex('e7'), sqIndex('e8'), 'n');
  assert.ok(m && m !== 'promocao' && m.promotion?.toLowerCase() === 'n');
});

test('tabuleiro: animação mantém a identidade da peça que andou (inclusive roque e promoção)', () => {
  const a = assignIds([], boardFromFen(START_FEN));
  const s = new GameSession(START_FEN, ['e2e4']);
  const b = assignIds(a, boardFromFen(s.fen));
  const idE2 = a.find((p) => p.sq === sqIndex('e2'))!.id;
  assert.equal(b.find((p) => p.sq === sqIndex('e4'))!.id, idE2, 'o peão de e2 é o mesmo que chegou em e4');
  assert.equal(b.length, 32);
  const c0 = assignIds([], boardFromFen('r3k3/8/8/8/8/8/8/4K2R w Kk - 0 1'));
  const c1 = assignIds(c0, boardFromFen(new GameSession('r3k3/8/8/8/8/8/8/4K2R w Kk - 0 1', ['e1g1']).fen));
  assert.equal(c1.find((p) => p.sq === sqIndex('f1'))!.id, c0.find((p) => p.sq === sqIndex('h1'))!.id, 'a torre do roque desliza');
  const p0 = assignIds([], boardFromFen('8/4P3/8/8/8/8/k7/4K3 w - - 0 1'));
  const p1 = assignIds(p0, boardFromFen('4Q3/8/8/8/8/8/k7/4K3 b - - 0 1'));
  assert.equal(p1.find((p) => p.sq === sqIndex('e8'))!.id, p0.find((p) => p.sq === sqIndex('e7'))!.id, 'o peão promovido continua a mesma peça');
});

test('partida: desfazer, xeque, mate e registro para salvar', () => {
  const s = new GameSession();
  ['f2f3', 'e7e5', 'g2g4'].forEach((u) => assert.ok(s.makeUci(u)));
  assert.equal(s.status(), null);
  s.makeUci('d8h4');
  assert.deepEqual(s.status(), { result: '0-1', reason: 'checkmate' });
  assert.equal(s.checkSquare(), sqIndex('e1'));
  assert.equal(s.legalMoves().length, 0, 'sem lances depois do mate');
  const r = s.toRecord('j1', 'w', 'casual', 5);
  assert.equal(r.result, '0-1'); assert.equal(r.moves.length, 4); assert.equal(r.moves[3].san, 'Qh4#');
  s.undo(2);
  assert.equal(s.plies.length, 2); assert.equal(s.status(), null); assert.equal(s.turn, 'w');
  s.resign('w');
  assert.deepEqual(s.status(), { result: '0-1', reason: 'resign' });
});

test('partida: notação dos lances e números', () => {
  assert.deepEqual(sanLine(START_FEN, ['e2e4', 'e7e5', 'g1f3', 'xx']), ['e4', 'e5', 'Nf3']);
  assert.equal(moveNumberLabel(START_FEN, 0), '1.');
  assert.equal(moveNumberLabel(START_FEN, 1), '1...');
  assert.equal(moveNumberLabel('8/8/8/8/8/8/k7/4K3 b - - 0 12', 0), '12...');
  assert.equal(moveNumberLabel('8/8/8/8/8/8/k7/4K3 b - - 0 12', 1), '13.');
});

test('níveis provisórios: 5 níveis, do mais fraco ao mais forte', () => {
  assert.equal(LEVELS.length, 5);
  for (let i = 1; i < LEVELS.length; i++) assert.ok(LEVELS[i].skill > LEVELS[i - 1].skill);
  assert.equal(levelById('nada').id, 'casual');
  assert.equal(levelById('maximo').skill, 20);
});

test('avaliação: barra, gráfico e frase sempre do lado das brancas', () => {
  assert.equal(whiteShare({ cp: 0 }), 50);
  assert.ok(whiteShare({ cp: 100 }) > 55 && whiteShare({ cp: 100 }) < 65);
  assert.ok(whiteShare({ cp: -300 }) < 25);
  assert.equal(whiteShare({ mate: 3 }), 100); assert.equal(whiteShare({ mate: -2 }), 0);
  assert.ok(whiteShare({ cp: 5000 }) <= 97, 'sem mate a barra nunca enche');
  assert.equal(graphValue({ cp: 2500 }), 10); assert.equal(graphValue({ mate: -1 }), -10); assert.equal(graphValue({ cp: -150 }), -1.5);
  assert.equal(describe({ cp: 10 }), 'Posição equilibrada');
  assert.equal(describe({ cp: -180 }), 'Pretas melhores');
  assert.equal(describe({ mate: 2 }), 'Brancas dão mate em 2');
});

test('navegação: endereços das telas', () => {
  assert.equal(parseHash('').view, 'inicio');
  assert.equal(parseHash('#/jogar').view, 'jogar');
  const r = parseHash('#/analisar?jogo=abc');
  assert.equal(r.view, 'analisar'); assert.equal(r.params.get('jogo'), 'abc');
  assert.equal(parseHash('#/qualquer').view, 'inicio');
});
