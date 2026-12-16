// Tela HISTÓRICO → "Minhas partidas" (etapa 4F).
// Lista as partidas guardadas no aparelho (as jogadas aqui e as importadas de PGN), da mais nova para a mais antiga,
// com data, adversário, resultado, controle de tempo e número de lances. Cada uma: Analisar, Exportar e Apagar
// (com confirmação). A partida aberta na tela Jogar não pode ser apagada. "Exportar todas" fica aqui (decisão da 4E).
// Estatísticas, filtros e perfil: Fase 8.
import { useEffect, useState } from 'react';
import { storage } from '../services.ts';
import { historyRows, exportable, PAGE_SIZE, type HistoryRow } from '../../modules/history/index.ts';
import { pgnFileName, writeRecord, writeRecords, fileNameFor } from '../../modules/pgn/index.ts';
import type { GameRecord } from '../../modules/storage/index.ts';
import { Icon } from '../../modules/ui/index.ts';
import { PgnExport } from '../PgnExport.tsx';
import { go } from '../router.ts';
import { getPlayState, subscribePlay } from '../playStore.ts';
import { pgnOptions } from '../prefs.ts';

/** avisa as outras abas que a lista mudou (BroadcastChannel é do navegador, funciona sem internet) */
const CHANNEL = 'xadrez-historico';
function announceChange(): void { try { const c = new BroadcastChannel(CHANNEL); c.postMessage('mudou'); c.close(); } catch { /* sem canal */ } }

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const shownDate = (ms: number) => new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const activeId = () => getPlayState().game?.id ?? null;

type Load = { status: 'carregando' } | { status: 'pronto'; games: GameRecord[] } | { status: 'erro'; detail: string };

