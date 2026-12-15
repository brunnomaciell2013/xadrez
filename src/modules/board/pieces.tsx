// Peças em SVG (desenho próprio, vindo da versão 6): funcionam offline e em qualquer aparelho.
import type { ReactNode } from 'react';
const BASE = <path className="f" d="M10.5 39.5h24v-3c0-1.6-1.4-2.8-3-2.8h-18c-1.6 0-3 1.2-3 2.8z" />;

const SHAPES: Record<string, ReactNode> = {
  p: <>
    <path className="f" d="M15.5 33.8c0-4.6 3-7.4 4.6-9.6h4.8c1.6 2.2 4.6 5 4.6 9.6z" />
    <path className="f" d="M17.6 24.6c0-1.4 2.2-2.4 4.9-2.4s4.9 1 4.9 2.4z" />
    <circle className="f" cx="22.5" cy="15.5" r="5.6" />{BASE}
  </>,
  r: <>
    <path className="f" d="M14.2 33.8l1.6-14.6h13.4l1.6 14.6z" />
    <path className="f" d="M12.8 19.4v-8.6h4v3h3.6v-3h4.2v3h3.6v-3h4v8.6z" />
    <path className="d" d="M15.8 19.4h13.4M15.2 29.6h14.6" />{BASE}
  </>,
  n: <>
    <path className="f" d="M14.5 33.8c-.4-5.2 2.4-8.4 5.6-11.3 1-1 .4-2.2-.9-1.6-2.1 1-4.4 2.6-6.6 2.2-2-.4-2.8-2.4-1.6-4.1 2.2-3.2 5.1-6.4 7-8.6.5-1.3-.1-2.6.4-3.6l2.2 2 1.5-2.6 1.6 3.1c6.8.6 10.8 5.6 10.8 13.6 0 4.6-.8 8.2-1.8 12.3z" />
    <circle className="e" cx="19.6" cy="13.8" r="1.15" /><circle className="e" cx="12.6" cy="20.6" r=".7" />
    <path className="d" d="M24.2 11.2c4.4 1.8 6.6 6.2 6.8 12.6" />{BASE}
  </>,
  b: <>
    <path className="f" d="M15.6 33.8c.6-2.6 2.2-4.4 2.2-6.6h9.4c0 2.2 1.6 4 2.2 6.6z" />
    <path className="f" d="M16.4 27.4v-3h12.2v3z" />
    <path className="f" d="M22.5 8.6c-5.4 4.2-7.6 9.6-5.8 15.8h11.6c1.8-6.2-.4-11.6-5.8-15.8z" />
    <circle className="f" cx="22.5" cy="7" r="2.2" />
    <path className="d" d="M25.2 13.2l-4 5.6" />{BASE}
  </>,
  q: <>
    <path className="f" d="M11.4 33.6l-2.6-17.8 6.4 9.4.4-13 4.6 12.6 2.3-14 2.3 14 4.6-12.6.4 13 6.4-9.4-2.6 17.8z" />
    <circle className="f" cx="8.6" cy="14.2" r="2.2" /><circle className="f" cx="15.6" cy="10.6" r="2.2" /><circle className="f" cx="22.5" cy="9" r="2.2" /><circle className="f" cx="29.4" cy="10.6" r="2.2" /><circle className="f" cx="36.4" cy="14.2" r="2.2" />
    <path className="d" d="M11.6 30c6.6-1.8 15.2-1.8 21.8 0" />{BASE}
  </>,
  k: <>
    <path className="s" d="M22.5 5v8.4M18.8 8.6h7.4" />
    <path className="f" d="M22.5 25.2c-2.2-2.4-4.6-4.6-4.6-7.4 0-2.6 2-4.6 4.6-4.6s4.6 2 4.6 4.6c0 2.8-2.4 5-4.6 7.4z" />
    <path className="f" d="M11.6 33.6c-3.2-6.6-2.4-13.6 2.8-15 4-1 7 1.8 8.1 5.4 1.1-3.6 4.1-6.4 8.1-5.4 5.2 1.4 6 8.4 2.8 15z" />
    <path className="d" d="M12.2 29.8c6.6-1.8 14-1.8 20.6 0" />{BASE}
  </>
};

const NAMES: Record<string, string> = { p: 'peão', n: 'cavalo', b: 'bispo', r: 'torre', q: 'dama', k: 'rei' };
export function pieceName(p: string): string { return `${NAMES[p.toLowerCase()] ?? p} ${p >= 'A' && p <= 'Z' ? 'branco' : 'preto'}`.replace('dama branco', 'dama branca').replace('dama preto', 'dama preta').replace('torre branco', 'torre branca').replace('torre preto', 'torre preta'); }

/** Desenho de uma peça ('P' = peão branco, 'n' = cavalo preto…). */
export function PieceSvg({ piece }: { piece: string }) {
  const white = piece >= 'A' && piece <= 'Z';
  return <svg className={'pcs ' + (white ? 'pw' : 'pb')} viewBox="0 0 45 45" aria-hidden="true">{SHAPES[piece.toLowerCase()]}</svg>;
}
