// Módulo de HISTÓRICO (etapa 4F): as linhas da lista "Minhas partidas", sem tela (testável no Node).
// Cada linha: data, adversário, resultado, controle de tempo, número de lances e origem.
// Estatísticas, filtros e "qual lado é você" nas partidas importadas: Fase 8.
import type { GameRecord } from '../storage/types.ts';
import { levelById } from '../game/levels.ts';
import { REASONS } from '../game/session.ts';
import { controlLabel, timeControlById } from '../clock/index.ts';

export const MODULE = 'history';

/** Quantas partidas aparecem de cada vez (o resto vem com "Mostrar mais"). */
export const PAGE_SIZE = 30;

export type Outcome = 'vitoria' | 'derrota' | 'empate' | 'andamento' | 'interrompida' | 'importada';

export interface HistoryRow {
  id: string;
  date: number;
  /** "Computador (Casual)" ou, na importada, "Fulano × Beltrano" */
  opponent: string;
  outcome: Outcome;
  /** texto curto do resultado: "Vitória", "Derrota", "Empate", "Em andamento", "Interrompida" ou "1-0" (importada) */
  resultText: string;
  /** motivo, quando se sabe: "por xeque-mate", "por tempo esgotado"… */
  reasonText: string;
  /** "Sem relógio", "3+2", "Personalizado 7+4"… ou "—" se a importada não diz */
  control: string;
  /** lances completos (um lance das brancas + um das pretas = 1) */
  moves: number;
  source: 'app' | 'pgn';
  /** cor do usuário nas partidas do app */
  userColor: 'w' | 'b' | null;
}

/** Partidas de teste do Início (`?teste=1`) não entram na lista nem no "Exportar todas". */
export function isListed(g: GameRecord): boolean { return !g.id.startsWith('teste-'); }

/** Número de lances completos (a forma usual de contar no xadrez). */
export function fullMoves(plies: number): number { return Math.ceil(Math.max(0, plies) / 2); }

const RESULT_SHORT: Record<string, string> = { '1-0': '1-0', '0-1': '0-1', '1/2-1/2': '½-½' };

/** Controle de tempo de um cabeçalho PGN ("180+2" → "3 + 2", "-" → "Sem relógio"). */
export function pgnControlLabel(tc: string | undefined): string {
  if (!tc || tc === '?') return '—';
  if (tc === '-') return 'Sem relógio';
  const m = /^(\d+)(?:\+(\d+))?$/.exec(tc.trim());
  if (!m) return '—';                                              // formatos raros (por período etc.): não inventa
  const base = Number(m[1]), inc = Number(m[2] ?? 0);
  const min = base / 60;
  return `${Number.isInteger(min) ? min : (Math.round(min * 10) / 10).toString().replace('.', ',')} + ${inc}`;   // mesmo formato da tela Jogar
}

function appControl(g: GameRecord): string {
  if (typeof g.timeControl !== 'string') return 'Sem relógio';      // partidas antigas (versão 6, Fases 2 e 3) não tinham relógio
  const c = timeControlById(g.timeControl);
  return c ? controlLabel(c) : 'Sem relógio';
}

function reasonOf(g: GameRecord): string {
  const r = typeof g.reason === 'string' ? REASONS[g.reason] : undefined;
  return r ? 'por ' + r : '';
}

/**
 * Uma partida guardada → linha da lista.
 * `activeId`: a partida que está na tela Jogar (sem resultado = "Em andamento"; as outras sem resultado = "Interrompida").
 */
export function historyRow(g: GameRecord, activeId: string | null = null): HistoryRow {
  const plies = Array.isArray(g.moves) ? g.moves.length : 0;
  const result = typeof g.result === 'string' && g.result ? g.result : '*';
  if (g.source === 'pgn') {
    const h = g.headers ?? {};
    const w = h.White && h.White !== '?' ? h.White : 'Brancas', b = h.Black && h.Black !== '?' ? h.Black : 'Pretas';
    return {
      id: g.id, date: g.date, opponent: `${w} × ${b}`, outcome: 'importada', resultText: RESULT_SHORT[result] ?? 'Sem resultado',
      reasonText: '', control: pgnControlLabel(h.TimeControl), moves: fullMoves(plies), source: 'pgn', userColor: null
    };
  }
  const user = g.userColor === 'b' ? 'b' : 'w';
  let outcome: Outcome, resultText: string;
  if (result === '1/2-1/2') { outcome = 'empate'; resultText = 'Empate'; }
  else if (result === '1-0' || result === '0-1') {
    const won = (result === '1-0') === (user === 'w');
    outcome = won ? 'vitoria' : 'derrota'; resultText = won ? 'Vitória' : 'Derrota';
  } else if (g.id === activeId) { outcome = 'andamento'; resultText = 'Em andamento'; }
  else { outcome = 'interrompida'; resultText = 'Interrompida'; }
  const level = typeof g.level === 'string' ? levelById(g.level).label : null;
  return {
    id: g.id, date: g.date, opponent: level ? `Computador (${level})` : 'Computador', outcome, resultText,
    reasonText: outcome === 'andamento' || outcome === 'interrompida' ? '' : reasonOf(g),
    control: appControl(g), moves: fullMoves(plies), source: 'app', userColor: user
  };
}

/** A lista inteira: só partidas válidas, da mais nova para a mais antiga. */
export function historyRows(games: readonly GameRecord[], activeId: string | null = null): HistoryRow[] {
  return games
    .filter((g) => g && typeof g === 'object' && typeof g.id === 'string' && isListed(g))
    .map((g) => historyRow(g, activeId))
    .sort((a, b) => (b.date - a.date) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
}

/** As partidas do "Exportar todas": as mesmas da lista, na ordem em que foram jogadas (mais antiga primeiro). */
export function exportable(games: readonly GameRecord[]): GameRecord[] {
  return games.filter((g) => g && typeof g.id === 'string' && isListed(g)).slice().sort((a, b) => a.date - b.date);
}
