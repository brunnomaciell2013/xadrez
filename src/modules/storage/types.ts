// Formatos dos dados guardados no aparelho.

/** Uma partida salva (mesmo formato da versão 6, para a migração não perder nada). */
export interface GameRecord {
  kind: 'game';
  id: string;
  date: number;              // milissegundos desde 1970
  startFen: string;
  moves: { uci: string; san: string; t?: number; hint?: number; clk?: number }[];   // clk: relógio depois do lance, em ms (4E, para o [%clk])
  userColor: 'w' | 'b';
  level?: string;
  result?: string;
  reason?: string;
  headers?: Record<string, string>;   // novo: nomes e evento de um PGN importado
  summary?: Record<string, unknown>;  // resumo da análise (precisão, rating…)
  updatedAt?: number;                 // novo: quando foi salva pela última vez (decide qual cópia é a mais recente)
  timeControl?: string | null;        // 4C: controle de tempo ("3+2"); null = sem relógio
  source?: 'pgn';                     // 4E: partida importada de um arquivo PGN (não é uma partida do usuário)
  pgn?: string;                       // 4E: texto PGN original (comentários, variantes, anotações e cabeçalhos)
  importedAt?: number;                // 4E: quando foi guardada a partir do arquivo
  [extra: string]: unknown;           // campos antigos são preservados como vieram
}

/** Progresso da Academia e do treino (o "meta-treino" da versão 6). */
export interface ProgressRecord {
  id: 'progress';
  training: Record<string, unknown>;
  [extra: string]: unknown;
}

export interface ReportRecord {
  id: string;
  date: number;
  [extra: string]: unknown;
}

export type Settings = Record<string, unknown>;

/** Arquivo de backup que o usuário baixa e pode importar em outro aparelho. */
export interface BackupFile {
  format: 'xadrez-backup';
  version: 1;
  exportedAt: string;
  app: string;
  games: GameRecord[];
  progress: ProgressRecord | null;
  settings: Settings | null;
  reports: ReportRecord[];
}

/** Erro lançado quando o aparelho não tem mais espaço: o app mostra um aviso em vez de perder a partida calado. */
export class StorageFullError extends Error {
  constructor(message = 'Sem espaço no aparelho para salvar.') {
    super(message);
    this.name = 'StorageFullError';
  }
}

/** Erro lançado quando o navegador não deixa usar o banco (ex.: modo privado de alguns navegadores). */
export class StorageUnavailableError extends Error {
  constructor(message = 'Este navegador não está deixando o app guardar dados (talvez esteja em modo privado). Exporte a partida para não perdê-la.') {
    super(message);
    this.name = 'StorageUnavailableError';
  }
}
