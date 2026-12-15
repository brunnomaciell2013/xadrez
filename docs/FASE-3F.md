# Etapa 3F — correções da auditoria funcional da Fase 3

Data: 15/12/2026. Branch: `xadrez-2`. **Nada foi publicado, não houve merge e a `main` continua em `522bc02`.**
Auditoria de origem: documento "Xadrez 2.0 — Auditoria funcional da Fase 3".

## O que foi corrigido

| Item | Gravidade | Problema | Correção | Teste específico |
| --- | --- | --- | --- | --- |
| 1 | Alta | Partida em andamento sumia ao trocar de tela | A partida fica guardada fora da tela (`src/app/playStore.ts`); o computador termina o lance em segundo plano. Corrigida também a afirmação errada no `FASE-3.md` | `fase3f.spec.ts` › item 1 (2 testes) |
| 2 | Alta | Lance no fim de partida importada alterava a partida | Partida salva ou importada não é editável: lances fora dela viram variante. Só o tabuleiro livre acrescenta lances | `fase3f.spec.ts` › item 2 |
| 3 | Média | Gráfico marcava afogamento como vitória | Posições finais decididas pelas regras (`finalScore`): mate = vitória, afogamento e outros empates = 0 | `fixes-3f.test.ts` (2) e `fase3f.spec.ts` › item 3 |
| 4 | Média | Atraso de 2 a 4 s ao abrir partida salva | Fila do motor descarta pedidos superados antes de começarem (`isCancelled`); o Analisar só analisa depois de abrir a partida | `fixes-3f.test.ts` e `fase3f.spec.ts` › item 4 |
| 5 | Média | Posições ilegais aceitas sem explicação | `fenProblem`: reis, xeque do lado que não joga, peões na 1ª/8ª fileira, fileiras, vez de jogar; mensagens claras | `fixes-3f.test.ts` e `fase3f.spec.ts` › item 5 |
| 6 | Média | Tabuleiro maior que a tela no celular deitado; tela rolada depois de começar | Tabuleiro limitado à altura da tela; celular deitado com menu de ícones e tabuleiro ao lado; volta ao topo ao trocar de tela | `fase3f.spec.ts` › item 6 (4 tamanhos) |
| 8 | Baixa | Roque rei→torre e desmarcar | Rei e depois torre faz o roque (`castleByRook`); segundo clique desmarca | `fixes-3f.test.ts` e `fase3f.spec.ts` › item 8 |
| 9 | Baixa | "Próximo" na variante; variante descartada sem aviso | Lances desfeitos guardados; botão "Reabrir a variante anterior" | `fase3f.spec.ts` › item 9 |
| 11 | Baixa | Contagem de partidas desatualizada | Recontada a cada partida salva | `fase3f.spec.ts` › itens 11 e 12 |
| 12 | Baixa | Botão de diagnóstico visível | Só aparece no modo de teste (`?teste=1`) | `fase3f.spec.ts` › itens 11 e 12 |
| 13 | Baixa | Avisos não sumiam | Somem depois de 5 s | `fase3f.spec.ts` › item 13 |
| 14 | Baixa | Barra no meio no xeque-mate | A barra mostra o resultado (1-0, 0-1, ½) | `fase3f.spec.ts` › item 14 |
| 15 | Baixa | Diagnóstico do motor a cada visita ao Início | Uma vez por sessão | `fase3f.spec.ts` › item 15 |
| 16 | Baixa | Mesmo endereço não recarregava | `go()` recarrega a tela quando o endereço é o mesmo | `fase3f.spec.ts` › item 16 |
| 17 | Não comprovado | Fechar e reabrir sem internet | Teste real criado: o navegador é fechado por completo e aberto de novo sem rede, com a montagem oficial | `offline-reabrir.spec.ts` |

Não corrigidos nesta etapa, como previsto no plano: item 7 (mover peças pelo teclado, Fase 10) e item 10 (análise que continua se aprofundando, Fase 6).

Também ajustado: o teste "falta de espaço" da Fase 2 abre o app no modo de teste, porque o botão de diagnóstico agora só aparece nele.

## Resultados dos testes (executados de verdade em 15/12/2026)

| Teste | Onde | Resultado |
| --- | --- | --- |
| Testes de unidade | Node 22, aqui e no GitHub | **60 de 60** (5 novos) |
| Testes no navegador, montagem oficial (Vite) | GitHub Actions, 3 tamanhos | **89 aprovados**, 4 pulados de propósito, 0 falhas ([execução](https://github.com/brunnomaciell2013/xadrez/actions/runs/49579079435)) |
| — fechar e reabrir sem internet (app, Stockfish, partida salva, análise e jogo) | GitHub Actions, 3 tamanhos | aprovado |
| Testes novos da 3F no navegador | aqui, Chrome real, 3 tamanhos | 40 aprovados, 2 pulados de propósito |
| Testes anteriores no navegador (fundações, armazenamento, Fase 3) | aqui, Chrome real | 43 aprovados, 2 pulados de propósito |

O 1º envio da 3F teve 3 falhas, todas no teste de offline, por um erro do próprio teste: o Workbox guarda os arquivos com `?__WB_REVISION__=…` no endereço, e o teste procurava um endereço terminado em `.wasm`. O teste foi corrigido no commit `a1de5c5`; o app não precisou de mudança.

## Auditoria funcional repetida

| Área | Antes (Fase 3) | Depois (3F) |
| --- | --- | --- |
| Tabuleiro (18 situações) | 15 de 18 | **18 de 18** (teclado adiado para a Fase 10) |
| Stockfish: problemas táticos no modo Normal | 7 de 8 | 7 de 8 (item 10, adiado) |
| Stockfish: primeira linha na tela | 2,3 s em alguns caminhos | 0,0 a 0,1 s |
| Analisar → Início → Analisar | 2,41 s | **0,13 s** |
| "Analisar esta partida" | 2 a 4 s a mais | **0,04 s** |
| Modo Rápida concluído | 3,7 s | 1,2 s |
| 3 linhas: melhor lance igual à referência (prof. 22) | 18 de 21 | 18 de 21 |
| 3 linhas: lance da referência entre as 3 | 21 de 21 | 21 de 21 |
| Diferença média de nota app × referência | 0,10 peão | 0,06 peão |
| Variantes, histórico e gráfico | 11 de 15 | **15 de 15** |
| Gráfico com afogamento | ±10 (errado) | 0 (empate) |
| Tabuleiro cabe na tela (8 tamanhos, incluindo 2 celulares deitados) | 5 de 7 (celular deitado e celular pequeno falhavam) | **8 de 8** |
| Partida mantida ao trocar de tela | não | **sim**, inclusive com o computador pensando |
| Partidas inteiras até o mate nos 5 níveis | 5 de 5 | 5 de 5 |
| 30 voltas entre telas: motores novos / memória | 0 / estável | 0 / estável (10,0 MB) |
| Celular lento (CPU 4×): tela inicial | 0,27 s | 0,28 s |
| Erros de JavaScript | 0 | 0 |

Observação: num lance da partida de referência, o gráfico marcou +0,02 onde a análise funda dá −0,34. Não é inversão de lado: o gráfico avalia cada posição em 0,12 s no aparelho "básico". A diferença máxima do gráfico ficou em 0,38 peão (antes 0,36).

## Limites

- Nada foi testado num celular físico; o celular foi simulado no Chrome.
- O teste de fechar e reabrir sem internet roda no GitHub, com a montagem oficial; aqui não há o Vite para montá-la.
