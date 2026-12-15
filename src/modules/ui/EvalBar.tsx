// Barra de avaliação (vertical ao lado do tabuleiro): parte clara = vantagem das brancas.
import type { Score } from '../engine/uci.ts';
import { formatScore } from '../engine/uci.ts';
import { whiteShare, describe } from '../analysis/evaluation.ts';

export function EvalBar({ score, bottom }: { score: Score | null; bottom: 'w' | 'b' }) {
  const share = score ? whiteShare(score) : 50;
  const txt = score ? formatScore(score).replace('M', 'M') : '0.0';
  const whiteBetter = share >= 50;
  return (
    <div className={'evalbar' + (bottom === 'b' ? ' flipped' : '')} role="img" aria-label={score ? `Avaliação ${formatScore(score)}: ${describe(score)}` : 'Avaliação ainda não calculada'} data-testid="evalbar" data-share={share.toFixed(1)}>
      <div className="evalbar-white" style={{ height: share + '%' }} />
      <span className={'evalbar-num ' + (whiteBetter ? 'on-white' : 'on-black')}>{txt.replace(/^\+/, '')}</span>
    </div>
  );
}
