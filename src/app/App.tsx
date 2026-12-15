// Casca do app: menu e telas. Na Fase 2 as telas são provisórias; o painel "Diagnóstico"
// mostra que o motor e o armazenamento novos funcionam. As telas reais chegam nas Fases 3 a 8.
import { useEffect, useState } from 'react';
import { getEngine, initStorage, storage } from './services.ts';
import { START_FEN } from '../modules/rules/index.ts';
import { formatScore } from '../modules/engine/uci.ts';
import { StorageFullError, StorageUnavailableError, onDbBlocked, type GameRecord } from '../modules/storage/index.ts';
import type { MigrationReport } from '../modules/storage/index.ts';
import { registerPwa } from './pwa.ts';

type View = 'inicio' | 'jogar' | 'analisar' | 'aprender' | 'historico' | 'perfil' | 'config';
const MENU: { id: View; label: string; fase: string }[] = [
  { id: 'inicio', label: 'Início', fase: '' },
  { id: 'jogar', label: 'Jogar', fase: 'Fases 3 e 4' },
  { id: 'analisar', label: 'Analisar', fase: 'Fase 6' },
  { id: 'aprender', label: 'Aprender', fase: 'Fase 7' },
  { id: 'historico', label: 'Histórico', fase: 'Fase 8' },
  { id: 'perfil', label: 'Perfil', fase: 'Fase 8' },
  { id: 'config', label: 'Configurações', fase: 'Fase 9' }
];

interface EngineState { status: 'carregando' | 'pronto' | 'erro'; name?: string; detail?: string }
interface StorageState { status: 'carregando' | 'pronto' | 'erro'; migration?: MigrationReport; games?: number; space?: storage.SpaceInfo | null; detail?: string }

export function App() {
  const [view, setView] = useState<View>('inicio');
  const [eng, setEng] = useState<EngineState>({ status: 'carregando' });
  const [st, setSt] = useState<StorageState>({ status: 'carregando' });
  const [notice, setNotice] = useState<string | null>(null);
  const [update, setUpdate] = useState<(() => void) | null>(null);
  const [dbBlocked, setDbBlocked] = useState(false);

  useEffect(() => onDbBlocked(setDbBlocked), []);

  useEffect(() => { void registerPwa((apply) => setUpdate(() => apply)); }, []);

  useEffect(() => {
    let alive = true;
    const engine = getEngine();
    engine.start()
      .then(async (name) => {
        const r = await engine.search({ startFen: START_FEN, moves: [] }, { movetimeMs: 800, multipv: 1 });
        if (alive) setEng({ status: 'pronto', name, detail: `melhor lance ${r.bestmove} · ${formatScore(r.lines[0]?.score ?? {})} · profundidade ${r.depth} em ${r.ms} ms` });
      })
      .catch((e: Error) => alive && setEng({ status: 'erro', detail: e.message }));
    initStorage()
      .then(async (migration) => alive && setSt({ status: 'pronto', migration, games: (await storage.listGames()).length, space: await storage.spaceInfo() }))
      .catch((e: Error) => alive && setSt({ status: 'erro', detail: e.message }));
    return () => { alive = false; };
  }, []);

  async function saveTestGame() {
    const g: GameRecord = { kind: 'game', id: 'teste-' + Date.now(), date: Date.now(), startFen: START_FEN, moves: [{ uci: 'e2e4', san: 'e4' }], userColor: 'w', result: '*' };
    try {
      const { lowSpace } = await storage.saveGame(g);
      const space = await storage.spaceInfo();
      setSt((s) => ({ ...s, games: (s.games ?? 0) + 1, space }));
      setNotice(lowSpace ? 'Partida de teste salva. Atenção: o espaço do aparelho está quase acabando; faça um backup.' : 'Partida de teste salva.');
    } catch (e) {
      setNotice(e instanceof StorageFullError ? 'Sem espaço no aparelho: a partida não foi salva. Faça um backup e apague partidas antigas.'
        : e instanceof StorageUnavailableError ? e.message
        : 'Erro ao salvar: ' + (e as Error).message);
    }
  }

  const page = MENU.find((m) => m.id === view)!;
  return (
    <div className="shell">
      <nav className="menu" aria-label="Menu principal">
        <div className="brand">Professor de Xadrez <span className="tag">2.0 · em construção</span></div>
        {MENU.map((m) => (
          <button key={m.id} className={m.id === view ? 'item on' : 'item'} onClick={() => setView(m.id)} aria-current={m.id === view ? 'page' : undefined}>{m.label}</button>
        ))}
      </nav>
      <main className="content">
        {dbBlocked && <p className="notice" role="alert" data-testid="db-blocked">O app está aberto em outra aba com uma versão diferente. Feche as outras abas para continuar.</p>}
        {st.space?.nearlyFull && <p className="notice" role="alert" data-testid="low-space">Espaço quase acabando neste aparelho ({st.space.freeMB.toFixed(0)} MB livres). Faça um backup e apague partidas antigas.</p>}
        {update && <p className="notice" role="alert">Há uma versão nova do app. <button className="btn" onClick={update}>Atualizar agora</button></p>}
        {view === 'inicio' ? (
          <section>
            <h1>Diagnóstico da nova arquitetura</h1>
            <p className="muted">Fase 2: esta tela confirma que as fundações funcionam neste aparelho. A interface definitiva vem na Fase 3.</p>
            <div className="cards">
              <article className="card" data-testid="engine-card">
                <h2>Motor (Stockfish 18)</h2>
                <p className={'status ' + eng.status}>{eng.status === 'pronto' ? `Pronto: ${eng.name}` : eng.status === 'erro' ? 'Falhou' : 'Carregando…'}</p>
                {eng.detail && <p className="sm" data-testid="engine-detail">{eng.detail}</p>}
                <p className="sm muted">Calculado pelo Stockfish no seu aparelho · nível do aparelho: {getEngine().limits.tier}</p>
              </article>
              <article className="card" data-testid="storage-card">
                <h2>Armazenamento (IndexedDB)</h2>
                <p className={'status ' + st.status}>{st.status === 'pronto' ? `Pronto: ${st.games} partida(s) salvas` : st.status === 'erro' ? 'Falhou' : 'Carregando…'}</p>
                {st.migration && <p className="sm" data-testid="migration">{st.migration.done ? `Dados da versão 6 copiados: ${st.migration.games} partidas${st.migration.progress ? ', progresso da Academia' : ''}${st.migration.settings ? ', configurações' : ''}.` : 'Migração da versão 6 já feita anteriormente.'}{st.migration.warnings.length ? ` Avisos: ${st.migration.warnings.join('; ')}` : ''}</p>}
                {st.space && <p className="sm">Espaço: {st.space.usedMB.toFixed(1)} MB usados de {Math.round(st.space.quotaMB)} MB{st.space.persisted ? ' · protegido contra limpeza automática' : ''}</p>}
                {st.detail && <p className="sm">{st.detail}</p>}
                <button className="btn" onClick={saveTestGame} disabled={st.status !== 'pronto'}>Salvar partida de teste</button>
              </article>
            </div>
            {notice && <p className="notice" role="status">{notice}</p>}
          </section>
        ) : (
          <section>
            <h1>{page.label}</h1>
            <p className="muted">Esta tela será construída na {page.fase}. Enquanto isso, a versão atual continua em brunnomaciell2013.github.io/xadrez.</p>
          </section>
        )}
      </main>
    </div>
  );
}
