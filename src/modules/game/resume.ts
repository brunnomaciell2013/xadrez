// RETOMADA da partida em andamento (Fase 4, etapa 4D). Sem tela e sem banco: só contas, testáveis no Node.
//
// A cada mudança na partida (lance, pausa, virar, fim), o app grava um "retrato" dela: lances, cor, nível,
// relógio etc. Ao reabrir o app, este módulo confere o retrato COM CUIDADO e remonta a partida:
// - os lances são refeitos um a um pelas regras (um lance impossível = retrato danificado);
// - o relógio é conferido com os lances (quantidade, vez, tempos) e o tempo em que o app ficou
//   fechado é descontado pela hora real (decisão 1 da Fase 4);
// - se o tempo acabou com o app fechado, a partida já volta encerrada por tempo;
// - qualquer dado estranho faz o retrato ser recusado com uma explicação: o app nunca trava
//   nem mistura uma partida danificada com uma nova.
import { GameSession } from './session.ts';
import { LEVELS } from './levels.ts';
import { fenProblem } from './fen.ts';
import { ChessClock, timeControlById, type ClockSnapshot } from '../clock/clock.ts';

export const ACTIVE_VERSION = 1;
/** Limite de segurança: uma partida real nunca chega perto disso. */
const MAX_PLIES = 2000;

type Side = 'w' | 'b';

/** Retrato da partida em andamento, guardado no aparelho. */
export interface ActiveGameState {
  v: 1;
  id: string;
  date: number;                 // quando a partida começou
  startFen: string;
  moves: string[];              // lances em UCI ("e2e4"), na ordem
  user: Side;                   // cor do usuário
  level: string;                // nível do computador
  bottom: Side;                 // lado que aparece embaixo (botão Virar)
  paused: boolean;              // só sem relógio
  resigned: Side | null;
  drawAgreed: boolean;
  flagged: Side | null;         // quem perdeu por tempo
  lowWarned: boolean;           // o aviso de pouco tempo já tocou
  clock: ClockSnapshot | null;  // null = sem relógio
  rev: number;                  // número da gravação: só cresce (evita que uma gravação velha apague uma nova)
  savedAt: number;              // hora real da gravação
}

/** Tira o retrato da partida (o que o app grava a cada mudança). */
export function captureActive(x: {
  s: GameSession; id: string; date: number; user: Side; level: string; bottom: Side;
  paused: boolean; lowWarned: boolean; clock: ChessClock | null; rev: number; now?: number;
}): ActiveGameState {
  return {
    v: ACTIVE_VERSION, id: x.id, date: x.date, startFen: x.s.startFen, moves: x.s.ucis(),
    user: x.user, level: x.level, bottom: x.bottom, paused: x.paused && !x.clock,
    resigned: x.s.resigned, drawAgreed: x.s.drawAgreed, flagged: x.s.flagged,
    lowWarned: x.lowWarned, clock: x.clock ? x.clock.snapshot() : null, rev: x.rev, savedAt: x.now ?? Date.now()
  };
}

export type RestoreResult =
  | { ok: true; state: ActiveGameState; s: GameSession; clock: ChessClock | null; timedOutWhileClosed: boolean; closedMs: number }
  | { ok: false; error: string };

const isSide = (v: unknown): v is Side => v === 'w' || v === 'b';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isMs = (v: unknown): v is number => isNum(v) && v >= 0;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Confere o relógio guardado contra a partida. Devolve a explicação do problema, ou null se está tudo certo. */
function clockProblem(c: unknown, s: GameSession): string | null {
  if (!isObj(c) || c.v !== 1) return 'relógio de uma versão desconhecida';
  if (!isObj(c.control) || typeof c.control.id !== 'string') return 'controle de tempo ausente';
  const ctl = timeControlById(c.control.id);
  if (!ctl || ctl.baseMs !== c.control.baseMs || ctl.incrementMs !== c.control.incrementMs) return 'controle de tempo desconhecido';
  if (!isObj(c.remaining) || !isMs(c.remaining.w) || !isMs(c.remaining.b)) return 'tempo restante inválido';
  if (!isSide(c.turn)) return 'vez do relógio inválida';
  if (c.plies !== s.plies.length) return 'o relógio não confere com o número de lances';
  if (!Array.isArray(c.spent) || !Array.isArray(c.after) || c.spent.length !== c.plies || c.after.length !== c.plies
    || !c.spent.every(isMs) || !c.after.every(isMs)) return 'histórico do relógio inválido';
  if (c.runningSince !== null && !isNum(c.runningSince)) return 'início da contagem inválido';
  if (c.stoppedAt !== null && !isNum(c.stoppedAt)) return 'fim da contagem inválido';
  if (c.flag !== null && (!isObj(c.flag) || !isSide(c.flag.side) || !isNum(c.flag.at))) return 'perda por tempo inválida';
  if (c.flag === null && c.stoppedAt === null) {
    // relógio ainda valendo: precisa estar com a vez certa e correndo desde o 2º lance
    if (c.turn !== s.turn) return 'o relógio não confere com a vez de jogar';
    if ((c.plies as number) >= 2 && c.runningSince === null) return 'o relógio deveria estar correndo';
    if ((c.plies as number) < 2 && c.runningSince !== null) return 'o relógio não deveria estar correndo antes do 2º lance';
  }
  return null;
}

/**
 * Remonta a partida a partir do retrato guardado. `now` é a hora real (os testes passam uma hora simulada).
 * Nunca lança erro: dado inválido volta como `{ ok: false, error }`.
 */
