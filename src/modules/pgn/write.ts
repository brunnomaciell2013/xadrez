// Escrita de PGN (etapa 4E): partidas do app (com [%clk] quando havia relógio) e partidas importadas
// (com comentários, variantes, anotações e todos os cabeçalhos preservados).
import { START_FEN } from '../rules/index.ts';
import { levelById } from '../game/levels.ts';
import { pgnTimeControl, timeControlById } from '../clock/clock.ts';
import type { GameRecord } from '../storage/types.ts';
import type { PgnGame, PgnMove } from './types.ts';
import { readPgn, moveLabel, RESULTS } from './parse.ts';

/** Os 7 cabeçalhos obrigatórios do padrão, nesta ordem. */
const SEVEN = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'] as const;
const SEVEN_DEFAULT: Record<string, string> = { Event: '?', Site: '?', Date: '????.??.??', Round: '?', White: '?', Black: '?', Result: '*' };
const LINE = 80;

export interface WritableGame { headers: [string, string][]; startFen: string; intro: string[]; moves: PgnMove[]; result: string }

function escapeTag(v: string): string { return v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' '); }
function normResult(r: string | undefined): string { const t = (r ?? '').trim(); return (RESULTS as readonly string[]).includes(t) ? t : '*'; }

/** Cabeçalhos na ordem do padrão: os 7 obrigatórios, depois os demais na ordem original. */
function orderedHeaders(g: WritableGame): [string, string][] {
  const tags = new Map<string, string>();
  for (const [k, v] of g.headers) tags.set(k, v);
  tags.set('Result', normResult(g.result));
  if (g.startFen !== START_FEN) { if (!tags.has('SetUp')) tags.set('SetUp', '1'); tags.set('FEN', g.startFen); }
  const out: [string, string][] = SEVEN.map((k) => [k, tags.get(k) ?? SEVEN_DEFAULT[k]]);
  const seen = new Set<string>(SEVEN);
  for (const [k] of g.headers) if (!seen.has(k)) { seen.add(k); out.push([k, tags.get(k)!]); }
  for (const k of ['SetUp', 'FEN']) if (!seen.has(k) && tags.has(k)) { seen.add(k); out.push([k, tags.get(k)!]); }
  return out;
}

// marcadores dos parênteses das variantes (diferentes de um "(" escrito dentro de um comentário)
const OPEN = '\u0000(', CLOSE = '\u0000)';

/** Palavras do texto dos lances; "(" de variante gruda na palavra seguinte e ")" na anterior. */
function movetext(g: WritableGame): string[] {
  const out: string[] = [];
  const pushComment = (c: string) => {
    const words = c.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    if (!words.length) return;
    words[0] = '{' + words[0];
    words[words.length - 1] += '}';
    out.push(...words);
  };
  const line = (moves: PgnMove[], ply0: number) => {
    let force = true;
    moves.forEach((m, k) => {
      const ply = ply0 + k;
      for (const c of m.before) { pushComment(c); force = true; }
      const label = moveLabel(g.startFen, ply);
      if (label.endsWith('...')) { if (force) out.push(label); } else out.push(label);
      out.push(m.san);
      for (const n of m.nags) out.push('$' + n);
      force = false;
      for (const c of m.comments) { pushComment(c); force = true; }
      for (const v of m.variations) {
        if (!v.length) continue;
        out.push(OPEN);
        line(v, ply);
        out.push(CLOSE);
        force = true;
      }
    });
  };
  for (const c of g.intro) pushComment(c);
  line(g.moves, 0);
  out.push(normResult(g.result));
  // junta os parênteses às palavras vizinhas
  const words: string[] = [];
  let open = '';
  for (const w of out) {
    if (w === OPEN) { open += '('; continue; }
    if (w === CLOSE) { words[words.length - 1] += ')'; continue; }
    words.push(open + w); open = '';
  }
  return words;
}

function wrap(words: string[]): string {
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= LINE) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.join('\n');
}

/** Escreve uma partida em PGN (formato de exportação do padrão: linhas de até 80 caracteres). */
export function writeGame(g: WritableGame): string {
  const head = orderedHeaders(g).map(([k, v]) => `[${k} "${escapeTag(v)}"]`).join('\n');
  return head + '\n\n' + wrap(movetext(g)) + '\n';
}

