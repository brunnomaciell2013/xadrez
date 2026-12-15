// Avaliação sempre do ponto de vista das BRANCAS.
// O Stockfish dá a nota do ponto de vista de quem vai jogar; quando é a vez das pretas, o sinal
// precisa ser invertido para o gráfico e o relatório não mostrarem a vantagem do lado errado.
import type { Score } from './uci.ts';

/** De quem é a vez numa posição FEN ('w' brancas, 'b' pretas). */
export function sideToMove(fen: string): 'w' | 'b' {
  return fen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
}

/** Converte a nota do motor (lado que joga) para o ponto de vista das brancas. */
export function toWhite(score: Score, side: 'w' | 'b'): Score {
  if (side === 'w') return { ...score };
  if (score.mate !== undefined) return { mate: -score.mate };
  const cp = score.cp ?? 0;
  return { cp: cp === 0 ? 0 : -cp };
}
