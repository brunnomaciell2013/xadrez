global.ChessCore=require('./core.js');const C=ChessCore;const Coach=require('./coach.js');
// partida de teste: usuário de brancas comete erros clássicos
const sans=['e4','e5','Qh5','Nc6','Bc4','g6','Qf3','Nf6','Nh3','d5','exd5','Nd4','Qd3','Bf5','Qc3','Nxc2+','Kd1','Nxa1','d3','Qxd5','Bxd5','Nxd5'];
let g=new C.Game();const moves=[];for(const s of sans){const m=g.moveFromSan(s);if(!m)throw new Error('ilegal '+s);moves.push({uci:C.uci(m),san:g.san(m),t:3000+Math.random()*8000});g.make(m);}
// avaliações com o motor interno
const evals=[];g=new C.Game();const ucis=[];
for(let i=0;i<=moves.length;i++){const st=g.status();
 if(st&&st.reason==='checkmate')evals.push({s:{mate:0},b:null,pv:[],d:0});else if(st)evals.push({s:{cp:0},b:null,pv:[],d:0});
 else{const r=C.think(g.fen(),{startFen:C.START,moves:ucis.slice(),timeMs:400,depth:6,multipv:2});evals.push({s:r.score,b:r.bestmove,pv:r.pv,d:r.depth,b2:r.second&&r.second.bestmove,s2:r.second&&r.second.score,pv2:r.second&&r.second.pv});}
 if(i<moves.length){ucis.push(moves[i].uci);g.make(g.moveFromUci(moves[i].uci));}}
const rec={startFen:C.START,moves,userColor:'w',evals,clock:{enabled:false},result:'*',reason:'resign'};
const rep=Coach.analyze(rec);
rep.items.forEach(it=>console.log(it.moveNo,it.sanPT,it.cls,it.drop,it.tags.join(','),'\n  POR QUE:',it.why.join(' '),'\n  REFUT:',it.refut&&it.refut.text,'\n  BOM:',it.good.join(' '),'\n  AMEAÇAS:',it.threats.map(x=>x.t).join('; ')));

const d=Coach.diagnosis(rep,rec);console.log(d.devIssues,d.misplaced);
console.log(JSON.stringify(Coach.studyPlan(rep.summary,'w',rep.items).priorities.map(p=>p.label)));
