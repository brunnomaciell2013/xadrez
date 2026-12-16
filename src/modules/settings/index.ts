// Módulo de CONFIGURAÇÕES (etapa 4F): leitura segura das preferências guardadas no aparelho.
// Parte pura, sem tela e sem banco (testável no Node). A gravação é feita pelo armazenamento com
// `storage.updateSettings`, que muda só as chaves pedidas e preserva o resto (inclusive o que veio da versão 6).
// Guardado nesta etapa: tema, sons, "Seu nome" (para o PGN) e a última configuração da partida.
// A tela de Configurações completa (motor, voz, backup) continua sendo da Fase 9.
import { LEVELS } from '../game/levels.ts';
import { TIME_CONTROLS } from '../clock/index.ts';

export const MODULE = 'settings';

export type ThemeChoice = 'auto' | 'claro' | 'escuro';
export type ColorChoice = 'w' | 'b' | 'sorteio';

/** Última configuração da partida (tela Jogar). Os números do personalizado ficam como texto, do jeito que foram digitados. */
export interface PlaySetup { color: ColorChoice; level: string; tc: string; min: string; inc: string }
export const DEFAULT_SETUP: Readonly<PlaySetup> = Object.freeze({ color: 'w', level: 'casual', tc: 'none', min: '7', inc: '4' });

/** Chaves usadas no registro de configurações (as da versão 6 continuam lá, intocadas). */
export const KEYS = { theme: 'theme', sounds: 'sounds', playerName: 'playerName', playSetup: 'playSetup' } as const;

export const NAME_MAX = 30;
/** Nome usado no PGN quando o usuário não escolheu um. */
export const DEFAULT_PLAYER = 'Você';

type Raw = Record<string, unknown> | null | undefined;
const obj = (s: Raw): Record<string, unknown> => (s && typeof s === 'object' && !Array.isArray(s) ? s : {});

export function readTheme(s: Raw): ThemeChoice {
  const t = obj(s)[KEYS.theme];
  return t === 'claro' || t === 'escuro' ? t : 'auto';
}

/** Sons desligados por padrão (decisão 5 da Fase 4): só liga com `true` explícito. */
export function readSounds(s: Raw): boolean { return obj(s)[KEYS.sounds] === true; }

/**
 * Limpa o nome digitado: sem caracteres de controle nem quebras de linha, espaços juntados, até 30 caracteres.
 * Vazio = sem nome (o PGN usa "Você"). Aspas e barras são aceitas: o PGN as escreve com escape.
 */
export function cleanPlayerName(v: unknown): string {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return Array.from(v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, NAME_MAX).join('').trim();
}
export function readPlayerName(s: Raw): string { return cleanPlayerName(obj(s)[KEYS.playerName]); }
/** Nome que vai no PGN (White/Black do lado do usuário). */
export function pgnPlayerName(s: Raw): string { return readPlayerName(s) || DEFAULT_PLAYER; }

const digits = (v: unknown, fallback: string): string => (typeof v === 'string' && /^\s*\d{0,3}([.,]\d{0,2})?\s*$/.test(v) ? v.trim() : typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1000 ? String(v) : fallback);

/** A última configuração guardada, conferida: o que estiver estranho volta ao padrão (nunca trava a tela). */
export function readPlaySetup(s: Raw): PlaySetup {
  const p = obj(obj(s)[KEYS.playSetup] as Raw);
  const color: ColorChoice = p.color === 'w' || p.color === 'b' || p.color === 'sorteio' ? p.color : DEFAULT_SETUP.color;
  const level = typeof p.level === 'string' && LEVELS.some((l) => l.id === p.level) ? p.level : DEFAULT_SETUP.level;
  const tc = typeof p.tc === 'string' && (p.tc === 'none' || p.tc === 'custom' || TIME_CONTROLS.some((c) => c.id === p.tc)) ? p.tc : DEFAULT_SETUP.tc;
  return { color, level, tc, min: digits(p.min, DEFAULT_SETUP.min), inc: digits(p.inc, DEFAULT_SETUP.inc) };
}

/** Pedaço de configurações para gravar a configuração da partida. */
export function playSetupPatch(p: PlaySetup): Record<string, unknown> {
  return { [KEYS.playSetup]: { color: p.color, level: p.level, tc: p.tc, min: p.min, inc: p.inc } };
}
