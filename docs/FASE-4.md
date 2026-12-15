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

## Etapa 4B — relógio, núcleo sem tela (concluída em 15/12/2026)

- **Onde:** `src/modules/clock/` (`clock.ts`, `timeout.ts`). Nada de tela nesta etapa; a tela é da 4C.
- **Controles:** 10 prontos (bullet 1+0, 1+1, 2+1; blitz 3+0, 3+2, 5+0, 5+3; rápido 10+0, 10+5, 15+10) e personalizado de 1 a 90 min com incremento de 0 a 60 s. "Sem relógio" = nenhum controle. Cabeçalho PGN no formato do Chess.com (`180+2`).
- **Medição pela hora real** (`Date.now`): o relógio guarda só "quanto restava" e "desde quando está correndo". Não conta tiques, então não atrasa com o celular lento ou a aba em segundo plano. Se o horário do aparelho voltar para trás, conta zero (nunca devolve tempo).
- **Regras escolhidas:** o primeiro lance de cada lado não gasta tempo; o incremento é somado depois de cada lance, inclusive os primeiros (FIDE). Lance feito depois de zerar não vale. Desfazer não existe com relógio (decisão 2).
- **Perda por tempo (FIDE 6.9):** quem zera perde, exceto se o adversário não puder dar mate de nenhuma forma; aí é empate ("tempo esgotado, mas o adversário não tinha material"). Critério igual ao do Lichess: só rei = não pode; um cavalo ou bispos de uma só cor só podem se o outro lado tiver peças que bloqueiem. Ligado à partida por `GameSession.timeout()`; o resultado vai para a partida salva (`timeout` ou `timeout-insufficient`).
- **Retomada (decisão 1):** `snapshot()` gera um estado em JSON (versão 1) com o horário em que o relógio começou a correr; `ChessClock.restore()` desconta o tempo em que o app ficou fechado e marca a perda por tempo no milissegundo exato em que zerou. A gravação no banco a cada lance é da 4D.
- **Computador economiza tempo:** pensa no máximo o tempo do nível, 1/40 do que resta (com folga de 0,15 s para a comunicação com o Stockfish) mais 80% do incremento, e nunca mais que metade do que resta. Simulado com 80 ms de atraso real: 1+0 aguenta 120 lances dele; 1+1 e 3+2, 300 lances.
- **Testes de unidade** (`tests/unit/fase4b.test.ts`, 13): controles; primeiro lance grátis; incremento exato em todos os controles (80 lances cada, com conferência do saldo); perda por tempo no milissegundo; material insuficiente (rei só, cavalo, bispos da mesma cor e de cores diferentes, torre, peão); resultado salvo; retomada após 2 min e após 6 h fechado; horário voltando para trás; parar congela; tempo do computador; mostrador; rede bloqueada; **precisão real: erro ≤ 0,1 s em 10 s** com tiques irregulares e travamento de 1,5 s.
- **Testes no navegador** (`tests/e2e/relogio-4b.spec.ts`, nos 3 tamanhos, app montado oficial): precisão com o processador 4× mais lento; fechar o navegador por completo e reabrir **sem internet** — o tempo continuou correndo e a perda por tempo de 1+0 foi detectada ao reabrir. O relógio só aparece para testes com `?teste=1`.
- **Resultado:** GitHub Actions verde (run 49587930301): 77 testes de unidade (64 anteriores + 13) e 98 no navegador (92 anteriores + 6 da 4B), tipos e montagem oficial OK.

## Próximas etapas

4C relógio na tela, pausa e sons · 4D retomada · 4E PGN e importação do Chess.com · 4F Minhas partidas, configurações, auditoria.
