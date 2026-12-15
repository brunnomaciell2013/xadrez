# Etapa 2A — correções da auditoria

Data: 15/12/2026. Base: Fase 2 (`xadrez2-fase2.zip`). Esta etapa **não publica nada** e **não altera a `main`**.

> Observação: a primeira versão desta etapa (12/12) se perdeu junto com a área de trabalho, antes do envio.
> Esta é a versão refeita a partir do zip da Fase 2, com os mesmos objetivos, e com todos os testes executados de novo.

## Defeitos corrigidos

| # | Defeito encontrado na auditoria | Correção | Onde |
| --- | --- | --- | --- |
| 1 | Importar um backup não restaurava as configurações | `importBackup` grava as configurações (opção `restoreSettings`, ligada por padrão) e informa `settingsRestored` | `storage/index.ts` |
| 2 | Importação podia ficar pela metade se algo falhasse | Partidas, progresso, configurações e relatos entram numa única transação: ou tudo, ou nada | `storage/db.ts` (`transaction`), `storage/index.ts` |
| 3 | O aviso de "espaço quase acabando" existia, mas nunca aparecia na tela | Regra nova (menos de 50 MB livres **ou** mais de 80% usado), faixa na tela e aviso depois de salvar | `storage/index.ts` (`isNearlyFull`), `App.tsx` |
| 4 | Banco bloqueado por outra aba fazia o app desistir na hora | Agora avisa o usuário, continua esperando e abre sozinho quando a outra aba fecha | `storage/db.ts` (`onDbBlocked`), `App.tsx` |
| 5 | Depois de uma falha ao abrir o banco, todas as tentativas seguintes falhavam ("preso" no erro) | A falha libera uma nova tentativa | `storage/db.ts` |
| 6 | Migração da v6 podia duplicar (duas chamadas ao mesmo tempo) e gravar pela metade | Uma transação só, com a marca "já migrado" conferida dentro dela; chamadas simultâneas compartilham o mesmo trabalho | `storage/index.ts` |
| 7 | Motor: duas telas iniciando ao mesmo tempo criavam dois Stockfish | `start()` compartilha uma única inicialização | `engine/service.ts` |
| 8 | Motor: se o Stockfish quebrasse, o app ficava sem motor até recarregar | Vigia permanente de erro; o pedido atual falha com mensagem clara e o próximo reinicia o motor sozinho | `engine/service.ts` |
| 10 | Análise com várias linhas (MultiPV): se o tempo acabasse no meio de uma rodada, o app misturava linhas de profundidades diferentes e podia mostrar o mesmo lance duas vezes. Encontrado pelo GitHub Actions no 1º envio (falha intermitente, reproduzida aqui em 1 de 5 execuções) | O app usa a rodada mais funda que está completa (`pickLines`); teste novo | `engine/service.ts` |
| 9 | Stockfish real não rodava no Node (testes): o arquivo era lido como módulo ES (`require is not defined`) | `public/engine/package.json` com `"type": "commonjs"` (o navegador ignora este arquivo) | `public/engine/package.json` |

## Pontos de atenção também tratados

- **Mesma partida em dois lugares** (aparelho e backup): agora vence a salva por último (`updatedAt`). Partidas antigas, sem data, seguem a regra da v6 (vence a mais completa). — `storage/legacy.ts` (`newerGame`)
- **Nota do ponto de vista das brancas**: o Stockfish dá a nota de quem joga; `toWhite` inverte quando é a vez das pretas. — `engine/score.ts`
- **Progresso**: juntar o progresso lê e grava na mesma transação; novo `resetProgress()`.
- **Navegador sem IndexedDB** (modo privado de alguns navegadores): erro claro que orienta exportar a partida (`StorageUnavailableError`). O acesso ao `localStorage` também ficou protegido.
- **Ganchos de teste**: só existem quando o endereço tem `?teste=1` (`src/app/testHooks.ts`). No uso normal ficam desligados.

## Ajustes do Stockfish e arquivos de teste preservados

- Os arquivos do motor (`stockfish-18-lite-single.js`, `.wasm`, `COPYING.txt`) **não foram alterados**. Foi só acrescentado `public/engine/package.json` (explicado acima).
- Os limites por aparelho (`engine/limits.ts`) e a leitura UCI (`engine/uci.ts`) **não mudaram**.
- Os testes da Fase 2 (`rules`, `storage`, `engine`, `fundacoes.spec.ts`) **continuam todos lá, sem alteração**. Testes novos: `tests/unit/engine-real.test.ts`, `tests/unit/fixes-2a.test.ts` (10 testes), `tests/e2e/armazenamento.spec.ts`.

## Resultados dos testes (executados de verdade em 15/12/2026)

| Teste | Tipo | Resultado |
| --- | --- | --- |
| Testes de unidade (`npm test`) | real, Node 22 | **46 de 46** (também com 1 núcleo de processador) |
| — dos quais com o Stockfish 18 real | real (motor rodando) | 7 de 7 |
| Prova da correção nº 9: sem `package.json` do motor | real | 0 de 7 (o defeito aparece), com ele 7 de 7 |
| Checagem de tipos dos módulos, testes e serviços | real (tsc) | sem erros |
| Cenários de armazenamento no Chrome (IndexedDB real) | real, montagem local | **8 de 8** |
| Regressão da Fase 2 no Chrome (migração com dados reais da v6, motor, falta de espaço, celular 390 px, erros JS) | real, montagem local | **7 de 7** |
| Testes no navegador oficiais (`npm run test:e2e`, montagem Vite, 3 tamanhos de tela) | GitHub Actions | rodam ao enviar a branch `xadrez-2` |

Limites deste ambiente (sem internet para instalar pacotes): a montagem local usa o esbuild em vez do Vite, e a checagem de tipos das telas em React e o teste offline (Service Worker) só rodam no GitHub Actions.

## O que continua em aberto (e por quê)

- `package-lock.json`: precisa de internet para ser gerado; o GitHub Actions instala as versões compatíveis com o `package.json`.
- Conversão das configurações da v6 para o formato novo: planejada para a Fase 9 (tela de Configurações). Até lá elas são copiadas como vieram.
- Licença do projeto: decisão sua (o Stockfish é GPL-3.0).
