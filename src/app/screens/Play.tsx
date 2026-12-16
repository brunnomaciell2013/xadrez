// Tela JOGAR: mostra a partida guardada em playStore.ts (ela não se perde ao trocar de tela).
// Etapa 4C: escolha do controle de tempo, relógios na tela, pausa e desfazer só sem relógio, sons.
// Etapa 4D: a partida volta sozinha depois de fechar o app ou atualizar a página. Níveis calibrados: Fase 5.
import { useEffect, useRef, useState } from 'react';
import { Board } from '../../modules/board/index.ts';
import { LEVELS, REASONS } from '../../modules/game/index.ts';
import { TIME_CONTROLS, CUSTOM_LIMITS, CATEGORY_LABEL, clockFace, controlLabel, parseCustom, timeControlById, type ChessClock, type TimeControl } from '../../modules/clock/index.ts';
import { MoveList, Icon } from '../../modules/ui/index.ts';
import { currentGameRecord, getPlayState, subscribePlay, startGame, userMove, undo, resign, flip, closeGame, retry, persist, offerDraw, pause, resume, checkFlag } from '../playStore.ts';
import { loadSoundSetting, setSoundsEnabled, soundsEnabled, subscribeSounds } from '../sounds.ts';
import { go } from '../router.ts';
import { PgnExport } from '../PgnExport.tsx';
import { pgnFileName, writeRecord } from '../../modules/pgn/index.ts';
import type { ColorChoice } from '../../modules/settings/index.ts';
import { getPlaySetup, pgnOptions, savePlaySetup } from '../prefs.ts';

/** Etapa 4E: a partida da tela em PGN (com [%clk] quando há relógio). Funciona durante e depois da partida. 4F: com "Seu nome". */
async function exportPlayed(): Promise<{ text: string; name: string } | { error: string }> {
  const r = currentGameRecord();
  if (!r) return { error: 'Faça pelo menos um lance para exportar a partida.' };
  const d = new Date(r.date), p = (n: number) => String(n).padStart(2, '0');
  return { text: writeRecord(r, await pgnOptions()), name: pgnFileName(`partida-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}h${p(d.getMinutes())}`) };
}

const RESULT_TEXT: Record<string, string> = { '1-0': 'Brancas vencem', '0-1': 'Pretas vencem', '1/2-1/2': 'Empate' };
const COLOR_NAME = { w: 'brancas', b: 'pretas' } as const;
const CATEGORIES = ['bullet', 'blitz', 'rapido'] as const;

// Etapa 4F: a última escolha (cor, nível e tempo) fica guardada no aparelho e volta ao reabrir o app.
// Enquanto o app está aberto, a cópia em memória vale; a guardada só é aplicada se o usuário ainda não mexeu.
const lastSetup = { color: 'w' as ColorChoice, level: 'casual', tc: 'none', min: '7', inc: '4' };
let setupFromDevice = false;

function describe(c: TimeControl | null): string {
  if (!c) return 'Sem pressa: você pode pausar e desfazer lances.';
  const min = c.baseMs / 60_000, inc = c.incrementMs / 1000;
  return `${min} min para cada lado${inc ? ` + ${inc} s a cada lance` : ', sem incremento'}. O relógio começa depois do primeiro lance de cada lado. Com relógio não dá para pausar nem desfazer.`;
}

