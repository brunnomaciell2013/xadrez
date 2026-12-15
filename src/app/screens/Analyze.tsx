// Tela ANALISAR (primeira versão, Fase 3): tabuleiro com o Stockfish 18 ao vivo — barra de avaliação,
// as 3 melhores linhas com setas, lista de lances, gráfico da partida, FEN e PGN.
// Classificação dos lances, precisão e explicações didáticas: Fase 6.
import { useEffect, useMemo, useRef, useState } from 'react';
import { getEngine, storage } from '../services.ts';
import { Board, sqIndex, type Arrow } from '../../modules/board/index.ts';
import { GameSession, REASONS } from '../../modules/game/index.ts';
import { LiveAnalysis, evaluateGame, describe, type LiveState } from '../../modules/analysis/index.ts';
import { EvalBar, LinesPanel, MoveList, EvalGraph, Icon } from '../../modules/ui/index.ts';
import { Rules, START_FEN, newGame, type Move } from '../../modules/rules/index.ts';
import type { Quality } from '../../modules/engine/limits.ts';

interface Line { startFen: string; ucis: string[]; sans: string[]; fens: string[]; title: string }

function buildLine(startFen: string, ucis: string[], title: string): Line {
  const s = new GameSession(startFen, ucis);
  return { startFen, ucis, sans: s.plies.map((p) => p.san), fens: [startFen, ...s.plies.map((p) => p.fen)], title };
}

function validFen(f: string): boolean {
  try { const g = newGame(f); return g.fen().split(' ')[0] === f.trim().split(' ')[0] && g.b.filter((p) => p === 'K').length === 1 && g.b.filter((p) => p === 'k').length === 1; } catch { return false; }
}

const QUALITY_LABEL: Record<Quality, string> = { rapida: 'Rápida', normal: 'Normal', profunda: 'Profunda' };

