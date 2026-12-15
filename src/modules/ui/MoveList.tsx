// Lista de lances em pares (1. e4 e5). Cada lance tem um espaço para o ícone de classificação (Fase 6).
import { moveNumberLabel } from '../game/session.ts';

export interface MoveItem { san: string; tag?: { label: string; kind: string } }

export function MoveList({ startFen, moves, current, onGo }: { startFen: string; moves: MoveItem[]; current: number; onGo?: (ply: number) => void }) {
  const blackFirst = startFen.split(' ')[1] === 'b';
  const rows: { n: string; w?: { m: MoveItem; ply: number }; b?: { m: MoveItem; ply: number } }[] = [];
  moves.forEach((m, i) => {
    const isBlack = (i + (blackFirst ? 1 : 0)) % 2 === 1;
    if (!isBlack || !rows.length) rows.push({ n: moveNumberLabel(startFen, i).replace('...', '.') });
    const row = rows[rows.length - 1];
    if (isBlack) row.b = { m, ply: i + 1 }; else row.w = { m, ply: i + 1 };
  });
  const cell = (c?: { m: MoveItem; ply: number }) => c
    ? <button className={'mv' + (c.ply === current ? ' on' : '')} onClick={() => onGo?.(c.ply)} data-ply={c.ply} aria-current={c.ply === current ? 'step' : undefined}>
        <span className="mv-tag" data-kind={c.m.tag?.kind ?? ''} title={c.m.tag?.label}>{c.m.tag ? '' : ''}</span>{c.m.san}
      </button>
    : <span className="mv empty" />;
  return (
    <section className="panel moves" aria-label="Lances da partida" data-testid="movelist">
      {rows.length === 0 ? <p className="muted sm">Nenhum lance ainda.</p> : (
        <ol className="move-rows">{rows.map((r, i) => <li key={i}><span className="mvn">{r.n}</span>{cell(r.w)}{cell(r.b)}</li>)}</ol>
      )}
    </section>
  );
}