export function restoreActive(raw: unknown, now: () => number = Date.now): RestoreResult {
  const bad = (why: string): RestoreResult => ({ ok: false, error: 'A partida guardada está danificada (' + why + ').' });
  try {
    if (!isObj(raw)) return bad('formato desconhecido');
    if (raw.v !== ACTIVE_VERSION) return bad('versão desconhecida');
    if (typeof raw.id !== 'string' || !raw.id) return bad('sem identificação');
    if (!isNum(raw.date) || !isNum(raw.savedAt)) return bad('data inválida');
    if (!Number.isInteger(raw.rev) || (raw.rev as number) < 1) return bad('número de gravação inválido');
    if (typeof raw.startFen !== 'string' || fenProblem(raw.startFen)) return bad('posição inicial inválida');
    if (!Array.isArray(raw.moves) || raw.moves.length > MAX_PLIES || !raw.moves.every((m) => typeof m === 'string')) return bad('lista de lances inválida');
    if (!isSide(raw.user) || !isSide(raw.bottom)) return bad('cor inválida');
    if (typeof raw.level !== 'string' || !LEVELS.some((l) => l.id === raw.level)) return bad('nível desconhecido');
    if (typeof raw.paused !== 'boolean' || typeof raw.drawAgreed !== 'boolean' || typeof raw.lowWarned !== 'boolean') return bad('marcações inválidas');
    if (raw.resigned !== null && !isSide(raw.resigned)) return bad('abandono inválido');
    if (raw.flagged !== null && !isSide(raw.flagged)) return bad('perda por tempo inválida');
    if ([raw.resigned !== null, raw.drawAgreed, raw.flagged !== null].filter(Boolean).length > 1) return bad('mais de um final ao mesmo tempo');

    let s: GameSession;
    try { s = new GameSession(raw.startFen, raw.moves as string[]); }
    catch { return bad('há um lance impossível no histórico'); }

    let clock: ChessClock | null = null;
    if (raw.clock !== null) {
      const why = clockProblem(raw.clock, s);
      if (why) return bad(why);
      if (raw.paused) return bad('partida com relógio não pode estar pausada');
      const snap = { ...(raw.clock as unknown as ClockSnapshot) };
      snap.control = timeControlById(snap.control.id)!;      // usa o controle oficial, não o guardado
      clock = ChessClock.restore(snap, now);
    } else if (raw.flagged) return bad('perda por tempo numa partida sem relógio');

    // finais guardados
    if (raw.resigned) s.resign(raw.resigned);
    if (raw.drawAgreed) s.agreeDraw();
    if (raw.flagged) {
      if (!clock?.flagged || clock.flagged.side !== raw.flagged) return bad('a perda por tempo não confere com o relógio');
      s.timeout(raw.flagged);
    }

    // o tempo pode ter acabado enquanto o app estava fechado (ChessClock.restore já descontou o tempo)
    let timedOutWhileClosed = false;
    if (clock && !s.status()) {
      const side = clock.check();
      if (side) { s.timeout(side); timedOutWhileClosed = true; }
    }
    // partida encerrada por outro motivo com o relógio ainda correndo (não deveria acontecer): congela na hora da gravação
    if (clock && s.status() && !clock.finished) clock.stop(raw.savedAt as number);

    const state = { ...(raw as unknown as ActiveGameState), paused: (raw.paused as boolean) && !s.status() };
    return { ok: true, state, s, clock, timedOutWhileClosed, closedMs: Math.max(0, now() - (raw.savedAt as number)) };
  } catch (e) {
    return bad((e as Error)?.message || 'erro desconhecido');
  }
}

/** Uma cópia guardada: o retrato, ou a marca de que a partida `cleared` foi encerrada com "Nova partida". */
export interface StoredCopy { state: unknown | null; clearedId: string | null }

const meta = (v: unknown): { id: string; rev: number; date: number } | null => {
  if (!isObj(v) || typeof v.id !== 'string') return null;
  return { id: v.id, rev: isNum(v.rev) ? v.rev : 0, date: isNum(v.date) ? v.date : 0 };
};

/**
 * Escolhe a cópia mais nova entre a do banco (IndexedDB, que protege contra abas misturadas) e a cópia
 * instantânea (localStorage, gravada na hora, que sobrevive a um fechamento brusco no meio da gravação do banco).
 * Devolve o retrato a retomar (ou null) e se é preciso apagar a do banco.
 */
export function pickNewest(db: StoredCopy, quick: StoredCopy): { state: unknown | null; from: 'db' | 'quick' | null; clearDb: boolean } {
  const d = meta(db.state), q = meta(quick.state);
  // "Nova partida" registrado na cópia instantânea vale mesmo que o banco não tenha terminado de gravar
  if (quick.clearedId && d && d.id === quick.clearedId) return { state: null, from: null, clearDb: true };
  if (db.state === null) {
    if (q && db.clearedId !== q.id) return { state: quick.state, from: 'quick', clearDb: false };
    return { state: null, from: null, clearDb: false };
  }
  if (d && q && ((q.id === d.id && q.rev > d.rev) || (q.id !== d.id && q.date > d.date))) return { state: quick.state, from: 'quick', clearDb: false };
  return { state: db.state, from: 'db', clearDb: false };
}

/** Texto curto para quanto tempo o app ficou fechado ("3 min", "2 h 5 min", "menos de 1 min"). */
export function closedLabel(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return 'menos de 1 min';
  const h = Math.floor(min / 60), m = min % 60;
  if (h >= 24) { const d = Math.floor(h / 24); return d === 1 ? '1 dia' : `${d} dias`; }
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}
