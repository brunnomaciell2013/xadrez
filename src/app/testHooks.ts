// Ganchos SÓ para testes automáticos no navegador. Ficam desligados no uso normal:
// só aparecem quando o endereço tem ?teste=1. Não gravam nada por conta própria.
import * as storage from '../modules/storage/index.ts';
import * as clock from '../modules/clock/index.ts';
import { closeDb } from '../modules/storage/db.ts';
import { getEngine } from './services.ts';
import { go } from './router.ts';
import { getPlayState, userMove, currentGameRecord } from './playStore.ts';
import * as pgn from '../modules/pgn/index.ts';
import { Rules } from '../modules/rules/index.ts';
import { soundLog } from './sounds.ts';

/** Etapa 4C: o teste joga uma partida inteira rápido. Faz o lance pela mesma função que o toque no tabuleiro usa. */
const play = {
  info: () => { const st = getPlayState(), g = st.game; return g ? { fen: g.s.fen, turn: g.s.turn, user: g.user, thinking: st.thinking, plies: g.s.plies.length, status: g.s.status(), legal: g.s.legalMoves().map((m) => Rules.uci(m)), clock: g.clock?.snapshot() ?? null, id: g.id, rev: g.rev, paused: !!st.paused, bottom: g.bottom, level: g.level.id } : null; },
  move: (uci: string) => { const g = getPlayState().game; const m = g?.s.legalMoves().find((x) => Rules.uci(x) === uci); if (m) userMove(m); return !!m; },
  sounds: () => [...soundLog],
  /** etapa 4E: a partida como registro (com o relógio de cada lance) */
  record: () => currentGameRecord()
};

export interface TestApi { play: typeof play; storage: typeof storage; pgn: typeof pgn; clock: typeof clock; closeDb: typeof closeDb; go: typeof go; engineStats: () => { restarts: number; skipped: number } }
declare global { interface Window { __xadrezTeste?: TestApi } }

export function isTestMode(): boolean {
  try { return new URLSearchParams(location.search).get('teste') === '1'; } catch { return false; }
}

export function installTestHooks(): void {
  if (!isTestMode()) return;
  window.__xadrezTeste = { play, storage, pgn, clock, closeDb, go, engineStats: () => ({ restarts: getEngine().restarts, skipped: getEngine().skipped }) };
}
