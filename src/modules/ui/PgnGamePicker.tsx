// Etapa 4E: lista das partidas de um arquivo PGN para escolher qual abrir.
import { useState } from 'react';
import type { PgnGame } from '../pgn/index.ts';

const PAGE = 100;
const RESULT: Record<string, string> = { '1-0': '1-0', '0-1': '0-1', '1/2-1/2': '½-½', '*': 'sem resultado' };

export function PgnGamePicker({ games, truncated, fileName, onOpen, onCancel }: { games: PgnGame[]; truncated: boolean; fileName: string; onOpen: (g: PgnGame) => void; onCancel: () => void }) {
  const [shown, setShown] = useState(PAGE);
  const [q, setQ] = useState('');
  const ok = games.filter((g) => g.status === 'ok').length, partial = games.filter((g) => g.status === 'partial').length, bad = games.length - ok - partial;
  const term = q.trim().toLowerCase();
  const list = term ? games.filter((g) => `${g.tags.White ?? ''} ${g.tags.Black ?? ''} ${g.tags.Event ?? ''} ${g.tags.Date ?? ''}`.toLowerCase().includes(term)) : games;
  return (
    <div className="card pgn-picker" data-testid="pgn-picker">
      <h2 className="title-sm">{fileName}: {games.length} partidas</h2>
      <p className="sm" data-testid="pgn-picker-summary">{ok} sem problemas{partial ? ` · ${partial} danificada(s) (abrem até o ponto do problema)` : ''}{bad ? ` · ${bad} inválida(s)` : ''}.{truncated ? ` O arquivo tinha mais partidas; só as ${games.length} primeiras foram lidas.` : ''}</p>
      {games.length > 8 && <input className="pgn-search" type="search" placeholder="Procurar jogador, evento ou data" value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} aria-label="Procurar partida" />}
      <ol className="pgn-list">
        {list.slice(0, shown).map((g) => {
          const title = `${g.tags.White ?? '?'} × ${g.tags.Black ?? '?'}`;
          return (
            <li key={g.index}>
              <button className={'pgn-item ' + g.status} disabled={g.status === 'invalid'} onClick={() => onOpen(g)} data-testid={`pgn-game-${g.index}`} title={g.error ?? undefined}>
                <b>{g.index}. {title}</b>
                <small>{[g.tags.Event && g.tags.Event !== '?' ? g.tags.Event : null, g.tags.Date && !g.tags.Date.includes('?') ? g.tags.Date : null, RESULT[g.result] ?? g.result, `${g.moves.length} lances`].filter(Boolean).join(' · ')}</small>
                {g.status !== 'ok' && <small className="bad">{g.status === 'invalid' ? 'Inválida: ' : 'Danificada: '}{g.error}</small>}
              </button>
            </li>
          );
        })}
      </ol>
      {list.length > shown && <button className="btn" onClick={() => setShown(shown + PAGE)}>Mostrar mais ({list.length - shown})</button>}
      <button className="btn" onClick={onCancel} data-testid="pgn-picker-cancel">Fechar a lista</button>
    </div>
  );
}