/** Tempo escolhido na configuração da partida. */
function TimePicker({ tc, setTc, min, setMin, inc, setInc, error }: {
  tc: string; setTc: (v: string) => void; min: string; setMin: (v: string) => void; inc: string; setInc: (v: string) => void; error: string | null;
}) {
  const chip = (id: string, label: string, extra = '') => (
    <button key={id} role="radio" aria-checked={tc === id} className={'tc' + extra + (tc === id ? ' on' : '')} onClick={() => setTc(id)} data-tc={id}>{label}</button>
  );
  return (
    <div className="tc-picker" role="radiogroup" aria-label="Controle de tempo">
      {chip('none', 'Sem relógio', ' wide')}
      {CATEGORIES.map((cat) => (
        <div className="tc-row" key={cat}>
          <span className="tc-cat">{CATEGORY_LABEL[cat]}</span>
          <div className="tc-chips">{TIME_CONTROLS.filter((c) => c.category === cat).map((c) => chip(c.id, c.label))}</div>
        </div>
      ))}
      {chip('custom', 'Personalizado', ' wide')}
      {tc === 'custom' && (
        <div className="tc-custom" data-testid="tc-custom">
          <label>Minutos<input type="number" inputMode="numeric" min={CUSTOM_LIMITS.minMinutes} max={CUSTOM_LIMITS.maxMinutes} step={1} value={min} onChange={(e) => setMin(e.target.value)} data-testid="tc-min" /></label>
          <span className="tc-plus">+</span>
          <label>Incremento (s)<input type="number" inputMode="numeric" min={CUSTOM_LIMITS.minIncrement} max={CUSTOM_LIMITS.maxIncrement} step={1} value={inc} onChange={(e) => setInc(e.target.value)} data-testid="tc-inc" /></label>
          {error && <p className="sm bad tc-error" role="alert" data-testid="tc-error">{error}</p>}
        </div>
      )}
    </div>
  );
}

/** Faixa do jogador (acima e abaixo do tabuleiro) com o relógio dele. */
function PlayerBar({ side, name, clock, now, place, turn }: { side: 'w' | 'b'; name: string; clock: ChessClock | null; now: number; place: 'top' | 'bottom'; turn: boolean }) {
  const f = clock ? clockFace(clock, side, now) : null;
  const cls = f ? ['clock', f.active && 'active', f.running && 'running', f.low && 'low', f.flagged && 'flagged'].filter(Boolean).join(' ') : '';
  return (
    <div className={`player ${place}` + (turn ? ' turn' : '')} data-testid={`player-${place}`}>
      <span className={'dot ' + side} />
      <span className="pname">{name}</span>
      {f && (
        <div className={cls} role="timer" aria-label={`Relógio das ${COLOR_NAME[side]}: ${f.text}${f.flagged ? ', tempo esgotado' : ''}`} data-testid={`clock-${side}`} data-ms={Math.round(f.ms)}>
          {f.running && <Icon name="relogio" size={16} />}<span className="clock-text">{f.text}</span>
        </div>
      )}
    </div>
  );
}

/** Atualiza a tela do relógio: 10 vezes por segundo enquanto ele corre (o tempo vem da hora real, não destes tiques). */
function useNow(clock: ChessClock | null, version: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    if (!clock || !clock.running) return;
    const id = setInterval(() => {
      if (clock.check()) checkFlag();
      setNow(Date.now());
    }, 100);
    return () => clearInterval(id);
  }, [clock, version]);
  return now;
}

