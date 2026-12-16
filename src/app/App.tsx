// Casca do app: menu (lateral no computador, barra inferior no celular), avisos gerais e as telas.
import { useEffect, useState } from 'react';
import { initStorage, storage } from './services.ts';
import { StorageFullError, StorageUnavailableError, onDbBlocked, type GameRecord } from '../modules/storage/index.ts';
import type { MigrationReport } from '../modules/storage/index.ts';
import { registerPwa } from './pwa.ts';
import { useRoute, type View } from './router.ts';
import { applyTheme, loadTheme, quickTheme, saveTheme, THEME_LABEL, type ThemeChoice } from './theme.ts';
import { Icon } from '../modules/ui/index.ts';
import { Home } from './screens/Home.tsx';
import { setPlaySaver, restoreActiveGame } from './playStore.ts';
import { Play } from './screens/Play.tsx';
import { Analyze } from './screens/Analyze.tsx';
import { Soon } from './screens/Soon.tsx';
import { History } from './screens/History.tsx';
import { Settings } from './screens/Settings.tsx';
import { START_FEN } from '../modules/rules/index.ts';

const MENU: { id: View; label: string; icon: string; fase?: string }[] = [
  { id: 'inicio', label: 'Início', icon: 'inicio' },
  { id: 'jogar', label: 'Jogar', icon: 'jogar' },
  { id: 'analisar', label: 'Analisar', icon: 'analisar' },
  { id: 'aprender', label: 'Aprender', icon: 'aprender', fase: 'Fase 7' },
  { id: 'historico', label: 'Histórico', icon: 'historico' },          // etapa 4F: Minhas partidas (estatísticas: Fase 8)
  { id: 'perfil', label: 'Perfil', icon: 'perfil', fase: 'Fase 8' },
  { id: 'config', label: 'Configurações', icon: 'config' }            // etapa 4F: tema, sons e nome (o resto: Fase 9)
];
/** no celular a barra inferior mostra só os 5 principais */
const MOBILE = new Set<View>(['inicio', 'jogar', 'analisar', 'aprender', 'historico']);

export interface StorageState { status: 'carregando' | 'pronto' | 'erro'; migration?: MigrationReport; games?: number; space?: storage.SpaceInfo | null; detail?: string }

