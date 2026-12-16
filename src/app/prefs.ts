// Etapa 4F: preferências guardadas no aparelho — "Seu nome" (para o PGN) e a última configuração da partida.
// Tema e sons ficam em theme.ts e sounds.ts. Tudo grava só a própria chave (storage.updateSettings).
// Sem armazenamento (modo privado etc.): vale só enquanto o app está aberto.
import { storage } from './services.ts';
import { KEYS, cleanPlayerName, playSetupPatch, readPlayerName, readPlaySetup, DEFAULT_SETUP, type PlaySetup } from '../modules/settings/index.ts';

let name: string | null = null;
let setup: PlaySetup | null = null;
let loading: Promise<void> | null = null;

/** Lê as preferências uma vez por visita (pedidos repetidos recebem o mesmo trabalho). */
export function loadPrefs(): Promise<void> {
  if (!loading) loading = storage.getSettings()
    .then((s) => { name ??= readPlayerName(s); setup ??= readPlaySetup(s); })
    .catch(() => { name ??= ''; setup ??= { ...DEFAULT_SETUP }; });
  return loading;
}

/** Nome escolhido pelo usuário ('' = sem nome: o PGN usa "Você"). */
export async function getPlayerName(): Promise<string> { await loadPrefs(); return name ?? ''; }

/** Grava o nome (já limpo) e devolve como ficou. */
export async function savePlayerName(v: string): Promise<{ name: string; saved: boolean }> {
  const clean = cleanPlayerName(v);
  name = clean;
  try { await storage.updateSettings({ [KEYS.playerName]: clean }); return { name: clean, saved: true }; }
  catch { return { name: clean, saved: false }; }
}

/** A última configuração da partida (cor, nível e tempo). */
export async function getPlaySetup(): Promise<PlaySetup> { await loadPrefs(); return { ...(setup ?? DEFAULT_SETUP) }; }

/** Guarda a configuração usada ao tocar em "Começar partida". */
export function savePlaySetup(p: PlaySetup): Promise<void> {
  setup = { ...p };
  return storage.updateSettings(playSetupPatch(p)).then(() => undefined, () => undefined);
}

/** Opções do PGN exportado com o nome escolhido. */
export async function pgnOptions(): Promise<{ userName: string }> { return { userName: await getPlayerName() }; }
