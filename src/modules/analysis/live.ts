// Análise AO VIVO de uma posição com o Stockfish 18: as melhores linhas (MultiPV), atualizadas a cada
// profundidade. Só uma análise por vez: pedir outra posição cancela a anterior.
import { pickLines, SearchCancelledError, type EngineService } from '../engine/service.ts';
import type { InfoLine, Score } from '../engine/uci.ts';
import { toWhite, sideToMove } from '../engine/score.ts';
import { sanLine } from '../game/session.ts';
import { graphValue } from './evaluation.ts';
import { newGame } from '../rules/index.ts';

export interface LiveLine { rank: number; move: string; san: string; pvSan: string[]; pv: string[]; score: Score; depth: number }
export interface LiveState { fen: string; lines: LiveLine[]; depth: number; done: boolean; error?: string }

export class LiveAnalysis {
  private engine: EngineService;
  private token = 0;
  constructor(engine: EngineService) { this.engine = engine; }

  /** Analisa `fen`; `onUpdate` recebe as linhas a cada profundidade nova. */
  analyze(fen: string, onUpdate: (s: LiveState) => void, opt: { multipv?: number; movetimeMs?: number; depth?: number } = {}): void {
    const my = ++this.token;
    const multipv = opt.multipv ?? 3;
    this.engine.stop();   // encerra a busca anterior (se houver); a fila do motor garante a ordem
    const byDepth = new Map<number, Map<number, InfoLine>>();
    const side = sideToMove(fen);
    const build = (infos: InfoLine[]): LiveLine[] => infos.map((i, k) => {
      const san = sanLine(fen, i.pv, 10);
      return { rank: k + 1, move: i.pv[0], san: san[0] ?? i.pv[0], pvSan: san, pv: i.pv, score: toWhite(i.score, side), depth: i.depth };
    });
    let lastDepth = 0;
    this.engine.search({ startFen: fen, moves: [] }, {
      multipv, movetimeMs: opt.movetimeMs ?? 1500, depth: opt.depth,
      isCancelled: () => my !== this.token,
      onInfo: (info) => {
        if (my !== this.token) return;
        let m = byDepth.get(info.depth);
        if (!m) { m = new Map(); byDepth.set(info.depth, m); }
        m.set(info.multipv, info);
        // mostra só rodadas completas, para as linhas nunca se misturarem
        if (m.size >= multipv && info.depth > lastDepth) {
          lastDepth = info.depth;
          onUpdate({ fen, lines: build(pickLines(byDepth, multipv)), depth: info.depth, done: false });
        }
      }
    }).then((r) => {
      if (my !== this.token) return;
      const lines = build(pickLines(byDepth, multipv));
      onUpdate({ fen, lines, depth: r.depth, done: true });
    }, (e: Error) => { if (my === this.token && !(e instanceof SearchCancelledError)) onUpdate({ fen, lines: [], depth: 0, done: true, error: e.message }); });
  }

  /** Para a análise (ao sair da tela). */
  stop(): void { this.token++; this.engine.stop(); }
}

/**
 * Avalia todas as posições de uma partida (para o gráfico), uma de cada vez, com pouco tempo cada.
 * Devolve os valores aos poucos por `onProgress`. Pode ser cancelada.
 */
export async function evaluateGame(engine: EngineService, fens: string[], onProgress: (values: (number | null)[]) => void, opt: { movetimeMs?: number; cancelled?: () => boolean } = {}): Promise<(number | null)[]> {
  const values: (number | null)[] = fens.map(() => null);
  for (let i = 0; i < fens.length; i++) {
    if (opt.cancelled?.()) break;
    const fen = fens[i];
    // fim de jogo: as REGRAS dizem se é mate ou empate (afogamento, material insuficiente…).
    // Antes, "sem lance" era sempre tratado como mate, e o afogamento aparecia como vitória.
    const end = finalScore(fen);
    if (end) { values[i] = graphValue(end); onProgress([...values]); continue; }
    let r;
    try { r = await engine.search({ startFen: fen, moves: [] }, { movetimeMs: opt.movetimeMs ?? 150, multipv: 1, isCancelled: opt.cancelled }); }
    catch (e) { if (e instanceof SearchCancelledError) break; throw e; }
    const s = r.lines[0]?.score ?? { cp: 0 };
    values[i] = graphValue(toWhite(s, sideToMove(fen)));
    onProgress([...values]);
  }
  return values;
}

/**
 * Nota de uma posição em que o jogo já acabou, do ponto de vista das brancas; `null` se o jogo continua.
 * Mate = ±mate; afogamento e outros empates pelas regras = 0.
 */
export function finalScore(fen: string): Score | null {
  let st;
  try { st = newGame(fen).status(); } catch { return null; }
  if (!st) return null;
  if (st.reason === 'checkmate') return st.result === '1-0' ? { mate: 1 } : { mate: -1 };
  return { cp: 0 };
}
