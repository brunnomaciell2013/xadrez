// Tema claro, escuro ou automático (segue o aparelho). Guardado nas configurações do aparelho.
import { storage } from './services.ts';

export type ThemeChoice = 'auto' | 'claro' | 'escuro';

export function applyTheme(t: ThemeChoice): void {
  const dark = t === 'escuro' || (t === 'auto' && matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'escuro' : 'claro';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b1322' : '#f4f6fa');
}

export async function loadTheme(): Promise<ThemeChoice> {
  try { const s = await storage.getSettings(); const t = s.theme; return t === 'claro' || t === 'escuro' ? t : 'auto'; } catch { return 'auto'; }
}

export async function saveTheme(t: ThemeChoice): Promise<void> {
  try { const s = await storage.getSettings(); await storage.saveSettings({ ...s, theme: t }); } catch { /* sem armazenamento: vale só nesta visita */ }
}
