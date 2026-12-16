// Tela inicial: atalhos para Jogar, Analisar e Aprender, a última partida e o estado do aparelho.
import { useEffect, useState } from 'react';
import { getEngine, storage } from '../services.ts';
import { START_FEN } from '../../modules/rules/index.ts';
import { formatScore } from '../../modules/engine/uci.ts';
import { Icon } from '../../modules/ui/index.ts';
import { go } from '../router.ts';
import type { StorageState } from '../App.tsx';
import type { GameRecord } from '../../modules/storage/index.ts';
import type { ThemeChoice } from '../theme.ts';
import { isTestMode } from '../testHooks.ts';
import { getPlayState, subscribePlay } from '../playStore.ts';
import { fullMoves } from '../../modules/history/index.ts';

interface EngineState { status: 'carregando' | 'pronto' | 'erro'; name?: string; detail?: string }

// Etapa 3F: o diagnóstico do motor roda UMA vez por sessão (antes, a cada visita ao Início,
// ocupando o motor por 0,8 s).
let diagnosis: Promise<EngineState> | null = null;
function diagnose(): Promise<EngineState> {
  if (!diagnosis) {
    const engine = getEngine();
    diagnosis = engine.start()
      .then(async (name) => {
        const r = await engine.search({ startFen: START_FEN, moves: [] }, { movetimeMs: 800, multipv: 1 });
        return { status: 'pronto' as const, name, detail: `melhor lance ${r.bestmove} · ${formatScore(r.lines[0]?.score ?? {})} · profundidade ${r.depth} em ${r.ms} ms` };
      })
      .catch((e: Error) => { diagnosis = null; return { status: 'erro' as const, detail: e.message }; });
  }
  return diagnosis;
}
const RESULT: Record<string, string> = { '1-0': 'vitória das brancas', '0-1': 'vitória das pretas', '1/2-1/2': 'empate', '*': 'em andamento' };

export function Home({ st, onSaveTest, onTheme, theme }: { st: StorageState; onSaveTest: () => void; onTheme: () => void; theme: ThemeChoice }) {
  const [eng, setEng] = useState<EngineState>({ status: 'carregando' });
  const [last, setLast] = useState<GameRecord | null>(null);
  // etapa 4D: se há partida em andamento (inclusive retomada ao abrir o app), o botão Jogar leva de volta a ela
  const [ongoing, setOngoing] = useState(() => { const g = getPlayState().game; return !!g && !g.s.status(); });
  useEffect(() => subscribePlay(() => { const g = getPlayState().game; setOngoing(!!g && !g.s.status()); }), []);

  useEffect(() => {
    let alive = true;
    void diagnose().then((r) => { if (alive) setEng(r); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (st.status !== 'pronto') return;
    storage.listGames().then((g) => setLast(g.filter((x) => !x.id.startsWith('teste-') && x.source !== 'pgn').at(-1) ?? null)).catch(() => undefined);
  }, [st.status, st.games]);

  return (
    <section className="page home">
      <header className="hero">
        <h1>Bem-vindo ao Professor de Xadrez</h1>
        <p className="muted">Jogue contra o Stockfish 18, analise as suas partidas e aprenda com cada lance. Tudo no seu aparelho, gratuito e sem internet.</p>
      </header>
      <div className="actions">
        <button className="action primary" onClick={() => go('jogar')} data-testid="go-play"><Icon name="jogar" size={28} /><span><b>{ongoing ? 'Continuar partida' : 'Jogar'}</b><small>{ongoing ? 'Você tem uma partida em andamento' : 'Partida contra o computador'}</small></span></button>
        <button className="action" onClick={() => go('analisar')} data-testid="go-analyze"><Icon name="analisar" size={28} /><span><b>Analisar</b><small>Tabuleiro com o Stockfish</small></span></button>
        <button className="action" onClick={() => go('aprender')}><Icon name="aprender" size={28} /><span><b>Aprender</b><small>Aulas e exercícios (em breve)</small></span></button>
      </div>
      {last && (
        <article className="card last-game" data-testid="last-game">
          <h2>Última partida</h2>
          <p className="sm">{new Date(last.date).toLocaleString('pt-BR')} · {fullMoves(last.moves.length)} lances · {RESULT[last.result ?? '*'] ?? last.result}</p>
          <button className="btn" onClick={() => go('analisar', { jogo: last.id })}>Analisar esta partida</button>
        </article>
      )}
      <h2 className="section-title">Estado do aparelho</h2>
      <div className="cards">
        <article className="card" data-testid="engine-card">
          <h2>Motor (Stockfish 18)</h2>
          <p className={'status ' + eng.status}>{eng.status === 'pronto' ? `Pronto: ${eng.name}` : eng.status === 'erro' ? 'Falhou' : 'Carregando…'}</p>
          {eng.detail && <p className="sm" data-testid="engine-detail">{eng.detail}</p>}
          <p className="sm muted">Calculado no seu aparelho · nível do aparelho: {({ basico: 'básico', medio: 'médio', forte: 'forte' } as Record<string, string>)[getEngine().limits.tier]}</p>
        </article>
        <article className="card" data-testid="storage-card">
          <h2>Armazenamento</h2>
          <p className={'status ' + st.status}>{st.status === 'pronto' ? `Pronto: ${st.games} partida(s) salvas` : st.status === 'erro' ? 'Falhou' : 'Carregando…'}</p>
          {st.migration && <p className="sm" data-testid="migration">{st.migration.done ? `Dados da versão 6 copiados: ${st.migration.games} partidas${st.migration.progress ? ', progresso da Academia' : ''}${st.migration.settings ? ', configurações' : ''}.` : 'Migração da versão 6 já feita anteriormente.'}{st.migration.warnings.length ? ` Avisos: ${st.migration.warnings.join('; ')}` : ''}</p>}
          {st.space && <p className="sm">Espaço: {st.space.usedMB.toFixed(1)} MB usados de {Math.round(st.space.quotaMB)} MB{st.space.persisted ? ' · protegido contra limpeza automática' : ''}</p>}
          {st.detail && <p className="sm">{st.detail}</p>}
          {isTestMode() && <button className="btn" onClick={onSaveTest} disabled={st.status !== 'pronto'}>Salvar partida de teste</button>}
        </article>
        <article className="card mobile-only">
          <h2>Tema</h2>
          <button className="btn" onClick={onTheme}><Icon name={theme === 'claro' ? 'sol' : 'lua'} /> Tema: {theme === 'auto' ? 'automático' : theme}</button>
          {/* etapa 4F: no celular a barra inferior não tem Configurações; o caminho fica aqui */}
          <button className="btn" onClick={() => go('config')} data-testid="go-settings"><Icon name="config" /> Configurações</button>
        </article>
      </div>
    </section>
  );
}