export function Play() {
  const [st, setSt] = useState(getPlayState);
  const [color, setColor] = useState<ColorChoice>(lastSetup.color);
  const [level, setLevel] = useState(lastSetup.level);
  const [tc, setTc] = useState(lastSetup.tc);
  const [min, setMin] = useState(lastSetup.min);
  const [inc, setInc] = useState(lastSetup.inc);
  const [sound, setSound] = useState(soundsEnabled);
  const touched = useRef(false);
  useEffect(() => subscribePlay(() => setSt(getPlayState())), []);
  useEffect(() => {
    if (setupFromDevice) return;
    let alive = true;
    void getPlaySetup().then((p) => {
      if (!setupFromDevice) { setupFromDevice = true; Object.assign(lastSetup, p); }
      if (!alive || touched.current) return;
      const l = lastSetup;
      setColor(l.color); setLevel(l.level); setTc(l.tc); setMin(l.min); setInc(l.inc);
    });
    return () => { alive = false; };
  }, []);
  /** qualquer escolha do usuário vale mais que a guardada (que pode chegar um instante depois) */
  const pick = <T,>(f: (v: T) => void) => (v: T) => { touched.current = true; f(v); };
  useEffect(() => { void loadSoundSetting(); return subscribeSounds(() => setSound(soundsEnabled())); }, []);
  const clock = st.game?.clock ?? null;
  const now = useNow(clock, st.version);

  if (!st.game && st.restoring) {
    return <section className="page play-setup"><p className="muted" role="status" data-testid="play-restoring">Procurando a partida em andamento…</p></section>;
  }

  if (!st.game) {
    const custom = tc === 'custom' ? parseCustom(min, inc) : null;
    const control: TimeControl | null = tc === 'none' ? null : custom ? (custom.ok ? custom.control : null) : timeControlById(tc);
    const invalid = custom !== null && !custom.ok;
    return (
      <section className="page play-setup">
        <h1>Jogar contra o computador</h1>
        {st.resumeNote && <p className="notice" role="alert" data-testid="resume-note">{st.resumeNote}</p>}
        <div className="card setup">
          <h2>Sua cor</h2>
          <div className="seg" role="radiogroup" aria-label="Sua cor">
            {([['w', 'Brancas'], ['b', 'Pretas'], ['sorteio', 'Sortear']] as const).map(([v, l]) =>
              <button key={v} role="radio" aria-checked={color === v} className={color === v ? 'on' : ''} onClick={() => pick(setColor)(v)} data-color={v}>{l}</button>)}
          </div>
          <h2><Icon name="relogio" size={18} /> Tempo</h2>
          <TimePicker tc={tc} setTc={pick(setTc)} min={min} setMin={pick(setMin)} inc={inc} setInc={pick(setInc)} error={custom && !custom.ok ? custom.error : null} />
          <p className="muted sm tc-desc" data-testid="tc-desc">{invalid ? 'Corrija o tempo personalizado para começar.' : describe(control)}</p>
          <h2>Nível do computador <span className="badge">provisório</span></h2>
          <div className="levels" role="radiogroup" aria-label="Nível">
            {LEVELS.map((l) => (
              <button key={l.id} role="radio" aria-checked={level === l.id} className={'level' + (level === l.id ? ' on' : '')} onClick={() => pick(setLevel)(l.id)} data-level={l.id}>
                <b>{l.label}</b><small>{l.description}</small>
              </button>
            ))}
          </div>
          <p className="muted sm">Os níveis serão calibrados na Fase 5 para jogar de forma mais humana.</p>
          <button className="btn primary big" disabled={invalid} onClick={() => {
            Object.assign(lastSetup, { color, level, tc, min, inc });
            void savePlaySetup({ color, level, tc, min, inc });
            startGame(color, level, control); window.scrollTo(0, 0);
          }} data-testid="start-game">Começar partida{control ? ` · ${control.label}` : ''}</button>
        </div>
      </section>
    );
  }

  const { s, user, level: lv, bottom, id } = st.game;
  const status = s.status();
  const paused = !!st.paused;
  const yourTurn = !status && !paused && s.turn === user && !st.thinking;
  const top: 'w' | 'b' = bottom === 'w' ? 'b' : 'w';
  const nameOf = (side: 'w' | 'b') => (side === user ? 'Você' : `Stockfish 18 · ${lv.label}`);
  const flaggedUser = status?.reason?.startsWith('timeout') && s.flagged === user;
  const statusText = status
    ? `${RESULT_TEXT[status.result] ?? status.result} por ${REASONS[status.reason] ?? status.reason}`
    : paused ? 'Partida pausada'
    : st.thinking ? 'Computador pensando…' : s.turn === user ? (s.inCheck() ? 'Sua vez — você está em xeque!' : 'Sua vez') : 'Vez do computador';
  const endNote = !status ? null
    : status.reason === 'timeout' ? (flaggedUser ? 'Seu tempo acabou. Experimente um controle com mais tempo ou com incremento.' : 'O tempo do computador acabou — vitória sua!')
    : status.reason === 'timeout-insufficient' ? (flaggedUser ? 'Seu tempo acabou, mas o computador não tinha peças para dar mate: empate.' : 'O tempo do computador acabou, mas você não tinha peças para dar mate: empate.')
    : status.result === '1/2-1/2' ? 'Boa partida!' : (status.result === '1-0') === (user === 'w') ? 'Parabéns, você venceu!' : 'Não foi desta vez. Veja na análise onde a partida mudou.';

  return (
    <section className={'page board-page play' + (clock ? ' with-clock' : '')}>
      <div className="board-col">
        <PlayerBar side={top} name={nameOf(top)} clock={clock} now={now} place="top" turn={!status && s.turn === top} />
        <div className="board-holder">
          <Board fen={s.fen} bottom={bottom} moves={yourTurn ? s.legalMoves() : []} movable={yourTurn ? user : 'none'}
            lastMove={s.lastMove()} checkSquare={s.checkSquare()} onMove={userMove} label="Tabuleiro da partida" />
          {paused && (
            <div className="pause-cover" data-testid="pause-cover">
              <b>Partida pausada</b>
              <button className="btn primary" onClick={resume} data-testid="resume"><Icon name="play" /> Continuar</button>
            </div>
          )}
        </div>
        <PlayerBar side={bottom} name={nameOf(bottom)} clock={clock} now={now} place="bottom" turn={!status && s.turn === bottom} />
      </div>
      <aside className="side">
        <div className={'card status-card' + (status ? ' ended' : '')} role="status" aria-live="polite" data-testid="game-status">
          <b>{statusText}</b>
          {st.resumeNote && <p className="sm resume-note" data-testid="resume-note">{st.resumeNote}</p>}
          {endNote && <p className="sm" data-testid="end-note">{endNote}</p>}
          {clock && !status && s.plies.length < 2 && <p className="sm muted" data-testid="clock-hint">O relógio começa depois do primeiro lance de cada lado.</p>}
          {st.drawNote && <p className="sm" data-testid="draw-note">{st.drawNote}</p>}
          {st.error && <p className="sm bad">{st.error} <button className="btn" onClick={retry}>Tentar de novo</button></p>}
          <p className="sm muted tc-tag" data-testid="tc-tag"><Icon name="relogio" size={14} /> {controlLabel(clock?.control ?? null)}</p>
        </div>
        <MoveList startFen={s.startFen} moves={s.plies.map((p) => ({ san: p.san }))} current={s.plies.length} />
        <div className="toolbar">
          {!clock && <button className="btn" onClick={undo} disabled={st.thinking || paused || s.plies.length === 0} data-testid="undo"><Icon name="desfazer" /> Desfazer</button>}
          {!clock && !status && (paused
            ? <button className="btn" onClick={resume} data-testid="pause"><Icon name="play" /> Continuar</button>
            : <button className="btn" onClick={pause} data-testid="pause"><Icon name="pausa" /> Pausar</button>)}
          <button className="btn" onClick={flip} data-testid="flip"><Icon name="virar" /> Virar</button>
          {!status && <button className="btn" onClick={offerDraw} disabled={st.thinking || paused} data-testid="offer-draw">½ Oferecer empate</button>}
          {!status && <button className="btn" onClick={resign} data-testid="resign"><Icon name="bandeira" /> Abandonar</button>}
          <button className="btn" onClick={() => void setSoundsEnabled(!sound)} aria-pressed={sound} data-testid="sound-toggle" title={sound ? 'Desligar sons' : 'Ligar sons'}>
            <Icon name={sound ? 'somOn' : 'somOff'} /> {sound ? 'Sons ligados' : 'Sons desligados'}
          </button>
          <button className="btn" onClick={closeGame} data-testid="new-game"><Icon name="mais" /> Nova partida</button>
        </div>
        {s.plies.length > 0 && <button className="btn primary" onClick={() => { void persist().then(() => go('analisar', { jogo: id })); }} data-testid="analyze-game"><Icon name="analisar" /> Analisar esta partida</button>}
        {s.plies.length > 0 && <PgnExport label="Exportar PGN" build={exportPlayed} testId="play-export" />}
      </aside>
    </section>
  );
}