export function Analyze({ gameId, fen: fenParam }: { gameId: string | null; fen: string | null }) {
  const engine = getEngine();
  const [line, setLine] = useState<Line>(() => buildLine(START_FEN, [], 'Posição inicial'));
  const [ply, setPly] = useState(0);
  const [variation, setVariation] = useState<string[]>([]);
  const [bottom, setBottom] = useState<'w' | 'b'>('w');
  const [live, setLive] = useState<LiveState | null>(null);
  const [quality, setQuality] = useState<Quality>('normal');
  const [graph, setGraph] = useState<(number | null)[]>([]);
  const [graphBusy, setGraphBusy] = useState(false);
  const [input, setInput] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const liveRef = useRef<LiveAnalysis | null>(null);
  const graphCancel = useRef(false);

  // carregar partida salva ou posição do endereço
  useEffect(() => {
    let alive = true;
    if (gameId) {
      storage.getGame(gameId).then((g) => {
        if (!alive) return;
        if (!g) { setMsg('Partida não encontrada neste aparelho.'); return; }
        try {
          const l = buildLine(g.startFen, g.moves.map((m) => m.uci), `Partida de ${new Date(g.date).toLocaleDateString('pt-BR')}`);
          setLine(l); setPly(l.ucis.length); setVariation([]); setGraph([]); setBottom(g.userColor === 'b' ? 'b' : 'w');
        } catch (e) { setMsg('Não foi possível abrir a partida: ' + (e as Error).message); }
      }).catch((e: Error) => setMsg('Erro ao ler a partida: ' + e.message));
    } else if (fenParam && validFen(fenParam)) {
      setLine(buildLine(fenParam, [], 'Posição livre')); setPly(0); setVariation([]); setGraph([]);
    }
    return () => { alive = false; };
  }, [gameId, fenParam]);

  const session = useMemo(() => new GameSession(line.startFen, [...line.ucis.slice(0, ply), ...variation]), [line, ply, variation]);
  const fen = session.fen;
  const status = session.status();

  // análise ao vivo da posição atual
  useEffect(() => {
    if (!liveRef.current) liveRef.current = new LiveAnalysis(engine);
    const la = liveRef.current;
    if (graphBusy) return;
    if (status) { la.stop(); setLive({ fen, lines: [], depth: 0, done: true }); return; }
    setLive({ fen, lines: [], depth: 0, done: false });
    const lim = engine.limits.analysis[quality];
    let cancelled = false;
    engine.start().then(() => { if (!cancelled) la.analyze(fen, setLive, { multipv: 3, movetimeMs: lim.movetimeMs, depth: lim.depthCap }); })
      .catch((e: Error) => setLive({ fen, lines: [], depth: 0, done: true, error: e.message }));
    return () => { cancelled = true; };
  }, [fen, quality, graphBusy]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { liveRef.current?.stop(); graphCancel.current = true; }, []);

  // navegação pelo teclado
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'TEXTAREA' || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'ArrowLeft') { back(); e.preventDefault(); }
      if (e.key === 'ArrowRight') { forward(); e.preventDefault(); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  function back() { if (variation.length) setVariation(variation.slice(0, -1)); else setPly(Math.max(0, ply - 1)); }
  function forward() { if (!variation.length) setPly(Math.min(line.ucis.length, ply + 1)); }
  function goPly(p: number) { setVariation([]); setPly(Math.max(0, Math.min(line.ucis.length, p))); }

  function play(uci: string) {
    if (!variation.length && line.ucis[ply] === uci) { setPly(ply + 1); return; }
    if (!variation.length && ply === line.ucis.length && !gameId) {
      // tabuleiro livre: o lance entra na própria linha
      setLine(buildLine(line.startFen, [...line.ucis, uci], line.title)); setPly(ply + 1); setGraph([]); return;
    }
    setVariation([...variation, uci]);
  }
  function onMove(m: Move) { play(Rules.uci(m)); }

  function load() {
    const t = input.trim();
    if (!t) return;
    if (validFen(t)) { setLine(buildLine(t, [], 'Posição livre')); setPly(0); setVariation([]); setGraph([]); setMsg('Posição carregada.'); setBottom(t.split(' ')[1] === 'b' ? 'b' : 'w'); return; }
    try {
      const p = Rules.parsePgn(t);
      if (!p.moves.length) throw new Error('nenhum lance encontrado');
      const title = p.headers.White && p.headers.Black ? `${p.headers.White} × ${p.headers.Black}` : 'Partida importada';
      const l = buildLine(p.startFen ?? START_FEN, p.moves.map((m) => m.uci), title);
      setLine(l); setPly(0); setVariation([]); setGraph([]); setMsg(`PGN carregado: ${l.ucis.length} lances.`);
    } catch (e) { setMsg('Não reconheci o texto como FEN nem como PGN (' + (e as Error).message + ').'); }
  }

  async function runGraph() {
    if (graphBusy) return;
    liveRef.current?.stop();
    graphCancel.current = false;
    setGraphBusy(true); setGraph(line.fens.map(() => null));
    try { await evaluateGame(engine, line.fens, setGraph, { movetimeMs: engine.limits.tier === 'basico' ? 120 : 200, cancelled: () => graphCancel.current }); }
    catch (e) { setMsg('Falha ao avaliar a partida: ' + (e as Error).message); }
    finally { setGraphBusy(false); }
  }

  const lines = live && live.fen === fen ? live.lines : [];
  const arrows: Arrow[] = lines.map((l, i) => ({ from: sqIndex(l.move.slice(0, 2)), to: sqIndex(l.move.slice(2, 4)), kind: (i === 0 ? 'best' : 'alt') as Arrow['kind'], label: String(i + 1) })).filter((a) => a.from >= 0 && a.to >= 0).reverse();
  const top = lines[0]?.score ?? null;
  const varSans = useMemo(() => { const g = new GameSession(line.startFen, line.ucis.slice(0, ply)); return variation.map((u) => g.makeUci(u)?.san ?? u); }, [line, ply, variation]);

  return (
    <section className="page board-page analyze">
      <div className="board-col">
        <div className="board-with-bar">
          <EvalBar score={status ? null : top} bottom={bottom} />
          <Board fen={fen} bottom={bottom} moves={session.legalMoves()} movable="both" lastMove={session.lastMove()} checkSquare={session.checkSquare()} arrows={status ? [] : arrows} onMove={onMove} label="Tabuleiro de análise" />
        </div>
        <div className="nav-row" role="group" aria-label="Navegar pelos lances">
          <button className="btn icon" onClick={() => goPly(0)} aria-label="Início da partida"><Icon name="inicioLista" /></button>
          <button className="btn icon" onClick={back} aria-label="Lance anterior" data-testid="prev"><Icon name="voltar" /></button>
          <button className="btn icon" onClick={forward} aria-label="Próximo lance" data-testid="next"><Icon name="avancar" /></button>
          <button className="btn icon" onClick={() => goPly(line.ucis.length)} aria-label="Fim da partida"><Icon name="fimLista" /></button>
          <button className="btn icon" onClick={() => setBottom(bottom === 'w' ? 'b' : 'w')} aria-label="Virar o tabuleiro" data-testid="flip"><Icon name="virar" /></button>
        </div>
      </div>
      <aside className="side">
        <div className="card summary" data-testid="analysis-summary">
          <h1 className="title-sm">{line.title}</h1>
          <p className="sm" aria-live="polite">{status ? `Fim de jogo: ${REASONS[status.reason] ?? status.reason}` : top ? describe(top) : 'Calculando…'}</p>
          <div className="seg small" role="radiogroup" aria-label="Profundidade da análise">
            {(Object.keys(QUALITY_LABEL) as Quality[]).map((q) => <button key={q} role="radio" aria-checked={quality === q} className={quality === q ? 'on' : ''} onClick={() => setQuality(q)}>{QUALITY_LABEL[q]}</button>)}
          </div>
          {live?.error && <p className="sm bad">{live.error}</p>}
        </div>
        <LinesPanel fen={fen} lines={lines} depth={live?.fen === fen ? live.depth : 0} busy={!!live && !live.done && !graphBusy} onPick={(l) => play(l.move)} />
        {variation.length > 0 && (
          <div className="card variation" data-testid="variation">
            <p className="sm"><b>Variante:</b> {varSans.join(' ')}</p>
            <button className="btn" onClick={() => setVariation([])}>Voltar à partida</button>
          </div>
        )}
        <MoveList startFen={line.startFen} moves={line.sans.map((san) => ({ san }))} current={variation.length ? -1 : ply} onGo={goPly} />
        {line.ucis.length > 0 && (graph.some((v) => v !== null)
          ? <EvalGraph values={graph} current={ply} onGo={goPly} />
          : <button className="btn" onClick={runGraph} disabled={graphBusy} data-testid="run-graph"><Icon name="analisar" /> {graphBusy ? 'Avaliando…' : 'Avaliar a partida inteira (gráfico)'}</button>)}
        {graphBusy && <p className="muted sm" data-testid="graph-progress">Avaliando posição {graph.filter((v) => v !== null).length} de {line.fens.length}…</p>}
        <details className="card load">
          <summary>Colar posição (FEN) ou partida (PGN)</summary>
          <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={4} placeholder="Cole aqui um FEN ou um PGN" aria-label="FEN ou PGN" data-testid="load-input" />
          <button className="btn" onClick={load} data-testid="load-btn">Carregar</button>
        </details>
        {msg && <p className="notice sm" role="status">{msg}</p>}
      </aside>
    </section>
  );
}
