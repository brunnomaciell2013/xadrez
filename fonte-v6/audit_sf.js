// Auditoria técnica das aulas com o Stockfish 11 real
global.ChessCore=require('./core.js');global.Coach=require('./coach.js');global.AcademyContent=require('./academy_content.js');
const C=ChessCore,L=require('./academy_logic.js'),SF=require('./sf.js');
const D=+(process.env.DEPTH||16);
const wp=s=>Coach.winPct(Coach.cpOf(s));
const fmt=s=>s?(s.mate!==undefined?'#'+s.mate:(s.cp/100).toFixed(2)):'?';
(async()=>{
 const sf=await new SF().init(); const out=[]; let n=0; const EVALS={};
 const flag=(l,i,kind,msg)=>{out.push({lesson:l.id,step:i,kind,msg});console.log(kind.padEnd(10),l.id,'#'+i,msg);};
 async function scoreAfter(fen,u){const g=new C.Game(fen);const m=g.moveFromUci(u);g.make(m);const st=g.status();if(st)return st.reason==='checkmate'?{mate:1}:{cp:0};const r=await sf.analyse(g.fen(),{depth:D-2});const s=r.lines[0].score;return s.mate!==undefined?{mate:-s.mate}:{cp:-s.cp};}
 for(const l of L.lessons){ for(let i=0;i<l.steps.length;i++){ const s=l.steps[i],nz=L.norm(s); if(nz.errs.length){flag(l,i,'ERRO',nz.errs.join(';'));continue;}
  if(s.t==='move'&&!s.kpk){ n++;
   const r=await sf.analyse(nz.fen,{depth:D,multipv:4}); const best=r.lines[0]; const bw=wp(best.score);
   const g=new C.Game(nz.fen); const san=u=>{const m=g.moveFromUci(u);return m?Coach.sanPT(g.san(m)):u;};
   const all=Object.assign({},nz.ok,nz.alt,nz.bad); const ev={};
   for(const u of Object.keys(all)){ const ln=r.lines.find(x=>x.uci===u); ev[u]=ln?ln.score:await scoreAfter(nz.fen,u); }
   const rep=Object.keys(all).map(u=>{const k=nz.ok[u]!==undefined?'ok':(nz.alt[u]!==undefined?'alt':'bad');return k+':'+san(u)+'('+fmt(ev[u])+', -'+Math.max(0,bw-wp(ev[u])).toFixed(0)+')';}).join(' ');
   const line='SF '+san(best.uci)+' '+fmt(best.score)+' | top: '+r.lines.map(x=>san(x.uci)+' '+fmt(x.score)).join(', ')+' || '+rep;
   let bad=false;
   const EV={depth:best.depth,best:best.uci,bestScore:best.score,top:r.lines.map(x=>[x.uci,x.score]),moves:{}}; Object.keys(all).forEach(u=>EV.moves[u]=ev[u]); EVALS[l.id+'#'+i]=EV;
   Object.keys(nz.ok).forEach(u=>{const d=bw-wp(ev[u]); if(d>(s.task?20:(s.plan?10:6))){flag(l,i,'OK-RUIM',san(u)+' perde '+d.toFixed(0)+'% | '+line);bad=true;}});
   Object.keys(nz.alt).forEach(u=>{const d=bw-wp(ev[u]); if(d>15){flag(l,i,'ALT-RUIM',san(u)+' perde '+d.toFixed(0)+'% | '+line);bad=true;}});
   if(!s.plan) Object.keys(nz.bad).forEach(u=>{const d=bw-wp(ev[u]); if(d<4){flag(l,i,'BAD-BOM',san(u)+' perde só '+d.toFixed(1)+'% | '+line);bad=true;}});
   if(!all[best.uci]&&!s.task&&!s.plan){ const okBest=Math.max(...Object.keys(nz.ok).map(u=>wp(ev[u]))); if(bw-okBest>4){flag(l,i,'IGNORADA','melhor '+san(best.uci)+' fora das respostas (+'+(bw-okBest).toFixed(0)+'%) | '+line);bad=true;} }
   if(!bad) console.log('ok        ',l.id,'#'+i,line);
  }
  if(s.t==='seq'){ let g=new C.Game(nz.fen); for(let k=0;k<nz.line.length;k++){ const u=nz.line[k]; const r=await sf.analyse(g.fen(),{depth:D,multipv:2}); const best=r.lines[0]; const mine=k%2===0;
     if(best.uci!==u&&!(s.trap&&!mine)){ const sc=r.lines.find(x=>x.uci===u); const d=wp(best.score)-(sc?wp(sc.score):wp(await scoreAfter(g.fen(),u)));
       if(d>6) flag(l,i,mine?'SEQ-USER':'SEQ-REPLY','lance '+(k+1)+' '+u+' (SF prefere '+best.uci+' '+fmt(best.score)+', perda '+d.toFixed(0)+'%)'); }
     g.make(g.moveFromUci(u)); } console.log('seq ok?   ',l.id,'#'+i); }
  if(s.t==='demo'&&!s.intentional){ let g=new C.Game(nz.fen); for(let k=0;k<nz.line.length;k++){ const u=nz.line[k]; const r=await sf.analyse(g.fen(),{depth:12,multipv:1}); const best=r.lines[0];
     if(best.uci!==u){ const d=wp(best.score)-wp(await scoreAfter(g.fen(),u)); if(d>12) flag(l,i,'DEMO-LANCE','lance '+(k+1)+' '+u+' perde '+d.toFixed(0)+'% (SF: '+best.uci+' '+fmt(best.score)+')'); }
     g.make(g.moveFromUci(u)); } }
  if(s.t==='info'&&s.arrows&&s.arrows.length){ /* setas ilustrativas: sem checagem */ }
 }}
 require('fs').writeFileSync('audit_result.json',JSON.stringify(out,null,1));
 require('fs').writeFileSync('academy_evals.js','/* Avaliações do Stockfish 11 (profundidade '+D+') para as respostas das aulas, geradas pela auditoria. */\nvar AcademyEvals = '+JSON.stringify(EVALS)+';\nif (typeof module !== "undefined") module.exports = AcademyEvals;\n');
 console.log('\nFIM: passos de lance auditados',n,'| problemas',out.length); sf.quit(); process.exit(0);
})();
