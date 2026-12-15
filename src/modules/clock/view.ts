// O que a TELA do relógio precisa saber (etapa 4C). Só contas, sem React: testável no Node.
import { ChessClock, CUSTOM_LIMITS, customTimeControl, formatClock, type Side, type TimeControl } from './clock.ts';

/**
 * A partir de quanto tempo restante o relógio fica vermelho ("pouco tempo").
 * 10% do tempo inicial, nunca menos que 10 s nem mais que 30 s:
 * 1+0 → 10 s · 3+2 → 18 s · 5+0 → 30 s · 15+10 → 30 s.
 */
export function lowTimeMs(c: TimeControl): number {
  return Math.min(30_000, Math.max(10_000, Math.round(c.baseMs * 0.1)));
}

export interface ClockFace {
  text: string;        // "4:57", "0:08.3"
  ms: number;          // tempo restante
  active: boolean;     // é a vez deste lado (relógio dele está ou vai correr)
  running: boolean;    // está descontando agora
  low: boolean;        // pouco tempo
  flagged: boolean;    // zerou
}

/** Como mostrar o relógio de um lado agora. Partida encerrada: ninguém fica em destaque. */
export function clockFace(clock: ChessClock, side: Side, at?: number): ClockFace {
  clock.check(at);
  const ms = clock.remaining(side, at);
  const flag = clock.flagged;
  const flagged = flag?.side === side;
  const active = !clock.finished && clock.turn === side;
  return { text: formatClock(ms), ms, active, running: active && clock.running, low: flagged || ms <= lowTimeMs(clock.control), flagged };
}

export type CustomParse = { ok: true; control: TimeControl } | { ok: false; error: string };

/** Lê o que foi digitado no controle personalizado ("7" minutos, "4" segundos). */
export function parseCustom(minutes: string, increment: string): CustomParse {
  const L = CUSTOM_LIMITS;
  const m = Number(String(minutes).trim().replace(',', '.')), i = Number(String(increment).trim().replace(',', '.') || '0');
  if (String(minutes).trim() === '' || !Number.isInteger(m) || m < L.minMinutes || m > L.maxMinutes)
    return { ok: false, error: `Minutos: um número inteiro de ${L.minMinutes} a ${L.maxMinutes}.` };
  if (!Number.isInteger(i) || i < L.minIncrement || i > L.maxIncrement)
    return { ok: false, error: `Incremento: um número inteiro de ${L.minIncrement} a ${L.maxIncrement} segundos.` };
  return { ok: true, control: customTimeControl(m, i) };
}

/** Texto curto do controle: "3 + 2", "Personalizado 7 + 4" ou "Sem relógio". */
export function controlLabel(c: TimeControl | null): string {
  if (!c) return 'Sem relógio';
  return c.category === 'personalizado' ? `Personalizado ${c.label}` : c.label;
}

export const CATEGORY_LABEL: Record<TimeControl['category'], string> = { bullet: 'Bullet', blitz: 'Blitz', rapido: 'Rápido', personalizado: 'Personalizado' };
