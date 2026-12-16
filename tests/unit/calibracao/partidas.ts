// Fase 5, etapa 5A — LABORATÓRIO DE MEDIÇÃO dos níveis do computador (não faz parte do app).
// Põe dois níveis para jogar entre si com o Stockfish 18 de verdade (rodando no Node) e um
// terceiro Stockfish, o "árbitro", avalia cada posição para medir a qualidade dos lances.
// Reaproveita o mesmo EngineService, GameSession e LEVELS do app: o nível joga aqui exatamente
// como joga na tela Jogar sem relógio (Skill Level, profundidade e tempo do nível).
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { EngineService } from '../../../src/modules/engine/service.ts';
import { limitsFor } from '../../../src/modules/engine/limits.ts';
import type { Score } from '../../../src/modules/engine/uci.ts';
import { GameSession, type Level } from '../../../src/modules/game/index.ts';

const ENGINE = fileURLToPath(new URL('../../../public/engine/stockfish-18-lite-single.js', import.meta.url));

/** Adaptador: um processo do Node se passa por Web Worker para o EngineService (igual ao engine-real.test.ts). */
function nodeWorker() {
  const cp = spawn(process.execPath, [ENGINE], { stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '';
  const w = {
    onmessage: null as ((e: MessageEvent) => void) | null,
    onerror: null as ((e: ErrorEvent) => void) | null,
    postMessage(cmd: string) { cp.stdin.write(cmd + '\n'); },
    terminate() { try { cp.stdin.end(); } catch { /* */ } cp.kill(); }
  };
  cp.stdout.setEncoding('utf8');
  cp.stdout.on('data', (d: string) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) w.onmessage?.({ data: line } as MessageEvent); }
  });
  cp.on('error', (e) => w.onerror?.({ message: e.message } as ErrorEvent));
  return w;
}

/** Motor com os limites de um iPhone (aparelho "médio": 32 MB de memória para o Stockfish). */
export function newEngine(): EngineService {
  return new EngineService(() => nodeWorker() as never, limitsFor({ cores: 6, memoryGB: 4, mobile: true }));
}

// ---------- medidas (funções puras, testadas em fase5a.test.ts) ----------

/** Chance de vitória entre -1 e +1 a partir da nota (mesma fórmula do Lichess). Mate = ±1. */
export function winChance(s: Score): number {
  if (s.mate !== undefined) return s.mate > 0 ? 1 : -1;
  const cp = Math.max(-1000, Math.min(1000, s.cp ?? 0));
  return 2 / (1 + Math.exp(-0.00368208 * cp)) - 1;
}
/** Nota em centipeões limitada a ±1000 (mate = ±1000), para a perda média por lance. */
export function clipCp(s: Score): number {
  if (s.mate !== undefined) return s.mate > 0 ? 1000 : -1000;
  return Math.max(-1000, Math.min(1000, s.cp ?? 0));
}
/** Inverte o ponto de vista da nota (o Stockfish sempre dá a nota de quem vai jogar). */
export function flip(s: Score): Score { return s.mate !== undefined ? { mate: -s.mate } : { cp: -(s.cp ?? 0) }; }

/** Tipo de lance pela queda na chance de vitória (critério do Lichess: 0,1 / 0,2 / 0,3). */
export type Quality = 'ok' | 'imprecisao' | 'erro' | 'capivarada';
export function quality(drop: number): Quality {
  if (drop >= 0.3) return 'capivarada';
  if (drop >= 0.2) return 'erro';
  if (drop >= 0.1) return 'imprecisao';
  return 'ok';
}

/** Placar e diferença de rating estimada (fórmula Elo), com intervalo de 95%. */
export function scoreStats(wins: number, draws: number, losses: number) {
  const n = wins + draws + losses;
  const p = n ? (wins + draws / 2) / n : 0.5;
  const varr = n ? (wins * (1 - p) ** 2 + draws * (0.5 - p) ** 2 + losses * (0 - p) ** 2) / n : 0;
  const se = n ? Math.sqrt(varr / n) : 0;
  const elo = (x: number) => { const c = Math.min(0.999, Math.max(0.001, x)); return -400 * Math.log10(1 / c - 1); };
  return { n, score: p, elo: elo(p), eloLow: elo(p - 1.96 * se), eloHigh: elo(p + 1.96 * se) };
}

// ---------- partida entre dois níveis ----------

