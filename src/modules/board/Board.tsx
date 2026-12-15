// Tabuleiro interativo: clique ou arrasto (dedo e mouse), lances possíveis, último lance, xeque,
// promoção, setas, coordenadas e animação. Não conhece as regras: recebe a lista de lances legais.
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { Move } from '../rules/index.ts';
import { assignIds, boardFromFen, castleByRook, displayPos, findMove, isWhitePiece, sqName, squareFromPoint, targetsFrom, FILES, type PlacedPiece, type Side } from './geometry.ts';
import { PieceSvg, pieceName } from './pieces.tsx';

export interface Arrow { from: number; to: number; kind?: 'best' | 'alt' | 'hint'; label?: string }

export interface BoardProps {
  fen: string;
  bottom: Side;
  /** lances legais; vazio = só olhar (sem mexer peças) */
  moves?: Move[];
  /** quem pode mexer: 'w', 'b' ou 'both' (análise) */
  movable?: Side | 'both' | 'none';
  lastMove?: { from: number; to: number } | null;
  checkSquare?: number | null;
  arrows?: Arrow[];
  onMove?: (m: Move) => void;
  label?: string;
}

const seed = { n: 0 };

export function Board({ fen, bottom, moves = [], movable = 'none', lastMove, checkSquare, arrows = [], onMove, label = 'Tabuleiro' }: BoardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const board = useMemo(() => boardFromFen(fen), [fen]);
  const prevPieces = useRef<PlacedPiece[]>([]);
  const pieces = useMemo(() => { const p = assignIds(prevPieces.current, board, seed); prevPieces.current = p; return p; }, [board]);
  const [selected, setSelected] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ sq: number; x: number; y: number; started: boolean; px: number; py: number; wasSelected: boolean } | null>(null);
  const [promo, setPromo] = useState<{ from: number; to: number } | null>(null);
  const turn: Side = (fen.split(' ')[1] as Side) ?? 'w';

  useEffect(() => { setSelected(null); setPromo(null); setDrag(null); }, [fen]);

  const canMove = (sq: number) => {
    const p = board[sq];
    if (!p || movable === 'none' || !moves.length) return false;
    const side: Side = isWhitePiece(p) ? 'w' : 'b';
    if (side !== turn) return false;
    return movable === 'both' || movable === side;
  };
  const targets = useMemo(() => (selected === null ? new Set<number>() : targetsFrom(moves, selected)), [moves, selected]);

  function tryMove(from: number, to: number): boolean {
    const m = findMove(moves, from, to);
    if (m === null) return false;
    if (m === 'promocao') { setPromo({ from, to }); setSelected(null); return true; }
    setSelected(null);
    onMove?.(m);
    return true;
  }

  function point(e: RPointerEvent) {
    const r = ref.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, size: r.width };
  }

  function onPointerDown(e: RPointerEvent) {
    if (promo || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const { x, y, size } = point(e);
    const sq = squareFromPoint(x, y, size, bottom);
    if (sq < 0) return;
    if (selected !== null && selected !== sq && targets.has(sq)) { tryMove(selected, sq); return; }
    // etapa 3F: rei selecionado + clique na própria torre = roque (como em outros apps)
    if (selected !== null) { const c = castleByRook(moves, board, selected, sq); if (c) { setSelected(null); onMove?.(c); return; } }
    if (canMove(sq)) {
      setSelected(sq);
      setDrag({ sq, x, y, px: x, py: y, started: false, wasSelected: selected === sq });
      try { ref.current!.setPointerCapture(e.pointerId); } catch { /* navegador antigo */ }
      e.preventDefault();
    } else setSelected(null);
  }
  function onPointerMove(e: RPointerEvent) {
    if (!drag) return;
    const { x, y } = point(e);
    const started = drag.started || Math.hypot(x - drag.px, y - drag.py) > 4;
    setDrag({ ...drag, x, y, started });
  }
  function onPointerUp(e: RPointerEvent) {
    if (!drag) return;
    const { x, y, size } = point(e);
    const to = squareFromPoint(x, y, size, bottom);
    const from = drag.sq;
    setDrag(null);
    if (drag.started && to >= 0 && to !== from) { if (!tryMove(from, to)) setSelected(from); }
    else if (!drag.started && drag.wasSelected) setSelected(null);   // etapa 3F: segundo clique desmarca
  }

  const sqStyle = (sq: number) => { const { col, row } = displayPos(sq, bottom); return { left: `${col * 12.5}%`, top: `${row * 12.5}%` }; };
  const center = (sq: number) => { const { col, row } = displayPos(sq, bottom); return { x: col + 0.5, y: row + 0.5 }; };
  const sizePx = ref.current?.getBoundingClientRect().width ?? 0;

  return (
    <div className="board-wrap">
      <div ref={ref} className="board" role="application" aria-label={label} data-turn={turn} data-bottom={bottom}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => setDrag(null)}>
        {Array.from({ length: 64 }, (_, sq) => {
          const { col, row } = displayPos(sq, bottom);
          const light = (col + row) % 2 === 0;
          const cls = ['sq', light ? 'l' : 'd',
            lastMove && (lastMove.from === sq || lastMove.to === sq) ? 'last' : '',
            selected === sq ? 'sel' : '',
            checkSquare === sq ? 'check' : '',
            targets.has(sq) ? (board[sq] ? 'cap' : 'dot') : ''].filter(Boolean).join(' ');
          return (
            <div key={sq} className={cls} style={sqStyle(sq)} data-sq={sqName(sq)} aria-label={sqName(sq) + (board[sq] ? ' ' + pieceName(board[sq]!) : '')}>
              {col === 0 && <span className="coord rank">{sqName(sq).charAt(1)}</span>}
              {row === 7 && <span className="coord file">{FILES.charAt(sq % 8)}</span>}
            </div>
          );
        })}
        {pieces.map((p) => {
          const dragging = drag?.started && drag.sq === p.sq;
          const { col, row } = displayPos(p.sq, bottom);
          const style = dragging && sizePx
            ? { transform: `translate(${drag!.x - sizePx / 16}px, ${drag!.y - sizePx / 16}px)`, transition: 'none', zIndex: 5 }
            : { transform: `translate(${col * 100}%, ${row * 100}%)` };
          return <div key={p.id} className={'pc' + (dragging ? ' dragging' : '')} style={style} data-piece={p.piece} data-at={sqName(p.sq)}><PieceSvg piece={p.piece} /></div>;
        })}
        {arrows.length > 0 && (
          <svg className="arrows" viewBox="0 0 8 8" aria-hidden="true">
            <defs>
              {(['best', 'alt', 'hint'] as const).map((k) => <marker key={k} id={'ah-' + k} viewBox="0 0 10 10" refX="4" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto"><path d="M0 0L10 5L0 10z" className={'ah ' + k} /></marker>)}
            </defs>
            {arrows.map((a, i) => {
              const s = center(a.from), t = center(a.to);
              const len = Math.hypot(t.x - s.x, t.y - s.y) || 1;
              const ex = t.x - ((t.x - s.x) / len) * 0.32, ey = t.y - ((t.y - s.y) / len) * 0.32;
              const k = a.kind ?? 'best';
              return <g key={i} data-arrow={sqName(a.from) + sqName(a.to)}>
                <line x1={s.x} y1={s.y} x2={ex} y2={ey} className={'arrow ' + k} markerEnd={`url(#ah-${k})`} />
                {a.label && <text x={s.x} y={s.y + 0.08} className="arrow-label">{a.label}</text>}
              </g>;
            })}
          </svg>
        )}
        {promo && (
          <div className="promo" role="dialog" aria-label="Escolha a peça da promoção" style={{ left: sqStyle(promo.to).left, top: displayPos(promo.to, bottom).row === 0 ? '0' : '50%' }}>
            {(['q', 'r', 'b', 'n'] as const).map((k) => {
              const p = turn === 'w' ? k.toUpperCase() : k;
              return <button key={k} className="promo-opt" data-promo={k} aria-label={'Promover a ' + pieceName(p)}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => { const m = findMove(moves, promo.from, promo.to, k); setPromo(null); if (m && m !== 'promocao') onMove?.(m); }}><PieceSvg piece={p} /></button>;
            })}
            <button className="promo-cancel" onPointerDown={(e) => e.stopPropagation()} onClick={() => setPromo(null)} aria-label="Cancelar">×</button>
          </div>
        )}
      </div>
    </div>
  );
}
