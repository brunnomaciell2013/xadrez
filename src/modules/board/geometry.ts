// Contas do tabuleiro (sem tela): casas, coordenadas, lances possíveis e identidade das peças para animar.
// Casa = índice 0..63 (0 = a8, 7 = h8, 56 = a1, 63 = h1), o mesmo do motor de regras.
import type { Move } from '../rules/index.ts';

export type Side = 'w' | 'b';
export const FILES = 'abcdefgh';

export function sqName(sq: number): string { return FILES.charAt(sq % 8) + String(8 - Math.floor(sq / 8)); }
export function sqIndex(name: string): number {
  const f = FILES.indexOf(name.charAt(0)), r = Number(name.charAt(1));
  return f < 0 || !(r >= 1 && r <= 8) ? -1 : (8 - r) * 8 + f;
}

/** Posição na tela (coluna e linha de 0 a 7, de cima para baixo) de uma casa, conforme o lado de baixo. */
export function displayPos(sq: number, bottom: Side): { col: number; row: number } {
  const col = sq % 8, row = Math.floor(sq / 8);
  return bottom === 'w' ? { col, row } : { col: 7 - col, row: 7 - row };
}

/** Casa sob um ponto (x, y) dentro de um tabuleiro de `size` pixels. Fora do tabuleiro = -1. */
export function squareFromPoint(x: number, y: number, size: number, bottom: Side): number {
  if (!(size > 0) || x < 0 || y < 0 || x >= size || y >= size) return -1;
  const col = Math.floor((x / size) * 8), row = Math.floor((y / size) * 8);
  return bottom === 'w' ? row * 8 + col : (7 - row) * 8 + (7 - col);
}

export function isWhitePiece(p: string): boolean { return p >= 'A' && p <= 'Z'; }

/** Casas para onde a peça em `from` pode ir. */
export function targetsFrom(moves: Move[], from: number): Set<number> {
  return new Set(moves.filter((m) => m.from === from).map((m) => m.to));
}

/**
 * Procura o lance de `from` para `to`. Se houver várias promoções possíveis e nenhuma peça foi
 * escolhida, devolve 'promocao' para a tela perguntar ao usuário.
 */
export function findMove(moves: Move[], from: number, to: number, promotion?: string): Move | 'promocao' | null {
  const c = moves.filter((m) => m.from === from && m.to === to);
  if (!c.length) return null;
  const promos = c.filter((m) => m.promotion);
  if (!promos.length) return c[0];
  if (!promotion) return 'promocao';
  return promos.find((m) => m.promotion!.toLowerCase() === promotion.toLowerCase()) ?? null;
}

export interface PlacedPiece { id: string; piece: string; sq: number }

/**
 * Dá a cada peça uma identidade estável entre duas posições, para a tela fazer a peça DESLIZAR
 * em vez de sumir e aparecer. Peça que ficou na mesma casa mantém a identidade; as que mudaram de
 * casa são casadas com a peça igual mais próxima que saiu de algum lugar (lance, roque, en passant).
 */
export function assignIds(prev: PlacedPiece[], board: (string | null | undefined)[], seed = { n: 0 }): PlacedPiece[] {
  const out: PlacedPiece[] = [];
  const used = new Set<string>();
  const prevAt = new Map(prev.map((p) => [p.sq, p]));
  const pending: { piece: string; sq: number }[] = [];
  board.forEach((piece, sq) => {
    if (!piece) return;
    const p = prevAt.get(sq);
    if (p && p.piece === piece) { out.push({ id: p.id, piece, sq }); used.add(p.id); }
    else pending.push({ piece, sq });
  });
  const free = prev.filter((p) => !used.has(p.id));
  for (const q of pending) {
    let best: PlacedPiece | null = null, bestD = Infinity;
    for (const p of free) {
      if (used.has(p.id)) continue;
      // promoção: o peão que chegou à última fileira vira outra peça
      const same = p.piece === q.piece || (p.piece.toLowerCase() === 'p' && isWhitePiece(p.piece) === isWhitePiece(q.piece));
      if (!same) continue;
      const d = Math.abs((p.sq % 8) - (q.sq % 8)) + Math.abs(Math.floor(p.sq / 8) - Math.floor(q.sq / 8)) + (p.piece === q.piece ? 0 : 0.5);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (best) { used.add(best.id); out.push({ id: best.id, piece: q.piece, sq: q.sq }); }
    else out.push({ id: 'p' + (++seed.n), piece: q.piece, sq: q.sq });
  }
  return out;
}

/** Peças de uma posição FEN (só a parte do tabuleiro), no formato do motor de regras. */
export function boardFromFen(fen: string): (string | null)[] {
  const b: (string | null)[] = [];
  for (const ch of fen.split(' ')[0]) {
    if (ch === '/') continue;
    if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) b.push(null);
    else b.push(ch);
  }
  return b.length === 64 ? b : Array(64).fill(null);
}

/**
 * Roque pedido clicando no rei e depois na própria torre: devolve o lance de roque daquele lado,
 * se ele for legal agora; senão `null`.
 */
export function castleByRook(moves: Move[], board: (string | null | undefined)[], kingSq: number, rookSq: number): Move | null {
  const k = board[kingSq], r = board[rookSq];
  if (!k || !r || k.toLowerCase() !== 'k' || r.toLowerCase() !== 'r') return null;
  if (isWhitePiece(k) !== isWhitePiece(r) || Math.floor(kingSq / 8) !== Math.floor(rookSq / 8)) return null;
  const side = rookSq > kingSq ? 'k' : 'q';
  return moves.find((m) => m.from === kingSq && (m as Move & { flags?: string }).flags === side) ?? null;
}
