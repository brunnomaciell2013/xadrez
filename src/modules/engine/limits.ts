// Limites adaptativos: quanto tempo e memória o Stockfish pode usar em cada aparelho.
// A análise é limitada por TEMPO; a profundidade é só um teto. Assim um celular simples
// chega menos fundo no mesmo tempo, mas nunca trava.

export type Tier = 'basico' | 'medio' | 'forte';
export type Quality = 'rapida' | 'normal' | 'profunda';

export interface DeviceInfo { cores?: number; memoryGB?: number; mobile?: boolean }
export interface Limits {
  tier: Tier;
  hashMB: number;
  analysis: Record<Quality, { movetimeMs: number; depthCap: number }>;
  tutor: { movetimeMs: number; depthCap: number };
}

export function detectDevice(nav: { hardwareConcurrency?: number; deviceMemory?: number; userAgent?: string } = globalThis.navigator ?? {}): DeviceInfo {
  return { cores: nav.hardwareConcurrency, memoryGB: nav.deviceMemory, mobile: /iPhone|iPad|iPod|Android/i.test(nav.userAgent ?? '') };
}

export function tierOf(d: DeviceInfo): Tier {
  const cores = d.cores ?? 4, mem = d.memoryGB ?? 4;
  if (cores <= 4 || mem <= 3) return 'basico';
  if (d.mobile || cores <= 6 || mem <= 4) return 'medio';
  return 'forte';
}

export function limitsFor(d: DeviceInfo): Limits {
  const tier = tierOf(d);
  const hashMB = tier === 'forte' ? 64 : tier === 'medio' ? 32 : 16;
  const k = tier === 'basico' ? 1.5 : 1;   // aparelho fraco ganha um pouco mais de tempo
  return {
    tier,
    hashMB,
    analysis: {
      rapida: { movetimeMs: Math.round(800 * k), depthCap: 20 },
      normal: { movetimeMs: Math.round(1500 * k), depthCap: 22 },
      profunda: { movetimeMs: Math.round(4000 * k), depthCap: 26 }
    },
    tutor: tier === 'forte' ? { movetimeMs: 600, depthCap: 16 } : { movetimeMs: 350, depthCap: 14 }
  };
}
