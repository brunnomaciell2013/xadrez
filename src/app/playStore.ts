// Partida em andamento do "Jogar", guardada FORA da tela (etapa 3F).
// Antes, ao tocar em outra tela, a partida sumia; agora ela continua aqui e a tela só a mostra.
// O computador também continua pensando enquanto o usuário olha outra tela.
// Etapa 4C: relógio (opcional), perda por tempo, pausa e desfazer só sem relógio, sons.
import { getEngine } from './services.ts';
import { GameSession, levelById, computerAcceptsDraw, type Level } from '../modules/game/index.ts';
import { ChessClock, computerThinkMs, lowTimeMs, type TimeControl } from '../modules/clock/index.ts';
import { toWhite, sideToMove } from '../modules/engine/score.ts';
import { SearchCancelledError } from '../modules/engine/service.ts';
import type { Move } from '../modules/rules/index.ts';
import type { GameRecord } from '../modules/storage/index.ts';
import { play } from './sounds.ts';

export interface ActiveGame {
  s: GameSession; user: 'w' | 'b'; level: Level; id: string; date: number; bottom: 'w' | 'b';
  /** relógio da partida; null = sem relógio */
  clock: ChessClock | null;
  /** já avisou "pouco tempo" para o usuário (o aviso toca uma vez só) */
  lowWarned?: boolean;
}
export interface PlayState { game: ActiveGame | null; thinking: boolean; error: string | null; version: number; drawNote?: string | null; paused?: boolean }

type Saver = (g: GameRecord, quiet?: boolean) => Promise<boolean>;

let state: PlayState = { game: null, thinking: false, error: null, version: 0 };
const listeners = new Set<() => void>();
let saver: Saver | null = null;
let token = 0;
let flagTimer: ReturnType<typeof setTimeout> | null = null;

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
  const rec: GameRecord = { ...g.s.toRecord(g.id, g.user, g.level.id, g.date), timeControl: g.clock?.control.id ?? null };
  return saver(rec, true);
}

export function startGame(color: 'w' | 'b' | 'sorteio', levelId: string, control: TimeControl | null = null): void {
  const user: 'w' | 'b' = color === 'sorteio' ? (Math.random() < 0.5 ? 'w' : 'b') : color;
  token++;
  const s = new GameSession();
  const clock = control ? new ChessClock(control, s.turn) : null;
  emit({ drawNote: null, paused: false, game: { s, user, level: levelById(levelId), id: 'jogo-' + Date.now(), date: Date.now(), bottom: user, clock }, thinking: false, error: null });
  engineTurn();
}

// ---------- relógio ----------

/** Agenda a próxima conferência do relógio para o instante exato em que o tempo de quem joga acabaria. */
function scheduleFlag(): void {
  if (flagTimer) { clearTimeout(flagTimer); flagTimer = null; }
  const g = state.game, c = g?.clock;
  if (!g || !c || !c.running) return;
  const left = c.msUntilFlag() ?? 0;
  // aviso de pouco tempo (só para o usuário, uma vez por partida)
  if (c.turn === g.user && !g.lowWarned) {
    const low = lowTimeMs(c.control);
    if (left <= low) { g.lowWarned = true; play('low'); }
    else { flagTimer = setTimeout(scheduleFlag, Math.min(left - low + 5, 2 ** 30)); return; }
  }
  flagTimer = setTimeout(checkFlag, Math.min(left + 5, 2 ** 30));
}

/** Confere se o tempo de quem joga acabou; se acabou, encerra a partida por tempo. Devolve true se encerrou. */
export function checkFlag(): boolean {
  const g = state.game, c = g?.clock;
  if (!g || !c || g.s.status()) return false;
  const side = c.check();
  if (!side) { scheduleFlag(); return false; }
  token++;                                   // cancela o computador se ele estiver pensando
  g.s.timeout(side);
  play('end');
  void persist();
  emit({ thinking: false, drawNote: null });
  return true;
}

/** Depois de um lance: passa o relógio. Se o tempo já tinha acabado, o lance não vale. */
function clockMove(g: ActiveGame): boolean {
  if (!g.clock) return true;
  const r = g.clock.move();
  if (!r.ok) { g.s.undo(1); checkFlag(); return false; }   // o lance feito depois de zerar não vale
  return true;
}

/** A partida acabou por outro motivo (mate, abandono, empate…): congela os relógios. */
function stopIfOver(g: ActiveGame): void {
  if (g.s.status()) {
    g.clock?.stop();
    if (flagTimer) { clearTimeout(flagTimer); flagTimer = null; }
    play('end');
  } else scheduleFlag();
}

// app voltou do segundo plano: o relógio pode ter zerado enquanto o celular estava bloqueado
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden) checkFlag(); });

function sound(g: ActiveGame): void {
  if (g.s.status()) return;
  play(g.s.plies.at(-1)?.san.includes('x') ? 'capture' : 'move');
}

