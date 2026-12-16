// Leitura de PGN (etapa 4E): separa o arquivo em partidas, lê cabeçalhos, lances, comentários, variantes
// e anotações, e confere cada lance pelas regras do app (as mesmas conferidas com o Stockfish na 4A).
//
// Por que não usar Rules.parsePgn (core.js)? Ele junta várias partidas numa só e descarta comentários e
// variantes. O core.js fica intocado (é conferido em 319.884 posições); este leitor é novo e completo.
import { newGame, Rules, START_FEN } from '../rules/index.ts';
import { fenProblem } from '../game/fen.ts';
import type { PgnFile, PgnGame, PgnMove } from './types.ts';

/** Limites para o app não travar com arquivos enormes (o arquivo mensal do Chess.com cabe com folga). */
export const PGN_LIMITS = { maxBytes: 10 * 1024 * 1024, maxGames: 5000 } as const;

export const RESULTS = ['1-0', '0-1', '1/2-1/2', '*'] as const;
const NAG_SUFFIX: Record<string, number> = { '!': 1, '?': 2, '!!': 3, '??': 4, '!?': 5, '?!': 6 };

// ---------------------------------------------------------------------------------------------
// 1) Leitura do texto (sem regras): partidas, cabeçalhos e a árvore de lances "crua".
// ---------------------------------------------------------------------------------------------

interface RawMove { san: string; nags: number[]; before: string[]; comments: string[]; variations: RawMove[][] }
interface RawGame {
  start: number; end: number;
  headers: [string, string][];
  intro: string[];
  moves: RawMove[];
  marker: string | null;
  problems: string[];
  hasMoveText: boolean;
}

