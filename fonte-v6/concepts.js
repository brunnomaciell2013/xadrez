/* Biblioteca de conceitos visuais: cada conceito tem demonstração no tabuleiro (lances com explicação),
   comparação visual quando faz sentido e uma aula da Academia com exercícios.
   Lances em SAN com letras em inglês. Validado por validate_library.js (regras) e auditado pelo Stockfish. */
var Concepts = (function () {
  var list = [
    { id: 'desenvolvimento', group: 'Abertura', title: 'Desenvolvimento e roque', lesson: 'm2-desenvolver', lesson2: 'm2-mesma-peca',
      sum: 'Tirar as peças das casas iniciais e proteger o rei.',
      compare: { a: { title: 'Peças nas casas iniciais', pgn: '' }, b: { title: 'Peças desenvolvidas e rei protegido', pgn: 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 d6' }, color: 'w' },
      bullets: ['Desenvolver as peças significa tirá-las das casas iniciais e colocá-las em casas ativas.', 'Os cavalos geralmente saem antes dos bispos.', 'O roque protege o rei e conecta as torres.'],
      erro: 'Mover a mesma peça várias vezes sem necessidade, enquanto as outras continuam em casa.',
      demos: [
        { title: 'Desenvolvimento correto', moves: [
          ['e4', 'O peão do centro abre caminho para o bispo e a dama.'],
          ['e5', 'As pretas fazem o mesmo.'],
          ['Nf3', 'Primeira peça desenvolvida: o cavalo controla o centro e ataca e5.'],
          ['Nc6', 'As pretas desenvolvem defendendo e5.'],
          ['Bc4', 'O bispo sai para uma diagonal ativa. As brancas já podem rocar.'],
          ['Bc5', 'As pretas também desenvolvem o bispo.'],
          ['O-O', 'Roque: o rei fica seguro e a torre se aproxima do centro. Em 4 lances, 3 peças trabalhando.', { p: 'Continuar com d3, Cc3 ou c3 e trazer a outra torre para o centro.' }]
        ] },
        { title: 'O erro: mover a mesma peça várias vezes', intentional: true, moves: [
          ['e4', 'Começo normal.'],
          ['e5', 'Resposta normal.'],
          ['Qh5', 'A dama sai cedo, ameaçando Dxe5+ e, com o bispo, Dxf7.', { t: 'Ameaça o peão de e5.' }],
          ['Nc6', 'As pretas defendem e5 desenvolvendo uma peça.'],
          ['Bc4', 'Agora a ameaça é Dxf7 mate.', { t: 'Ameaça Dxf7#.' }],
          ['g6', 'As pretas defendem e atacam a dama, ganhando tempo.', { t: 'Ataca a dama.' }],
          ['Qf3', 'A dama se mexe pela segunda vez e volta a mirar f7.'],
          ['Nf6', 'As pretas desenvolvem mais uma peça bloqueando a dama.'],
          ['Qb3', 'Terceiro lance da dama: muito tempo gasto com uma peça só.'],
          ['Qe7', 'Defende f7 de novo.'],
          ['Nc3', 'Finalmente as brancas desenvolvem um cavalo.'],
          ['Nd4', 'O cavalo ataca a dama (e c2) com ganho de tempo: as pretas estão mais desenvolvidas e com a iniciativa.', { t: 'Ataca a dama de b3 e o peão de c2.', p: 'Moral: cada lance gasto com a mesma peça é um lance a menos para desenvolver as outras.' }]
        ] }
      ] },
    { id: 'centro', group: 'Abertura', title: 'Controle do centro', lesson: 'm2-centro',
      sum: 'As casas e4, d4, e5 e d5 decidem a mobilidade das peças.',
      hl: ['d4', 'e4', 'd5', 'e5'],
      compare: { a: { title: 'Centro ocupado pelas brancas', pgn: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4' }, b: { title: 'Centro abandonado pelas brancas', pgn: 'a3 e5 h3 d5 b3 Nf6' }, color: 'w', hl: ['d4', 'e4', 'd5', 'e5'] },
      bullets: ['As quatro casas centrais são d4, e4, d5 e e5.', 'Peões e peças no centro controlam mais casas e chegam rápido aos dois lados do tabuleiro.', 'Quem controla o centro tem mais espaço para desenvolver e manobrar.'],
      erro: 'Gastar os primeiros lances com peões das bordas (a3, h3) e deixar o centro para o adversário.',
      demos: [{ title: 'A luta pelas casas centrais', marks: ['d4', 'e4', 'd5', 'e5'], moves: [
        ['e4', 'O peão ocupa e4 e controla d5 e f5.', { marks: ['d5', 'f5'] }],
        ['e5', 'As pretas ocupam e5 e controlam d4 e f4.', { marks: ['d4', 'f4'] }],
        ['Nf3', 'O cavalo também luta pelo centro: ataca e5 e controla d4.', { arrows: [['f3', 'e5', 'r'], ['f3', 'd4', 'g']] }],
        ['Nc6', 'O cavalo preto defende e5 e também controla d4.', { arrows: [['c6', 'd4', 'g']] }],
        ['d4', 'As brancas desafiam o centro: agora d4 é disputado por peão e cavalo.', { t: 'Ataca e5 duas vezes.' }],
        ['exd4', 'As pretas trocam.'],
        ['Nxd4', 'O cavalo recaptura e fica centralizado: as brancas controlam mais espaço central.', { p: 'Usar o espaço para desenvolver com rapidez (Cc3, Bc4 ou Be3) e rocar.' }]
      ] }] },
    { id: 'rei', group: 'Abertura', title: 'Segurança do rei', lesson: 'm2-rei', lesson2: 'm2-roque',
      sum: 'Rei no centro x rei rocado.',
      compare: { a: { title: 'Rei preso no centro', pgn: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6' }, b: { title: 'Rei protegido pelo roque', pgn: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O' }, color: 'b' },
      bullets: ['No centro, o rei fica exposto quando as colunas e diagonais se abrem.', 'Depois do roque, os peões f, g e h formam um escudo.', 'Rocar cedo (em geral nos primeiros 10 lances) é recomendado; atrasar sem motivo é arriscado.'],
      erro: 'Atrasar o roque para ganhar material ou mover os peões que protegem o rei.',
      demos: [{ title: 'Quando o rei fica no centro', intentional: true, moves: [
        ['e4', 'Abertura normal.'], ['e5', ''], ['Nf3', ''], ['Nc6', ''], ['Bc4', 'O bispo mira f7.'],
        ['Nf6', 'As pretas contra-atacam e4.'],
        ['Ng5', 'Cavalo e bispo atacam f7 juntos.', { t: 'Ameaça Cxf7, atacando dama e torre.', arrows: [['g5', 'f7', 'r'], ['c4', 'f7', 'r']] }],
        ['d5', 'A melhor defesa: fecha a diagonal do bispo.'],
        ['exd5', 'As brancas capturam e reabrem a diagonal.'],
        ['Nxd5', 'Arriscado: o cavalo em d5 fica fraco e o rei preto continua no centro.'],
        ['Nxf7', 'Sacrifício! O cavalo é entregue para tirar o rei de casa.', { t: 'Ataca a dama e a torre.' }],
        ['Kxf7', 'O rei captura, mas fica exposto.'],
        ['Qf3+', 'Xeque, atacando também o cavalo de d5.', { t: 'Xeque e ataque duplo ao cavalo de d5.' }],
        ['Ke6', 'O rei precisa defender o cavalo e vai para o meio do tabuleiro: as brancas têm ataque fortíssimo.', { p: 'Brancas: Cc3 e d4, trazendo mais peças contra o rei. Lição: rei no centro + posição aberta = perigo.' }]
      ] }] },
    { id: 'penduradas', group: 'Tática', title: 'Peças penduradas e desprotegidas', lesson: 'm3-penduradas', lesson2: 'm3-indefesas',
      sum: 'Peça sem defesa é alvo fácil.',
      bullets: ['Peça pendurada é a que está atacada e não está defendida (ou está defendida menos vezes do que é atacada).', 'Antes de cada lance, pergunte: alguma peça minha ficou sem defesa? Alguma do adversário está?', 'Peças desprotegidas são o combustível de quase todas as táticas.'],
      erro: 'Mover uma peça e deixar outra sem defesa, ou não perceber a peça solta do adversário.',
      demos: [{ title: 'Capturar a peça solta', fen: '4k3/pp6/8/3b4/8/2N5/PP6/4K3 w - - 0 1', marks: ['d5'], moves: [
        ['Nxd5', 'O bispo de d5 não tinha nenhum defensor: o cavalo o captura de graça.', { e: 'As brancas ganham uma peça inteira.', p: 'Sempre conferir: a peça que quero capturar está defendida? Quantas vezes?' }]
      ] }] },
    { id: 'garfo', group: 'Tática', title: 'Garfos', lesson: 'm3-garfo',
      sum: 'Uma peça ataca duas ao mesmo tempo.',
      bullets: ['No garfo, uma única peça ataca duas (ou mais) peças inimigas.', 'O cavalo é o especialista em garfos, porque ataca casas de cores e direções inesperadas.', 'Garfos com xeque são os mais fortes: o adversário é obrigado a sair do xeque.'],
      erro: 'Deixar o rei e outra peça valiosa em casas que o cavalo adversário pode atacar ao mesmo tempo.',
      demos: [{ title: 'Garfo de cavalo', fen: 'r3k3/pp6/8/3N4/8/8/PP6/4K3 w - - 0 1', moves: [
        ['Nc7+', 'Xeque ao rei e, ao mesmo tempo, ataque à torre de a8.', { t: 'Garfo: rei e torre atacados.', arrows: [['c7', 'e8', 'r'], ['c7', 'a8', 'r']] }],
        ['Kd7', 'O rei é obrigado a sair do xeque.'],
        ['Nxa8', 'O cavalo captura a torre: as brancas ganham material.', { p: 'Procurar casas de onde uma peça ataca duas ao mesmo tempo.' }]
      ] }] },
    { id: 'cravada', group: 'Tática', title: 'Cravadas', lesson: 'm3-cravada',
      sum: 'A peça presa que não pode se mover.',
      bullets: ['Na cravada, uma peça não pode (ou não deve) se mover porque exporia uma peça mais valiosa atrás dela.', 'Cravada absoluta: atrás está o rei — mover a peça é ilegal.', 'Bispos, torres e dama são as peças que cravam.'],
      erro: 'Deixar a dama ou o rei na mesma linha de uma peça sua, com um bispo ou torre adversário mirando.',
      demos: [{ title: 'Cravar a dama contra o rei', fen: '7k/7p/5q2/8/8/2P5/5BPP/K7 w - - 0 1', moves: [
        ['Bd4', 'O bispo crava a dama contra o rei: a dama não pode sair da diagonal sem deixar o rei em xeque.', { t: 'Cravada absoluta: dama presa em f6.', arrows: [['d4', 'f6', 'r'], ['f6', 'h8', 'y']] }],
        ['Qxd4', 'A melhor opção das pretas é entregar a dama pelo bispo.'],
        ['cxd4', 'As brancas ganham a dama por um bispo.', { p: 'Procurar peças inimigas alinhadas com o rei ou a dama.' }]
      ] }] },
    { id: 'espeto', group: 'Tática', title: 'Espetos', lesson: 'm3-espeto',
      sum: 'Atacar a peça valiosa para pegar a que está atrás.',
      bullets: ['O espeto é o contrário da cravada: a peça mais valiosa está na frente.', 'Quando ela sai do ataque, a peça de trás fica exposta.', 'Funciona muito bem com xeque: o rei é obrigado a sair.'],
      erro: 'Deixar o rei e a dama alinhados numa diagonal ou coluna aberta.',
      demos: [{ title: 'Espeto de bispo', fen: '8/1q3pp1/2k5/8/8/3B4/5PP1/6K1 w - - 0 1', moves: [
        ['Be4+', 'Xeque! O rei está na frente e a dama de b7 está atrás, na mesma diagonal.', { t: 'Espeto: rei e dama alinhados.', arrows: [['e4', 'c6', 'r'], ['c6', 'b7', 'y']] }],
        ['Kd6', 'O rei sai do xeque…'],
        ['Bxb7', '…e o bispo captura a dama.', { p: 'Procurar duas peças inimigas alinhadas, com a mais valiosa na frente.' }]
      ] }] },
    { id: 'duplo', group: 'Tática', title: 'Ataques duplos', lesson: 'm3-duplo',
      sum: 'Duas ameaças ao mesmo tempo.',
      bullets: ['Um ataque duplo cria duas ameaças com um único lance.', 'O adversário só consegue responder a uma delas.', 'A dama, por se mover em todas as direções, é a peça mais perigosa para ataques duplos.'],
      erro: 'Deixar peças soltas em linhas que a dama adversária pode alcançar com xeque.',
      demos: [{ title: 'Xeque e ataque à torre', fen: '4k3/p5p1/r7/8/8/8/PP6/3QK3 w - - 0 1', moves: [
        ['Qe2+', 'Xeque pela coluna e e, ao mesmo tempo, ataque à torre de a6 pela diagonal.', { t: 'Duas ameaças: rei e torre.', arrows: [['e2', 'e8', 'r'], ['e2', 'a6', 'r']] }],
        ['Kf7', 'O rei sai do xeque.'],
        ['Qxa6', 'A dama captura a torre.', { p: 'Procurar lances com xeque que também ataquem uma peça solta.' }]
      ] }] },
    { id: 'trocas', group: 'Estratégia', title: 'Trocas de peças', lesson: 'm4-trocas', lesson2: 'm4-simplificar',
      sum: 'Quando trocar e quando evitar.',
      bullets: ['Com material a mais, trocar peças (não peões) aproxima a vitória: menos peças, menos defesa para o adversário.', 'Com material a menos, evite trocas: mantenha peças para criar complicações.', 'Antes de trocar, conte atacantes e defensores e veja quem fica com as peças melhores.'],
      erro: 'Trocar a peça boa e ativa pela peça ruim do adversário, ou trocar estando em desvantagem.',
      demos: [{ title: 'Simplificar com uma peça a mais', fen: '3rk3/5ppp/8/8/8/5N2/5PPP/3R2K1 w - - 0 1', moves: [
        ['Rxd8+', 'As brancas têm um cavalo a mais e oferecem a troca das torres.', { e: 'Sem as torres, o cavalo extra decide com mais facilidade.' }],
        ['Kxd8', 'As pretas recapturam.'],
        ['Kf1', 'Agora é um final de cavalo contra nada: o rei branco se aproxima do centro e a vitória é questão de técnica.', { p: 'Centralizar o rei, criar um peão passado e promover.' }]
      ] }] },
    { id: 'estrutura', group: 'Estratégia', title: 'Estrutura de peões', lesson: 'm4-estrutura', lesson2: 'm4-fraquezas',
      sum: 'Os peões definem os planos.',
      bullets: ['A estrutura de peões indica onde atacar e quais casas são fracas.', 'Peões isolados, dobrados e atrasados são fraquezas; peões passados são trunfos.', 'Uma coluna semiaberta aparece quando um lado troca um peão e o outro não.'],
      erro: 'Mover peões sem pensar na estrutura que fica: peões não voltam para trás.',
      demos: [{ title: 'A estrutura Carlsbad', moves: [
        ['d4', ''], ['d5', ''], ['c4', 'O Gambito da Dama.'], ['e6', 'As pretas sustentam d5.'], ['Nc3', ''], ['Nf6', ''],
        ['cxd5', 'As brancas trocam em d5 para definir a estrutura.'],
        ['exd5', 'Nasce a estrutura Carlsbad.', { e: 'As brancas ficam com a coluna c semiaberta (sem peão branco); as pretas, com a coluna e semiaberta.', marks: ['c2', 'e3'], p: 'Plano típico das brancas: o "ataque da minoria" b4-b5, para criar um peão fraco em c6. Das pretas: jogo no lado do rei e na coluna e.' }]
      ] }] },
    { id: 'colunas', group: 'Estratégia', title: 'Colunas abertas e semiabertas', lesson: 'm4-colunas',
      sum: 'Torres pertencem às colunas abertas.',
      bullets: ['Coluna aberta: sem peões dos dois lados. Coluna semiaberta: sem peão de um dos lados.', 'As torres são mais fortes nas colunas abertas, de onde podem invadir a 7ª fileira.', 'Quem controla a coluna aberta normalmente controla a partida.'],
      erro: 'Deixar as torres nos cantos enquanto o adversário ocupa a única coluna aberta.',
      demos: [{ title: 'Disputar a coluna d', fen: 'r4rk1/pp3ppp/2n1b3/8/8/2N1B3/PP3PPP/R4RK1 w - - 0 1', hl: ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8'], moves: [
        ['Rfd1', 'A torre ocupa a única coluna aberta.', { e: 'Ameaça invadir em d7.' }],
        ['Rfd8', 'As pretas disputam a coluna.'],
        ['Rxd8+', 'Troca de torres.'],
        ['Rxd8', 'As pretas recapturam e agora controlam a coluna d.', { e: 'A torre preta ameaça invadir em d2. As brancas precisam reagir, por exemplo com Rc1 (atacando o cavalo pela coluna c) ou Rf1, defendendo a 2ª fileira.', p: 'Lição: a coluna aberta é disputada; quem a deixar para o adversário fica na defensiva.' }]
      ] }] },
    { id: 'diagonais', group: 'Estratégia', title: 'Diagonais', lesson: 'm4-diagonais',
      sum: 'Bispos de longo alcance e fianqueto.',
      bullets: ['As grandes diagonais (a1-h8 e h1-a8) cruzam o centro.', 'O fianqueto (bispo em g2/b2 ou g7/b7) coloca o bispo na grande diagonal.', 'Dama e bispo na mesma diagonal formam uma bateria perigosa.'],
      erro: 'Fechar a diagonal do próprio bispo com peões nas casas da mesma cor dele.',
      demos: [{ title: 'O fianqueto', moves: [
        ['g3', 'Abre a casa g2 para o bispo.'],
        ['d5', ''],
        ['Bg2', 'O bispo na grande diagonal: pressiona d5, e4 e o lado da dama.', { arrows: [['g2', 'a8', 'g']] }],
        ['Nf6', ''],
        ['Nf3', ''],
        ['e6', ''],
        ['O-O', 'O bispo de g2 também protege o rei rocado.', { p: 'Jogar c4 ou d3 e e4, aumentando a força do bispo.' }]
      ] }] },
    { id: 'casas', group: 'Estratégia', title: 'Casas fracas', lesson: 'm4-casas',
      sum: 'Postos avançados para as suas peças.',
      bullets: ['Casa fraca é a que nenhum peão adversário pode mais defender.', 'Um cavalo numa casa fraca do adversário, apoiado por peão, é muito difícil de expulsar.', 'Cada avanço de peão cria casas fracas atrás dele.'],
      erro: 'Avançar peões sem necessidade e deixar casas que o adversário pode ocupar para sempre.',
      demos: [{ title: 'A casa d5 na Sveshnikov', pgn: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5 Bxf6 gxf6', marks: ['d5'], moves: [
        ['Nd5', 'O cavalo ocupa d5: nenhum peão preto pode atacá-lo (os peões c e e já passaram).', { e: 'É uma casa fraca permanente das pretas e um posto avançado ideal.', marks: ['d5'] }],
        ['f5', 'As pretas buscam contrajogo no lado do rei, compensando a casa fraca com atividade.', { p: 'Brancas: c3, Cc2 e reforçar d5; pretas: ...Bg7, ...f5 e jogo dinâmico.' }]
      ] }] },
    { id: 'torres', group: 'Estratégia', title: 'Coordenação de torres', lesson: 'm4-torres', lesson2: 'm2-torres',
      sum: 'Torres juntas, colunas abertas e 7ª fileira.',
      bullets: ['Torres conectadas defendem uma à outra.', 'Torres dobradas numa coluna aberta multiplicam a pressão.', 'Uma torre na 7ª fileira ataca os peões e prende o rei.'],
      erro: 'Deixar uma torre esquecida no canto enquanto a outra trabalha sozinha.',
      demos: [{ title: 'Torres dobradas e 7ª fileira', fen: '6k1/pp3ppp/8/8/8/8/PP3PPP/R4RK1 w - - 0 1', moves: [
        ['Rad1', 'A torre ocupa a coluna aberta.'],
        ['Kf8', 'O rei preto se aproxima do centro.'],
        ['Rd7', 'A torre invade a 7ª fileira, atacando b7.', { t: 'Ataca o peão de b7.' }],
        ['Ke8', 'O rei ataca a torre.'],
        ['Rfd1', 'A outra torre defende: torres coordenadas na coluna d.', { p: 'Capturar os peões da 7ª fileira (Rxb7) mantendo as torres juntas.' }]
      ] }] },
    { id: 'ataque-rei', group: 'Estratégia', title: 'Ataque e defesa do rei', lesson: 'm4-atacar', lesson2: 'm4-defender',
      sum: 'Mate do corredor e como evitá-lo.',
      bullets: ['Um rei atrás dos próprios peões, sem casas de fuga, pode levar mate na última fileira.', 'Para atacar: concentre peças perto do rei adversário antes de abrir linhas.', 'Para defender: crie uma "casa de fuga" (h3/h6) e mantenha peças perto do rei.'],
      erro: 'Deixar o rei sem casa de fuga e a última fileira sem defesa.',
      demos: [
        { title: 'O mate do corredor', fen: '6k1/5ppp/8/8/8/8/r4PPP/3R2K1 w - - 0 1', moves: [
          ['Rd8#', 'Xeque-mate: os peões f7, g7 e h7 bloqueiam o próprio rei, e nenhuma peça preta defende a 8ª fileira.', { e: 'Se as pretas tivessem jogado ...h6 antes, o rei teria a casa h7 para fugir.' }]
        ] },
        { title: 'A defesa: casa de fuga', fen: '6k1/5ppp/8/8/8/8/r4PPP/3R2K1 b - - 0 1', moves: [
          ['h6', 'Com as pretas a jogar, ...h6 cria a casa de fuga h7 e elimina o mate do corredor.', { e: 'Agora Td8+ é respondido por ...Rh7.' }],
          ['Rd8+', 'O xeque já não é mate…'],
          ['Kh7', '…o rei usa a casa de fuga. As pretas continuam ativas com a torre na 2ª fileira.', { p: 'Pretas: atacar os peões brancos com a torre (…Ta1+ ou …Txf2 quando possível).' }]
        ] }
      ] }
  ];
  function get(id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  return { list: list, get: get };
})();
if (typeof module !== 'undefined') module.exports = Concepts;
