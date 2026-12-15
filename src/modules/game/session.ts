// Uma partida em andamento: posição, histórico, desfazer e fim de jogo. Sem tela, testável no Node.
import { newGame, Rules, START_FEN, type Game, type Move, type GameStatus } from '../rules/index.ts';
import type { GameRecord } from '../storage/types.ts';
import { timeoutResult } from '../clock/timeout.ts';

export interface Ply { uci: string; san: string; fen: string; from: number; to: number }

export const REASONS: Record<string, string> = {
  checkmate: 'xeque-mate', stalemate: 'afogamento', insufficient: 'material insuficiente',
  fifty: 'regra dos 50 lances', threefold: 'tripla repetição', resign: 'abandono', agreement: 'acordo',
  timeout: 'tempo esgotado', 'timeout-insufficient': 'tempo esgotado, mas o adversário não tinha material para dar mate'
};

export class GameSession {
  readonly startFen: string;
  readonly plies: Ply[] = [];
  private g: Game;
  resigned: 'w' | 'b' | null = null;
  drawAgreed = false;
  /** lado que ficou sem tempo (relógio, Fase 4B) */
  flagged: 'w' | 'b' | null = null;

  constructor(startFen: string = START_FEN, uciMoves: string[] = []) {
    this.startFen = startFen;
    this.g = newGame(startFen);
    for (const u of uciMoves) { const m = this.g.moveFromUci(u); if (!m) throw new Error('lance inválido no histórico: ' + u); this.make(m); }
  }

  get fen(): string { return this.g.fen(); }
  get turn(): 'w' | 'b' { return this.g.turn; }
  legalMoves(): Move[] { return this.status() ? [] : this.g.moves(); }
  inCheck(): boolean { return this.g.inCheck(); }
  /** casa do rei do lado que joga, se estiver em xeque */
  checkSquare(): number | null {
    if (!this.g.inCheck()) return null;
    const k = this.g.turn === 'w' ? 'K' : 'k';
    const i = this.g.b.findIndex((p) => p === k);
    return i >= 0 ? i : null;
  }
  lastMove(): { from: number; to: number } | null { const p = this.plies.at(-1); return p ? { from: p.from, to: p.to } : null; }
  ucis(): string[] { return this.plies.map((p) => p.uci); }

  make(m: Move): Ply {
    const san = this.g.san(m);
    this.g.make(m);
    const ply = { uci: Rules.uci(m), san, fen: this.g.fen(), from: m.from, to: m.to };
    this.plies.push(ply);
    return ply;
  }
  makeUci(u: string): Ply | null { const m = this.g.moveFromUci(u); return m ? this.make(m) : null; }

  undo(n = 1): void {
    for (let i = 0; i < n && this.plies.length; i++) { this.g.undo(); this.plies.pop(); }
    this.resigned = null;
    this.drawAgreed = false;
    this.flagged = null;
  }

  resign(side: 'w' | 'b'): void { this.resigned = side; }
  /** Empate por acordo (as regras oficiais permitem a qualquer momento da partida). */
  agreeDraw(): void { this.drawAgreed = true; }
  /** O relógio de `side` zerou: derrota, ou empate se o adversário não puder dar mate (FIDE 6.9). */
  timeout(side: 'w' | 'b'): void { if (!this.status()) this.flagged = side; }

  status(): GameStatus | null {
    if (this.resigned) return { result: this.resigned === 'w' ? '0-1' : '1-0', reason: 'resign' };
    if (this.drawAgreed) return { result: '1/2-1/2', reason: 'agreement' };
    if (this.flagged) return timeoutResult(this.g.fen(), this.flagged);
    return this.g.status();
  }

  toRecord(id: string, userColor: 'w' | 'b', level: string, date: number): GameRecord {
    const st = this.status();
    return { kind: 'game', id, date, startFen: this.startFen, userColor, level,
      moves: this.plies.map((p) => ({ uci: p.uci, san: p.san })),
      result: st?.result ?? '*', reason: st?.reason };
  }
}

/** Converte uma linha de lances (UCI) em notação legível (SAN) a partir de uma posição. */
export function sanLine(fen: string, ucis: string[], max = 12): string[] {
  const g = newGame(fen), out: string[] = [];
  for (const u of ucis.slice(0, max)) {
    const m = g.moveFromUci(u);
    if (!m) break;
    out.push(g.san(m)); g.make(m);
  }
  return out;
}

/** Número do lance para mostrar ("12." ou "12...") a partir da posição e do índice na linha. */
export function moveNumberLabel(fen: string, index: number): string {
  const parts = fen.split(' ');
  const full = Number(parts[5] ?? 1), black = parts[1] === 'b';
  const ply = index + (black ? 1 : 0);
  const n = full + Math.floor(ply / 2);
  return ply % 2 === 0 ? `${n}.` : `${n}...`;
}
