// Sons do Jogar (etapa 4C): lance, captura e aviso de pouco tempo.
// DESLIGADOS por padrão (decisão 5 da Fase 4). Gerados no próprio aparelho (Web Audio), sem arquivos e sem internet.
// A preferência fica nas configurações do app (`sounds: true`); a chave muda sozinha (4F: storage.updateSettings),
// e o botão aparece no Jogar e na tela Configurações.
import { storage } from './services.ts';
import { readSounds, KEYS } from '../modules/settings/index.ts';

export type SoundKind = 'move' | 'capture' | 'low' | 'end';

let enabled = false;
let loaded: Promise<boolean> | null = null;
let ctx: AudioContext | null = null;
const listeners = new Set<() => void>();
/** contador só para os testes automáticos conferirem que nada toca com o som desligado */
export const soundLog: SoundKind[] = [];

export function soundsEnabled(): boolean { return enabled; }
export function subscribeSounds(f: () => void): () => void { listeners.add(f); return () => { listeners.delete(f); }; }

export function loadSoundSetting(): Promise<boolean> {
  if (!loaded) loaded = storage.getSettings().then((s) => (enabled = readSounds(s))).catch(() => false)
    .then((v) => { listeners.forEach((f) => f()); return v; });
  return loaded;
}

export async function setSoundsEnabled(on: boolean): Promise<void> {
  enabled = on;
  listeners.forEach((f) => f());
  if (on) play('move');                      // o toque no botão libera o áudio no iPhone e serve de amostra
  try { await storage.updateSettings({ [KEYS.sounds]: on }); } catch { /* vale só nesta visita */ }
}

const TONES: Record<SoundKind, [number, number, number][]> = {
  // [frequência Hz, início s, duração s]
  move: [[520, 0, 0.07]],
  capture: [[420, 0, 0.06], [300, 0.06, 0.09]],
  low: [[880, 0, 0.12], [880, 0.2, 0.12]],
  end: [[660, 0, 0.12], [520, 0.14, 0.12], [400, 0.28, 0.2]]
};

export function play(kind: SoundKind): void {
  if (!enabled) return;
  soundLog.push(kind);
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    const t0 = ctx.currentTime + 0.01;
    for (const [f, start, dur] of TONES[kind]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + start);
      g.gain.exponentialRampToValueAtTime(0.18, t0 + start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + start + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + start); o.stop(t0 + start + dur + 0.02);
    }
  } catch { /* sem áudio no aparelho: segue em silêncio */ }
}
