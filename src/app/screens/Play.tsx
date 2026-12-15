// Tela JOGAR (primeira versão, Fase 3): partida contra o Stockfish 18 com 5 níveis provisórios.
// Relógio, PGN e retomar depois de fechar: Fase 4. Níveis calibrados: Fase 5.
import { useEffect, useRef, useState } from 'react';
import { getEngine } from '../services.ts';
import { Board } from '../../modules/board/index.ts';
import { GameSession, LEVELS, levelById, REASONS, type Level } from '../../modules/game/index.ts';
import { MoveList, Icon } from '../../modules/ui/index.ts';
import type { Move } from '../../modules/rules/index.ts';
import type { GameRecord } from '../../modules/storage/index.ts';
import { go } from '../router.ts';

type ColorChoice = 'w' | 'b' | 'sorteio';
interface Setup { color: ColorChoice; level: string }

const RESULT_TEXT: Record<string, string> = { '1-0': 'Brancas vencem', '0-1': 'Pretas vencem', '1/2-1/2': 'Empate' };

export function Play({ onSave }: { onSave: (g: GameRecord, quiet?: boolean) => Promise<boolean> }) {
  const [setup, setSetup] = useState<Setup>({ color: 'w', level: 'casual' });
  const [game, setGame] = useState<{ s: GameSession; user: 'w' | 'b'; level: Level; id: string; date: number } | null>(null);
  const [, setTick] = useState(0);
  const [thinking, setThinking] = useState(false);
  const [bottom, setBottom] = useState<'w' | 'b'>('w');
  const [error, setError] = useState<string | null>(null);
  const token = useRef(0);
  const refresh = () => setTick((t) => t + 1);

  function start() {
    const user: 'w' | 'b' = setup.color === 'sorteio' ? (Math.random() < 0.5 ? 'w' : 'b') : setup.color;
    token.current++;
    setThinking(false); setError(null);
    setGame({ s: new GameSession(), user, level: levelById(setup.level), id: 'jogo-' + Date.now(), date: Date.now() });
    setBottom(user);
  }

  // vez do computador
  useEffect(() => {
    if (!game) return;
    const { s, user, level } = game;
    if (s.status() || s.turn === user || thinking || error) return;
    const my = ++token.current;
    setThinking(true);
    const engine = getEngine();
    engine.start()
      .then(() => engine.search({ startFen: s.startFen, moves: s.ucis() }, { skill: level.skill, movetimeMs: level.movetimeMs, depth: level.depth || undefined }))
      .then((r) => {
        if (my !== token.current) return;
        if (r.bestmove) s.makeUci(r.bestmove);
        setThinking(false); refresh(); void persist();
      })
      .catch((e: Error) => { if (my === token.current) { setThinking(false); setError('O computador não respondeu: ' + e.message + '. Toque em "Tentar de novo".'); } });
  });

  async function persist() {
    if (!game || game.s.plies.length === 0) return;
    await onSave(game.s.toRecord(game.id, game.user, game.level.id, game.date), true);
  }

  function onMove(m: Move) {
    if (!game || thinking) return;
    game.s.make(m); refresh(); void persist();
  }

  function undo() {
    if (!game || thinking) return;
    token.current++;
    const { s, user } = game;
    // volta até ser a vez do usuário de novo (o lance dele e a resposta do computador)
    s.undo(s.turn === user ? 2 : 1);
    if (s.turn !== user && s.plies.length) s.undo(1);
    setError(null); refresh(); void persist();
  }

  function resign() {
    if (!game || game.s.status()) return;
    token.current++; setThinking(false);
    game.s.resign(game.user); refresh(); void persist();
  }

  if (!game) {
    return (
      <section className="page play-setup">
        <h1>Jogar contra o computador</h1>
        <div className="card setup">
          <h2>Sua cor</h2>
          <div className="seg" role="radiogroup" aria-label="Sua cor">
            {([['w', 'Brancas'], ['b', 'Pretas'], ['sorteio', 'Sortear']] as const).map(([v, l]) =>
              <button key={v} role="radio" aria-checked={setup.color === v} className={setup.color === v ? 'on' : ''} onClick={() => setSetup({ ...setup, color: v })} data-color={v}>{l}</button>)}
          </div>
          <h2>Nível do computador <span className="badge">provisório</span></h2>
          <div className="levels" role="radiogroup" aria-label="Nível">
            {LEVELS.map((l) => (
              <button key={l.id} role="radio" aria-checked={setup.level === l.id} className={'level' + (setup.level === l.id ? ' on' : '')} onClick={() => setSetup({ ...setup, level: l.id })} data-level={l.id}>
                <b>{l.label}</b><small>{l.description}</small>
              </button>
            ))}
          </div>
          <p className="muted sm">Os níveis serão calibrados na Fase 5 para jogar de forma mais humana.</p>
          <button className="btn primary big" onClick={start} data-testid="start-game">Começar partida</button>
        </div>
      </section>
    );
  }

  const { s, user, level } = game;
  const st = s.status();
  const yourTurn = !st && s.turn === user && !thinking;
  const statusText = st
    ? `${RESULT_TEXT[st.result] ?? st.result} por ${REASONS[st.reason] ?? st.reason}`
    : thinking ? 'Computador pensando…' : s.turn === user ? (s.inCheck() ? 'Sua vez — você está em xeque!' : 'Sua vez') : 'Vez do computador';

  return (
    <section className="page board-page play">
      <div className="board-col">
        <div className="player top"><span className={'dot ' + (user === 'w' ? 'b' : 'w')} />Stockfish 18 · {level.label}</div>
        <Board fen={s.fen} bottom={bottom} moves={yourTurn ? s.legalMoves() : []} movable={yourTurn ? user : 'none'}
          lastMove={s.lastMove()} checkSquare={s.checkSquare()} onMove={onMove} label="Tabuleiro da partida" />
        <div className="player bottom"><span className={'dot ' + user} />Você</div>
      </div>
      <aside className="side">
        <div className={'card status-card' + (st ? ' ended' : '')} role="status" aria-live="polite" data-testid="game-status">
          <b>{statusText}</b>
          {st && <p className="sm">{st.result === '1/2-1/2' ? 'Boa partida!' : (st.result === '1-0') === (user === 'w') ? 'Parabéns, você venceu!' : 'Não foi desta vez. Veja na análise onde a partida mudou.'}</p>}
          {error && <p className="sm bad">{error} <button className="btn" onClick={() => { setError(null); refresh(); }}>Tentar de novo</button></p>}
        </div>
        <MoveList startFen={s.startFen} moves={s.plies.map((p) => ({ san: p.san }))} current={s.plies.length} />
        <div className="toolbar">
          <button className="btn" onClick={undo} disabled={thinking || s.plies.length === 0} data-testid="undo"><Icon name="desfazer" /> Desfazer</button>
          <button className="btn" onClick={() => setBottom(bottom === 'w' ? 'b' : 'w')} data-testid="flip"><Icon name="virar" /> Virar</button>
          {!st && <button className="btn" onClick={resign} data-testid="resign"><Icon name="bandeira" /> Abandonar</button>}
          <button className="btn" onClick={() => { token.current++; setGame(null); }} data-testid="new-game"><Icon name="mais" /> Nova partida</button>
        </div>
        {s.plies.length > 0 && <button className="btn primary" onClick={() => { void persist().then(() => go('analisar', { jogo: game.id })); }} data-testid="analyze-game"><Icon name="analisar" /> Analisar esta partida</button>}
      </aside>
    </section>
  );
}
