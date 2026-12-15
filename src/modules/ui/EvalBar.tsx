// Barra de avaliação (vertical ao lado do tabuleiro): parte clara = vantagem das brancas.
import type { Score } from '../engine/uci.ts';
import { formatScore } from '../engine/uci.ts';
import { whiteShare, describe } from '../analysis/evaluation.ts';

/** `result` (fim de jogo): a barra mostra o resultado em vez da nota (etapa 3F: antes ficava no meio no mate). */
export function EvalBar({ score, bottom, result }: { score: Score | null; bottom: 'w' | 'b'; result?: string }) {
  const share = result === '1-0' ? 100 : result === '0-1' ? 0 : result ? 50 : score ? whiteShare(score) : 50;
  const txt = result ? (result === '1/2-1/2' ? '½' : result) : score ? formatScore(score) : '0.0';
  const whiteBetter = share >= 50;
  return (
    <div className={'evalbar' + (bottom === 'b' ? ' flipped' : '')} role="img" aria-label={result ? `Fim de jogo: ${result}` : score ? `Avaliação ${formatScore(score)}: ${describe(score)}` : 'Avaliação ainda não calculada'} data-testid="evalbar" data-share={share.toFixed(1)}>
      <div className="evalbar-white" style={{ height: share + '%' }} />
      <span className={'evalbar-num ' + (whiteBetter ? 'on-white' : 'on-black')}>{txt.replace(/^\+/, '')}</span>
    </div>
  );
}
