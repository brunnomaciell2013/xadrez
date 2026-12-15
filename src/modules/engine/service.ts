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
  /** Etapa 3F: se devolver true quando chegar a vez deste pedido na fila, ele é descartado sem ir ao motor. */
  isCancelled?: () => boolean;
}
export interface SearchLine { move: string; score: Score; pv: string[]; depth: number }
export interface SearchResult { bestmove: string | null; lines: SearchLine[]; depth: number; ms: number }

type WorkerLike = Pick<Worker, 'postMessage' | 'terminate'> & { onmessage: ((e: MessageEvent) => void) | null; onerror: ((e: ErrorEvent) => void) | null };

/** Pedido de busca descartado porque outro mais novo o substituiu. Não é um erro do motor. */
export class SearchCancelledError extends Error {
  constructor() { super('busca substituída por outra mais nova'); this.name = 'SearchCancelledError'; }
}

export class EngineService {
  readonly limits: Limits;
  name = '';
  /** Quantas vezes o motor precisou ser reiniciado depois de travar (útil para diagnóstico). */
  restarts = 0;
  /** Quantos pedidos foram descartados da fila por terem sido superados (diagnóstico). */
  skipped = 0;
  private w: WorkerLike | null = null;
  private crashed = false;
  private starting: Promise<string> | null = null;
  private listeners = new Set<(line: string) => void>();
  private failCurrent: ((e: Error) => void) | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private multipv = 1;
  private makeWorker: () => WorkerLike;

  constructor(makeWorker: () => WorkerLike, limits?: Limits) {
    this.makeWorker = makeWorker;
    this.limits = limits ?? limitsFor(detectDevice());
  }

  /**
   * Cria o motor e espera ele responder "pronto". Rejeita se não responder em `timeoutMs`.
   * Etapa 2A: várias chamadas ao mesmo tempo compartilham UMA inicialização (antes criavam
   * vários motores); se falhar, a próxima chamada tenta de novo.
   */
  start(timeoutMs = 20000): Promise<string> {
    if (this.starting) return this.starting;          // já está iniciando: espera a mesma inicialização
    if (this.w && !this.crashed) return Promise.resolve(this.name);
    const p = this.boot(timeoutMs);
    this.starting = p;
    p.then(() => { this.starting = null; }, () => { this.starting = null; });
    return p;
  }

  private async boot(timeoutMs: number): Promise<string> {
    if (this.w) { try { this.w.terminate(); } catch { /* já parado */ } }
    this.multipv = 1;
    this.crashed = false;
    const w = this.makeWorker();
    this.w = w;
    w.onmessage = (e) => { const line = String(e.data); this.listeners.forEach((f) => f(line)); };
    // vigia permanente: se o motor quebrar a qualquer momento, a espera atual falha na hora
    w.onerror = (e) => {
      if (this.w !== w) return;
      this.crashed = true;
      this.failCurrent?.(new Error('o motor parou de funcionar: ' + (e?.message || 'erro desconhecido')));
    };
    try {
      await this.until((l) => { if (l.startsWith('id name ')) this.name = l.slice(8); return l === 'uciok'; }, () => this.send('uci'), timeoutMs);
      this.send(`setoption name Hash value ${this.limits.hashMB}`);
      await this.until((l) => l === 'readyok', () => this.send('isready'), timeoutMs);
    } catch (e) {
      this.crashed = true;
      throw e;
    }
    return this.name;
  }

  stop(): void { this.send('stop'); }
  quit(): void { try { this.w?.terminate(); } catch { /* já parado */ } this.w = null; this.crashed = false; }
  /** Pronto = existe motor e ele não travou. */
  get ready(): boolean { return !!this.w && !this.crashed; }

