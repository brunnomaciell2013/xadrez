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

export async function loadTheme(): Promise<ThemeChoice> {
  try { return readTheme(await storage.getSettings()); } catch { return 'auto'; }
}

export async function saveTheme(t: ThemeChoice): Promise<void> {
  try { await storage.updateSettings({ [KEYS.theme]: t }); } catch { /* sem armazenamento: vale só nesta visita */ }
}

export const THEME_LABEL: Record<ThemeChoice, string> = { auto: 'automático', claro: 'claro', escuro: 'escuro' };
