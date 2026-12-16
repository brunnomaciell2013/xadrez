// Identidade de uma partida importada, para NÃO duplicar ao guardar (etapa 4E), e conversão para o
// formato do histórico. Também o "mapa" de comentários e variantes do arquivo para a tela Analisar.
import type { GameRecord } from '../storage/types.ts';
import type { PgnGame, PgnMove } from './types.ts';

/** Duas FNV-1a de 32 bits (64 bits no total): rápida, sem internet, igual em qualquer aparelho. */
export function hash64(s: string): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x01000193 + 0x2b) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

/**
 * Chave da partida:
 * - partida exportada deste app (cabeçalho AppGameId) → a própria identificação do app;
 * - Chess.com/Lichess (cabeçalho Link/Site com o endereço da partida) → o endereço;
 * - senão: posição inicial + lances + jogadores + data + resultado.
 * Limitação conhecida: duas partidas DIFERENTES com os mesmos lances, jogadores, data e resultado
 * (sem Link) são consideradas a mesma.
 */
export function gameKey(g: Pick<PgnGame, 'tags' | 'startFen' | 'moves' | 'result'>): string {
  const link = (g.tags.Link ?? (/^https?:\/\//.test(g.tags.Site ?? '') ? g.tags.Site : '') ?? '').trim();
  if (link) return 'link:' + link.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '').toLowerCase();
  return ['moves', g.startFen, g.moves.map((m) => m.uci).join(' '), g.tags.White ?? '', g.tags.Black ?? '', g.tags.Date ?? '', g.result].join('|');
}

export function importedId(g: Pick<PgnGame, 'tags' | 'startFen' | 'moves' | 'result'>): string { return 'pgn-' + hash64(gameKey(g)); }

function dateFromTags(t: Record<string, string>): number | null {
  const m = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec((t.UTCDate ?? t.Date ?? '').trim());
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  return Number.isFinite(ms) ? ms : null;
}

function clkMs(comments: string[]): number | undefined {
  for (const c of comments) {
    const m = /\[%clk\s+(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\]/.exec(c);
    if (m) return Math.round((Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000);
  }
  return undefined;
}

/**
 * Partida importada → registro do histórico (só quando o usuário toca em "Guardar").
 * Guarda o TEXTO PGN original da partida (`pgn`): é dele que saem os comentários, as variantes, as
 * anotações e todos os cabeçalhos ao abrir e ao exportar de novo.
 */
export function importedRecord(g: PgnGame, now = Date.now()): GameRecord {
  return {
    kind: 'game', id: importedId(g), date: dateFromTags(g.tags) ?? now, startFen: g.startFen,
    moves: g.moves.map((m) => { const clk = clkMs(m.comments); return clk === undefined ? { uci: m.uci, san: m.san } : { uci: m.uci, san: m.san, clk }; }),
    userColor: 'w', result: g.result, headers: { ...g.tags }, source: 'pgn', pgn: g.raw, importedAt: now
  };
}

// ---------- mapa de comentários e variantes para a tela Analisar ----------

/** Uma alternativa do arquivo: a partir do lance `ply` da linha principal, os lances `ucis`. */
export interface FileAlternative { ply: number; prefix: string[]; ucis: string[]; text: string }
export interface FileNote { comments: string[]; nags: number[]; san?: string; alternatives: FileAlternative[] }

/** Chave da posição na tela Analisar: lance da linha principal + lances da variante aberta. */
export function pathKey(ply: number, variation: readonly string[]): string { return ply + '|' + variation.join(' '); }

const NAG_TEXT: Record<number, string> = { 1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!', 10: '=', 13: '∞', 14: '⩲', 15: '⩱', 16: '±', 17: '∓', 18: '+−', 19: '−+' };
export function nagText(n: number): string { return NAG_TEXT[n] ?? '$' + n; }

/** Texto de um comentário para mostrar: sem comandos de programas ([%clk …], [%eval …]). */
export function displayComment(c: string): string { return c.replace(/\[%[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim(); }
/** Relógio de um comentário ([%clk 0:02:59.9]) para mostrar, se houver. */
export function commentClock(c: string): string | null { const m = /\[%clk\s+([\d:.]+)\]/.exec(c); return m ? m[1].replace(/^0:/, '') : null; }

function lineText(moves: PgnMove[]): string { return moves.slice(0, 8).map((m) => m.san).join(' ') + (moves.length > 8 ? ' …' : ''); }

/** Monta o mapa: para cada posição, os comentários do lance que levou a ela e as alternativas do arquivo. */
export function indexTree(g: Pick<PgnGame, 'moves' | 'intro'>): Map<string, FileNote> {
  const map = new Map<string, FileNote>();
  const at = (k: string) => { let n = map.get(k); if (!n) { n = { comments: [], nags: [], alternatives: [] }; map.set(k, n); } return n; };
  if (g.intro.length) at(pathKey(0, [])).comments.push(...g.intro);
  const walk = (line: PgnMove[], base: number, prefix: string[], main: boolean) => {
    line.forEach((m, k) => {
      const beforePath = main ? pathKey(base + k, []) : pathKey(base, [...prefix, ...line.slice(0, k).map((x) => x.uci)]);
      const afterVar = main ? [] : [...prefix, ...line.slice(0, k + 1).map((x) => x.uci)];
      const after = at(main ? pathKey(base + k + 1, []) : pathKey(base, afterVar));
      after.san = m.san;
      after.comments.push(...m.before, ...m.comments);
      after.nags.push(...m.nags);
      for (const v of m.variations) {
        const pre = main ? [] : [...prefix, ...line.slice(0, k).map((x) => x.uci)];
        at(beforePath).alternatives.push({ ply: main ? base + k : base, prefix: pre, ucis: v.map((x) => x.uci), text: lineText(v) });
        walk(v, main ? base + k : base, pre, false);
      }
    });
  };
  walk(g.moves, 0, [], true);
  return map;
}