  /** Busca na posição. Pedidos são atendidos em ordem, um por vez. */
  search(pos: Position, opt: SearchOptions = {}): Promise<SearchResult> {
    const run = () => this.runSearch(pos, opt);
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  private async runSearch(pos: Position, opt: SearchOptions): Promise<SearchResult> {
    // pedido superado enquanto esperava na fila: não ocupa o motor (antes rodava a busca inteira)
    if (opt.isCancelled?.()) { this.skipped++; throw new SearchCancelledError(); }
    if (!this.w) throw new Error('motor não iniciado');
    if (this.crashed) this.restarts++;          // travou antes: reinicia sozinho
    await this.start();
    const mpv = opt.multipv ?? 1;
    this.send(`setoption name Skill Level value ${opt.skill ?? 20}`);
    if (mpv !== this.multipv) { this.send(`setoption name MultiPV value ${mpv}`); this.multipv = mpv; }
    this.send(`position fen ${pos.startFen}${pos.moves.length ? ' moves ' + pos.moves.join(' ') : ''}`);
    const movetime = opt.movetimeMs ?? 1000;
    let go = `go movetime ${movetime}`;
    if (opt.depth) go += ` depth ${opt.depth}`;
    if (opt.searchmoves?.length) go += ` searchmoves ${opt.searchmoves.join(' ')}`;
    // linhas guardadas POR PROFUNDIDADE: se o tempo acabar no meio de uma rodada, não misturamos
    // linhas de rodadas diferentes (isso podia repetir o mesmo lance em duas linhas)
    const byDepth = new Map<number, Map<number, InfoLine>>();
    const t0 = performance.now();
    let bm: string | null = null;
    try {
      await this.until((l) => {
        const info = parseInfo(l);
        if (info) {
          let m = byDepth.get(info.depth);
          if (!m) { m = new Map(); byDepth.set(info.depth, m); }
          m.set(info.multipv, info);
          opt.onInfo?.(info);
          return false;
        }
        const b = parseBestmove(l);
        if (b) { bm = b.bestmove; return true; }
        return false;
      }, () => this.send(go), movetime + 15000);
    } catch (e) {
      this.crashed = true;   // não respondeu ou quebrou: o próximo pedido reinicia o motor
      throw e;
    }
    const lines = pickLines(byDepth, mpv).map((i) => ({ move: i.pv[0], score: i.score, pv: i.pv, depth: i.depth }));
    return { bestmove: bm ?? lines[0]?.move ?? null, lines, depth: lines[0]?.depth ?? 0, ms: Math.round(performance.now() - t0) };
  }

  private send(cmd: string) { this.w?.postMessage(cmd); }

  private until(done: (line: string) => boolean, kick: () => void, timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const finish = (err?: Error) => {
        clearTimeout(timer);
        this.listeners.delete(f);
        if (this.failCurrent === onFail) this.failCurrent = null;
        if (err) reject(err); else resolve();
      };
      const onFail = (e: Error) => finish(e);
      const timer = setTimeout(() => finish(new Error('o motor não respondeu a tempo')), timeoutMs);
      const f = (line: string) => { if (done(line)) finish(); };
      this.listeners.add(f);
      this.failCurrent = onFail;
      try { kick(); } catch (e) { finish(new Error('falha ao falar com o motor: ' + (e as Error).message)); }
    });
  }
}

/**
 * Escolhe as linhas finais: a rodada (profundidade) mais funda que tem TODAS as linhas pedidas.
 * Se nenhuma estiver completa, usa a mais funda e completa com linhas de rodadas anteriores,
 * sem repetir lance.
 */
export function pickLines(byDepth: Map<number, Map<number, InfoLine>>, multipv: number): InfoLine[] {
  const depths = [...byDepth.keys()].sort((a, b) => b - a);
  const sorted = (m: Map<number, InfoLine>) => [...m.values()].filter((i) => i.pv.length).sort((a, b) => a.multipv - b.multipv);
  for (const d of depths) {
    const ls = sorted(byDepth.get(d)!);
    if (ls.length >= multipv && new Set(ls.map((l) => l.pv[0])).size === ls.length) return ls.slice(0, multipv);
  }
  const out: InfoLine[] = [];
  for (const d of depths) {
    for (const l of sorted(byDepth.get(d)!)) {
      if (out.length >= multipv) break;
      if (!out.some((o) => o.pv[0] === l.pv[0])) out.push(l);
    }
  }
  return out;
}

/** Motor oficial do app: Stockfish 18 lite (WebAssembly), servido junto com o site. */
export function createStockfish(baseUrl: string): EngineService {
  return new EngineService(() => new Worker(`${baseUrl}engine/stockfish-18-lite-single.js`) as unknown as WorkerLike);
}