export function App() {
  const route = useRoute();
  const [st, setSt] = useState<StorageState>({ status: 'carregando' });
  const [notice, setNotice] = useState<string | null>(null);
  const [update, setUpdate] = useState<(() => void) | null>(null);
  const [dbBlocked, setDbBlocked] = useState(false);
  const [theme, setTheme] = useState<ThemeChoice>(quickTheme);       // 4F: sem piscar o tema errado ao abrir

  useEffect(() => onDbBlocked(setDbBlocked), []);
  useEffect(() => { void registerPwa((apply) => setUpdate(() => apply)); }, []);
  useEffect(() => { applyTheme(theme); }, [theme]);
  // ao trocar de tela, começa do topo (etapa 3F: no celular a tela continuava rolada)
  useEffect(() => { window.scrollTo(0, 0); }, [route.view, route.key]);
  // avisos somem sozinhos depois de 5 s (etapa 3F)
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(null), 5000); return () => clearTimeout(t); }, [notice]);
  useEffect(() => { setPlaySaver(saveGame); });

  useEffect(() => {
    let alive = true;
    initStorage()
      .then(async (migration) => {
        void restoreActiveGame();                          // etapa 4D: retoma a partida que estava em andamento
        if (!alive) return;
        setSt({ status: 'pronto', migration, games: (await storage.listGames()).length, space: await storage.spaceInfo() });
        setTheme(await loadTheme());
      })
      .catch((e: Error) => { void restoreActiveGame(); if (alive) setSt({ status: 'erro', detail: e.message }); });
    return () => { alive = false; };
  }, []);

  /**
   * Salva uma partida e trata falta de espaço e navegador sem armazenamento.
   * Etapa 4D: com `active`, grava junto (na mesma transação) a partida em andamento, para retomar ao reabrir.
   * Devolve 'stale' se outra aba/janela já gravou algo mais novo (nada é gravado por cima).
   */
  async function saveGame(g: GameRecord | null, quiet = false, active?: storage.ActiveLike): Promise<boolean | 'stale'> {
    try {
      let lowSpace: boolean;
      if (active) {
        const r = await storage.saveActiveGame(active, g);
        if (!r.ok) return 'stale';
        lowSpace = r.lowSpace;
      } else if (g) ({ lowSpace } = await storage.saveGame(g));
      else return true;
      if (!g && !lowSpace) return true;                    // só o retrato da partida em andamento: nada muda na contagem
      const space = await storage.spaceInfo();
      const games = (await storage.listGames()).length;   // etapa 3F: contagem sempre atualizada
      setSt((s) => ({ ...s, games, space }));
      if (lowSpace) setNotice('Partida salva. Atenção: o espaço do aparelho está quase acabando; faça um backup.');
      else if (!quiet) setNotice('Partida salva.');
      return true;
    } catch (e) {
      setNotice(e instanceof StorageFullError ? 'Sem espaço no aparelho: a partida não foi salva. Faça um backup e apague partidas antigas.'
        : e instanceof StorageUnavailableError ? e.message
        : 'Erro ao salvar: ' + (e as Error).message);
      return false;
    }
  }

  async function saveTestGame() {
    const g: GameRecord = { kind: 'game', id: 'teste-' + Date.now(), date: Date.now(), startFen: START_FEN, moves: [{ uci: 'e2e4', san: 'e4' }], userColor: 'w', result: '*' };
    await saveGame(g);
  }

  function chooseTheme(next: ThemeChoice) { setTheme(next); void saveTheme(next); }
  function cycleTheme() { chooseTheme(theme === 'auto' ? 'escuro' : theme === 'escuro' ? 'claro' : 'auto'); }

  /** etapa 4F: depois de apagar em "Minhas partidas", atualiza a contagem e o espaço do Início */
  async function refreshCount() {
    try { const games = (await storage.listGames()).length; const space = await storage.spaceInfo(); setSt((s) => ({ ...s, games, space })); } catch { /* segue */ }
  }

  const page = MENU.find((m) => m.id === route.view)!;
  return (
    <div className="shell" data-view={route.view}>
      <nav className="menu" aria-label="Menu principal">
        <div className="brand"><span className="brand-mark" aria-hidden="true">♞</span><span>Professor de Xadrez<span className="tag">2.0 · em construção</span></span></div>
        {MENU.map((m) => (
          <a key={m.id} href={'#/' + m.id} className={'item' + (m.id === route.view ? ' on' : '') + (MOBILE.has(m.id) ? '' : ' desk-only')} aria-current={m.id === route.view ? 'page' : undefined}>
            <Icon name={m.icon} /><span>{m.label}</span>
          </a>
        ))}
        <button className="item theme-btn desk-only" onClick={cycleTheme} aria-label={'Tema: ' + theme}>
          <Icon name={theme === 'claro' ? 'sol' : 'lua'} /><span>Tema: {THEME_LABEL[theme]}</span>
        </button>
      </nav>
      <main className="content">
        {dbBlocked && <p className="notice" role="alert" data-testid="db-blocked">O app está aberto em outra aba com uma versão diferente. Feche as outras abas para continuar.</p>}
        {st.space?.nearlyFull && <p className="notice" role="alert" data-testid="low-space">Espaço quase acabando neste aparelho ({st.space.freeMB.toFixed(0)} MB livres). Faça um backup e apague partidas antigas.</p>}
        {update && <p className="notice" role="alert">Há uma versão nova do app. <button className="btn" onClick={update}>Atualizar agora</button></p>}
        {route.view === 'inicio' && <Home st={st} onSaveTest={saveTestGame} onTheme={cycleTheme} theme={theme} />}
        {route.view === 'jogar' && <Play />}
        {route.view === 'analisar' && <Analyze key={route.key} gameId={route.params.get('jogo')} fen={route.params.get('fen')} importar={route.params.get('importar') === '1'} />}
        {route.view === 'historico' && <History key={route.key} onChanged={() => void refreshCount()} />}
        {route.view === 'config' && <Settings theme={theme} onTheme={chooseTheme} />}
        {page.fase && <Soon label={page.label} fase={page.fase} />}
        {notice && <p className="notice toast" role="status" onClick={() => setNotice(null)}>{notice}</p>}
      </main>
    </div>
  );
}

