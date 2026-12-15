// Resultado da perda por tempo (FIDE, artigo 6.9): quem zera o relógio perde, EXCETO se o adversário
// não puder dar mate de nenhuma forma, nem com a ajuda do outro lado. Aí é empate.
// Critério aplicado (o mesmo usado pelo Lichess), olhando as peças do lado que NÃO zerou:
// - tem peão, torre ou dama → pode dar mate;
// - só o rei → não pode;
// - um único cavalo → só pode se o outro lado tiver alguma peça além do rei (que pode bloquear a fuga);
// - só bispos de uma cor de casa → só pode se o outro lado tiver peão, cavalo, torre, dama ou bispo da outra cor;
// - dois cavalos, cavalo + bispo ou bispos das duas cores → pode.
import { newGame } from '../rules/index.ts';
import type { GameStatus } from '../rules/index.ts';
import type { Side } from './clock.ts';

interface Material { pawnsOrMajors: number; knights: number; bishopsLight: number; bishopsDark: number }

function material(board: (string | null | undefined)[], side: Side): Material {
  const m: Material = { pawnsOrMajors: 0, knights: 0, bishopsLight: 0, bishopsDark: 0 };
  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (!p) continue;
    const white = p === p.toUpperCase();
    if ((side === 'w') !== white) continue;
    const t = p.toLowerCase();
    if (t === 'p' || t === 'r' || t === 'q') m.pawnsOrMajors++;
    else if (t === 'n') m.knights++;
    // casa 0 = a8 (clara): soma de linha e coluna par = casa clara
    else if (t === 'b') { if ((((sq >> 3) + (sq & 7)) & 1) === 0) m.bishopsLight++; else m.bishopsDark++; }
  }
  return m;
}

/** O lado `side` ainda consegue dar mate de alguma forma nesta posição? */
export function canEverMate(fen: string, side: Side): boolean {
  const b = newGame(fen).b as (string | null)[];
  const me = material(b, side), them = material(b, side === 'w' ? 'b' : 'w');
  if (me.pawnsOrMajors > 0) return true;
  const bishops = me.bishopsLight + me.bishopsDark, minors = me.knights + bishops;
  if (minors === 0) return false;
  if (me.knights >= 2 || (me.knights >= 1 && bishops >= 1) || (me.bishopsLight > 0 && me.bishopsDark > 0)) return true;
  const theirAny = them.pawnsOrMajors + them.knights + them.bishopsLight + them.bishopsDark;
  if (me.knights === 1) return theirAny > 0;
  // só bispos de uma cor de casa
  const myColorIsLight = me.bishopsLight > 0;
  const theirOppositeBishops = myColorIsLight ? them.bishopsDark : them.bishopsLight;
  return them.pawnsOrMajors + them.knights + theirOppositeBishops > 0;
}

/** Resultado quando `flagged` fica sem tempo na posição `fen`. */
export function timeoutResult(fen: string, flagged: Side): GameStatus {
  const opponent: Side = flagged === 'w' ? 'b' : 'w';
  if (!canEverMate(fen, opponent)) return { result: '1/2-1/2', reason: 'timeout-insufficient' };
  return { result: flagged === 'w' ? '0-1' : '1-0', reason: 'timeout' };
}
