// Tela ANALISAR: tabuleiro com o Stockfish 18 ao vivo — barra de avaliação, as 3 melhores linhas com setas,
// variantes, lista de lances, gráfico da partida, FEN e PGN.
// Classificação dos lances, precisão e explicações didáticas: Fase 6.
// Etapa 4E: abrir arquivos PGN (várias partidas, comentários, variantes e anotações do arquivo), guardar a partida
// importada em "Minhas partidas" (só quando o usuário pede, sem duplicar) e exportar em PGN. A partida importada
// abre SÓ aqui: a partida em andamento (Jogar) e o histórico não mudam por abrir um arquivo.
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { getEngine, storage } from '../services.ts';
import { Board, sqIndex, type Arrow } from '../../modules/board/index.ts';
import { GameSession, REASONS, fenProblem, looksLikeFen } from '../../modules/game/index.ts';
import { LiveAnalysis, evaluateGame, describe, type LiveState } from '../../modules/analysis/index.ts';
import { EvalBar, LinesPanel, MoveList, EvalGraph, Icon } from '../../modules/ui/index.ts';
import { Rules, START_FEN, type Move } from '../../modules/rules/index.ts';
import type { Quality } from '../../modules/engine/limits.ts';
import { readPgn, readPgnAsync, writeGame, writePgnGame, writeRecord, importedId, importedRecord, indexTree, pathKey, nagText, displayComment, commentClock, fileNameFor, pgnFileName, type PgnGame, type PgnFile, type FileAlternative } from '../../modules/pgn/index.ts';
import { PgnGamePicker } from '../../modules/ui/index.ts';
import { PgnExport } from '../PgnExport.tsx';
import { pgnAccept, readPgnFile } from '../pgnFile.ts';
import { StorageFullError, type GameRecord } from '../../modules/storage/index.ts';
import { pgnOptions } from '../prefs.ts';

/** etapa 4F: avisa a lista "Minhas partidas" (inclusive em outras abas) que uma partida foi guardada */
function announceHistory(): void { try { const c = new BroadcastChannel('xadrez-historico'); c.postMessage('mudou'); c.close(); } catch { /* sem canal */ } }

// A partida importada aberta fica guardada SÓ nesta aba (sessionStorage), para não sumir ao atualizar a página.
// Não é o banco: nada vai para o histórico sem o usuário tocar em "Guardar".
const OPEN_KEY = 'xadrez-pgn-aberto';
function rememberImport(raw: string): void { try { sessionStorage.setItem(OPEN_KEY, raw); } catch { /* sem espaço: só não lembra */ } }
function forgetImport(): void { try { sessionStorage.removeItem(OPEN_KEY); } catch { /* ignora */ } }
function recallImport(): string | null { try { return sessionStorage.getItem(OPEN_KEY); } catch { return null; } }

