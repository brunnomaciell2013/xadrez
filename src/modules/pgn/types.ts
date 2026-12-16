// Formatos do módulo PGN (etapa 4E). Sem tela e sem internet.

/** Um lance do arquivo, com tudo o que o PGN pode trazer junto dele. */
export interface PgnMove {
  /** lance em notação padrão (SAN), já conferido pelas regras */
  san: string;
  /** o mesmo lance no formato do Stockfish (e2e4) */
  uci: string;
  /** anotações numéricas ($1 = !, $2 = ?, …); "!" e "?" escritos junto do lance viram NAG */
  nags: number[];
  /** comentários escritos ANTES do lance */
  before: string[];
  /** comentários escritos DEPOIS do lance (inclui comandos como [%clk 0:02:59]) */
  comments: string[];
  /** variantes: alternativas a ESTE lance, a partir da posição anterior a ele */
  variations: PgnMove[][];
}

/**
 * Situação de uma partida lida do arquivo:
 * - ok: tudo conferido (pode ter avisos, como uma variante com lance ilegal descartada);
 * - partial: a linha principal tem um lance ilegal; a partida abre até o lance anterior;
 * - invalid: não dá para abrir (sem lances, posição impossível, variante de xadrez não suportada…).
 */
export type PgnStatus = 'ok' | 'partial' | 'invalid';

export interface PgnGame {
  /** posição no arquivo (1 = primeira) */
  index: number;
  /** cabeçalhos na ordem em que vieram */
  headers: [string, string][];
  /** os mesmos cabeçalhos, para consulta (se repetido, vale o último) */
  tags: Record<string, string>;
  startFen: string;
  /** comentários antes do primeiro lance (comentário da partida) */
  intro: string[];
  /** linha principal */
  moves: PgnMove[];
  /** resultado considerado: o do cabeçalho Result; se faltar, o do fim dos lances; senão "*" */
  result: string;
  status: PgnStatus;
  /** por que a partida é parcial ou inválida */
  error: string | null;
  warnings: string[];
  /** texto original desta partida no arquivo */
  raw: string;
}

export interface PgnFile {
  games: PgnGame[];
  /** o arquivo tinha mais partidas que o limite; as demais não foram lidas */
  truncated: boolean;
}
