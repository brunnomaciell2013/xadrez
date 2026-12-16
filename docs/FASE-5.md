# Fase 5 — Níveis calibrados ("humanos")

Branch `xadrez-2`. A `main` (`522bc02`) não foi tocada. A Fase 4 começou esta fase **sem aprovação formal**: os testes no iPhone real estão pendentes (ver `docs/FASE-4.md`).

Escopo: tornar os níveis do computador realmente distintos e adequados ao jogador, principalmente para iniciantes. Fica de fora (Fase 6): classificar lances para o usuário, precisão, explicações e "tentar de novo". Sugestão automática de nível pelo perfil: Fase 8.

## Etapas

- [x] **5A** Laboratório de medição (o app não mudou)
- [ ] **5B** Módulo de "erro humano" para os níveis baixos
- [ ] **5C** Nova escada de níveis (compatível com partidas salvas)
- [ ] **5D** Calibração e validação automática
- [ ] **5E** Tela, testes no navegador e documentação final

## 5A — Laboratório de medição

**O que foi feito.** Ferramenta em `tests/unit/calibracao/` (fora do app, não vai para o site):

- `partidas.ts`: põe dois níveis para jogar entre si com o Stockfish 18 de verdade (o mesmo arquivo do site, rodando no Node, com os limites de um iPhone). Usa o mesmo `EngineService`, `GameSession` e `LEVELS` do app, então o nível joga exatamente como na tela Jogar sem relógio. Um terceiro Stockfish, o **árbitro** (força total, profundidade 12), avalia cada posição. A qualidade do lance é a queda na chance de vitória (fórmula e limites do Lichess: imprecisão 0,1, erro 0,2, capivarada 0,3). Também mede a perda média em centipeões (limitada a ±10 peões).
- `medir-niveis.ts`: roda os pares, 10 aberturas com as duas cores, 2 partidas ao mesmo tempo. Imprime as tabelas e grava um JSON opcional. Uso: `node tests/unit/calibracao/medir-niveis.ts --partidas 40 --pares iniciante:casual --saida resultado.json`.
- Fim de partida: regras normais, ou decisão do árbitro quando a vantagem passa de 15 peões (ou há mate) por 10 meios-lances seguidos. Limite de 300 meios-lances.
- `tests/unit/fase5a.test.ts` (5 testes, ~8 s): contas (chance de vitória, tipo de lance, placar e rating), aberturas legais e uma partida real Iniciante × Iniciante medida por completo.

**Medição dos níveis atuais (15/12/2026, 140 partidas, ~15 min):**

| Par (A × B) | Partidas | A vence | Empates | B vence | Pontos de B | Diferença estimada (B − A) |
| --- | --- | --- | --- | --- | --- | --- |
| Iniciante × Casual | 40 | 0 | 1 | 39 | 98,8% | +759 (de +568 a mais de +1200) |
| Casual × Intermediário | 40 | 0 | 0 | 40 | 100% | mais de +1200 |
| Intermediário × Avançado | 40 | 0 | 0 | 40 | 100% | mais de +1200 |
| Avançado × Máximo | 20 | 0 | 1 | 19 | 97,5% | +636 (de +442 a mais de +1200) |

| Nível | Lances medidos | Perda média (centipeões) | Imprecisões | Erros | Capivaradas | Capivaradas por partida | Tempo médio por lance |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Iniciante | 1.712 | 63 | 12,4% | 3,6% | 3,7% | 1,6 | 2 ms |
| Casual | 3.429 | 44 | 9,1% | 2,9% | 2,2% | 0,9 | 5 ms |
| Intermediário | 3.711 | 26 | 6,1% | 1,4% | 0,5% | 0,2 | 17 ms |
| Avançado | 2.988 | 15 | 2,7% | 0,2% | 0,1% | 0,0 | 132 ms |
| Máximo | 988 | 7 | 0,4% | 0,0% | 0,0% | 0,0 | 957 ms |

(Avançado somado das duas rodadas.) Como terminaram: 73 por mate, 65 por decisão do árbitro, 2 empates por regra.

**Conclusões.**

1. **Os níveis são distintos, mas os saltos são grandes demais.** Cada nível venceu o anterior em 97,5% a 100% das partidas: uma diferença de várias centenas de pontos de rating a cada degrau. Quem começar a vencer o Iniciante vai perder praticamente todas contra o Casual. Faltam degraus intermediários.
2. **O Iniciante ainda não joga como iniciante.** Ele erra feio cerca de 1,6 vez por partida e quase sempre encontra lances razoáveis. Os erros são sorteados pelo Stockfish entre lances parecidos, não como os de uma pessoa (deixar peça atacada, não ver um xeque). O limite do próprio Stockfish (`UCI_Elo` mínimo 1320) confirma que abaixo disso o app precisa de uma camada própria (5B).
3. **Os níveis baixos respondem na hora.** Iniciante (2 ms), Casual (5 ms) e Intermediário (17 ms) param pela profundidade, muito antes do tempo do nível, e parecem robôs. Só o Máximo usa o tempo inteiro, e por isso a força dele depende do aparelho.

**Limites da medição.** As diferenças de rating comparam os níveis entre si; não são ratings oficiais. Com 100% de vitórias, a conta só diz "mais de +1200". O árbitro em profundidade 12 é ótimo para julgar estes níveis, mas não para julgar o Máximo com precisão.
