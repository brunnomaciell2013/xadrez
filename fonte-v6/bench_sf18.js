// Comparação Stockfish 18 (WASM lite) × Stockfish 11 (asm.js): profundidade, tempo e lances em posições de teste + minipartidas
const SF=require('./sf.js'); const C=require('./core.js');
const P18=__dirname+'/engine/stockfish-18-lite-single.js', P11=__dirname+'/engine/stockfish.asm.js';
const tests=[
 ['Abertura (inicial)', C.START, null],
 ['Tática: garfo Cc7+', 'r3k3/pp6/8/3N4/8/8/PP6/4K3 w - - 0 1', 'd5c7'],
 ['Defesa: ameaça Dxf7#', 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', ['g7g6','d8e7']],
 ['Sacrifício: mate abafado', '6rk/6pp/7N/8/8/1Q6/6PP/6K1 w - - 0 1', ['b3g8']],
 ['Meio-jogo (sua partida, lance 14)', 'r4qk1/p2p1p1p/p4P2/2p5/5r2/8/P1P2PPP/R2Q1RK1 w - - 0 15', null],
 ['Final: rei e peão (oposição)', '8/8/8/4k3/8/8/4P3/4K3 w - - 0 1', ['e1d2','e1f2','e1e2']],
 ['Final de torres (Lucena)', '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', ['c1d1','c1c4','c1e1']],
];
const cp=s=>s.mate!==undefined?(s.mate>0?'M'+s.mate:'-M'+(-s.mate)):(s.cp/100).toFixed(2);
(async()=>{
  const a=await new SF(P18).init(), b=await new SF(P11).init();
  console.log('POSIÇÕES (1,5 s por posição):');
  for(const [n,fen,exp] of tests){
    const r18=await a.analyse(fen,{movetime:1500}), r11=await b.analyse(fen,{movetime:1500});
    const l18=r18.lines[0], l11=r11.lines[0], g=new C.Game(fen);
    const san=u=>{const m=g.moveFromUci(u); return m?g.san(m):u;};
    const ok=u=>exp?((Array.isArray(exp)?exp:[exp]).includes(u)?'✓':'✗'):'';
    console.log(' '+n.padEnd(34),'| SF18 prof.',String(l18.depth).padStart(2),san(l18.uci).padEnd(6),cp(l18.score).padStart(6),ok(l18.uci),'| SF11 prof.',String(l11.depth).padStart(2),san(l11.uci).padEnd(6),cp(l11.score).padStart(6),ok(l11.uci));
  }
  // minipartidas: SF18 × SF11, 300 ms por lance, cores alternadas, 6 aberturas
  const opens=['e2e4 e7e5','d2d4 d7d5','e2e4 c7c5','c2c4 e7e5','d2d4 g8f6','e2e4 e7e6'];
  let s18=0,games=0; const res=[];
  for(let i=0;i<opens.length;i++){
    const white18=i%2===0, g=new C.Game(); opens[i].split(' ').forEach(u=>g.make(g.moveFromUci(u)));
    let ply=0, result=null;
    while(ply<160){
      const st=g.status(); if(st){ result=st.result||(st.reason==='checkmate'?(g.turn==='w'?'0-1':'1-0'):'1/2-1/2'); break; }
      const eng=(g.turn==='w')===white18?a:b; const r=await eng.analyse(g.fen(),{movetime:300}); const m=g.moveFromUci(r.bestmove); if(!m){result='?';break;} g.make(m); ply++;
    }
    if(!result) result='1/2-1/2 (limite)';
    const p18 = result.startsWith('1-0')?(white18?1:0):result.startsWith('0-1')?(white18?0:1):0.5; s18+=p18; games++;
    res.push((white18?'SF18 brancas':'SF11 brancas')+' ('+opens[i]+'): '+result);
  }
  console.log('\nMINIPARTIDAS (300 ms por lance):'); res.forEach(x=>console.log(' ',x)); console.log('  Placar SF18:',s18,'de',games);
  a.quit(); b.quit();
})();
