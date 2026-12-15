// Gráfico da vantagem ao longo da partida (em peões, limitado a ±10). Tocar no gráfico vai ao lance.
export function EvalGraph({ values, current, onGo }: { values: (number | null)[]; current: number; onGo?: (ply: number) => void }) {
  const W = 300, H = 80, n = Math.max(values.length - 1, 1);
  // escala suave: diferenças pequenas aparecem, vantagens enormes não esmagam o resto
  const x = (i: number) => (i / n) * W, y = (v: number) => H / 2 - Math.tanh(v / 4) * (H / 2 - 2);
  const known = values.map((v, i) => (v === null ? null : [x(i), y(v)] as const)).filter(Boolean) as (readonly [number, number])[];
  const line = known.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
  const area = known.length ? `${line}L${known.at(-1)![0].toFixed(1)} ${H}L${known[0][0].toFixed(1)} ${H}Z` : '';
  return (
    <section className="panel graph" aria-label="Gráfico de avaliação" data-testid="evalgraph">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Vantagem ao longo da partida: acima do meio, brancas; abaixo, pretas"
        onClick={(e) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); onGo?.(Math.round(((e.clientX - r.left) / r.width) * n)); }}>
        <rect x="0" y="0" width={W} height={H} className="g-bg" />
        {area && <path d={area} className="g-area" />}
        <line x1="0" x2={W} y1={H / 2} y2={H / 2} className="g-mid" />
        {line && <path d={line} className="g-line" fill="none" />}
        <line x1={x(current)} x2={x(current)} y1="0" y2={H} className="g-cur" />
      </svg>
    </section>
  );
}
