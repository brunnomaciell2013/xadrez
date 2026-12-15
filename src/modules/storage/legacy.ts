// Leitura dos dados da VERSÃO 6 (guardados no localStorage) e conversão para o formato novo.
// Funções puras: não gravam nada, só leem e convertem. Assim dá para testá-las fora do navegador.
import type { GameRecord, ProgressRecord, ReportRecord, Settings } from './types.ts';

export const LEGACY_KEYS = {
  games: 'xadrez-treinador-v1',
  meta: 'xadrez-treinador-v1-meta',
  cfg: 'xadrez-treinador-v1-cfg',
  reports: 'xadrez-treinador-v1-relatos'
} as const;

export interface LegacyData {
  games: GameRecord[];
  progress: ProgressRecord | null;
  settings: Settings | null;
  reports: ReportRecord[];
  /** problemas encontrados (ex.: um item corrompido); nada é descartado em silêncio */
  warnings: string[];
}

interface StorageLike { getItem(k: string): string | null }

function parse(raw: string | null, label: string, warnings: string[]): unknown {
  if (raw == null) return null;
  try { return JSON.parse(raw); } catch { warnings.push(`${label}: conteúdo ilegível, mantido intacto no armazenamento antigo`); return null; }
}

function isGame(x: unknown): x is GameRecord {
  const g = x as GameRecord;
  return !!g && typeof g === 'object' && typeof g.id === 'string' && Array.isArray(g.moves) && typeof g.startFen === 'string';
}

export function readLegacy(ls: StorageLike): LegacyData {
  const warnings: string[] = [];
  const gamesRaw = parse(ls.getItem(LEGACY_KEYS.games), 'partidas', warnings);
  const games: GameRecord[] = [];
  if (Array.isArray(gamesRaw)) {
    gamesRaw.forEach((g, i) => {
      if (isGame(g)) games.push({ ...g, kind: 'game', date: typeof g.date === 'number' ? g.date : 0 });
      else warnings.push(`partida nº ${i + 1}: formato inesperado, não copiada`);
    });
  }
  const metaRaw = parse(ls.getItem(LEGACY_KEYS.meta), 'progresso', warnings) as Record<string, unknown> | null;
  const progress: ProgressRecord | null = metaRaw && typeof metaRaw === 'object'
    ? { ...metaRaw, id: 'progress', training: (metaRaw.training as Record<string, unknown>) ?? {} }
    : null;
  const cfg = parse(ls.getItem(LEGACY_KEYS.cfg), 'configurações', warnings);
  const settings = cfg && typeof cfg === 'object' && !Array.isArray(cfg) ? (cfg as Settings) : null;
  const repRaw = parse(ls.getItem(LEGACY_KEYS.reports), 'relatos', warnings);
  const reports: ReportRecord[] = Array.isArray(repRaw)
    ? repRaw.map((r, i) => ({ ...(r as object), id: String((r as { id?: unknown }).id ?? `relato-${i}`), date: Number((r as { date?: unknown }).date ?? 0) }))
    : [];
  return { games, progress, settings, reports, warnings };
}

/**
 * Escolhe entre duas cópias da MESMA partida.
 * Regra: vence a salva por último (`updatedAt` maior). Se nenhuma tem data, vence a mais completa
 * (com análise salva), como na versão 6. Devolve `null` se a cópia nova não deve substituir a atual.
 */
export function newerGame(current: GameRecord, incoming: GameRecord): GameRecord | null {
  const a = current.updatedAt, b = incoming.updatedAt;
  if (typeof a === 'number' || typeof b === 'number') {
    if ((b ?? -1) > (a ?? -1)) return { ...current, ...incoming };
    return null;
  }
  return JSON.stringify(incoming).length > JSON.stringify(current).length ? { ...current, ...incoming } : null;
}

/**
 * Junta partidas sem duplicar: mesma identificação = mesma partida.
 * Se a mesma partida existe dos dois lados, fica a mais recente (ver `newerGame`).
 */
export function mergeGames(current: GameRecord[], incoming: GameRecord[]): { merged: GameRecord[]; added: number; updated: number } {
  const byId = new Map(current.map((g) => [g.id, g]));
  let added = 0, updated = 0;
  for (const g of incoming) {
    const old = byId.get(g.id);
    if (!old) { byId.set(g.id, g); added++; continue; }
    const win = newerGame(old, g);
    if (win) { byId.set(g.id, win); updated++; }
  }
  return { merged: [...byId.values()].sort((a, b) => a.date - b.date), added, updated };
}

/**
 * Junta o progresso da Academia sem apagar nada: uma aula concluída num lado continua concluída.
 * (Mesma regra do mergeMeta da versão 6.)
 */
export function mergeProgress(a: ProgressRecord | null, b: ProgressRecord | null): ProgressRecord | null {
  if (!a) return b; if (!b) return a;
  const out: ProgressRecord = { ...a, ...b, id: 'progress', training: { ...a.training, ...b.training } };
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[key], y = b[key];
    if (key === 'id' || key === 'training') continue;
    if (x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x) && !Array.isArray(y)) {
      out[key] = deepUnion(x as Record<string, unknown>, y as Record<string, unknown>);
    }
  }
  return out;
}

function deepUnion(x: Record<string, unknown>, y: Record<string, unknown>): Record<string, unknown> {
  const r: Record<string, unknown> = { ...x };
  for (const [k, v] of Object.entries(y)) {
    const o = r[k];
    if (o && v && typeof o === 'object' && typeof v === 'object' && !Array.isArray(o) && !Array.isArray(v)) r[k] = deepUnion(o as Record<string, unknown>, v as Record<string, unknown>);
    else if (Array.isArray(o) && Array.isArray(v)) r[k] = [...new Set([...o, ...v])];
    else if (v === true || o === undefined || o === null || o === false) r[k] = v;
    else if (typeof o === 'number' && typeof v === 'number') r[k] = Math.max(o, v);
  }
  return r;
}