// ---------- ações ----------

export function userMove(m: Move): void {
  const g = state.game;
  if (!g || state.thinking || state.paused || g.s.status() || g.s.turn !== g.user) return;
  if (g.clock && g.clock.check()) { checkFlag(); return; }   // zerou antes do lance: não vale
  g.s.make(m);
  if (!clockMove(g)) return;
  sound(g);
  stopIfOver(g);
  void persist();
  emit({ drawNote: null });
  engineTurn();
}

export function undo(): void {
  const g = state.game;
  if (!g || g.clock || state.thinking || !g.s.plies.length) return;   // decisão 2: desfazer só sem relógio
  token++;
  // volta até ser a vez do usuário de novo (o lance dele e a resposta do computador)
  g.s.undo(g.s.turn === g.user ? 2 : 1);
  if (g.s.turn !== g.user && g.s.plies.length) g.s.undo(1);
  void persist();
  emit({ error: null, paused: false });
  engineTurn();
}

/** Pausa: só em partidas sem relógio (decisão 1). O computador para de pensar e o tabuleiro fica coberto. */
export function pause(): void {
  const g = state.game;
  if (!g || g.clock || g.s.status() || state.paused) return;
  token++;
  emit({ paused: true, thinking: false });
}
export function resume(): void {
  if (!state.paused) return;
  emit({ paused: false });
  engineTurn();
}

export function resign(): void {
  const g = state.game;
  if (!g || g.s.status()) return;
  if (checkFlag()) return;                     // o tempo já tinha acabado: vale a perda por tempo
  token++;
  g.s.resign(g.user);
  stopIfOver(g);
  void persist();
  emit({ thinking: false, paused: false });
}

/** Oferece empate ao computador: ele decide pela avaliação do Stockfish (etapa 4A). */
export function offerDraw(): void {
  const g = state.game;
  if (!g || state.thinking || state.paused || g.s.status()) return;
  const my = ++token;
  emit({ thinking: true, drawNote: null });
  const engine = getEngine();
  const fen = g.s.fen;
  engine.start()
    .then(() => engine.search({ startFen: fen, moves: [] }, { movetimeMs: 400, multipv: 1, isCancelled: () => my !== token }))
    .then((r) => {
      if (my !== token || state.game !== g) return;
      if (checkFlag()) return;
      const score = toWhite(r.lines[0]?.score ?? { cp: 0 }, sideToMove(fen));
      const computer = g.user === 'w' ? 'b' : 'w';
      if (computerAcceptsDraw(score, computer)) { g.s.agreeDraw(); stopIfOver(g); void persist(); emit({ thinking: false, drawNote: 'O computador aceitou o empate.' }); }
      else { emit({ thinking: false, drawNote: 'O computador recusou o empate: ele avalia que está melhor.' }); engineTurn(); }
    })
    .catch((e: Error) => { if (my === token && !(e instanceof SearchCancelledError)) emit({ thinking: false, error: 'O computador não respondeu: ' + e.message + '.' }); });
}

export function flip(): void { const g = state.game; if (g) { g.bottom = g.bottom === 'w' ? 'b' : 'w'; emit(); } }
export function closeGame(): void {
  token++;
  if (flagTimer) { clearTimeout(flagTimer); flagTimer = null; }
  emit({ game: null, thinking: false, error: null, paused: false });
}
export function retry(): void { emit({ error: null }); engineTurn(); }

/** Se for a vez do computador, pede o lance ao Stockfish. Com relógio, ele economiza o tempo dele. */
function engineTurn(): void {
  const g = state.game;
  if (!g || g.s.status() || g.s.turn === g.user || state.thinking || state.paused) return;
  const my = ++token;
  emit({ thinking: true });
  const c = g.clock;
  const movetimeMs = c
    ? computerThinkMs({ remainingMs: c.remaining(c.turn), incrementMs: c.control.incrementMs, levelMs: g.level.movetimeMs })
    : g.level.movetimeMs;
  const engine = getEngine();
  engine.start()
    .then(() => engine.search({ startFen: g.s.startFen, moves: g.s.ucis() }, {
      skill: g.level.skill, movetimeMs, depth: g.level.depth || undefined, isCancelled: () => my !== token
    }))
    .then((r) => {
      if (my !== token || state.game !== g) return;
      if (c && c.check()) { checkFlag(); return; }             // o computador zerou antes de responder
      if (r.bestmove && g.s.makeUci(r.bestmove)) {
        if (!clockMove(g)) return;
        sound(g);
      }
      stopIfOver(g);
      void persist();
      emit({ thinking: false });
    })
    .catch((e: Error) => {
      if (my !== token || e instanceof SearchCancelledError) return;
      emit({ thinking: false, error: 'O computador não respondeu: ' + e.message + '.' });
    });
}
