// Mede a força dos níveis: precisão média (fórmula Lichess) e erros graves por partida, contra o Especialista
const SF=require('./sf.js'); const C=require('./core.js'); global.ChessCore=C; const Coach=require('./coach.js');
const P=__dirname+'/engine/stockfish-18-lite-single.js';
const NEW={iniciante:{skill:0,movetime:150,depth:1,mpv:14,t:300,pBlunder:0.22,pMistake:0.30,keepMate:false}};
const OLD={iniciante:{skill:0,movetime:300,depth:5},intermediario:{skill:6,movetime:500,depth:9},avancado:{skill:13,movetime:900}};
function humanPick(lines,L){ const cps=lines.map(l=>Coach.cpOf(l.score)),best=cps[0]; if(L.keepMate&&lines[0].score.mate>0) return lines[0].uci;
  const pool=lines.map((l,i)=>({u:l.uci,loss:Math.max(0,best-cps[i])})); const pickIn=(lo,hi)=>{const c=pool.filter(p=>p.loss>=lo&&p.loss<=hi); return c.length?c[Math.floor(Math.random()*c.length)].u:null;};
  const x0=Math.random(); if(x0<(L.pBlunder||0)){const b=pickIn(200,900); if(b) return b;} else if(x0<(L.pBlunder||0)+(L.pMistake||0)){const m=pickIn(70,260); if(m) return m;}
  const w=pool.map(p=>p.loss>900?0:Math.exp(-p.loss/(L.t||1))),tot=w.reduce((s,x)=>s+x,0); let x=Math.random()*tot; for(let i=0;i<pool.length;i++){x-=w[i]; if(x<=0) return pool[i].u;} return pool[0].u; }
async function levelMove(sf,fen,L){ sf.send('setoption name Skill Level value '+L.skill); const r=await sf.analyse(fen,{depth:L.depth,movetime:L.movetime,multipv:L.mpv||1}); return L.mpv? humanPick(r.lines,L) : r.bestmove; }
(async()=>{ const eng=await new SF(P).init(), opp=await new SF(P).init(), judge=await new SF(P).init();
  for(const [tab,name] of [[NEW,'AGORA']]){
    for(const lv of ['iniciante','intermediario','avancado']){
      let accs=[],graves=0,erros=0,moves=0,games=0,score=0;
      for(let gi=0;gi<3;gi++){ const g=new C.Game(); const levelWhite=gi%2===0; let ply=0,res=null;
        while(ply<60){ const st=g.status(); if(st){res=st; break;}
          const fen=g.fen(); const lvTurn=(g.turn==='w')===levelWhite; let u;
          if(lvTurn){ const before=await judge.analyse(fen,{depth:12}); u=await levelMove(eng,fen,tab[lv]); const m=g.moveFromUci(u); g.make(m);
            const st2=g.status(); let after; if(st2&&st2.reason==='checkmate') after=10000; else if(st2) after=0; else { const a=await judge.analyse(g.fen(),{depth:12}); after=-Coach.cpOf(a.lines[0].score); }
            const drop=Math.max(0,Coach.winPct(Coach.cpOf(before.lines[0].score))-Coach.winPct(after)); if(moves<15*(gi+1)) accs.push(Math.min(1000,Math.max(0,Coach.cpOf(before.lines[0].score)-after))); if(drop>20) graves++; else if(drop>10) erros++; moves++; }
          else { opp.send('setoption name Skill Level value 20'); const r=await opp.analyse(fen,{movetime:150}); g.make(g.moveFromUci(r.bestmove)); }
          ply++; }
        games++; if(res&&res.reason==='checkmate'){ const lvLost=(g.turn==='w')===levelWhite; score+= lvLost?0:1; } else score+=0.5; }
      console.log(name.padEnd(6),lv.padEnd(14),'perda média (centipeões, início da partida)',(accs.reduce((s,x)=>s+x,0)/accs.length).toFixed(0),'| erros graves por partida',(graves/games).toFixed(1),'| erros',(erros/games).toFixed(1),'| pontos contra o Especialista',score+'/'+games);
    } }
  eng.quit(); opp.quit(); judge.quit(); })();
