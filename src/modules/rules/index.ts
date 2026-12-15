// Módulo de REGRAS — porta de entrada única. O resto do app nunca importa core.js diretamente.
import ChessCore from './core.js';
export type { Color, Square, Move, GameStatus, ParsedPgn } from './core.d.ts';

export const Rules = ChessCore;
export const START_FEN: string = ChessCore.START;
export type Game = InstanceType<typeof ChessCore.Game>;

/** Cria uma partida a partir de uma posição (FEN). Sem FEN = posição inicial. */
export function newGame(fen?: string): Game {
  return new ChessCore.Game(fen);
}
