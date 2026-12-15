// Módulo de ARMAZENAMENTO — a única parte do app que grava ou lê dados do aparelho.
import * as db from './db.ts';
import { LEGACY_KEYS, readLegacy, mergeGames, mergeProgress } from './legacy.ts';
import { buildBackup, readBackup } from './backup.ts';
import { StorageFullError, type GameRecord, type ProgressRecord, type ReportRecord, type Settings } from './types.ts';

export { StorageFullError };
export type { GameRecord, ProgressRecord, ReportRecord, Settings };

const MIGRATION_FLAG = 'migrated-from-v6';

export interface MigrationReport { done: boolean; games: number; progress: boolean; settings: boolean; reports: number; warnings: string[] }

/**
 * Copia os dados da versão 6 (localStorage) para o banco novo, UMA vez.
 * Os dados antigos NÃO são apagados: continuam lá como cópia de segurança.
 */
export async function migrateFromV6(ls: Pick<Storage, 'getItem'> = localStorage): Promise<MigrationReport> {
  const already = await db.get<MigrationReport>('system', MIGRATION_FLAG);
  if (already) return { ...already, done: false };
  const legacy = readLegacy(ls);
  const current = await db.getAll<GameRecord>('games');
  const { merged } = mergeGames(current, legacy.games);
  await db.putMany('games', merged);
  if (legacy.progress) await db.put('progress', mergeProgress((await db.get<ProgressRecord>('progress', 'progress')) ?? null, legacy.progress));
  if (legacy.settings && !(await db.get('settings', 'app'))) await db.put('settings', legacy.settings, 'app');
  if (legacy.reports.length) await db.putMany('reports', legacy.reports);
  const report: MigrationReport = { done: true, games: legacy.games.length, progress: !!legacy.progress, settings: !!legacy.settings, reports: legacy.reports.length, warnings: legacy.warnings };
  await db.put('system', { ...report, at: Date.now(), keys: Object.values(LEGACY_KEYS) }, MIGRATION_FLAG);
  return report;
}

// ---- partidas ----
export async function saveGame(g: GameRecord): Promise<void> { await db.put('games', g); }   // lança StorageFullError se faltar espaço
export async function listGames(): Promise<GameRecord[]> { return (await db.getAll<GameRecord>('games')).sort((a, b) => a.date - b.date); }
export function getGame(id: string): Promise<GameRecord | undefined> { return db.get<GameRecord>('games', id); }
export function deleteGame(id: string): Promise<void> { return db.remove('games', id); }

// ---- progresso, configurações, relatos ----
export async function getProgress(): Promise<ProgressRecord> { return (await db.get<ProgressRecord>('progress', 'progress')) ?? { id: 'progress', training: {} }; }
export async function saveProgress(p: ProgressRecord): Promise<void> { await db.put('progress', mergeProgress(await getProgress(), p)); }
export async function getSettings(): Promise<Settings> { return (await db.get<Settings>('settings', 'app')) ?? {}; }
export function saveSettings(s: Settings): Promise<void> { return db.put('settings', s, 'app'); }
export function listReports(): Promise<ReportRecord[]> { return db.getAll<ReportRecord>('reports'); }
export function saveReport(r: ReportRecord): Promise<void> { return db.put('reports', r); }

// ---- backup ----
export async function exportBackup(): Promise<string> {
  const data = buildBackup({ games: await listGames(), progress: await getProgress(), settings: await getSettings(), reports: await listReports() });
  return JSON.stringify(data);
}
export async function importBackup(text: string): Promise<{ ok: true; added: number; updated: number } | { ok: false; error: string }> {
  const chk = readBackup(text);
  if (!chk.ok) return chk;
  const { merged, added, updated } = mergeGames(await listGames(), chk.backup.games);
  await db.putMany('games', merged);
  if (chk.backup.progress) await saveProgress(chk.backup.progress);
  if (chk.backup.reports.length) await db.putMany('reports', chk.backup.reports);
  return { ok: true, added, updated };
}

// ---- espaço no aparelho ----
export interface SpaceInfo { usedMB: number; quotaMB: number; persisted: boolean; nearlyFull: boolean }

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
    return { usedMB, quotaMB, persisted, nearlyFull: usedMB / quotaMB > 0.9 };
  } catch { return null; }
}
