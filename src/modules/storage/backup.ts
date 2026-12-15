// Backup: arquivo .json com TUDO que o usuário tem, para guardar ou levar a outro aparelho.
// Aceita também o backup antigo da versão 6.
import type { BackupFile, GameRecord, ProgressRecord, ReportRecord, Settings } from './types.ts';

export function buildBackup(data: { games: GameRecord[]; progress: ProgressRecord | null; settings: Settings | null; reports: ReportRecord[] }, app = 'Professor de Xadrez 2.0'): BackupFile {
  return { format: 'xadrez-backup', version: 1, exportedAt: new Date().toISOString(), app, ...data };
}

export type BackupCheck = { ok: true; backup: BackupFile } | { ok: false; error: string };

/** Confere um arquivo de backup antes de importar. Nunca importa pela metade. */
export function readBackup(text: string): BackupCheck {
  let obj: unknown;
  try { obj = JSON.parse(text); } catch { return { ok: false, error: 'O arquivo não é um backup válido (JSON ilegível).' }; }
  const o = obj as Record<string, unknown>;
  // backup novo
  if (o && o.format === 'xadrez-backup') {
    if (o.version !== 1) return { ok: false, error: `Backup de uma versão mais nova (${String(o.version)}). Atualize o app antes de importar.` };
    if (!Array.isArray(o.games)) return { ok: false, error: 'Backup sem a lista de partidas.' };
    const bad = (o.games as unknown[]).findIndex((g) => !g || typeof (g as GameRecord).id !== 'string' || !Array.isArray((g as GameRecord).moves));
    if (bad >= 0) return { ok: false, error: `Partida nº ${bad + 1} do backup está incompleta.` };
    return { ok: true, backup: { ...(o as unknown as BackupFile), reports: Array.isArray(o.reports) ? (o.reports as ReportRecord[]) : [] } };
  }
  // backup da versão 6: { games:[…], meta:{…} } ou lista de registros
  const list = Array.isArray(o) ? o : Array.isArray(o?.games) ? (o.games as unknown[]) : null;
  if (list) {
    const games = list.filter((g) => (g as GameRecord)?.kind === 'game' || Array.isArray((g as GameRecord)?.moves)) as GameRecord[];
    const meta = (Array.isArray(o) ? list.find((x) => (x as { kind?: string })?.kind === 'meta') : o.meta) as Record<string, unknown> | undefined;
    return {
      ok: true,
      backup: {
        format: 'xadrez-backup', version: 1, exportedAt: '', app: 'versão 6',
        games: games.map((g) => ({ ...g, kind: 'game' })),
        progress: meta ? { ...meta, id: 'progress', training: (meta.training as Record<string, unknown>) ?? {} } : null,
        settings: null, reports: []
      }
    };
  }
  return { ok: false, error: 'Formato de backup desconhecido.' };
}
