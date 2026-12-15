// Análise "de Grande Mestre" de uma partida real, no Node, com o mesmo pipeline do aplicativo (2 passadas)
const C=require('./core.js'); global.ChessCore=C; const Coach=require('./coach.js'); const SF=require('./sf.js');
const pgn=process.argv[2]||'e4 Nf6 Nf3 e5 Nc3 Na6 Bxa6 bxa6 d4 c5 dxe5 Rb8 exf6 gxf6 Bf4 Rxb2 Nd5 Be7 Nxe7 Qxe7 O-O Qf8 e5 Rb4 exf6 Rxf4 Ne5 c4 Nxc4 Rh4 Nd6+ Kd8 Nxc8 Kxc8';
const color=process.argv[3]||'w', D=+process.env.DEPTH||14;
(async()=>{ const sf=await new SF().init(); const g=new C.Game(); const moves=[];
  for(const s of pgn.split(/\s+/)){ const m=g.moveFromInput(s); if(!m) throw 'ilegal '+s; moves.push({uci:C.uci(m),san:g.san(m)}); g.make(m); }
  const rec={startFen:C.START,moves,userColor:color,evals:[],result:'*',clock:{enabled:false}};
  const h=new C.Game(); const fens=[];
  for(let i=0;i<=moves.length;i++){ fens.push(h.fen()); const st=h.status(); if(st){ rec.evals.push({s:st.reason==='checkmate'?{mate:0}:{cp:0},b:null,pv:[],d:0}); } else { const r=await sf.analyse(h.fen(),{depth:D,multipv:3}); const l=r.lines; rec.evals.push({s:l[0].score,b:l[0].uci,pv:l[0].pv.slice(0,8),d:l[0].depth,e:'s',b2:l[1]&&l[1].uci,s2:l[1]&&l[1].score,pv2:l[1]&&l[1].pv.slice(0,8),L:l.slice(0,3).map(x=>({u:x.uci,s:x.score,d:x.depth,pv:x.pv.slice(0,8)}))}); }
    if(i<moves.length) h.make(h.moveFromUci(moves[i].uci)); }
  let nv=0;
  for(let k=0;k<moves.length;k++){ const e0=rec.evals[k],e1=rec.evals[k+1],pu=moves[k].uci; if(!e0.b||pu===e0.b) continue; const inL=(e0.L||[]).find(l=>l.u===pu); const cb=Coach.cpOf(e0.s), cp=inL?Coach.cpOf(inL.s):-Coach.cpOf(e1.s); const d=Coach.winPct(cb)-Coach.winPct(cp); if(d<2) continue;
    const dv=D+(d>=10?4:2); const r=await sf.analyse(fens[k],{depth:dv,multipv:2,searchmoves:[e0.b,pu]}); const b=r.lines.find(l=>l.uci===e0.b), p=r.lines.find(l=>l.uci===pu);
    if(b&&p){ e0.v={d:Math.min(b.depth,p.depth),b:{u:e0.b,s:b.score,pv:b.pv.slice(0,12)},p:{u:pu,s:p.score,pv:p.pv.slice(0,12)}}; nv++; } }
  sf.quit();
  const rep=Coach.analyze(rec); const M=Coach.moments(rec,rep), S=Coach.strategy(rec,rep), P=Coach.priorities(rep,S);
  console.log('Verificados:',nv);
  console.log('\nLANCES (você = '+color+'):'); rep.items.forEach(it=>console.log(' ',it.moveNo+'.',it.sanPT.padEnd(7),it.cls.padEnd(14),'perda '+String(it.drop).padStart(5),'| melhor',(it.bestSan||'').padEnd(6),it.verified?'✓verif.':'',it.prov?'PROVISÓRIO':''));
  console.log('\nMOMENTOS CRÍTICOS:'); M.list.forEach(m=>console.log(' -',m.title,'|',m.text));
  console.log('\nESTRATÉGIA:'); S.forEach(s=>console.log(' ',s.ok?'✓':'⚠',s.t+':',s.text));
  console.log('\nPRIORIDADES:'); P.forEach((p,i)=>console.log(' ',i+1+'.',p.t,'| lances:',p.moves.join('; ')));
  const bad=rep.items.filter(x=>x.drop>=10)[0]; if(bad){ console.log('\nEXEMPLO DE EXPLICAÇÃO ('+bad.moveNo+'. '+bad.sanPT+'):'); console.log('  melhor:',bad.melhor); console.log('  linha:',bad.pvSan.join(' ')); console.log('  refutação:',bad.refut&&bad.refut.text); console.log('  por quê:',bad.why.join(' ')); console.log('  conceito:',bad.conceptT,'—',bad.conceptComo); }
})();
