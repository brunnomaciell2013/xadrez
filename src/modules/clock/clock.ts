// Módulo do RELÓGIO de xadrez (Fase 4, etapa 4B). Sem tela e sem internet: só contas, testáveis no Node.
//
// Princípios (decisões aprovadas da Fase 4):
// - O tempo é medido pela HORA REAL do aparelho (Date.now), nunca contando "tiques". Assim o relógio
//   não atrasa quando o navegador fica lento, nem quando a aba vai para segundo plano.
// - O relógio CONTINUA correndo com o app fechado: o estado é guardado com o horário em que o relógio
//   começou a correr (`runningSince`); ao reabrir, a conta é feita de novo e a perda por tempo é verificada.
// - O primeiro lance de cada lado não gasta tempo (o relógio só começa a correr depois deles).
// - Incremento (Fischer) somado depois de cada lance, inclusive os primeiros, como na regra da FIDE.
// - Desfazer não existe com relógio (decisão 2), por isso o relógio não tem "voltar".

export type Side = 'w' | 'b';

export interface TimeControl {
  id: string;                 // "3+2", "personalizado-7+4"
  label: string;              // "3 + 2"
  category: 'bullet' | 'blitz' | 'rapido' | 'personalizado';
  baseMs: number;             // tempo inicial de cada lado
  incrementMs: number;        // somado depois de cada lance
}

const MIN = 60_000, SEC = 1000;

function preset(min: number, inc: number, category: TimeControl['category']): TimeControl {
  return { id: `${min}+${inc}`, label: `${min} + ${inc}`, category, baseMs: min * MIN, incrementMs: inc * SEC };
}

/** Os 10 controles prontos (planejamento da Fase 4). "Sem relógio" é a ausência de controle (null). */
export const TIME_CONTROLS: readonly TimeControl[] = [
  preset(1, 0, 'bullet'), preset(1, 1, 'bullet'), preset(2, 1, 'bullet'),
  preset(3, 0, 'blitz'), preset(3, 2, 'blitz'), preset(5, 0, 'blitz'), preset(5, 3, 'blitz'),
  preset(10, 0, 'rapido'), preset(10, 5, 'rapido'), preset(15, 10, 'rapido')
];

export const CUSTOM_LIMITS = { minMinutes: 1, maxMinutes: 90, minIncrement: 0, maxIncrement: 60 } as const;

/** Controle "Personalizado": de 1 a 90 minutos e incremento de 0 a 60 segundos (números inteiros). */
export function customTimeControl(minutes: number, incrementSec: number): TimeControl {
  const L = CUSTOM_LIMITS;
  if (!Number.isInteger(minutes) || minutes < L.minMinutes || minutes > L.maxMinutes)
    throw new RangeError(`Tempo inválido: escolha de ${L.minMinutes} a ${L.maxMinutes} minutos.`);
  if (!Number.isInteger(incrementSec) || incrementSec < L.minIncrement || incrementSec > L.maxIncrement)
    throw new RangeError(`Incremento inválido: escolha de ${L.minIncrement} a ${L.maxIncrement} segundos.`);
  return { ...preset(minutes, incrementSec, 'personalizado'), id: `personalizado-${minutes}+${incrementSec}` };
}

/** Acha um controle pelo id ("3+2" ou "personalizado-7+4"). Desconhecido = null (sem relógio). */
export function timeControlById(id: string | null | undefined): TimeControl | null {
  if (!id) return null;
  const p = TIME_CONTROLS.find((c) => c.id === id);
  if (p) return p;
  const m = /^personalizado-(\d+)\+(\d+)$/.exec(id);
  if (!m) return null;
  try { return customTimeControl(Number(m[1]), Number(m[2])); } catch { return null; }
}

/** Cabeçalho TimeControl do PGN, no formato do Chess.com e do Lichess: "180+2". */
export function pgnTimeControl(c: TimeControl | null): string {
  return c ? `${Math.round(c.baseMs / SEC)}+${Math.round(c.incrementMs / SEC)}` : '-';
}

/** Estado guardável (JSON) do relógio: é o que a etapa 4D grava a cada lance. */
export interface ClockSnapshot {
  v: 1;
  control: TimeControl;
  remaining: { w: number; b: number };  // tempo de cada lado no último lance (ms)
  turn: Side;                           // de quem é o relógio que está (ou vai) correr
  plies: number;                        // lances já feitos
  runningSince: number | null;          // hora real (Date.now) em que o relógio atual começou a correr
  spent: number[];                      // tempo gasto em cada lance (ms)
  after: number[];                      // tempo que sobrou depois de cada lance, já com incremento (para o [%clk])
  flag: { side: Side; at: number } | null;  // quem perdeu por tempo e em que hora real
  stoppedAt: number | null;             // partida encerrada por outro motivo (mate, abandono…)
}

export type MoveResult =
  | { ok: true; spentMs: number; remainingMs: number }
  | { ok: false; flagged: Side; at: number };

const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');

export class ChessClock {
  private s: ClockSnapshot;
  private readonly now: () => number;

  /**
   * @param control controle de tempo
   * @param firstTurn quem joga primeiro (vem da posição inicial; normalmente as brancas)
   * @param now relógio do aparelho; os testes passam um horário simulado
   */
  constructor(control: TimeControl, firstTurn: Side = 'w', now: () => number = Date.now) {
    this.now = now;
    this.s = { v: 1, control, remaining: { w: control.baseMs, b: control.baseMs }, turn: firstTurn, plies: 0,
      runningSince: null, spent: [], after: [], flag: null, stoppedAt: null };
  }

