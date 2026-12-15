// Tela JOGAR: mostra a partida guardada em playStore.ts (ela não se perde ao trocar de tela).
// Relógio, PGN e retomar depois de FECHAR o app: Fase 4. Níveis calibrados: Fase 5.
import { useEffect, useState } from 'react';
import { Board } from '../../modules/board/index.ts';
import { LEVELS, REASONS } from '../../modules/game/index.ts';
import { MoveList, Icon } from '../../modules/ui/index.ts';
import { getPlayState, subscribePlay, startGame, userMove, undo, resign, flip, closeGame, retry, persist, offerDraw } from '../playStore.ts';
import { go } from '../router.ts';

type ColorChoice = 'w' | 'b' | 'sorteio';
const RESULT_TEXT: Record<string, string> = { '1-0': 'Brancas vencem', '0-1': 'Pretas vencem', '1/2-1/2': 'Empate' };

export function Play() {
  const [st, setSt] = useState(getPlayState);
  const [color, setColor] = useState<ColorChoice>('w');
  const [level, setLevel] = useState('casual');
  useEffect(() => subscribePlay(() => setSt(getPlayState())), []);

  if (!st.game) {
    return (
      <section className="page play-setup">
        <h1>Jogar contra o computador</h1>
        <div className="card setup">
          <h2>Sua cor</h2>
          <div className="seg" role="radiogroup" aria-label="Sua cor">
            {([['w', 'Brancas'], ['b', 'Pretas'], ['sorteio', 'Sortear']] as const).map(([v, l]) =>
              <button key={v} role="radio" aria-checked={color === v} className={color === v ? 'on' : ''} onClick={() => setColor(v)} data-color={v}>{l}</button>)}
          </div>
          <h2>Nível do computador <span className="badge">provisório</span></h2>
          <div className="levels" role="radiogroup" aria-label="Nível">
            {LEVELS.map((l) => (
              <button key={l.id} role="radio" aria-checked={level === l.id} className={'level' + (level === l.id ? ' on' : '')} onClick={() => setLevel(l.id)} data-level={l.id}>
                <b>{l.label}</b><small>{l.description}</small>
              </button>
            ))}
          </div>
          <p className="muted sm">Os níveis serão calibrados na Fase 5 para jogar de forma mais humana.</p>
          <button className="btn primary big" onClick={() => { startGame(color, level); window.scrollTo(0, 0); }} data-testid="start-game">Começar partida</button>
        </div>
      </section>
    );
  }

  const { s, user, level: lv, bottom, id } = st.game;
  const status = s.status();
  const yourTurn = !status && s.turn === user && !st.thinking;
  const statusText = status
    ? `${RESULT_TEXT[status.result] ?? status.result} por ${REASONS[status.reason] ?? status.reason}`
    : st.thinking ? 'Computador pensando…' : s.turn === user ? (s.inCheck() ? 'Sua vez — você está em xeque!' : 'Sua vez') : 'Vez do computador';

  return (
    <section className="page board-page play">
      <div className="board-col">
        <div className="player top"><span className={'dot ' + (user === 'w' ? 'b' : 'w')} />Stockfish 18 · {lv.label}</div>
        <Board fen={s.fen} bottom={bottom} moves={yourTurn ? s.legalMoves() : []} movable={yourTurn ? user : 'none'}
          lastMove={s.lastMove()} checkSquare={s.checkSquare()} onMove={userMove} label="Tabuleiro da partida" />
        <div className="player bottom"><span className={'dot ' + user} />Você</div>
      </div>
      <aside className="side">
        <div className={'card status-card' + (status ? ' ended' : '')} role="status" aria-live="polite" data-testid="game-status">
          <b>{statusText}</b>
          {status && <p className="sm">{status.result === '1/2-1/2' ? 'Boa partida!' : (status.result === '1-0') === (user === 'w') ? 'Parabéns, você venceu!' : 'Não foi desta vez. Veja na análise onde a partida mudou.'}</p>}
          {st.drawNote && <p className="sm" data-testid="draw-note">{st.drawNote}</p>}
          {st.error && <p className="sm bad">{st.error} <button className="btn" onClick={retry}>Tentar de novo</button></p>}
        </div>
        <MoveList startFen={s.startFen} moves={s.plies.map((p) => ({ san: p.san }))} current={s.plies.length} />
        <div className="toolbar">
          <button className="btn" onClick={undo} disabled={st.thinking || s.plies.length === 0} data-testid="undo"><Icon name="desfazer" /> Desfazer</button>
          <button className="btn" onClick={flip} data-testid="flip"><Icon name="virar" /> Virar</button>
          {!status && <button className="btn" onClick={offerDraw} disabled={st.thinking} data-testid="offer-draw">½ Oferecer empate</button>}
          {!status && <button className="btn" onClick={resign} data-testid="resign"><Icon name="bandeira" /> Abandonar</button>}
          <button className="btn" onClick={closeGame} data-testid="new-game"><Icon name="mais" /> Nova partida</button>
        </div>
        {s.plies.length > 0 && <button className="btn primary" onClick={() => { void persist().then(() => go('analisar', { jogo: id })); }} data-testid="analyze-game"><Icon name="analisar" /> Analisar esta partida</button>}
      </aside>
    </section>
  );
}