function gameTitle(g: PgnGame): string {
  const w = g.tags.White, b = g.tags.Black;
  return w && b && w !== '?' && b !== '?' ? `${w} × ${b}` : 'Partida importada';
}
function pgnDateToday(): string { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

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

export function Analyze({ gameId, fen: fenParam, importar = false }: { gameId: string | null; fen: string | null; importar?: boolean }) {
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
  // etapa 4E
  const [tree, setTree] = useState<PgnGame | null>(null);            // partida importada aberta (comentários e variantes do arquivo)
  const [record, setRecord] = useState<GameRecord | null>(null);     // partida guardada aberta (para exportar)
  const [saved, setSaved] = useState<'no' | 'yes' | 'exists' | 'busy'>('no');
  const [picker, setPicker] = useState<{ file: PgnFile; name: string } | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pgnCardRef = useRef<HTMLDivElement>(null);
  // etapa 4F: "Importar PGN" em Minhas partidas traz para cá e mostra o botão de abrir arquivo
  useEffect(() => {
    if (!importar) return;
    const t = setTimeout(() => { pgnCardRef.current?.scrollIntoView({ block: 'center' }); pgnCardRef.current?.querySelector<HTMLButtonElement>('[data-testid="pgn-open"]')?.focus({ preventScroll: true }); }, 50);
    return () => clearTimeout(t);
  }, [importar]);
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
        // partida importada e guardada: abre do texto PGN original (com comentários, variantes e anotações)
        const pg = typeof g.pgn === 'string' ? readPgn(g.pgn, { maxGames: 1 }).games[0] : undefined;
        if (pg && pg.status !== 'invalid') {
          resetTo(buildLine(pg.startFen, pg.moves.map((m) => m.uci), gameTitle(pg), false), pg.moves.length);
          setTree(pg); setSaved('yes');
        } else resetTo(buildLine(g.startFen, g.moves.map((m) => m.uci), `Partida de ${new Date(g.date).toLocaleDateString('pt-BR')}`, false), g.moves.length);
        setRecord(g);
        setBottom(g.userColor === 'b' ? 'b' : 'w');
      } catch (e) { setMsg('Não foi possível abrir a partida: ' + (e as Error).message); }
      setReady(true);
    }).catch((e: Error) => { setMsg('Erro ao ler a partida: ' + e.message); setReady(true); });
    return () => { alive = false; };
  }, [gameId]);

  // partida importada aberta antes de atualizar a página (só nesta aba)
  useEffect(() => {
    if (gameId || fenParam) return;
    const raw = recallImport();
    if (!raw) return;
    const g = readPgn(raw, { maxGames: 1 }).games[0];
    if (g && g.status !== 'invalid') openImported(g, true); else forgetImport();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
      leaveImport();
      resetTo(buildLine(t, [], 'Posição livre', true), 0); setMsg('Posição carregada.'); setBottom(t.split(/\s+/)[1] === 'b' ? 'b' : 'w'); return;
    }
    void readText(t, 'Texto colado');
  }

  // ---------- PGN (etapa 4E) ----------

  /** Lê um texto PGN: uma partida abre direto; várias mostram a lista para escolher. */
  async function readText(text: string, name: string) {
    setReading('Lendo o PGN…'); setMsg(null);
    try {
      const f = await readPgnAsync(text, { onProgress: (n) => setReading(`Lendo o PGN… ${n} partida(s)`) });
      if (!f.games.length) { setMsg('Não reconheci o texto como posição (FEN) nem como partida (PGN): nenhuma partida encontrada.'); return; }
      if (f.games.length === 1 && !f.truncated) {
        const g = f.games[0];
        if (g.status === 'invalid') { setMsg('Não reconheci o texto como posição (FEN) nem como partida (PGN): ' + g.error); return; }
        openImported(g);
      } else { setPicker({ file: f, name }); setMsg(null); }
    } catch (e) { setMsg('Não foi possível ler o PGN: ' + (e as Error).message); }
    finally { setReading(null); }
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';                                  // permite escolher o mesmo arquivo de novo
    if (!file) return;
    setReading('Abrindo o arquivo…');
    const r = await readPgnFile(file);
    if (!r.ok) { setReading(null); setMsg(`O arquivo "${file.name}" não foi aberto: ${r.error}`); return; }
    await readText(r.text, file.name);
  }

  /** Abre uma partida do arquivo para ver e analisar. Não grava nada no aparelho. */
  function openImported(g: PgnGame, quiet = false) {
    if (g.status === 'invalid') { setMsg('Esta partida não pode ser aberta: ' + g.error); return; }
    resetTo(buildLine(g.startFen, g.moves.map((m) => m.uci), gameTitle(g), false), 0);
    setBottom(g.startFen.split(' ')[1] === 'b' ? 'b' : 'w');
    setTree(g); setRecord(null); setPicker(null); setSaved('no');
    rememberImport(g.raw);
    // já está guardada? (mesma partida, ou uma partida deste app exportada e importada de volta)
    void Promise.all([storage.getGame(importedId(g)), g.tags.AppGameId ? storage.getGame(g.tags.AppGameId) : undefined])
      .then(([a, b]) => { if (a || b) setSaved((s) => (s === 'no' ? 'exists' : s)); }).catch(() => undefined);
    if (quiet) return;
    const parts = [`Partida aberta para ver e analisar: ${g.moves.length} lances. Ela ainda não foi guardada; a partida em andamento e o histórico não mudaram. Lances que você jogar viram variantes; a partida não muda.`];
    if (g.status === 'partial') parts.push('Atenção: ' + g.error);
    if (g.warnings.length) parts.push('Avisos: ' + g.warnings.slice(0, 3).join(' ') + (g.warnings.length > 3 ? ` (e mais ${g.warnings.length - 3})` : ''));
    setMsg(parts.join(' '));
  }

  function leaveImport() { setTree(null); setRecord(null); setSaved('no'); forgetImport(); }
  function closeImport() { leaveImport(); resetTo(buildLine(START_FEN, [], 'Posição inicial', true), 0); setBottom('w'); setMsg('A partida importada foi fechada.'); }

  async function saveImport() {
    if (!tree || saved === 'busy') return;
    setSaved('busy');
    try {
      const r = await storage.saveImportedGame(importedRecord(tree), tree.tags.AppGameId ? [tree.tags.AppGameId] : []);
      if (r.added) { setSaved('yes'); announceHistory(); setMsg('Partida guardada em Minhas partidas, com comentários, variantes e cabeçalhos do arquivo.' + (r.lowSpace ? ' O espaço do aparelho está quase acabando.' : '')); }
      else { setSaved('exists'); setMsg('Esta partida já estava guardada; nada foi duplicado nem substituído.'); }
    } catch (e) {
      setSaved('no');
      setMsg(e instanceof StorageFullError ? 'Sem espaço no aparelho para guardar a partida. Ela continua aberta; você pode exportá-la.' : 'Não foi possível guardar: ' + (e as Error).message);
    }
  }

  /** O que está na tela, em PGN. */
  async function exportCurrent(): Promise<{ text: string; name: string } | { error: string }> {
    if (tree) return { text: writePgnGame(tree), name: fileNameFor(tree) };
    if (record) return { text: writeRecord(record, await pgnOptions()), name: fileNameFor({ date: record.date }) };
    if (!line.ucis.length) return { error: 'Ainda não há lances para exportar.' };
    const d = new Date();
    return {
      text: writeGame({
        headers: [['Event', 'Análise'], ['Site', 'Professor de Xadrez 2.0'], ['Date', `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`]],
        startFen: line.startFen, intro: [], result: '*',
        moves: line.sans.map((san, i) => ({ san, uci: line.ucis[i], nags: [], before: [], comments: [], variations: [] }))
      }),
      name: pgnFileName(`analise-${pgnDateToday()}`)
    };
  }

  function openAlternative(a: FileAlternative) {
    if (!a.ucis.length) return;
    setLastVar(null); setPly(a.ply); setVariation([...a.prefix, a.ucis[0]]); setRedo(a.ucis.slice(1));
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
  const notes = useMemo(() => (tree ? indexTree(tree) : null), [tree]);
  const note = notes?.get(pathKey(ply, variation));
  const noteComments = (note?.comments ?? []).map((c) => ({ text: displayComment(c), clk: commentClock(c) })).filter((c) => c.text || c.clk);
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
        {picker && <PgnGamePicker games={picker.file.games} truncated={picker.file.truncated} fileName={picker.name} onOpen={(g) => openImported(g)} onCancel={() => setPicker(null)} />}
        {tree && (
          <p className="sm muted import-badge" data-testid="import-badge">
            Partida importada{[tree.tags.Event, tree.tags.Date].filter((x) => x && x !== '?' && !x.includes('??')).map((x) => ' · ' + x).join('')} · {tree.result}
            {' · '}{saved === 'yes' ? 'guardada em Minhas partidas' : saved === 'exists' ? 'já está em Minhas partidas' : 'não guardada'}
          </p>
        )}
        {note && (noteComments.length > 0 || note.alternatives.length > 0 || (note.nags.length > 0 && note.san)) && (
          <div className="card file-notes" data-testid="file-notes">
            {note.san && note.nags.length > 0 && <p className="sm"><b>{note.san}{note.nags.map(nagText).join(' ')}</b></p>}
            {noteComments.map((c, i) => <p className="sm file-comment" key={i} data-testid="file-comment">{c.text}{c.clk && <span className="muted"> · relógio {c.clk}</span>}</p>)}
            {note.alternatives.length > 0 && (
              <div className="file-alts">
                <p className="sm"><b>Variantes do arquivo:</b></p>
                {note.alternatives.map((a, i) => <button key={i} className="btn alt" onClick={() => openAlternative(a)} data-testid={`file-alt-${i}`}>{a.text}</button>)}
              </div>
            )}
          </div>
        )}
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
        <MoveList startFen={line.startFen} moves={line.sans.map((san, i) => ({ san: san + (tree?.moves[i]?.nags.length ? tree.moves[i].nags.map(nagText).join('') : '') }))} current={variation.length ? -1 : ply} onGo={goPly} />
        {line.ucis.length > 0 && (graph.some((v) => v !== null)
          ? <EvalGraph values={graph} current={ply} onGo={goPly} />
          : <button className="btn" onClick={runGraph} disabled={graphBusy} data-testid="run-graph"><Icon name="analisar" /> {graphBusy ? 'Avaliando…' : 'Avaliar a partida inteira (gráfico)'}</button>)}
        {graphBusy && <p className="muted sm" data-testid="graph-progress">Avaliando posição {graph.filter((v) => v !== null).length} de {line.fens.length}…</p>}
        <details className="card load">
          <summary>Colar posição (FEN) ou partida (PGN)</summary>
          <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={4} placeholder="Cole aqui um FEN ou um PGN" aria-label="FEN ou PGN" data-testid="load-input" />
          <button className="btn" onClick={load} data-testid="load-btn">Carregar</button>
        </details>
        <div className={'card pgn-card' + (importar ? ' highlight' : '')} data-testid="pgn-card" ref={pgnCardRef}>
          <h2 className="title-sm">Partidas em PGN</h2>
          <input ref={fileRef} type="file" accept={pgnAccept()} hidden onChange={(e) => void onFile(e)} data-testid="pgn-file" />
          <div className="pgn-actions">
            <button className="btn" onClick={() => fileRef.current?.click()} disabled={!!reading} data-testid="pgn-open"><Icon name="abrir" /> Abrir arquivo PGN</button>
            {tree && (saved === 'no' || saved === 'busy') && <button className="btn primary" onClick={() => void saveImport()} disabled={saved === 'busy'} data-testid="pgn-save">Guardar em Minhas partidas</button>}
            <PgnExport label="Exportar esta partida" build={exportCurrent} testId="pgn-export" />
            {tree && <button className="btn" onClick={closeImport} data-testid="pgn-close"><Icon name="fechar" /> Fechar a partida importada</button>}
          </div>
          {reading && <p className="sm muted" role="status" data-testid="pgn-reading">{reading}</p>}
          <p className="sm muted">Os arquivos são lidos no seu aparelho, sem internet. Abrir um arquivo não muda a partida em andamento nem o histórico. Para exportar todas as partidas, use Minhas partidas (Histórico).</p>
        </div>
        {msg && <p className="notice sm" role="status" data-testid="analysis-msg">{msg}</p>}
      </aside>
    </section>
  );
}
