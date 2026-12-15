// Ganchos SÓ para testes automáticos no navegador. Ficam desligados no uso normal:
// só aparecem quando o endereço tem ?teste=1. Não gravam nada por conta própria.
import * as storage from '../modules/storage/index.ts';
import { closeDb } from '../modules/storage/db.ts';

declare global {
  interface Window { __xadrezTeste?: { storage: typeof storage; closeDb: typeof closeDb } }
}

export function installTestHooks(): void {
  try {
    if (new URLSearchParams(location.search).get('teste') === '1') window.__xadrezTeste = { storage, closeDb };
  } catch { /* fora do navegador */ }
}
