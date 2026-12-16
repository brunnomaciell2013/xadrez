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
export type DeleteResult = { ok: true } | { ok: false; reason: 'active' | 'missing' };
/**
 * Etapa 4F: apagar pela tela "Minhas partidas". Numa transação só, recusa apagar a partida que está aberta
 * na tela Jogar (a da gaveta da partida em andamento): apagá-la faria a partida voltar pela metade ou sumir
 * do histórico enquanto continua na tela.
 */
export function deleteSavedGame(id: string): Promise<DeleteResult> {
  return db.transaction(['games', 'system'], async (tx) => {
    const slot = await db.req(tx.objectStore('system').get(ACTIVE_KEY)) as ActiveSlot | undefined;
    if (slot && typeof slot === 'object' && slot.state && typeof slot.state === 'object' && slot.state.id === id) return { ok: false as const, reason: 'active' as const };
    const games = tx.objectStore('games');
    if (!(await db.req(games.get(id)))) return { ok: false as const, reason: 'missing' as const };
    games.delete(id);
    return { ok: true as const };
  });
}

/**
 * Etapa 4E: guarda uma partida IMPORTADA de um arquivo PGN. Só acrescenta: se a partida já está guardada
 * (mesma identificação, ou é uma partida deste app exportada e importada de volta — `sameAs`), nada é
 * gravado e nada é sobrescrito. Não toca na partida em andamento.
 */
export async function saveImportedGame(g: GameRecord, sameAs: string[] = []): Promise<{ added: true; lowSpace: boolean } | { added: false; existingId: string }> {
  const existing = await db.transaction(['games'], async (tx) => {
    const os = tx.objectStore('games');
    for (const id of [g.id, ...sameAs]) if (id && await db.req(os.get(id))) return id;
    os.put({ ...g, updatedAt: Date.now() });
    return null;
  });
  if (existing) return { added: false, existingId: existing };
  const sp = await spaceInfo();
  return { added: true, lowSpace: !!sp?.nearlyFull };
}

// ---- partida em andamento (etapa 4D) ----
// Fica na gaveta 'system' (sem mudar a estrutura do banco). O conteúdo é conferido por
// game/resume.ts ao reabrir; aqui só se guarda e se protege contra gravações fora de ordem.
const ACTIVE_KEY = 'active-game';

/** O mínimo que o armazenamento precisa saber da partida em andamento para não misturar gravações. */
export interface ActiveLike { id: string; date: number; rev: number }
interface ActiveSlot { state?: ActiveLike; cleared?: { id: string; at: number } }

export type ActiveSaveResult = { ok: true; lowSpace: boolean } | { ok: false; stale: true };

/**
 * Grava a partida em andamento e (se houver lances) a partida salva, na MESMA transação: ou as duas
 * ficam gravadas, ou nenhuma. Recusa (stale) uma gravação mais velha que a guardada — por exemplo,
 * outra aba já fez um lance depois, começou uma partida nova ou encerrou esta com "Nova partida".
 */
export async function saveActiveGame(active: ActiveLike, record: GameRecord | null): Promise<ActiveSaveResult> {
  const ok = await db.transaction(['games', 'system'], async (tx) => {
    const sys = tx.objectStore('system');
    const slot = await db.req(sys.get(ACTIVE_KEY)) as ActiveSlot | undefined;
    const cur = slot && typeof slot === 'object' ? slot : undefined;
    if (cur?.cleared?.id === active.id) return false;
    const st = cur?.state;
    if (st && typeof st === 'object') {
      if (st.id === active.id && typeof st.rev === 'number' && st.rev >= active.rev) return false;
      if (st.id !== active.id && typeof st.date === 'number' && st.date > active.date) return false;
    }
    if (record) tx.objectStore('games').put({ ...record, updatedAt: Date.now() });
    sys.put({ state: active } satisfies ActiveSlot, ACTIVE_KEY);
    return true;
  });
  if (!ok) return { ok: false, stale: true };
  const sp = await spaceInfo();
  return { ok: true, lowSpace: !!sp?.nearlyFull };
}

/** A gaveta da partida em andamento: o retrato guardado (sem conferir) e, se foi encerrada, qual partida foi. */
export async function getActiveSlot(): Promise<{ state: unknown | null; clearedId: string | null }> {
  const slot = await db.get<unknown>('system', ACTIVE_KEY);
  if (slot === undefined || slot === null) return { state: null, clearedId: null };
  if (typeof slot !== 'object') return { state: slot, clearedId: null };          // dado estranho: a conferência recusa
  const o = slot as ActiveSlot;
  if ('state' in o) return { state: o.state ?? null, clearedId: null };
  if (o.cleared && typeof o.cleared.id === 'string') return { state: null, clearedId: o.cleared.id };
  return { state: slot, clearedId: null };
}

/** A partida em andamento guardada, do jeito que está (a conferência é feita por game/resume.ts). */
export async function getActiveGame(): Promise<unknown | null> { return (await getActiveSlot()).state; }

/** "Nova partida" ou partida danificada: apaga a partida em andamento e marca que ESTA não pode voltar. */
export function clearActiveGame(id: string): Promise<void> {
  return db.put('system', { cleared: { id, at: Date.now() } } satisfies ActiveSlot, ACTIVE_KEY);
}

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
/**
 * Etapa 4F: muda só as preferências indicadas, lendo e gravando na MESMA transação. Duas gravações ao mesmo
 * tempo (tema e som, por exemplo) não apagam uma à outra, e as configurações antigas (versão 6) são preservadas.
 */
export function updateSettings(patch: Settings): Promise<Settings> {
  return db.transaction(['settings'], async (tx) => {
    const os = tx.objectStore('settings');
    const old = await db.req(os.get('app')) as Settings | undefined;
    const next = { ...(old && typeof old === 'object' && !Array.isArray(old) ? old : {}), ...patch };
    os.put(next, 'app');
    return next;
  });
}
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
