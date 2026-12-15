// Módulo de ARMAZENAMENTO — a única parte do app que grava ou lê dados do aparelho.
import * as db from './db.ts';
import { LEGACY_KEYS, readLegacy, mergeGames, mergeProgress, type LegacyData } from './legacy.ts';
import { buildBackup, readBackup } from './backup.ts';
import { StorageFullError, StorageUnavailableError, type GameRecord, type ProgressRecord, type ReportRecord, type Settings } from './types.ts';

export { StorageFullError, StorageUnavailableError };
export { onDbBlocked } from './db.ts';
export type { GameRecord, ProgressRecord, ReportRecord, Settings };

const MIGRATION_FLAG = 'migrated-from-v6';

export interface MigrationReport { done: boolean; games: number; progress: boolean; settings: boolean; reports: number; warnings: string[] }

let migrating: Promise<MigrationReport> | null = null;

/**
 * Copia os dados da versão 6 (localStorage) para o banco novo, UMA vez.
 * Os dados antigos NÃO são apagados: continuam lá como cópia de segurança.
 *
 * Correções da etapa 2A:
 * - tudo acontece numa única transação: se algo falhar no meio, nada fica gravado pela metade
 *   e a próxima abertura do app tenta de novo;
 * - a marca "já migrado" é conferida DENTRO da mesma transação (duas abas ao mesmo tempo não duplicam);
 * - chamadas simultâneas na mesma aba compartilham o mesmo trabalho.
 */
export function migrateFromV6(ls?: Pick<Storage, 'getItem'>): Promise<MigrationReport> {
  if (migrating) return migrating;
  const p = doMigrate(ls);
  migrating = p;
  p.finally(() => { if (migrating === p) migrating = null; }).catch(() => undefined);
  return p;
}

function safeLocalStorage(): Pick<Storage, 'getItem'> {
  try { if (globalThis.localStorage) return globalThis.localStorage; } catch { /* bloqueado pelo navegador */ }
  return { getItem: () => null };
}

async function doMigrate(ls?: Pick<Storage, 'getItem'>): Promise<MigrationReport> {
  let legacy: LegacyData;
  try { legacy = readLegacy(ls ?? safeLocalStorage()); }
  catch { legacy = { games: [], progress: null, settings: null, reports: [], warnings: ['não foi possível ler os dados da versão 6 neste navegador'] }; }

  return db.transaction(db.ALL_STORES, async (tx) => {
    const sys = tx.objectStore('system');
    const already = await db.req(sys.get(MIGRATION_FLAG)) as MigrationReport | undefined;
    if (already) return { ...already, done: false };

    const games = tx.objectStore('games');
    const current = await db.req(games.getAll()) as GameRecord[];
    mergeGames(current, legacy.games).merged.forEach((g) => games.put(g));

    if (legacy.progress) {
      const ps = tx.objectStore('progress');
      const old = await db.req(ps.get('progress')) as ProgressRecord | undefined;
      ps.put(mergeProgress(old ?? null, legacy.progress));
    }
    if (legacy.settings) {
      const ss = tx.objectStore('settings');
      if (!(await db.req(ss.get('app')))) ss.put(legacy.settings, 'app');
    }
    if (legacy.reports.length) { const rs = tx.objectStore('reports'); legacy.reports.forEach((r) => rs.put(r)); }

    const report: MigrationReport = { done: true, games: legacy.games.length, progress: !!legacy.progress, settings: !!legacy.settings, reports: legacy.reports.length, warnings: legacy.warnings };
    sys.put({ ...report, at: Date.now(), keys: Object.values(LEGACY_KEYS) }, MIGRATION_FLAG);
    return report;
  });
}

// ---- partidas ----
/** Salva a partida (lança StorageFullError se faltar espaço). Avisa se o espaço está quase acabando. */
export async function saveGame(g: GameRecord): Promise<{ lowSpace: boolean }> {
  await db.put('games', { ...g, updatedAt: Date.now() });
  const sp = await spaceInfo();
  return { lowSpace: !!sp?.nearlyFull };
}
export async function listGames(): Promise<GameRecord[]> { return (await db.getAll<GameRecord>('games')).sort((a, b) => a.date - b.date); }
export function getGame(id: string): Promise<GameRecord | undefined> { return db.get<GameRecord>('games', id); }
export function deleteGame(id: string): Promise<void> { return db.remove('games', id); }

