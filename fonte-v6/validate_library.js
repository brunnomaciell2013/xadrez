// Legalidade de todas as linhas da biblioteca (aberturas, conceitos, comparações) + checagem opcional com Stockfish
const C=require('./core.js'); global.ChessCore=C; global.Coach=require('./coach.js');
const O=require('./openings.js'), K=require('./concepts.js'); const useSF=process.argv.includes('--sf');
function play(fen,sans){ const g=new C.Game(fen||C.START); for(const s of sans){ const m=g.moveFromInput(s); if(!m) return {err:s,g}; g.make(m);} return {g}; }
function startOf(d){ let g=new C.Game(d.fen||C.START); if(d.pgn){ const r=play(d.fen,d.pgn.split(/\s+/).filter(Boolean)); if(r.err) throw new Error('pgn ilegal '+r.err); g=r.g; } return g; }
function sideNotToMoveInCheck(g){ const opp=g.turn==='w'?'b':'w'; return g.attackers(g.kings[opp],g.turn).length>0; }
let errs=0; const jobs=[];
for(const k of K.list){
  for(const side of ['a','b']) if(k.compare){ try{ startOf(k.compare[side]); }catch(e){ console.log('ERRO',k.id,'compare',side,e.message); errs++; } }
  k.demos.forEach((d,di)=>{ let g; try{ g=startOf(d);}catch(e){ console.log('ERRO',k.id,di,e.message); errs++; return; }
    if(sideNotToMoveInCheck(g)){ console.log('ERRO posição ilegal',k.id,di); errs++; }
    const fen0=g.fen(); const r=play(fen0,d.moves.map(m=>m[0])); if(r.err){ console.log('ERRO lance ilegal',k.id,di,r.err); errs++; } else jobs.push({id:k.id+'#'+di,fen:fen0,moves:d.moves.map(m=>m[0]),intentional:d.intentional}); });
}
for(const o of O.list){ const r=play(null,o.moves.map(m=>m[0])); if(r.err){ console.log('ERRO abertura',o.id,r.err); errs++; } }
console.log('Conceitos:',K.list.length,'| demonstrações:',jobs.length,'| aberturas:',O.list.length,'| erros:',errs);
if(useSF) (async()=>{ const SF=require('./sf.js'); const sf=await new SF().init(); const cp=s=>s.mate!==undefined?(s.mate>0?10000-s.mate:-10000-s.mate):s.cp; let bad=0;
  for(const j of jobs){ if(j.intentional) continue; const g=new C.Game(j.fen); const side=g.turn; const out=[];
    for(const s of j.moves){ const m=g.moveFromInput(s); if(g.turn===side){ const a=await sf.analyse(g.fen(),{depth:14}); const best=cp(a.lines[0].score); let val=best; if(a.lines[0].uci!==C.uci(m)){ g.make(m); const st=g.status(); if(st) val=st.reason==='checkmate'?10000:0; else { const b=await sf.analyse(g.fen(),{depth:14}); val=-cp(b.lines[0].score);} g.undo(); } const d=Math.max(0,Coach.winPct(best)-Coach.winPct(val)); out.push(s+(d>=5?'(PERDE '+d.toFixed(0)+'%, melhor '+a.lines[0].uci+')':'✓')); if(d>=5) bad++; } else out.push(s); g.make(m); }
    console.log(j.id, out.join(' ')); }
  console.log('SF problemas:',bad); sf.quit(); })();
