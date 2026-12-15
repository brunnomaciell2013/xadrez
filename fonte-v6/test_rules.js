const C=require('./core.js');let fails=0;const A=(c,msg)=>{if(!c){fails++;console.log('FAIL',msg);}};
function play(g,list){for(const s of list){const m=g.moveFromSan(s);if(!m)throw new Error('ilegal '+s+' em '+g.fen());g.make(m);}}
// SAN e mate do pastor
let g=new C.Game();play(g,['e4','e5','Bc4','Nc6','Qh5','Nf6','Qxf7#']);
A(g.status()&&g.status().reason==='checkmate'&&g.status().result==='1-0','mate do pastor');
// roque dos dois lados
g=new C.Game('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');let ms=g.moves().map(m=>g.san(m));
A(ms.includes('O-O')&&ms.includes('O-O-O'),'roques brancos '+ms);
play(g,['O-O-O']);A(g.fen().startsWith('r3k2r/8/8/8/8/8/8/2KR3R b kq'),'fen após O-O-O '+g.fen());
play(g,['O-O']);A(g.fen().startsWith('r4rk1/8/8/8/8/8/8/2KR3R w -'),'fen após O-O '+g.fen());
// roque proibido atravessando casa atacada
g=new C.Game('r3k2r/8/8/8/8/8/5r2/R3K2R w KQkq - 0 1');ms=g.moves().map(m=>g.san(m));A(!ms.includes('O-O')&&ms.includes('O-O-O'),'roque atravessando ataque '+ms);
// en passant
g=new C.Game();play(g,['e4','a6','e5','d5']);A(g.fen().split(' ')[3]==='d6','ep square');
const ep=g.moveFromSan('exd6');A(ep&&ep.flags==='e','ep move');g.make(ep);A(!g.b[C.sqIndex('d5')],'peão capturado ep');g.undo();A(g.b[C.sqIndex('d5')]==='p','undo ep');
// promoção
g=new C.Game('8/P7/8/8/8/8/8/k6K w - - 0 1');ms=g.moves().map(m=>g.san(m));A(ms.includes('a8=Q+')&&ms.includes('a8=N'),'promo '+ms);
play(g,['a8=N']);A(g.b[0]==='N','promoveu cavalo');
// afogamento
g=new C.Game('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');A(g.status()&&g.status().reason==='stalemate','afogamento');
// material insuficiente
A(new C.Game('8/8/8/4k3/8/8/2B5/4K3 w - - 0 1').status().reason==='insufficient','insuf');
// repetição
g=new C.Game();play(g,['Nf3','Nf6','Ng1','Ng8','Nf3','Nf6','Ng1','Ng8']);A(g.status()&&g.status().reason==='threefold','tripla repetição');
// desambiguação
g=new C.Game('k7/8/8/8/8/8/8/KN3N2 w - - 0 1');ms=g.moves().map(m=>g.san(m));A(ms.includes('Nbd2')&&ms.includes('Nfd2'),'desamb '+ms);
// PGN
const p=C.parsePgn('[Event "x"]\n1. e4 {coment} e5 (1... c5) 2. Nf3 Nc6 3. Bb5 a6 $1 1/2-1/2');A(p.moves.length===6&&p.result==='1/2-1/2','pgn '+JSON.stringify(p.moves));
// busca: mate em 1 e captura de dama pendurada
let r=C.think('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1',{depth:4,timeMs:2000});A(r.bestmove==='a1a8'&&r.score.mate===1,'mate em 1 '+JSON.stringify(r));
r=C.think('rnbqkbnr/ppp2ppp/8/3pp3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3',{depth:5,timeMs:1500});console.log('busca inicial',JSON.stringify({b:r.bestmove,s:r.score,d:r.depth,n:r.nodes,ms:r.ms}));
r=C.think('8/8/8/4k3/8/8/8/3QK3 w - - 0 1',{timeMs:1500});console.log('KQ vs K',JSON.stringify({b:r.bestmove,s:r.score,d:r.depth}));
// SEE
g=new C.Game('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1');A(g.see(C.sqIndex('d5'),'w')===100,'see '+g.see(C.sqIndex('d5'),'w'));
g=new C.Game('4k3/2p5/3p4/8/8/8/3Q4/4K3 w - - 0 1');A(g.see(C.sqIndex('d6'),'w')<0,'see neg '+g.see(C.sqIndex('d6'),'w'));
r=C.think(C.START,{depth:2,temperature:80});console.log('humano',r.bestmove);
console.log(fails?fails+' falhas':'REGRAS OK');