export interface MoveStat { level: string; loss: number; drop: number; q: Quality; ms: number }
export interface GameResult {
  white: string; black: string; opening: string;
  result: '1-0' | '0-1' | '1/2-1/2'; reason: string; plies: number; moves: MoveStat[];
}

export const OPENINGS: { name: string; moves: string[] }[] = [
  { name: 'Italiana', moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'] },
  { name: 'Siciliana', moves: ['e2e4', 'c7c5', 'g1f3', 'd7d6'] },
  { name: 'Francesa', moves: ['e2e4', 'e7e6', 'd2d4', 'd7d5'] },
  { name: 'Caro-Kann', moves: ['e2e4', 'c7c6', 'd2d4', 'd7d5'] },
  { name: 'Gambito da Dama', moves: ['d2d4', 'd7d5', 'c2c4', 'e7e6'] },
  { name: 'Índia do Rei', moves: ['d2d4', 'g8f6', 'c2c4', 'g7g6'] },
  { name: 'Inglesa', moves: ['c2c4', 'e7e5', 'b1c3', 'g8f6'] },
  { name: 'Escandinava', moves: ['e2e4', 'd7d5', 'e4d5', 'd8d5'] },
  { name: 'Londres', moves: ['d2d4', 'd7d5', 'c1f4', 'g8f6'] },
  { name: 'Espanhola', moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5'] }
];

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const REF = { depth: 12, movetimeMs: 700 };      // árbitro: Stockfish a força total, até profundidade 12
const ADJ_CP = 1500, ADJ_PLIES = 10, MAX_PLIES = 300;

/**
 * Joga uma partida: `white` contra `black`, começando pela abertura dada.
 * Fim: regras normais (mate, afogamento, repetição, 50 lances, material) ou decisão do árbitro
 * quando a vantagem passa de 15 peões (ou há mate) por 10 meios-lances seguidos.
 */
export async function playGame(white: Level, black: Level, opening: { name: string; moves: string[] }, eng: { w: EngineService; b: EngineService; ref: EngineService }): Promise<GameResult> {
  const s = new GameSession(START, opening.moves);
  const evalPos = async () => (await eng.ref.search({ startFen: START, moves: s.ucis() }, { ...REF, skill: 20 })).lines[0]?.score ?? { cp: 0 };
  let before = await evalPos();            // nota para quem vai jogar
  const moves: MoveStat[] = [];
  let streak = 0, streakSide = 0;
  while (!s.status() && s.plies.length < MAX_PLIES) {
    const lv = s.turn === 'w' ? white : black;
    const e = s.turn === 'w' ? eng.w : eng.b;
    const t0 = performance.now();
    const r = await e.search({ startFen: START, moves: s.ucis() }, { skill: lv.skill, movetimeMs: lv.movetimeMs, depth: lv.depth || undefined });
    const ms = Math.round(performance.now() - t0);
    if (!r.bestmove || !s.makeUci(r.bestmove)) throw new Error(`lance inválido do nível ${lv.id}: ${r.bestmove}`);
    if (s.status()) {
      const st = s.status()!;
      const after: Score = st.reason === 'checkmate' ? { mate: 1 } : { cp: 0 };   // ponto de vista de quem jogou
      const drop = Math.max(0, winChance(before) - winChance(after));
      moves.push({ level: lv.id, loss: Math.max(0, clipCp(before) - clipCp(after)), drop, q: quality(drop), ms });
      break;
    }
    const next = await evalPos();          // nota para o adversário
    const after = flip(next);              // nota para quem acabou de jogar
    const drop = Math.max(0, winChance(before) - winChance(after));
    moves.push({ level: lv.id, loss: Math.max(0, clipCp(before) - clipCp(after)), drop, q: quality(drop), ms });
    before = next;
    // decisão do árbitro: vantagem enorme e estável
    const whitePov = s.turn === 'w' ? clipCp(next) : -clipCp(next);
    const big = next.mate !== undefined || Math.abs(next.cp ?? 0) >= ADJ_CP;
    const side = Math.sign(whitePov);
    if (big && side === streakSide) streak++; else { streak = big ? 1 : 0; streakSide = big ? side : 0; }
    if (streak >= ADJ_PLIES) return { white: white.id, black: black.id, opening: opening.name, result: side > 0 ? '1-0' : '0-1', reason: 'arbitro', plies: s.plies.length, moves };
  }
  const st = s.status();
  return { white: white.id, black: black.id, opening: opening.name, result: (st?.result as GameResult['result']) ?? '1/2-1/2', reason: st?.reason ?? 'limite', plies: s.plies.length, moves };
}
