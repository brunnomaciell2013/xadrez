const C=require('./core.js');
function perft(g,d,check){ if(d===0) return 1; const ms=g.moves(); if(d===1) return ms.length; let n=0;
 for(const m of ms){ g.make(m); if(check){const a=g.h1,b=g.h2; g.computeHash(); if(a!==g.h1||b!==g.h2) throw new Error('hash '+g.fen()); }
  n+=perft(g,d-1,check); g.undo(); } return n; }
const T=[
 [C.START,[20,400,8902,197281]],
 ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',[48,2039,97862]],
 ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',[14,191,2812,43238]],
 ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',[6,264,9467]],
 ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',[44,1486,62379]],
 ['r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10',[46,2079,89890]],
];
let ok=true;
for(const [f,exp] of T){ const g=new C.Game(f); const f0=g.fen();
 exp.forEach((e,i)=>{ const n=perft(g,i+1,i<2); if(n!==e){ok=false;console.log('FAIL',f,i+1,n,e);} });
 if(g.fen()!==f0){ok=false;console.log('fen mismatch',f0,g.fen());}
}
console.log(ok?'PERFT OK':'PERFT FAIL');
