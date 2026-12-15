// Valida o professor com o Stockfish 18 real: cada comentário precisa corresponder à posição.
global.ChessCore=require('./core.js'); const C=ChessCore; global.Coach=require('./coach.js'); const Tutor=require('./tutor.js');
const SF=require('./sf.js'); const P18=__dirname+'/engine/stockfish-18-lite-single.js';
const sc=l=>l&&l.score;
async function judge(sf,fen,uci){ 
  const w=await sf.analyse(fen,{multipv:3,movetime:600}); const best=w.lines[0];
  let pl=w.lines.find(l=>l.uci===uci), bs=best;
  if(!pl){ const v=await sf.analyse(fen,{multipv:2,movetime:500,searchmoves:[best.uci,uci]}); bs=v.lines.find(l=>l.uci===best.uci)||best; pl=v.lines.find(l=>l.uci===uci); }
  return Tutor.judgeMove({fen,uci,best:{u:bs.uci,s:bs.score,pv:bs.pv},played:{s:pl.score,pv:pl.pv}});
}
async function watch(sf,fen){ const w=await sf.analyse(fen,{multipv:3,movetime:600}); return Tutor.watchHints({fen,lines:w.lines.map(l=>({u:l.uci,s:l.score,pv:l.pv}))}); }
let fails=0; const check=(name,cond,info)=>{ console.log((cond?'OK  ':'FALHA ')+name+'\n      '+info); if(!cond) fails++; };
(async()=>{
  const sf=await new SF(P18).init();
  let r=await judge(sf,'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2','f1a6');
  check('bispo entregue em a6 → erro grave citando a6', /Erro grave/.test(r.cls) && /bispo em a6/.test(r.text), r.cls+' | '+r.text);
  r=await judge(sf,'r3k3/pp6/8/3N4/8/8/PP6/4K3 w - - 0 1','d5c7');
  check('garfo Cc7+ → elogio explicando o garfo', /Melhor|Excelente/.test(r.cls) && /garfo/.test(r.text) && r.speak, r.cls+' | '+r.text);
  r=await judge(sf,'6rk/6pp/7N/8/8/1Q6/6PP/6K1 w - - 0 1','b3b4');
  check('mate perdido → aponta o mate com Dg8+', /Erro/.test(r.cls) && /xeque-mate em \d com Dx?g8/.test(r.text), r.cls+' | '+r.text);
  r=await judge(sf,'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3','g8f6');
  check('Cf6?? permite Dxf7# → avisa o mate', /Erro grave/.test(r.cls) && /xeque-mate em 1/.test(r.text) && /Dxf7#/.test(r.text), r.cls+' | '+r.text);
  r=await judge(sf,'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3','g7g6');
  check('g6 defende o mate → lance bom', /Melhor|Excelente|Boa/.test(r.cls), r.cls+' | '+r.text);
  r=await judge(sf,'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1','e2e4');
  check('1.e4 → sem exagero, fala do centro, sem voz', !r.speak && /centro|Stockfish|avaliação/.test(r.text), r.cls+' | '+r.text);
  let w=await watch(sf,'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3');
  check('ameaça Dxf7# detectada antes do lance', w[0] && w[0].k==='th-mate' && /Dxf7#/.test(w[0].text), w.map(x=>x.k+': '+x.text).join(' / '));
  w=await watch(sf,'r3k3/pp6/8/3N4/8/8/PP6/4K3 w - - 0 1');
  check('oportunidade de garfo → dica apontando o cavalo em d5', w.some(x=>x.k==='op' && /cavalo em d5/.test(x.text)), w.map(x=>x.k+': '+x.text).join(' / '));
  w=await watch(sf,'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  check('posição inicial → nenhum aviso inventado', w.length===0, JSON.stringify(w));
  w=await watch(sf,'rnbqkb1r/pppp1ppp/5n2/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 2 3');
  check('posição tranquila (Bc4 Cf6) → sem alarmes falsos', !w.some(x=>/^th|^op/.test(x.k)), w.map(x=>x.k+': '+x.text).join(' / ')||'(nenhum)');
  w=await watch(sf,'rnb1kbnr/pppp1ppp/8/4p3/4P2q/2N5/PPPP1PPP/R1BQKBNR w KQkq - 2 3');
  w=await watch(sf,'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3'); check('peça atacada sem defesa: Bc4 x f7? (sem alarme falso em Italiana)', !w.some(x=>/^th-mate/.test(x.k)), w.map(x=>x.k+': '+x.text).join(' / ')||'(nenhum)');
  console.log('\nVOZ:', Tutor.spoken('O certo era Cxe5+, depois Dxf7# e O-O. exd5 e e8=D (avaliação: +1.2 → −2.3)'));
  sf.quit(); console.log(fails? '\n'+fails+' FALHA(S)' : '\nTODOS OS CASOS OK'); process.exit(fails?1:0);
})();