// ---- progresso, configurações, relatos ----
const EMPTY_PROGRESS: ProgressRecord = { id: 'progress', training: {} };
export async function getProgress(): Promise<ProgressRecord> { return (await db.get<ProgressRecord>('progress', 'progress')) ?? { ...EMPTY_PROGRESS }; }
/** Junta o progresso novo com o guardado, lendo e gravando na MESMA transação (nada se perde entre as duas etapas). */
export function saveProgress(p: ProgressRecord): Promise<void> {
  return db.transaction(['progress'], async (tx) => {
    const os = tx.objectStore('progress');
    const old = await db.req(os.get('progress')) as ProgressRecord | undefined;
    os.put(mergeProgress(old ?? null, p));
  });
}
/** Zera o progresso da Academia e do treino (ação explícita do usuário). */
export function resetProgress(): Promise<void> { return db.put('progress', { ...EMPTY_PROGRESS }); }
export async function getSettings(): Promise<Settings> { return (await db.get<Settings>('settings', 'app')) ?? {}; }
export function saveSettings(s: Settings): Promise<void> { return db.put('settings', s, 'app'); }
export function listReports(): Promise<ReportRecord[]> { return db.getAll<ReportRecord>('reports'); }
export function saveReport(r: ReportRecord): Promise<void> { return db.put('reports', r); }

// ---- backup ----
export async function exportBackup(): Promise<string> {
  const data = buildBackup({ games: await listGames(), progress: await getProgress(), settings: await getSettings(), reports: await listReports() });
  return JSON.stringify(data);
}

export type ImportResult = { ok: true; added: number; updated: number; settingsRestored: boolean } | { ok: false; error: string };

/**
 * Importa um backup. Correções da etapa 2A:
 * - as CONFIGURAÇÕES do backup agora são restauradas (antes eram ignoradas);
 * - partidas, progresso, configurações e relatos entram numa ÚNICA transação: se algo falhar,
 *   nada é gravado e o que já existia no aparelho continua intacto.
 */
export async function importBackup(text: string, opts: { restoreSettings?: boolean } = {}): Promise<ImportResult> {
  const restoreSettings = opts.restoreSettings ?? true;
  const chk = readBackup(text);
  if (!chk.ok) return chk;
  const b = chk.backup;
  return db.transaction(['games', 'progress', 'settings', 'reports'], async (tx) => {
    const games = tx.objectStore('games');
    const current = await db.req(games.getAll()) as GameRecord[];
    const { merged, added, updated } = mergeGames(current, b.games);
    merged.forEach((g) => games.put(g));
    if (b.progress) {
      const ps = tx.objectStore('progress');
      const old = await db.req(ps.get('progress')) as ProgressRecord | undefined;
      ps.put(mergeProgress(old ?? null, b.progress));
    }
    let settingsRestored = false;
    if (restoreSettings && b.settings && typeof b.settings === 'object') {
      tx.objectStore('settings').put(b.settings, 'app');
      settingsRestored = true;
    }
    if (b.reports.length) { const rs = tx.objectStore('reports'); b.reports.forEach((r) => rs.put(r)); }
    return { ok: true as const, added, updated, settingsRestored };
  });
}

// ---- espaço no aparelho ----
export interface SpaceInfo { usedMB: number; quotaMB: number; freeMB: number; persisted: boolean; nearlyFull: boolean }

/** "Quase cheio": menos de 50 MB livres OU mais de 80% usado. */
export function isNearlyFull(usedMB: number, quotaMB: number): boolean {
  if (!(quotaMB > 0)) return false;
  return quotaMB - usedMB < 50 || usedMB / quotaMB > 0.8;
}

/** Pede ao navegador para não apagar os dados sozinho (importante no iPhone). */
export async function requestPersistence(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}
export async function spaceInfo(): Promise<SpaceInfo | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    if (!e || !e.quota) return null;
    const persisted = (await navigator.storage.persisted?.()) ?? false;
    const usedMB = (e.usage ?? 0) / 1048576, quotaMB = e.quota / 1048576;
    return { usedMB, quotaMB, freeMB: Math.max(0, quotaMB - usedMB), persisted, nearlyFull: isNearlyFull(usedMB, quotaMB) };
  } catch { return null; }
}