  /** Recria o relógio a partir do estado guardado. O tempo que passou com o app fechado é descontado na hora. */
  static restore(snap: ClockSnapshot, now: () => number = Date.now): ChessClock {
    if (!snap || snap.v !== 1 || !snap.control || typeof snap.remaining?.w !== 'number' || typeof snap.remaining?.b !== 'number')
      throw new Error('Estado do relógio inválido ou de uma versão desconhecida.');
    const c = new ChessClock(snap.control, snap.turn, now);
    c.s = structuredClone(snap);
    c.check();
    return c;
  }

  snapshot(): ClockSnapshot { return structuredClone(this.s); }
  get control(): TimeControl { return this.s.control; }
  get turn(): Side { return this.s.turn; }
  get plies(): number { return this.s.plies; }
  get running(): boolean { return this.s.runningSince !== null && !this.s.flag && this.s.stoppedAt === null; }
  get flagged(): { side: Side; at: number } | null { return this.s.flag ? { ...this.s.flag } : null; }
  get finished(): boolean { return this.s.flag !== null || this.s.stoppedAt !== null; }
  /** tempos de cada lance e o que sobrou depois de cada um (para o PGN) */
  get history(): { spent: number[]; after: number[] } { return { spent: [...this.s.spent], after: [...this.s.after] }; }

  /** Tempo corrido desde que o relógio atual começou. Se o horário do aparelho voltar para trás, conta zero (nunca devolve tempo). */
  private elapsed(at: number): number {
    if (this.s.runningSince === null) return 0;
    const end = this.s.stoppedAt ?? this.s.flag?.at ?? at;
    return Math.max(0, end - this.s.runningSince);
  }

  /** Tempo que resta a um lado agora (nunca negativo). */
  remaining(side: Side, at: number = this.now()): number {
    const base = this.s.remaining[side];
    return side === this.s.turn ? Math.max(0, base - this.elapsed(at)) : base;
  }

  /** Verifica se o tempo de quem está na vez acabou. Marca a perda com o horário exato em que zerou. */
  check(at: number = this.now()): Side | null {
    if (this.s.flag) return this.s.flag.side;
    if (!this.running) return null;
    const left = this.s.remaining[this.s.turn] - this.elapsed(at);
    if (left <= 0) {
      this.s.flag = { side: this.s.turn, at: this.s.runningSince! + this.s.remaining[this.s.turn] };
      this.s.remaining[this.s.turn] = 0;
      return this.s.flag.side;
    }
    return null;
  }

  /**
   * Quem está na vez completou um lance: desconta o tempo gasto, soma o incremento e passa o relógio ao adversário.
   * Se o tempo já tinha acabado ANTES do lance, o lance não vale e a partida é perdida por tempo.
   */
  move(at: number = this.now()): MoveResult {
    if (this.s.stoppedAt !== null) throw new Error('O relógio já foi parado: a partida terminou.');
    const flagged = this.check(at);
    if (flagged) return { ok: false, flagged, at: this.s.flag!.at };
    const side = this.s.turn;
    const spent = Math.min(this.elapsed(at), this.s.remaining[side]);
    const left = this.s.remaining[side] - spent + this.s.control.incrementMs;
    this.s.remaining[side] = left;
    this.s.spent.push(spent);
    this.s.after.push(left);
    this.s.plies++;
    this.s.turn = other(side);
    // o primeiro lance de cada lado não gasta tempo: o relógio só começa depois do 2º lance da partida
    this.s.runningSince = this.s.plies >= 2 ? at : null;
    return { ok: true, spentMs: spent, remainingMs: left };
  }

  /** Para o relógio quando a partida termina por outro motivo (mate, abandono, empate). Os tempos ficam congelados. */
  stop(at: number = this.now()): void {
    if (this.finished) return;
    if (this.check(at)) return;
    if (this.s.runningSince !== null) {
      const side = this.s.turn;
      this.s.remaining[side] = Math.max(0, this.s.remaining[side] - this.elapsed(at));
      this.s.runningSince = at;
    }
    this.s.stoppedAt = at;
  }

  /** Quanto falta (ms) para o tempo de quem está na vez acabar; útil para agendar a próxima verificação. */
  msUntilFlag(at: number = this.now()): number | null {
    return this.running ? this.remaining(this.s.turn, at) : null;
  }
}

/** Como mostrar o tempo: "3:00", "1:02:05" e, abaixo de 10 s, com décimos: "9.4". Arredonda para baixo (nunca mostra tempo que não existe). */
export function formatClock(ms: number): string {
  const t = Math.max(0, ms);
  if (t < 10_000) return `0:0${Math.floor(t / 1000)}.${Math.floor((t % 1000) / 100)}`;
  const total = Math.floor(t / 1000), h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/**
 * Quanto tempo o computador pode pensar neste lance (ms). Ele economiza tempo:
 * - nunca mais que o tempo do nível escolhido;
 * - no máximo 1/40 do que resta (descontada uma folga para a comunicação com o Stockfish) mais 80% do incremento;
 * - nunca mais que metade do que resta, para não perder por tempo de forma boba;
 * - no mínimo 20 ms, para sempre responder com um lance.
 */
export function computerThinkMs(o: { remainingMs: number; incrementMs: number; levelMs: number; overheadMs?: number }): number {
  const FLOOR = 20, overhead = o.overheadMs ?? 150;
  const usable = o.remainingMs - overhead;
  if (usable <= FLOOR * 2) return FLOOR;
  const share = usable / 40 + o.incrementMs * 0.8;
  return Math.floor(Math.max(FLOOR, Math.min(o.levelMs, share, usable / 2)));
}
