// Tela ANALISAR: tabuleiro com o Stockfish 18 ao vivo — barra de avaliação, as 3 melhores linhas com setas,
// variantes, lista de lances, gráfico da partida, FEN e PGN.
// Classificação dos lances, precisão e explicações didáticas: Fase 6.
import { useEffect, useMemo, useRef, useState } from 'react';
import { getEngine, storage } from '../services.ts';
import { Board, sqIndex, type Arrow } from '../../modules/board/index.ts';
import { GameSession, REASONS, fenProblem, looksLikeFen } from '../../modules/game/index.ts';
import { LiveAnalysis, evaluateGame, describe, type LiveState } from '../../modules/analysis/index.ts';
import { EvalBar, LinesPanel, MoveList, EvalGraph, Icon } from '../../modules/ui/index.ts';
import { Rules, START_FEN, type Move } from '../../modules/rules/index.ts';
import type { Quality } from '../../modules/engine/limits.ts';

/**
 * A linha principal mostrada. `editable` = tabuleiro livre: lances jogados no fim entram na própria linha.
 * Partida salva ou importada (PGN) NÃO é editável: qualquer lance diferente vira variante (etapa 3F).
 */
interface Line { startFen: string; ucis: string[]; sans: string[]; fens: string[]; title: string; editable: boolean }

function buildLine(startFen: string, ucis: string[], title: string, editable: boolean): Line {
  const s = new GameSession(startFen, ucis);
  return { startFen, ucis, sans: s.plies.map((p) => p.san), fens: [startFen, ...s.plies.map((p) => p.fen)], title, editable };
}

const QUALITY_LABEL: Record<Quality, string> = { rapida: 'Rápida', normal: 'Normal', profunda: 'Profunda' };

/** Posição inicial da tela: já a posição do endereço, para não analisar outra antes (etapa 3F). */
function initialLine(fenParam: string | null): { line: Line; msg: string | null } {
  if (fenParam) {
    const p = fenProblem(fenParam);
    if (!p) return { line: buildLine(fenParam.trim(), [], 'Posição livre', true), msg: null };
    return { line: buildLine(START_FEN, [], 'Posição inicial', true), msg: 'A posição do endereço não foi aberta: ' + p };
  }
  return { line: buildLine(START_FEN, [], 'Posição inicial', true), msg: null };
}

