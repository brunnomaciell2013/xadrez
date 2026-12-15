// Leitura do endereço (#/jogar, #/analisar?jogo=…) — parte pura, sem React, testável no Node.
export type View = 'inicio' | 'jogar' | 'analisar' | 'aprender' | 'historico' | 'perfil' | 'config';
export const VIEWS: View[] = ['inicio', 'jogar', 'analisar', 'aprender', 'historico', 'perfil', 'config'];

export interface Route { view: View; params: URLSearchParams }

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#\/?/, '');
  const [path, query = ''] = h.split('?');
  const view = (VIEWS as string[]).includes(path) ? (path as View) : 'inicio';
  return { view, params: new URLSearchParams(query) };
}
