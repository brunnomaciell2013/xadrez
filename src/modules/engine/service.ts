// Serviço do Stockfish: conversa com o motor, que roda num Web Worker (fora da tela, sem travar a interface).
// Pedidos entram numa FILA: o motor faz uma coisa de cada vez (jogar, analisar, comentar).
import { parseInfo, parseBestmove, type InfoLine, type Score } from './uci.ts';
import { limitsFor, detectDevice, type Limits } from './limits.ts';

export interface Position { startFen: string; moves: string[] }   // lances em UCI (e2e4)
export interface SearchOptions {
  movetimeMs?: number;
  depth?: number;
  multipv?: number;
  searchmoves?: string[];
  skill?: number;              // 0–20 (20 = força máxima)
  onInfo?: (l: InfoLine) => void;
}
export interface SearchLine { move: string; score: Score; pv: string[]; depth: number }
export interface SearchResult { bestmove: string | null; lines: SearchLine[]; depth: number; ms: number }

type WorkerLike = Pick<Worker, 'postMessage' | 'terminate'> & { onmessage: ((e: MessageEvent) => void) | null; onerror: ((e: ErrorEvent) => void) | null };

export class EngineService {
  readonly limits: Limits;
  name = '';
  private w: WorkerLike | null = null;
  private listeners = new Set<(line: string) => void>();
  private queue: Promise<unknown> = Promise.resolve();
  private multipv = 1;

  private makeWorker: () => WorkerLike;

  constructor(makeWorker: () => WorkerLike, limits?: Limits) {
    this.makeWorker = makeWorker;
    this.limits = limits ?? limitsFor(detectDevice());
  }

  /** Cria o motor e espera ele responder "pronto". Rejeita se não responder em `timeoutMs`. */
  async start(timeoutMs = 20000): Promise<string> {
    const w = this.makeWorker();
    this.w = w;
    w.onmessage = (e) => { const line = String(e.data); this.listeners.forEach((f) => f(line)); };
    await this.until((l) => { if (l.startsWith('id name ')) this.name = l.slice(8); return l === 'uciok'; }, () => this.send('uci'), timeoutMs, w);
    this.send(`setoption name Hash value ${this.limits.hashMB}`);
    await this.until((l) => l === 'readyok', () => this.send('isready'), timeoutMs, w);
    return this.name;
  }

  stop(): void { this.send('stop'); }
  quit(): void { this.w?.terminate(); this.w = null; }
  get ready(): boolean { return !!this.w; }

  /** Busca na posição. Pedidos são atendidos em ordem, um por vez. */
  search(pos: Position, opt: SearchOptions = {}): Promise<SearchResult> {
    const run = () => this.runSearch(pos, opt);
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  private async runSearch(pos: Position, opt: SearchOptions): Promise<SearchResult> {
    if (!this.w) throw new Error('motor não iniciado');
    const mpv = opt.multipv ?? 1;
    this.send(`setoption name Skill Level value ${opt.skill ?? 20}`);
    if (mpv !== this.multipv) { this.send(`setoption name MultiPV value ${mpv}`); this.multipv = mpv; }
    this.send(`position fen ${pos.startFen}${pos.moves.length ? ' moves ' + pos.moves.join(' ') : ''}`);
    const movetime = opt.movetimeMs ?? 1000;
    let go = `go movetime ${movetime}`;
    if (opt.depth) go += ` depth ${opt.depth}`;
    if (opt.searchmoves?.length) go += ` searchmoves ${opt.searchmoves.join(' ')}`;
    const best = new Map<number, InfoLine>();
    const t0 = performance.now();
    let bm: string | null = null;
    await this.until((l) => {
      const info = parseInfo(l);
      if (info) { best.set(info.multipv, info); opt.onInfo?.(info); return false; }
      const b = parseBestmove(l);
      if (b) { bm = b.bestmove; return true; }
      return false;
    }, () => this.send(go), movetime + 15000);
    const lines = [...best.values()].sort((a, b) => a.multipv - b.multipv)
      .map((i) => ({ move: i.pv[0], score: i.score, pv: i.pv, depth: i.depth }));
    return { bestmove: bm ?? lines[0]?.move ?? null, lines, depth: lines[0]?.depth ?? 0, ms: Math.round(performance.now() - t0) };
  }

  private send(cmd: string) { this.w?.postMessage(cmd); }

  private until(done: (line: string) => boolean, kick: () => void, timeoutMs: number, w = this.w): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.listeners.delete(f); reject(new Error('o motor não respondeu a tempo')); }, timeoutMs);
      const f = (line: string) => { if (done(line)) { clearTimeout(timer); this.listeners.delete(f); resolve(); } };
      this.listeners.add(f);
      if (w) w.onerror = (e) => { clearTimeout(timer); this.listeners.delete(f); reject(new Error('falha ao carregar o motor: ' + (e.message || 'erro desconhecido'))); };
      kick();
    });
  }
}

/** Motor oficial do app: Stockfish 18 lite (WebAssembly), servido junto com o site. */
export function createStockfish(baseUrl: string): EngineService {
  return new EngineService(() => new Worker(`${baseUrl}engine/stockfish-18-lite-single.js`) as unknown as WorkerLike);
}
