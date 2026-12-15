# Fase 4 — relógio, PGN, retomada, importação

Branch: `xadrez-2`. A `main` continua em `522bc02`; sem merge e nada publicado.
Planejamento aprovado: documento "Xadrez 2.0 — Planejamento da Fase 4". A fase é feita por partes, com autorização a cada etapa.

## Decisões aprovadas (15/12/2026)

1. O relógio continua correndo com o app fechado ou em segundo plano; ao reabrir, calcula o tempo decorrido e verifica perda por tempo. Partidas sem relógio podem ser pausadas.
2. Desfazer só em partidas sem relógio.
3. O computador aceita empate quando a posição está equilibrada ou pior para ele (critério objetivo pelo Stockfish).
4. Importação básica de PGN do Chess.com nesta fase, sem duplicar, com análise pelo Stockfish 18.
5. Sons de lance e de pouco tempo desligados por padrão, com opção nas configurações.

## Etapa 4A — regras conferidas e empate por acordo (concluída em 15/12/2026)

- **Regras conferidas com juiz independente:** em 1.000 partidas aleatórias, a lista de lances legais do app foi comparada com a do próprio Stockfish 18 (`go perft 1`) em cada posição, e o FEN lido e escrito de volta. Resultado: **zero diferenças em 319.884 posições**, cobrindo 137 mates, 125 afogamentos, 2.888 promoções, 614 roques e 212 capturas en passant (`tests/unit/rules-oracle.test.ts`, cerca de 60 s, roda também no GitHub).
- **Empate por acordo:** botão "Oferecer empate" na tela Jogar. O Stockfish avalia a posição por 0,4 s; o computador aceita se estiver igual ou pior para ele (até +0,20 a seu favor) e recusa se estiver melhor ou com mate a favor. Partida termina como "Empate por acordo" (`src/modules/game/draw.ts`, `GameSession.agreeDraw`).
- **Testes:** `tests/unit/fase4a.test.ts` (3: aceita, recusa, encerra e desfazer reabre) e `tests/e2e/fase3f.spec.ts` › "4A" (empate aceito numa partida real, nos 3 tamanhos). Os testes anteriores continuam passando.

## Próximas etapas

4B relógio (núcleo) · 4C relógio na tela, pausa e sons · 4D retomada · 4E PGN e importação do Chess.com · 4F Minhas partidas, configurações, auditoria.
