// Ganchos SÓ para testes automáticos no navegador. Ficam desligados no uso normal:
// só aparecem quando o endereço tem ?teste=1. Não gravam nada por conta própria.
import * as storage from '../modules/storage/index.ts';
import * as clock from '../modules/clock/index.ts';
import { closeDb } from '../modules/storage/db.ts';
import { getEngine } from './services.ts';
import { go } from './router.ts';

export interface TestApi { storage: typeof storage; clock: typeof clock; closeDb: typeof closeDb; go: typeof go; engineStats: () => { restarts: number; skipped: number } }
declare global { interface Window { __xadrezTeste?: TestApi } }

export function isTestMode(): boolean {
  try { return new URLSearchParams(location.search).get('teste') === '1'; } catch { return false; }
}

export function installTestHooks(): void {
  if (!isTestMode()) return;
  window.__xadrezTeste = { storage, clock, closeDb, go, engineStats: () => ({ restarts: getEngine().restarts, skipped: getEngine().skipped }) };
}