const TAG_RE = /\[\s*([A-Za-z0-9_+#=:\-]+)\s+"((?:[^"\\\n]|\\.)*)"\s*\]/y;
const NEXT_GAME_RE = /\n[ \t]*\[[A-Za-z0-9_]+[ \t]+"/g;
const STOP = new Set([' ', '\t', '\n', '\r', '{', '}', '(', ')', ';', '[', ']']);

function unescapeTag(v: string): string { return v.replace(/\\(["\\])/g, '$1'); }
function cleanComment(c: string): string { return c.replace(/\s+/g, ' ').trim(); }

/** Percorre o texto e entrega as partidas, uma por vez. */
function* scan(text: string): Generator<RawGame> {
  const n = text.length;
  let i = 0;
  let g: RawGame | null = null;
  // pilha de linhas: [0] = linha principal; cada '(' abre uma variante da última jogada da linha de cima
  let stack: { line: RawMove[]; pending: string[]; orphan: boolean }[] = [];

  const fresh = (start: number): RawGame => {
    stack = [{ line: [], pending: [], orphan: false }];
    return { start, end: start, headers: [], intro: [], moves: stack[0].line, marker: null, problems: [], hasMoveText: false };
  };
  const finish = (end: number): RawGame => {
    const done = g!;
    if (stack.length > 1) done.problems.push('Uma variante foi aberta com "(" e não foi fechada; ela foi fechada no fim da partida.');
    // comentários soltos no fim (sem lance depois) ficam com o último lance da linha principal
    const top = stack[0];
    if (top.pending.length) { const last = top.line.at(-1); if (last) last.comments.push(...top.pending); else done.intro.push(...top.pending); }
    done.end = end;
    g = null; stack = [];
    return done;
  };
  const addComment = (c: string) => {
    const t = cleanComment(c);
    if (!t) return;
    const cur = stack[stack.length - 1];
    if (cur.orphan) return;
    if (stack.length === 1 && cur.line.length === 0) { g!.intro.push(t); return; }
    const last = cur.line.at(-1);
    if (last && !cur.pending.length) last.comments.push(t); else cur.pending.push(t);
  };

  while (i < n) {
    const ch = text[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\uFEFF') { i++; continue; }
    // linha de escape (% no começo da linha): ignorada, como manda o padrão
    if (ch === '%' && (i === 0 || text[i - 1] === '\n')) { const e = text.indexOf('\n', i); i = e < 0 ? n : e + 1; continue; }

    if (ch === '[') {
      // cabeçalho: começa uma partida nova se a atual já tem lances
      if (g && g.hasMoveText) yield finish(i);
      if (!g) g = fresh(i);
      TAG_RE.lastIndex = i;
      const m = TAG_RE.exec(text);
      if (m) { g.headers.push([m[1], unescapeTag(m[2])]); i = TAG_RE.lastIndex; }
      else {
        const e = text.indexOf('\n', i), close = text.indexOf(']', i);
        const stop = close >= 0 && (e < 0 || close < e) ? close + 1 : e < 0 ? n : e + 1;
        g.problems.push(`Cabeçalho mal formado ignorado: ${text.slice(i, Math.min(stop, i + 60)).trim()}`);
        i = stop;
      }
      continue;
    }

    if (!g) g = fresh(i);

    if (ch === '{') {
      const close = text.indexOf('}', i + 1);
      NEXT_GAME_RE.lastIndex = i;
      const next = NEXT_GAME_RE.exec(text);
      const nextAt = next ? next.index : -1;
      if (close >= 0 && (nextAt < 0 || close < nextAt)) { addComment(text.slice(i + 1, close)); i = close + 1; }
      else {
        const stop = nextAt >= 0 ? nextAt : n;
        g.problems.push('Um comentário foi aberto com "{" e não foi fechado; ele foi fechado no fim da partida.');
        addComment(text.slice(i + 1, stop));
        i = stop;
        yield finish(i);
      }
      continue;
    }
    if (ch === ';') { const e = text.indexOf('\n', i); addComment(text.slice(i + 1, e < 0 ? n : e)); i = e < 0 ? n : e + 1; continue; }
    if (ch === '(') {
      g.hasMoveText = true;
      const cur = stack[stack.length - 1];
      const last = cur.line.at(-1);
      if (!last || cur.orphan) {
        if (!cur.orphan) g.problems.push('Uma variante começa antes de qualquer lance e foi ignorada.');
        stack.push({ line: [], pending: [], orphan: true });
      } else {
        if (cur.pending.length) { last.comments.push(...cur.pending); cur.pending = []; }
        const line: RawMove[] = [];
        last.variations.push(line);
        stack.push({ line, pending: [], orphan: false });
      }
      i++; continue;
    }
    if (ch === ')') {
      if (stack.length > 1) {
        const v = stack.pop()!;
        if (v.pending.length && !v.orphan) { const last = v.line.at(-1); if (last) last.comments.push(...v.pending); }
      } else g.problems.push('Havia um ")" sobrando; ele foi ignorado.');
      i++; continue;
    }
    if (ch === '$') {
      const m = /^\$(\d{1,3})/.exec(text.slice(i, i + 4));
      if (m) {
        const cur = stack[stack.length - 1], last = cur.line.at(-1);
        if (last && !cur.orphan) last.nags.push(Number(m[1]));
        i += m[0].length; continue;
      }
    }
    if (ch === ']' || ch === '}') { i++; continue; }

    // palavra: número do lance, lance, resultado ou anotação
    let j = i;
    while (j < n && !STOP.has(text[j])) j++;
    if (j === i) { i++; continue; }
    let tok = text.slice(i, j);
    i = j;

    if ((RESULTS as readonly string[]).includes(tok)) {
      if (stack.length > 1 && tok === '*' ) continue;        // alguns programas põem "*" dentro de variantes
      g.marker = tok;
      yield finish(i);
      continue;
    }
    tok = tok.replace(/^\d+\.+/, '');                         // "12." "12..." "1.e4"
    if (!tok || /^\.+$/.test(tok) || /^\d+$/.test(tok)) continue;
    if (/^e\.?p\.?$/i.test(tok)) continue;                   // "exd6 e.p."
    g.hasMoveText = true;
    const cur = stack[stack.length - 1];
    if (cur.orphan) continue;
    // anotação solta ("!" depois de um espaço) ou grudada no lance ("e4!?")
    if (NAG_SUFFIX[tok] !== undefined) { const last = cur.line.at(-1); if (last) last.nags.push(NAG_SUFFIX[tok]); continue; }
    const suf = /^(.+?)([!?]{1,2})$/.exec(tok);
    const nags: number[] = [];
    if (suf && NAG_SUFFIX[suf[2]] !== undefined) { tok = suf[1]; nags.push(NAG_SUFFIX[suf[2]]); }
    const mv: RawMove = { san: tok, nags, before: cur.pending, comments: [], variations: [] };
    cur.pending = [];
    cur.line.push(mv);
  }
  if (g) yield finish(n);
}

// ---------------------------------------------------------------------------------------------
// 2) Conferência pelas regras: cada lance é refeito; o que for ilegal é recortado com aviso.
// ---------------------------------------------------------------------------------------------

/** "12." ou "12..." para o lance de índice `ply` a partir da posição `fen`. */
export function moveLabel(fen: string, ply: number): string {
  const p = fen.trim().split(/\s+/);
  const abs = (Number(p[5]) > 0 ? Number(p[5]) - 1 : 0) * 2 + (p[1] === 'b' ? 1 : 0) + ply;
  return `${Math.floor(abs / 2) + 1}${abs % 2 === 0 ? '.' : '...'}`;
}

/** "lance 12 das brancas" / "lance 12 das pretas" para as mensagens. */
function humanLabel(fen: string, ply: number): string {
  const l = moveLabel(fen, ply);
  return `lance ${parseInt(l, 10)} das ${l.endsWith('...') ? 'pretas' : 'brancas'}`;
}

const SUPPORTED_VARIANTS = /^(standard|chess|normal|from position|padrão|xadrez)$/i;

/** Confere uma variante a partir de uma posição; recorta no primeiro lance ilegal (com aviso). */
function checkLine(raw: RawMove[], fen: string, where: string, warnings: string[]): PgnMove[] {
  const g = newGame(fen), out: PgnMove[] = [];
  for (const [k, r] of raw.entries()) {
    const before = g.fen();
    const m = g.moveFromSan(r.san);
    if (!m) {
      warnings.push(`Variante ${where}: o lance "${r.san}" (${humanLabel(fen, k)}) é ilegal; ${k === 0 ? 'a variante foi descartada' : 'a variante foi mostrada até o lance anterior'}.`);
      break;
    }
    const node: PgnMove = { san: g.san(m), uci: Rules.uci(m), nags: r.nags, before: r.before, comments: r.comments, variations: [] };
    for (const v of r.variations) {
      const line = checkLine(v, before, `no ${humanLabel(fen, k)}`, warnings);
      if (line.length) node.variations.push(line);
    }
    g.make(m);
    out.push(node);
  }
  return out;
}


const RESULT_PT: Record<string, string> = { '1-0': 'vitória das brancas (1-0)', '0-1': 'vitória das pretas (0-1)', '1/2-1/2': 'empate (½-½)' };
const BOARD_END: Record<string, string> = { checkmate: 'xeque-mate', stalemate: 'afogamento', insufficient: 'material insuficiente', fifty: 'regra dos 50 lances', threefold: 'tripla repetição' };

function build(raw: RawGame, index: number, text: string): PgnGame {
  const tags: Record<string, string> = {};
  for (const [k, v] of raw.headers) tags[k] = v;
  const warnings = [...raw.problems];
  const base: PgnGame = {
    index, headers: raw.headers, tags, startFen: START_FEN, intro: raw.intro, moves: [], result: '*',
    status: 'ok', error: null, warnings, raw: text.slice(raw.start, raw.end).trim()
  };
  const declared = tags.Result && (RESULTS as readonly string[]).includes(tags.Result.trim()) ? tags.Result.trim() : null;
  base.result = declared ?? raw.marker ?? '*';
  if (declared && raw.marker && declared !== raw.marker)
    warnings.push(`O cabeçalho diz ${declared}, mas o fim dos lances diz ${raw.marker}; vale o cabeçalho.`);
  if (!raw.marker) warnings.push('A partida não termina com um resultado (1-0, 0-1, 1/2-1/2 ou *); o texto pode estar incompleto.');

  const invalid = (why: string): PgnGame => ({ ...base, status: 'invalid', error: why });

  if (tags.Variant && !SUPPORTED_VARIANTS.test(tags.Variant.trim()))
    return invalid(`É uma partida de "${tags.Variant}", uma variante de xadrez que o app não joga.`);
  if (tags.FEN !== undefined) {
    const p = fenProblem(tags.FEN);
    if (p) return invalid('A posição inicial (FEN) é impossível: ' + p);
    base.startFen = newGame(tags.FEN.trim()).fen();
  }
  if (!raw.moves.length) return invalid(raw.hasMoveText ? 'Não encontrei nenhum lance que dê para ler.' : 'A partida não tem lances.');

  // linha principal
  const g = newGame(base.startFen);
  for (const [k, r] of raw.moves.entries()) {
    const before = g.fen();
    const m = g.moveFromSan(r.san);
    if (!m) {
      const why = `Lance inválido ou ilegal "${r.san}" no ${humanLabel(base.startFen, k)}`;
      if (k === 0) return invalid(why + '.');
      return { ...base, moves: base.moves, status: 'partial', error: why + '; a partida foi aberta até o lance anterior.' };
    }
    const node: PgnMove = { san: g.san(m), uci: Rules.uci(m), nags: r.nags, before: r.before, comments: r.comments, variations: [] };
    for (const v of r.variations) {
      const line = checkLine(v, before, `no ${humanLabel(base.startFen, k)}`, warnings);
      if (line.length) node.variations.push(line);
    }
    g.make(m);
    base.moves.push(node);
  }
  // o resultado declarado contradiz o tabuleiro? (abandono e tempo não aparecem no tabuleiro: só mate, afogamento etc.)
  const st = g.status();
  if (st && base.result !== '*' && st.result !== base.result)
    warnings.push(`O tabuleiro termina em ${BOARD_END[st.reason] ?? st.reason} (${RESULT_PT[st.result] ?? st.result}), mas o resultado declarado é ${RESULT_PT[base.result] ?? base.result}; vale o declarado.`);
  return base;
}

// ---------------------------------------------------------------------------------------------
// 3) Entrada pública.
// ---------------------------------------------------------------------------------------------

/** Lê todas as partidas de um texto PGN (de uma vez). */
export function readPgn(text: string, opts: { maxGames?: number } = {}): PgnFile {
  const max = opts.maxGames ?? PGN_LIMITS.maxGames;
  const t = text.replace(/\r\n?/g, '\n');
  const games: PgnGame[] = [];
  let truncated = false;
  for (const raw of scan(t)) {
    if (!raw.headers.length && !raw.hasMoveText && !raw.intro.length) continue;    // só espaços/comentário solto
    if (games.length >= max) { truncated = true; break; }
    games.push(build(raw, games.length + 1, t));
  }
  return { games, truncated };
}

/**
 * Lê em blocos, devolvendo o controle à tela de tempos em tempos (para o celular não travar com
 * arquivos grandes) e informando o progresso.
 */
export async function readPgnAsync(text: string, opts: { maxGames?: number; onProgress?: (games: number) => void; chunk?: number } = {}): Promise<PgnFile> {
  const max = opts.maxGames ?? PGN_LIMITS.maxGames, chunk = opts.chunk ?? 25;
  const t = text.replace(/\r\n?/g, '\n');
  const games: PgnGame[] = [];
  let truncated = false;
  for (const raw of scan(t)) {
    if (!raw.headers.length && !raw.hasMoveText && !raw.intro.length) continue;
    if (games.length >= max) { truncated = true; break; }
    games.push(build(raw, games.length + 1, t));
    if (games.length % chunk === 0) { opts.onProgress?.(games.length); await new Promise((r) => setTimeout(r, 0)); }
  }
  opts.onProgress?.(games.length);
  return { games, truncated };
}