export function History({ onChanged }: { onChanged?: () => void }) {
  const [load, setLoad] = useState<Load>({ status: 'carregando' });
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [active, setActive] = useState(activeId);

  async function refresh() {
    try { setLoad({ status: 'pronto', games: await storage.listGames() }); }
    catch (e) { setLoad({ status: 'erro', detail: (e as Error).message }); }
  }

  useEffect(() => {
    void refresh();
    // outras abas: partida jogada (canal da partida) ou lista mudada (apagar/importar)
    const chans: BroadcastChannel[] = [];
    for (const name of [CHANNEL, 'xadrez-partida']) {
      try { const c = new BroadcastChannel(name); c.addEventListener('message', () => void refresh()); chans.push(c); } catch { /* sem canal */ }
    }
    const vis = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', vis);
    const unsub = subscribePlay(() => { const id = activeId(); setActive((a) => (a === id ? a : id)); });
    return () => { chans.forEach((c) => c.close()); document.removeEventListener('visibilitychange', vis); unsub(); };
  }, []);
  // a partida da tela Jogar ganhou lance ou terminou: atualiza a lista
  useEffect(() => { void refresh(); }, [active]);

  const games = load.status === 'pronto' ? load.games : [];
  const rows = historyRows(games, active);
  const byId = new Map(games.map((g) => [g.id, g]));

  async function remove(row: HistoryRow) {
    setMsg(null);
    if (row.id === activeId()) { setConfirm(null); setMsg('Esta partida está aberta na tela Jogar. Para apagá-la, toque em “Nova partida” no Jogar e volte aqui.'); return; }
    try {
      const r = await storage.deleteSavedGame(row.id);
      if (!r.ok) setMsg(r.reason === 'active' ? 'Esta partida está aberta na tela Jogar. Para apagá-la, toque em “Nova partida” no Jogar e volte aqui.' : 'Esta partida já tinha sido apagada.');
      else setMsg('Partida apagada.');
    } catch (e) { setMsg('Não foi possível apagar: ' + (e as Error).message); }
    setConfirm(null);
    await refresh();
    announceChange();
    onChanged?.();
  }

  async function exportOne(id: string): Promise<{ text: string; name: string } | { error: string }> {
    const g = byId.get(id) ?? await storage.getGame(id);
    if (!g) return { error: 'Esta partida não existe mais neste aparelho.' };
    const d = new Date(g.date), p = (n: number) => String(n).padStart(2, '0');
    const name = g.source === 'pgn' ? fileNameFor({ headers: g.headers, date: g.date }) : pgnFileName(`partida-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}h${p(d.getMinutes())}`);
    return { text: writeRecord(g, await pgnOptions()), name };
  }

  async function exportAll(): Promise<{ text: string; name: string } | { error: string }> {
    const all = exportable(await storage.listGames());
    if (!all.length) return { error: 'Ainda não há partidas guardadas neste aparelho.' };
    return { text: writeRecords(all, await pgnOptions()), name: pgnFileName(`minhas-partidas-${today()}`) };
  }

  return (
    <section className="page history" data-testid="history">
      <h1>Minhas partidas</h1>
      <p className="muted">As partidas ficam guardadas só neste aparelho. Estatísticas e filtros chegam na Fase 8.</p>
      <div className="history-actions">
        <PgnExport label="Exportar todas as partidas" build={exportAll} testId="pgn-export-all" />
        <button className="btn" onClick={() => go('analisar', { importar: '1' })} data-testid="history-import"><Icon name="abrir" /> Importar PGN</button>
      </div>
      {msg && <p className="notice sm" role="status" data-testid="history-msg">{msg}</p>}
      {load.status === 'carregando' && <p className="muted" role="status">Carregando as partidas…</p>}
      {load.status === 'erro' && <p className="notice" role="alert">Não foi possível ler as partidas deste aparelho: {load.detail}</p>}
      {load.status === 'pronto' && rows.length === 0 && (
        <div className="card" data-testid="history-empty">
          <p>Nenhuma partida guardada ainda.</p>
          <button className="btn primary" onClick={() => go('jogar')}><Icon name="jogar" /> Jogar uma partida</button>
        </div>
      )}
      {rows.length > 0 && <p className="sm muted" data-testid="history-count">{rows.length === 1 ? '1 partida' : `${rows.length} partidas`}</p>}
      <ul className="history-list" data-testid="history-list">
        {rows.slice(0, limit).map((r) => (
          <li key={r.id} className={'card game-row ' + r.outcome} data-testid="history-row" data-id={r.id} data-outcome={r.outcome}>
            <div className="game-head">
              <span className={'result-tag ' + r.outcome} data-testid="row-result">{r.resultText}</span>
              <b className="game-opp" data-testid="row-opponent">{r.opponent}</b>
            </div>
            <p className="sm muted game-meta" data-testid="row-meta">
              {shownDate(r.date)} · <Icon name="relogio" size={13} /> {r.control} · {r.moves === 1 ? '1 lance' : `${r.moves} lances`}
              {r.reasonText && <> · {r.reasonText}</>}
              {r.source === 'pgn' && <> · importada</>}
              {r.source === 'app' && <> · você de {r.userColor === 'b' ? 'pretas' : 'brancas'}</>}
            </p>
            <div className="game-actions">
              {r.outcome === 'andamento'
                ? <button className="btn primary" onClick={() => go('jogar')} data-testid="row-continue"><Icon name="jogar" /> Continuar</button>
                : <button className="btn" onClick={() => go('analisar', { jogo: r.id })} data-testid="row-analyze"><Icon name="analisar" /> Analisar</button>}
              <PgnExport label="Exportar" build={() => exportOne(r.id)} testId="row-export" />
              {confirm === r.id ? (
                <span className="confirm" role="group" aria-label="Confirmar exclusão" data-testid="row-confirm">
                  <span className="sm">Apagar esta partida? Não dá para desfazer.</span>
                  <button className="btn danger" onClick={() => void remove(r)} data-testid="row-delete-yes"><Icon name="lixeira" /> Apagar</button>
                  <button className="btn" onClick={() => setConfirm(null)} data-testid="row-delete-no">Cancelar</button>
                </span>
              ) : (
                <button className="btn" onClick={() => { setMsg(null); setConfirm(r.id); }} disabled={r.id === active} title={r.id === active ? 'Aberta na tela Jogar' : undefined} data-testid="row-delete"><Icon name="lixeira" /> Apagar</button>
              )}
            </div>
            {r.id === active && <p className="sm muted" data-testid="row-active-note">Aberta na tela Jogar: para apagar, toque antes em “Nova partida” lá.</p>}
          </li>
        ))}
      </ul>
      {rows.length > limit && (
        <button className="btn" onClick={() => setLimit((l) => l + PAGE_SIZE)} data-testid="history-more">Mostrar mais ({rows.length - limit} restantes)</button>
      )}
    </section>
  );
}
