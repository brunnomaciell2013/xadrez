# Professor de Xadrez 2.0

Plataforma gratuita para **jogar, analisar e aprender xadrez**, com o Stockfish 18 rodando no próprio aparelho, sem custos e com funcionamento offline.

> Esta é a branch `xadrez-2`, onde a nova versão está sendo construída. O site publicado (https://brunnomaciell2013.github.io/xadrez/) continua sendo a versão 6, na branch `main`. A cópia completa da versão 6, com o código-fonte e os testes, fica na branch `v6-legado`.

## Como o projeto está organizado

```
src/
  app/        casca do app: menu, telas, serviços compartilhados
  modules/    uma pasta por assunto, cada uma com uma única "porta de entrada" (index.ts)
    rules/      regras do xadrez (migradas da versão 6, aprovadas no perft)
    engine/     Stockfish 18: fila de pedidos, limites por aparelho, leitura das respostas
    storage/    banco de dados do aparelho (IndexedDB), migração da versão 6 e backup
    board/ game/ analysis/ tutor/ training/ academy/ openings/ profile/ history/ settings/ ui/
  styles/     estilos
public/engine/  Stockfish 18 lite (WebAssembly) e a licença GPL v3
tests/unit/     testes rápidos (Node, sem navegador)
tests/e2e/      testes no navegador, em tamanho de computador e de celular
```

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm install` | baixa as ferramentas (uma vez) |
| `npm run dev` | abre o app em modo de desenvolvimento |
| `npm test` | roda os testes de unidade |
| `npm run build` | monta o app para publicar (pasta `dist/`) |
| `npm run test:e2e` | testa o app montado no navegador |
| `npm run check` | tudo acima, na ordem — o que o GitHub roda a cada envio |

## Stockfish e licença

O app inclui o Stockfish 18 lite (projeto [stockfish.js](https://github.com/nmrugg/stockfish.js), versão 18.0.0), distribuído sob a licença **GNU GPL v3** (`public/engine/COPYING.txt`). Código-fonte do Stockfish: https://github.com/official-stockfish/Stockfish. Por isso este projeto também é distribuído sob a GPL v3.
