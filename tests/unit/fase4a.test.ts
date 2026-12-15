// Etapa 4A: empate por acordo (as regras conferidas com o Stockfish estão em rules-oracle.test.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computerAcceptsDraw, DRAW_ACCEPT_CP, GameSession } from '../../src/modules/game/index.ts';

test('empate: computador aceita posição equilibrada ou pior para ele', () => {
  assert.equal(computerAcceptsDraw({ cp: 0 }, 'b'), true, 'igual');
  assert.equal(computerAcceptsDraw({ cp: 30 }, 'b'), true, 'brancas (você) melhores: pretas (computador) aceitam');
  assert.equal(computerAcceptsDraw({ cp: -DRAW_ACCEPT_CP }, 'b'), true, 'no limite de +0,20 para ele');
  assert.equal(computerAcceptsDraw({ mate: 3 }, 'b'), true, 'computador levando mate aceita');
});

test('empate: computador recusa quando está melhor', () => {
  assert.equal(computerAcceptsDraw({ cp: -21 }, 'b'), false, 'pretas +0,21');
  assert.equal(computerAcceptsDraw({ cp: 150 }, 'w'), false, 'brancas (computador) +1,50');
  assert.equal(computerAcceptsDraw({ mate: -2 }, 'b'), false, 'mate a favor do computador');
});

test('empate por acordo encerra a partida e desfazer reabre', () => {
  const s = new GameSession(undefined, ['e2e4', 'e7e5']);
  s.agreeDraw();
  assert.deepEqual(s.status(), { result: '1/2-1/2', reason: 'agreement' });
  assert.equal(s.legalMoves().length, 0);
  assert.equal(s.toRecord('x', 'w', 'casual', 1).result, '1/2-1/2');
  s.undo(2);
  assert.equal(s.status(), null);
});
