// Conferência de posições (FEN) coladas pelo usuário ou vindas do endereço.
// Etapa 3F: antes, posições ilegais eram aceitas e a análise ficava vazia sem explicação.
import { newGame } from '../rules/index.ts';

/** Parece um FEN? (8 fileiras separadas por "/") — para escolher a mensagem certa. */
export function looksLikeFen(text: string): boolean {
  return /^[pnbrqkPNBRQK1-8]+(\/[pnbrqkPNBRQK1-8]+){7}(\s|$)/.test(text.trim());
}

/** Devolve `null` se a posição é válida, ou uma frase explicando o problema. */
export function fenProblem(fen: string): string | null {
  const parts = fen.trim().split(/\s+/);
  const rows = parts[0]?.split('/') ?? [];
  if (rows.length !== 8) return 'a posição precisa ter 8 fileiras separadas por "/".';
  for (const [i, r] of rows.entries()) {
    let n = 0;
    for (const ch of r) n += /\d/.test(ch) ? Number(ch) : 1;
    if (n !== 8) return `a fileira ${8 - i} não tem 8 casas.`;
  }
  if (parts[1] && parts[1] !== 'w' && parts[1] !== 'b') return 'a vez de jogar deve ser "w" (brancas) ou "b" (pretas).';
  const board = parts[0];
  const count = (c: string) => [...board].filter((x) => x === c).length;
  if (count('K') !== 1 || count('k') !== 1) return 'cada lado precisa ter exatamente um rei.';
  if (/[pP]/.test(rows[0] + rows[7])) return 'há peão na primeira ou na última fileira, o que é impossível.';
  if (board.replace(/[^A-Z]/g, '').length > 16 || board.replace(/[^a-z]/g, '').length > 16) return 'um dos lados tem mais de 16 peças.';
  let g;
  try { g = newGame(fen); } catch (e) { return 'não foi possível ler a posição (' + (e as Error).message + ').'; }
  if (g.fen().split(' ')[0] !== board) return 'não foi possível ler a posição.';
  // o lado que NÃO joga não pode estar em xeque (o rei poderia ser capturado)
  const flipped = [board, g.turn === 'w' ? 'b' : 'w', '-', '-', '0', '1'].join(' ');
  try { if (newGame(flipped).inCheck()) return `o rei das ${g.turn === 'w' ? 'pretas' : 'brancas'} está em xeque, mas é a vez das ${g.turn === 'w' ? 'brancas' : 'pretas'} — isso não acontece numa partida.`; } catch { /* ignora */ }
  return null;
}
