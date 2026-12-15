# Fase 3 — interface, tabuleiro, Jogar e Analisar

Data: 15/12/2026. Branch: `xadrez-2`. **Nada foi publicado e a `main` não mudou.**
Planejamento aprovado: documento "Xadrez 2.0 — Planejamento da Fase 3".

## O que foi construído

| Etapa | Entrega | Onde |
| --- | --- | --- |
| 3A Visual e navegação | Tema claro, escuro ou automático; menu lateral (computador) e barra inferior (celular); tela inicial com atalhos, última partida e estado do aparelho; endereços próprios por tela (`#/jogar`, `#/analisar`) | `src/app/App.tsx`, `router.ts`, `route.ts`, `theme.ts`, `screens/Home.tsx`, `styles/global.css` |
| 3B Tabuleiro | Peças SVG próprias (da v6), clique, arrasto (dedo e mouse), lances possíveis, último lance, xeque, promoção com escolha, virar, animação (com "reduzir movimento"), setas, coordenadas | `src/modules/board/*` |
| 3C Jogar | Partida contra o Stockfish 18 com escolha de cor e 5 níveis provisórios; desfazer, abandonar, nova partida; fim de jogo (mate, afogamento, repetição, 50 lances, material insuficiente); salvamento automático; abrir na análise | `src/modules/game/*`, `screens/Play.tsx` |
| 3D Analisar | Barra de avaliação; 3 melhores linhas ao vivo com setas numeradas; tocar numa linha joga o lance; variantes sem perder a partida; lista de lances; gráfico da partida inteira; colar FEN ou PGN; profundidade Rápida, Normal ou Profunda; navegação pelo teclado | `src/modules/analysis/*`, `src/modules/ui/*`, `screens/Analyze.tsx` |

Componentes que a Fase 6 vai usar já estão prontos: lista de lances com espaço para o ícone de classificação, gráfico de avaliação e painel de linhas.

## Decisões tomadas (podem ser trocadas depois)

- Cores da v6 (azul-escuro e verde) e tabuleiro oliva e creme próprio; nada copiado do Chess.com.
- Níveis provisórios pelo Skill Level do Stockfish (0, 5, 10, 15 e 20) com profundidade e tempo limitados; marcados como "provisório" na tela. Calibração na Fase 5.
- ~~Voltar para "Jogar" no meio de uma partida mantém a partida aberta.~~ **Correção (auditoria de 15/12):** esta afirmação estava errada: trocar de tela fazia a partida sumir da tela Jogar. Corrigido na etapa 3F (ver `docs/FASE-3F.md`).
- No Analisar, a análise ao vivo só mostra rodadas completas do Stockfish, para as 3 linhas nunca se misturarem.

## Resultados dos testes (executados de verdade em 15/12/2026)

| Teste | Tipo | Resultado |
| --- | --- | --- |
| Testes de unidade (`npm test`) | real, Node 22 | **55 de 55** (9 novos da Fase 3) |
| Checagem de tipos de todo o código | real (tsc; React com tipos simplificados aqui, oficiais no GitHub) | sem erros |
| Fase 3 no Chrome real, 3 tamanhos (computador 1366 px, Android 412 px, iPhone 390 px) | real, montagem local | **27 de 27** |
| — clique, lance ilegal recusado, arrasto, toque na tela, promoção, virar | real | OK nos 3 tamanhos |
| — 3 linhas diferentes, nota do lado das brancas com as pretas para jogar, 3 setas | real | OK nos 3 tamanhos |
| — PGN, navegação, gráfico; sem rolagem lateral | real | OK nos 3 tamanhos |
| — partida inteira até o mate nos 5 níveis, salva e reaberta na análise | real | 5 de 5 |
| — tela inicial no celular simulado com processador 4× mais lento | real | 0,27 s (limite: 2 s) |
| — erros de JavaScript | real | nenhum |
| Regressão: armazenamento 2A (8) e fundações da Fase 2 (7) | real | 8 de 8 e 7 de 7 |
| Testes oficiais no navegador (`tests/e2e/*.spec.ts`, montagem Vite, 3 tamanhos) | GitHub Actions | rodam ao enviar a `xadrez-2` |

## O que fica para as próximas fases

- Fase 4: relógio, PGN para baixar, empate por acordo, retomar partida depois de fechar o app.
- Fase 5: níveis calibrados ("humanos").
- Fase 6: classificação dos lances (brilhante, erro, capivarada…), precisão, explicações didáticas, "tentar de novo".
- Fases 7 a 9: professor, Academia, perfil, histórico, configurações.