/** Tempo do relógio no formato do [%clk]: 0:02:59.9 (décimos só quando existem). Arredonda para baixo. */
export function formatClk(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 100) * 100);
  const total = Math.floor(t / 1000), h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60, d = Math.floor((t % 1000) / 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${d ? '.' + d : ''}`;
}

function pgnDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

/** Opções da exportação. `userName`: nome do usuário (etapa 4F, "Seu nome" nas Configurações); vazio = "Você". */
export interface WriteOptions { userName?: string }

/** Nomes dos jogadores numa partida do app (decisão aprovada: "Você" e "Computador (nível X)"; o nome é personalizável na 4F). */
export function playerNames(rec: Pick<GameRecord, 'userColor' | 'level'>, userName?: string): { White: string; Black: string } {
  const comp = `Computador (nível ${levelById(rec.level).label})`;
  const you = typeof userName === 'string' && userName.trim() ? userName.trim() : 'Você';
  return rec.userColor === 'b' ? { White: comp, Black: you } : { White: you, Black: comp };
}

function termination(rec: GameRecord): string {
  const r = normResult(rec.result);
  if (r === '*') return 'unterminated';
  if (typeof rec.reason === 'string' && rec.reason.startsWith('timeout')) return 'time forfeit';
  return 'normal';
}

/**
 * Uma partida guardada → PGN.
 * - Importada (tem o texto PGN original): é relida e reescrita com TUDO o que tinha (cabeçalhos,
 *   comentários, variantes, anotações). Nada do arquivo original se perde ao guardar e exportar de novo.
 * - Jogada no app: cabeçalhos do app e [%clk] em cada lance quando havia relógio.
 */
export function writeRecord(rec: GameRecord, opts: WriteOptions = {}): string {
  if (typeof rec.pgn === 'string' && rec.pgn.trim()) {
    const g = readPgn(rec.pgn, { maxGames: 1 }).games[0];
    if (g && g.status !== 'invalid') return writeGame(g);
  }
  const tc = typeof rec.timeControl === 'string' ? timeControlById(rec.timeControl) : null;
  const headers: [string, string][] = [
    ['Event', 'Partida contra o computador'], ['Site', 'Professor de Xadrez 2.0'], ['Date', pgnDate(rec.date)], ['Round', '-'],
    ...(Object.entries(playerNames(rec, opts.userName)) as [string, string][]),
    ['Result', normResult(rec.result)],
    ['TimeControl', pgnTimeControl(tc)],
    ['Termination', termination(rec)],
    ['AppGameId', rec.id]
  ];
  const moves: PgnMove[] = rec.moves.map((m) => ({
    san: m.san, uci: m.uci, nags: [], before: [], variations: [],
    comments: typeof m.clk === 'number' && Number.isFinite(m.clk) ? [`[%clk ${formatClk(m.clk)}]`] : []
  }));
  return writeGame({ headers, startFen: rec.startFen || START_FEN, intro: [], moves, result: normResult(rec.result) });
}

/** Várias partidas num arquivo só, separadas por uma linha em branco. */
export function writeRecords(recs: GameRecord[], opts: WriteOptions = {}): string {
  return recs.map((r) => writeRecord(r, opts)).join('\n');
}

/** Nome de arquivo seguro (letras, números, - e _). */
export function pgnFileName(base: string): string {
  const s = base.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
  return (s || 'partida') + '.pgn';
}

/** Nome do arquivo de uma partida. */
export function fileNameFor(g: { tags?: Record<string, string>; headers?: Record<string, string> | [string, string][]; date?: number }): string {
  const t = (g.tags ?? (Array.isArray(g.headers) ? Object.fromEntries(g.headers) : g.headers)) ?? {};
  const date = t.Date && /^\d{4}\.\d{2}\.\d{2}$/.test(t.Date) ? t.Date.replace(/\./g, '-') : g.date ? pgnDate(g.date).replace(/\./g, '-') : '';
  if (t.White && t.Black && t.White !== '?' && t.Black !== '?') return pgnFileName(`${t.White}-x-${t.Black}-${date}`);
  return pgnFileName(`partida-${date}`);
}

/** Uma partida lida (PgnGame) → texto, para exportar o que está aberto na tela. */
export function writePgnGame(g: PgnGame): string { return writeGame(g); }