export function Analyze({ gameId, fen: fenParam }: { gameId: string | null; fen: string | null }) {
  const engine = getEngine();
  const [init] = useState(() => initialLine(fenParam));
  const [line, setLine] = useState<Line>(init.line);
  const [ready, setReady] = useState(!gameId);          // com partida salva, espera carregar antes de analisar
  const [ply, setPly] = useState(0);
  const [variation, setVariation] = useState<string[]>([]);
  const [redo, setRedo] = useState<string[]>([]);       // lances desfeitos dentro da variante (para "próximo")
  const [lastVar, setLastVar] = useState<{ ply: number; ucis: string[] } | null>(null);
  const [bottom, setBottom] = useState<'w' | 'b'>(() => (init.line.startFen.split(' ')[1] === 'b' ? 'b' : 'w'));
  const [live, setLive] = useState<LiveState | null>(null);
  const [quality, setQuality] = useState<Quality>('normal');
  const [graph, setGraph] = useState<(number | null)[]>([]);
  const [graphBusy, setGraphBusy] = useState(false);
  const [input, setInput] = useState('');
  const [msg, setMsg] = useState<string | null>(init.msg);
  const liveRef = useRef<LiveAnalysis | null>(null);
  const graphCancel = useRef(false);

  function resetTo(l: Line, p: number) { setLine(l); setPly(p); setVariation([]); setRedo([]); setLastVar(null); setGraph([]); }

  // carregar partida salva
  useEffect(() => {
    if (!gameId) return;
    let alive = true;
    storage.getGame(gameId).then((g) => {
      if (!alive) return;
      if (!g) { setMsg('Partida não encontrada neste aparelho.'); setReady(true); return; }
      try {
        resetTo(buildLine(g.startFen, g.moves.map((m) => m.uci), `Partida de ${new Date(g.date).toLocaleDateString('pt-BR')}`, false), g.moves.length);
        setBottom(g.userColor === 'b' ? 'b' : 'w');
      } catch (e) { setMsg('Não foi possível abrir a partida: ' + (e as Error).message); }
      setReady(true);
    }).catch((e: Error) => { setMsg('Erro ao ler a partida: ' + e.message); setReady(true); });
    return () => { alive = false; };
  }, [gameId]);

  const session = useMemo(() => new GameSession(line.startFen, [...line.ucis.slice(0, ply), ...variation]), [line, ply, variation]);
  const fen = session.fen;
  const status = session.status();

  // análise ao vivo da posição atual
  useEffect(() => {
    if (!liveRef.current) liveRef.current = new LiveAnalysis(engine);
    const la = liveRef.current;
    if (graphBusy || !ready) return;
    if (status) { la.stop(); setLive({ fen, lines: [], depth: 0, done: true }); return; }
    setLive({ fen, lines: [], depth: 0, done: false });
    const lim = engine.limits.analysis[quality];
    let cancelled = false;
    engine.start().then(() => { if (!cancelled) la.analyze(fen, setLive, { multipv: 3, movetimeMs: lim.movetimeMs, depth: lim.depthCap }); })
      .catch((e: Error) => setLive({ fen, lines: [], depth: 0, done: true, error: e.message }));
    return () => { cancelled = true; };
  }, [fen, quality, graphBusy, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { liveRef.current?.stop(); graphCancel.current = true; }, []);

  // navegação pelo teclado
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT') return;
      if (e.key === 'ArrowLeft') { back(); e.preventDefault(); }
      if (e.key === 'ArrowRight') { forward(); e.preventDefault(); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  function back() {
    if (variation.length) { setRedo([variation.at(-1)!, ...redo]); setVariation(variation.slice(0, -1)); }
    else setPly(Math.max(0, ply - 1));
  }
  function forward() {
    if (variation.length || redo.length) {          // dentro da variante: refaz o lance desfeito (etapa 3F)
      if (redo.length) { setVariation([...variation, redo[0]]); setRedo(redo.slice(1)); }
      return;
    }
    setPly(Math.min(line.ucis.length, ply + 1));
  }
  function goPly(p: number) {
    if (variation.length) setLastVar({ ply, ucis: variation });   // guarda para poder reabrir (etapa 3F)
    setVariation([]); setRedo([]); setPly(Math.max(0, Math.min(line.ucis.length, p)));
  }
  function leaveVariation() { setLastVar({ ply, ucis: variation }); setVariation([]); setRedo([]); }
  function reopenVariation() { if (!lastVar) return; setPly(lastVar.ply); setVariation(lastVar.ucis); setRedo([]); setLastVar(null); }

  function play(uci: string) {
    setRedo([]);
    if (!variation.length && line.ucis[ply] === uci) { setPly(ply + 1); return; }
    if (!variation.length && ply === line.ucis.length && line.editable) {
      // tabuleiro livre: o lance entra na própria linha
      setLine(buildLine(line.startFen, [...line.ucis, uci], line.title, true)); setPly(ply + 1); setGraph([]); return;
    }
    setVariation([...variation, uci]);   // partida salva ou importada: vira variante e a partida fica intacta
  }
  function onMove(m: Move) { play(Rules.uci(m)); }

  function load() {
    const t = input.trim();
    if (!t) return;
    if (looksLikeFen(t)) {
      const p = fenProblem(t);
      if (p) { setMsg('Posição não carregada: ' + p); return; }
      resetTo(buildLine(t, [], 'Posição livre', true), 0); setMsg('Posição carregada.'); setBottom(t.split(/\s+/)[1] === 'b' ? 'b' : 'w'); return;
    }
    try {
      const p = Rules.parsePgn(t);
      if (!p.moves.length) throw new Error('nenhum lance encontrado');
      const title = p.headers.White && p.headers.Black ? `${p.headers.White} × ${p.headers.Black}` : 'Partida importada';
      const l = buildLine(p.startFen ?? START_FEN, p.moves.map((m) => m.uci), title, false);
      resetTo(l, 0); setMsg(`Partida carregada: ${l.ucis.length} lances. Lances que você jogar viram variantes; a partida não muda.`);
    } catch (e) { setMsg('Não reconheci o texto como posição (FEN) nem como partida (PGN): ' + (e as Error).message); }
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
          <EvalBar score={status ? null : top} result={status?.result} bottom={bottom} />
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
          <p className="sm" aria-live="polite" data-testid="analysis-text">{!ready ? 'Abrindo a partida…' : status ? `Fim de jogo: ${REASONS[status.reason] ?? status.reason}` : top ? describe(top) : 'Calculando…'}</p>
          <div className="seg small" role="radiogroup" aria-label="Profundidade da análise">
            {(Object.keys(QUALITY_LABEL) as Quality[]).map((q) => <button key={q} role="radio" aria-checked={quality === q} className={quality === q ? 'on' : ''} onClick={() => setQuality(q)}>{QUALITY_LABEL[q]}</button>)}
          </div>
          {live?.error && <p className="sm bad">{live.error}</p>}
        </div>
        <LinesPanel fen={fen} lines={lines} depth={live?.fen === fen ? live.depth : 0} busy={!!live && !live.done && !graphBusy} onPick={(l) => play(l.move)} />
        {variation.length > 0 && (
          <div className="card variation" data-testid="variation">
            <p className="sm"><b>Variante:</b> {varSans.join(' ')}</p>
            <button className="btn" onClick={leaveVariation}>Voltar à partida</button>
          </div>
        )}
        {variation.length === 0 && lastVar && lastVar.ucis.length > 0 && (
          <button className="btn" onClick={reopenVariation} data-testid="reopen-variation">Reabrir a variante anterior</button>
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
        {msg && <p className="notice sm" role="status" data-testid="analysis-msg">{msg}</p>}
      </aside>
    </section>
  );
}
