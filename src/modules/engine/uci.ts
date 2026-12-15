// Tradução das mensagens do Stockfish (protocolo UCI) para objetos simples.
// Ex.: "info depth 18 multipv 1 score cp 34 ... pv e2e4 e7e5"  →  { depth: 18, multipv: 1, score: { cp: 34 }, pv: ['e2e4','e7e5'] }

export interface Score { cp?: number; mate?: number }
export interface InfoLine { depth: number; multipv: number; score: Score; pv: string[]; nodes?: number; nps?: number }

const UCI_MOVE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

export function parseInfo(line: string): InfoLine | null {
  if (!line.startsWith('info ') || !line.includes(' pv ') || !line.includes(' score ')) return null;
  if (line.includes(' lowerbound') || line.includes(' upperbound')) return null;   // avaliações provisórias
  const t = line.split(/\s+/);
  const num = (k: string) => { const i = t.indexOf(k); return i >= 0 ? Number(t[i + 1]) : undefined; };
  const si = t.indexOf('score');
  const score: Score = t[si + 1] === 'mate' ? { mate: Number(t[si + 2]) } : { cp: Number(t[si + 2]) };
  const pv = t.slice(t.indexOf('pv') + 1).filter((m) => UCI_MOVE.test(m));
  return { depth: num('depth') ?? 0, multipv: num('multipv') ?? 1, score, pv, nodes: num('nodes'), nps: num('nps') };
}

export function parseBestmove(line: string): { bestmove: string | null; ponder?: string } | null {
  if (!line.startsWith('bestmove')) return null;
  const t = line.split(/\s+/);
  return { bestmove: t[1] && t[1] !== '(none)' ? t[1] : null, ponder: t[3] };
}

/** Avaliação em centipeões para comparar linhas (mate vira um número muito grande). */
export function scoreToCp(s: Score): number {
  if (s.mate !== undefined) return s.mate > 0 ? 100000 - s.mate * 100 : -100000 - s.mate * 100;
  return s.cp ?? 0;
}

/** Texto para mostrar ao usuário: "+0.34", "−1.20", "M3" (mate em 3), "−M2" (leva mate em 2). */
export function formatScore(s: Score): string {
  if (s.mate !== undefined) return (s.mate < 0 ? '−M' : 'M') + Math.abs(s.mate);
  const v = (s.cp ?? 0) / 100;
  return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2);
}
