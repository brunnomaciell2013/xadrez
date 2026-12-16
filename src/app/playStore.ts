// Partida em andamento do "Jogar", guardada FORA da tela (etapa 3F).
// Antes, ao tocar em outra tela, a partida sumia; agora ela continua aqui e a tela só a mostra.
// O computador também continua pensando enquanto o usuário olha outra tela.
// Etapa 4C: relógio (opcional), perda por tempo, pausa e desfazer só sem relógio, sons.
// Etapa 4D: a partida é gravada a cada mudança e volta sozinha ao reabrir o app (ou atualizar a página).
import { getEngine, storage } from './services.ts';
import { GameSession, levelById, computerAcceptsDraw, captureActive, restoreActive, closedLabel, pickNewest, type Level, type ActiveGameState, type StoredCopy } from '../modules/game/index.ts';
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
  /** número da última gravação desta partida (etapa 4D) */
  rev: number;
}
export interface PlayState {
  game: ActiveGame | null; thinking: boolean; error: string | null; version: number; drawNote?: string | null; paused?: boolean;
  /** procurando a partida guardada ao abrir o app (etapa 4D) */
  restoring?: boolean;
  /** aviso sobre a retomada ("Partida retomada…", "o tempo acabou enquanto o app estava fechado"…) */
  resumeNote?: string | null;
}

/** Grava a partida salva (se houver lances) e a partida em andamento. 'stale' = outra aba gravou algo mais novo. */
type Saver = (g: GameRecord | null, quiet?: boolean, active?: ActiveGameState) => Promise<boolean | 'stale'>;

let state: PlayState = { game: null, thinking: false, error: null, version: 0, restoring: true };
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

/**
 * A partida salva (histórico) a partir da partida em andamento. Etapa 4E: cada lance leva também o tempo
 * que sobrou no relógio depois dele (`clk`, em ms), para o PGN exportado ter o [%clk].
 */
function buildRecord(g: ActiveGame): GameRecord | null {
  if (!g.s.plies.length) return null;
  const rec: GameRecord = { ...g.s.toRecord(g.id, g.user, g.level.id, g.date), timeControl: g.clock?.control.id ?? null };
  const after = g.clock?.history.after;
  if (after) rec.moves = rec.moves.map((m, i) => (typeof after[i] === 'number' ? { ...m, clk: after[i] } : m));
  return rec;
}
/** A partida da tela Jogar como registro (para exportar em PGN), ou null se ainda não tem lances. */
export function currentGameRecord(): GameRecord | null { const g = state.game; return g ? buildRecord(g) : null; }

/**
 * Grava a partida: o retrato da partida em andamento (sempre) e a partida salva (se já tem lances),
 * juntos. O número da gravação (rev) cresce na hora, então as gravações nunca ficam fora de ordem.
 */
export function persist(): Promise<unknown> {
  const g = state.game;
  if (!g || !saver) return Promise.resolve();
  const rec = buildRecord(g);
  const active = captureActive({ s: g.s, id: g.id, date: g.date, user: g.user, level: g.level.id, bottom: g.bottom, paused: !!state.paused, lowWarned: !!g.lowWarned, clock: g.clock, rev: ++g.rev });
  quickSave({ state: active });                    // cópia instantânea: vale mesmo se o app fechar antes do banco terminar
  return saver(rec, true, active).then((r) => {
    if (r === 'stale') { if (state.game === g) void syncFromStorage('A partida foi atualizada em outra aba ou janela; mostrando a versão mais recente.'); }
    else if (r) announce({ id: g.id, rev: active.rev });
    return r;
  });
}

export function startGame(color: 'w' | 'b' | 'sorteio', levelId: string, control: TimeControl | null = null): void {
  const user: 'w' | 'b' = color === 'sorteio' ? (Math.random() < 0.5 ? 'w' : 'b') : color;
  token++;
  if (flagTimer) { clearTimeout(flagTimer); flagTimer = null; }
  const s = new GameSession();
  const clock = control ? new ChessClock(control, s.turn) : null;
  const now = Date.now();
  // identificação nova a cada partida: os dados da anterior nunca se misturam com os desta
  const id = 'jogo-' + now + '-' + Math.random().toString(36).slice(2, 6);
  emit({ drawNote: null, resumeNote: null, paused: false, restoring: false, game: { s, user, level: levelById(levelId), id, date: now, bottom: user, clock, rev: 0 }, thinking: false, error: null });
  void persist();
  engineTurn();
}

