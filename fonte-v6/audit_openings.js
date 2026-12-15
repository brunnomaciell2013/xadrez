// Valida as linhas da biblioteca de aberturas: legalidade (regras) e qualidade (Stockfish 11)
const C=require('./core.js'); global.ChessCore=C; const O=require('./openings.js'); const SF=require('./sf.js'); global.Coach=require('./coach.js');
const D=+process.env.DEPTH||14, fast=process.argv.includes('--fast');
const cp=s=>s.mate!==undefined?(s.mate>0?10000-s.mate:-10000-s.mate):s.cp;
(async()=>{
  let bad=0; const sf=fast?null:await new SF().init();
  for(const o of O.list){
    const g=new C.Game(); let out=[];
    for(let i=0;i<o.moves.length;i++){
      const san=o.moves[i][0], m=g.moveFromInput(san);
      if(!m){ console.log('ILEGAL',o.id,i,san); bad++; break; }
      if(o.side===(g.turn)) {} 
      if(sf){ const fen=g.fen(); const a=await sf.analyse(fen,{depth:D}); const best=cp(a.lines[0].score); const u=C.uci(m);
        let val; if(a.lines[0].uci===u) val=best; else { g.make(m); const st=g.status(); if(st) val=st.reason==='checkmate'?10000:0; else { const b=await sf.analyse(g.fen(),{depth:D}); val=-cp(b.lines[0].score);} g.undo(); }
        const drop=Math.max(0,Coach.winPct(best)-Coach.winPct(val)); const flag=drop>=8?'  <<< PERDE '+drop.toFixed(0)+'%':'';
        if(flag) bad++; out.push(san+'('+(val/100).toFixed(2)+(flag?'!!':'')+')'); if(flag) console.log(o.id,i+1,san,'best',a.lines[0].uci,(best/100).toFixed(2),'jogado',(val/100).toFixed(2),flag);
      } else out.push(san);
      g.make(m);
    }
    console.log('ok',o.id,o.moves.length,'lances |',out.join(' '));
  }
  console.log('FIM problemas',bad); if(sf) sf.quit();
})();
