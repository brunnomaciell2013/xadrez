// Partida em andamento do "Jogar", guardada FORA da tela (etapa 3F).
// Antes, ao tocar em outra tela, a partida sumia; agora ela continua aqui e a tela só a mostra.
// O computador também continua pensando enquanto o usuário olha outra tela.
import { getEngine } from './services.ts';
import { GameSession, levelById, computerAcceptsDraw, type Level } from '../modules/game/index.ts';
import { toWhite, sideToMove } from '../modules/engine/score.ts';
import { SearchCancelledError } from '../modules/engine/service.ts';
import type { Move } from '../modules/rules/index.ts';
import type { GameRecord } from '../modules/storage/index.ts';

export interface ActiveGame { s: GameSession; user: 'w' | 'b'; level: Level; id: string; date: number; bottom: 'w' | 'b' }
export interface PlayState { game: ActiveGame | null; thinking: boolean; error: string | null; version: number; drawNote?: string | null }

type Saver = (g: GameRecord, quiet?: boolean) => Promise<boolean>;

let state: PlayState = { game: null, thinking: false, error: null, version: 0 };
const listeners = new Set<() => void>();
let saver: Saver | null = null;
let token = 0;

function emit(patch: Partial<PlayState> = {}) {
  state = { ...state, ...patch, version: state.version + 1 };
  listeners.forEach((f) => f());
}

export function getPlayState(): PlayState { return state; }
export function subscribePlay(f: () => void): () => void { listeners.add(f); return () => { listeners.delete(f); }; }
/** O App informa como salvar partidas (com avisos de espaço). */
export function setPlaySaver(f: Saver): void { saver = f; }

export function persist(): Promise<unknown> {
  const g = state.game;
  if (!g || !g.s.plies.length || !saver) return Promise.resolve();
  return saver(g.s.toRecord(g.id, g.user, g.level.id, g.date), true);
}

export function startGame(color: 'w' | 'b' | 'sorteio', levelId: string): void {
  const user: 'w' | 'b' = color === 'sorteio' ? (Math.random() < 0.5 ? 'w' : 'b') : color;
  token++;
  emit({ drawNote: null, game: { s: new GameSession(), user, level: levelById(levelId), id: 'jogo-' + Date.now(), date: Date.now(), bottom: user }, thinking: false, error: null });
  engineTurn();
}

export function userMove(m: Move): void {
  const g = state.game;
  if (!g || state.thinking || g.s.status() || g.s.turn !== g.user) return;
  g.s.make(m);
  void persist();
  emit({ drawNote: null });
  engineTurn();
}

export function undo(): void {
  const g = state.game;
  if (!g || state.thinking || !g.s.plies.length) return;
  token++;
  // volta até ser a vez do usuário de novo (o lance dele e a resposta do computador)
  g.s.undo(g.s.turn === g.user ? 2 : 1);
  if (g.s.turn !== g.user && g.s.plies.length) g.s.undo(1);
  void persist();
  emit({ error: null });
  engineTurn();
}

export function resign(): void {
  const g = state.game;
  if (!g || g.s.status()) return;
  token++;
  g.s.resign(g.user);
  void persist();
  emit({ thinking: false });
}

/** Oferece empate ao computador: ele decide pela avaliação do Stockfish (etapa 4A). */
export function offerDraw(): void {
  const g = state.game;
  if (!g || state.thinking || g.s.status()) return;
  const my = ++token;
  emit({ thinking: true, drawNote: null });
  const engine = getEngine();
  const fen = g.s.fen;
  engine.start()
    .then(() => engine.search({ startFen: fen, moves: [] }, { movetimeMs: 400, multipv: 1, isCancelled: () => my !== token }))
    .then((r) => {
      if (my !== token || state.game !== g) return;
      const score = toWhite(r.lines[0]?.score ?? { cp: 0 }, sideToMove(fen));
      const computer = g.user === 'w' ? 'b' : 'w';
      if (computerAcceptsDraw(score, computer)) { g.s.agreeDraw(); void persist(); emit({ thinking: false, drawNote: 'O computador aceitou o empate.' }); }
      else { emit({ thinking: false, drawNote: 'O computador recusou o empate: ele avalia que está melhor.' }); engineTurn(); }
    })
    .catch((e: Error) => { if (my === token && !(e instanceof SearchCancelledError)) emit({ thinking: false, error: 'O computador não respondeu: ' + e.message + '.' }); });
}

export function flip(): void { const g = state.game; if (g) { g.bottom = g.bottom === 'w' ? 'b' : 'w'; emit(); } }
export function closeGame(): void { token++; emit({ game: null, thinking: false, error: null }); }
export function retry(): void { emit({ error: null }); engineTurn(); }

/** Se for a vez do computador, pede o lance ao Stockfish. */
function engineTurn(): void {
  const g = state.game;
  if (!g || g.s.status() || g.s.turn === g.user || state.thinking) return;
  const my = ++token;
  emit({ thinking: true });
  const engine = getEngine();
  engine.start()
    .then(() => engine.search({ startFen: g.s.startFen, moves: g.s.ucis() }, {
      skill: g.level.skill, movetimeMs: g.level.movetimeMs, depth: g.level.depth || undefined, isCancelled: () => my !== token
    }))
    .then((r) => {
      if (my !== token || state.game !== g) return;
      if (r.bestmove) g.s.makeUci(r.bestmove);
      void persist();
      emit({ thinking: false });
    })
    .catch((e: Error) => {
      if (my !== token || e instanceof SearchCancelledError) return;
      emit({ thinking: false, error: 'O computador não respondeu: ' + e.message + '.' });
    });
}
