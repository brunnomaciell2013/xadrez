// Serviços compartilhados pelo app inteiro (criados uma única vez).
import { createStockfish, type EngineService } from '../modules/engine/service.ts';
import * as storage from '../modules/storage/index.ts';

/** Endereço base do site (no GitHub Pages: /xadrez/). */
export const BASE_URL: string = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';

let engine: EngineService | null = null;
export function getEngine(): EngineService {
  if (!engine) engine = createStockfish(BASE_URL);
  return engine;
}

/** Prepara o armazenamento: migra os dados da versão 6 (uma vez) e pede ao navegador para não apagá-los. */
export async function initStorage(): Promise<storage.MigrationReport> {
  const report = await storage.migrateFromV6();
  void storage.requestPersistence();
  return report;
}

export { storage };
