// As melhores linhas do Stockfish: lance, nota (do ponto de vista das brancas) e continuação.
import type { LiveLine } from '../analysis/live.ts';
import { formatScore } from '../engine/uci.ts';
import { moveNumberLabel } from '../game/session.ts';

export function LinesPanel({ fen, lines, depth, busy, onPick }: { fen: string; lines: LiveLine[]; depth: number; busy: boolean; onPick?: (l: LiveLine) => void }) {
  return (
    <section className="panel lines" aria-label="Melhores linhas do Stockfish" data-testid="lines">
      <header className="panel-head">
        <h2>Melhores lances</h2>
        <span className="muted sm" data-testid="depth">{busy ? 'calculando… ' : ''}profundidade {depth || '–'}</span>
      </header>
      {lines.length === 0 && <p className="muted sm">{busy ? 'O Stockfish está pensando…' : 'Sem lances nesta posição.'}</p>}
      <ol className="line-list">
        {lines.map((l) => (
          <li key={l.rank}>
            <button className={'line' + (l.rank === 1 ? ' best' : '')} onClick={() => onPick?.(l)} data-testid={'line-' + l.rank} data-move={l.move}>
              <span className={'score ' + ((l.score.mate ?? l.score.cp ?? 0) >= 0 ? 'w' : 'b')}>{formatScore(l.score)}</span>
              <span className="pv">
                {l.pvSan.slice(0, 8).map((s, i) => <span key={i} className={i === 0 ? 'first' : ''}>{(i === 0 || moveNumberLabel(fen, i).endsWith('.') && !moveNumberLabel(fen, i).endsWith('...')) ? moveNumberLabel(fen, i) + ' ' : ''}{s} </span>)}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
