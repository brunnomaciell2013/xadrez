// Tema claro, escuro ou automático (segue o aparelho). Guardado nas configurações do aparelho.
// Etapa 4F: a gravação muda só a chave do tema (storage.updateSettings), sem apagar as outras preferências.
import { storage } from './services.ts';
import { readTheme, KEYS, type ThemeChoice } from '../modules/settings/index.ts';

export type { ThemeChoice };

export function applyTheme(t: ThemeChoice): void {
  const dark = t === 'escuro' || (t === 'auto' && matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'escuro' : 'claro';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b1322' : '#f4f6fa');
}

// Cópia instantânea do tema (etapa 4F): o banco só responde um instante depois de abrir o app; sem esta cópia,
// quem escolheu o tema escuro via a tela clara piscar ao abrir. O banco continua sendo o guardado principal.
const QUICK = 'xadrez-tema';
function quickWrite(t: ThemeChoice): void { try { localStorage.setItem(QUICK, t); } catch { /* bloqueado: fica só o banco */ } }
/** Tema para a primeira pintura da tela (sem esperar o banco). */
export function quickTheme(): ThemeChoice {
  try { return readTheme({ [KEYS.theme]: localStorage.getItem(QUICK) }); } catch { return 'auto'; }
}

export async function loadTheme(): Promise<ThemeChoice> {
  try { const t = readTheme(await storage.getSettings()); quickWrite(t); return t; } catch { return quickTheme(); }
}

export async function saveTheme(t: ThemeChoice): Promise<void> {
  quickWrite(t);
  try { await storage.updateSettings({ [KEYS.theme]: t }); } catch { /* sem armazenamento: vale só nesta visita */ }
}

export const THEME_LABEL: Record<ThemeChoice, string> = { auto: 'automático', claro: 'claro', escuro: 'escuro' };
