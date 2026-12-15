# Professor de Xadrez — código-fonte (versão 5.1)

Aplicativo de xadrez com professor particular, 100% no navegador (HTML + JavaScript puro, sem frameworks e sem servidor).

## Como montar
`python3 build.py` junta os módulos em `template.html` e gera:
- `index.html` — aplicativo (carrega o motor de `engine/stockfish.asm.js`);
- `xadrez-com-treinador.html` — versão offline em arquivo único, com o Stockfish embutido.

## Módulos
| Arquivo | Conteúdo |
|---|---|
| `template.html` | Estrutura das telas e todo o CSS (tema azul-noite, menu lateral) |
| `core.js` | Regras do xadrez (geração de lances validada por perft), SAN/UCI/PGN, empates e motor interno alfa-beta |
| `pieces.js` | Desenho das peças em SVG |
| `coach.js` | Análise pós-partida: classificação dos lances, notas, diagnóstico e plano de estudos |
| `app.js` | Tabuleiro, partida, análise, treino, histórico, configurações e integração com o Stockfish (Web Worker) |
| `academy_content.js` | As 81 aulas da Academia (8 módulos) |
| `academy_logic.js` | Normalização das etapas, níveis, domínio e lógica do Professor (categorias A/B/C, explicações) |
| `academy_ui.js` | Reprodutor de aulas e Professor de jogadas (inserido no `app.js` no build) |
| `academy_evals.js` | Avaliações do Stockfish (profundidade 16) para as respostas das aulas, geradas pela auditoria |
| `openings.js` / `concepts.js` | Biblioteca de 12 aberturas e 15 conceitos visuais |
| `library_ui.js` | Reprodutor de lances com explicação, biblioteca, comparação e tela da Análise |
| `report_ui.js` | Botão "Informar erro" e relatos salvos no navegador |
| `engine/` | Stockfish 11 (asm.js, licença GPL v3 — ver `COPYING.txt`) |

## Testes e auditorias
- `node test_perft.js`, `node test_rules.js`, `node test_coach.js` — regras e análise
- `node validate_academy.js`, `node validate_library.js` — legalidade de aulas, aberturas e conceitos
- `node audit_sf.js` / `node audit_openings.js` — revisão com o Stockfish (usa `sf.js`)
- `ui_test*.py`, `ui_audit_lessons.py` — testes no navegador com Playwright (executam todas as aulas como um aluno)
