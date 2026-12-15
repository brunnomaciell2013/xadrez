// Empate por acordo com o computador (etapa 4A).
// Critério objetivo: o Stockfish avalia a posição; o computador aceita se estiver igual ou pior para ele.
import type { Score } from '../engine/uci.ts';

/** Até quantos centésimos de peão a favor do computador ele ainda aceita o empate. */
export const DRAW_ACCEPT_CP = 20;

/**
 * `scoreWhite` = nota do Stockfish do ponto de vista das brancas; `computer` = cor do computador.
 * Aceita: posição equilibrada (até +0,20 para ele) ou pior para ele, inclusive levando mate.
 * Recusa: vantagem dele acima de +0,20 ou mate a favor dele.
 */
export function computerAcceptsDraw(scoreWhite: Score, computer: 'w' | 'b'): boolean {
  const sign = computer === 'w' ? 1 : -1;
  if (scoreWhite.mate !== undefined) return scoreWhite.mate * sign < 0;
  return (scoreWhite.cp ?? 0) * sign <= DRAW_ACCEPT_CP;
}
