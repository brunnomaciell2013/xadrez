// Contas da avaliação para a tela: barra, gráfico e texto. Sempre do ponto de vista das BRANCAS.
import type { Score } from '../engine/uci.ts';

/** Porcentagem da barra que fica branca (0 a 100). Mate = barra cheia para quem dá o mate. */
export function whiteShare(s: Score): number {
  if (s.mate !== undefined) return s.mate > 0 ? 100 : s.mate < 0 ? 0 : 50;
  const cp = s.cp ?? 0;
  // curva suave: +1 peão ≈ 60%, +3 ≈ 77%, +6 ≈ 92%; nunca encosta em 0 ou 100 sem mate
  const v = 50 + 50 * (2 / (1 + Math.exp(-0.0045 * cp)) - 1);
  return Math.max(3, Math.min(97, v));
}

/** Valor limitado para o gráfico (em peões, de −10 a +10). */
export function graphValue(s: Score): number {
  if (s.mate !== undefined) return s.mate > 0 ? 10 : s.mate < 0 ? -10 : 0;
  return Math.max(-10, Math.min(10, (s.cp ?? 0) / 100));
}

/** Frase curta para quem está aprendendo: quem está melhor e quanto. */
export function describe(s: Score): string {
  if (s.mate !== undefined) {
    if (s.mate === 0) return 'Xeque-mate';
    return `${s.mate > 0 ? 'Brancas' : 'Pretas'} dão mate em ${Math.abs(s.mate)}`;
  }
  const cp = s.cp ?? 0, a = Math.abs(cp);
  const who = cp > 0 ? 'Brancas' : 'Pretas';
  if (a < 30) return 'Posição equilibrada';
  if (a < 100) return `${who} um pouco melhores`;
  if (a < 250) return `${who} melhores`;
  return `${who} com vantagem decisiva`;
}
