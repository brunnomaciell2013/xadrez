// Registro do Service Worker (modo offline). A versão nova só entra quando o usuário aceitar o aviso.
export async function registerPwa(onUpdate: (apply: () => void) => void): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    const { registerSW } = await import('virtual:pwa-register');
    const update = registerSW({ onNeedRefresh: () => onUpdate(() => void update(true)) });
  } catch {
    // sem Service Worker (ex.: modo de desenvolvimento): o app funciona normalmente, só não fica offline
  }
}
