global.ChessCore=require('./core.js');global.Coach=require('./coach.js');const C=ChessCore,SF=require('./sf.js');
const items=process.argv.slice(2);
(async()=>{const s=await new SF().init();
for(const it of items){ let fen=it; if(!/\//.test(it)){const g=new C.Game();it.split(' ').forEach(x=>g.make(g.moveFromSan(x)));fen=g.fen();}
 const r=await s.analyse(fen,{depth:+(process.env.D||16),multipv:5}); const g=new C.Game(fen);
 const san=u=>{const m=g.moveFromUci(u);return m?Coach.sanPT(g.san(m)):u};
 const f=x=>x.mate!==undefined?'#'+x.mate:(x.cp/100).toFixed(2);
 console.log(it.slice(0,70),'\n   ',r.lines.map(l=>san(l.uci)+' '+f(l.score)).join(' | '));}
s.quit();process.exit(0);})();
