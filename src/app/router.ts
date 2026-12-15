// Navegação simples pelo endereço: o botão "voltar" do aparelho funciona e cada tela tem um endereço próprio.
import { useEffect, useState } from 'react';
import { parseHash, type Route, type View } from './route.ts';

export type { Route, View };
export { parseHash };

export function go(view: View, params?: Record<string, string>): void {
  const q = params ? '?' + new URLSearchParams(params).toString() : '';
  location.hash = `#/${view}${q}`;
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const f = () => setRoute(parseHash(location.hash));
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return route;
}