// ---------- retomada (etapa 4D) ----------

let restoring: Promise<void> | null = null;

// Cópia instantânea no localStorage (gravação síncrona, termina antes de o app poder fechar). O banco continua
// sendo o guardado principal; esta cópia só é usada se for mais nova que a do banco (ver pickNewest).
const QUICK_KEY = 'xadrez-partida-em-andamento';
function quickSave(v: { state: ActiveGameState } | { cleared: string }): void {
  try { localStorage.setItem(QUICK_KEY, JSON.stringify(v)); } catch { /* sem espaço ou bloqueado: fica só o banco */ }
}
function quickRead(): StoredCopy {
  try {
    const t = localStorage.getItem(QUICK_KEY);
    if (!t) return { state: null, clearedId: null };
    const o = JSON.parse(t) as { state?: unknown; cleared?: unknown };
    if (o && typeof o === 'object' && typeof o.cleared === 'string') return { state: null, clearedId: o.cleared };
    return { state: o && typeof o === 'object' && 'state' in o ? o.state ?? null : null, clearedId: null };
  } catch { return { state: null, clearedId: null }; }       // cópia danificada: ignora (o banco decide)
}
/** As duas cópias, já decidido qual é a mais nova. */
async function readSaved(): Promise<{ state: unknown | null; clearedId: string | null; from: 'db' | 'quick' | null }> {
  const db = await storage.getActiveSlot();
  const pick = pickNewest(db, quickRead());
  if (pick.clearDb) {
    const id = (db.state as { id: string }).id;
    void storage.clearActiveGame(id).catch(() => undefined);
    return { state: null, clearedId: id, from: null };
  }
  return { state: pick.state, clearedId: pick.from === 'db' ? null : db.clearedId, from: pick.from };
}
/** partidas encerradas nesta aba com "Nova partida": nunca voltam, mesmo que a gravação do encerramento ainda esteja a caminho */
const closedIds = new Set<string>();

/** Monta a partida a partir do retrato guardado e retoma o relógio e o computador. Devolve se retomou e se já gravou. */
function adopt(raw: unknown, note: (closedMs: number, timedOut: boolean, hasClock: boolean, over: boolean) => string | null): { ok: boolean; saved: boolean } {
  if (raw && typeof raw === 'object' && closedIds.has((raw as { id?: string }).id ?? '')) return { ok: false, saved: false };
  const r = restoreActive(raw);
  if (!r.ok) {
    const id = (raw && typeof raw === 'object' && typeof (raw as { id?: unknown }).id === 'string') ? (raw as { id: string }).id : '?';
    void storage.clearActiveGame(id).catch(() => undefined);
    quickSave({ cleared: id });                                  // descarta também a cópia instantânea
    emit({ resumeNote: r.error + ' Ela não pôde ser retomada; comece uma partida nova. Os lances que já estavam salvos continuam guardados.' });
    return { ok: false, saved: false };
  }
  token++;
  if (flagTimer) { clearTimeout(flagTimer); flagTimer = null; }
  const a = r.state;
  const game: ActiveGame = { s: r.s, user: a.user, level: levelById(a.level), id: a.id, date: a.date, bottom: a.bottom, clock: r.clock, lowWarned: a.lowWarned, rev: a.rev };
  emit({ game, thinking: false, error: null, drawNote: null, paused: a.paused, resumeNote: note(r.closedMs, r.timedOutWhileClosed, !!r.clock, !!r.s.status()) });
  if (r.timedOutWhileClosed) { play('end'); void persist(); }      // grava o resultado (derrota ou vitória por tempo)
  else if (!r.s.status()) { scheduleFlag(); engineTurn(); }
  return { ok: true, saved: r.timedOutWhileClosed };
}

