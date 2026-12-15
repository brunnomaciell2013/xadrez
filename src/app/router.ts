// Navegação simples pelo endereço: o botão "voltar" do aparelho funciona e cada tela tem um endereço próprio.
import { useEffect, useState } from 'react';
import { parseHash, type Route, type View } from './route.ts';

export type { Route, View };
export { parseHash };

const RELOAD = 'xadrez:recarregar';

/**
 * Vai para uma tela. Se o endereço pedido já é o atual, a tela é recarregada mesmo assim
 * (etapa 3F: antes, abrir de novo o mesmo endereço não fazia nada).
 */
export function go(view: View, params?: Record<string, string>): void {
  const q = params ? '?' + new URLSearchParams(params).toString() : '';
  const target = `#/${view}${q}`;
  if (location.hash === target) dispatchEvent(new Event(RELOAD));
  else location.hash = target;
}

/** Rota atual + `key`, um número que muda a cada navegação (inclusive para o mesmo endereço). */
export function useRoute(): Route & { key: number } {
  const [route, setRoute] = useState(() => ({ ...parseHash(location.hash), key: 0 }));
  useEffect(() => {
    const f = () => setRoute((r) => ({ ...parseHash(location.hash), key: r.key + 1 }));
    addEventListener('hashchange', f);
    addEventListener(RELOAD, f);
    return () => { removeEventListener('hashchange', f); removeEventListener(RELOAD, f); };
  }, []);
  return route;
}
