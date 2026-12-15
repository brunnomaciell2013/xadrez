// Níveis PROVISÓRIOS do computador (Fase 3). A calibração "humana" de verdade vem na Fase 5.
// Cada nível limita o Stockfish por "Skill Level" (0 a 20), profundidade e tempo.
export interface Level { id: string; label: string; description: string; skill: number; depth: number; movetimeMs: number }

export const LEVELS: Level[] = [
  { id: 'iniciante', label: 'Iniciante', description: 'Comete erros com frequência', skill: 0, depth: 2, movetimeMs: 120 },
  { id: 'casual', label: 'Casual', description: 'Joga lances razoáveis e erra às vezes', skill: 5, depth: 5, movetimeMs: 200 },
  { id: 'intermediario', label: 'Intermediário', description: 'Pune descuidos simples', skill: 10, depth: 8, movetimeMs: 350 },
  { id: 'avancado', label: 'Avançado', description: 'Joga bem e calcula fundo', skill: 15, depth: 12, movetimeMs: 600 },
  { id: 'maximo', label: 'Máximo', description: 'Força total do Stockfish 18', skill: 20, depth: 0, movetimeMs: 1000 }
];

export function levelById(id: string | undefined): Level { return LEVELS.find((l) => l.id === id) ?? LEVELS[1]; }
