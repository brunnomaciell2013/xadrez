// Tipos do motor de regras (core.js). Só descrevem o que o resto do app usa.
export type Color = 'w' | 'b';
/** Índice de casa: 0 = a8 … 63 = h1 */
export type Square = number;

export interface Move {
  from: Square;
  to: Square;
  piece: string;
  captured?: string;
  promotion?: string;
  flags: string;
}

export interface GameStatus {
  result: '1-0' | '0-1' | '1/2-1/2';
  reason: 'checkmate' | 'stalemate' | 'insufficient' | 'fifty' | 'threefold' | string;
}

export interface ParsedPgn {
  headers: Record<string, string>;
  moves: { san: string; uci: string }[];
  result?: string;
  startFen?: string;
}

export declare class Game {
  constructor(fen?: string);
  /** peças por casa: 'P','n',… ou vazio */
  b: (string | null | undefined)[];
  turn: Color;
  half: number;
  full: number;
  fen(): string;
  moves(): Move[];
  make(m: Move): void;
  undo(): void;
  status(): GameStatus | null;
  san(m: Move, legal?: Move[]): string;
  inCheck(side?: Color): boolean;
  moveFromUci(u: string): Move | null;
  moveFromSan(s: string): Move | null;
  attackers(sq: Square, side: Color): Square[];
  see(sq: Square, side: Color): number;
  repetitions(): number;
  computeHash(): void;
  h1: number;
  h2: number;
}

declare const ChessCore: {
  Game: typeof Game;
  START: string;
  sqName(s: Square): string;
  sqIndex(name: string): Square;
  uci(m: Move): string;
  parsePgn(text: string): ParsedPgn;
  VAL: Record<string, number>;
  MATE: number;
  isWhite(p: string): boolean;
};
export default ChessCore;