/**
 * Ao abrir o app: procura a partida que estava em andamento e a retoma. Chamado uma vez (pedidos
 * repetidos, como os do modo estrito do React, recebem o mesmo trabalho). Nunca trava o app.
 */
export function restoreActiveGame(): Promise<void> {
  if (!restoring) restoring = (async () => {
    try {
      const { state: raw, from } = await readSaved();
      if (raw === null || state.game) return;                    // nada guardado, ou o usuário já começou outra
      const res = adopt(raw, (closedMs, timedOut, hasClock, over) => {
        if (timedOut) return `O tempo acabou enquanto o app estava fechado (${closedLabel(closedMs)}).`;
        if (over) return null;
        return hasClock ? `Partida retomada. O relógio continuou correndo enquanto o app estava fechado (${closedLabel(closedMs)}).` : 'Partida retomada de onde parou.';
      });
      // veio da cópia instantânea (o app fechou antes de o banco terminar): completa a gravação no banco agora
      if (res.ok && !res.saved && from === 'quick') void persist();
    } catch { /* sem banco (modo privado etc.): segue sem retomar */ }
    finally { emit({ restoring: false }); }
  })();
  return restoring;
}

/** Outra aba ou janela gravou algo mais novo: adota a versão guardada (sem gravar por cima dela). */
async function syncFromStorage(note: string | null = null): Promise<void> {
  let raw: unknown, clearedId: string | null;
  try { ({ state: raw, clearedId } = await readSaved()); } catch { return; }
  const g = state.game;
  if (raw === null) {
    // só sai da partida se ELA foi encerrada em outra aba ("Nova partida"); gaveta vazia não apaga nada
    if (g && clearedId === g.id) { token++; if (flagTimer) { clearTimeout(flagTimer); flagTimer = null; } emit({ game: null, thinking: false, paused: false, resumeNote: 'A partida foi encerrada em outra aba ou janela.' }); }
    return;
  }
  const o = raw as { id?: unknown; rev?: unknown; date?: unknown };
  if (g && o.id === g.id && typeof o.rev === 'number' && o.rev <= g.rev) return;          // já é a versão mais nova
  if (g && o.id !== g.id && typeof o.date === 'number' && o.date < g.date) return;         // a guardada é mais velha
  adopt(raw, () => note);
}

// avisa as outras abas/janelas do app que a partida mudou (BroadcastChannel é do próprio navegador, sem internet)
const channel: BroadcastChannel | null = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('xadrez-partida') : null;
function announce(m: { id: string; rev: number } | { cleared: string }): void { try { channel?.postMessage(m); } catch { /* sem canal */ } }
channel?.addEventListener('message', () => { void syncFromStorage(); });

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
    if (left <= low) { g.lowWarned = true; play('low'); void persist(); }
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

// app voltou do segundo plano: o relógio pode ter zerado enquanto o celular estava bloqueado,
// e outra aba/janela pode ter mudado a partida (etapa 4D)
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  checkFlag();
  if (!state.restoring) void syncFromStorage();
});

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
  emit({ drawNote: null, resumeNote: null });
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
  void persist();
}
export function resume(): void {
  if (!state.paused) return;
  emit({ paused: false });
  void persist();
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

export function flip(): void { const g = state.game; if (g) { g.bottom = g.bottom === 'w' ? 'b' : 'w'; emit(); void persist(); } }
/** "Nova partida": tira a partida da tela e apaga a partida em andamento guardada (a partida salva continua no histórico). */
export function closeGame(): void {
  token++;
  if (flagTimer) { clearTimeout(flagTimer); flagTimer = null; }
  const g = state.game;
  emit({ game: null, thinking: false, error: null, paused: false, resumeNote: null, restoring: false });
  if (g) { closedIds.add(g.id); quickSave({ cleared: g.id }); }
  if (g) void storage.clearActiveGame(g.id).then(() => announce({ cleared: g.id })).catch(() => undefined);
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
