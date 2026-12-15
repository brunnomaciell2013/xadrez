# Código-fonte da versão 6.1 (cópia de segurança)

Esta pasta guarda o código-fonte completo do Professor de Xadrez 6.1 — o mesmo que gerou o site publicado na branch `main`.
Serve para voltar à versão 6 a qualquer momento, mesmo depois que o Xadrez 2.0 existir.

## Como remontar o site igual ao publicado

```
cd fonte-v6
python3 build.py        # gera index.html (versão de um arquivo só)
python3 build_pwa.py    # gera a pasta pwa/ (o site)
```

Precisa de Python 3 e do `rsvg-convert` (ícones). Conferido em 15/12/2026: os 16 arquivos de `pwa/` saem idênticos aos da `main`
(o remonte cria também um `.nojekyll`, que a `main` não tem e não faz diferença no GitHub Pages).

## Testes

```
node test_perft.js     # PERFT OK
node test_rules.js     # REGRAS OK
node test_tutor.js     # TODOS OS CASOS OK
```

A pasta `engine/` tem o Stockfish 18 (GPL-3.0, ver `engine/COPYING.txt`) e o motor reserva `stockfish.asm.js`.
